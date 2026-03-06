/**
 * Datro Validator
 *
 * Two-pass validation over a parsed IR:
 *   Pass 1 — Structural: IDs, references, types, attribute values
 *   Pass 2 — Semantic:   constraint rules, domain rules
 *
 * Returns Diagnostic[] with severity error | warn | info.
 * Never throws.
 */

import {
  DatroIR, IRNode, IREdge, IRGroup, IRConstraint,
  IRTheme, IRStyle, StyleProperties,
  Diagnostic, NodeType, DiagnosticSeverity, AccessibilityLevel,
} from "../ir/types";
import { contrastRatio, WCAG_AA_NORMAL, WCAG_AAA_NORMAL } from "../theme/contrast";

// ── Public API ─────────────────────────────────────────────────────────────────

export interface ValidationResult {
  diagnostics: Diagnostic[];
  ok: boolean; // no error-severity diagnostics
}

export function validate(ir: DatroIR): ValidationResult {
  const diags: Diagnostic[] = [];

  structuralValidation(ir, diags);
  semanticValidation(ir, diags);
  infoHints(ir, diags);
  accessibilityValidation(ir, diags);

  return {
    diagnostics: diags,
    ok: !diags.some(d => d.severity === "error"),
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function err(diags: Diagnostic[], code: string, message: string): void {
  diags.push({ code, severity: "error", message });
}

function warn(diags: Diagnostic[], code: string, message: string): void {
  diags.push({ code, severity: "warn", message });
}

function info(diags: Diagnostic[], code: string, message: string): void {
  diags.push({ code, severity: "info", message });
}

// ── Pass 1: Structural Validation ─────────────────────────────────────────────

function structuralValidation(ir: DatroIR, diags: Diagnostic[]): void {
  const nodeIds    = new Set<string>();
  const groupIds   = new Set<string>();
  const edgeSigs   = new Set<string>();     // for duplicate edge detection

  // ── Nodes ──────────────────────────────────────────────────────────────────

  for (const node of ir.nodes) {
    // Duplicate node ID
    if (nodeIds.has(node.id)) {
      err(diags, "E201", `Duplicate node id: '${node.id}'`);
    } else {
      nodeIds.add(node.id);
    }
  }

  // ── Groups ─────────────────────────────────────────────────────────────────

  for (const group of ir.groups) {
    if (groupIds.has(group.id)) {
      err(diags, "E401", `Duplicate group id: '${group.id}'`);
    } else {
      groupIds.add(group.id);
    }
  }

  // ── Node → Group reference resolution ─────────────────────────────────────

  // Build complete set of valid group IDs before checking
  const allGroupIds = new Set(ir.groups.map(g => g.id));

  // Track group membership for conflict detection
  const nodeGroupMap = new Map<string, string>(); // nodeId → groupId

  // Memberships declared via node { group: X }
  for (const node of ir.nodes) {
    if (node.group !== undefined) {
      if (!allGroupIds.has(node.group)) {
        err(diags, "E202", `Node '${node.id}' references unknown group: '${node.group}'`);
      } else {
        nodeGroupMap.set(node.id, node.group);
      }
    }
  }

  // Memberships declared via group { members: [...] }
  for (const group of ir.groups) {
    for (const memberId of group.members) {
      // A member can be a node or another group (nested groups)
      const isNodeMember  = ir.nodes.some(n => n.id === memberId);
      const isGroupMember = allGroupIds.has(memberId);

      if (!isNodeMember && !isGroupMember) {
        err(diags, "E402", `Group '${group.id}' members references unknown id: '${memberId}'`);
        continue;
      }

      if (isNodeMember) {
        const existing = nodeGroupMap.get(memberId);
        if (existing && existing !== group.id) {
          err(diags, "E403", `Node '${memberId}' is assigned to multiple groups: '${existing}' and '${group.id}'`);
        } else {
          nodeGroupMap.set(memberId, group.id);
        }
      }
    }

    // Empty group is informational
    if (group.members.length === 0) {
      info(diags, "I002", `Empty group: '${group.id}'`);
    }
  }

  // ── Circular group nesting ─────────────────────────────────────────────────

  detectCircularGroups(ir.groups, diags);

  // ── Edges ──────────────────────────────────────────────────────────────────

  for (const edge of ir.edges) {
    // Both endpoints must exist
    if (!nodeIds.has(edge.from)) {
      err(diags, "E301", `Edge 'from' node not found: '${edge.from}'`);
    }
    if (!nodeIds.has(edge.to)) {
      err(diags, "E302", `Edge 'to' node not found: '${edge.to}'`);
    }

    // Weight validation
    if (edge.weight < 0) {
      err(diags, "E303", `Edge weight must be non-negative (from '${edge.from}' to '${edge.to}')`);
    }

    // Duplicate edge detection
    const sig = `${edge.from}|${edge.to}|${edge.kind}|${edge.label ?? ""}`;
    if (edgeSigs.has(sig)) {
      warn(diags, "W301", `Duplicate edge: '${edge.from}' -> '${edge.to}' [kind=${edge.kind}${edge.label ? `, label=${edge.label}` : ""}]`);
    } else {
      edgeSigs.add(sig);
    }
  }

  // ── Meta ───────────────────────────────────────────────────────────────────

  if (!ir.meta) {
    info(diags, "I003", "No meta block found — consider adding one for documentation");
  }
}

// ── Circular Group Detection (DFS) ────────────────────────────────────────────

function detectCircularGroups(groups: IRGroup[], diags: Diagnostic[]): void {
  const groupMap = new Map<string, IRGroup>(groups.map(g => [g.id, g]));
  const visited  = new Set<string>();
  const inStack  = new Set<string>();

  function dfs(id: string): void {
    if (inStack.has(id)) {
      err(diags, "E404", `Circular group nesting involving '${id}'`);
      return;
    }
    if (visited.has(id)) return;

    visited.add(id);
    inStack.add(id);

    const group = groupMap.get(id);
    if (group) {
      for (const memberId of group.members) {
        if (groupMap.has(memberId)) {
          dfs(memberId);
        }
      }
    }

    inStack.delete(id);
  }

  for (const group of groups) {
    dfs(group.id);
  }
}

// ── Pass 2: Semantic Validation ───────────────────────────────────────────────

/**
 * Constraint rule grammar:
 *   RULE = SUBJECT VERB OBJECT
 *   SUBJECT/OBJECT = node_type | group_id | '*'
 *   VERB = '!->' | '->' | '!<->' | '<->' | '!in' | 'in'
 */

interface ParsedRule {
  subject: string;
  verb: string;
  object: string;
}

const VALID_VERBS = new Set(["!->", "->", "!<->", "<->", "!in", "in"]);

function parseRule(rule: string): ParsedRule | null {
  const trimmed = rule.trim();

  // Try multi-char verbs first (order matters)
  for (const verb of ["!->", "!<->", "<->", "->", "!in", "in"]) {
    const idx = trimmed.indexOf(verb);
    if (idx !== -1) {
      const subject = trimmed.slice(0, idx).trim();
      const object  = trimmed.slice(idx + verb.length).trim();
      if (subject && object) {
        return { subject, verb, object };
      }
    }
  }

  return null;
}

function semanticValidation(ir: DatroIR, diags: Diagnostic[]): void {
  if (ir.constraints.length === 0) return;

  // Build lookup maps
  const nodeById   = new Map<string, IRNode>(ir.nodes.map(n => [n.id, n]));
  const groupById  = new Map<string, IRGroup>(ir.groups.map(g => [g.id, g]));

  // Expand group members to node IDs (recursively)
  function groupNodeIds(groupId: string, visited = new Set<string>()): Set<string> {
    if (visited.has(groupId)) return new Set();
    visited.add(groupId);
    const group = groupById.get(groupId);
    if (!group) return new Set();
    const result = new Set<string>();
    for (const memberId of group.members) {
      if (nodeById.has(memberId)) {
        result.add(memberId);
      } else if (groupById.has(memberId)) {
        for (const id of groupNodeIds(memberId, visited)) result.add(id);
      }
    }
    return result;
  }

  // Resolve subject/object to a set of node IDs
  function resolveSubject(token: string): Set<string> {
    if (token === "*") return new Set(ir.nodes.map(n => n.id));
    // Try as node type
    if (ir.nodes.some(n => n.type === token)) {
      return new Set(ir.nodes.filter(n => n.type === token).map(n => n.id));
    }
    // Try as group id
    if (groupById.has(token)) {
      return groupNodeIds(token);
    }
    // Unknown
    return new Set();
  }

  for (const constraint of ir.constraints) {
    const parsed = parseRule(constraint.rule);

    if (!parsed) {
      // Try a looser split to detect unknown verb (3 tokens, middle is unknown)
      const parts = constraint.rule.trim().split(/\s+/);
      if (parts.length === 3 && !VALID_VERBS.has(parts[1])) {
        warn(diags, "W501", `Unknown constraint rule verb: '${parts[1]}' in rule '${constraint.rule}'`);
      } else {
        err(diags, "E500", `Constraint rule syntax error: '${constraint.rule}'`);
      }
      continue;
    }

    if (!VALID_VERBS.has(parsed.verb)) {
      warn(diags, "W501", `Unknown constraint rule verb: '${parsed.verb}' in rule '${constraint.rule}'`);
      continue;
    }

    const severity: DiagnosticSeverity = constraint.severity === "warn" ? "warn" : "error";
    const message = constraint.message ?? `Constraint violated: ${constraint.rule}`;

    evaluateConstraint(ir, parsed, severity, message, resolveSubject, diags);
  }
}

function evaluateConstraint(
  ir: DatroIR,
  rule: ParsedRule,
  severity: DiagnosticSeverity,
  message: string,
  resolveSubject: (token: string) => Set<string>,
  diags: Diagnostic[],
): void {
  const subjects = resolveSubject(rule.subject);
  const objects  = resolveSubject(rule.object);

  switch (rule.verb) {
    case "!->": {
      // No subject node may have a -> edge to any object node
      for (const edge of ir.edges) {
        if ((edge.direction === "->" || edge.direction === "<->") &&
            subjects.has(edge.from) && objects.has(edge.to)) {
          diags.push({
            code: "E501",
            severity,
            message: `${message} (violation: '${edge.from}' -> '${edge.to}')`,
            span: edge.span,
          });
        }
      }
      break;
    }

    case "->": {
      // Every subject node must have at least one -> edge to an object node
      for (const subjectId of subjects) {
        const hasEdge = ir.edges.some(e =>
          (e.direction === "->" || e.direction === "<->") &&
          e.from === subjectId && objects.has(e.to)
        );
        if (!hasEdge) {
          diags.push({
            code: "E501",
            severity,
            message: `${message} (node '${subjectId}' has no edge to ${rule.object})`,
          });
        }
      }
      break;
    }

    case "!<->": {
      // No bidirectional edge between subjects and objects
      for (const edge of ir.edges) {
        if (edge.direction === "<->" &&
            ((subjects.has(edge.from) && objects.has(edge.to)) ||
             (subjects.has(edge.to) && objects.has(edge.from)))) {
          diags.push({
            code: "E501",
            severity,
            message: `${message} (violation: '${edge.from}' <-> '${edge.to}')`,
          });
        }
      }
      break;
    }

    case "<->": {
      // Every subject must have a bidirectional edge to some object
      for (const subjectId of subjects) {
        const hasEdge = ir.edges.some(e =>
          e.direction === "<->" &&
          ((e.from === subjectId && objects.has(e.to)) ||
           (e.to === subjectId && objects.has(e.from)))
        );
        if (!hasEdge) {
          diags.push({ code: "E501", severity, message: `${message} (node '${subjectId}')` });
        }
      }
      break;
    }

    case "!in": {
      // No subject node may be in the object group — object here is a group ID
      for (const edge of ir.edges) {
        if (subjects.has(edge.from) && objects.has(edge.to)) {
          diags.push({ code: "E501", severity, message: `${message}` });
          break;
        }
      }
      break;
    }

    case "in": {
      // Every subject must be in the object group — validate membership
      for (const subjectId of subjects) {
        if (!objects.has(subjectId)) {
          diags.push({ code: "E501", severity, message: `${message} (node '${subjectId}' not in group '${rule.object}')` });
        }
      }
      break;
    }
  }
}

// ── Pass 3: Info Hints ────────────────────────────────────────────────────────

function infoHints(ir: DatroIR, diags: Diagnostic[]): void {
  // Isolated nodes (no edges)
  const connectedNodes = new Set<string>();
  for (const edge of ir.edges) {
    connectedNodes.add(edge.from);
    connectedNodes.add(edge.to);
  }

  for (const node of ir.nodes) {
    if (!connectedNodes.has(node.id)) {
      info(diags, "I001", `Isolated node (no edges): '${node.id}'`);
    }
  }
}

// ── Pass 4: Accessibility Validation ─────────────────────────────────────────
// Addresses Mermaid gap N — accessibility/contrast is never enforced in Mermaid.
//
// Warning codes:
//   W601 — Node label exceeds max length (default: 80 chars)
//   W602 — Colour pair does not meet WCAG AA (4.5:1)
//   W603 — Colour pair does not meet WCAG AAA (7.0:1)
//   I601 — No theme defined, accessibility colours cannot be verified

const DEFAULT_MAX_LABEL_LENGTH = 80;
const DEFAULT_BG_COLOR = "#FFFFFF";

function accessibilityValidation(ir: DatroIR, diags: Diagnostic[]): void {
  const theme = ir.theme;
  const maxLabelLen = theme?.accessibility?.maxLabelLength ?? DEFAULT_MAX_LABEL_LENGTH;
  const minContrast: AccessibilityLevel = theme?.accessibility?.minContrast ?? "none";

  // W601 — label length
  for (const node of ir.nodes) {
    if (node.label.length > maxLabelLen) {
      warn(diags, "W601", `Node '${node.id}' label is ${node.label.length} characters (max ${maxLabelLen}): "${node.label.slice(0, 40)}..."`);
    }
  }

  // Colour contrast checks — only when a theme with a palette is defined
  if (!theme || Object.keys(theme.palette).length === 0) {
    if (minContrast !== "none") {
      info(diags, "I601", "No theme palette defined — accessibility colour contrast cannot be verified");
    }
    return;
  }

  if (minContrast === "none") return;

  const requiredRatio = minContrast === "AAA" ? WCAG_AAA_NORMAL : WCAG_AA_NORMAL;
  const levelName     = minContrast;

  // Check each palette colour against the default background
  const bg = theme.palette["background"] ?? DEFAULT_BG_COLOR;

  for (const [colorKey, colorHex] of Object.entries(theme.palette)) {
    if (colorKey === "background" || !colorHex.startsWith("#")) continue;

    const ratio = contrastRatio(colorHex, bg);
    if (ratio === null) continue;

    // We check fill colours against the background — if too low, it may indicate
    // the node fill blends into the page background (hard to distinguish)
    if (ratio < requiredRatio) {
      const code = minContrast === "AAA" ? "W603" : "W602";
      warn(diags, code,
        `Theme colour '${colorKey}: ${colorHex}' has contrast ratio ${ratio.toFixed(2)}:1 against background '${bg}' — below WCAG ${levelName} minimum (${requiredRatio}:1)`
      );
    }
  }

  // Check style overrides for fill colours
  if (ir.style) {
    checkStyleContrast(ir.style.byType,     "node type",   bg, requiredRatio, minContrast, diags);
    checkStyleContrast(ir.style.byId,       "node id",     bg, requiredRatio, minContrast, diags);
    checkStyleContrast(ir.style.byEdgeKind, "edge kind",   bg, requiredRatio, minContrast, diags);
  }
}

function checkStyleContrast(
  rules: Record<string, StyleProperties>,
  contextLabel: string,
  bg: string,
  requiredRatio: number,
  levelName: AccessibilityLevel,
  diags: Diagnostic[],
): void {
  for (const [key, props] of Object.entries(rules)) {
    const fill = props["fill"];
    if (typeof fill !== "string" || !fill.startsWith("#")) continue;

    const ratio = contrastRatio(fill, bg);
    if (ratio === null) continue;

    if (ratio < requiredRatio) {
      const code = levelName === "AAA" ? "W603" : "W602";
      warn(diags, code,
        `Style '${contextLabel}.${key}' fill '${fill}' has contrast ratio ${ratio.toFixed(2)}:1 against background '${bg}' — below WCAG ${levelName} (${requiredRatio}:1)`
      );
    }
  }
}
