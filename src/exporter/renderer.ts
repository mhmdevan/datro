/**
 * SVG/PNG Renderer
 *
 * Delegates to Graphviz (dot binary) to produce visual output.
 * Falls back gracefully if Graphviz is not installed.
 *
 * render(ir, format) -> SVG or PNG buffer
 */

import { execSync, spawnSync } from "child_process";
import * as os from "os";
import * as path from "path";
import * as fs from "fs";
import { DatroIR } from "../ir/types";
import { exportDot } from "./dot";

export type RenderFormat = "svg" | "png";

export interface RenderResult {
  ok: boolean;
  data?: Buffer;
  error?: string;
}

// ── Graphviz availability check (cached) ──────────────────────────────────────

let _graphvizAvailable: boolean | null = null;

export function isGraphvizAvailable(): boolean {
  if (_graphvizAvailable !== null) return _graphvizAvailable;
  try {
    const result = spawnSync("dot", ["-V"], { timeout: 3000 });
    _graphvizAvailable = result.status === 0 || (result.stderr?.toString().includes("graphviz") ?? false);
  } catch {
    _graphvizAvailable = false;
  }
  return _graphvizAvailable;
}

// ── Renderer ──────────────────────────────────────────────────────────────────

export function render(ir: DatroIR, format: RenderFormat = "svg"): RenderResult {
  if (!isGraphvizAvailable()) {
    return {
      ok: false,
      error: "Graphviz 'dot' binary not found. Install graphviz: https://graphviz.org/download/",
    };
  }

  const dotSource = exportDot(ir);

  // Write to temp file (more reliable than stdin for large graphs)
  const tmpIn  = path.join(os.tmpdir(), `datro-${process.pid}-${Date.now()}.dot`);
  const tmpOut = path.join(os.tmpdir(), `datro-${process.pid}-${Date.now()}.${format}`);

  try {
    fs.writeFileSync(tmpIn, dotSource, "utf8");

    const result = spawnSync(
      "dot",
      [`-T${format}`, tmpIn, `-o${tmpOut}`],
      { timeout: 30_000, maxBuffer: 20 * 1024 * 1024 },
    );

    if (result.status !== 0) {
      const stderr = result.stderr?.toString() ?? "unknown error";
      return { ok: false, error: `Graphviz error: ${stderr}` };
    }

    const data = fs.readFileSync(tmpOut);
    return { ok: true, data };

  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Render failed: ${msg}` };
  } finally {
    try { fs.unlinkSync(tmpIn); }  catch { /* ignore */ }
    try { fs.unlinkSync(tmpOut); } catch { /* ignore */ }
  }
}

/**
 * Render and write to a file path.
 */
export function renderToFile(
  ir: DatroIR,
  outputPath: string,
  format: RenderFormat = "svg",
): RenderResult {
  const result = render(ir, format);
  if (!result.ok || !result.data) return result;

  try {
    fs.writeFileSync(outputPath, result.data);
    return { ok: true };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Failed to write output: ${msg}` };
  }
}
