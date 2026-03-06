# Datro vs Mermaid — Gap Analysis

> Datro is designed as a production-grade architecture description language.
> This document maps the 14 documented Mermaid limitations (gaps A–N) to their
> Datro solutions.

---

## Summary Table

| Gap | Mermaid Limitation | Datro Solution | Error / Warning Codes |
|-----|--------------------|-------------------|-----------------------|
| A | No standard metadata | `meta { owner, sla, criticality, … }` block | — |
| B | No modularity / reuse | `import "file.dtro" as ns expose [ids]` | E600–E604 |
| C | No strict schema | JSON Schema (Draft-07) at `schema/datro.schema.json` | — |
| D | Weak node / edge semantics | 23 typed nodes, 21 typed edges, direction enum | W902–W903 |
| E | No canonical formatting | `datro fmt` — deterministic, idempotent | — |
| F | Limited round-trip fidelity | Full IR → format → parse round-trip; golden-file tests | — |
| G | No layout control | `layout { direction, algo, node_sep, rank_sep, … }` block | W901 |
| H | Readability at scale | Import system + groups + transitive resolution | E601–E604 |
| I | Styling not a design system | `theme { palette { … } }` design token block | W602 |
| J | Theme consistency not enforced | Palette propagates to all exporters | W602–W603 |
| K | Typography not controllable | `theme { typography { font_family, node_font_size, … } }` | — |
| L | No style reuse across files | Shared `.dtro` theme files via import | E601–E604 |
| M | No granular node / edge styling | `style { by_type, by_id, by_edge_kind, by_edge_attr }` | W901 |
| N | Accessibility / contrast not enforced | WCAG 2.1 contrast validator, W601–W603, I601 | W601–W603, I601 |

---

## Gap A — No Standard Metadata

**Mermaid:** No first-class metadata; authors add comments or frontmatter hacks.

**Datro:**
```dtro
meta {
  title:       "Payment Service"
  version:     "2.3.0"
  owner:       "payments-team"
  sla:         "99.99%"
  criticality: critical
  tags:        [payments, pci-dss]
  created_at:  "2024-01-15"
}
```
The `owner`, `sla`, and `criticality` fields are first-class. All meta fields are
included in JSON-IR export and in the DOT tooltip. The JSON Schema enforces types.

---

## Gap B — No Modularity / Reuse

**Mermaid:** Each diagram is self-contained. Sharing common services across diagrams
requires copy-paste.

**Datro:**
```dtro
import "shared/infrastructure.dtro"
import "auth/services.dtro" as auth
import "payment/services.dtro" as pay expose [payment_svc, billing_db]
```

Features:
- **Bare import**: merges all nodes and groups from the imported file
- **Aliased import (`as ns`)**: prefixes every imported ID with `ns.` preventing collisions
- **Expose whitelist (`expose [id1, id2]`)**: imports only named symbols
- **Transitive resolution**: imported files can themselves import other files
- **Circular import detection**: emits E602 with the cycle path
- **Injectable `FileReader`**: resolver is decoupled from `fs` for testability

Error codes: `E600` malformed, `E601` ID collision, `E602` circular, `E603` missing file, `E604` parse failure.

---

## Gap C — No Strict Schema

**Mermaid:** The Mermaid format has no machine-readable schema. Tools must parse
source text with no validation contract.

**Datro:**
`schema/datro.schema.json` is a full JSON Schema Draft-07 document that describes
the Datro IR. It defines:
- All node types (23 values) as an enum
- All edge kinds (21 values) as an enum
- Palette hex patterns (`^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$`)
- Required fields and `additionalProperties: false` everywhere

Any tool that receives a Datro IR (e.g. JSON export) can validate it with
`ajv validate -s schema/datro.schema.json -d exported.json`.

---

## Gap D — Weak Node / Edge Semantics

**Mermaid:** Nodes are just shapes. Edges are arrows. No semantic typing.

**Datro:**
- **23 node types**: `service`, `database`, `queue`, `cache`, `gateway`, `user`,
  `actor`, `system`, `external`, `process`, `storage`, `function`, `broker`,
  `scheduler`, `load_balancer`, `cdn`, `dns`, `firewall`, `client`, `mobile`,
  `web`, `iot`, `unknown`
- **21 edge kinds**: `http`, `grpc`, `graphql`, `websocket`, `tcp`, `udp`,
  `query`, `event`, `publish`, `subscribe`, `stream`, `call`, `read`, `write`,
  `deploys`, `monitors`, `depends`, `extends`, `implements`, `triggers`, `unknown`
- **3 directions**: `->` (directed), `<->` (bidirectional), `--` (undirected)
- **`async: true`** flag on edges for async communication
- Unknown types/kinds emit W902/W903 (warn, not error) for forward compatibility

---

## Gap E — No Canonical Formatting

**Mermaid:** Each author writes their own style. Diffs are noisy.

**Datro:** `datro fmt [--write] [--check]` produces deterministic output:
1. Block order: `meta` → `group` → `node` → `edge` → `constraint` → `layout` → `theme` → `style`
2. Blocks sorted lexicographically by ID
3. Edges sorted by `(from, to, kind)`
4. Default values omitted (`weight: 1.0`, `async: false`, `type: unknown`, `label: <id>`, `severity: error`)
5. Consistent 2-space indentation

Idempotent: `datro fmt file.dtro | datro fmt` produces the same output.

---

## Gap F — Limited Round-Trip Fidelity

**Mermaid:** Mermaid does not have a stable round-trip. Exported SVG cannot be
re-imported as source.

**Datro:**
The Datro text format is the single source of truth. The canonical formatter
preserves all semantics. The JSON-IR export is lossless (every field of the IR is
serialised). Golden-file tests in the conformance suite enforce that
`parse(format(parse(src).ir)).ir` produces the same structure.

