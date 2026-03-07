# Security Policy

## Supported Versions

| Version | Supported |
|---------|-----------|
| 0.1.x   | ✅ Current |

## Reporting a Vulnerability

**Please do not file a public GitHub issue for security vulnerabilities.**

Report security issues by emailing the maintainers directly or by using
[GitHub's private vulnerability reporting](https://github.com/mhmdevan/datro/security/advisories/new).

Include:

- A description of the vulnerability and its potential impact
- Steps to reproduce (minimal `.dtro` source if applicable)
- Any suggested mitigations

We will acknowledge receipt within **48 hours** and aim to release a fix within
**14 days** for critical issues.

## Security Model

Datro is a **build-time tool** — it parses `.dtro` files and generates output.
The threat model focuses on:

### Parser Safety

The parser enforces hard limits to prevent resource exhaustion from untrusted
input:

| Limit | Value |
|-------|-------|
| Max file size | 1 MB |
| Max nodes | 10,000 |
| Max edges | 50,000 |
| Max import depth | 10 |
| Max identifier length | 128 chars |
| Max string length | 4,096 chars |
| Max AST depth | 32 |

The parser **never throws** — all errors are returned as `Diagnostic[]`.

### Import Resolution

- Import paths are resolved relative to the source file's directory.
- Absolute paths are rejected (E6xx error codes).
- Circular imports are detected and rejected (E602).
- SSRF via `import` is not possible in the current file-based resolver.
- Future network-based resolvers must implement their own allowlist/blocklist.

### Rendering

- Graphviz `dot` binary is invoked via `spawnSync` with a 30-second timeout.
- Temp files are written to `os.tmpdir()` and cleaned up after rendering.
- No user-controlled input is passed as shell arguments — inputs are written
  to temp files to avoid shell injection.

### Markdown Embedding

- Embedded Datro blocks are subject to the same parser limits.
- Output SVG is rendered by Graphviz; no script tags are generated.
- The markdown-it and remark plugins HTML-escape all user-controlled strings
  before injecting into output HTML.
