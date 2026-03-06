/**
 * Datro Import Resolver
 *
 * Addresses Mermaid gap B (no modularity/reuse) and H (readability at scale).
 *
 * Given a parsed IR that may contain `import` declarations, the resolver:
 *   1. Reads each imported file using an injected FileReader (testable)
 *   2. Parses and recursively resolves nested imports
 *   3. Merges the imported nodes/groups into the parent IR
 *   4. Applies namespace prefixes when `as alias` is used
 *   5. Filters to only exposed IDs when `expose [...]` is given
 *   6. Detects circular imports (E602) and missing files (E603)
 *   7. Detects ID collisions after merge (E601)
 *
 * Error codes:
 *   E600 — Malformed import declaration
 *   E601 — Duplicate ID after import merge
 *   E602 — Circular import detected
 *   E603 — Import file not found
 *   E604 — Import file failed to parse
 */

import * as nodePath from "path";
import { DatroIR, IRNode, IRGroup, IRImport, Diagnostic } from "../ir/types";
import { parse } from "../parser";

// ── Public types ─────────────────────────────────────────────────────────────

/**
 * Injectable file reader — decouples resolver from fs for testability.
 * Returns file contents as string, or null if the file does not exist.
 */
export type FileReader = (absolutePath: string) => string | null;

export interface ResolveResult {
  ir: DatroIR;
  diagnostics: Diagnostic[];
  ok: boolean;
}

// ── Default fs-backed reader ──────────────────────────────────────────────────

import * as fs from "fs";

export const fsFileReader: FileReader = (p: string): string | null => {
  try {
    return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
  } catch {
    return null;
  }
};

// ── Limits ────────────────────────────────────────────────────────────────────

const MAX_IMPORT_DEPTH = 10;

// ── Public API ────────────────────────────────────────────────────────────────

export function resolve(
  ir: DatroIR,
  basePath: string,
  readFile: FileReader = fsFileReader,
): ResolveResult {
  const diags: Diagnostic[] = [];
  const merged = resolveRecursive(ir, nodePath.resolve(basePath), readFile, new Set(), 0, diags);
  return {
    ir: merged,
    diagnostics: diags,
    ok: !diags.some(d => d.severity === "error"),
  };
}

// ── Internal recursive resolver ───────────────────────────────────────────────

function resolveRecursive(
  ir: DatroIR,
  baseDir: string,
  readFile: FileReader,
  visitedPaths: Set<string>,
  depth: number,
  diags: Diagnostic[],
): DatroIR {
  if (ir.imports.length === 0) return ir;

  // Collect all existing IDs before merge
  const existingNodeIds  = new Set(ir.nodes.map(n => n.id));
  const existingGroupIds = new Set(ir.groups.map(g => g.id));

  // Result IR starts as a shallow copy; we'll push imported nodes/groups into it
  const result: DatroIR = {
    ...ir,
    nodes:  [...ir.nodes],
    groups: [...ir.groups],
    imports: [],  // imports are consumed — resolved IR has no pending imports
  };

  for (const imp of ir.imports) {
    processImport(
      imp, baseDir, readFile, visitedPaths, depth,
      result, existingNodeIds, existingGroupIds, diags,
    );
  }

  return result;
}

function processImport(
  imp: IRImport,
  baseDir: string,
  readFile: FileReader,
  visitedPaths: Set<string>,
  depth: number,
  result: DatroIR,
  existingNodeIds: Set<string>,
  existingGroupIds: Set<string>,
  diags: Diagnostic[],
): void {
  if (depth >= MAX_IMPORT_DEPTH) {
    diags.push({ code: "E602", severity: "error", message: `Import depth limit reached (${MAX_IMPORT_DEPTH}) — possible circular import` });
    return;
  }

  // Resolve path relative to the importing file's directory
  const absolutePath = nodePath.isAbsolute(imp.path)
    ? imp.path
    : nodePath.resolve(baseDir, imp.path);

  // Circular import detection
  if (visitedPaths.has(absolutePath)) {
    diags.push({ code: "E602", severity: "error", message: `Circular import detected: '${imp.path}' (${absolutePath})` });
    return;
  }

  // Read file
  const source = readFile(absolutePath);
  if (source === null) {
    diags.push({ code: "E603", severity: "error", message: `Import file not found: '${imp.path}' (resolved: ${absolutePath})` });
    return;
  }

  // Parse imported file
  const parseResult = parse(source);
  // Surface parse errors from imported file
  for (const d of parseResult.diagnostics) {
    diags.push({
      ...d,
      message: `[import '${imp.path}'] ${d.message}`,
    });
  }

  if (!parseResult.ir) {
    diags.push({ code: "E604", severity: "error", message: `Import file failed to parse: '${imp.path}'` });
    return;
  }

  // Recursively resolve the imported IR's own imports
  const newVisited = new Set(visitedPaths);
  newVisited.add(absolutePath);

  const importedBaseDir = nodePath.dirname(absolutePath);
  const resolvedImport = resolveRecursive(
    parseResult.ir, importedBaseDir, readFile, newVisited, depth + 1, diags,
  );

  // Determine which nodes/groups to bring in
  let nodesToMerge  = resolvedImport.nodes;
  let groupsToMerge = resolvedImport.groups;

  // Apply expose whitelist
  if (imp.expose && imp.expose.length > 0) {
    const allowed = new Set(imp.expose);
    nodesToMerge  = nodesToMerge.filter(n => allowed.has(n.id));
    groupsToMerge = groupsToMerge.filter(g => allowed.has(g.id));
  }

  // Apply alias namespace prefix
  if (imp.alias) {
    const prefix = imp.alias;
    nodesToMerge  = nodesToMerge.map(n  => ({ ...n,  id: `${prefix}.${n.id}`,  group: n.group  ? `${prefix}.${n.group}` : undefined }));
    groupsToMerge = groupsToMerge.map(g => ({ ...g,  id: `${prefix}.${g.id}`,  members: g.members.map(m => `${prefix}.${m}`) }));
  }

  // Merge — detect ID collisions
  for (const node of nodesToMerge) {
    if (existingNodeIds.has(node.id)) {
      diags.push({ code: "E601", severity: "error", message: `Import collision: node id '${node.id}' already exists (imported from '${imp.path}')` });
    } else {
      existingNodeIds.add(node.id);
      result.nodes.push(node);
    }
  }

  for (const group of groupsToMerge) {
    if (existingGroupIds.has(group.id)) {
      diags.push({ code: "E601", severity: "error", message: `Import collision: group id '${group.id}' already exists (imported from '${imp.path}')` });
    } else {
      existingGroupIds.add(group.id);
      result.groups.push(group);
    }
  }
}
