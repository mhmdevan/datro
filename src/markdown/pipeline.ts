/**
 * src/markdown/pipeline.ts
 *
 * High-level Markdown file processor for the `datro md` CLI command.
 *
 * renderMarkdownFile:
 *   - Reads a .md file
 *   - Finds all Datro fenced blocks
 *   - Parses + validates each block
 *   - Renders each to SVG (when Graphviz is available)
 *   - Returns a summary of results + diagnostics
 *
 * checkMarkdownFile:
 *   - Like renderMarkdownFile but only validates (no rendering)
 *   - Fast, no Graphviz dependency
 */

import * as fs from "fs";
import * as path from "path";
import { extractDatroBlocks, DatroBlock } from "./extract";
import { parse } from "../parser/index";
import { validate } from "../validator/index";
import { resolveKind } from "../kinds/registry";
import "../kinds/index";  // side-effect: register all built-in plugins
import { isGraphvizAvailable } from "../exporter/renderer";
import { Diagnostic } from "../ir/types";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface MarkdownRenderOptions {
  /**
   * Where to write rendered SVG files.
   * Defaults to same directory as input file.
   */
  outDir?: string;

  /**
   * Format for rendered output.
   * Default: "svg"
   */
  format?: "svg" | "png";

  /**
   * If true (default), process fails when any block has errors.
   */
  failOnError?: boolean;
}

export interface BlockResult {
  block: DatroBlock;
  diagnostics: Diagnostic[];
  outputPath?: string;
  ok: boolean;
}

export interface MarkdownRenderResult {
  inputFile: string;
  blocks: BlockResult[];
  totalBlocks: number;
  errorBlocks: number;
  ok: boolean;
}

// ── renderMarkdownFile ────────────────────────────────────────────────────────

export function renderMarkdownFile(
  inputFile: string,
  opts: MarkdownRenderOptions = {}
): MarkdownRenderResult {
  const { outDir, format = "svg", failOnError = true } = opts;

  const markdown = fs.readFileSync(inputFile, "utf8");
  const blocks   = extractDatroBlocks(markdown);
  const results: BlockResult[] = [];
  const resolvedOutDir = outDir ?? path.dirname(path.resolve(inputFile));

  for (let i = 0; i < blocks.length; i++) {
    const block  = blocks[i];
    const parsed = parse(block.normalizedSource);
    const diags  = parsed.ir ? validate(parsed.ir).diagnostics : parsed.diagnostics;
    const errors = diags.filter(d => d.severity === "error");

    if (!parsed.ir || (errors.length > 0 && failOnError)) {
      results.push({ block, diagnostics: diags, ok: false });
      continue;
    }

    if (!isGraphvizAvailable()) {
      results.push({ block, diagnostics: diags, ok: true });
      continue;
    }

    const plugin   = resolveKind(parsed.ir);
    const rendered = plugin?.render?.(parsed.ir, format);

    if (!rendered || !rendered.data) {
      results.push({ block, diagnostics: diags, ok: false });
      continue;
    }

    // Derive output filename
    const baseName = path.basename(inputFile, path.extname(inputFile));
    const blockSuffix = block.id ?? `block-${i + 1}`;
    const outFile = path.join(resolvedOutDir, `${baseName}-${blockSuffix}.${format}`);

    fs.writeFileSync(outFile, rendered.data);
    results.push({ block, diagnostics: diags, outputPath: outFile, ok: true });
  }

  const errorBlocks = results.filter(r => !r.ok).length;
  return {
    inputFile,
    blocks: results,
    totalBlocks: blocks.length,
    errorBlocks,
    ok: failOnError ? errorBlocks === 0 : true,
  };
}

// ── checkMarkdownFile ─────────────────────────────────────────────────────────

export function checkMarkdownFile(
  inputFile: string,
  opts: Pick<MarkdownRenderOptions, "failOnError"> = {}
): MarkdownRenderResult {
  const { failOnError = true } = opts;

  const markdown = fs.readFileSync(inputFile, "utf8");
  const blocks   = extractDatroBlocks(markdown);
  const results: BlockResult[] = [];

  for (const block of blocks) {
    const parsed = parse(block.normalizedSource);
    const diags  = parsed.ir ? validate(parsed.ir).diagnostics : parsed.diagnostics;
    const errors = diags.filter(d => d.severity === "error");
    results.push({ block, diagnostics: diags, ok: errors.length === 0 });
  }

  const errorBlocks = results.filter(r => !r.ok).length;
  return {
    inputFile,
    blocks: results,
    totalBlocks: blocks.length,
    errorBlocks,
    ok: failOnError ? errorBlocks === 0 : true,
  };
}
