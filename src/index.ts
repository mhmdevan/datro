/**
 * Datro SDK — public API
 *
 * import { parse, validate, format, resolve, exportDot, ... } from "datro"
 */

export { parse }                           from "./parser";
export { validate }                        from "./validator";
export { format }                          from "./formatter";
export { resolve, fsFileReader }           from "./resolver";
export {
  exportDot, exportCytoscape, exportJsonIR,
  render, renderToFile, isGraphvizAvailable,
} from "./exporter";
export {
  relativeLuminance, contrastRatio, meetsContrast, bestForeground,
} from "./theme";
export {
  registerKind, getKind, listKinds, hasKind, resolveKind,
} from "./kinds/registry";
export {
  extractDatroBlocks, remarkDatro, datroMarkdownItPlugin,
  renderMarkdownFile, checkMarkdownFile,
} from "./markdown";

// Types
export type {
  DatroIR, IRNode, IREdge, IRGroup, IRMeta, IRConstraint,
  IRImport, IRLayout, IRTheme, IRStyle, StyleProperties,
  NodeType, EdgeKind, EdgeDirection, LayoutDirection, LayoutAlgo,
  AccessibilityLevel, DiagramKind,
  Diagnostic, DiagnosticSeverity,
  ParseResult, AttrValue, AttrMap, Location, Span,
} from "./ir/types";

export type { ValidationResult }                from "./validator";
export type { RenderFormat, RenderResult }      from "./exporter";
export type { FileReader, ResolveResult }       from "./resolver";
export type { WCAGLevel }                       from "./theme";
export type { KindPlugin, KindExportOptions, KindRenderResult } from "./kinds/registry";
export type { DatroBlock, RemarkDatroOptions, MarkdownItDatroOptions, MarkdownRenderOptions, MarkdownRenderResult } from "./markdown";
