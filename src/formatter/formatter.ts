/**
 * Datro Canonical Formatter
 *
 * fmt(ir) -> canonical .dtro string
 *
 * Rules (from SPEC §11):
 *   - Block order: meta → group → node → edge → constraint
 *   - Nodes sorted by id (lexicographic)
 *   - Edges sorted by (from, to, kind)
 *   - Groups sorted by id
 *   - Constraints sorted by id then rule
 *   - Field order within blocks is canonical (spec-defined)
 *   - 2-space indentation
 *   - One blank line between top-level blocks
 *   - Exactly one trailing newline
 *   - No comments, no BOM, LF line endings
 */

import {
  DatroIR, IRMeta, IRNode, IREdge, IRGroup, IRConstraint,
  AttrValue, AttrMap,
} from "../ir/types";

// ── Public API ────────────────────────────────────────────────────────────────

export function format(ir: DatroIR): string {
  const blocks: string[] = [];

  // Magic header
  blocks.push(`#!DATRO ${ir.specVersion}`);

  // Meta
  if (ir.meta) {
    blocks.push(formatMeta(ir.meta));
  }

  // Groups (sorted by id)
  const sortedGroups = [...ir.groups].sort((a, b) => a.id.localeCompare(b.id));
  for (const group of sortedGroups) {
    blocks.push(formatGroup(group));
  }

  // Nodes (sorted by id)
  const sortedNodes = [...ir.nodes].sort((a, b) => a.id.localeCompare(b.id));
  for (const node of sortedNodes) {
    blocks.push(formatNode(node));
  }

  // Edges (sorted by from, then to, then kind)
  const sortedEdges = [...ir.edges].sort((a, b) => {
    const byFrom = a.from.localeCompare(b.from);
    if (byFrom !== 0) return byFrom;
    const byTo = a.to.localeCompare(b.to);
    if (byTo !== 0) return byTo;
    return a.kind.localeCompare(b.kind);
  });
  for (const edge of sortedEdges) {
    blocks.push(formatEdge(edge));
  }

  // Constraints (sorted by id, then rule)
  const sortedConstraints = [...ir.constraints].sort((a, b) => {
    const idA = a.id ?? "";
    const idB = b.id ?? "";
    const byId = idA.localeCompare(idB);
    if (byId !== 0) return byId;
    return a.rule.localeCompare(b.rule);
  });
  for (const c of sortedConstraints) {
    blocks.push(formatConstraint(c));
  }

  // Join with blank line between blocks, one trailing newline
  return blocks.join("\n\n") + "\n";
}

// ── Indentation Helper ────────────────────────────────────────────────────────

function indent(lines: string[], level = 1): string[] {
  const pad = "  ".repeat(level);
  return lines.map(l => (l.trim() === "" ? "" : pad + l));
}

// ── Value Serialization ───────────────────────────────────────────────────────

function serializeValue(v: AttrValue): string {
  if (v === null) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") {
    // Use integer form when it is a whole number
    return Number.isInteger(v) ? String(v) : String(v);
  }
  if (typeof v === "string") return serializeString(v);
  if (Array.isArray(v)) {
    if (v.length === 0) return "[]";
    const items = v.map(serializeValue).join(", ");
    return `[${items}]`;
  }
  return "null";
}

function serializeString(s: string): string {
  // Escape special characters
  const escaped = s
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t")
    .replace(/\r/g, "\\r");
  return `"${escaped}"`;
}

// ── Attr Map Serialization ────────────────────────────────────────────────────

/**
 * Renders an attrs map. Keys are sorted alphabetically.
 * Returns an array of indented lines (without the outer block braces).
 */
function serializeAttrs(attrs: AttrMap): string[] {
  const keys = Object.keys(attrs).sort();
  return keys.map(k => `${k}: ${serializeValue(attrs[k])}`);
}

/**
 * Renders extra/unknown attrs that go after the known fields.
 * Filters out any keys already rendered by known-field logic.
 */
function extraAttrs(attrs: AttrMap, knownKeys: string[]): string[] {
  const known = new Set(knownKeys);
  const extras: AttrMap = {};
  for (const k of Object.keys(attrs)) {
    if (!known.has(k)) extras[k] = attrs[k];
  }
  return serializeAttrs(extras);
}

// ── Meta ──────────────────────────────────────────────────────────────────────

// Canonical field order for meta
const META_FIELD_ORDER = ["id", "title", "version", "description", "author", "tags", "created_at"];

