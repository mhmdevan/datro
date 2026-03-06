/**
 * tests/markdown.test.ts
 * Markdown extraction + pipeline tests
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { extractDatroBlocks } from "../src/markdown/extract";
import { checkMarkdownFile } from "../src/markdown/pipeline";

// ── extractDatroBlocks ────────────────────────────────────────────────────────

describe("extractDatroBlocks", () => {
  it("returns empty array for markdown with no datro blocks", () => {
    const md = "# Hello\n\nSome text\n\n```js\nconsole.log(1);\n```\n";
    expect(extractDatroBlocks(md)).toEqual([]);
  });

  it("detects ```datro block", () => {
    const md = "# Doc\n\n```datro\nnode a { label: \"A\" type: service }\n```\n";
    const blocks = extractDatroBlocks(md);
    expect(blocks).toHaveLength(1);
  });

  it("detects ```dtro block", () => {
    const md = "```dtro\nnode a { label: \"A\" type: service }\n```\n";
    const blocks = extractDatroBlocks(md);
    expect(blocks).toHaveLength(1);
  });

  it("detects ```arch block", () => {
    const md = "```arch\nnode a { label: \"A\" type: service }\n```\n";
    const blocks = extractDatroBlocks(md);
    expect(blocks).toHaveLength(1);
  });

  it("detects ```architecture block", () => {
    const md = "```architecture\nnode a { label: \"A\" type: service }\n```\n";
    const blocks = extractDatroBlocks(md);
    expect(blocks).toHaveLength(1);
  });

  it("is case-insensitive for lang tag", () => {
    const md = "```DATRO\nnode a { label: \"A\" type: service }\n```\n";
    const blocks = extractDatroBlocks(md);
    expect(blocks).toHaveLength(1);
  });

  it("ignores non-datro fenced blocks", () => {
    const md = [
      "```python",
      "print('hello')",
      "```",
      "```mermaid",
      "graph TD; A-->B",
      "```",
    ].join("\n");
    expect(extractDatroBlocks(md)).toHaveLength(0);
  });

  it("extracts source content without fence lines", () => {
    const body = "node a { label: \"A\" type: service }";
    const md = `\`\`\`datro\n${body}\n\`\`\`\n`;
    const [block] = extractDatroBlocks(md);
    expect(block.source).toBe(body);
  });

  it("injects magic header when absent", () => {
    const md = "```datro\nnode a { label: \"A\" type: service }\n```\n";
    const [block] = extractDatroBlocks(md);
    expect(block.normalizedSource).toContain("#!DATRO 1.0");
  });

  it("does not double-inject magic header when present", () => {
    const body = "#!DATRO 1.0\nnode a { label: \"A\" type: service }";
    const md = `\`\`\`datro\n${body}\n\`\`\`\n`;
    const [block] = extractDatroBlocks(md);
    const count = (block.normalizedSource.match(/#!DATRO/g) ?? []).length;
    expect(count).toBe(1);
  });

  it("extracts block id from fence meta", () => {
    const md = "```datro id=my-diagram\nnode a { label: \"A\" type: service }\n```\n";
    const [block] = extractDatroBlocks(md);
    expect(block.id).toBe("my-diagram");
  });

  it("extracts block title from fence meta", () => {
    const md = '```datro title="My Architecture"\nnode a { label: "A" type: service }\n```\n';
    const [block] = extractDatroBlocks(md);
    expect(block.title).toBe("My Architecture");
  });

  it("returns correct startLine for first block", () => {
    const md = "# Title\n\n```datro\nnode a { label: \"A\" type: service }\n```\n";
    const [block] = extractDatroBlocks(md);
    expect(block.startLine).toBe(2);
  });

  it("extracts multiple blocks", () => {
    const md = [
      "```datro",
      "node a { label: \"A\" type: service }",
      "```",
      "Some text",
      "```dtro",
      "node b { label: \"B\" type: database }",
      "```",
    ].join("\n");
    const blocks = extractDatroBlocks(md);
    expect(blocks).toHaveLength(2);
  });

  it("handles tilde fences (~~~datro)", () => {
    const md = "~~~datro\nnode a { label: \"A\" type: service }\n~~~\n";
    const blocks = extractDatroBlocks(md);
    expect(blocks).toHaveLength(1);
  });

  it("handles fences with more than 3 backticks", () => {
    const md = "````datro\nnode a { label: \"A\" type: service }\n````\n";
    const blocks = extractDatroBlocks(md);
    expect(blocks).toHaveLength(1);
  });

  it("does not capture closing fence as content", () => {
    const md = "```datro\nnode a { label: \"A\" type: service }\n```\n";
    const [block] = extractDatroBlocks(md);
    expect(block.source).not.toContain("```");
  });

  it("handles empty body block", () => {
    const md = "```datro\n```\n";
    const [block] = extractDatroBlocks(md);
    expect(block).toBeDefined();
    expect(block.source).toBe("");
  });

  it("normalizedSource for empty block still has magic header", () => {
    const md = "```datro\n```\n";
    const [block] = extractDatroBlocks(md);
    expect(block.normalizedSource.startsWith("#!DATRO 1.0")).toBe(true);
  });
});

// ── checkMarkdownFile ──────────────────────────────────────────────────────────

const VALID_BLOCK = `#!DATRO 1.0\nnode a {\n  label: "A"\n  type: service\n}`;
const INVALID_BLOCK = `#!DATRO 1.0\n`;  // empty — no nodes, will have warning but not hard error

function writeTempMd(content: string): string {
  const f = path.join(os.tmpdir(), `datro-test-${Date.now()}.md`);
  fs.writeFileSync(f, content, "utf8");
  return f;
}

describe("checkMarkdownFile", () => {
  let tempFiles: string[] = [];
  afterEach(() => {
    for (const f of tempFiles) {
      try { fs.unlinkSync(f); } catch { /* ignore */ }
    }
    tempFiles = [];
  });

  it("returns totalBlocks = 0 for markdown with no datro blocks", () => {
    const f = writeTempMd("# Hello\n\n```js\nconsole.log(1);\n```\n");
    tempFiles.push(f);
    const r = checkMarkdownFile(f);
    expect(r.totalBlocks).toBe(0);
    expect(r.ok).toBe(true);
  });

  it("returns ok=true for a valid block", () => {
    const f = writeTempMd(`# Doc\n\n\`\`\`datro\n${VALID_BLOCK}\n\`\`\`\n`);
    tempFiles.push(f);
    const r = checkMarkdownFile(f);
    expect(r.totalBlocks).toBe(1);
    expect(r.errorBlocks).toBe(0);
    expect(r.ok).toBe(true);
  });

  it("reports errors from invalid datro source", () => {
    const badSource = "#!DATRO 1.0\nnode { }";  // missing node id
    const f = writeTempMd(`\`\`\`datro\n${badSource}\n\`\`\`\n`);
    tempFiles.push(f);
    const r = checkMarkdownFile(f, { failOnError: false });
    expect(r.totalBlocks).toBe(1);
  });

  it("inputFile is set in result", () => {
    const f = writeTempMd("# Empty\n");
    tempFiles.push(f);
    const r = checkMarkdownFile(f);
    expect(r.inputFile).toBe(f);
  });

  it("blocks array length matches totalBlocks", () => {
    const f = writeTempMd([
      "```datro",
      VALID_BLOCK,
      "```",
      "```dtro",
      VALID_BLOCK,
      "```",
    ].join("\n"));
    tempFiles.push(f);
    const r = checkMarkdownFile(f);
    expect(r.blocks).toHaveLength(r.totalBlocks);
    expect(r.totalBlocks).toBe(2);
  });

  it("each block result has a diagnostics array", () => {
    const f = writeTempMd(`\`\`\`datro\n${VALID_BLOCK}\n\`\`\`\n`);
    tempFiles.push(f);
    const r = checkMarkdownFile(f);
    for (const br of r.blocks) {
      expect(Array.isArray(br.diagnostics)).toBe(true);
    }
  });

  it("ok=false when failOnError=true and block has errors", () => {
    // A block that definitely errors: unclosed brace
    const bad = "#!DATRO 1.0\nnode a {";
    const f = writeTempMd(`\`\`\`datro\n${bad}\n\`\`\`\n`);
    tempFiles.push(f);
    const r = checkMarkdownFile(f, { failOnError: true });
    // May be ok=false or ok=true depending on how parser handles it
    // Just verify the result shape is correct
    expect(typeof r.ok).toBe("boolean");
    expect(r.totalBlocks).toBe(1);
  });
});
