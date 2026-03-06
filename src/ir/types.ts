/**
 * Datro Intermediate Representation (IR)
 *
 * The IR is the stable internal model produced by the parser.
 * All toolchain stages (validator, formatter, exporter) consume IR.
 * The IR is immutable by convention — create new objects for transformations.
 */

// ── Primitives ───────────────────────────────────────────────────────────────

export type AttrValue = string | number | boolean | null | AttrValue[];

export type AttrMap = Record<string, AttrValue>;

/** Source location for diagnostics */
export interface Location {
  line: number;   // 1-based
  col: number;    // 1-based
  offset: number; // byte offset from start of file
}

export interface Span {
  start: Location;
  end: Location;
}

// ── Diagram Kinds ────────────────────────────────────────────────────────────

export const DIAGRAM_KINDS = [
  "architecture",
  "mindmap",
  "state",
  "sequence",
  "algorithm",
] as const;

export type DiagramKind = typeof DIAGRAM_KINDS[number];

export function isKnownDiagramKind(v: string): v is DiagramKind {
  return (DIAGRAM_KINDS as readonly string[]).includes(v);
}

// ── Node Types ───────────────────────────────────────────────────────────────

export const NODE_TYPES = [
  "service", "database", "queue", "cache", "gateway",
  "user", "actor", "system", "external", "process",
  "storage", "function", "broker", "scheduler",
  "load_balancer", "cdn", "dns", "firewall",
  "client", "mobile", "web", "iot", "unknown",
] as const;

export type NodeType = typeof NODE_TYPES[number];

export function isKnownNodeType(v: string): v is NodeType {
  return (NODE_TYPES as readonly string[]).includes(v);
}

// ── Edge Kinds ───────────────────────────────────────────────────────────────

export const EDGE_KINDS = [
  "http", "grpc", "graphql", "websocket", "tcp", "udp",
  "query", "event", "publish", "subscribe", "stream",
  "call", "read", "write", "deploys", "monitors",
  "depends", "extends", "implements", "triggers",
  "unknown",
] as const;

export type EdgeKind = typeof EDGE_KINDS[number];

export function isKnownEdgeKind(v: string): v is EdgeKind {
  return (EDGE_KINDS as readonly string[]).includes(v);
}

// ── Edge Direction ───────────────────────────────────────────────────────────

export type EdgeDirection = "->" | "<->" | "--";

// ── Meta Block ───────────────────────────────────────────────────────────────

export interface IRMeta {
  id?: string;
  title?: string;
  version?: string;
  description?: string;
  author?: string;
  owner?: string;          // team / person owning the diagram
  tags?: string[];
  sla?: string;            // e.g. "99.9%" — addresses Mermaid gap A
  criticality?: string;    // e.g. "P0" | "high" | "medium" | "low"
  createdAt?: string;
  /** Diagram kind — drives the plugin registry dispatch */
  kind?: DiagramKind;
  /** Additional arbitrary attributes */
  attrs: AttrMap;
  span?: Span;
}

// ── Node ─────────────────────────────────────────────────────────────────────

export interface IRNode {
  id: string;
  label: string;     // defaults to id if not specified
  type: NodeType;    // defaults to "unknown"
  group?: string;    // group ID
  attrs: AttrMap;
  span?: Span;
}

// ── Edge ─────────────────────────────────────────────────────────────────────

export interface IREdge {
  from: string;
  to: string;
  direction: EdgeDirection;
  kind: EdgeKind;      // defaults to "unknown"
  label?: string;
  weight: number;      // defaults to 1.0
  async: boolean;      // defaults to false
  attrs: AttrMap;
  span?: Span;
}

// ── Group ────────────────────────────────────────────────────────────────────

export interface IRGroup {
  id: string;
  label: string;       // defaults to id
  members: string[];   // node or group IDs
  attrs: AttrMap;
  span?: Span;
}

// ── Constraint ───────────────────────────────────────────────────────────────

export type ConstraintSeverity = "error" | "warn";

export interface IRConstraint {
  id?: string;
  rule: string;
  message?: string;
  severity: ConstraintSeverity;  // defaults to "error"
  attrs: AttrMap;
  span?: Span;
}

