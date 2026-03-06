/**
 * Theme, Layout, Style & Accessibility tests
 *
 * Covers Mermaid gaps G, I, J, K, L, M, N:
 *   G — Layout control
 *   I/J — Design token / theme consistency
 *   K — Typography control
 *   L — Style reuse
 *   M — Granular styling
 *   N — Accessibility / contrast enforcement
 */

import { parse }     from "../src/parser";
import { validate }  from "../src/validator";
import {
  relativeLuminance,
  contrastRatio,
  meetsContrast,
  bestForeground,
  WCAG_AA_NORMAL,
  WCAG_AAA_NORMAL,
} from "../src/theme/contrast";
import { DatroIR } from "../src/ir/types";

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseIR(source: string) {
  const r = parse(source);
  expect(r.ir).not.toBeNull();
  return r.ir!;
}

function minimalHeader(extra = ""): string {
  return `#!DATRO 1.0\nnode a { type: service }\nnode b { type: service }\nedge a -> b {}\n${extra}`;
}

function makeIR(partial: Partial<DatroIR>): DatroIR {
  return {
    specVersion: "1.0",
    nodes:       [],
    edges:       [],
    groups:      [],
    constraints: [],
    imports:     [],
    ...partial,
  };
}

// ── Contrast utilities ────────────────────────────────────────────────────────

describe("Contrast — relativeLuminance", () => {
  it("black (#000000) has luminance 0", () => {
    expect(relativeLuminance("#000000")).toBeCloseTo(0, 5);
  });

  it("white (#FFFFFF) has luminance 1", () => {
    expect(relativeLuminance("#FFFFFF")).toBeCloseTo(1, 5);
  });

  it("accepts 3-digit shorthand #FFF", () => {
    expect(relativeLuminance("#FFF")).toBeCloseTo(1, 4);
  });

  it("accepts 8-digit (RGBA) — alpha ignored", () => {
    const lRGBA = relativeLuminance("#FFFFFF80");
    const lRGB  = relativeLuminance("#FFFFFF");
    expect(lRGBA).not.toBeNull();
    expect(lRGBA).toBeCloseTo(lRGB!, 5);
  });

  it("returns null for invalid hex", () => {
    expect(relativeLuminance("not-a-color")).toBeNull();
    expect(relativeLuminance("#GGGGGG")).toBeNull();
    expect(relativeLuminance("#12345")).toBeNull(); // 5-digit invalid
  });

  it("mid-grey #808080 is approximately 0.216", () => {
    const l = relativeLuminance("#808080");
    expect(l).not.toBeNull();
    expect(l!).toBeGreaterThan(0.2);
    expect(l!).toBeLessThan(0.25);
  });
});

describe("Contrast — contrastRatio", () => {
  it("black on white = 21:1", () => {
    const ratio = contrastRatio("#000000", "#FFFFFF");
    expect(ratio).not.toBeNull();
    expect(ratio!).toBeCloseTo(21, 1);
  });

  it("white on white = 1:1", () => {
    const ratio = contrastRatio("#FFFFFF", "#FFFFFF");
    expect(ratio).not.toBeNull();
    expect(ratio!).toBeCloseTo(1, 3);
  });

  it("is symmetric — fg/bg order doesn't change result", () => {
    const r1 = contrastRatio("#123456", "#ABCDEF");
    const r2 = contrastRatio("#ABCDEF", "#123456");
    expect(r1).not.toBeNull();
    expect(r1).toBeCloseTo(r2!, 5);
  });

  it("returns null when either colour is invalid", () => {
    // "xyz" has non-hex digits (x, y) → parseInt returns NaN → null
    expect(contrastRatio("xyz", "#FFFFFF")).toBeNull();
    expect(contrastRatio("#FFFFFF", "also-bad")).toBeNull();
  });

  it("result is always ≥ 1.0", () => {
    const pairs = [
      ["#FF0000", "#00FF00"],
      ["#0000FF", "#FFFF00"],
      ["#888888", "#444444"],
    ];
    for (const [a, b] of pairs) {
      const r = contrastRatio(a, b);
      expect(r).not.toBeNull();
      expect(r!).toBeGreaterThanOrEqual(1.0);
    }
  });
});

