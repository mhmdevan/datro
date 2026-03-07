# Contributing to Datro

Thank you for your interest in contributing!  Datro is an open-source project
and we welcome bug reports, feature requests, documentation improvements, and
code contributions.

---

## Table of Contents

1. [Quick start](#quick-start)
2. [Development workflow](#development-workflow)
3. [Commit conventions](#commit-conventions)
4. [Pull request checklist](#pull-request-checklist)
5. [Spec changes](#spec-changes)
6. [Adding a diagram kind](#adding-a-diagram-kind)
7. [Reporting bugs](#reporting-bugs)

---

## Quick start

```sh
git clone https://github.com/mhmdevan/datro.git
cd datro
npm install
npm test          # 257 tests should pass
npm run build     # compile TypeScript → dist/
```

Requirements: **Node ≥ 18**, **npm ≥ 9**.
Optional: **Graphviz** (`dot` binary) for SVG/PNG rendering tests.

---

## Development workflow

```
src/
  ir/           IR type definitions (types.ts)
  parser/       Lexer + recursive-descent parser
  validator/    4-pass validator (structural → semantic → constraint → a11y)
  formatter/    Canonical formatter
  resolver/     Import resolver (injectable FileReader)
  exporter/     DOT, Cytoscape JSON, JSON-IR exporters + Graphviz renderer
  theme/        WCAG 2.1 contrast utilities
  kinds/        Kind plugin registry + Architecture plugin
  markdown/     Block extractor, remark plugin, markdown-it plugin, CLI pipeline
  cli/          Commander.js CLI
tests/          Jest test suites (co-located with src structure)
spec/           SPEC.md language specification
schema/         JSON Schema (Draft-07)
examples/       Example .dtro files
docs/           SVG assets for README
```

### Running specific tests

```sh
npm test -- --testPathPattern=parser        # parser tests only
npm test -- --testPathPattern=kinds         # kinds registry tests
npm test -- --coverage                      # with coverage report
```

### Key design invariants

- **The parser never throws** — it returns `Diagnostic[]` with location info.
- **IR is immutable by convention** — transform by creating new objects.
- **Security limits are enforced at parse time** (1 MB, 10k nodes, 50k edges, depth 32).
- **All tests must pass** before a PR is merged.  `npm test` must exit 0.

---

## Commit conventions

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add sequence kind plugin
fix: parser crash on empty attr block
docs: update SPEC §18 markdown section
test: add coverage for resolveKind fallback
chore: bump commander to v13
```

Breaking changes: append `!` and add `BREAKING CHANGE:` footer.

---

## Pull request checklist

Before opening a PR, verify:

- [ ] `npm test` passes (257+ tests, 0 failures)
- [ ] `npx tsc --noEmit` passes (no type errors)
- [ ] New public API is covered by tests
- [ ] New language features are documented in `spec/SPEC.md`
- [ ] JSON Schema (`schema/datro.schema.json`) updated if new fields added
- [ ] `README.md` updated if the change affects the user-facing API
- [ ] Commit messages follow Conventional Commits format

---

## Spec changes

Changes to `spec/SPEC.md` that affect the **language syntax or semantics**
require a spec PR with:

1. The new/modified section(s) with EBNF grammar and field tables
2. Corresponding parser/validator implementation
3. At least 3 new test cases exercising the new rule
4. Updated JSON Schema if new fields are added

See `GOVERNANCE.md` for the full change-control policy.

---

## Adding a diagram kind

1. Create `src/kinds/<your-kind>/index.ts` implementing `KindPlugin`.
2. Register it in `src/kinds/index.ts`.
3. Add `"<your-kind>"` to `DIAGRAM_KINDS` in `src/ir/types.ts`.
4. Add §19 entry in `spec/SPEC.md`.
5. Write tests in `tests/kinds-<your-kind>.test.ts`.
6. Add an example in `examples/`.

---

## Reporting bugs

Please open an issue at <https://github.com/mhmdevan/datro/issues> and include:

- Datro version (`datro --version`)
- Minimal `.dtro` source that reproduces the problem
- Expected vs actual behaviour
- Node.js version and OS
