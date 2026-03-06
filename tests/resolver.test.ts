/**
 * Resolver tests — import system (Mermaid gap B)
 */

import { parse } from "../src/parser";
import { resolve, FileReader } from "../src/resolver";

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Creates a FileReader backed by an in-memory map: path → content */
function makeMemFS(files: Record<string, string>): FileReader {
  return (p: string) => files[p] ?? null;
}

function parseIR(source: string) {
  const r = parse(source);
  expect(r.ir).not.toBeNull();
  return r.ir!;
}

const BASE = "/project";

// ── Happy path ────────────────────────────────────────────────────────────────

describe("Resolver — happy path", () => {
  it("returns IR unchanged when no imports", () => {
    const src = `#!DATRO 1.0\nnode a { type: service }\nnode b { type: service }\nedge a -> b {}`;
    const ir = parseIR(src);
    const result = resolve(ir, BASE, makeMemFS({}));
    expect(result.ok).toBe(true);
    expect(result.ir.nodes).toHaveLength(2);
  });

  it("merges nodes from an imported file", () => {
    const authFile = `#!DATRO 1.0\nnode auth_svc { type: service }\nnode auth_db { type: database }\n`;
    const main = `#!DATRO 1.0\nimport "auth.dtro"\nnode api { type: gateway }\nedge api -> auth_svc {}`;

    const memFS = makeMemFS({ "/project/auth.dtro": authFile });
    const ir = parseIR(main);
    const result = resolve(ir, BASE, memFS);

    expect(result.ok).toBe(true);
    const nodeIds = result.ir.nodes.map(n => n.id);
    expect(nodeIds).toContain("auth_svc");
    expect(nodeIds).toContain("auth_db");
    expect(nodeIds).toContain("api");
  });

  it("merges groups from imported file", () => {
    const shared = `#!DATRO 1.0\nnode x { type: service }\ngroup g { label: "G"\nmembers: [x] }\n`;
    const main   = `#!DATRO 1.0\nimport "shared.dtro"\nnode y { type: service }\nedge x -> y {}`;

    const memFS = makeMemFS({ "/project/shared.dtro": shared });
    const ir    = parseIR(main);
    const result = resolve(ir, BASE, memFS);

    expect(result.ok).toBe(true);
    expect(result.ir.groups.map(g => g.id)).toContain("g");
  });

  it("applies alias namespace prefix", () => {
    const authFile = `#!DATRO 1.0\nnode svc { type: service }\nnode db { type: database }\n`;
    const main = `#!DATRO 1.0\nimport "auth.dtro" as auth\nnode api { type: gateway }\nedge api -> auth.svc {}`;

    const memFS = makeMemFS({ "/project/auth.dtro": authFile });
    const ir    = parseIR(main);
    const result = resolve(ir, BASE, memFS);

    expect(result.ok).toBe(true);
    const ids = result.ir.nodes.map(n => n.id);
    expect(ids).toContain("auth.svc");
    expect(ids).toContain("auth.db");
    expect(ids).not.toContain("svc");  // original unprefixed ID should not exist
  });

  it("filters to expose whitelist", () => {
    const lib = `#!DATRO 1.0\nnode pub_svc { type: service }\nnode priv_svc { type: service }\n`;
    const main = `#!DATRO 1.0\nimport "lib.dtro" expose [pub_svc]\nnode api { type: gateway }\nedge api -> pub_svc {}`;

    const memFS = makeMemFS({ "/project/lib.dtro": lib });
    const ir    = parseIR(main);
    const result = resolve(ir, BASE, memFS);

    expect(result.ok).toBe(true);
    const ids = result.ir.nodes.map(n => n.id);
    expect(ids).toContain("pub_svc");
    expect(ids).not.toContain("priv_svc");
  });

  it("resolves nested imports (transitive)", () => {
    const base   = `#!DATRO 1.0\nnode base_node { type: service }\n`;
    const mid    = `#!DATRO 1.0\nimport "base.dtro"\nnode mid_node { type: service }\n`;
    const main   = `#!DATRO 1.0\nimport "mid.dtro"\nnode root_node { type: service }\nedge root_node -> mid_node {}`;

    const memFS = makeMemFS({
      "/project/base.dtro": base,
      "/project/mid.dtro":  mid,
    });
    const ir     = parseIR(main);
    const result = resolve(ir, BASE, memFS);

    expect(result.ok).toBe(true);
    const ids = result.ir.nodes.map(n => n.id);
    expect(ids).toContain("base_node");
    expect(ids).toContain("mid_node");
    expect(ids).toContain("root_node");
  });

  it("imports have no pending imports after resolution", () => {
    const lib  = `#!DATRO 1.0\nnode n { type: service }\n`;
    const main = `#!DATRO 1.0\nimport "lib.dtro"\nnode m { type: service }\nedge m -> n {}`;

    const memFS = makeMemFS({ "/project/lib.dtro": lib });
    const ir    = parseIR(main);
    const result = resolve(ir, BASE, memFS);

    expect(result.ir.imports).toHaveLength(0); // consumed during resolution
  });
});