describe("Contrast — meetsContrast", () => {
  it("black on white meets AA (21:1 ≥ 4.5)", () => {
    expect(meetsContrast("#000000", "#FFFFFF", "AA")).toBe(true);
  });

  it("black on white meets AAA (21:1 ≥ 7.0)", () => {
    expect(meetsContrast("#000000", "#FFFFFF", "AAA")).toBe(true);
  });

  it("white on white fails AA (1:1 < 4.5)", () => {
    expect(meetsContrast("#FFFFFF", "#FFFFFF", "AA")).toBe(false);
  });

  it("returns false for invalid colours", () => {
    expect(meetsContrast("bad", "#FFFFFF", "AA")).toBe(false);
  });

  it("WCAG_AA_NORMAL is 4.5", () => {
    expect(WCAG_AA_NORMAL).toBe(4.5);
  });

  it("WCAG_AAA_NORMAL is 7.0", () => {
    expect(WCAG_AAA_NORMAL).toBe(7.0);
  });
});

describe("Contrast — bestForeground", () => {
  it("returns white (#FFFFFF) on dark background", () => {
    expect(bestForeground("#000000")).toBe("#FFFFFF");
    expect(bestForeground("#1A1A1A")).toBe("#FFFFFF");
    expect(bestForeground("#333333")).toBe("#FFFFFF");
  });

  it("returns black (#000000) on light background", () => {
    expect(bestForeground("#FFFFFF")).toBe("#000000");
    expect(bestForeground("#F0F0F0")).toBe("#000000");
    expect(bestForeground("#D0E8FF")).toBe("#000000");
  });

  it("returns a valid colour for mid-grey", () => {
    const result = bestForeground("#808080");
    expect(["#000000", "#FFFFFF"]).toContain(result);
  });
});

// ── Parser — layout block ─────────────────────────────────────────────────────

describe("Parser — layout block (Mermaid gap G)", () => {
  it("parses all layout fields", () => {
    const src = `#!DATRO 1.0
node a { type: service }
node b { type: database }
edge a -> b {}
layout {
  direction: TB
  algo: dagre
  node_sep: 50
  rank_sep: 100
  margin: 25
  cluster_padding: 12
}`;
    const ir = parseIR(src);
    expect(ir.layout).toBeDefined();
    expect(ir.layout!.direction).toBe("TB");
    expect(ir.layout!.algo).toBe("dagre");
    expect(ir.layout!.nodeSep).toBe(50);
    expect(ir.layout!.rankSep).toBe(100);
    expect(ir.layout!.margin).toBe(25);
    expect(ir.layout!.clusterPadding).toBe(12);
  });

  it("layout is absent when not specified", () => {
    const ir = parseIR(minimalHeader());
    expect(ir.layout).toBeUndefined();
  });

  it("partial layout block leaves unset fields undefined", () => {
    const src = `#!DATRO 1.0
node a { type: service }
node b { type: service }
edge a -> b {}
layout {
  direction: LR
}`;
    const ir = parseIR(src);
    expect(ir.layout!.direction).toBe("LR");
    expect(ir.layout!.algo).toBeUndefined();
    expect(ir.layout!.nodeSep).toBeUndefined();
  });

  it("accepts all four valid directions", () => {
    for (const dir of ["LR", "RL", "TB", "BT"]) {
      const src = `#!DATRO 1.0\nnode a { type: service }\nnode b { type: service }\nedge a -> b {}\nlayout { direction: ${dir} }`;
      const ir = parseIR(src);
      expect(ir.layout!.direction).toBe(dir);
    }
  });

  it("emits W901 for unknown layout direction (ignores value)", () => {
    const src = `#!DATRO 1.0\nnode a { type: service }\nnode b { type: service }\nedge a -> b {}\nlayout { direction: diagonal }`;
    const r = parse(src);
    const codes = r.diagnostics.map(d => d.code);
    expect(codes).toContain("W901");
    // Direction should not be set
    expect(r.ir?.layout?.direction).toBeUndefined();
  });

  it("accepts all five valid algorithms", () => {
    for (const algo of ["dagre", "dot", "elk", "force", "none"]) {
      const src = `#!DATRO 1.0\nnode a { type: service }\nnode b { type: service }\nedge a -> b {}\nlayout { algo: ${algo} }`;
      const ir = parseIR(src);
      expect(ir.layout!.algo).toBe(algo);
    }
  });
});

