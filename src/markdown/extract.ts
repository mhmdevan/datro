/**
 * src/markdown/extract.ts
 *
 * Extract Datro fenced code blocks from Markdown source.
 *
 * A Datro block is a fenced code block whose language tag is one of:
 *   ```datro  ```dtro  ```arch  ```architecture
 *
 * The magic header (#!DATRO 1.0) is optional inside Markdown — the extractor
 * injects it automatically when absent so the parser receives valid input.
 */

export interface DatroBlock {
  /** 0-based line where the opening fence starts */
  startLine: number;
  /** 0-based line where the closing fence ends */
  endLine: number;
  /** Raw code content inside the fence (without fence lines) */
  source: string;
  /** Source with magic header injected if missing */
  normalizedSource: string;
  /** Optional id from fence meta: ```datro id=myDiagram */
  id?: string;
  /** Optional title from fence meta: ```datro title="My Arch" */
  title?: string;
}

const DATRO_LANG_RE = /^(datro|dtro|arch|architecture)\b/i;
const MAGIC_HEADER   = "#!DATRO 1.0";
const META_ID_RE    = /\bid=([^\s"']+|"[^"]*"|'[^']*')/;
const META_TITLE_RE = /\btitle=("[^"]*"|'[^']*'|[^\s]+)/;

function stripQuotes(s: string): string {
  return s.replace(/^["']|["']$/g, "");
}

/**
 * Extract all Datro code blocks from a Markdown string.
 * Pure function — no I/O.
 */
export function extractDatroBlocks(markdown: string): DatroBlock[] {
  const blocks: DatroBlock[] = [];
  const lines = markdown.split("\n");

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Match opening fence: ``` or ~~~
    const fenceMatch = line.match(/^(`{3,}|~{3,})(.*)/);
    if (!fenceMatch) {
      i++;
      continue;
    }

    const fenceChar  = fenceMatch[1][0]; // ` or ~
    const fenceLen   = fenceMatch[1].length;
    const fenceMeta  = fenceMatch[2].trim();

    if (!DATRO_LANG_RE.test(fenceMeta)) {
      i++;
      continue;
    }

    // Parse optional id/title from fence meta
    const idMatch    = fenceMeta.match(META_ID_RE);
    const titleMatch = fenceMeta.match(META_TITLE_RE);
    const blockId    = idMatch    ? stripQuotes(idMatch[1])    : undefined;
    const blockTitle = titleMatch ? stripQuotes(titleMatch[1]) : undefined;

    const startLine = i;
    i++;

    const codeLines: string[] = [];
    const closingFence = `${fenceChar.repeat(fenceLen)}`;

    while (i < lines.length) {
      // Closing fence: same fence char, at least same length, optional trailing whitespace
      if (
        lines[i].startsWith(closingFence) &&
        lines[i].slice(fenceLen).trim() === ""
      ) {
        break;
      }
      codeLines.push(lines[i]);
      i++;
    }

    const endLine = i;
    const source  = codeLines.join("\n");

    // Inject magic header if absent
    const normalizedSource = source.trimStart().startsWith("#!DATRO")
      ? source
      : `${MAGIC_HEADER}\n${source}`;

    blocks.push({ startLine, endLine, source, normalizedSource, id: blockId, title: blockTitle });
    i++; // skip closing fence
  }

  return blocks;
}
