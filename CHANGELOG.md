# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.1.0] — 2024-12-01

### Added

- **Core DSL** — text-first `.dtro` format with magic header `#!DATRO 1.0`
- **Parser** — recursive-descent, never-throws, returns `Diagnostic[]` with locations
- **Lexer** — full tokenisation with BOM strip, CRLF normalisation
- **DatroIR** — stable intermediate representation: nodes, edges, groups, constraints, imports, layout, theme, style
- **Validator** — 4-pass: structural → semantic (constraints) → info hints → WCAG 2.1 accessibility
- **Formatter** — canonical form with deterministic block order and lexicographic sort
- **Import resolver** — namespace aliasing, expose whitelist, circular detection, depth limit 10
- **Exporters** — DOT (theme-aware), Cytoscape.js JSON, JSON-IR (lossless)
- **Renderer** — SVG/PNG via Graphviz `dot` binary
- **Theme system** — `theme` block with palette, typography, WCAG contrast checking
- **Style system** — `style` block with `by_type`, `by_id`, `by_edge_kind`, `by_edge_attr`
- **Layout control** — `layout` block with direction (LR/RL/TB/BT), algorithm, spacing
- **Kind plugin registry** — `meta.kind` dispatch, `KindPlugin` interface, Architecture plugin
- **Markdown embedding** — fenced code block extraction, remark plugin, markdown-it plugin, `datro md` CLI
- **CLI** — `validate`, `fmt`, `export`, `render`, `md check`, `md render` commands
- **SPEC** — 19-section language specification in `spec/SPEC.md`
- **JSON Schema** — Draft-07 schema at `schema/datro.schema.json`
- **257 tests** — Jest, 10 suites, 100% core-module coverage
- **23 node types**, **21 edge kinds**, **5 diagram kinds** (architecture stable; mindmap/state/sequence/algorithm stubs)
- **14 Mermaid gap solutions** (modularity, metadata, validation, accessibility, multi-diagram, versioning, …)
- **9 example `.dtro` files** (hello-world through cloud-infra)
- **CI** — GitHub Actions: test matrix (Node 18/20/22) + automated release workflow

[0.1.0]: https://github.com/mhmdevan/datro/releases/tag/v0.1.0
