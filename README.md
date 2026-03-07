<div align="center">

<img src="docs/banner.svg" alt="Datro — Architecture-as-code" width="100%"/>

<br/>

[![CI](https://github.com/mhmdevan/datro/actions/workflows/ci.yml/badge.svg)](https://github.com/mhmdevan/datro/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-0.1.0-58a6ff?style=flat-square&logo=semver)](package.json)
[![Tests](https://img.shields.io/badge/tests-257%20passing-3fb950?style=flat-square&logo=jest)](tests/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3b82f6?style=flat-square&logo=typescript)](tsconfig.json)
[![License](https://img.shields.io/badge/license-MIT-bc8cff?style=flat-square)](LICENSE)
[![Schema](https://img.shields.io/badge/JSON%20Schema-Draft--07-f78166?style=flat-square)](schema/datro.schema.json)

**The graph description language that treats your architecture as structured data — not a picture.**

[Quick Start](#quick-start) · [Language Reference](#language-reference) · [CLI](#cli-reference) · [Markdown](#markdown-embedding) · [Examples](#examples) · [vs Mermaid](#vs-mermaid) · [Contributing](#contributing)

</div>

---

## The Problem with Every Other Tool

| Tool | The Catch |
|------|-----------|
| **draw.io / Lucidchart** | Proprietary binary format. No diff. No CI. No generation. |
| **Mermaid** | No semantic types, no validation, no canonical format, no imports, no schema. |
| **PlantUML** | Java-heavy, inconsistent syntax, poor extensibility. |
| **Structurizr** | DSL-only, C4-specific, no constraint system, no accessibility enforcement. |

**Datro is different.** It's a statically-typed, validated, canonically-formatted, import-capable text language that compiles to multiple render targets — and that your CI pipeline can actually reason about.

---

## Toolchain

<div align="center">
<img src="docs/pipeline.svg" alt="Datro toolchain: .dtro → Parser → DatroIR → DOT/Cytoscape/JSON → SVG/PNG" width="100%"/>
</div>

---

## What It Looks Like

```dtro
#!DATRO 1.0

meta {
  title:       "Payment Service"
  version:     "2.0.0"
  owner:       "payments-team"
  sla:         "99.95%"
  criticality: critical
}

group data {
  label: "Data Layer"
  members: [payments_db, fraud_cache]
}

node api_gw       { type: gateway  label: "API Gateway"     }
node payment_svc  { type: service  label: "Payment Service" attrs { tech: "nestjs" } }
node fraud_engine { type: service  label: "Fraud Engine"    attrs { tech: "python" } }
node payments_db  { type: database label: "Payments DB"     attrs { tech: "postgres" } }
node fraud_cache  { type: cache    label: "Fraud Cache"     attrs { tech: "redis" } }
node stripe       { type: external label: "Stripe" }

edge api_gw      -> payment_svc  { kind: http  label: "POST /charge" }
edge payment_svc -> fraud_engine { kind: grpc  label: "risk check" }
edge payment_svc -> payments_db  { kind: query }
edge fraud_engine -> fraud_cache { kind: read }
edge payment_svc -> stripe       { kind: http  label: "charge API" }

constraint {
  id:      "no-db-external"
  rule:    "database !-> external"
  message: "Databases must not call external APIs directly"
  severity: error
}

layout { direction: LR  algo: dagre  node_sep: 60  rank_sep: 120 }

theme {
  palette { gateway: "#FFD0D0"  service: "#D0E8FF"  database: "#FFE8C0"  cache: "#C0FFE8" }
  accessibility { min_contrast: AA  max_label_length: 80 }
}
```

**One file. Everything your diagram needs: ownership metadata, typed nodes, semantic edges, architectural constraints, layout hints, a design token palette, and WCAG contrast enforcement.**

---

## Quick Start

### Install

```bash
npm install -g datro
# or use locally
npm install datro
```

### Write

```bash
cat > arch.dtro << 'EOF'
#!DATRO 1.0
node frontend { type: web     label: "React App" }
node backend  { type: service label: "NestJS API" }
node db       { type: database label: "PostgreSQL" }
edge frontend -> backend { kind: http }
edge backend  -> db      { kind: query }
EOF
```

### Validate

```bash
datro validate arch.dtro
# ✔ 3 nodes  2 edges  0 groups  0 constraints
# ✔ No errors · No warnings
```

### Format

```bash
datro fmt --write arch.dtro
# Formatted 1 file (canonical form)
```

### Export

```bash
datro export --to dot arch.dtro > arch.dot
datro export --to cytoscape arch.dtro > arch.json
datro export --to json arch.dtro > arch.ir.json
```

### Render to SVG/PNG

```bash
datro render arch.dtro --out arch.svg
datro render arch.dtro --out arch.png
```

---

## Language Reference

### Magic Header

Every `.dtro` file starts with exactly this line:

```
#!DATRO 1.0
```

### `meta` Block — Document Metadata

```dtro
meta {
  id:          "my-system"
  title:       "My System Architecture"
  version:     "1.2.0"
  description: "Core platform services"
  author:      "Alice"
  owner:       "platform-team"        # team responsible (gap A)
  sla:         "99.9%"                # SLA target (gap A)
  criticality: high                   # business criticality (gap A)
  tags:        [microservices, aws]
  created_at:  "2024-01-15"
}
```

### `node` Block — Entities

```dtro
node payment_svc {
  type:  service          # one of 23 semantic types (see below)
  label: "Payment Service"
  attrs {
    tech:  "nestjs"
    owner: "payments-team"
    deprecated: false
  }
}
```

**23 built-in node types:**

| Infrastructure | Application | Network | User |
|---|---|---|---|
| `service` | `function` | `gateway` | `user` |
| `database` | `process` | `load_balancer` | `actor` |
| `queue` | `scheduler` | `cdn` | `client` |
| `cache` | `broker` | `dns` | `mobile` |
| `storage` | `system` | `firewall` | `web` |
| `external` | `iot` | | |

### `edge` Block — Relationships

```dtro
edge payment_svc -> payments_db {
  kind:   query             # one of 21 semantic kinds (see below)
  label:  "write transaction"
  weight: 2.0               # relative traffic weight
  async:  true              # async / fire-and-forget
}
```

**Edge directions:** `->` directed · `<->` bidirectional · `--` undirected

**21 built-in edge kinds:**

```
http  grpc  graphql  websocket  tcp  udp
query  event  publish  subscribe  stream
call  read  write  deploys  monitors
depends  extends  implements  triggers
```

### `group` Block — Logical Clusters

```dtro
group data_tier {
  label:   "Data Tier"
  members: [orders_db, redis_cache, event_bus]
}
```

Groups become **subgraph clusters** in DOT output. Nest them by referencing other groups in `members`.

### `constraint` Block — Architectural Rules

```dtro
constraint {
  id:       "no-db-to-external"
  rule:     "database !-> external"
  message:  "Databases must not call external services directly"
  severity: error       # error | warn
}
```

**Constraint rule grammar:**

| Verb | Meaning |
|------|---------|
| `A !-> B` | No node of type/group A may have a directed edge to B |
| `A -> B` | Every node of type/group A must have at least one edge to B |
| `A !<-> B` | No bidirectional edge between A and B |
| `A <-> B` | Every A must have a bidirectional edge to B |
| `A !in G` | No node of type A may be in group G |
| `A in G` | Every node of type A must be in group G |
| `* !-> external` | Wildcard — no node may connect to external |

### `import` — Modular Composition

Split large architectures across files and compose them:

```dtro
import "shared/infrastructure.dtro"
import "auth/services.dtro"    as auth
import "payments/core.dtro"    as pay    expose [payment_svc, billing_db]
```

| Syntax | Effect |
|--------|--------|
| `import "f.dtro"` | Merge all nodes + groups |
| `import "f.dtro" as ns` | Prefix every imported ID as `ns.id` |
| `import "f.dtro" expose [a,b]` | Import only named IDs |
| `import "f.dtro" as ns expose [a]` | Prefix + whitelist |

Supports **transitive imports**, **circular import detection** (E602), and up to **10 levels** of depth.

### `layout` Block — Rendering Hints

```dtro
layout {
  direction:       LR      # LR | RL | TB | BT
  algo:            dagre   # dagre | dot | elk | force | none
  node_sep:        60      # px between sibling nodes
  rank_sep:        120     # px between layers
  margin:          20
  cluster_padding: 15
}
```

### `theme` Block — Design Tokens

```dtro
theme {
  name: "brand-2024"
  palette {
    service:    "#D0E8FF"
    database:   "#FFE8C0"
    gateway:    "#FFD0D0"
    background: "#FFFFFF"
  }
  typography {
    font_family:       "Inter, Helvetica, sans-serif"
    node_font_size:    12
    edge_font_size:    10
    label_font_weight: "500"
  }
  accessibility {
    min_contrast:    AA     # none | AA | AAA
    max_label_length: 80
  }
}
```

### `style` Block — Granular Overrides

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

**Priority:** `by_id` > `by_type` > `theme.palette` > built-in defaults

---

## CLI Reference

```
datro <command> [options] <file>
```

| Command | What it does |
|---------|-------------|
| `datro validate <file>` | Parse + validate. Exit 0 = clean. Exit 1 = errors. |
| `datro validate --json <file>` | Machine-readable diagnostic JSON output |
| `datro fmt <file>` | Print canonical form to stdout |
| `datro fmt --write <file>` | Rewrite file in-place |
| `datro fmt --check <file>` | Exit 1 if file is not in canonical form (use in CI) |
| `datro export --to dot <file>` | Print Graphviz DOT to stdout |
| `datro export --to cytoscape <file>` | Print Cytoscape.js JSON to stdout |
| `datro export --to json <file>` | Print lossless DatroIR JSON to stdout |
| `datro export --out <path> ...` | Write output to file instead of stdout |
| `datro render <file> --out <path>` | Render to SVG or PNG via Graphviz |
| `datro md check <file.md>` | Validate all Datro blocks in a Markdown file |
| `datro md check --json <file.md>` | Machine-readable JSON validation output |
| `datro md render <file.md>` | Render all Datro blocks to SVG in same directory |
| `datro md render --out-dir ./assets --format png <file.md>` | Render to directory as PNG |
| `datro md render --no-fail <file.md>` | Continue on errors (never exit 1) |

### CI Integration

```yaml
# .github/workflows/architecture.yml
- name: Validate architecture diagrams
  run: |
    datro validate arch/main.dtro
    datro fmt --check arch/main.dtro
    datro md check docs/architecture.md
```

---

## Diagnostics

Every error is machine-readable and line-precise:

```
E201  line 14, col 5  Duplicate node id: 'payment_svc'
E302  line 22, col 1  Edge references unknown node: 'legacy_system'
E501  line 31, col 3  Constraint violated: database !-> external
                      (violation: 'orders_db' -> 'stripe_webhook')
W601  line 45, col 3  Node 'very_long_service_name_here' label is 83 chars (max 80)
W602  line 52, col 5  Theme colour 'service: #EEEEEE' has contrast ratio 1.16:1
                      against background '#FFFFFF' — below WCAG AA (4.5:1)
```

### Error Code Reference

| Range | Domain | Example |
|-------|--------|---------|
| `E1xx` | Magic header / meta | `E100` missing header |
| `E2xx` | Nodes | `E201` duplicate node ID |
| `E3xx` | Edges | `E302` dangling edge reference |
| `E4xx` | Groups | `E401` duplicate group ID |
| `E5xx` | Constraints | `E501` constraint violated |
| `E6xx` | Imports | `E602` circular import, `E603` file not found |
| `E9xx` | Syntax / parser | `E900` unexpected token |
| `W5xx` | Constraint warnings | `W501` unknown rule verb |
| `W6xx` | Accessibility | `W602` below WCAG AA, `W603` below AAA |
| `W9xx` | Compatibility | `W902` unknown node type |
| `I001` | Hints | Isolated node (no edges) |
| `I601` | Hints | No palette defined, contrast cannot be verified |

---

## Markdown Embedding

Live diagrams inside your docs — no separate diagram files, no broken links.

### How it works

Any Markdown fenced code block tagged `` ```datro ``, `` ```dtro ``, `` ```arch ``,
or `` ```architecture `` is a Datro diagram.  The magic header is **optional** inside
Markdown (it's auto-injected).

````markdown
```datro id=payment-flow title="Payment Flow"
meta { title: "Payment Flow" }

node api  { type: gateway  label: "API Gateway" }
node pay  { type: service  label: "Payment Service" }
node db   { type: database label: "Payments DB" }

edge api -> pay { kind: http  label: "POST /charge" }
edge pay -> db  { kind: query }

constraint {
  rule:     "database !-> external"
  severity: error
}
```
````

### Path 1 — Pre-render in CI (recommended for docs sites)

Generate SVG files during your build and commit them alongside your Markdown:

```sh
# Validate first (fails the build on errors)
datro md check docs/architecture.md

# Render all blocks to the assets directory
datro md render docs/architecture.md --out-dir docs/assets
```

```yaml
# .github/workflows/docs.yml
- name: Validate + render diagrams
  run: |
    npx datro md check docs/*.md
    npx datro md render docs/*.md --out-dir docs/assets --format svg
- name: Commit rendered assets
  run: |
    git add docs/assets/
    git diff --staged --quiet || git commit -m "chore: update rendered diagrams"
```

**Advantages:** Zero runtime dependency on Graphviz in production. Works with
GitHub Pages, Netlify, Vercel, any static host. SVGs are diffable in PRs.

### Path 2 — Runtime render in your app (Node.js servers)

Render at request time using the remark or markdown-it plugin:

#### remark (unified ecosystem — Astro, mdx, Next.js MDX, VitePress via remark)

```ts
import { unified }     from "unified";
import remarkParse     from "remark-parse";
import remarkStringify from "remark-stringify";
import remarkRehype    from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { remarkDatro } from "datro";

const processor = unified()
  .use(remarkParse)
  .use(remarkDatro, {
    output: "inline-svg",   // "inline-svg" | "code" | "skip"
    failOnError: true,      // throw vfile message on block errors
  })
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeStringify, { allowDangerousHtml: true });

const file = await processor.process(markdownSource);
// Datro blocks are now <figure class="datro-diagram">…SVG…</figure>
```

#### markdown-it (VitePress, Docusaurus, custom)

```ts
import MarkdownIt              from "markdown-it";
import { datroMarkdownItPlugin } from "datro";

const md = new MarkdownIt();
md.use(datroMarkdownItPlugin, {
  output: "inline-svg",
  failOnError: false,     // log errors, don't crash
  onError: (errs, src) => console.warn("Datro errors:", errs),
});

const html = md.render(markdownSource);
```

### Output modes

| Mode | When Graphviz is available | When Graphviz is absent |
|------|---------------------------|------------------------|
| `"inline-svg"` | Replaces block with `<figure>` + inline SVG | Replaces with styled `<pre>` + caption |
| `"code"` | Leaves code block, adds `data-datro-valid` attribute | Same |
| `"skip"` | No transformation (validate only) | Same |

### Block meta attributes

```markdown
```datro id=my-arch title="Payment Architecture"
```

| Attribute | Used as |
|-----------|---------|
| `id` | Output file stem: `{markdown-name}-my-arch.svg` |
| `title` | `<figcaption>` in SVG figure |

### CSS for inline SVGs

```css
.datro-diagram {
  margin: 2rem auto;
  text-align: center;
  overflow-x: auto;
}
.datro-diagram svg {
  max-width: 100%;
  height: auto;
}
.datro-caption {
  font-size: 0.875rem;
  color: #666;
  margin-top: 0.5rem;
}
.datro-no-graphviz pre {
  border: 1px dashed #ccc;
  padding: 1rem;
  font-size: 0.8rem;
  color: #888;
}
```

---

## Accessibility Enforcement

Datro is the **only architecture DSL that enforces WCAG 2.1 contrast ratios**:

```dtro
theme {
  palette { service: "#EEEEEE"  background: "#FFFFFF" }
  accessibility { min_contrast: AA }
}
```

```
W602  Theme colour 'service: #EEEEEE' has contrast ratio 1.16:1
      against background '#FFFFFF' — below WCAG AA minimum (4.5:1)
```

The DOT exporter **automatically** picks the highest-contrast text color (black or white) for every node fill using the WCAG 2.1 relative luminance formula. Zero configuration required.

---

## Examples

10 production-grade examples included in [`examples/`](examples/):

| File | What It Shows |
|------|---------------|
| [`01-minimal.dtro`](examples/01-minimal.dtro) | Smallest valid diagram |
| [`02-microservices.dtro`](examples/02-microservices.dtro) | Full e-commerce microservices platform |
| [`03-data-pipeline.dtro`](examples/03-data-pipeline.dtro) | ETL / data engineering pipeline |
| [`04-auth-flow.dtro`](examples/04-auth-flow.dtro) | OAuth2 / JWT authentication flow |
| [`05-c4-system-context.dtro`](examples/05-c4-system-context.dtro) | C4 system context diagram |
| [`06-event-driven.dtro`](examples/06-event-driven.dtro) | CQRS + event sourcing (Kafka) |
| [`07-ci-cd-pipeline.dtro`](examples/07-ci-cd-pipeline.dtro) | CI/CD deploy pipeline |
| [`08-domain-model.dtro`](examples/08-domain-model.dtro) | Domain-driven design diagram |
| [`09-cloud-infra.dtro`](examples/09-cloud-infra.dtro) | Full AWS cloud infrastructure |
| [`10-monolith-to-microservices.dtro`](examples/10-monolith-to-microservices.dtro) | Migration architecture |

---

## vs Mermaid

> For the full gap analysis see [`spec/MERMAID-COMPARISON.md`](spec/MERMAID-COMPARISON.md)

| Feature | Datro | Mermaid |
|---------|:-----:|:-------:|
| Typed nodes (23 semantic types) | ✅ | ❌ shapes only |
| Typed edges (21 semantic kinds) | ✅ | ❌ arrows only |
| Ownership metadata (owner, SLA) | ✅ | ❌ |
| Import / modular composition | ✅ | ❌ |
| Circular import detection | ✅ E602 | ❌ |
| Constraint / rule system | ✅ | ❌ |
| Canonical formatter | ✅ `datro fmt` | ❌ |
| Machine-readable JSON Schema | ✅ Draft-07 | ❌ |
| Layout control (algo, spacing) | ✅ | partial |
| Design token palette | ✅ | ❌ |
| Typography control | ✅ | ❌ |
| Granular style overrides | ✅ | partial |
| WCAG contrast enforcement | ✅ | ❌ |
| Label length enforcement | ✅ | ❌ |
| Lossless JSON IR export | ✅ | ❌ |
| Cytoscape.js export | ✅ | ❌ |
| DOT / Graphviz export | ✅ | ✅ |
| SVG / PNG render | ✅ | ✅ |
| CI-friendly exit codes | ✅ | partial |

---

## SDK / Programmatic API

```typescript
import {
  parse, validate, format, resolve,
  exportDot, exportCytoscape, exportJsonIR,
  render,
  // Kind plugin registry
  registerKind, getKind, resolveKind,
  // Markdown pipeline
  extractDatroBlocks, checkMarkdownFile, renderMarkdownFile,
  remarkDatro, datroMarkdownItPlugin,
} from "datro";

// ── Parse ─────────────────────────────────────────────────────────────────────
const { ir, diagnostics, ok } = parse(source);

// ── Validate ──────────────────────────────────────────────────────────────────
const result = validate(ir!);
result.diagnostics
  .filter(d => d.severity === "error")
  .forEach(d => console.error(`${d.code}  ${d.message}`));

// ── Format (canonical form) ───────────────────────────────────────────────────
const canonical = format(ir!);

// ── Resolve imports ───────────────────────────────────────────────────────────
import { fsFileReader } from "datro";
const resolved = resolve(ir!, "/path/to/project", fsFileReader);

// ── Export ────────────────────────────────────────────────────────────────────
const dot        = exportDot(ir!);
const cytoscape  = exportCytoscape(ir!);
const json       = exportJsonIR(ir!);

// ── Render SVG/PNG (requires Graphviz) ────────────────────────────────────────
const { ok: renderOk, data } = render(ir!, "svg");

// ── Kind-aware export (dispatches by meta.kind) ───────────────────────────────
const plugin = resolveKind(ir!);        // falls back to architecture
const dot2   = plugin?.export(ir!, { format: "dot" });

// ── Markdown pipeline ─────────────────────────────────────────────────────────
const blocks  = extractDatroBlocks(markdownSource);     // pure, no I/O
const checked = checkMarkdownFile("docs/arch.md");      // validate only
const rendered = renderMarkdownFile("docs/arch.md", {   // validate + render
  outDir: "docs/assets",
  format: "svg",
});

// ── Register a custom kind plugin ────────────────────────────────────────────
import { registerKind, KindPlugin } from "datro";

const myKind: KindPlugin = {
  kind: "my-kind",
  displayName: "My Custom Kind",
  supportedFormats: ["json"],
  validate: (ir) => [],
  export: (ir, { format }) => JSON.stringify(ir),
};
registerKind(myKind);
```

### TypeScript Types

```typescript
import type {
  DatroIR, IRNode, IREdge, IRGroup, IRMeta,
  IRConstraint, IRImport, IRLayout, IRTheme, IRStyle,
  Diagnostic, ParseResult, ValidationResult, ResolveResult,
  NodeType, EdgeKind, EdgeDirection, LayoutAlgo, DiagramKind,
  KindPlugin, KindExportOptions, KindRenderResult,
  DatroBlock, MarkdownRenderOptions, MarkdownRenderResult,
} from "datro";
```

---

## JSON Schema

Every Datro IR is validated against [`schema/datro.schema.json`](schema/datro.schema.json) — a complete JSON Schema Draft-07 document:

```bash
# Validate any exported IR with AJV
npx ajv validate -s schema/datro.schema.json -d exported.ir.json
```

The schema enforces:
- All 23 node types as an enum
- All 21 edge kinds as an enum
- Palette hex patterns (`#RGB`, `#RRGGBB`, `#RRGGBBAA`)
- Required fields with `additionalProperties: false` everywhere

---

## Spec

Full language specification in [`spec/SPEC.md`](spec/SPEC.md):

- Complete EBNF grammar
- All 17 sections including imports, layout, theme, style, accessibility
- Every error code (E1xx–E9xx, Wxx, Ixx) with descriptions
- Security limits (1 MB max, 10k nodes, 50k edges, 32 nesting depth)
- Canonical form rules (deterministic formatting contract)
- Versioning and compatibility policy

Architectural Decision Records in [`spec/decisions/`](spec/decisions/).

---

## Security Limits

The parser enforces hard limits to prevent abuse in CI/toolchain environments:

| Limit | Value |
|-------|-------|
| Max file size | 1 MB |
| Max nesting depth | 32 |
| Max nodes per file | 10,000 |
| Max edges per file | 50,000 |
| Max identifier length | 128 chars |
| Max import depth | 10 levels |

---

## Project Structure

```
datro/
├── src/
│   ├── ir/          # DatroIR type definitions
│   ├── parser/      # Lexer + recursive-descent parser
│   ├── validator/   # 4-pass structural + semantic + accessibility validator
│   ├── formatter/   # Canonical formatter
│   ├── exporter/    # DOT, Cytoscape, JSON-IR, SVG/PNG renderer
│   ├── resolver/    # Import resolver (injectable FileReader)
│   ├── theme/       # WCAG 2.1 contrast utilities
│   └── cli/         # Commander.js CLI
├── tests/           # 206 Jest tests (8 suites)
│   └── conformance/ # 26 .dtro fixture files (valid/invalid/edge)
├── examples/        # 10 production-grade .dtro examples
├── spec/            # SPEC.md, PURPOSE.md, MERMAID-COMPARISON.md, ADRs
├── schema/          # datro.schema.json (JSON Schema Draft-07)
└── docs/            # SVG assets
```

---

## Roadmap

- [ ] **LSP server** — VS Code extension with diagnostics, hover, autocomplete
- [ ] **Watch mode** — `datro render --watch` for live SVG preview
- [ ] **diff command** — semantic diff between two `.dtro` files
- [ ] **Mermaid importer** — `datro import-mermaid diagram.mmd`
- [ ] **Structurizr bridge** — export to Structurizr DSL
- [ ] **elk.js export** — browser-native ELK layout
- [ ] **GitHub Action** — `datro/action@v1` for architecture gate in CI
- [ ] **npm registry publish** — `npm install -g datro`
- [ ] **Mindmap kind** — hierarchical topic maps with radial SVG layout
- [ ] **State machine kind** — `state`, `transition` blocks, UML-style render
- [ ] **Sequence kind** — actor lifelines, message arrows, activation boxes
- [ ] **VS Code extension** — syntax highlighting, inline diagnostics, snippets, preview

---

## Contributing

We welcome contributions of all kinds.

```sh
git clone https://github.com/mhmdevan/datro.git
cd datro && npm install && npm test
```

| Document | Contents |
|----------|----------|
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Dev setup, workflow, PR checklist, how to add a kind |
| [`GOVERNANCE.md`](GOVERNANCE.md) | Versioning, spec change tiers, release process |
| [`SECURITY.md`](SECURITY.md) | Security model, limits, vulnerability reporting |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | Community standards |
| [`CHANGELOG.md`](CHANGELOG.md) | Version history |

**CI:** Every PR runs `tsc --noEmit` + all 257 tests on Node 18, 20, and 22.

---

<div align="center">

**Datro** · MIT License · Built with TypeScript

[![CI](https://github.com/mhmdevan/datro/actions/workflows/ci.yml/badge.svg)](https://github.com/mhmdevan/datro/actions/workflows/ci.yml)

*Architecture deserves better than copy-paste diagrams.*

</div>
