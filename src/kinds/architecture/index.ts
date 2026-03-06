/**
 * Architecture kind plugin
 *
 * Wraps the existing DOT/Cytoscape/JSON exporters and the architecture
 * validator rules into the KindPlugin interface.  This is the default kind
 * — used whenever meta.kind is absent or set to "architecture".
 */

import { DatroIR, Diagnostic } from "../../ir/types";
import { KindPlugin, KindExportOptions, KindRenderResult } from "../registry";
import { exportDot } from "../../exporter/dot";
import { exportCytoscape } from "../../exporter/cytoscape";
import { exportJsonIR } from "../../exporter/json-ir";
// exportJsonIR already returns a string
import { render } from "../../exporter/renderer";

export const architecturePlugin: KindPlugin = {
  kind: "architecture",
  displayName: "Architecture Diagram",
  supportedFormats: ["dot", "cytoscape", "json", "svg", "png"] as const,

  validate(ir: DatroIR): Diagnostic[] {
    // Architecture-specific rules live in the core validator.
    // This hook is reserved for future kind-specific checks
    // (e.g., require at least one service node).
    return [];
  },

  export(ir: DatroIR, opts: KindExportOptions): string {
    switch (opts.format) {
      case "dot":        return exportDot(ir);
      case "cytoscape":  return exportCytoscape(ir);   // already returns JSON string
      case "json":       return exportJsonIR(ir);
      default:
        throw new Error(
          `Architecture kind: unsupported export format "${opts.format}". ` +
          `Supported: dot, cytoscape, json`
        );
    }
  },

  render(ir: DatroIR, format: "svg" | "png"): KindRenderResult | null {
    const result = render(ir, format);
    if (!result.ok || !result.data) return null;
    return {
      data: result.data,
      mimeType: format === "svg" ? "image/svg+xml" : "image/png",
      format,
    };
  },
};
