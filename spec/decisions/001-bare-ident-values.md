# Decision 001 — Bare identifier values for enum fields

## Decision
Fields like `type`, `kind`, `severity` accept bare identifiers without quotes:
```
type: service      ✓  (not  type: "service")
kind: query        ✓
severity: error    ✓
```

## Rationale
- Reduces noise for the most common case (writing architecture diagrams)
- Enum values are known at spec time; no ambiguity vs string literals
- Consistent with how Terraform HCL, Dhall, and TOML handle this
- String literals remain required for arbitrary text (labels, messages, urls)

## Trade-offs
- Parser must accept IDENT as a valid `parseValue()` result → slightly looser grammar
- An unknown IDENT value that is used where a typed enum is expected emits a warning
  (W902/W903) rather than an error, preserving forward compatibility

## Alternatives considered
- Require quotes everywhere (Mermaid-style): rejected — verbose, poor DX
- Single-quotes for enums: rejected — inconsistent, adds a third string type
