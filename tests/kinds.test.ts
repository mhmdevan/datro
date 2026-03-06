/**
 * tests/kinds.test.ts
 * Kind registry + architecture plugin tests
 */

import {
  registerKind,
  getKind,
  listKinds,
  hasKind,
  resolveKind,
  KindPlugin,
} from "../src/kinds/registry";
import { architecturePlugin } from "../src/kinds/architecture/index";
import { DatroIR } from "../src/ir/types";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeIR(partial: Partial<DatroIR> = {}): DatroIR {
  return {
    specVersion: "1.0",
    nodes: [],
    edges: [],
    groups: [],
    constraints: [],
    imports: [],
    ...partial,
  };
}

function minIR(): DatroIR {
  return makeIR({
    nodes: [{ id: "a", label: "A", type: "service", attrs: {} }],
    edges: [],
  });
}

// ── Registry tests ────────────────────────────────────────────────────────────

describe("KindRegistry", () => {
  // Fresh registry for isolated tests
  beforeEach(() => {
    // Clear internal map by re-importing; since we can't easily reset singletons,
    // we test the API surface through the architecture plugin fixture
  });

  it("registers and retrieves a plugin", () => {
    registerKind(architecturePlugin);
    expect(getKind("architecture")).toBe(architecturePlugin);
  });

  it("hasKind returns true after registration", () => {
    registerKind(architecturePlugin);
    expect(hasKind("architecture")).toBe(true);
  });

  it("hasKind returns false for unregistered kind", () => {
    expect(hasKind("__nonexistent__")).toBe(false);
  });

  it("listKinds includes all registered kinds", () => {
    registerKind(architecturePlugin);
    const kinds = listKinds();
    expect(kinds).toContain("architecture");
  });

  it("registerKind overwrites existing plugin with same kind", () => {
    const stub: KindPlugin = {
      kind: "architecture",
      displayName: "Stub",
      supportedFormats: [],
      validate: () => [],
      export: () => "stub",
    };
    registerKind(stub);
    expect(getKind("architecture")).toBe(stub);
    // restore
    registerKind(architecturePlugin);
  });
});

// ── resolveKind tests ──────────────────────────────────────────────────────────

describe("resolveKind", () => {
  beforeAll(() => {
    registerKind(architecturePlugin);
  });

  it("returns architecture plugin when meta.kind = 'architecture'", () => {
    const ir = makeIR({ meta: { attrs: {}, kind: "architecture" } });
    expect(resolveKind(ir)).toBe(architecturePlugin);
  });

  it("falls back to architecture when no meta", () => {
    const ir = makeIR();
    expect(resolveKind(ir)?.kind).toBe("architecture");
  });

  it("falls back to architecture when meta.kind absent", () => {
    const ir = makeIR({ meta: { attrs: {} } });
    expect(resolveKind(ir)?.kind).toBe("architecture");
  });

  it("falls back to architecture when meta.kind is unknown string", () => {
    const ir = makeIR({ meta: { attrs: {}, kind: "state" as any } });
    // "state" is not registered → falls back to architecture
    if (!hasKind("state")) {
      expect(resolveKind(ir)?.kind).toBe("architecture");
    }
  });
});

// ── architecturePlugin tests ──────────────────────────────────────────────────

describe("architecturePlugin — metadata", () => {
  it("has kind = 'architecture'", () => {
    expect(architecturePlugin.kind).toBe("architecture");
  });

  it("supports dot, cytoscape, json, svg, png formats", () => {
    const fmts = architecturePlugin.supportedFormats as readonly string[];
    expect(fmts).toContain("dot");
    expect(fmts).toContain("cytoscape");
    expect(fmts).toContain("json");
    expect(fmts).toContain("svg");
    expect(fmts).toContain("png");
  });

  it("validate returns empty array for valid IR", () => {
    expect(architecturePlugin.validate(minIR())).toEqual([]);
  });
});

