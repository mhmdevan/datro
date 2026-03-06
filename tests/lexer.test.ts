import { tokenize } from "../src/parser/lexer";

describe("Lexer", () => {
  describe("magic header", () => {
    it("tokenizes magic header", () => {
      const tokens = tokenize("#!DATRO 1.0\n");
      expect(tokens[0].type).toBe("MAGIC_HEADER");
      expect(tokens[0].value).toBe("#!DATRO 1.0");
    });
  });

  describe("identifiers", () => {
    it("tokenizes simple identifier", () => {
      const tokens = tokenize("#!DATRO 1.0\nnode");
      const ident = tokens.find(t => t.type === "IDENT");
      expect(ident?.value).toBe("node");
    });

    it("tokenizes identifier with hyphen", () => {
      const tokens = tokenize("#!DATRO 1.0\nmy-service");
      const ident = tokens.find(t => t.type === "IDENT");
      expect(ident?.value).toBe("my-service");
    });

    it("tokenizes identifier with underscore", () => {
      const tokens = tokenize("#!DATRO 1.0\nmy_node");
      const ident = tokens.find(t => t.type === "IDENT");
      expect(ident?.value).toBe("my_node");
    });
  });

  describe("strings", () => {
    it("tokenizes a plain string", () => {
      const tokens = tokenize(`#!DATRO 1.0\n"hello world"`);
      const s = tokens.find(t => t.type === "STRING");
      expect(s?.value).toBe("hello world");
    });

    it("handles escape sequences", () => {
      const tokens = tokenize(`#!DATRO 1.0\n"line1\\nline2"`);
      const s = tokens.find(t => t.type === "STRING");
      expect(s?.value).toBe("line1\nline2");
    });

    it("handles escaped double-quote", () => {
      const tokens = tokenize(`#!DATRO 1.0\n"say \\"hi\\""`);
      const s = tokens.find(t => t.type === "STRING");
      expect(s?.value).toBe(`say "hi"`);
    });
  });

  describe("numbers", () => {
    it("tokenizes integer", () => {
      const tokens = tokenize("#!DATRO 1.0\n42");
      const n = tokens.find(t => t.type === "NUMBER");
      expect(n?.value).toBe("42");
    });

    it("tokenizes float", () => {
      const tokens = tokenize("#!DATRO 1.0\n3.14");
      const n = tokens.find(t => t.type === "NUMBER");
      expect(n?.value).toBe("3.14");
    });

    it("tokenizes negative number", () => {
      const tokens = tokenize("#!DATRO 1.0\n-7");
      const n = tokens.find(t => t.type === "NUMBER");
      expect(n?.value).toBe("-7");
    });
  });

  describe("booleans and null", () => {
    it("tokenizes true", () => {
      const tokens = tokenize("#!DATRO 1.0\ntrue");
      const t = tokens.find(tok => tok.type === "BOOL");
      expect(t?.value).toBe("true");
    });

    it("tokenizes false", () => {
      const tokens = tokenize("#!DATRO 1.0\nfalse");
      const t = tokens.find(tok => tok.type === "BOOL");
      expect(t?.value).toBe("false");
    });

    it("tokenizes null", () => {
      const tokens = tokenize("#!DATRO 1.0\nnull");
      const t = tokens.find(tok => tok.type === "NULL");
      expect(t?.value).toBe("null");
    });
  });

  describe("operators", () => {
    it("tokenizes ->", () => {
      const tokens = tokenize("#!DATRO 1.0\n->");
      expect(tokens.find(t => t.type === "ARROW")).toBeTruthy();
    });

    it("tokenizes <->", () => {
      const tokens = tokenize("#!DATRO 1.0\n<->");
      expect(tokens.find(t => t.type === "BIDIRECTIONAL")).toBeTruthy();
    });

    it("tokenizes --", () => {
      const tokens = tokenize("#!DATRO 1.0\n--");
      expect(tokens.find(t => t.type === "UNDIRECTED")).toBeTruthy();
    });
  });

  describe("comments", () => {
    it("strips line comments", () => {
      const tokens = tokenize("#!DATRO 1.0\n# this is a comment\nnode");
      // No COMMENT token, only IDENT 'node'
      const idents = tokens.filter(t => t.type === "IDENT");
      expect(idents.map(t => t.value)).toContain("node");
      expect(tokens.every(t => t.type !== "COMMENT" as any)).toBe(true);
    });
  });

  describe("BOM handling", () => {
    it("strips BOM from start", () => {
      const source = "\ufeff#!DATRO 1.0\nnode";
      const tokens = tokenize(source);
      expect(tokens[0].type).toBe("MAGIC_HEADER");
    });
  });

  describe("structural tokens", () => {
    it("tokenizes braces and brackets", () => {
      const tokens = tokenize("#!DATRO 1.0\n{}[]:");
      expect(tokens.find(t => t.type === "LBRACE")).toBeTruthy();
      expect(tokens.find(t => t.type === "RBRACE")).toBeTruthy();
      expect(tokens.find(t => t.type === "LBRACKET")).toBeTruthy();
      expect(tokens.find(t => t.type === "RBRACKET")).toBeTruthy();
      expect(tokens.find(t => t.type === "COLON")).toBeTruthy();
    });
  });

  describe("location tracking", () => {
    it("tracks line and col", () => {
      const tokens = tokenize("#!DATRO 1.0\nnode");
      const nodeTok = tokens.find(t => t.value === "node");
      expect(nodeTok?.loc.line).toBe(2);
      expect(nodeTok?.loc.col).toBe(1);
    });
  });

  describe("EOF", () => {
    it("always ends with EOF token", () => {
      const tokens = tokenize("#!DATRO 1.0\n");
      expect(tokens[tokens.length - 1].type).toBe("EOF");
    });
  });
});
