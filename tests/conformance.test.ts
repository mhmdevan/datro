/**
 * Conformance test suite
 *
 * Runs all conformance fixtures through the full pipeline
 * and asserts expected outcomes.
 */

import * as fs   from "fs";
import * as path from "path";
import { parse } from "../src/parser";
import { validate } from "../src/validator";

const CONF_DIR = path.join(__dirname, "conformance");

function loadFixture(dir: string, name: string): string {
  return fs.readFileSync(path.join(CONF_DIR, dir, name), "utf8");
}

function listFixtures(dir: string): string[] {
  const full = path.join(CONF_DIR, dir);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full).filter(f => f.endsWith(".dtro"));
}

// ── Valid fixtures — must parse AND validate without errors ───────────────────

describe("Conformance: valid fixtures", () => {
  const fixtures = listFixtures("valid");

  it("has at least 3 valid fixtures", () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(3);
  });

  for (const name of fixtures) {
    it(`valid/${name} — parses and validates without errors`, () => {
      const source = loadFixture("valid", name);
      const parseResult = parse(source);

      const parseErrors = parseResult.diagnostics.filter(d => d.severity === "error");
      expect(parseErrors).toHaveLength(0);
      expect(parseResult.ir).not.toBeNull();

      const valResult = validate(parseResult.ir!);
      const valErrors = valResult.diagnostics.filter(d => d.severity === "error");
      expect(valErrors).toHaveLength(0);
    });
  }
});

// ── Invalid fixtures — must fail with at least one error ─────────────────────

const INVALID_EXPECTED: Record<string, string[]> = {
  "missing-header.dtro":       ["E100"],
  "duplicate-node.dtro":       ["E201"],
  "dangling-edge.dtro":        ["E302"],
  "constraint-violation.dtro": ["E501"],
  "duplicate-group.dtro":      ["E401"],
};

describe("Conformance: invalid fixtures", () => {
  const fixtures = listFixtures("invalid");

  it("has at least 4 invalid fixtures", () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(4);
  });

  for (const name of fixtures) {
    it(`invalid/${name} — fails with expected error codes`, () => {
      const source = loadFixture("invalid", name);
      const parseResult = parse(source);

      // Combine parse + validation diagnostics
      let allDiags = [...parseResult.diagnostics];
      if (parseResult.ir) {
        allDiags = allDiags.concat(validate(parseResult.ir).diagnostics);
      }

      const errorCodes = allDiags.filter(d => d.severity === "error").map(d => d.code);
      const expected   = INVALID_EXPECTED[name];

      if (expected) {
        for (const code of expected) {
          expect(errorCodes).toContain(code);
        }
      } else {
        // At minimum must have some error
        expect(errorCodes.length).toBeGreaterThan(0);
      }
    });
  }
});

// ── Edge fixtures — must parse without crashing ───────────────────────────────

describe("Conformance: edge case fixtures", () => {
  const fixtures = listFixtures("edge");

  it("has at least 2 edge fixtures", () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(2);
  });

  for (const name of fixtures) {
    it(`edge/${name} — parser never crashes`, () => {
      const source = loadFixture("edge", name);
      expect(() => {
        const result = parse(source);
        if (result.ir) validate(result.ir);
      }).not.toThrow();
    });
  }

  it("edge/empty-file.dtro — produces an IR with no nodes", () => {
    const source = loadFixture("edge", "empty-file.dtro");
    const result = parse(source);
    const errors = result.diagnostics.filter(d => d.severity === "error");
    expect(errors).toHaveLength(0);
    expect(result.ir?.nodes).toHaveLength(0);
  });

  it("edge/unicode-labels.dtro — preserves unicode label text", () => {
    const source = loadFixture("edge", "unicode-labels.dtro");
    const result = parse(source);
    expect(result.ir).not.toBeNull();
    const svcNode = result.ir!.nodes.find(n => n.id === "svc_fa");
    expect(svcNode?.label).toBe("سرویس احراز هویت");
  });

  it("edge/many-attrs.dtro — parses all attribute types correctly", () => {
    const source = loadFixture("edge", "many-attrs.dtro");
    const result = parse(source);
    expect(result.ir).not.toBeNull();
    const node = result.ir!.nodes.find(n => n.id === "feature_rich");
    expect(node?.attrs["tech"]).toBe("nestjs");
    expect(node?.attrs["custom_field_b"]).toBe(42);
    expect(node?.attrs["custom_field_c"]).toBe(true);
    expect(node?.attrs["custom_field_d"]).toBeNull();
    expect(node?.attrs["custom_list"]).toEqual(["a", "b", "c"]);
  });
});