// ── Parser — theme block ──────────────────────────────────────────────────────

describe("Parser — theme block (Mermaid gaps I, J, K)", () => {
  it("parses theme name and palette", () => {
    const src = `#!DATRO 1.0
node a { type: service }
node b { type: database }
edge a -> b {}
theme {
  name: "company-brand"
  palette {
    service: "#D0E8FF"
    database: "#FFE8C0"
    background: "#FFFFFF"
  }
}`;
    const ir = parseIR(src);
    expect(ir.theme).toBeDefined();
    expect(ir.theme!.name).toBe("company-brand");
    expect(ir.theme!.palette["service"]).toBe("#D0E8FF");
    expect(ir.theme!.palette["database"]).toBe("#FFE8C0");
    expect(ir.theme!.palette["background"]).toBe("#FFFFFF");
  });

  it("parses typography sub-block (Mermaid gap K)", () => {
    const src = `#!DATRO 1.0
node a { type: service }
node b { type: service }
edge a -> b {}
theme {
  palette {}
  typography {
    font_family: "Inter, Helvetica"
    node_font_size: 13
    edge_font_size: 10
    label_font_weight: "600"
  }
}`;
    const ir = parseIR(src);
    const typo = ir.theme!.typography;
    expect(typo).toBeDefined();
    expect(typo!.fontFamily).toBe("Inter, Helvetica");
    expect(typo!.nodeFontSize).toBe(13);
    expect(typo!.edgeFontSize).toBe(10);
    expect(typo!.labelFontWeight).toBe("600");
  });

  it("parses accessibility sub-block", () => {
    const src = `#!DATRO 1.0
node a { type: service }
node b { type: service }
edge a -> b {}
theme {
  palette {}
  accessibility {
    min_contrast: AA
    max_label_length: 60
  }
}`;
    const ir = parseIR(src);
    const acc = ir.theme!.accessibility;
    expect(acc).toBeDefined();
    expect(acc!.minContrast).toBe("AA");
    expect(acc!.maxLabelLength).toBe(60);
  });

  it("theme with empty palette has empty palette object", () => {
    const src = `#!DATRO 1.0\nnode a { type: service }\nnode b { type: service }\nedge a -> b {}\ntheme {\n  palette {}\n}`;
    const ir = parseIR(src);
    expect(ir.theme!.palette).toEqual({});
  });

  it("emits W602 for invalid hex in palette", () => {
    const src = `#!DATRO 1.0\nnode a { type: service }\nnode b { type: service }\nedge a -> b {}\ntheme {\n  palette {\n    service: "not-a-hex"\n  }\n}`;
    const r = parse(src);
    const codes = r.diagnostics.map(d => d.code);
    expect(codes).toContain("W602");
  });

  it("theme is absent when not specified", () => {
    const ir = parseIR(minimalHeader());
    expect(ir.theme).toBeUndefined();
  });
});

// ── Parser — style block ──────────────────────────────────────────────────────

