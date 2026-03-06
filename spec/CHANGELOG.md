# Datro CHANGELOG

## [Unreleased] — 1.0.0

### Added
- Magic header `#!DATRO 1.0`
- `meta`, `node`, `edge`, `group`, `constraint` blocks
- 23 built-in node types; 21 built-in edge kinds
- Directed (`->`), bidirectional (`<->`), undirected (`--`) edges
- Constraint rule DSL: `!->`, `->`, `<->`, `!<->`, `in`, `!in` verbs with wildcard `*`
- Structural validation: E2xx (nodes), E3xx (edges), E4xx (groups), E1xx (meta)
- Semantic validation: E5xx (constraints), W3xx (duplicate edges)
- Info hints: I001 (isolated nodes), I002 (empty groups), I003 (no meta)
- Canonical formatter with deterministic ordering
- Graphviz DOT exporter
- Cytoscape.js JSON exporter with compound nodes
- JSON IR dump exporter
- SVG/PNG renderer via Graphviz `dot` binary
- CLI: `validate`, `fmt`, `export`, `render` commands
- Security limits: 1 MB file, 32 nesting depth, 10k nodes, 50k edges
- UTF-8 encoding with BOM handling
- CRLF normalization
- 10 real-world example `.dtro` files
- 125-test conformance + unit test suite