describe("architecturePlugin — export DOT", () => {
  it("exports valid DOT string", () => {
    const ir = minIR();
    const dot = architecturePlugin.export(ir, { format: "dot" });
    expect(dot).toContain("digraph");
    expect(dot).toContain('"a"');
  });

  it("DOT output contains node label", () => {
    const ir = minIR();
    const dot = architecturePlugin.export(ir, { format: "dot" });
    expect(dot).toContain("A");
  });

  it("DOT output has rankdir", () => {
    const ir = minIR();
    const dot = architecturePlugin.export(ir, { format: "dot" });
    expect(dot).toMatch(/rankdir=/);
  });
});

describe("architecturePlugin — export Cytoscape JSON", () => {
  it("exports valid JSON string", () => {
    const ir = minIR();
    const json = architecturePlugin.export(ir, { format: "cytoscape" });
    const parsed = JSON.parse(json);
    expect(parsed).toHaveProperty("elements");
    expect(parsed.elements).toHaveProperty("nodes");
    expect(parsed.elements).toHaveProperty("edges");
  });

  it("contains node data with id", () => {
    const ir = minIR();
    const json = architecturePlugin.export(ir, { format: "cytoscape" });
    const parsed = JSON.parse(json) as any;
    const nodeEl = parsed.elements.nodes.find((el: any) => el.data?.id === "a");
    expect(nodeEl).toBeDefined();
  });
});

describe("architecturePlugin — export JSON IR", () => {
  it("exports valid JSON string", () => {
    const ir = minIR();
    const json = architecturePlugin.export(ir, { format: "json" });
    const parsed = JSON.parse(json);
    expect(parsed).toHaveProperty("specVersion");
    expect(parsed).toHaveProperty("nodes");
  });

  it("JSON IR preserves node count", () => {
    const ir = makeIR({
      nodes: [
        { id: "x", label: "X", type: "service", attrs: {} },
        { id: "y", label: "Y", type: "database", attrs: {} },
      ],
    });
    const json = architecturePlugin.export(ir, { format: "json" });
    const parsed = JSON.parse(json);
    expect(parsed.nodes).toHaveLength(2);
  });

  it("JSON IR preserves meta.kind", () => {
    const ir = makeIR({ meta: { attrs: {}, kind: "architecture" } });
    const json = architecturePlugin.export(ir, { format: "json" });
    const parsed = JSON.parse(json);
    expect(parsed.meta?.kind).toBe("architecture");
  });
});

describe("architecturePlugin — unsupported format", () => {
  it("throws for unknown format", () => {
    expect(() =>
      architecturePlugin.export(minIR(), { format: "mermaid" })
    ).toThrow(/unsupported export format/);
  });
});

describe("architecturePlugin — validate with edges", () => {
  it("validate returns [] for IR with edges", () => {
    const ir = makeIR({
      nodes: [
        { id: "a", label: "A", type: "service", attrs: {} },
        { id: "b", label: "B", type: "database", attrs: {} },
      ],
      edges: [
        { from: "a", to: "b", direction: "->", kind: "query", weight: 1, async: false, attrs: {} },
      ],
    });
    expect(architecturePlugin.validate(ir)).toEqual([]);
  });
});

// ── DiagramKind type guard tests ──────────────────────────────────────────────

describe("isKnownDiagramKind", () => {
  const { isKnownDiagramKind, DIAGRAM_KINDS } = require("../src/ir/types");

  it("returns true for all known kinds", () => {
    for (const k of DIAGRAM_KINDS) {
      expect(isKnownDiagramKind(k)).toBe(true);
    }
  });

  it("returns false for unknown string", () => {
    expect(isKnownDiagramKind("flowchart")).toBe(false);
    expect(isKnownDiagramKind("")).toBe(false);
    expect(isKnownDiagramKind("ARCHITECTURE")).toBe(false);
  });

  it("DIAGRAM_KINDS includes architecture and mindmap", () => {
    expect(DIAGRAM_KINDS).toContain("architecture");
    expect(DIAGRAM_KINDS).toContain("mindmap");
  });
});
