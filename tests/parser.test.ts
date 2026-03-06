import { parse } from "../src/parser";

// ── Helpers ───────────────────────────────────────────────────────────────────

const wrap = (body: string) => `#!DATRO 1.0\n\n${body}`;

function parseOk(source: string) {
  const result = parse(source);
  const errors = result.diagnostics.filter(d => d.severity === "error");
  if (errors.length > 0) {
    throw new Error(`Expected parse to succeed but got errors:\n${errors.map(e => `  [${e.code}] ${e.message}`).join("\n")}`);
  }
  expect(result.ir).not.toBeNull();
  return result.ir!;
}

function parseErrors(source: string): string[] {
  const result = parse(source);
  return result.diagnostics.filter(d => d.severity === "error").map(d => d.code);
}

// ── Happy path tests ──────────────────────────────────────────────────────────

describe("Parser — happy path", () => {
  it("parses a minimal two-node graph", () => {
    const ir = parseOk(wrap(`
node a { type: service }
node b { type: database }
edge a -> b { kind: query }
    `));
    expect(ir.nodes).toHaveLength(2);
    expect(ir.edges).toHaveLength(1);
    expect(ir.edges[0].from).toBe("a");
    expect(ir.edges[0].to).toBe("b");
    expect(ir.edges[0].kind).toBe("query");
  });

  it("reads spec version from header", () => {
    const ir = parseOk(`#!DATRO 1.0\nnode x { type: service }\nnode y { type: service }\nedge x -> y {}`);
    expect(ir.specVersion).toBe("1.0");
  });

  it("parses meta block", () => {
    const ir = parseOk(wrap(`
meta {
  id: "test-graph"
  title: "Test Graph"
  version: "2.0.0"
  tags: ["a", "b"]
  author: "tester"
}
node x { type: service }
node y { type: service }
edge x -> y {}
    `));
    expect(ir.meta?.id).toBe("test-graph");
    expect(ir.meta?.title).toBe("Test Graph");
    expect(ir.meta?.version).toBe("2.0.0");
    expect(ir.meta?.tags).toEqual(["a", "b"]);
    expect(ir.meta?.author).toBe("tester");
  });

  it("defaults node label to id", () => {
    const ir = parseOk(wrap(`node my_svc { type: service }\nnode b { type: service }\nedge my_svc -> b {}`));
    expect(ir.nodes[0].label).toBe("my_svc");
  });

  it("overrides node label", () => {
    const ir = parseOk(wrap(`node my_svc { label: "My Service"\ntype: service }\nnode b {type: service}\nedge my_svc -> b {}`));
    const node = ir.nodes.find(n => n.id === "my_svc")!;
    expect(node.label).toBe("My Service");
  });

  it("defaults node type to unknown", () => {
    const ir = parseOk(wrap(`node x {}\nnode y {}\nedge x -> y {}`));
    expect(ir.nodes[0].type).toBe("unknown");
  });

  it("defaults edge kind to unknown", () => {
    const ir = parseOk(wrap(`node x { type: service }\nnode y { type: service }\nedge x -> y {}`));
    expect(ir.edges[0].kind).toBe("unknown");
  });

  it("defaults edge weight to 1.0", () => {
    const ir = parseOk(wrap(`node x { type: service }\nnode y { type: service }\nedge x -> y {}`));
    expect(ir.edges[0].weight).toBe(1.0);
  });

  it("defaults edge async to false", () => {
    const ir = parseOk(wrap(`node x { type: service }\nnode y { type: service }\nedge x -> y {}`));
    expect(ir.edges[0].async).toBe(false);
  });

  it("parses edge weight override", () => {
    const ir = parseOk(wrap(`
node x { type: service }
node y { type: service }
edge x -> y { weight: 3.5 }
    `));
    expect(ir.edges[0].weight).toBe(3.5);
  });

  it("parses async: true", () => {
    const ir = parseOk(wrap(`
node x { type: service }
node y { type: queue }
edge x -> y { kind: publish\nasync: true }
    `));
    expect(ir.edges[0].async).toBe(true);
  });

  it("parses <-> bidirectional edge", () => {
    const ir = parseOk(wrap(`
node x { type: service }
node y { type: service }
edge x <-> y { kind: grpc }
    `));
    expect(ir.edges[0].direction).toBe("<->");
  });

  it("parses -- undirected edge", () => {
    const ir = parseOk(wrap(`
node x { type: service }
node y { type: service }
edge x -- y { kind: tcp }
    `));
    expect(ir.edges[0].direction).toBe("--");
  });

  it("parses group block with members", () => {
    const ir = parseOk(wrap(`
node x { type: service }
node y { type: database }
group backend { label: "Backend"\nmembers: [x, y] }
edge x -> y { kind: query }
    `));
    expect(ir.groups).toHaveLength(1);
    expect(ir.groups[0].id).toBe("backend");
    expect(ir.groups[0].members).toContain("x");
    expect(ir.groups[0].members).toContain("y");
  });

  it("parses node group reference", () => {
    const ir = parseOk(wrap(`
group g { label: "G" }
node x { type: service\ngroup: g }
node y { type: service }
edge x -> y {}
    `));
    expect(ir.nodes.find(n => n.id === "x")?.group).toBe("g");
  });

  it("parses attrs block", () => {
    const ir = parseOk(wrap(`
node x {
  type: service
  attrs {
    tech: "nestjs"
    replicas: 3
    active: true
    meta: null
  }
}
node y { type: service }
edge x -> y {}
    `));
    const node = ir.nodes.find(n => n.id === "x")!;
    expect(node.attrs["tech"]).toBe("nestjs");
    expect(node.attrs["replicas"]).toBe(3);
    expect(node.attrs["active"]).toBe(true);
    expect(node.attrs["meta"]).toBeNull();
  });

  it("parses list attr value", () => {
    const ir = parseOk(wrap(`
node x {
  type: service
  attrs {
    skills: ["ts", "python", "go"]
  }
}
node y { type: service }
edge x -> y {}
    `));
    expect(ir.nodes[0].attrs["skills"]).toEqual(["ts", "python", "go"]);
  });

  it("parses constraint block", () => {
    const ir = parseOk(wrap(`
node db { type: database }
node ext { type: external }
edge db -> ext { kind: http }
constraint {
  id: "c1"
  rule: "database !-> external"
  message: "no db to external"
  severity: error
}
    `));
    expect(ir.constraints).toHaveLength(1);
    expect(ir.constraints[0].id).toBe("c1");
    expect(ir.constraints[0].rule).toBe("database !-> external");
    expect(ir.constraints[0].severity).toBe("error");
  });

  it("parses edge without block body", () => {
    const ir = parseOk(wrap(`
node a { type: service }
node b { type: service }
edge a -> b
    `));
    expect(ir.edges).toHaveLength(1);
  });

  it("handles multiple edges between same nodes (different kinds)", () => {
    const ir = parseOk(wrap(`
node a { type: service }
node b { type: database }
edge a -> b { kind: query }
edge a -> b { kind: write }
    `));
    expect(ir.edges).toHaveLength(2);
  });

  it("ignores comments", () => {
    const ir = parseOk(wrap(`
# This is a comment
node a { type: service } # inline-ish comment on next line
node b { type: service }
# another comment
edge a -> b { kind: http }
    `));
    expect(ir.nodes).toHaveLength(2);
    expect(ir.edges).toHaveLength(1);
  });

  it("handles CRLF line endings", () => {
    const src = "#!DATRO 1.0\r\nnode a { type: service }\r\nnode b { type: service }\r\nedge a -> b {}\r\n";
    const ir = parseOk(src);
    expect(ir.nodes).toHaveLength(2);
  });

  it("handles BOM", () => {
    const src = "\ufeff#!DATRO 1.0\nnode a { type: service }\nnode b { type: service }\nedge a -> b {}";
    const ir = parseOk(src);
    expect(ir.nodes).toHaveLength(2);
  });
});