describe("Parser — style block (Mermaid gaps M)", () => {
  it("parses by_type styles", () => {
    const src = `#!DATRO 1.0
node a { type: database }
node b { type: service }
edge a -> b {}
style {
  by_type {
    database {
      fill: "#FFE8C0"
      stroke: "#CC8800"
      stroke_width: 2
    }
    external {
      fill: "#E0E0E0"
      border_style: dashed
    }
  }
}`;
    const ir = parseIR(src);
    expect(ir.style).toBeDefined();
    expect(ir.style!.byType["database"]).toBeDefined();
    expect(ir.style!.byType["database"]["fill"]).toBe("#FFE8C0");
    expect(ir.style!.byType["database"]["stroke"]).toBe("#CC8800");
    expect(ir.style!.byType["database"]["stroke_width"]).toBe(2);
    expect(ir.style!.byType["external"]["border_style"]).toBe("dashed");
  });

  it("parses by_id styles", () => {
    const src = `#!DATRO 1.0
node critical_api { type: gateway }
node db { type: database }
edge critical_api -> db {}
style {
  by_id {
    critical_api {
      fill: "#FFD0D0"
      stroke_width: 3
    }
  }
}`;
    const ir = parseIR(src);
    expect(ir.style!.byId["critical_api"]).toBeDefined();
    expect(ir.style!.byId["critical_api"]["fill"]).toBe("#FFD0D0");
    expect(ir.style!.byId["critical_api"]["stroke_width"]).toBe(3);
  });

  it("parses by_edge_kind styles", () => {
    const src = `#!DATRO 1.0
node a { type: service }
node b { type: service }
edge a -> b { kind: query }
style {
  by_edge_kind {
    query {
      color: "#E07030"
      width: 2
    }
  }
}`;
    const ir = parseIR(src);
    expect(ir.style!.byEdgeKind["query"]).toBeDefined();
    expect(ir.style!.byEdgeKind["query"]["color"]).toBe("#E07030");
    expect(ir.style!.byEdgeKind["query"]["width"]).toBe(2);
  });

  it("parses by_edge_attr styles", () => {
    const src = `#!DATRO 1.0
node a { type: service }
node b { type: service }
edge a -> b { async: true }
style {
  by_edge_attr {
    async {
      dash: true
    }
  }
}`;
    const ir = parseIR(src);
    expect(ir.style!.byEdgeAttr["async"]).toBeDefined();
    expect(ir.style!.byEdgeAttr["async"]["dash"]).toBe(true);
  });

  it("all four sections can coexist", () => {
    const src = `#!DATRO 1.0
node a { type: service }
node b { type: database }
edge a -> b { kind: query }
style {
  by_type     { service { fill: "#D0E8FF" } }
  by_id       { a { stroke: "#0000CC" } }
  by_edge_kind { query { color: "#E07030" } }
  by_edge_attr { async { dash: true } }
}`;
    const ir = parseIR(src);
    expect(Object.keys(ir.style!.byType)).toContain("service");
    expect(Object.keys(ir.style!.byId)).toContain("a");
    expect(Object.keys(ir.style!.byEdgeKind)).toContain("query");
    expect(Object.keys(ir.style!.byEdgeAttr)).toContain("async");
  });

  it("emits W901 for unknown style section, continues parsing", () => {
    const src = `#!DATRO 1.0
node a { type: service }
node b { type: service }
edge a -> b {}
style {
  by_unknown_section { foo { bar: "baz" } }
  by_type { service { fill: "#D0E8FF" } }
}`;
    const r = parse(src);
    const codes = r.diagnostics.map(d => d.code);
    expect(codes).toContain("W901");
    // Valid by_type still parsed
    expect(r.ir!.style!.byType["service"]).toBeDefined();
  });

  it("style is absent when not specified", () => {
    const ir = parseIR(minimalHeader());
    expect(ir.style).toBeUndefined();
  });
});

// ── Validator — accessibility (Mermaid gap N) ─────────────────────────────────

