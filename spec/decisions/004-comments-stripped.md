# Decision 004 — Comments stripped from IR (not preserved)

## Decision
`# ...` comments are stripped during lexing and do not appear in the IR
or canonical output.

## Rationale
- Canonical formatting (`datro fmt`) must be deterministic — if comments
  were preserved, two identical models with different comments would not
  produce identical canonical output, breaking the "same model = same file" guarantee
- Comments in architecture files tend to become stale quickly; if metadata
  is useful it should be an attribute (`attrs { description: "..." }`)

## Consequences
- `datro fmt --write` strips comments from the file — this is a documented
  side effect and intentional
- Users who want to annotate nodes should use `attrs { description: "..." }`

## Alternatives considered
- Preserve comments in IR but strip in canonical output: complex to implement
  correctly (associating comments with the right node), fragile in diffs
- `//` doc-comments attached to the next block: noted as a future `v1.1` feature
