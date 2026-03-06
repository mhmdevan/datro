import { parse } from "../src/parser";
import { exportDot } from "../src/exporter/dot";
import { exportCytoscape } from "../src/exporter/cytoscape";
import { exportJsonIR } from "../src/exporter/json-ir";

const wrap = (body: string) => `#!DATRO 1.0\n\n${body}`;

function getIR(source: string) {
  const result = parse(source);
  expect(result.ir).not.toBeNull();
  return result.ir!;
}

const SIMPLE = wrap(`
meta { id: "test"\ntitle: "Test Graph" }
group g { label: "G"\nmembers: [svc] }
node svc { label: "My Service"\ntype: service\nattrs { tech: "nestjs" } }
node db  { label: "Database"\ntype: database }
node ext { label: "External"\ntype: external }
edge svc -> db  { kind: query\nlabel: "fetch" }
edge svc -> ext { kind: http\nasync: true }
edge db  <-> svc { kind: stream }
`);

// ── DOT exporter ──────────────────────────────────────────────────────────────

describe("DOT exporter", () => {
  it("produces valid DOT starting with digraph", () => {
    const ir  = getIR(SIMPLE);
    const dot = exportDot(ir);
    expect(dot).toMatch(/^digraph /);
  });

  it("includes all node ids", () => {
    const ir  = getIR(SIMPLE);
    const dot = exportDot(ir);
    expect(dot).toContain('"svc"');
    expect(dot).toContain('"db"');
    expect(dot).toContain('"ext"');
  });

  it("includes edge arrows", () => {
    const ir  = getIR(SIMPLE);
    const dot = exportDot(ir);
    expect(dot).toContain('"svc" -> "db"');
    expect(dot).toContain('"svc" -> "ext"');
  });

  it("marks async edges as dashed", () => {
    const ir  = getIR(SIMPLE);
    const dot = exportDot(ir);
    // The async edge svc->ext should have style=dashed
    expect(dot).toMatch(/"svc" -> "ext".*style="dashed"/);
  });

  it("wraps groups as subgraph clusters", () => {
    const ir  = getIR(SIMPLE);
    const dot = exportDot(ir);
    expect(dot).toContain("subgraph cluster_");
  });

  it("includes node shape hint for database", () => {
    const ir  = getIR(SIMPLE);
    const dot = exportDot(ir);
    expect(dot).toMatch(/shape="cylinder"/);
  });

  it("ends with newline", () => {
    const ir  = getIR(SIMPLE);
    expect(exportDot(ir).endsWith("\n")).toBe(true);
  });
});

// ── Cytoscape exporter ────────────────────────────────────────────────────────

describe("Cytoscape exporter", () => {
  it("produces valid JSON", () => {
    const ir  = getIR(SIMPLE);
    const raw = exportCytoscape(ir);
    expect(() => JSON.parse(raw)).not.toThrow();
  });

  it("has elements.nodes and elements.edges keys", () => {
    const ir   = getIR(SIMPLE);
    const json = JSON.parse(exportCytoscape(ir));
    expect(json.elements).toHaveProperty("nodes");
    expect(json.elements).toHaveProperty("edges");
  });

  it("includes all nodes", () => {
    const ir   = getIR(SIMPLE);
    const json = JSON.parse(exportCytoscape(ir));
    const nodeIds = json.elements.nodes.map((n: any) => n.data.id);
    expect(nodeIds).toContain("svc");
    expect(nodeIds).toContain("db");
    expect(nodeIds).toContain("ext");
  });

  it("assigns parent group for grouped nodes", () => {
    const ir   = getIR(SIMPLE);
    const json = JSON.parse(exportCytoscape(ir));
    const svcNode = json.elements.nodes.find((n: any) => n.data.id === "svc");
    expect(svcNode.data.parent).toBe("group__g");
  });

  it("adds group compound nodes", () => {
    const ir   = getIR(SIMPLE);
    const json = JSON.parse(exportCytoscape(ir));
    const groupNode = json.elements.nodes.find((n: any) => n.data.id === "group__g");
    expect(groupNode).toBeDefined();
    expect(groupNode.data.type).toBe("group");
  });

  it("includes edges", () => {
    const ir   = getIR(SIMPLE);
    const json = JSON.parse(exportCytoscape(ir));
    const edges = json.elements.edges;
    expect(edges.length).toBeGreaterThanOrEqual(3);
  });

  it("marks async edges with class datro-async", () => {
    const ir   = getIR(SIMPLE);
    const json = JSON.parse(exportCytoscape(ir));
    const asyncEdge = json.elements.edges.find(
      (e: any) => e.data.source === "svc" && e.data.target === "ext"
    );
    expect(asyncEdge?.classes).toContain("datro-async");
  });

  it("expands <-> into two Cytoscape edges", () => {
    const ir   = getIR(SIMPLE);
    const json = JSON.parse(exportCytoscape(ir));
    const biEdges = json.elements.edges.filter(
      (e: any) =>
        (e.data.source === "db" && e.data.target === "svc") ||
        (e.data.source === "svc" && e.data.target === "db")
    );
    // Expect at least 2 (original + reverse)
    expect(biEdges.length).toBeGreaterThanOrEqual(2);
  });

  it("includes meta information", () => {
    const ir   = getIR(SIMPLE);
    const json = JSON.parse(exportCytoscape(ir));
    expect(json.meta?.title).toBe("Test Graph");
    expect(json.meta?.specVersion).toBe("1.0");
  });

  it("includes default style array", () => {
    const ir   = getIR(SIMPLE);
    const json = JSON.parse(exportCytoscape(ir));
    expect(Array.isArray(json.style)).toBe(true);
    expect(json.style.length).toBeGreaterThan(0);
  });
});

// ── JSON IR exporter ──────────────────────────────────────────────────────────

describe("JSON IR exporter", () => {
  it("produces valid JSON", () => {
    const ir  = getIR(SIMPLE);
    const raw = exportJsonIR(ir);
    expect(() => JSON.parse(raw)).not.toThrow();
  });

  it("round-trips through JSON preserving node count", () => {
    const ir   = getIR(SIMPLE);
    const json = JSON.parse(exportJsonIR(ir));
    expect(json.nodes).toHaveLength(ir.nodes.length);
    expect(json.edges).toHaveLength(ir.edges.length);
    expect(json.groups).toHaveLength(ir.groups.length);
  });

  it("includes specVersion", () => {
    const ir   = getIR(SIMPLE);
    const json = JSON.parse(exportJsonIR(ir));
    expect(json.specVersion).toBe("1.0");
  });
});

// ── Conformance: golden file tests ────────────────────────────────────────────

import * as fs   from "fs";
import * as path from "path";

function loadConformanceFile(dir: string, name: string): string {
  return fs.readFileSync(
    path.join(__dirname, "conformance", dir, name),
    "utf8"
  );
}

describe("Exporter conformance", () => {
  it("exports minimal.dtro to valid DOT without errors", () => {
    const source = loadConformanceFile("valid", "minimal.dtro");
    const ir = getIR(source);
    const dot = exportDot(ir);
    expect(dot).toMatch(/^digraph /);
    expect(dot).toContain('"a"');
    expect(dot).toContain('"b"');
  });

  it("exports full-featured.dtro to Cytoscape JSON without errors", () => {
    const source = loadConformanceFile("valid", "full-featured.dtro");
    const ir = getIR(source);
    const cy = exportCytoscape(ir);
    const json = JSON.parse(cy);
    expect(json.elements.nodes.length).toBeGreaterThan(0);
  });
});