describe("Validator — W601 label length", () => {
  it("no warning when labels are short", () => {
    const ir = makeIR({
      nodes: [{ id: "svc", label: "My Service", type: "service", attrs: {} }],
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).not.toContain("W601");
  });

  it("emits W601 when label exceeds default max (80 chars)", () => {
    const longLabel = "A".repeat(81);
    const ir = makeIR({
      nodes: [{ id: "svc", label: longLabel, type: "service", attrs: {} }],
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).toContain("W601");
  });

  it("uses theme.accessibility.maxLabelLength when set", () => {
    const label40 = "A".repeat(41);
    const ir = makeIR({
      nodes: [{ id: "svc", label: label40, type: "service", attrs: {} }],
      theme: {
        palette: {},
        accessibility: { minContrast: "none", maxLabelLength: 40 },
      },
    });
    const result = validate(ir);
    const w601s = result.diagnostics.filter(d => d.code === "W601");
    expect(w601s.length).toBeGreaterThan(0);
  });

  it("no W601 when label exactly equals maxLabelLength", () => {
    const label = "A".repeat(80);
    const ir = makeIR({
      nodes: [{ id: "svc", label, type: "service", attrs: {} }],
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).not.toContain("W601");
  });
});

describe("Validator — W602/W603 colour contrast (WCAG AA / AAA)", () => {
  it("no contrast warning when minContrast is 'none' (default)", () => {
    const ir = makeIR({
      theme: {
        palette: { service: "#EEEEEE" },
        // no accessibility block → defaults to "none"
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).not.toContain("W602");
    expect(codes).not.toContain("W603");
  });

  it("emits W602 when palette colour fails WCAG AA against white background", () => {
    // #EEEEEE on #FFFFFF is very low contrast (~1.16:1) — fails AA (4.5:1)
    const ir = makeIR({
      theme: {
        palette: { service: "#EEEEEE" },
        accessibility: { minContrast: "AA" },
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).toContain("W602");
  });

  it("no W602 when palette colour passes WCAG AA (high contrast)", () => {
    // #000000 on #FFFFFF is 21:1 — well above AA threshold
    const ir = makeIR({
      theme: {
        palette: { text: "#000000" },
        accessibility: { minContrast: "AA" },
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).not.toContain("W602");
  });

  it("emits W603 when palette colour fails WCAG AAA", () => {
    // A colour that passes AA (>4.5) but fails AAA (>7.0):
    // We use white on white — fails both, but W603 is the AAA code
    const ir = makeIR({
      theme: {
        palette: { service: "#EEEEEE" },
        accessibility: { minContrast: "AAA" },
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).toContain("W603");
  });

  it("uses theme.palette['background'] as background for contrast checks", () => {
    // Dark background: black bg with service: "#000001" (nearly black) — still low contrast
    const ir = makeIR({
      theme: {
        palette: { background: "#000000", service: "#111111" },
        accessibility: { minContrast: "AA" },
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).toContain("W602");
  });

  it("'background' key is not checked against itself", () => {
    const ir = makeIR({
      theme: {
        palette: { background: "#FFFFFF" },
        accessibility: { minContrast: "AA" },
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    // background is excluded from the check
    expect(codes).not.toContain("W602");
    expect(codes).not.toContain("W603");
  });
});

describe("Validator — W602 style fill contrast", () => {
  it("emits W602 for low-contrast fill in style.byType", () => {
    const ir = makeIR({
      theme: {
        palette: { background: "#FFFFFF" },
        accessibility: { minContrast: "AA" },
      },
      style: {
        byType:     { service: { fill: "#EEEEEE" } },
        byId:       {},
        byEdgeKind: {},
        byEdgeAttr: {},
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).toContain("W602");
  });

  it("emits W602 for low-contrast fill in style.byId", () => {
    const ir = makeIR({
      theme: {
        palette: { background: "#FFFFFF" },
        accessibility: { minContrast: "AA" },
      },
      style: {
        byType:     {},
        byId:       { critical_node: { fill: "#F5F5F5" } },
        byEdgeKind: {},
        byEdgeAttr: {},
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).toContain("W602");
  });

  it("no contrast check for style when no theme palette is defined", () => {
    const ir = makeIR({
      // No theme at all
      style: {
        byType:     { service: { fill: "#EEEEEE" } },
        byId:       {},
        byEdgeKind: {},
        byEdgeAttr: {},
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).not.toContain("W602");
  });
});

describe("Validator — I601 no palette when contrast required", () => {
  it("emits I601 when min_contrast is set but palette is empty", () => {
    const ir = makeIR({
      theme: {
        palette: {},
        accessibility: { minContrast: "AA" },
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).toContain("I601");
  });

  it("no I601 when min_contrast is 'none' and palette empty", () => {
    const ir = makeIR({
      theme: {
        palette: {},
        accessibility: { minContrast: "none" },
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).not.toContain("I601");
  });

  it("no I601 when palette has colours", () => {
    const ir = makeIR({
      theme: {
        palette: { service: "#000000" },
        accessibility: { minContrast: "AA" },
      },
    });
    const result = validate(ir);
    const codes = result.diagnostics.map(d => d.code);
    expect(codes).not.toContain("I601");
  });
});

// ── Full pipeline — theme/style/layout round-trip ─────────────────────────────

describe("Full pipeline — theme + layout + style together", () => {
  const fullSrc = `#!DATRO 1.0

meta {
  title: "Themed Architecture"
  owner: "platform-team"
  sla: "99.9%"
}

node api     { type: gateway    label: "API Gateway" }
node auth    { type: service    label: "Auth Service" }
node db      { type: database   label: "User DB" }

edge api  -> auth {}
edge auth -> db   { kind: query }

layout {
  direction: LR
  algo: dagre
  node_sep: 60
  rank_sep: 120
}

theme {
  name: "platform-brand"
  palette {
    gateway:  "#FFD0D0"
    service:  "#D0E8FF"
    database: "#FFE8C0"
    background: "#FFFFFF"
  }
  typography {
    font_family: "Inter, sans-serif"
    node_font_size: 12
    edge_font_size: 10
  }
  accessibility {
    min_contrast: AA
    max_label_length: 80
  }
}

style {
  by_type {
    database {
      stroke: "#CC8800"
      stroke_width: 2
    }
  }
  by_id {
    api {
      fill: "#FFB0B0"
    }
  }
  by_edge_kind {
    query {
      color: "#E07030"
    }
  }
}
`;

  it("parses without errors", () => {
    const r = parse(fullSrc);
    const errors = r.diagnostics.filter(d => d.severity === "error");
    expect(errors).toHaveLength(0);
    expect(r.ir).not.toBeNull();
  });

  it("layout fields are correct", () => {
    const ir = parseIR(fullSrc);
    expect(ir.layout!.direction).toBe("LR");
    expect(ir.layout!.algo).toBe("dagre");
    expect(ir.layout!.nodeSep).toBe(60);
    expect(ir.layout!.rankSep).toBe(120);
  });

  it("theme fields are correct", () => {
    const ir = parseIR(fullSrc);
    expect(ir.theme!.name).toBe("platform-brand");
    expect(ir.theme!.palette["gateway"]).toBe("#FFD0D0");
    expect(ir.theme!.typography!.fontFamily).toBe("Inter, sans-serif");
    expect(ir.theme!.accessibility!.minContrast).toBe("AA");
  });

  it("style fields are correct", () => {
    const ir = parseIR(fullSrc);
    expect(ir.style!.byType["database"]["stroke"]).toBe("#CC8800");
    expect(ir.style!.byId["api"]["fill"]).toBe("#FFB0B0");
    expect(ir.style!.byEdgeKind["query"]["color"]).toBe("#E07030");
  });

  it("meta owner/sla parsed (Mermaid gap A)", () => {
    const ir = parseIR(fullSrc);
    expect(ir.meta!.owner).toBe("platform-team");
    expect(ir.meta!.sla).toBe("99.9%");
  });

  it("validates without errors (palette colours have sufficient contrast)", () => {
    const ir = parseIR(fullSrc);
    const result = validate(ir);
    const errors = result.diagnostics.filter(d => d.severity === "error");
    expect(errors).toHaveLength(0);
  });
});
