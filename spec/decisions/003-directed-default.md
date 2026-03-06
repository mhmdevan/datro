# Decision 003 — Directed edges as default; undirected via --

## Decision
`->` is the default edge operator. `<->` is bidirectional. `--` is undirected.
All are stored in the IR as-is; the exporter decides how to render them.

## Rationale
- Architecture diagrams are almost always directional (client calls server, not vice versa)
- Having `->` as default means the common case is the shortest to write
- `<->` is kept for cases where both directions truly matter (CDC streams, peer links)
- `--` is kept for undirected logical relationships (domain model connections)

## In the IR
- Bidirectional `<->` stays as a single `IREdge` with `direction: "<->"`
- Exporters expand it as needed (DOT: `dir=both`; Cytoscape: two edges)
- This prevents double-counting in constraint evaluation

## Alternatives considered
- Expand `<->` to two IR edges: rejected — complicates constraint rules and formatting
- Make `--` the default: rejected — wrong for software architecture (primary use case)
