/**
 * src/markdown/markdown-it-plugin.ts
 *
 * markdown-it plugin: datroPLugin
 *
 * Replaces Datro fenced blocks with inline SVG or a validated <pre> block.
 *
 * Usage (e.g. in VitePress, Docusaurus, or a custom pipeline):
 *   import MarkdownIt from "markdown-it";
 *   import { datroMarkdownItPlugin } from "./markdown-it-plugin";
 *
 *   const md = new MarkdownIt();
 *   md.use(datroMarkdownItPlugin, { output: "inline-svg" });
 */

import MarkdownIt from "markdown-it";
import { parse } from "../parser/index";
import { validate } from "../validator/index";
import { resolveKind } from "../kinds/registry";
import "../kinds/index";       // side-effect: registers all built-in plugins
import { isGraphvizAvailable } from "../exporter/renderer";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface MarkdownItDatroOptions {
  output?: "inline-svg" | "code" | "skip";
  failOnError?: boolean;
  /** Called with (errors[], source) when block has validation errors */
  onError?: (errors: string[], source: string) => void;
}

// ── Plugin ────────────────────────────────────────────────────────────────────

const DATRO_LANG_RE  = /^(datro|dtro|arch|architecture)$/i;
const MAGIC_HEADER   = "#!DATRO 1.0";

export function datroMarkdownItPlugin(
  md: MarkdownIt,
  opts: MarkdownItDatroOptions = {}
): void {
  const { output = "inline-svg", failOnError = true, onError } = opts;

  // Store original fence renderer
  const defaultFence =
    md.renderer.rules["fence"] ||
    ((tokens: any[], idx: number, options: any, _env: any, self: any) =>
      self.renderToken(tokens, idx, options));

  md.renderer.rules["fence"] = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const lang  = (token.info ?? "").trim().split(/\s+/)[0];

    if (!DATRO_LANG_RE.test(lang)) {
      return defaultFence(tokens, idx, options, env, self);
    }

    const rawSource = token.content;
    const source    = rawSource.trimStart().startsWith("#!DATRO")
      ? rawSource
      : `${MAGIC_HEADER}\n${rawSource}`;

    const parsed = parse(source);
    const diags  = parsed.ir ? validate(parsed.ir).diagnostics : parsed.diagnostics;
    const errors = diags.filter(d => d.severity === "error");

    if (errors.length > 0) {
      const msgs = errors.map(d => `${d.code}: ${d.message}`);
      if (onError) onError(msgs, rawSource);
      if (failOnError) {
        return `<figure class="datro-diagram datro-error"><pre class="datro-error-list">${escapeHtml(msgs.join("\n"))}</pre><details><summary>Source</summary><pre>${escapeHtml(rawSource)}</pre></details></figure>`;
      }
    }

    if (output === "skip" || !parsed.ir) {
      return defaultFence(tokens, idx, options, env, self);
    }

    if (output === "code") {
      const valid = errors.length === 0 ? "true" : "false";
      return `<pre class="datro-code" data-datro-valid="${valid}" data-datro-errors="${errors.length}"><code>${escapeHtml(rawSource)}</code></pre>`;
    }

    // output === "inline-svg"
    if (!isGraphvizAvailable()) {
      return `<figure class="datro-diagram datro-no-graphviz"><pre class="datro-source">${escapeHtml(rawSource)}</pre><figcaption>Graphviz not available</figcaption></figure>`;
    }

    const plugin   = resolveKind(parsed.ir);
    const rendered = plugin?.render?.(parsed.ir, "svg");

    if (!rendered) {
      return defaultFence(tokens, idx, options, env, self);
    }

    const svgData = Buffer.isBuffer(rendered.data)
      ? rendered.data.toString("utf8")
      : rendered.data;

    const title   = parsed.ir.meta?.title ?? "";
    const caption = title
      ? `<figcaption class="datro-caption">${escapeHtml(title)}</figcaption>`
      : "";

    return `<figure class="datro-diagram">${svgData}${caption}</figure>`;
  };
}

// ── Helper ────────────────────────────────────────────────────────────────────

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
