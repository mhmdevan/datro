# Datro — Purpose Statement

## What Problem Does It Solve?

Software and system diagrams live in two broken worlds today:
- **GUI tools** (draw.io, Lucidchart): fast to draw, impossible to diff, tied to proprietary formats,
  impossible to generate or transform programmatically.
- **Text tools** (Mermaid, PlantUML): too limited in expressiveness, weak constraint support,
  no stable IR, no semantic validation, inconsistent formatting, poor extensibility.

Datro is a **text-first, model-first graph description language** that treats your architecture
or process diagram as structured data, not a picture. It gives you:

1. **Diffable architecture-as-code** — commit it, PR-review it, CI-validate it
2. **Semantic validation** — your diagram enforces your architectural rules
3. **Multiple render targets** — same source → DOT, Cytoscape JSON, SVG, PNG
4. **Canonical formatting** — `datro fmt` ensures two authors produce identical files
5. **Constraint system** — encode rules like "databases cannot directly serve external traffic"

---

## What Does It Model?

| Concept     | Description                                                        |
|-------------|--------------------------------------------------------------------|
| **Node**    | Any entity: service, database, queue, user, actor, process, system |
| **Edge**    | A directed or undirected relationship between two nodes            |
| **Group**   | A logical cluster of nodes (e.g., team boundary, VPC, domain)     |
| **Attribute** | Typed key-value metadata on any element                          |
| **Constraint** | A declarative rule that the validator enforces                  |
| **Meta**    | Document-level metadata: id, title, version, tags, created_at     |

Datro covers:
- Software architecture (microservices, monoliths, cloud infra)
- Data flow diagrams
- Business process flows
- Dependency graphs
- System context / C4-style diagrams
- ERD-lite (entities + relationships, not full column definitions)

---

## What Does It NOT Model?

| Out of Scope           | Reason                                                              |
|------------------------|---------------------------------------------------------------------|
| Pixel-perfect layout   | Layout is a renderer concern, not a model concern                  |
| Animations / transitions | Renderer concern                                                  |
| Full ERD (columns, indices) | Use a dedicated schema language (SQL DDL, Prisma)             |
| Sequence diagrams      | Temporal ordering is a different paradigm; out of v1 scope         |
| Gantt / timeline charts | Not graphs                                                        |
| UI wireframes          | Not graphs                                                         |
| Styling / colors       | Nodes carry semantic type hints; themes live in renderers          |

---

## Design Principles

### 1. Model-First
The `.dtro` file is the single source of truth. Renderers are pure outputs.
No renderer state feeds back into the model.

### 2. Forward Compatibility
Files written for v1.0 parse and validate under v1.1+ with at most warnings, never errors,
unless they use features explicitly marked deprecated in the CHANGELOG.

### 3. Deterministic
`parse(file)` → same IR. `fmt(file)` → same canonical text. `export(IR, target)` → same output.
Randomness has no place in the toolchain.

### 4. Fail Loudly, Fail Precisely
Every error has a code (E001…), a line/column, and a human-readable message.
The parser never silently ignores malformed input.

### 5. Safe Parsing
The parser enforces hard limits (file size, nesting depth, node count) to prevent
denial-of-service from malicious inputs.

### 6. Minimal Footprint
The core spec is small. Extensions come via attributes and constraints, not new syntax.
A reader who knows the grammar can understand any valid `.dtro` file.
