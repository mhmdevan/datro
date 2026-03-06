/**
 * src/markdown/remark-plugin.ts
 *
 * remark plugin: remarkDatro
 *
 * Transforms Datro fenced code blocks in a Markdown AST into html nodes
 * containing inline SVG (when Graphviz is available) or a code block with
 * diagnostics (when validation fails or Graphviz is absent).
 *
 * Usage:
 *   import { unified } from "unified";
 *   import remarkParse from "remark-parse";
 *   import remarkStringify from "remark-stringify";
 *   import { remarkDatro } from "./remark-plugin";
 *
 *   const processor = unified()
 *     .use(remarkParse)
 *     .use(remarkStringify)
 *     .use(remarkDatro);
 */

import { Plugin } from "unified";
import { visit } from "unist-util-visit";
import { Code } from "mdast";
import { parse } from "../parser/index";
import { validate } from "../validator/index";
import { resolveKind } from "../kinds/registry";
import "../kinds/index";       // side-effect: registers all built-in plugins
import { isGraphvizAvailable } from "../exporter/renderer";

// ── Types ────────────────────────────────────────────────────────────────────

export interface RemarkDatroOptions {
  /**
   * "inline-svg" (default): replace block with <figure> containing SVG
   * "code": leave as a code block but validate and add data attributes
   * "skip": no-op transformation (validation only, no output change)
   */
  output?: "inline-svg" | "code" | "skip";

  /**
   * If true (default), a build-failure diagnostic is emitted to stderr
   * when a block has errors.  Set to false to suppress.
   */
  failOnError?: boolean;
}

// ── Plugin ────────────────────────────────────────────────────────────────────

const DATRO_LANG_RE = /^(datro|dtro|arch|architecture)$/i;
const MAGIC_HEADER   = "#!DATRO 1.0";

export const remarkDatro: Plugin<[RemarkDatroOptions?]> = function (
  opts: RemarkDatroOptions = {}
) {
  const { output = "inline-svg", failOnError = true } = opts;

  return (tree: any, file: any) => {
    const replacements: Array<{ node: any; html: string }> = [];

    visit(tree, "code", (node: Code) => {
      if (!node.lang || !DATRO_LANG_RE.test(node.lang)) return;

      const source = node.value.trimStart().startsWith("#!DATRO")
        ? node.value
        : `${MAGIC_HEADER}\n${node.value}`;

      const parsed = parse(source);
      const diags  = parsed.ir ? validate(parsed.ir).diagnostics : parsed.diagnostics;
      const errors = diags.filter(d => d.severity === "error");

      if (errors.length > 0 && failOnError) {
        const msgs = errors.map(d => `  ${d.code}: ${d.message}`).join("\n");
        file.message(`Datro block has errors:\n${msgs}`, node);
      }

      if (output === "skip" || !parsed.ir) return;

      if (output === "code") {
        // Annotate node with validation status — do not mutate type
        (node as any).data = {
          ...((node as any).data ?? {}),
          hProperties: {
            "data-datro-valid": errors.length === 0 ? "true" : "false",
            "data-datro-errors": String(errors.length),
          },
        };
        return;
      }

      // output === "inline-svg"
      if (!isGraphvizAvailable()) {
        // Degrade gracefully: wrap in a styled <pre>
        replacements.push({
          node,
          html: `<figure class="datro-diagram datro-no-graphviz"><pre class="datro-source">${escapeHtml(node.value)}</pre><figcaption class="datro-caption">Graphviz not available — install graphviz to render</figcaption></figure>`,
        });
        return;
      }

      const plugin = resolveKind(parsed.ir);
      if (!plugin) return;

      const rendered = plugin.render?.(parsed.ir, "svg");
      if (!rendered) return;

      const svgData = Buffer.isBuffer(rendered.data)
        ? rendered.data.toString("utf8")
        : rendered.data;

      const title = parsed.ir.meta?.title ?? "";
      const caption = title ? `<figcaption class="datro-caption">${escapeHtml(title)}</figcaption>` : "";

      replacements.push({
        node,
        html: `<figure class="datro-diagram">${svgData}${caption}</figure>`,
      });
    });

    // Apply replacements (transform code nodes → html nodes)
    for (const { node, html } of replacements) {
      node.type  = "html";
      node.value = html;
      delete node.lang;
    }
  };
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
