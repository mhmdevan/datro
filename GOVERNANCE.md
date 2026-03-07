# Datro Governance & Change Control

## Overview

Datro is an MIT-licensed open-source project.  This document describes how
decisions are made about the language specification, breaking changes, and
release process.

---

## Roles

| Role | Description |
|------|-------------|
| **Maintainer** | Can merge PRs, tag releases, publish to npm |
| **Contributor** | Anyone who submits a PR |
| **Spec Editor** | Maintainer responsible for `spec/SPEC.md` changes |

---

## Spec Change Policy

The language specification (`spec/SPEC.md`) is the source of truth for the
Datro format.  Changes to the spec fall into three tiers:

### Tier 1 — Non-breaking additions (minor version bump)

- New optional `meta` fields
- New node types or edge kinds
- New built-in diagram kinds
- New CLI flags that don't change existing behaviour

**Process:** PR + 1 maintainer approval + passing CI → merge → minor version bump.

### Tier 2 — Behavioural changes (minor or patch)

- Changing default values
- Tightening validation rules (new warnings for previously-accepted input)
- New error codes for previously-undefined behaviour

**Process:** PR + 2 maintainer approvals + discussion period of 7 days.

### Tier 3 — Breaking changes (major version bump)

- Removing or renaming keywords
- Changing magic header (`#!DATRO`)
- Removing exported API surface
- Tightening previously-accepted syntax to errors

**Process:**
1. Open a "Breaking Change Proposal" GitHub issue with rationale and migration path.
2. 14-day community comment period.
3. 2 maintainer approvals.
4. Breaking change is released only in a **major version** (e.g., `1.0.0 → 2.0.0`).

---

## Versioning

Datro follows [Semantic Versioning 2.0](https://semver.org/):

```
MAJOR.MINOR.PATCH

MAJOR — breaking spec or API change
MINOR — new features, non-breaking
PATCH — bug fixes, non-breaking
```

Pre-release tags (`-alpha.1`, `-beta.1`, `-rc.1`) are used for unstable releases.

---

## Release Process

1. Ensure `npm test` passes on `main`.
2. Update `CHANGELOG.md` with the new version section.
3. Bump `version` in `package.json`.
4. Create a git tag: `git tag v0.2.0 && git push origin v0.2.0`.
5. The `release.yml` GitHub Actions workflow automatically:
   - Runs tests
   - Builds `dist/`
   - Creates a GitHub Release with changelog notes
   - Publishes to npm (non-pre-release tags only)

---

## JSON Schema

The JSON Schema (`schema/datro.schema.json`) is versioned alongside the spec.
Any spec change that adds or modifies fields **must** update the schema.

---

## Backwards Compatibility Promise

From `v1.0.0` onward:

- All `.dtro` files valid under spec `1.x` will parse under any `1.y` (y > x).
- The `DatroIR` TypeScript interface may gain optional fields without a major bump.
- Removal of any exported symbol requires a major bump.

During `0.x`: no backwards compatibility guarantees; breaking changes may occur
in any minor version.