// ── Error / failure tests ─────────────────────────────────────────────────────

describe("Parser — error cases", () => {
  it("returns E100 for missing magic header", () => {
    const codes = parseErrors("node a { type: service }");
    expect(codes).toContain("E100");
  });

  it("returns E902 for oversized file", () => {
    const huge = "#!DATRO 1.0\n" + "a".repeat(2 * 1024 * 1024);
    const codes = parseErrors(huge);
    expect(codes).toContain("E902");
  });

  it("emits W902 for unknown node type (forward compat)", () => {
    const result = parse(wrap(`node x { type: quantum_processor }\nnode y {}\nedge x -> y {}`));
    const warns = result.diagnostics.filter(d => d.code === "W902");
    expect(warns).toHaveLength(1);
  });

  it("emits W903 for unknown edge kind (forward compat)", () => {
    const result = parse(wrap(`node x { type: service }\nnode y { type: service }\nedge x -> y { kind: telepathy }`));
    const warns = result.diagnostics.filter(d => d.code === "W903");
    expect(warns).toHaveLength(1);
  });

  it("emits E101 for duplicate meta block", () => {
    const codes = parseErrors(wrap(`
meta { id: "a" }
meta { id: "b" }
node x { type: service }
node y { type: service }
edge x -> y {}
    `));
    expect(codes).toContain("E101");
  });

  it("emits E303 for negative edge weight", () => {
    const codes = parseErrors(wrap(`
node a { type: service }
node b { type: service }
edge a -> b { weight: -1 }
    `));
    expect(codes).toContain("E303");
  });
});
