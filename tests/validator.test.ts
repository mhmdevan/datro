import { parse } from "../src/parser";
import { validate } from "../src/validator";
import { DatroIR } from "../src/ir/types";

const wrap = (body: string) => `#!DATRO 1.0\n\n${body}`;

function parseAndValidate(source: string) {
  const parseResult = parse(source);
  expect(parseResult.ir).not.toBeNull();
  return validate(parseResult.ir!);
}

function errorCodes(source: string): string[] {
  return parseAndValidate(source).diagnostics
    .filter(d => d.severity === "error")
    .map(d => d.code);
}

function warnCodes(source: string): string[] {
  return parseAndValidate(source).diagnostics
    .filter(d => d.severity === "warn")
    .map(d => d.code);
}

function infoCodes(source: string): string[] {
  return parseAndValidate(source).diagnostics
    .filter(d => d.severity === "info")
    .map(d => d.code);
}

// ── Structural ────────────────────────────────────────────────────────────────

describe("Validator — structural", () => {
  it("passes a valid graph", () => {
    const result = parseAndValidate(wrap(`
node a { type: service }
node b { type: database }
edge a -> b { kind: query }
    `));
    expect(result.ok).toBe(true);
    expect(result.diagnostics.filter(d => d.severity === "error")).toHaveLength(0);
  });

  it("detects duplicate node id (E201)", () => {
    const codes = errorCodes(wrap(`
node dup { type: service }
node dup { type: database }
edge dup -> dup {}
    `));
    expect(codes).toContain("E201");
  });

  it("detects dangling edge from (E301)", () => {
    const codes = errorCodes(wrap(`
node real_node { type: service }
edge ghost -> real_node { kind: http }
    `));
    expect(codes).toContain("E301");
  });

  it("detects dangling edge to (E302)", () => {
    const codes = errorCodes(wrap(`
node real_node { type: service }
edge real_node -> ghost { kind: http }
    `));
    expect(codes).toContain("E302");
  });

  it("detects duplicate group id (E401)", () => {
    const codes = errorCodes(wrap(`
node n { type: service }
node m { type: service }
group g { label: "G1"\nmembers: [n] }
group g { label: "G2"\nmembers: [m] }
edge n -> m {}
    `));
    expect(codes).toContain("E401");
  });

  it("detects group member referencing unknown node (E402)", () => {
    const codes = errorCodes(wrap(`
node real { type: service }
node y { type: service }
group g { label: "G"\nmembers: [real, phantom] }
edge real -> y {}
    `));
    expect(codes).toContain("E402");
  });

  it("detects node assigned to multiple groups (E403)", () => {
    const codes = errorCodes(wrap(`
node n { type: service\ngroup: g1 }
node m { type: service }
group g1 { label: "G1"\nmembers: [n] }
group g2 { label: "G2"\nmembers: [n] }
edge n -> m {}
    `));
    expect(codes).toContain("E403");
  });

  it("detects circular group nesting (E404)", () => {
    const codes = errorCodes(wrap(`
node a { type: service }
node b { type: service }
group g1 { label: "G1"\nmembers: [a, g2] }
group g2 { label: "G2"\nmembers: [b, g1] }
edge a -> b {}
    `));
    expect(codes).toContain("E404");
  });

  it("emits W301 for duplicate edge", () => {
    const codes = warnCodes(wrap(`
node a { type: service }
node b { type: service }
edge a -> b { kind: http }
edge a -> b { kind: http }
    `));
    expect(codes).toContain("W301");
  });

  it("allows duplicate edges with different kinds (no W301)", () => {
    const codes = warnCodes(wrap(`
node a { type: service }
node b { type: database }
edge a -> b { kind: query }
edge a -> b { kind: write }
    `));
    expect(codes).not.toContain("W301");
  });
});

// ── Info hints ────────────────────────────────────────────────────────────────

describe("Validator — info hints", () => {
  it("emits I001 for isolated node", () => {
    const codes = infoCodes(wrap(`
node isolated { type: service }
node a { type: service }
node b { type: service }
edge a -> b { kind: http }
    `));
    expect(codes).toContain("I001");
  });

  it("emits I002 for empty group", () => {
    const codes = infoCodes(wrap(`
node a { type: service }
node b { type: service }
group empty_group { label: "Empty" }
edge a -> b {}
    `));
    expect(codes).toContain("I002");
  });

  it("emits I003 when no meta block", () => {
    const codes = infoCodes(wrap(`
node a { type: service }
node b { type: service }
edge a -> b {}
    `));
    expect(codes).toContain("I003");
  });

  it("does not emit I003 when meta present", () => {
    const codes = infoCodes(wrap(`
meta { id: "my-graph"\ntitle: "Test" }
node a { type: service }
node b { type: service }
edge a -> b {}
    `));
    expect(codes).not.toContain("I003");
  });
});

// ── Semantic / constraints ────────────────────────────────────────────────────

describe("Validator — semantic constraints", () => {
  const graphWithViolation = wrap(`
node my_db { type: database }
node ext { type: external }
edge my_db -> ext { kind: http }
constraint {
  id: "c1"
  rule: "database !-> external"
  message: "DBs must not call external"
  severity: error
}
  `);

  it("reports E501 for constraint violation", () => {
    const codes = errorCodes(graphWithViolation);
    expect(codes).toContain("E501");
  });

  it("ok=false when constraint violated", () => {
    const result = parseAndValidate(graphWithViolation);
    expect(result.ok).toBe(false);
  });

  it("passes when constraint is satisfied", () => {
    const source = wrap(`
node svc { type: service }
node db { type: database }
edge svc -> db { kind: query }
constraint {
  id: "ok-constraint"
  rule: "database !-> external"
  message: "DBs must not call external"
  severity: error
}
    `);
    const result = parseAndValidate(source);
    const e501 = result.diagnostics.filter(d => d.code === "E501");
    expect(e501).toHaveLength(0);
  });

  it("respects severity: warn — ok remains true", () => {
    const source = wrap(`
node my_db { type: database }
node ext { type: external }
edge my_db -> ext { kind: http }
constraint {
  rule: "database !-> external"
  severity: warn
}
    `);
    const result = parseAndValidate(source);
    expect(result.ok).toBe(true); // warn does not fail
    const warns = result.diagnostics.filter(d => d.code === "E501" && d.severity === "warn");
    expect(warns.length).toBeGreaterThan(0);
  });

  it("emits W501 for unknown constraint verb", () => {
    const source = wrap(`
node a { type: service }
node b { type: service }
edge a -> b {}
constraint {
  rule: "service ??? service"
}
    `);
    const result = parseAndValidate(source);
    const warns = result.diagnostics.filter(d => d.code === "W501");
    expect(warns).toHaveLength(1);
  });

  it("evaluates wildcard * subject", () => {
    const source = wrap(`
node db { type: database }
node ext { type: external }
edge db -> ext { kind: http }
constraint {
  rule: "* !-> external"
  message: "Nothing may call external"
  severity: error
}
    `);
    const codes = errorCodes(source);
    expect(codes).toContain("E501");
  });
});
