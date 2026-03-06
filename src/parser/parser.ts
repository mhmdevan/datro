/**
 * Datro Parser
 *
 * Converts token stream → DatroIR.
 * Never throws. All errors surface as Diagnostic objects.
 * Enforces hard security limits.
 */

import {
  DatroIR, IRMeta, IRNode, IREdge, IRGroup, IRConstraint,
  IRImport, IRLayout, IRTheme, IRStyle, StyleProperties,
  AttrValue, AttrMap, NodeType, EdgeKind, EdgeDirection,
  Diagnostic, ParseResult, Location, Span,
  isKnownNodeType, isKnownEdgeKind,
  LayoutDirection, LayoutAlgo, AccessibilityLevel,
} from "../ir/types";
import { tokenize, Token, TokenType } from "./lexer";

// ── Limits ───────────────────────────────────────────────────────────────────

const MAX_FILE_BYTES   = 1_048_576; // 1 MB
const MAX_DEPTH        = 32;
const MAX_NODES        = 10_000;
const MAX_EDGES        = 50_000;
const MAX_IDENT_LEN    = 128;

// ── Parser State ──────────────────────────────────────────────────────────────

interface ParserState {
  tokens: Token[];
  pos: number;
  diagnostics: Diagnostic[];
  depth: number;
  nodeCount: number;
  edgeCount: number;
}

// ── Public API ────────────────────────────────────────────────────────────────

export function parse(source: string): ParseResult {
  // Size check
  const byteLen = Buffer.byteLength(source, "utf8");
  if (byteLen > MAX_FILE_BYTES) {
    return {
      ir: null,
      ok: false,
      diagnostics: [mkDiag("E902", "error", `File exceeds maximum size of 1 MB (${byteLen} bytes)`)],
    };
  }

  const tokens = tokenize(source);
  const state: ParserState = {
    tokens,
    pos: 0,
    diagnostics: [],
    depth: 0,
    nodeCount: 0,
    edgeCount: 0,
  };

  const ir = parseFile(state);
  const ok = !state.diagnostics.some(d => d.severity === "error");
  return { ir, ok, diagnostics: state.diagnostics };
}

// ── Diagnostic Helpers ────────────────────────────────────────────────────────

function mkDiag(
  code: string,
  severity: "error" | "warn" | "info",
  message: string,
  location?: Location,
  span?: Span,
): Diagnostic {
  return { code, severity, message, location, span };
}

function errorAt(state: ParserState, code: string, message: string, tok?: Token): void {
  state.diagnostics.push(mkDiag(code, "error", message, tok?.loc));
}

function warnAt(state: ParserState, code: string, message: string, tok?: Token): void {
  state.diagnostics.push(mkDiag(code, "warn", message, tok?.loc));
}

function infoAt(state: ParserState, code: string, message: string, tok?: Token): void {
  state.diagnostics.push(mkDiag(code, "info", message, tok?.loc));
}

// ── Token Helpers ─────────────────────────────────────────────────────────────

function peek(state: ParserState, offset = 0): Token {
  const idx = state.pos + offset;
  return state.tokens[idx] ?? state.tokens[state.tokens.length - 1];
}

function advance(state: ParserState): Token {
  const tok = state.tokens[state.pos];
  if (state.pos < state.tokens.length - 1) state.pos++;
  return tok;
}

function skipNewlines(state: ParserState): void {
  while (peek(state).type === "NEWLINE") advance(state);
}

function expect(state: ParserState, type: TokenType, errorCode: string): Token | null {
  skipNewlines(state);
  const tok = peek(state);
  if (tok.type !== type) {
    errorAt(state, errorCode, `Expected ${type} but got ${tok.type} ('${tok.value}')`, tok);
    return null;
  }
  return advance(state);
}

function expectIdent(state: ParserState, errorCode = "E900"): string | null {
  skipNewlines(state);
  const tok = peek(state);
  if (tok.type !== "IDENT") {
    errorAt(state, errorCode, `Expected identifier but got ${tok.type} ('${tok.value}')`, tok);
    return null;
  }
  advance(state);
  return tok.value;
}

function checkDepth(state: ParserState, tok: Token): boolean {
  if (state.depth > MAX_DEPTH) {
    errorAt(state, "E903", `Nesting depth exceeds limit of ${MAX_DEPTH}`, tok);
    return false;
  }
  return true;
}

function validateIdent(state: ParserState, id: string, tok: Token): boolean {
  if (id.length > MAX_IDENT_LEN) {
    errorAt(state, "E203", `Identifier '${id}' exceeds maximum length of ${MAX_IDENT_LEN}`, tok);
    return false;
  }
  return true;
}

