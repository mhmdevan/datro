/**
 * Graphviz DOT Exporter
 *
 * export(ir) -> valid DOT language string
 * Renders nodes with shape/style hints based on node type.
 * Groups become subgraph clusters.
 * Edge direction and kind are encoded.
 */

import {
  DatroIR, IRNode, IREdge, IRGroup, NodeType,
  IRTheme, IRStyle, IRLayout, StyleProperties,
} from "../ir/types";
import { bestForeground } from "../theme/contrast";

// ── Node → DOT shape/style mapping ────────────────────────────────────────────

interface DotStyle {
  shape: string;
  style?: string;
  fillcolor?: string;
  fontcolor?: string;
}

const NODE_STYLES: Record<NodeType, DotStyle> = {
  service:       { shape: "box",      style: "filled", fillcolor: "#D0E8FF" },
  database:      { shape: "cylinder", style: "filled", fillcolor: "#FFE8C0" },
  queue:         { shape: "parallelogram", style: "filled", fillcolor: "#E8D0FF" },
  cache:         { shape: "box3d",    style: "filled", fillcolor: "#C0FFE8" },
  gateway:       { shape: "diamond",  style: "filled", fillcolor: "#FFD0D0" },
  user:          { shape: "oval",     style: "filled", fillcolor: "#FFFFC0" },
  actor:         { shape: "oval",     style: "filled", fillcolor: "#FFFFC0" },
  system:        { shape: "rectangle", style: "filled,dashed", fillcolor: "#F0F0F0" },
  external:      { shape: "rectangle", style: "filled,dashed", fillcolor: "#E0E0E0" },
  process:       { shape: "ellipse",  style: "filled", fillcolor: "#D0FFD0" },
  storage:       { shape: "folder",   style: "filled", fillcolor: "#FFE0C0" },
  function:      { shape: "hexagon",  style: "filled", fillcolor: "#E0D0FF" },
  broker:        { shape: "trapezium", style: "filled", fillcolor: "#D0E0FF" },
  scheduler:     { shape: "doublecircle", style: "filled", fillcolor: "#FFFFC0" },
  load_balancer: { shape: "invtriangle", style: "filled", fillcolor: "#FFE0D0" },
  cdn:           { shape: "cloud",    style: "filled", fillcolor: "#D0F0FF" },
  dns:           { shape: "box",      style: "filled", fillcolor: "#E0FFE0" },
  firewall:      { shape: "octagon",  style: "filled", fillcolor: "#FFD0D0" },
  client:        { shape: "oval",     style: "filled", fillcolor: "#F0F0D0" },
  mobile:        { shape: "oval",     style: "filled", fillcolor: "#F0F0D0" },
  web:           { shape: "box",      style: "filled", fillcolor: "#D0E8FF" },
  iot:           { shape: "component", style: "filled", fillcolor: "#D0FFD0" },
  unknown:       { shape: "box" },
};

// ── Edge → DOT arrow style ────────────────────────────────────────────────────

function edgeArrowAttrs(edge: IREdge): Record<string, string> {
  const attrs: Record<string, string> = {};

  // Direction
  if (edge.direction === "<->") {
    attrs["dir"] = "both";
  } else if (edge.direction === "--") {
    attrs["dir"] = "none";
  }

  // Style by kind
  if (edge.async) {
    attrs["style"] = "dashed";
  }

  if (edge.label) {
    attrs["label"] = dotEscapeString(edge.label);
  }

  if (edge.weight !== 1.0) {
    attrs["weight"] = String(edge.weight);
  }

  // Color hint by kind
  const kindColors: Record<string, string> = {
    query:   "#E07030",
    publish: "#7030E0",
    subscribe: "#7030E0",
    event:   "#7030E0",
    stream:  "#7030E0",
    deploys: "#30A030",
    monitors: "#308090",
  };
  if (kindColors[edge.kind]) {
    attrs["color"] = kindColors[edge.kind];
  }

  // Tooltip with kind
  attrs["tooltip"] = dotEscapeString(edge.kind);

  return attrs;
}

// ── Escaping ──────────────────────────────────────────────────────────────────

