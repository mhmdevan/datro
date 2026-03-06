import { parse } from "../src/parser";
import { format } from "../src/formatter";

const wrap = (body: string) => `#!DATRO 1.0\n\n${body}`;

function roundTrip(source: string): string {
  const result = parse(source);
  expect(result.ir).not.toBeNull();
  return format(result.ir!);
}

describe("Formatter", () => {
  describe("idempotency", () => {
    it("round-trips a minimal graph identically", () => {
      const source = wrap(`
node a {
  type: service
}

node b {
  type: database
}

edge a -> b {
  kind: query
}
      `);
      const canonical1 = roundTrip(source);
      const canonical2 = roundTrip(canonical1);
      expect(canonical1).toBe(canonical2);
    });

    it("two different orderings produce the same canonical output", () => {
      const order1 = wrap(`
node z_svc { type: service }
node a_db { type: database }
edge z_svc -> a_db { kind: query }
      `);
      const order2 = wrap(`
node a_db { type: database }
node z_svc { type: service }
edge z_svc -> a_db { kind: query }
      `);
      expect(roundTrip(order1)).toBe(roundTrip(order2));
    });
  });

  describe("block ordering", () => {
    it("outputs meta before groups before nodes before edges before constraints", () => {
      const source = wrap(`
node svc { type: service }
node db { type: database }
constraint { rule: "database !-> external" }
group g { label: "G"\nmembers: [svc] }
meta { id: "test" }
edge svc -> db { kind: query }
      `);
      const out = roundTrip(source);
      const metaPos       = out.indexOf("meta {");
      const groupPos      = out.indexOf("group g");
      const nodePos       = out.indexOf("node db"); // 'db' sorts before 'svc'
      const edgePos       = out.indexOf("edge svc");
      const constraintPos = out.indexOf("constraint {");

      expect(metaPos).toBeLessThan(groupPos);
      expect(groupPos).toBeLessThan(nodePos);
      expect(nodePos).toBeLessThan(edgePos);
      expect(edgePos).toBeLessThan(constraintPos);
    });
  });

  describe("node sorting", () => {
    it("sorts nodes alphabetically by id", () => {
      const source = wrap(`
node zebra { type: service }
node apple { type: service }
node mango { type: service }
edge apple -> mango {}
edge mango -> zebra {}
      `);
      const out = roundTrip(source);
      const aPos = out.indexOf("node apple");
      const mPos = out.indexOf("node mango");
      const zPos = out.indexOf("node zebra");
      expect(aPos).toBeLessThan(mPos);
      expect(mPos).toBeLessThan(zPos);
    });
  });

  describe("edge sorting", () => {
    it("sorts edges by (from, to, kind)", () => {
      const source = wrap(`
node a { type: service }
node b { type: service }
node c { type: service }
edge c -> a { kind: http }
edge a -> b { kind: http }
edge a -> b { kind: grpc }
      `);
      const out = roundTrip(source);
      // a -> b grpc should come before a -> b http (g < h)
      const grpcPos = out.indexOf("edge a -> b {\n  kind: grpc");
      const httpPos = out.indexOf("edge a -> b {\n  kind: http");
      const caPos   = out.indexOf("edge c -> a");
      expect(grpcPos).toBeLessThan(httpPos);
      expect(httpPos).toBeLessThan(caPos);
    });
  });

  describe("field canonicalization", () => {
    it("omits label when equal to id", () => {
      const source = wrap(`node my_svc { label: "my_svc"\ntype: service }\nnode b { type: service }\nedge my_svc -> b {}`);
      const out = roundTrip(source);
      // The node block for my_svc should NOT have a label line since label == id
      const nodeBlock = out.match(/node my_svc \{[^}]*\}/s)?.[0] ?? "";
      expect(nodeBlock).not.toContain("label:");
    });

    it("omits type when unknown", () => {
      const source = wrap(`node x {}\nnode y {}\nedge x -> y {}`);
      const out = roundTrip(source);
      const nodeBlock = out.match(/node x \{[^}]*\}/s)?.[0] ?? "";
      expect(nodeBlock).not.toContain("type:");
    });

    it("omits edge weight when 1.0", () => {
      const source = wrap(`node a { type: service }\nnode b { type: service }\nedge a -> b { kind: http\nweight: 1.0 }`);
      const out = roundTrip(source);
      expect(out).not.toContain("weight:");
    });

    it("omits edge async when false", () => {
      const source = wrap(`node a { type: service }\nnode b { type: service }\nedge a -> b { kind: http\nasync: false }`);
      const out = roundTrip(source);
      expect(out).not.toContain("async:");
    });

    it("includes edge async: true when set", () => {
      const source = wrap(`node a { type: service }\nnode b { type: queue }\nedge a -> b { kind: publish\nasync: true }`);
      const out = roundTrip(source);
      expect(out).toContain("async: true");
    });

    it("omits constraint severity: error (default)", () => {
      const source = wrap(`
node db { type: database }
node ext { type: external }
constraint { rule: "database !-> external"\nseverity: error }
edge db -> ext {}
      `);
      const out = roundTrip(source);
      // Severity error is default → omitted
      expect(out).not.toContain("severity:");
    });

    it("includes constraint severity: warn", () => {
      const source = wrap(`
node db { type: database }
node ext { type: external }
constraint { rule: "database !-> external"\nseverity: warn }
edge db -> ext {}
      `);
      const out = roundTrip(source);
      expect(out).toContain("severity: warn");
    });
  });

  describe("string escaping", () => {
    it("escapes double-quotes in string values", () => {
      const source = wrap(`
node svc { label: "Say \\"hello\\""\ntype: service }
node b { type: service }
edge svc -> b {}
      `);
      const out = roundTrip(source);
      expect(out).toContain('\\"hello\\"');
    });
  });

  describe("trailing newline", () => {
    it("always ends with exactly one newline", () => {
      const source = wrap(`node a { type: service }\nnode b { type: service }\nedge a -> b {}`);
      const out = roundTrip(source);
      expect(out.endsWith("\n")).toBe(true);
      expect(out.endsWith("\n\n")).toBe(false);
    });
  });

  describe("meta field ordering", () => {
    it("puts id, title, version, description, author, tags, created_at in order", () => {
      const source = wrap(`
meta {
  created_at: "2026-01-01"
  tags: ["x"]
  author: "me"
  id: "test"
  title: "T"
  version: "1.0.0"
  description: "desc"
}
node a { type: service }
node b { type: service }
edge a -> b {}
      `);
      const out = roundTrip(source);
      const idPos      = out.indexOf("  id:");
      const titlePos   = out.indexOf("  title:");
      const versionPos = out.indexOf("  version:");
      const descPos    = out.indexOf("  description:");
      const authorPos  = out.indexOf("  author:");
      const tagsPos    = out.indexOf("  tags:");
      const caPos      = out.indexOf("  created_at:");

      expect(idPos).toBeLessThan(titlePos);
      expect(titlePos).toBeLessThan(versionPos);
      expect(versionPos).toBeLessThan(descPos);
      expect(descPos).toBeLessThan(authorPos);
      expect(authorPos).toBeLessThan(tagsPos);
      expect(tagsPos).toBeLessThan(caPos);
    });
  });
});