// ── Error cases ───────────────────────────────────────────────────────────────

describe("Resolver — error cases", () => {
  it("emits E603 for missing import file", () => {
    const main = `#!DATRO 1.0\nimport "missing.dtro"\nnode a { type: service }\nnode b { type: service }\nedge a -> b {}`;
    const ir   = parseIR(main);
    const result = resolve(ir, BASE, makeMemFS({}));

    expect(result.ok).toBe(false);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).toContain("E603");
  });

  it("emits E602 for circular import", () => {
    // a.dtro imports b.dtro imports a.dtro
    const fileA = `#!DATRO 1.0\nimport "b.dtro"\nnode a_node { type: service }\n`;
    const fileB = `#!DATRO 1.0\nimport "a.dtro"\nnode b_node { type: service }\n`;

    const memFS = makeMemFS({
      "/project/a.dtro": fileA,
      "/project/b.dtro": fileB,
    });
    const ir = parseIR(fileA);
    const result = resolve(ir, BASE, memFS);

    const codes = result.diagnostics.map(d => d.code);
    expect(codes).toContain("E602");
  });

  it("emits E601 for duplicate node ID after merge", () => {
    // Both files define node 'shared_id'
    const libA = `#!DATRO 1.0\nnode shared_id { type: service }\n`;
    const main = `#!DATRO 1.0\nimport "libA.dtro"\nnode shared_id { type: database }\nnode other { type: service }\nedge shared_id -> other {}`;

    const memFS = makeMemFS({ "/project/libA.dtro": libA });
    const ir    = parseIR(main);
    const result = resolve(ir, BASE, memFS);

    expect(result.ok).toBe(false);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).toContain("E601");
  });

  it("emits E604 for import file that fails to parse", () => {
    // File exists but has no magic header
    const broken = `node without_header { type: service }`;
    const main   = `#!DATRO 1.0\nimport "broken.dtro"\nnode api { type: gateway }\nnode api2 { type: service }\nedge api -> api2 {}`;

    const memFS = makeMemFS({ "/project/broken.dtro": broken });
    const ir    = parseIR(main);
    const result = resolve(ir, BASE, memFS);

    // E100 (missing header) will be re-surfaced; parse returns null → E604
    const codes = result.diagnostics.map(d => d.code);
    expect(codes.some(c => c === "E604" || c === "E100")).toBe(true);
  });
});

// ── Parser-level import parsing ───────────────────────────────────────────────

describe("Parser — import declarations", () => {
  it("parses a bare import", () => {
    const src = `#!DATRO 1.0\nimport "auth.dtro"\nnode x { type: service }\nnode y { type: service }\nedge x -> y {}`;
    const ir  = parseIR(src);
    expect(ir.imports).toHaveLength(1);
    expect(ir.imports[0].path).toBe("auth.dtro");
    expect(ir.imports[0].alias).toBeUndefined();
  });

  it("parses an aliased import", () => {
    const src = `#!DATRO 1.0\nimport "auth.dtro" as auth\nnode x { type: service }\nnode y { type: service }\nedge x -> y {}`;
    const ir  = parseIR(src);
    expect(ir.imports[0].alias).toBe("auth");
  });

  it("parses an import with expose list", () => {
    const src = `#!DATRO 1.0\nimport "lib.dtro" expose [svc_a, svc_b]\nnode x { type: service }\nnode y { type: service }\nedge x -> y {}`;
    const ir  = parseIR(src);
    expect(ir.imports[0].expose).toEqual(["svc_a", "svc_b"]);
  });

  it("parses a combined alias + expose import", () => {
    const src = `#!DATRO 1.0\nimport "lib.dtro" as lib expose [node_a]\nnode x { type: service }\nnode y { type: service }\nedge x -> y {}`;
    const ir  = parseIR(src);
    expect(ir.imports[0].alias).toBe("lib");
    expect(ir.imports[0].expose).toEqual(["node_a"]);
  });

  it("parses multiple import statements", () => {
    const src = `#!DATRO 1.0\nimport "a.dtro"\nimport "b.dtro" as b\nnode x { type: service }\nnode y { type: service }\nedge x -> y {}`;
    const ir  = parseIR(src);
    expect(ir.imports).toHaveLength(2);
  });
});