function dotId(id: string): string {
  // Wrap in quotes to handle hyphens/special chars
  return `"${id.replace(/"/g, '\\"')}"`;
}

function dotEscapeString(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

function dotAttrs(attrs: Record<string, string>): string {
  const pairs = Object.entries(attrs)
    .map(([k, v]) => `${k}="${v}"`)
    .join(", ");
  return pairs ? ` [${pairs}]` : "";
}

// ── Exporter ──────────────────────────────────────────────────────────────────

// ── Theme-aware fill lookup ───────────────────────────────────────────────────

function resolvedFillColor(
  node: IRNode,
  theme: IRTheme | undefined,
  style: IRStyle | undefined,
): string | undefined {
  // 1. by_id override (highest priority)
  const byId = style?.byId?.[node.id];
  if (byId && typeof byId["fill"] === "string") return byId["fill"];

  // 2. by_type override
  const byType = style?.byType?.[node.type];
  if (byType && typeof byType["fill"] === "string") return byType["fill"];

  // 3. theme palette keyed by node type
  if (theme?.palette?.[node.type]) return theme.palette[node.type];

  // 4. default from NODE_STYLES
  return NODE_STYLES[node.type]?.fillcolor;
}

function resolvedShape(
  node: IRNode,
  style: IRStyle | undefined,
): string {
  const byId   = style?.byId?.[node.id];
  const byType = style?.byType?.[node.type];
  const fromId   = byId   && typeof byId["shape"]   === "string" ? byId["shape"]   : undefined;
  const fromType = byType && typeof byType["shape"]  === "string" ? byType["shape"] : undefined;
  return fromId ?? fromType ?? NODE_STYLES[node.type]?.shape ?? "box";
}

function resolvedEdgeColor(
  edge: IREdge,
  style: IRStyle | undefined,
): string | undefined {
  const byKind = style?.byEdgeKind?.[edge.kind];
  if (byKind && typeof byKind["color"] === "string") return byKind["color"];

  if (edge.async) {
    const byAttr = style?.byEdgeAttr?.["async"];
    if (byAttr && typeof byAttr["color"] === "string") return byAttr["color"];
  }
  return undefined;
}

// ── Exporter ──────────────────────────────────────────────────────────────────

export function exportDot(ir: DatroIR): string {
  const lines: string[] = [];
  const title  = ir.meta?.title ?? "Datro";
  const layout = ir.layout;
  const theme  = ir.theme;
  const style  = ir.style;

  const rankdir = layout?.direction ?? "LR";
  const nodeSep = layout?.nodeSep   ?? 40;
  const rankSep = layout?.rankSep   ?? 80;
  const margin  = layout?.margin    ?? 20;

  const fontFamily = theme?.typography?.fontFamily?.split(",")[0].trim() ?? "Helvetica";
  const nodeFontSize = theme?.typography?.nodeFontSize ?? 11;
  const edgeFontSize = theme?.typography?.edgeFontSize ?? 9;

  // Use strict digraph (directed) — undirected edges use dir=none
  lines.push(`digraph ${dotId(title)} {`);
  lines.push(`  rankdir=${rankdir};`);
  lines.push(`  nodesep=${nodeSep / 72};`);   // Graphviz uses inches
  lines.push(`  ranksep=${rankSep / 72};`);
  lines.push(`  margin=${margin / 72};`);
  lines.push(`  fontname="${fontFamily}";`);
  lines.push(`  node [fontname="${fontFamily}", fontsize=${nodeFontSize}];`);
  lines.push(`  edge [fontname="${fontFamily}", fontsize=${edgeFontSize}];`);
  lines.push(``);

  // Build group → nodes map for subgraphs
  const groupMap = buildGroupMap(ir);

  // Render groups as subgraph clusters (DOT clusters)
  const renderedNodes = new Set<string>();

  let clusterIdx = 0;
  for (const group of ir.groups) {
    const nodeIds = groupMap.get(group.id) ?? new Set();
    if (nodeIds.size === 0) continue;

    lines.push(`  subgraph cluster_${clusterIdx++} {`);
    lines.push(`    label=${dotId(group.label)};`);
    lines.push(`    style="filled,rounded";`);
    lines.push(`    fillcolor="#FAFAFA";`);
    lines.push(`    color="#CCCCCC";`);

    for (const nodeId of nodeIds) {
      const node = ir.nodes.find(n => n.id === nodeId);
      if (node) {
        lines.push(`    ${renderNode(node, theme, style)}`);
        renderedNodes.add(node.id);
      }
    }

    lines.push(`  }`);
    lines.push(``);
  }

  // Render ungrouped nodes
  const ungrouped = ir.nodes.filter(n => !renderedNodes.has(n.id));
  if (ungrouped.length > 0) {
    for (const node of ungrouped) {
      lines.push(`  ${renderNode(node, theme, style)}`);
    }
    lines.push(``);
  }

  // Render edges (theme/style-aware)
  for (const edge of ir.edges) {
    const arrowAttrs = edgeArrowAttrs(edge);

    // Apply theme/style colour override
    const overrideColor = resolvedEdgeColor(edge, style);
    if (overrideColor) arrowAttrs["color"] = overrideColor;

    // Apply style width override
    const byKind = style?.byEdgeKind?.[edge.kind];
    if (byKind && typeof byKind["width"] === "number") {
      arrowAttrs["penwidth"] = String(byKind["width"]);
    }

    const op = "->"; // always -> in digraph; dir=none handles undirected
    lines.push(`  ${dotId(edge.from)} ${op} ${dotId(edge.to)}${dotAttrs(arrowAttrs)};`);
  }

  lines.push(`}`);

  return lines.join("\n") + "\n";
}

// renderNode is called from exportDot — needs theme/style context
function renderNode(
  node: IRNode,
  theme: IRTheme | undefined,
  style: IRStyle | undefined,
): string {
  const defaultStyle = NODE_STYLES[node.type] ?? NODE_STYLES.unknown;

  const fillcolor = resolvedFillColor(node, theme, style);
  const shape     = resolvedShape(node, style);

  const attrs: Record<string, string> = {
    label: dotEscapeString(node.label),
    shape,
  };

  // Style string
  let styleStr = defaultStyle.style ?? "";
  if (fillcolor) {
    if (!styleStr.includes("filled")) styleStr = styleStr ? `filled,${styleStr}` : "filled";
    attrs["fillcolor"] = fillcolor;
    // Auto-pick legible font colour
    attrs["fontcolor"] = bestForeground(fillcolor);
  }

  // Style overrides from by_id or by_type
  const byId   = style?.byId?.[node.id];
  const byType = style?.byType?.[node.type];
  if ((byId ?? byType)?.["border_style"] === "dashed" || node.attrs["deprecated"] === true) {
    styleStr = styleStr.includes("dashed") ? styleStr : `${styleStr},dashed`.replace(/^,/, "");
  }
  if (typeof (byId ?? byType)?.["stroke_width"] === "number") {
    attrs["penwidth"] = String((byId ?? byType)!["stroke_width"]);
  }
  const strokeColor = (byId?.["stroke"] ?? byType?.["stroke"]) as string | undefined;
  if (strokeColor) attrs["color"] = strokeColor;

  if (styleStr) attrs["style"] = styleStr;

  // Tooltip = type + optional tech attr
  const tech = node.attrs["tech"];
  const tooltip = tech ? `${node.type} (${tech})` : node.type;
  attrs["tooltip"] = dotEscapeString(tooltip);

  return `${dotId(node.id)}${dotAttrs(attrs)};`;
}

// ── Build group → Set<nodeId> map (flat, resolving nested groups) ─────────────

function buildGroupMap(ir: DatroIR): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();

  // Direct membership via node { group: X }
  for (const node of ir.nodes) {
    if (node.group) {
      if (!result.has(node.group)) result.set(node.group, new Set());
      result.get(node.group)!.add(node.id);
    }
  }

  // Membership via group { members: [...] }
  for (const group of ir.groups) {
    if (!result.has(group.id)) result.set(group.id, new Set());
    for (const memberId of group.members) {
      if (ir.nodes.some(n => n.id === memberId)) {
        result.get(group.id)!.add(memberId);
      }
    }
  }

  return result;
}