function formatMeta(meta: IRMeta): string {
  const lines: string[] = [];

  if (meta.id !== undefined)          lines.push(`id: ${serializeString(meta.id)}`);
  if (meta.title !== undefined)        lines.push(`title: ${serializeString(meta.title)}`);
  if (meta.version !== undefined)      lines.push(`version: ${serializeString(meta.version)}`);
  if (meta.description !== undefined)  lines.push(`description: ${serializeString(meta.description)}`);
  if (meta.author !== undefined)       lines.push(`author: ${serializeString(meta.author)}`);

  if (meta.tags !== undefined && meta.tags.length > 0) {
    const tagList = meta.tags.map(serializeString).join(", ");
    lines.push(`tags: [${tagList}]`);
  }

  if (meta.createdAt !== undefined)    lines.push(`created_at: ${serializeString(meta.createdAt)}`);

  // Extra attrs alphabetically
  const extras = extraAttrs(meta.attrs, META_FIELD_ORDER);
  lines.push(...extras);

  return `meta {\n${indent(lines).join("\n")}\n}`;
}

// ── Node ──────────────────────────────────────────────────────────────────────

const NODE_FIELD_ORDER = ["label", "type", "group"];

function formatNode(node: IRNode): string {
  const lines: string[] = [];

  // label: omit if it equals the id (canonical: no redundancy)
  if (node.label !== node.id) {
    lines.push(`label: ${serializeString(node.label)}`);
  }

  // type: omit if unknown (canonical: no noise)
  if (node.type !== "unknown") {
    lines.push(`type: ${node.type}`);
  }

  if (node.group !== undefined) {
    lines.push(`group: ${node.group}`);
  }

  // attrs block (only if non-empty)
  const attrLines = serializeAttrs(node.attrs);
  if (attrLines.length > 0) {
    lines.push(`attrs {`);
    lines.push(...indent(attrLines));
    lines.push(`}`);
  }

  // extra node-level attrs alphabetically
  const extras = extraAttrs(node.attrs, NODE_FIELD_ORDER);
  // (already handled inside attrs block above — skip at top level)

  return `node ${node.id} {\n${indent(lines).join("\n")}\n}`;
}

// ── Edge ──────────────────────────────────────────────────────────────────────

const EDGE_FIELD_ORDER = ["kind", "label", "weight", "async"];

function formatEdge(edge: IREdge): string {
  const lines: string[] = [];

  if (edge.kind !== "unknown") {
    lines.push(`kind: ${edge.kind}`);
  }

  if (edge.label !== undefined) {
    lines.push(`label: ${serializeString(edge.label)}`);
  }

  // weight: omit if default 1.0
  if (edge.weight !== 1.0) {
    lines.push(`weight: ${edge.weight}`);
  }

  // async: omit if default false
  if (edge.async) {
    lines.push(`async: true`);
  }

  // extra attrs
  const attrLines = serializeAttrs(edge.attrs);
  if (attrLines.length > 0) {
    lines.push(...attrLines);
  }

  const header = `edge ${edge.from} ${edge.direction} ${edge.to}`;

  if (lines.length === 0) {
    // No body needed — but write empty block for consistency
    return `${header} {}`;
  }

  return `${header} {\n${indent(lines).join("\n")}\n}`;
}

// ── Group ─────────────────────────────────────────────────────────────────────

function formatGroup(group: IRGroup): string {
  const lines: string[] = [];

  if (group.label !== group.id) {
    lines.push(`label: ${serializeString(group.label)}`);
  }

  if (group.members.length > 0) {
    const memberList = group.members.map(m => m).join(", ");
    lines.push(`members: [${memberList}]`);
  }

  // Extra attrs
  const attrLines = serializeAttrs(group.attrs);
  lines.push(...attrLines);

  return `group ${group.id} {\n${indent(lines).join("\n")}\n}`;
}

// ── Constraint ────────────────────────────────────────────────────────────────

function formatConstraint(c: IRConstraint): string {
  const lines: string[] = [];

  if (c.id !== undefined) {
    lines.push(`id: ${serializeString(c.id)}`);
  }

  lines.push(`rule: ${serializeString(c.rule)}`);

  if (c.message !== undefined) {
    lines.push(`message: ${serializeString(c.message)}`);
  }

  // severity: omit if default 'error'
  if (c.severity !== "error") {
    lines.push(`severity: ${c.severity}`);
  }

  const attrLines = serializeAttrs(c.attrs);
  lines.push(...attrLines);

  return `constraint {\n${indent(lines).join("\n")}\n}`;
}