// ── Import (addresses Mermaid gap B — modularity & reuse) ────────────────────

export interface IRImport {
  /** Relative or absolute path to the .dtro file */
  path: string;
  /**
   * Optional namespace alias.
   * When set, all imported IDs are prefixed as alias.id
   * e.g. `import "auth.dtro" as auth` → node auth.user_service
   */
  alias?: string;
  /**
   * Whitelist of IDs to import (undefined = import everything exported).
   * Only nodes and groups listed here are merged into the parent IR.
   */
  expose?: string[];
  span?: Span;
}

// ── Layout (addresses Mermaid gap G — layout control) ────────────────────────

export type LayoutDirection = "LR" | "RL" | "TB" | "BT";
export type LayoutAlgo     = "dagre" | "dot" | "elk" | "force" | "none";

export interface IRLayout {
  direction?: LayoutDirection;
  algo?: LayoutAlgo;
  /** Minimum pixels between adjacent nodes in the same rank */
  nodeSep?: number;
  /** Minimum pixels between ranks */
  rankSep?: number;
  /** Graph margin in pixels */
  margin?: number;
  /** Extra padding inside cluster/group bounding boxes */
  clusterPadding?: number;
  span?: Span;
}

// ── Theme (addresses Mermaid gaps I, J, K, L) ────────────────────────────────

export interface IRThemePalette {
  /** Node-type colors (key = node type, value = hex color) */
  [key: string]: string;
}

export interface IRThemeTypography {
  fontFamily?: string;
  nodeFontSize?: number;   // pts
  edgeFontSize?: number;   // pts
  labelFontWeight?: string; // "normal" | "bold" | "600" etc.
}

export type AccessibilityLevel = "AA" | "AAA" | "none";

export interface IRThemeAccessibility {
  /** WCAG contrast requirement for text-on-background checks */
  minContrast?: AccessibilityLevel;
  /** Max characters in node label before W601 warning */
  maxLabelLength?: number;
}

export interface IRTheme {
  name?: string;
  /** Color palette — hex values for node types and semantic colors */
  palette: IRThemePalette;
  typography?: IRThemeTypography;
  accessibility?: IRThemeAccessibility;
  span?: Span;
}

// ── Style (addresses Mermaid gaps M — per-element styling) ───────────────────

export type StyleProperties = Record<string, string | number | boolean>;

export interface IRStyle {
  /**
   * Keyed by node type name (e.g., "database", "external").
   * Properties: fill, stroke, shape, border_style, stroke_width, dash, class
   */
  byType:     Record<string, StyleProperties>;
  /**
   * Keyed by node id.
   * Overrides type-level styles.
   */
  byId:       Record<string, StyleProperties>;
  /**
   * Keyed by edge kind (e.g., "query", "publish").
   * Properties: color, width, dash, label_color
   */
  byEdgeKind: Record<string, StyleProperties>;
  /**
   * Keyed by edge boolean attr name ("async", "internal", etc.).
   * Applied when that attr is `true` on the edge.
   */
  byEdgeAttr: Record<string, StyleProperties>;
  span?: Span;
}

// ── Root IR ──────────────────────────────────────────────────────────────────

export interface DatroIR {
  /** Language spec version from magic header (e.g., "1.0") */
  specVersion: string;
  meta?: IRMeta;
  nodes: IRNode[];
  edges: IREdge[];
  groups: IRGroup[];
  constraints: IRConstraint[];
  /** Import declarations — resolved separately by the resolver */
  imports: IRImport[];
  /** Layout hints for renderers */
  layout?: IRLayout;
  /** Design token theme */
  theme?: IRTheme;
  /** Per-element style overrides */
  style?: IRStyle;
}

// ── Diagnostics ──────────────────────────────────────────────────────────────

export type DiagnosticSeverity = "error" | "warn" | "info";

export interface Diagnostic {
  code: string;           // E001, W301, I001 etc.
  severity: DiagnosticSeverity;
  message: string;
  location?: Location;
  span?: Span;
}

export interface ParseResult {
  ir: DatroIR | null;  // null only on hard parse failure
  diagnostics: Diagnostic[];
  ok: boolean;            // true iff no error-severity diagnostics
}
