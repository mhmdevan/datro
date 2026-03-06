/**
 * Kinds barrel — import this module to load all built-in kind plugins
 * into the registry.
 *
 * Usage:
 *   import "datro/kinds";   // side-effect: registers all built-in kinds
 *   import { resolveKind } from "datro/kinds/registry";
 */

export {
  registerKind,
  getKind,
  listKinds,
  hasKind,
  resolveKind,
} from "./registry";

export type { KindPlugin, KindExportOptions, KindRenderResult } from "./registry";

// ── Register built-in kinds ───────────────────────────────────────────────────

import { registerKind } from "./registry";
import { architecturePlugin } from "./architecture/index";

// Mindmap is specified in P2 — stub registered to allow future kind dispatch
const mindmapStub = {
  kind: "mindmap" as const,
  displayName: "Mindmap",
  supportedFormats: ["json"] as const,
  validate: () => [],
  export: (_ir: import("../ir/types").DatroIR, opts: import("./registry").KindExportOptions) => {
    if (opts.format === "json") return JSON.stringify({ kind: "mindmap", nodes: [], edges: [] });
    throw new Error(`Mindmap kind: unsupported format "${opts.format}"`);
  },
};

registerKind(architecturePlugin);
registerKind(mindmapStub);
