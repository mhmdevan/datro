/**
 * Datro Diagram Kind Plugin Registry
 *
 * Each diagram kind (architecture, mindmap, state, …) registers a plugin
 * that provides kind-specific validation, export, and render logic.
 *
 * The registry is intentionally simple: plugins are registered by name and
 * looked up at runtime.  This keeps the core dependency-free while allowing
 * third-party kinds to be added by importing and calling `registerKind()`.
 */

import { DatroIR, Diagnostic } from "../ir/types";

// ── Plugin Interface ──────────────────────────────────────────────────────────

export interface KindExportOptions {
  format: string;   // e.g. "dot", "cytoscape", "json", "svg", "png"
  [key: string]: unknown;
}

export interface KindRenderResult {
  data: string | Buffer;
  mimeType: string;
  format: string;
}

export interface KindPlugin {
  /** Unique identifier — must match a DiagramKind value */
  readonly kind: string;

  /** Human-readable display name */
  readonly displayName: string;

  /** Supported export formats for this kind */
  readonly supportedFormats: readonly string[];

  /**
   * Kind-specific validation.
   * Called after the core structural/semantic validator.
   * Return [] for no additional diagnostics.
   */
  validate(ir: DatroIR): Diagnostic[];

  /**
   * Export the IR to the requested format.
   * Throws if format not in supportedFormats.
   */
  export(ir: DatroIR, opts: KindExportOptions): string;

  /**
   * Render to binary output (SVG, PNG).
   * Return null if the kind does not support rendering.
   */
  render?(ir: DatroIR, format: "svg" | "png"): KindRenderResult | null;
}

// ── Registry ──────────────────────────────────────────────────────────────────

const _plugins: Map<string, KindPlugin> = new Map();

export function registerKind(plugin: KindPlugin): void {
  _plugins.set(plugin.kind, plugin);
}

export function getKind(kind: string): KindPlugin | undefined {
  return _plugins.get(kind);
}

export function listKinds(): string[] {
  return [..._plugins.keys()];
}

export function hasKind(kind: string): boolean {
  return _plugins.has(kind);
}

/**
 * Resolve the effective kind for an IR.
 * Falls back to "architecture" when meta.kind is absent or unregistered.
 */
export function resolveKind(ir: DatroIR): KindPlugin | undefined {
  const declared = ir.meta?.kind;
  if (declared && _plugins.has(declared)) return _plugins.get(declared);
  return _plugins.get("architecture");
}
