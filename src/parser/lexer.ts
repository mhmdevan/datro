/**
 * Datro Lexer
 *
 * Converts raw source text into a flat list of tokens.
 * Strips comments and handles BOM.
 * Never throws — returns error tokens for invalid input.
 */

import { Location } from "../ir/types";

// ── Token Types ───────────────────────────────────────────────────────────────

export type TokenType =
  | "MAGIC_HEADER"     // #!DATRO 1.0
  | "IDENT"            // node, edge, group, meta, constraint, or user identifier
  | "STRING"           // "hello world"
  | "NUMBER"           // 42, 3.14, -1
  | "BOOL"             // true, false
  | "NULL"             // null
  | "ARROW"            // ->
  | "BIDIRECTIONAL"    // <->
  | "UNDIRECTED"       // --
  | "LBRACE"           // {
  | "RBRACE"           // }
  | "LBRACKET"         // [
  | "RBRACKET"         // ]
  | "COLON"            // :
  | "COMMA"            // ,
  | "NEWLINE"          // \n
  | "EOF"
  | "ERROR";

export interface Token {
  type: TokenType;
  value: string;       // raw matched text
  loc: Location;       // start location
}

const RESERVED_WORDS = new Set([
  "meta", "node", "edge", "group", "constraint",
  "true", "false", "null",
]);

export function isReserved(word: string): boolean {
  return RESERVED_WORDS.has(word);
}

// ── Limits ───────────────────────────────────────────────────────────────────

const MAX_STRING_LEN = 4096;

// ── Lexer ────────────────────────────────────────────────────────────────────