---

## Gap G — No Layout Control

**Mermaid:** `graph TD` / `graph LR` is the only layout control. No spacing or
algorithm selection.

**Datro:**
```dtro
layout {
  direction: LR          # LR | RL | TB | BT
  algo:      dagre       # dagre | dot | elk | force | none
  node_sep:  60          # pixels between sibling nodes
  rank_sep:  120         # pixels between ranks (layers)
  margin:    20          # graph-level margin
  cluster_padding: 15    # padding inside group clusters
}
```

These hints are propagated to the DOT exporter (`rankdir`, `nodesep`, `ranksep`,
`margin`) and are available for any future renderer.

---

## Gap H — Readability at Scale

**Mermaid:** A 200-node diagram in a single file becomes unreadable and unmaintainable.

**Datro:** The import system splits large architectures into focused files:
```
architecture/
  main.dtro           # top-level: imports the others
  shared/infra.dtro   # common infrastructure nodes
  auth/services.dtro  # auth domain
  payments/services.dtro
```

Each domain file is independently readable and independently parseable. Groups
provide additional visual clustering within a file.

---

## Gap I / J — No Design Token System / Theme Consistency

**Mermaid:** Colors are specified inline per node. No design token concept.
No consistency guarantee.

**Datro:**
```dtro
theme {
  name: "company-brand"
  palette {
    service:    "#D0E8FF"   # maps to every node of type: service
    database:   "#FFE8C0"
    gateway:    "#FFD0D0"
    background: "#FFFFFF"
  }
}
```

The palette is a map from **node type** (or arbitrary key) to hex color. The DOT
exporter uses the palette for node fill colors. All exporters receive the full
theme object so rendering is consistent across DOT, Cytoscape, and future targets.

---

## Gap K — Typography Not Controllable

**Mermaid:** Font family and sizes are baked into the renderer, not the diagram source.

**Datro:**
```dtro
theme {
  palette {}
  typography {
    font_family:       "Inter, Helvetica, sans-serif"
    node_font_size:    12
    edge_font_size:    10
    label_font_weight: "500"
  }
}
```

The DOT exporter reads `typography.fontFamily`, `nodeFontSize`, and `edgeFontSize`
directly for the `node [fontname=..., fontsize=...]` graph attribute.

---

## Gap L — No Style Reuse Across Files

**Mermaid:** Styling is per-diagram. Teams maintain separate copies.

**Datro:**
Theme and style blocks can be placed in shared files and imported:
```dtro
# main.dtro
import "styles/company-theme.dtro"
import "styles/accessibility-AA.dtro"
```

Because the resolver merges layout, theme, and style from imported files, teams
maintain a single source of truth for their design system.

---

## Gap M — No Granular Node / Edge Styling

**Mermaid:** `classDef` is available but limited. No per-edge-kind overrides.

**Datro:**
```dtro
style {
  by_type {
    database { stroke: "#CC8800"  stroke_width: 2 }
    external { fill: "#E0E0E0"    border_style: dashed }
  }
  by_id {
    critical_api { fill: "#FFD0D0"  stroke_width: 3 }
  }
  by_edge_kind {
    query   { color: "#E07030"  width: 2 }
    publish { color: "#7030E0" }
  }
  by_edge_attr {
    async { dash: true }
  }
}
```

Priority order in DOT export: `by_id` > `by_type` > `theme.palette` > built-in defaults.
Edge color priority: `by_edge_kind` > `by_edge_attr`.

---

## Gap N — Accessibility / Contrast Not Enforced

**Mermaid:** There is no mechanism to verify that chosen colors meet any
accessibility standard. Low-contrast diagrams are silently exported.

**Datro:** Pass 4 of the validator runs WCAG 2.1 contrast checks:

```dtro
theme {
  palette {
    service:    "#D0E8FF"
    background: "#FFFFFF"
  }
  accessibility {
    min_contrast:    AA       # none | AA | AAA
    max_label_length: 80
  }
}
```

Checks performed:
- **W601** — Node label exceeds `max_label_length` (default: 80)
- **W602** — Theme palette or style fill color is below WCAG AA (4.5:1) against background
- **W603** — Theme palette or style fill color is below WCAG AAA (7.0:1) against background
- **I601** — `min_contrast` is set but no palette is defined (cannot verify)

The DOT exporter also calls `bestForeground(bgHex)` on each node fill to
automatically choose the highest-contrast text color (black or white).

---

## Feature Coverage Matrix

| Feature | Datro | Mermaid |
|---------|:--------:|:-------:|
| Typed nodes (semantic) | ✅ 23 types | ❌ shapes only |
| Typed edges (semantic) | ✅ 21 kinds | ❌ arrows only |
| Metadata (owner, SLA, criticality) | ✅ | ❌ |
| Import / modular composition | ✅ | ❌ |
| Alias namespacing | ✅ | ❌ |
| Expose whitelist | ✅ | ❌ |
| Circular import detection | ✅ E602 | ❌ |
| Canonical formatter | ✅ | ❌ |
| JSON Schema | ✅ | ❌ |
| Layout hints | ✅ | partial (direction only) |
| Design token palette | ✅ | ❌ |
| Typography control | ✅ | ❌ |
| Granular style overrides | ✅ | partial (classDef) |
| WCAG contrast enforcement | ✅ | ❌ |
| Label length enforcement | ✅ | ❌ |
| Constraint DSL | ✅ | ❌ |
| Deterministic formatting | ✅ | ❌ |
| JSON IR export | ✅ | partial |
| Cytoscape export | ✅ | ❌ |
| DOT / Graphviz export | ✅ | ✅ |
| SVG/PNG render | ✅ (via dot) | ✅ |
| CLI tool | ✅ | ✅ |
