# Datro Language Specification

**Version:** 1.0.0
**Status:** Draft
**Encoding:** UTF-8 (required)
**File extension:** `.dtro`
**Magic header:** `#!DATRO 1.0`

---

## Table of Contents

1. [Overview](#1-overview)
2. [Lexical Rules](#2-lexical-rules)
3. [Grammar](#3-grammar)
4. [Semantics](#4-semantics)
5. [Built-in Types](#5-built-in-types)
6. [Attribute System](#6-attribute-system)
7. [Constraint Language](#7-constraint-language)
8. [Error Codes](#8-error-codes)
9. [Versioning & Compatibility](#9-versioning--compatibility)
10. [Security Limits](#10-security-limits)
11. [Canonical Form Rules](#11-canonical-form-rules)
12. [Import System](#12-import-system)
13. [Layout Block](#13-layout-block)
14. [Theme Block](#14-theme-block)
15. [Style Block](#15-style-block)
16. [Accessibility Validation](#16-accessibility-validation)
17. [Extended Metadata](#17-extended-metadata)
18. [Markdown Embedding](#18-markdown-embedding)
19. [Diagram Kinds](#19-diagram-kinds)

---

## 1. Overview

A `.dtro` file describes a directed or undirected graph.
Every file begins with the magic header `#!DATRO 1.0`, followed by
an optional `meta` block, then any number of `node`, `edge`, `group`,
and `constraint` blocks in any order.

```
#!DATRO 1.0

meta { ... }
node id { ... }
edge id1 -> id2 { ... }
group id { ... }
constraint { ... }
```

---

## 2. Lexical Rules

### 2.1 Encoding
Files MUST be valid UTF-8. A BOM (U+FEFF) at the start is accepted and stripped.

### 2.2 Line Endings
LF (`\n`) is canonical. CRLF (`\r\n`) is accepted on parse, normalized to LF on `fmt`.

### 2.3 Comments
```
# This is a line comment
```
`#` introduces a comment that extends to end-of-line. Comments are NOT preserved in the IR
(they are stripped on parse). Future versions may add a `//` doc-comment syntax.

### 2.4 Whitespace
Spaces, tabs, and newlines are whitespace. Whitespace between tokens is insignificant
except as a token separator. Canonical form uses 2-space indentation.

### 2.5 Identifiers
```
ID = [a-zA-Z_][a-zA-Z0-9_-]*
```
- Case-sensitive: `ApiGateway` ≠ `apigateway`
- Max length: 128 characters
- Reserved words (cannot be used as IDs): `meta`, `node`, `edge`, `group`, `constraint`, `true`, `false`, `null`

### 2.6 String Literals
```
STRING = '"' ( [^"\\\n] | ESCAPE )* '"'
ESCAPE = '\\' ( '"' | '\\' | 'n' | 't' | 'r' | 'u' HEXHEX HEXHEX )
```
Strings are double-quoted. Single-quoted strings are NOT supported.
Max string length: 4096 characters.

### 2.7 Numbers
```
NUMBER = '-'? [0-9]+ ('.' [0-9]+)?
```
Numbers are IEEE 754 double-precision floats in JSON semantics.
Infinity and NaN are NOT valid.

### 2.8 Booleans & Null
Literals: `true`, `false`, `null`

### 2.9 Tags / Lists
```
LIST = '[' (VALUE (',' VALUE)*)? ']'
VALUE = STRING | NUMBER | BOOLEAN | NULL | LIST
```

---

## 3. Grammar

Full EBNF grammar:

```ebnf
file          ::= magic-header NL* (block NL*)* EOF

magic-header  ::= '#!DATRO' WS version NL
version       ::= [0-9]+ '.' [0-9]+

block         ::= meta-block
               | node-block
               | edge-block
               | group-block
               | constraint-block

/* ── META ──────────────────────────────────── */
meta-block    ::= 'meta' '{' meta-field* '}'
meta-field    ::= 'id'         ':' STRING NL
               | 'title'      ':' STRING NL
               | 'version'    ':' STRING NL
               | 'tags'       ':' list-of-strings NL
               | 'created_at' ':' STRING NL
               | 'author'     ':' STRING NL
               | 'description':' STRING NL
               | attr-pair

/* ── NODE ──────────────────────────────────── */
node-block    ::= 'node' ID '{' node-field* '}'
node-field    ::= 'label'  ':' STRING NL
               | 'type'   ':' node-type NL
               | 'group'  ':' ID NL
               | 'attrs'  '{' attr-pair* '}'
               | attr-pair

node-type     ::= 'service' | 'database' | 'queue' | 'cache' | 'gateway'
               | 'user' | 'actor' | 'system' | 'external' | 'process'
               | 'storage' | 'function' | 'broker' | 'scheduler'
               | 'load_balancer' | 'cdn' | 'dns' | 'firewall'
               | 'client' | 'mobile' | 'web' | 'iot' | 'unknown'

/* ── EDGE ──────────────────────────────────── */
edge-block    ::= 'edge' edge-def ('{' edge-field* '}')?
edge-def      ::= ID ('->' | '<->' | '--') ID
edge-field    ::= 'kind'   ':' edge-kind NL
               | 'label'  ':' STRING NL
               | 'weight' ':' NUMBER NL
               | 'async'  ':' BOOLEAN NL
               | attr-pair

edge-kind     ::= 'http' | 'grpc' | 'graphql' | 'websocket' | 'tcp' | 'udp'
               | 'query' | 'event' | 'publish' | 'subscribe' | 'stream'
               | 'call' | 'read' | 'write' | 'deploys' | 'monitors'
               | 'depends' | 'extends' | 'implements' | 'triggers'
               | 'unknown'

/* ── GROUP ─────────────────────────────────── */
group-block   ::= 'group' ID '{' group-field* '}'
group-field   ::= 'label'   ':' STRING NL
               | 'members' ':' list-of-ids NL
               | attr-pair

/* ── CONSTRAINT ────────────────────────────── */
constraint-block ::= 'constraint' '{' constraint-field* '}'
constraint-field ::= 'id'       ':' STRING NL
               | 'rule'         ':' STRING NL
               | 'message'      ':' STRING NL
               | 'severity'     ':' ('error' | 'warn') NL

/* ── SHARED ────────────────────────────────── */
attr-pair       ::= ID ':' value NL
value           ::= STRING | NUMBER | BOOLEAN | NULL | list-of-values
list-of-strings ::= '[' (STRING (',' STRING)*)? ']'
list-of-ids     ::= '[' (ID (',' ID)*)? ']'
list-of-values  ::= '[' (value (',' value)*)? ']'
```

---

## 4. Semantics

### 4.1 Meta Block
- At most ONE `meta` block per file. Duplicate is E101.
- `id`: document identifier (must be a valid ID string); used as file fingerprint in diffs.
- `version`: SemVer string for the *diagram* version (not the language version).
- `created_at`: ISO 8601 date-time string, treated as opaque by tooling.

### 4.2 Nodes
- Node `id` is unique per file. Duplicate node ID is E201.
- `type` defaults to `unknown` if omitted.
- `label` defaults to the node `id` if omitted.
- `group` references a group ID that must exist (or be declared later in the file). Forward references are allowed; resolution is post-parse. Dangling group reference is E202.
- `attrs` is an open map of extra metadata; values are not validated beyond syntax.

### 4.3 Edges
- `->` is directed (from → to).
- `<->` is bidirectional (modeled as two directed edges in the IR; treated as one in canonical form).
- `--` is undirected.
- Both `from` and `to` must reference existing node IDs. Dangling edge endpoint is E301.
- Multiple edges between the same pair of nodes are allowed; they must differ in `kind` or `label`.
- Duplicate edge (same from/to/kind/label) is W301 (warning).
- `weight` defaults to 1.0.
- `async: true` marks an asynchronous edge (e.g., message queue publish).

### 4.4 Groups
- Group `id` is unique per file. Duplicate is E401.
- `members` lists node IDs. A node referenced in `members` that does not exist is E402.
- A node can belong to at most one group (either via `node { group: G }` or `group { members: [N] }`).
  Contradictory group membership is E403.
- Groups can be nested: a group can list another group ID in `members`. Circular group nesting is E404.

### 4.5 Constraints
- A `constraint` block declares a validation rule.
- `rule` syntax: `"SUBJECT VERB OBJECT"` — a simple DSL evaluated by the validator.
- Built-in rule verbs:
  - `!->` — "must not have a directed edge to"
  - `->` — "must have at least one directed edge to"
  - `!in` — "must not be in group"
  - `in` — "must be in group"
- Subject/Object are node `type` values or group IDs.
- Example: `"database !-> external"` — no database node may have a `->` edge to an external node.
- Unknown rule verb is W501 (warning, not error, for forward compatibility).
- `severity` defaults to `error`.

---

## 5. Built-in Types

### Node Types (canonical values)

| Type          | Typical Use                            |
|---------------|----------------------------------------|
| service       | Backend microservice, API              |
| database      | Relational DB, NoSQL store             |
| queue         | Message queue (RabbitMQ, SQS)          |
| cache         | Redis, Memcached                       |
| gateway       | API gateway, reverse proxy             |
| user          | Human user actor                       |
| actor         | Non-human actor (bot, scheduler)       |
| system        | Bounded external system                |
| external      | Third-party service outside the domain |
| process       | Background job, worker                 |
| storage       | Object storage, file system            |
| function      | Serverless function, lambda            |
| broker        | Event broker (Kafka, EventBridge)      |
| scheduler     | Cron, timer service                    |
| load_balancer | LB / traffic distribution              |
| cdn           | Content delivery network               |
| dns           | DNS server / resolver                  |
| firewall      | Network firewall, WAF                  |
| client        | Generic client                         |
| mobile        | Mobile app                             |
| web           | Web frontend app                       |
| iot           | IoT device / sensor                    |
| unknown       | Default when type is unspecified       |

### Edge Kinds (canonical values)

| Kind       | Typical Use                              |
|------------|------------------------------------------|
| http       | REST / HTTP call                         |
| grpc       | gRPC call                                |
| graphql    | GraphQL query/mutation                   |
| websocket  | WebSocket connection                     |
| tcp        | Raw TCP                                  |
| udp        | Raw UDP                                  |
| query      | Database query (SQL/NoSQL)               |
| event      | Generic event emission/reception         |
| publish    | Publish to broker/queue                  |
| subscribe  | Subscribe from broker/queue              |
| stream     | Streaming data (Kafka stream, CDC)       |
| call       | Generic function/method call             |
| read       | Read from storage                        |
| write      | Write to storage                         |
| deploys    | CI/CD deployment relationship            |
| monitors   | Monitoring / observability               |
| depends    | Generic dependency                       |
| extends    | Inheritance (for logical models)         |
| implements | Interface implementation                 |
| triggers   | Triggers another process                 |
| unknown    | Default when kind is unspecified         |

---

## 6. Attribute System

Attributes are open key-value pairs. The parser accepts any `ID: value` pair inside
`attrs {}` blocks or at the top level of any block.

Reserved attribute keys (standardized meaning across tooling):

| Key          | Type    | Meaning                                      |
|--------------|---------|----------------------------------------------|
| `tech`       | string  | Technology name (e.g., "postgres", "nginx")  |
| `tier`       | string  | Architectural tier (edge/app/data/infra)     |
| `owner`      | string  | Team or person responsible                   |
| `url`        | string  | Documentation or code URL                    |
| `sla`        | string  | SLA target (e.g., "99.9%")                   |
| `deprecated` | boolean | Mark element as deprecated                   |
| `internal`   | boolean | Internal implementation detail               |
| `class`      | string  | CSS-class hint for renderers                 |

Custom attributes are always valid; they generate no warnings.

---

## 7. Constraint Language

### Rule Syntax
```
RULE = SUBJECT VERB OBJECT
SUBJECT = node-type | group-id | '*'
OBJECT  = node-type | group-id | '*'
VERB    = '!->' | '->' | '!in' | 'in' | '!<->' | '<->'
```

`*` is a wildcard matching all node types or all groups.

### Examples
```
"database !-> external"          # no DB may call external systems
"gateway -> service"             # every gateway must connect to ≥1 service
"* !-> unknown"                  # nothing should connect to unknown-type nodes
```

### Severity
- `error`: file fails validation (exit code 1 in CLI)
- `warn` (default for W-codes): file passes, warning printed

---

## 8. Error Codes

### E1xx — Meta
| Code | Message                                       |
|------|-----------------------------------------------|
| E100 | Missing magic header `#!DATRO`             |
| E101 | Duplicate meta block                          |
| E102 | meta.id is not a valid identifier             |
| E103 | meta.version is not a valid SemVer string     |

### E2xx — Nodes
| Code | Message                                       |
|------|-----------------------------------------------|
| E200 | Missing required node id                      |
| E201 | Duplicate node id: `{id}`                     |
| E202 | Node references unknown group: `{group}`      |
| E203 | Node id exceeds 128 characters                |
| E204 | Node id is a reserved word                    |

### E3xx — Edges
| Code | Message                                       |
|------|-----------------------------------------------|
| E300 | Edge references unknown node: `{id}`          |
| E301 | Edge `from` node not found: `{id}`            |
| E302 | Edge `to` node not found: `{id}`              |
| E303 | Edge weight must be a non-negative number     |

### E4xx — Groups
| Code | Message                                       |
|------|-----------------------------------------------|
| E400 | Missing required group id                     |
| E401 | Duplicate group id: `{id}`                    |
| E402 | Group members references unknown node: `{id}` |
| E403 | Node `{id}` assigned to multiple groups       |
| E404 | Circular group nesting involving `{id}`       |

### E5xx — Constraints
| Code | Message                                       |
|------|-----------------------------------------------|
| E500 | Constraint rule syntax error: `{rule}`        |
| E501 | Constraint violation: `{message}`             |

### E9xx — Parser / System
| Code | Message                                       |
|------|-----------------------------------------------|
| E900 | Unexpected token at line {l}, col {c}         |
| E901 | Unexpected EOF                                |
| E902 | File exceeds maximum size (1 MB)              |
| E903 | Nesting depth exceeds limit (32)              |
| E904 | Node count exceeds limit (10,000)             |
| E905 | Edge count exceeds limit (50,000)             |
| E906 | String exceeds maximum length (4096)          |
| E907 | Invalid UTF-8 encoding                        |

### Wxx — Warnings
| Code | Message                                       |
|------|-----------------------------------------------|
| W301 | Duplicate edge (same from/to/kind/label)      |
| W501 | Unknown constraint rule verb: `{verb}`        |
| W901 | Unknown block type `{name}` (forward compat.) |
| W902 | Unknown node type `{type}` (forward compat.)  |
| W903 | Unknown edge kind `{kind}` (forward compat.)  |

### Ixx — Info
| Code | Message                                       |
|------|-----------------------------------------------|
| I001 | Isolated node (no edges): `{id}`              |
| I002 | Empty group: `{id}`                           |
| I003 | No meta block found                           |

---

## 9. Versioning & Compatibility

### Language Version vs Diagram Version
- **Language version** appears in the magic header: `#!DATRO 1.0`
  This is the version of the Datro *spec* the file conforms to.
- **Diagram version** is `meta.version` (SemVer string for the diagram itself).

### Compatibility Policy
- **Patch** (1.0.x → 1.0.y): bug fixes only. No grammar changes.
- **Minor** (1.0 → 1.1): backwards-compatible additions. Old files always valid.
  New optional fields added. New node types / edge kinds added. Old parsers emit W9xx warnings on unknown tokens.
- **Major** (1.x → 2.x): breaking changes allowed, but parsers MUST emit E100 when they see
  a major version they don't recognize, NOT silently misparse.

### Deprecation Process
1. Announced in CHANGELOG.md with `[DEPRECATED vX.Y]` tag
2. Remains valid for one major version after deprecation
3. Removed with E-code upgrade in next major

---

## 10. Security Limits

To prevent denial-of-service from malicious inputs:

| Limit              | Value     | Error |
|--------------------|-----------|-------|
| Max file size      | 1 MB      | E902  |
| Max nesting depth  | 32 levels | E903  |
| Max node count     | 10,000    | E904  |
| Max edge count     | 50,000    | E905  |
| Max string length  | 4,096 chars | E906 |
| Max identifier len | 128 chars | E203  |
| Max group members  | 5,000     | —     |
| Max constraints    | 500       | —     |

These limits are **hard stops** — the parser returns a diagnostic and stops processing.
They are intentionally generous for real-world use while preventing abuse.

---

## 11. Canonical Form Rules

The `datro fmt` command normalizes files to canonical form. Rules:

1. **Magic header** is always the first line, no leading whitespace
2. **BOM** is stripped
3. **CRLF → LF**
4. **Comments** are stripped (canonical form has no comments)
5. **Block order**: `meta` → `group` → `node` → `edge` → `constraint`
6. **Node blocks** sorted ascending by `id` (lexicographic, case-sensitive)
7. **Edge blocks** sorted ascending by `(from, to, kind)` tuple
8. **Group blocks** sorted ascending by `id`
9. **Constraint blocks** sorted ascending by `id` field (if present), then by `rule`
10. **Field order within blocks**:
    - `meta`: id, title, version, description, author, tags, created_at, then extras alphabetically
    - `node`: label, type, group, attrs block (keys alphabetical), then extras alphabetically
    - `edge`: kind, label, weight, async, then extras alphabetically
    - `group`: label, members, then extras alphabetically
    - `constraint`: id, rule, message, severity
11. **Indentation**: 2 spaces per level
12. **Blank lines**: one blank line between top-level blocks; no trailing blank lines inside blocks
13. **Trailing whitespace**: stripped on every line
14. **Final newline**: exactly one newline at end of file

Two developers who model the same graph independently will produce identical files after `fmt`.

---

## 12. Import System

*Addresses Mermaid gaps B and H.*

### 12.1 Syntax

```
import-stmt  ::= 'import' STRING ( 'as' IDENT )? ( 'expose' '[' ident-list ']' )?
ident-list   ::= IDENT ( ',' IDENT )*
```

#### Variants

| Syntax | Effect |
|--------|--------|
| `import "path.dtro"` | Merge all nodes and groups into current scope |
| `import "path.dtro" as ns` | Merge with every ID prefixed `ns.` |
| `import "path.dtro" expose [a, b]` | Merge only nodes/groups `a` and `b` |
| `import "path.dtro" as ns expose [a]` | Prefix + whitelist |

### 12.2 Resolution Algorithm

1. Resolve `path` relative to the **directory of the importing file**.
2. Read the file using the configured `FileReader`.
3. Parse the file. Surface parse errors prefixed with `[import 'path']`.
4. Recursively resolve that file's own imports (same algorithm, depth + 1).
5. Apply expose whitelist (filter nodes/groups to allowed set).
6. Apply alias prefix (rename all IDs to `alias.id`).
7. Merge into parent IR, checking for ID collisions.
8. Clear the `imports` list from the resolved IR.

### 12.3 Limits

- Maximum import depth: **10 levels** (prevents stack overflow).
- Circular imports detected via a `visitedPaths: Set<string>` that accumulates absolute paths.

### 12.4 Error Codes

| Code | Severity | Condition |
|------|----------|-----------|
| E600 | error | Malformed import declaration (missing path, empty path) |
| E601 | error | Duplicate node/group ID after merge |
| E602 | error | Circular import detected, or depth limit reached |
| E603 | error | Import file not found |
| E604 | error | Import file failed to parse (no IR produced) |

### 12.5 Canonical Form

Import statements appear **before** any node/edge/group/constraint blocks and
**after** the `meta` block (if present). Multiple imports are listed in the
order they appear in the source; the formatter does not reorder them.

---

## 13. Layout Block

*Addresses Mermaid gap G.*

### 13.1 Syntax

```
layout-block  ::= 'layout' '{' layout-field* '}'
layout-field  ::= IDENT ':' value NEWLINE
```

### 13.2 Fields

| Field | Type | Values | Default |
|-------|------|--------|---------|
| `direction` | string | `LR` \| `RL` \| `TB` \| `BT` | `LR` |
| `algo` | string | `dagre` \| `dot` \| `elk` \| `force` \| `none` | `dagre` |
| `node_sep` | number ≥ 0 | pixels between sibling nodes | 40 |
| `rank_sep` | number ≥ 0 | pixels between ranks (layers) | 80 |
| `margin` | number ≥ 0 | graph-level margin in pixels | 20 |
| `cluster_padding` | number ≥ 0 | padding inside group clusters | 10 |

Unknown fields are silently ignored for forward compatibility.
An unknown `direction` or `algo` value emits **W901** and the field is left unset.

### 13.3 Exporter Mapping (DOT)

| Datro field | DOT attribute |
|----------------|---------------|
| `direction` | `rankdir` |
| `node_sep` | `nodesep` (converted from px to inches ÷ 72) |
| `rank_sep` | `ranksep` (converted from px to inches ÷ 72) |
| `margin` | `margin` (converted from px to inches ÷ 72) |

### 13.4 Canonical Form

The `layout` block appears **after** all `constraint` blocks and **before** `theme`.

---

## 14. Theme Block

*Addresses Mermaid gaps I, J, K.*

### 14.1 Syntax

```
theme-block    ::= 'theme' '{' theme-field* '}'
theme-field    ::= 'name'          ':' STRING NEWLINE
               |   'palette'       attr-block
               |   'typography'    attr-block
               |   'accessibility' attr-block
```

Sub-blocks (`palette`, `typography`, `accessibility`) use the same `{ key: value }` syntax
as `attrs` blocks — **no colon** after the sub-block keyword.

### 14.2 Palette

A palette is a flat map from **string key → hex color string**.

```dtro
palette {
  service:    "#D0E8FF"
  database:   "#FFE8C0"
  background: "#FFFFFF"
}
```

- Values must match `/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/`
- Invalid hex strings emit **W602** (parse-time warning)
- The special key `background` is used as the contrast baseline by the accessibility validator

### 14.3 Typography

| Field | Type | Description |
|-------|------|-------------|
| `font_family` | string | CSS font-family string |
| `node_font_size` | number | Font size for node labels (pt) |
| `edge_font_size` | number | Font size for edge labels (pt) |
| `label_font_weight` | string | CSS font-weight value |

### 14.4 Accessibility

| Field | Type | Values | Description |
|-------|------|--------|-------------|
| `min_contrast` | string | `none` \| `AA` \| `AAA` | WCAG level to enforce |
| `max_label_length` | number | positive integer | Max chars per label |

### 14.5 Canonical Form

The `theme` block appears **after** `layout` and **before** `style`.

---

## 15. Style Block

*Addresses Mermaid gaps M and L.*

### 15.1 Syntax

```
style-block    ::= 'style' '{' style-section* '}'
style-section  ::= section-keyword '{' style-rule* '}'
section-keyword ::= 'by_type' | 'by_id' | 'by_edge_kind' | 'by_edge_attr'
style-rule     ::= IDENT attr-block
```

### 15.2 Sections

| Section | Keys | Description |
|---------|------|-------------|
| `by_type` | node type strings | Styles applied to all nodes of that type |
| `by_id` | node/group ID strings | Styles applied to specific node |
| `by_edge_kind` | edge kind strings | Styles applied to edges of that kind |
| `by_edge_attr` | attribute name strings | Styles applied to edges with that attribute set |

### 15.3 Style Properties

Style property values may be `string`, `number`, or `boolean`. Common properties:

| Property | Type | Description |
|----------|------|-------------|
| `fill` | hex string | Node fill / background color |
| `stroke` | hex string | Node border color |
| `stroke_width` | number | Node border width (px) |
| `border_style` | string | `solid` \| `dashed` \| `dotted` |
| `color` | hex string | Edge line color |
| `width` | number | Edge line width (px) |
| `dash` | boolean | Dashed edge line |
| `shape` | string | DOT shape override |

### 15.4 Priority Order (DOT Exporter)

Node fill: `style.byId[id].fill` > `style.byType[type].fill` > `theme.palette[type]` > built-in default.
Node shape: `style.byId[id].shape` > `style.byType[type].shape` > built-in default.
Edge color: `style.byEdgeKind[kind].color` > `style.byEdgeAttr[attr].color` > kind-based default.

### 15.5 Canonical Form

The `style` block appears **last**, after `theme`.

---

## 16. Accessibility Validation

*Addresses Mermaid gap N.*

The validator runs a fourth pass (after structural, semantic, and info-hints passes)
to check accessibility requirements.

### 16.1 Label Length (W601)

For every node, if `node.label.length > maxLabelLength`:
- emits **W601** with the actual and max lengths

`maxLabelLength` defaults to **80** if `theme.accessibility.maxLabelLength` is not set.

### 16.2 Colour Contrast (W602 / W603)

When `theme.accessibility.minContrast` is `"AA"` or `"AAA"`:

1. Determine background: `theme.palette["background"]` or `#FFFFFF`.
2. For each colour in `theme.palette` (except `"background"`):
   - Compute contrast ratio per WCAG 2.1 relative luminance formula.
   - If ratio < required minimum, emit W602 (AA) or W603 (AAA).
3. Repeat for fill colors in `style.byType`, `style.byId`, `style.byEdgeKind`.

WCAG thresholds:
- **AA** (normal text): 4.5:1
- **AAA** (normal text): 7.0:1

### 16.3 Missing Palette (I601)

If `minContrast ≠ "none"` but `theme.palette` is empty:
- emits **I601** (info, not error): contrast cannot be verified.

### 16.4 Auto Text Color (DOT Exporter)

The DOT exporter calls `bestForeground(bgHex)` on every node fill color to
automatically select black (`#000000`) or white (`#FFFFFF`) for maximum text contrast.
This is automatic and requires no author intervention.

---

## 17. Extended Metadata

*Addresses Mermaid gap A.*

The `meta` block accepts three additional first-class fields beyond the base set:

| Field | Type | Description |
|-------|------|-------------|
| `owner` | string | Team or person responsible (e.g. `"payments-team"`) |
| `sla` | string | Service Level Agreement target (e.g. `"99.99%"`) |
| `criticality` | string | Business criticality (e.g. `critical`, `high`, `medium`, `low`) |

These are in addition to: `id`, `title`, `version`, `description`, `author`, `tags`, `created_at`.

### 17.1 JSON-IR Inclusion

All meta fields are serialised in the JSON IR output and validated by the JSON Schema.

### 17.2 DOT Export

`owner`, `sla`, and `criticality` are included in the graph-level `tooltip` attribute
of the DOT output, making them visible in interactive viewers.

### 17.3 Canonical Field Order

In the canonical formatter, meta fields are output in this order:
`id`, `title`, `version`, `description`, `author`, `owner`, `sla`, `criticality`,
`tags`, `created_at`, then any custom fields alphabetically.

---

## 18. Markdown Embedding

Datro diagrams can be embedded inline inside any Markdown document using a
fenced code block with one of the following language tags:

```
datro   dtro   arch   architecture
```

Tags are case-insensitive.  The magic header (`#!DATRO 1.0`) is **optional**
inside Markdown — the toolchain injects it automatically when absent.

### 18.1 Fenced Block Syntax

~~~markdown
```datro id=my-arch title="My Architecture"
meta {
  title: "My Architecture"
}
node api {
  label: "API"
  type: service
}
```
~~~

**Fence meta attributes** (space-separated, after the language tag):

| Attribute | Example | Description |
|-----------|---------|-------------|
| `id` | `id=my-arch` | Unique identifier for the block; used as output filename stem |
| `title` | `title="My Arch"` | Human-readable title (overrides `meta.title` for captions) |

### 18.2 Processing Pipeline

```
Markdown file
  └─► extractDatroBlocks()   — locate all datro fenced blocks
        └─► parse()          — lex + AST → DatroIR
              └─► validate() — structural + semantic + accessibility
                    └─► render() → SVG/PNG (when Graphviz available)
```

### 18.3 CLI — `datro md`

```sh
# Validate all datro blocks in a markdown file (no rendering):
datro md check README.md

# Render all datro blocks to SVG in the same directory:
datro md render README.md

# Render to a specific output directory, PNG format:
datro md render README.md --out-dir ./assets --format png

# Continue even when blocks have errors (CI: don't fail build):
datro md render README.md --no-fail

# Machine-readable JSON output from check:
datro md check README.md --json
```

Exit code: `0` = all blocks valid (or `--no-fail`), `1` = any error.

### 18.4 Remark Plugin

```ts
import { unified }     from "unified";
import remarkParse     from "remark-parse";
import remarkStringify from "remark-stringify";
import { remarkDatro } from "datro";

const processor = unified()
  .use(remarkParse)
  .use(remarkStringify)
  .use(remarkDatro, { output: "inline-svg" });

const result = await processor.process(markdownString);
```

| Option | Default | Description |
|--------|---------|-------------|
| `output` | `"inline-svg"` | `"inline-svg"` \| `"code"` \| `"skip"` |
| `failOnError` | `true` | Add vfile message on block errors |

### 18.5 markdown-it Plugin

```ts
import MarkdownIt        from "markdown-it";
import { datroMarkdownItPlugin } from "datro";

const md = new MarkdownIt();
md.use(datroMarkdownItPlugin, { output: "inline-svg" });

const html = md.render(markdownString);
```

### 18.6 Security Constraints

Markdown embedding inherits all parser security limits (§10).  In addition:

- Import statements (`import "…"`) inside embedded blocks are resolved
  relative to the Markdown file's directory, not the process CWD.
- The renderer enforces a 30-second hard timeout per block.
- Output SVG is well-formed XML; no script tags are emitted.

---

## 19. Diagram Kinds

The `meta.kind` field selects the diagram kind plugin for a given `.dtro` file.
When absent, the **architecture** kind is assumed.

```datro
meta {
  kind: "architecture"
}
```

### 19.1 Built-in Kinds

| Kind | `meta.kind` | Supported Formats | Status |
|------|-------------|-------------------|--------|
| Architecture | `architecture` | dot, cytoscape, json, svg, png | Stable |
| Mindmap | `mindmap` | json | Stub (P2) |
| State Machine | `state` | json | Planned |
| Sequence | `sequence` | json | Planned |
| Algorithm | `algorithm` | json | Planned |

### 19.2 Kind Plugin Interface

Third-party kinds can be registered via the SDK:

```ts
import { registerKind, KindPlugin } from "datro";

const myKind: KindPlugin = {
  kind: "my-kind",
  displayName: "My Custom Kind",
  supportedFormats: ["dot", "json"],
  validate(ir) { return []; },
  export(ir, { format }) {
    if (format === "json") return JSON.stringify(ir);
    throw new Error(`Unsupported format: ${format}`);
  },
};

registerKind(myKind);
```

### 19.3 Kind Resolution

1. If `meta.kind` is set and the named kind is registered → use that kind's plugin.
2. If `meta.kind` is absent or the named kind is not registered → fall back to `architecture`.
3. The fallback ensures all `.dtro` files without a `kind` continue to work
   exactly as before (backwards-compatible).