// ── File ─────────────────────────────────────────────────────────────────────

function parseFile(state: ParserState): DatroIR | null {
  skipNewlines(state);

  // Check for ERROR tokens from lexer early
  for (const tok of state.tokens) {
    if (tok.type === "ERROR" && tok.value.startsWith("E9")) {
      errorAt(state, tok.value.split(":")[0], tok.value, tok);
    }
  }

  // Magic header
  const headerTok = peek(state);
  if (headerTok.type !== "MAGIC_HEADER") {
    errorAt(state, "E100", `Missing magic header '#!DATRO'. Found: '${headerTok.value}'`, headerTok);
    return null;
  }
  advance(state);

  // Parse version from header
  const headerMatch = headerTok.value.match(/^#!DATRO\s+(\d+\.\d+)/);
  if (!headerMatch) {
    errorAt(state, "E100", `Malformed magic header: '${headerTok.value}'`, headerTok);
    return null;
  }
  const specVersion = headerMatch[1];

  // Warn if major version doesn't match expected "1"
  const majorVersion = parseInt(specVersion.split(".")[0], 10);
  if (majorVersion > 1) {
    warnAt(state, "W901", `Parser supports Datro 1.x but file specifies ${specVersion}`, headerTok);
  }

  const ir: DatroIR = {
    specVersion,
    nodes: [],
    edges: [],
    groups: [],
    constraints: [],
    imports: [],
  };

  let metaCount = 0;

  skipNewlines(state);

  while (peek(state).type !== "EOF") {
    skipNewlines(state);
    const tok = peek(state);

    if (tok.type === "EOF") break;

    if (tok.type === "ERROR") {
      errorAt(state, "E900", `Unexpected token: '${tok.value}'`, tok);
      advance(state);
      continue;
    }

    if (tok.type !== "IDENT") {
      if (tok.type !== "NEWLINE") {
        errorAt(state, "E900", `Unexpected token ${tok.type}: '${tok.value}'`, tok);
      }
      advance(state);
      continue;
    }

    const keyword = tok.value;

    if (keyword === "meta") {
      metaCount++;
      if (metaCount > 1) {
        errorAt(state, "E101", "Duplicate meta block", tok);
        skipBlock(state);
        continue;
      }
      const meta = parseMeta(state);
      if (meta) ir.meta = meta;
      continue;
    }

    if (keyword === "node") {
      if (state.nodeCount >= MAX_NODES) {
        errorAt(state, "E904", `Node count exceeds limit of ${MAX_NODES}`, tok);
        skipBlock(state);
        continue;
      }
      const node = parseNode(state);
      if (node) {
        ir.nodes.push(node);
        state.nodeCount++;
      }
      continue;
    }

    if (keyword === "edge") {
      if (state.edgeCount >= MAX_EDGES) {
        errorAt(state, "E905", `Edge count exceeds limit of ${MAX_EDGES}`, tok);
        skipBlock(state);
        continue;
      }
      const edge = parseEdge(state);
      if (edge) {
        ir.edges.push(edge);
        state.edgeCount++;
        // Bidirectional edges expand to two in exports but stay as one in IR
      }
      continue;
    }

    if (keyword === "group") {
      const group = parseGroup(state);
      if (group) ir.groups.push(group);
      continue;
    }

    if (keyword === "constraint") {
      const constraint = parseConstraint(state);
      if (constraint) ir.constraints.push(constraint);
      continue;
    }

    if (keyword === "import") {
      const imp = parseImport(state);
      if (imp) ir.imports.push(imp);
      continue;
    }

    if (keyword === "layout") {
      if (ir.layout) {
        warnAt(state, "W901", "Duplicate layout block — ignoring second", tok);
        skipBlock(state);
      } else {
        const layout = parseLayout(state);
        if (layout) ir.layout = layout;
      }
      continue;
    }

    if (keyword === "theme") {
      if (ir.theme) {
        warnAt(state, "W901", "Duplicate theme block — ignoring second", tok);
        skipBlock(state);
      } else {
        const theme = parseTheme(state);
        if (theme) ir.theme = theme;
      }
      continue;
    }

    if (keyword === "style") {
      if (ir.style) {
        warnAt(state, "W901", "Duplicate style block — ignoring second", tok);
        skipBlock(state);
      } else {
        const style = parseStyle(state);
        if (style) ir.style = style;
      }
      continue;
    }

    // Unknown top-level block — forward compatibility
    warnAt(state, "W901", `Unknown top-level block '${keyword}' — skipping (forward compatibility)`, tok);
    skipBlock(state);
  }

  return ir;
}

// ── Skip Block (error recovery) ───────────────────────────────────────────────

function skipBlock(state: ParserState): void {
  // Advance to LBRACE, then skip balanced braces
  while (peek(state).type !== "EOF" && peek(state).type !== "LBRACE") {
    advance(state);
  }
  if (peek(state).type === "LBRACE") {
    let depth = 0;
    do {
      const tok = advance(state);
      if (tok.type === "LBRACE") depth++;
      else if (tok.type === "RBRACE") depth--;
    } while (depth > 0 && peek(state).type !== "EOF");
  }
}

// ── Attribute Block ───────────────────────────────────────────────────────────

function parseAttrBlock(state: ParserState): AttrMap {
  const attrs: AttrMap = {};
  // Expect {
  skipNewlines(state);
  if (peek(state).type !== "LBRACE") return attrs;
  advance(state); // consume {
  state.depth++;

  if (!checkDepth(state, peek(state))) {
    skipToRBrace(state);
    state.depth--;
    return attrs;
  }

  skipNewlines(state);
  while (peek(state).type !== "RBRACE" && peek(state).type !== "EOF") {
    skipNewlines(state);
    if (peek(state).type === "RBRACE") break;

    const keyTok = peek(state);
    if (keyTok.type !== "IDENT") {
      errorAt(state, "E900", `Expected attribute key, got ${keyTok.type}: '${keyTok.value}'`, keyTok);
      advance(state);
      skipNewlines(state);
      continue;
    }
    advance(state); // consume key

    skipNewlines(state);
    if (expect(state, "COLON", "E900") === null) {
      skipNewlines(state);
      continue;
    }

    skipNewlines(state);
    const val = parseValue(state);
    attrs[keyTok.value] = val;

    skipNewlines(state);
  }

  if (peek(state).type === "RBRACE") advance(state); // consume }
  state.depth--;
  return attrs;
}

function skipToRBrace(state: ParserState): void {
  let depth = 1;
  while (peek(state).type !== "EOF" && depth > 0) {
    const tok = advance(state);
    if (tok.type === "LBRACE") depth++;
    else if (tok.type === "RBRACE") depth--;
  }
}

// ── Value Parsing ─────────────────────────────────────────────────────────────

function parseValue(state: ParserState): AttrValue {
  skipNewlines(state);
  const tok = peek(state);

  if (tok.type === "STRING") {
    advance(state);
    return tok.value;
  }

  if (tok.type === "NUMBER") {
    advance(state);
    return parseFloat(tok.value);
  }

  if (tok.type === "BOOL") {
    advance(state);
    return tok.value === "true";
  }

  if (tok.type === "NULL") {
    advance(state);
    return null;
  }

  if (tok.type === "LBRACKET") {
    return parseList(state);
  }

  // Bare IDENT as a string value (for enums: type: service, kind: query, severity: error, etc.)
  if (tok.type === "IDENT") {
    advance(state);
    return tok.value;
  }

  errorAt(state, "E900", `Expected value (string/number/bool/null/list), got ${tok.type}: '${tok.value}'`, tok);
  advance(state);
  return null;
}

function parseList(state: ParserState): AttrValue[] {
  advance(state); // consume [
  const items: AttrValue[] = [];

  skipNewlines(state);
  while (peek(state).type !== "RBRACKET" && peek(state).type !== "EOF") {
    const val = parseValue(state);
    items.push(val);
    skipNewlines(state);
    if (peek(state).type === "COMMA") {
      advance(state); // consume ,
      skipNewlines(state);
    } else {
      break;
    }
  }

  if (peek(state).type === "RBRACKET") advance(state); // consume ]
  else errorAt(state, "E901", "Unclosed list '['");

  return items;
}

// ── Meta Block ────────────────────────────────────────────────────────────────

function parseMeta(state: ParserState): IRMeta | null {
  const startLoc = peek(state).loc;
  advance(state); // consume 'meta'
  skipNewlines(state);

  const lbrace = expect(state, "LBRACE", "E900");
  if (!lbrace) return null;

  state.depth++;
  const meta: IRMeta = { attrs: {} };

  skipNewlines(state);
  while (peek(state).type !== "RBRACE" && peek(state).type !== "EOF") {
    skipNewlines(state);
    if (peek(state).type === "RBRACE") break;

    const keyTok = peek(state);
    if (keyTok.type !== "IDENT") {
      errorAt(state, "E900", `Expected field name, got ${keyTok.type}`, keyTok);
      advance(state);
      continue;
    }
    advance(state);

    skipNewlines(state);
    if (expect(state, "COLON", "E900") === null) { skipNewlines(state); continue; }
    skipNewlines(state);

    switch (keyTok.value) {
      case "id": {
        const v = parseValue(state);
        if (typeof v === "string") meta.id = v;
        break;
      }
      case "title": {
        const v = parseValue(state);
        if (typeof v === "string") meta.title = v;
        break;
      }
      case "version": {
        const v = parseValue(state);
        if (typeof v === "string") meta.version = v;
        break;
      }
      case "description": {
        const v = parseValue(state);
        if (typeof v === "string") meta.description = v;
        break;
      }
      case "author": {
        const v = parseValue(state);
        if (typeof v === "string") meta.author = v;
        break;
      }
      case "owner": {
        const v = parseValue(state);
        if (typeof v === "string") meta.owner = v;
        break;
      }
      case "sla": {
        const v = parseValue(state);
        if (typeof v === "string") meta.sla = v;
        break;
      }
      case "criticality": {
        const v = parseValue(state);
        if (typeof v === "string") meta.criticality = v;
        break;
      }
      case "tags": {
        const v = parseValue(state);
        if (Array.isArray(v)) meta.tags = v.filter((x): x is string => typeof x === "string");
        break;
      }
      case "created_at": {
        const v = parseValue(state);
        if (typeof v === "string") meta.createdAt = v;
        break;
      }
      default: {
        const v = parseValue(state);
        meta.attrs[keyTok.value] = v;
        break;
      }
    }

    skipNewlines(state);
  }

  state.depth--;
  if (peek(state).type === "RBRACE") advance(state);
  return meta;
}

// ── Node Block ────────────────────────────────────────────────────────────────

function parseNode(state: ParserState): IRNode | null {
  const startTok = peek(state);
  advance(state); // consume 'node'
  skipNewlines(state);

  const idTok = peek(state);
  const id = expectIdent(state, "E200");
  if (!id) return null;
  if (!validateIdent(state, id, idTok)) return null;

  skipNewlines(state);
  if (expect(state, "LBRACE", "E900") === null) return null;

  state.depth++;
  const node: IRNode = {
    id,
    label: id,    // default
    type: "unknown",
    attrs: {},
  };

  skipNewlines(state);
  while (peek(state).type !== "RBRACE" && peek(state).type !== "EOF") {
    skipNewlines(state);
    if (peek(state).type === "RBRACE") break;

    const keyTok = peek(state);
    if (keyTok.type !== "IDENT") {
      errorAt(state, "E900", `Expected field name, got ${keyTok.type}`, keyTok);
      advance(state);
      continue;
    }
    advance(state);

    // 'attrs' uses a block directly (no colon): attrs { ... }
    if (keyTok.value === "attrs") {
      skipNewlines(state);
      const nested = parseAttrBlock(state);
      Object.assign(node.attrs, nested);
      skipNewlines(state);
      continue;
    }

    skipNewlines(state);
    if (expect(state, "COLON", "E900") === null) { skipNewlines(state); continue; }
    skipNewlines(state);

    switch (keyTok.value) {
      case "label": {
        const v = parseValue(state);
        if (typeof v === "string") node.label = v;
        break;
      }
      case "type": {
        const typeTok = peek(state);
        const v = parseValue(state);
        if (typeof v === "string") {
          if (isKnownNodeType(v)) {
            node.type = v;
          } else {
            warnAt(state, "W902", `Unknown node type '${v}' — treating as 'unknown'`, typeTok);
            node.type = "unknown";
          }
        }
        break;
      }
      case "group": {
        const v = parseValue(state);
        if (typeof v === "string") node.group = v;
        break;
      }
      default: {
        const v = parseValue(state);
        node.attrs[keyTok.value] = v;
        break;
      }
    }

    skipNewlines(state);
  }

  state.depth--;
  if (peek(state).type === "RBRACE") advance(state);
  return node;
}

// ── Edge Block ────────────────────────────────────────────────────────────────

function parseEdge(state: ParserState): IREdge | null {
  advance(state); // consume 'edge'
  skipNewlines(state);

  // from
  const fromTok = peek(state);
  const fromId = expectIdent(state, "E301");
  if (!fromId) return null;

  skipNewlines(state);

  // direction operator
  const dirTok = peek(state);
  let direction: EdgeDirection;
  if (dirTok.type === "ARROW") {
    direction = "->";
    advance(state);
  } else if (dirTok.type === "BIDIRECTIONAL") {
    direction = "<->";
    advance(state);
  } else if (dirTok.type === "UNDIRECTED") {
    direction = "--";
    advance(state);
  } else {
    errorAt(state, "E900", `Expected edge direction (->, <->, --) but got ${dirTok.type}`, dirTok);
    return null;
  }

  skipNewlines(state);

  // to
  const toId = expectIdent(state, "E302");
  if (!toId) return null;

  const edge: IREdge = {
    from: fromId,
    to: toId,
    direction,
    kind: "unknown",
    weight: 1.0,
    async: false,
    attrs: {},
  };

  // Optional block
  skipNewlines(state);
  if (peek(state).type !== "LBRACE") {
    return edge; // edge without block is valid
  }

  advance(state); // consume {
  state.depth++;

  skipNewlines(state);
  while (peek(state).type !== "RBRACE" && peek(state).type !== "EOF") {
    skipNewlines(state);
    if (peek(state).type === "RBRACE") break;

    const keyTok = peek(state);
    if (keyTok.type !== "IDENT") {
      errorAt(state, "E900", `Expected edge field, got ${keyTok.type}`, keyTok);
      advance(state);
      continue;
    }
    advance(state);

    skipNewlines(state);
    if (expect(state, "COLON", "E900") === null) { skipNewlines(state); continue; }
    skipNewlines(state);

    switch (keyTok.value) {
      case "kind": {
        const kindTok = peek(state);
        const v = parseValue(state);
        if (typeof v === "string") {
          if (isKnownEdgeKind(v)) {
            edge.kind = v;
          } else {
            warnAt(state, "W903", `Unknown edge kind '${v}' — treating as 'unknown'`, kindTok);
            edge.kind = "unknown";
          }
        }
        break;
      }
      case "label": {
        const v = parseValue(state);
        if (typeof v === "string") edge.label = v;
        break;
      }
      case "weight": {
        const v = parseValue(state);
        if (typeof v === "number") {
          if (v < 0) {
            errorAt(state, "E303", "Edge weight must be a non-negative number", keyTok);
          } else {
            edge.weight = v;
          }
        }
        break;
      }
      case "async": {
        const v = parseValue(state);
        if (typeof v === "boolean") edge.async = v;
        break;
      }
      default: {
        const v = parseValue(state);
        edge.attrs[keyTok.value] = v;
        break;
      }
    }

    skipNewlines(state);
  }

  state.depth--;
  if (peek(state).type === "RBRACE") advance(state);
  return edge;
}

// ── Group Block ───────────────────────────────────────────────────────────────

function parseGroup(state: ParserState): IRGroup | null {
  advance(state); // consume 'group'
  skipNewlines(state);

  const idTok = peek(state);
  const id = expectIdent(state, "E400");
  if (!id) return null;

  skipNewlines(state);
  if (expect(state, "LBRACE", "E900") === null) return null;

  state.depth++;
  const group: IRGroup = {
    id,
    label: id,
    members: [],
    attrs: {},
  };

  skipNewlines(state);
  while (peek(state).type !== "RBRACE" && peek(state).type !== "EOF") {
    skipNewlines(state);
    if (peek(state).type === "RBRACE") break;

    const keyTok = peek(state);
    if (keyTok.type !== "IDENT") {
      errorAt(state, "E900", `Expected field, got ${keyTok.type}`, keyTok);
      advance(state);
      continue;
    }
    advance(state);

    skipNewlines(state);
    if (expect(state, "COLON", "E900") === null) { skipNewlines(state); continue; }
    skipNewlines(state);

    switch (keyTok.value) {
      case "label": {
        const v = parseValue(state);
        if (typeof v === "string") group.label = v;
        break;
      }
      case "members": {
        // Parse list of identifiers
        if (peek(state).type === "LBRACKET") {
          advance(state); // [
          skipNewlines(state);
          while (peek(state).type !== "RBRACKET" && peek(state).type !== "EOF") {
            skipNewlines(state);
            const memberTok = peek(state);
            if (memberTok.type === "IDENT") {
              group.members.push(memberTok.value);
              advance(state);
            } else if (memberTok.type === "STRING") {
              group.members.push(memberTok.value);
              advance(state);
            } else {
              errorAt(state, "E900", `Expected member identifier, got ${memberTok.type}`, memberTok);
              advance(state);
            }
            skipNewlines(state);
            if (peek(state).type === "COMMA") advance(state);
            skipNewlines(state);
          }
          if (peek(state).type === "RBRACKET") advance(state);
        }
        break;
      }
      default: {
        const v = parseValue(state);
        group.attrs[keyTok.value] = v;
        break;
      }
    }

    skipNewlines(state);
  }

  state.depth--;
  if (peek(state).type === "RBRACE") advance(state);
  return group;
}

// ── Constraint Block ──────────────────────────────────────────────────────────

function parseConstraint(state: ParserState): IRConstraint | null {
  advance(state); // consume 'constraint'
  skipNewlines(state);
  if (expect(state, "LBRACE", "E900") === null) return null;

  state.depth++;
  const constraint: IRConstraint = {
    severity: "error",
    rule: "",
    attrs: {},
  };

  skipNewlines(state);
  while (peek(state).type !== "RBRACE" && peek(state).type !== "EOF") {
    skipNewlines(state);
    if (peek(state).type === "RBRACE") break;

    const keyTok = peek(state);
    if (keyTok.type !== "IDENT") {
      errorAt(state, "E900", `Expected field, got ${keyTok.type}`, keyTok);
      advance(state);
      continue;
    }
    advance(state);

    skipNewlines(state);
    if (expect(state, "COLON", "E900") === null) { skipNewlines(state); continue; }
    skipNewlines(state);

    switch (keyTok.value) {
      case "id": {
        const v = parseValue(state);
        if (typeof v === "string") constraint.id = v;
        break;
      }
      case "rule": {
        const v = parseValue(state);
        if (typeof v === "string") constraint.rule = v;
        break;
      }
      case "message": {
        const v = parseValue(state);
        if (typeof v === "string") constraint.message = v;
        break;
      }
      case "severity": {
        const severityTok = peek(state);
        const v = parseValue(state);
        if (v === "error" || v === "warn") {
          constraint.severity = v;
        } else {
          warnAt(state, "W901", `Unknown severity '${v}', defaulting to 'error'`, severityTok);
        }
        break;
      }
      default: {
        const v = parseValue(state);
        constraint.attrs[keyTok.value] = v;
        break;
      }
    }

    skipNewlines(state);
  }

  state.depth--;
  if (peek(state).type === "RBRACE") advance(state);

  if (!constraint.rule) {
    errorAt(state, "E500", "Constraint block missing required 'rule' field");
    return null;
  }

  return constraint;
}

// ── Import Block ──────────────────────────────────────────────────────────────
// Syntax:
//   import "path/to/file.dtro"
//   import "path/to/file.dtro" as namespace
//   import "path/to/file.dtro" expose [id1, id2]
//   import "path/to/file.dtro" as ns expose [id1]

function parseImport(state: ParserState): IRImport | null {
  const startTok = peek(state);
  advance(state); // consume 'import'
  skipNewlines(state);

  // Expect path string
  const pathTok = peek(state);
  if (pathTok.type !== "STRING") {
    errorAt(state, "E600", `Expected import path string, got ${pathTok.type}`, pathTok);
    return null;
  }
  advance(state);
  const path = pathTok.value;

  if (!path) {
    errorAt(state, "E600", "Import path must not be empty", pathTok);
    return null;
  }

  const imp: IRImport = { path };

  // Optional: `as alias`
  skipNewlines(state);
  if (peek(state).type === "IDENT" && peek(state).value === "as") {
    advance(state); // consume 'as'
    skipNewlines(state);
    const aliasTok = peek(state);
    if (aliasTok.type !== "IDENT") {
      errorAt(state, "E600", `Expected alias identifier after 'as', got ${aliasTok.type}`, aliasTok);
      return imp;
    }
    imp.alias = aliasTok.value;
    advance(state);
    skipNewlines(state);
  }

  // Optional: `expose [id1, id2, ...]`
  if (peek(state).type === "IDENT" && peek(state).value === "expose") {
    advance(state); // consume 'expose'
    skipNewlines(state);
    if (peek(state).type === "LBRACKET") {
      advance(state); // consume [
      const ids: string[] = [];
      skipNewlines(state);
      while (peek(state).type !== "RBRACKET" && peek(state).type !== "EOF") {
        const idTok = peek(state);
        if (idTok.type === "IDENT") {
          ids.push(idTok.value);
          advance(state);
        } else {
          errorAt(state, "E600", `Expected identifier in expose list, got ${idTok.type}`, idTok);
          advance(state);
        }
        skipNewlines(state);
        if (peek(state).type === "COMMA") advance(state);
        skipNewlines(state);
      }
      if (peek(state).type === "RBRACKET") advance(state);
      imp.expose = ids;
    }
  }

  return imp;
}

// ── Layout Block ──────────────────────────────────────────────────────────────
// Syntax:
//   layout {
//     direction: LR
//     algo: dagre
//     node_sep: 40
//     rank_sep: 80
//     margin: 20
//     cluster_padding: 15
//   }

const VALID_DIRECTIONS = new Set(["LR", "RL", "TB", "BT"]);
const VALID_ALGOS      = new Set(["dagre", "dot", "elk", "force", "none"]);

function parseLayout(state: ParserState): IRLayout | null {
  advance(state); // consume 'layout'
  skipNewlines(state);
  if (expect(state, "LBRACE", "E900") === null) return null;

  state.depth++;
  const layout: IRLayout = {};

  skipNewlines(state);
  while (peek(state).type !== "RBRACE" && peek(state).type !== "EOF") {
    skipNewlines(state);
    if (peek(state).type === "RBRACE") break;

    const keyTok = peek(state);
    if (keyTok.type !== "IDENT") { errorAt(state, "E900", `Expected field, got ${keyTok.type}`, keyTok); advance(state); continue; }
    advance(state);

    skipNewlines(state);
    if (expect(state, "COLON", "E900") === null) { skipNewlines(state); continue; }
    skipNewlines(state);

    const v = parseValue(state);

    switch (keyTok.value) {
      case "direction":
        if (typeof v === "string") {
          if (VALID_DIRECTIONS.has(v)) layout.direction = v as any;
          else warnAt(state, "W901", `Unknown layout direction '${v}', expected LR|RL|TB|BT`, keyTok);
        }
        break;
      case "algo":
        if (typeof v === "string") {
          if (VALID_ALGOS.has(v)) layout.algo = v as any;
          else warnAt(state, "W901", `Unknown layout algo '${v}'`, keyTok);
        }
        break;
      case "node_sep":  if (typeof v === "number") layout.nodeSep = v; break;
      case "rank_sep":  if (typeof v === "number") layout.rankSep = v; break;
      case "margin":    if (typeof v === "number") layout.margin = v; break;
      case "cluster_padding": if (typeof v === "number") layout.clusterPadding = v; break;
      default: break; // ignore unknown layout fields for forward compat
    }
    skipNewlines(state);
  }

  state.depth--;
  if (peek(state).type === "RBRACE") advance(state);
  return layout;
}

// ── Theme Block ───────────────────────────────────────────────────────────────
// Syntax:
//   theme {
//     name: "company-brand"
//     palette {
//       service: "#D0E8FF"
//       database: "#FFE8C0"
//       primary: "#4A90E2"
//     }
//     typography {
//       font_family: "Inter, Helvetica"
//       node_font_size: 12
//       edge_font_size: 10
//       label_font_weight: "bold"
//     }
//     accessibility {
//       min_contrast: AA
//       max_label_length: 60
//     }
//   }

function parseTheme(state: ParserState): IRTheme | null {
  advance(state); // consume 'theme'
  skipNewlines(state);
  if (expect(state, "LBRACE", "E900") === null) return null;

  state.depth++;
  const theme: IRTheme = { palette: {} };

  skipNewlines(state);
  while (peek(state).type !== "RBRACE" && peek(state).type !== "EOF") {
    skipNewlines(state);
    if (peek(state).type === "RBRACE") break;

    const keyTok = peek(state);
    if (keyTok.type !== "IDENT") { errorAt(state, "E900", `Expected field, got ${keyTok.type}`, keyTok); advance(state); continue; }
    advance(state);

    // Sub-blocks: palette, typography, accessibility — no colon
    if (keyTok.value === "palette") {
      skipNewlines(state);
      const attrs = parseAttrBlock(state);
      // Validate hex colors and merge into palette
      for (const [k, v] of Object.entries(attrs)) {
        if (typeof v === "string") {
          if (!isValidHex(v)) {
            warnAt(state, "W602", `Theme palette color '${k}: ${v}' is not a valid hex color`);
          }
          theme.palette[k] = v;
        }
      }
      skipNewlines(state);
      continue;
    }

    if (keyTok.value === "typography") {
      skipNewlines(state);
      const attrs = parseAttrBlock(state);
      theme.typography = {
        fontFamily:      typeof attrs["font_family"]      === "string" ? attrs["font_family"] : undefined,
        nodeFontSize:    typeof attrs["node_font_size"]   === "number" ? attrs["node_font_size"] : undefined,
        edgeFontSize:    typeof attrs["edge_font_size"]   === "number" ? attrs["edge_font_size"] : undefined,
        labelFontWeight: typeof attrs["label_font_weight"] === "string" ? attrs["label_font_weight"] : undefined,
      };
      skipNewlines(state);
      continue;
    }

    if (keyTok.value === "accessibility") {
      skipNewlines(state);
      const attrs = parseAttrBlock(state);
      const mc = attrs["min_contrast"];
      const ml = attrs["max_label_length"];
      theme.accessibility = {
        minContrast:     (mc === "AA" || mc === "AAA" || mc === "none") ? mc : undefined,
        maxLabelLength:  typeof ml === "number" ? ml : undefined,
      };
      skipNewlines(state);
      continue;
    }

    // Regular key: value (e.g., name: "brand")
    skipNewlines(state);
    if (expect(state, "COLON", "E900") === null) { skipNewlines(state); continue; }
    skipNewlines(state);
    const v = parseValue(state);
    if (keyTok.value === "name" && typeof v === "string") theme.name = v;
    skipNewlines(state);
  }

  state.depth--;
  if (peek(state).type === "RBRACE") advance(state);
  return theme;
}

function isValidHex(s: string): boolean {
  return /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(s);
}

// ── Style Block ───────────────────────────────────────────────────────────────
// Syntax:
//   style {
//     by_type {
//       database { fill: "#FFE8C0"  stroke: "#CC8800" }
//       external { fill: "#E0E0E0"  border_style: dashed }
//     }
//     by_id {
//       critical_api { fill: "#FFD0D0"  stroke_width: 2 }
//     }
//     by_edge_kind {
//       query { color: "#E07030"  width: 2 }
//     }
//     by_edge_attr {
//       async { dash: true }
//     }
//   }

function parseStyle(state: ParserState): IRStyle | null {
  advance(state); // consume 'style'
  skipNewlines(state);
  if (expect(state, "LBRACE", "E900") === null) return null;

  state.depth++;
  const style: IRStyle = {
    byType:     {},
    byId:       {},
    byEdgeKind: {},
    byEdgeAttr: {},
  };

  skipNewlines(state);
  while (peek(state).type !== "RBRACE" && peek(state).type !== "EOF") {
    skipNewlines(state);
    if (peek(state).type === "RBRACE") break;

    const sectionTok = peek(state);
    if (sectionTok.type !== "IDENT") {
      errorAt(state, "E900", `Expected section name (by_type|by_id|by_edge_kind|by_edge_attr), got ${sectionTok.type}`, sectionTok);
      advance(state);
      continue;
    }
    advance(state);
    skipNewlines(state);

    // Expect the section brace
    if (expect(state, "LBRACE", "E900") === null) { skipNewlines(state); continue; }
    state.depth++;

    let target: Record<string, StyleProperties>;
    switch (sectionTok.value) {
      case "by_type":      target = style.byType;     break;
      case "by_id":        target = style.byId;       break;
      case "by_edge_kind": target = style.byEdgeKind; break;
      case "by_edge_attr": target = style.byEdgeAttr; break;
      default:
        warnAt(state, "W901", `Unknown style section '${sectionTok.value}', expected by_type|by_id|by_edge_kind|by_edge_attr`, sectionTok);
        skipToRBrace(state);
        state.depth--;
        skipNewlines(state);
        continue;
    }

    // Parse named sub-blocks: database { fill: "..." }
    skipNewlines(state);
    while (peek(state).type !== "RBRACE" && peek(state).type !== "EOF") {
      skipNewlines(state);
      if (peek(state).type === "RBRACE") break;

      const nameTok = peek(state);
      if (nameTok.type !== "IDENT") {
        errorAt(state, "E900", `Expected style key identifier, got ${nameTok.type}`, nameTok);
        advance(state);
        continue;
      }
      advance(state);
      skipNewlines(state);

      // Parse the property block for this key
      const rawAttrs = parseAttrBlock(state);
      // Convert AttrMap → StyleProperties (same types, just narrower)
      const props: StyleProperties = {};
      for (const [k, v] of Object.entries(rawAttrs)) {
        if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
          props[k] = v;
        }
      }
      target[nameTok.value] = props;
      skipNewlines(state);
    }

    state.depth--;
    if (peek(state).type === "RBRACE") advance(state);
    skipNewlines(state);
  }

  state.depth--;
  if (peek(state).type === "RBRACE") advance(state);
  return style;
}
