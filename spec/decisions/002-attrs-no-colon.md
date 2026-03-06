# Decision 002 — attrs block uses no colon

## Decision
The `attrs` sub-block uses block syntax without a colon:
```
node svc {
  type: service
  attrs {          ← no colon
    tech: "nestjs"
  }
}
```

## Rationale
- Visually distinguishes a nested block from a scalar value
- Consistent with top-level block syntax (`node id { }`, `group id { }`)
- Avoids `attrs: { ... }` which looks like a JSON object inside a DSL

## Trade-offs
- Parser must treat `attrs` as a special keyword in block contexts
- The grammar has one inconsistency: most fields use `key: value`, but `attrs { }` does not

## Alternatives considered
- `attrs: { key: value }` — reads as a coerced JSON object, rejected for clarity
- Flat attrs at node top level without a block — allowed (attrs outside `attrs {}` are
  merged in), but the block form is canonical when there are many attributes