export function tokenize(source: string): Token[] {
  // Strip BOM
  if (source.charCodeAt(0) === 0xfeff) {
    source = source.slice(1);
  }

  // Normalize CRLF
  source = source.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  const tokens: Token[] = [];
  let pos = 0;
  let line = 1;
  let col = 1;

  function loc(): Location {
    return { line, col, offset: pos };
  }

  function advance(n = 1): void {
    for (let i = 0; i < n; i++) {
      if (source[pos] === "\n") {
        line++;
        col = 1;
      } else {
        col++;
      }
      pos++;
    }
  }

  function peek(offset = 0): string {
    return source[pos + offset] ?? "";
  }

  function addToken(type: TokenType, value: string, startLoc: Location): void {
    tokens.push({ type, value, loc: startLoc });
  }

  function skipLineComment(): void {
    while (pos < source.length && source[pos] !== "\n") {
      advance();
    }
  }

  function readString(startLoc: Location): void {
    const quote = source[pos]; // always "
    advance(); // skip opening quote
    let str = "";
    let escape = false;

    while (pos < source.length) {
      const ch = source[pos];

      if (escape) {
        switch (ch) {
          case '"':  str += '"'; break;
          case '\\': str += '\\'; break;
          case 'n':  str += '\n'; break;
          case 't':  str += '\t'; break;
          case 'r':  str += '\r'; break;
          case 'u': {
            // \uXXXX
            const hex = source.slice(pos + 1, pos + 5);
            if (/^[0-9a-fA-F]{4}$/.test(hex)) {
              str += String.fromCharCode(parseInt(hex, 16));
              advance(4);
            } else {
              addToken("ERROR", `\\u${hex}`, startLoc);
              return;
            }
            break;
          }
          default:
            addToken("ERROR", `\\${ch}`, startLoc);
            return;
        }
        escape = false;
        advance();
        continue;
      }

      if (ch === "\\") {
        escape = true;
        advance();
        continue;
      }

      if (ch === quote) {
        advance(); // skip closing quote
        if (str.length > MAX_STRING_LEN) {
          addToken("ERROR", `E906:string_too_long`, startLoc);
          return;
        }
        addToken("STRING", str, startLoc);
        return;
      }

      if (ch === "\n") {
        addToken("ERROR", "E:unclosed_string", startLoc);
        return;
      }

      str += ch;
      advance();
    }

    addToken("ERROR", "E901:unclosed_string_at_eof", startLoc);
  }

  function readNumber(startLoc: Location): void {
    let num = "";
    if (peek() === "-") { num += "-"; advance(); }
    while (pos < source.length && /[0-9]/.test(source[pos])) {
      num += source[pos];
      advance();
    }
    if (source[pos] === "." && /[0-9]/.test(source[pos + 1] ?? "")) {
      num += ".";
      advance();
      while (pos < source.length && /[0-9]/.test(source[pos])) {
        num += source[pos];
        advance();
      }
    }
    addToken("NUMBER", num, startLoc);
  }

  function readIdent(startLoc: Location): void {
    let ident = "";
    while (pos < source.length && /[a-zA-Z0-9_-]/.test(source[pos])) {
      ident += source[pos];
      advance();
    }

    if (ident === "true" || ident === "false") {
      addToken("BOOL", ident, startLoc);
    } else if (ident === "null") {
      addToken("NULL", ident, startLoc);
    } else {
      addToken("IDENT", ident, startLoc);
    }
  }

  // ── Check for magic header on first line ──────────────────────────────────
  const hasMagic = source.startsWith("#!DATRO");

  // ── Main loop ─────────────────────────────────────────────────────────────
  while (pos < source.length) {
    const startLoc = loc();
    const ch = source[pos];

    // Whitespace (not newline)
    if (ch === " " || ch === "\t") {
      advance();
      continue;
    }

    // Newline
    if (ch === "\n") {
      addToken("NEWLINE", "\n", startLoc);
      advance();
      continue;
    }

    // Comment or magic header
    if (ch === "#") {
      if (source.startsWith("#!DATRO", pos)) {
        // Read entire magic header line as one token
        const headerStart = startLoc;
        let header = "";
        while (pos < source.length && source[pos] !== "\n") {
          header += source[pos];
          advance();
        }
        addToken("MAGIC_HEADER", header.trim(), headerStart);
        continue;
      }
      // Regular comment — skip
      skipLineComment();
      continue;
    }

    // String
    if (ch === '"') {
      readString(startLoc);
      continue;
    }

    // Arrow operators
    if (ch === "-") {
      if (peek(1) === ">") {
        addToken("ARROW", "->", startLoc);
        advance(2);
        continue;
      }
      if (peek(1) === "-") {
        addToken("UNDIRECTED", "--", startLoc);
        advance(2);
        continue;
      }
      // Negative number
      if (/[0-9]/.test(peek(1))) {
        readNumber(startLoc);
        continue;
      }
      addToken("ERROR", `-`, startLoc);
      advance();
      continue;
    }

    if (ch === "<") {
      if (peek(1) === "-" && peek(2) === ">") {
        addToken("BIDIRECTIONAL", "<->", startLoc);
        advance(3);
        continue;
      }
      addToken("ERROR", ch, startLoc);
      advance();
      continue;
    }

    // Structural tokens
    if (ch === "{") { addToken("LBRACE", ch, startLoc);   advance(); continue; }
    if (ch === "}") { addToken("RBRACE", ch, startLoc);   advance(); continue; }
    if (ch === "[") { addToken("LBRACKET", ch, startLoc); advance(); continue; }
    if (ch === "]") { addToken("RBRACKET", ch, startLoc); advance(); continue; }
    if (ch === ":") { addToken("COLON", ch, startLoc);    advance(); continue; }
    if (ch === ",") { addToken("COMMA", ch, startLoc);    advance(); continue; }

    // Number
    if (/[0-9]/.test(ch)) {
      readNumber(startLoc);
      continue;
    }

    // Identifier / keyword
    if (/[a-zA-Z_]/.test(ch)) {
      readIdent(startLoc);
      continue;
    }

    // Unknown character
    addToken("ERROR", ch, startLoc);
    advance();
  }

  addToken("EOF", "", loc());
  return tokens;
}
