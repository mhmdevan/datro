/**
 * Cytoscape.js JSON Exporter
 *
 * Produces the Cytoscape elements format:
 * { elements: { nodes: [...], edges: [...] } }
 *
 * Groups are represented as Cytoscape compound nodes (parent field).
 */

import { DatroIR, IRNode, IREdge, IRGroup } from "../ir/types";

// ── Cytoscape Types ───────────────────────────────────────────────────────────

interface CyNode {
  data: {
    id: string;
    label: string;
    type: string;
    parent?: string;
    [key: string]: unknown;
  };
  classes?: string;
}

interface CyEdge {
  data: {
    id: string;
    source: string;
    target: string;
    kind: string;
    label?: string;
    weight: number;
    async: boolean;
    direction: string;
    [key: string]: unknown;
  };
  classes?: string;
}

interface CytoscapeGraph {
  elements: {
    nodes: CyNode[];
    edges: CyEdge[];
  };
  meta?: {
    id?: string;
    title?: string;
    version?: string;
    specVersion: string;
  };
  style?: unknown[];
  layout?: unknown;
}

// ── Exporter ──────────────────────────────────────────────────────────────────

export function exportCytoscape(ir: DatroIR): string {
  const cyNodes: CyNode[] = [];
  const cyEdges: CyEdge[] = [];

  // Build node → group map
  const nodeGroupMap = buildNodeGroupMap(ir);

  // Build group parent map (compound nodes)
  // Groups themselves become compound nodes in Cytoscape
  for (const group of ir.groups) {
    const groupNode: CyNode = {
      data: {
        id: `group__${group.id}`,
        label: group.label,
        type: "group",
        ...flattenAttrs(group.attrs),
      },
      classes: "datro-group",
    };
    cyNodes.push(groupNode);
  }

  // Nodes
  for (const node of ir.nodes) {
    const parentGroup = nodeGroupMap.get(node.id);
    const cyNode: CyNode = {
      data: {
        id: node.id,
        label: node.label,
        type: node.type,
        ...(parentGroup ? { parent: `group__${parentGroup}` } : {}),
        ...flattenAttrs(node.attrs),
      },
      classes: `datro-node datro-${node.type}`,
    };
    cyNodes.push(cyNode);
  }

  // Edges — bidirectional <-> becomes two edges with a shared pair-id
  let edgeIdx = 0;
  for (const edge of ir.edges) {
    const baseId = `e${edgeIdx++}`;
    const data = {
      id: baseId,
      source: edge.from,
      target: edge.to,
      kind: edge.kind,
      direction: edge.direction,
      weight: edge.weight,
      async: edge.async,
      ...(edge.label ? { label: edge.label } : {}),
      ...flattenAttrs(edge.attrs),
    };

    cyEdges.push({
      data,
      classes: `datro-edge datro-${edge.kind} ${edge.async ? "datro-async" : ""}`.trim(),
    });

    // For <-> add reverse edge
    if (edge.direction === "<->") {
      cyEdges.push({
        data: {
          ...data,
          id: `${baseId}_rev`,
          source: edge.to,
          target: edge.from,
        },
        classes: `datro-edge datro-${edge.kind} datro-reverse`,
      });
    }
  }

  const graph: CytoscapeGraph = {
    elements: {
      nodes: cyNodes,
      edges: cyEdges,
    },
    meta: ir.meta
      ? {
          id: ir.meta.id,
          title: ir.meta.title,
          version: ir.meta.version,
          specVersion: ir.specVersion,
        }
      : { specVersion: ir.specVersion },
    style: defaultCytoscapeStyle(),
    layout: { name: "dagre", rankDir: "LR" },
  };

  return JSON.stringify(graph, null, 2);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildNodeGroupMap(ir: DatroIR): Map<string, string> {
  const map = new Map<string, string>();

  // From node { group: X }
  for (const node of ir.nodes) {
    if (node.group) map.set(node.id, node.group);
  }

  // From group { members: [...] }
  for (const group of ir.groups) {
    for (const memberId of group.members) {
      if (ir.nodes.some(n => n.id === memberId)) {
        map.set(memberId, group.id);
      }
    }
  }

  return map;
}

function flattenAttrs(attrs: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(attrs)) {
    result[`attr_${k}`] = v;
  }
  return result;
}

// ── Default Visual Style ──────────────────────────────────────────────────────

function defaultCytoscapeStyle(): unknown[] {
  return [
    {
      selector: "node",
      style: {
        label: "data(label)",
        "font-family": "Helvetica, Arial, sans-serif",
        "font-size": "11px",
        "text-valign": "center",
        "text-halign": "center",
        "background-color": "#D0E8FF",
        "border-width": 1,
        "border-color": "#4488AA",
        padding: "8px",
      },
    },
    {
      selector: "node.datro-database",
      style: { "background-color": "#FFE8C0", shape: "barrel" },
    },
    {
      selector: "node.datro-queue",
      style: { "background-color": "#E8D0FF", shape: "roundrectangle" },
    },
    {
      selector: "node.datro-external",
      style: { "background-color": "#E0E0E0", "border-style": "dashed" },
    },
    {
      selector: "node.datro-gateway",
      style: { "background-color": "#FFD0D0", shape: "diamond" },
    },
    {
      selector: "node.datro-group",
      style: {
        "background-color": "#FAFAFA",
        "border-color": "#CCCCCC",
        "border-width": 2,
        "text-valign": "top",
        "font-size": "13px",
        "font-weight": "bold",
      },
    },
    {
      selector: "edge",
      style: {
        label: "data(label)",
        "font-size": "9px",
        "curve-style": "bezier",
        "target-arrow-shape": "triangle",
        "arrow-scale": 1.2,
        "line-color": "#888888",
        "target-arrow-color": "#888888",
      },
    },
    {
      selector: "edge.datro-async",
      style: { "line-style": "dashed" },
    },
    {
      selector: "edge[direction = \"--\"]",
      style: { "target-arrow-shape": "none" },
    },
    {
      selector: "edge[direction = \"<->\"]",
      style: {
        "source-arrow-shape": "triangle",
        "target-arrow-shape": "triangle",
      },
    },
  ];
}
