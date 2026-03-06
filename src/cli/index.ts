#!/usr/bin/env node
/**
 * Datro CLI
 *
 * datro validate <file>
 * datro fmt      <file> [--write]
 * datro export   <file> --to <dot|cytoscape|json>  [--out <path>]
 * datro render   <file> --out <path.svg|path.png>
 * datro md render <file.md> [--out-dir <dir>] [--format svg|png]
 * datro md check  <file.md>
 */

import * as fs   from "fs";
import * as path from "path";
import { Command } from "commander";
import { parse }            from "../parser";
import { validate }         from "../validator";
import { format }           from "../formatter";
import { exportDot, exportCytoscape, exportJsonIR, renderToFile, isGraphvizAvailable } from "../exporter";
import { Diagnostic, DatroIR } from "../ir/types";
import { renderMarkdownFile, checkMarkdownFile } from "../markdown/pipeline";

const pkg = require("../../package.json");

// ── Helpers ───────────────────────────────────────────────────────────────────

function readSource(filePath: string): string {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    die(`File not found: ${abs}`);
  }
  return fs.readFileSync(abs, "utf8");
}

function die(msg: string, code = 1): never {
  console.error(`\x1b[31merror:\x1b[0m ${msg}`);
  process.exit(code);
}

function printDiagnostics(diags: Diagnostic[], filePath: string): void {
  for (const d of diags) {
    const prefix = d.severity === "error"
      ? "\x1b[31m[E]\x1b[0m"
      : d.severity === "warn"
      ? "\x1b[33m[W]\x1b[0m"
      : "\x1b[36m[I]\x1b[0m";

    const loc = d.location
      ? `\x1b[2m${filePath}:${d.location.line}:${d.location.col}\x1b[0m `
      : `\x1b[2m${filePath}\x1b[0m `;

    console.error(`${prefix} ${loc}\x1b[90m${d.code}\x1b[0m ${d.message}`);
  }
}

function parseAndCheck(filePath: string): DatroIR {
  const source = readSource(filePath);
  const result = parse(source);

  if (result.diagnostics.length > 0) {
    printDiagnostics(result.diagnostics, filePath);
  }

  if (!result.ok || !result.ir) {
    die(`Parse failed: ${filePath}`);
  }

  return result.ir;
}

// ── CLI Setup ─────────────────────────────────────────────────────────────────

const program = new Command();

program
  .name("datro")
  .description("Datro CLI — graph description language toolchain")
  .version(pkg.version ?? "0.1.0");

// ── validate ──────────────────────────────────────────────────────────────────

program
  .command("validate <file>")
  .description("Parse and validate a .dtro file")
  .option("--json", "Output diagnostics as JSON (for CI/tooling)")
  .option("--no-info", "Suppress info-level diagnostics")
  .action((file: string, opts: { json?: boolean; info?: boolean }) => {
    const source = readSource(file);
    const parseResult = parse(source);

    if (!parseResult.ok || !parseResult.ir) {
      if (opts.json) {
        console.log(JSON.stringify({ ok: false, diagnostics: parseResult.diagnostics }, null, 2));
      } else {
        printDiagnostics(parseResult.diagnostics, file);
      }
      process.exit(1);
    }

    const validResult = validate(parseResult.ir);
    let allDiags = [...parseResult.diagnostics, ...validResult.diagnostics];

    if (opts.info === false) {
      allDiags = allDiags.filter(d => d.severity !== "info");
    }

    if (opts.json) {
      const hasError = allDiags.some(d => d.severity === "error");
      console.log(JSON.stringify({
        ok: !hasError,
        file,
        stats: {
          nodes:       parseResult.ir.nodes.length,
          edges:       parseResult.ir.edges.length,
          groups:      parseResult.ir.groups.length,
          constraints: parseResult.ir.constraints.length,
        },
        diagnostics: allDiags,
      }, null, 2));
      process.exit(hasError ? 1 : 0);
    }

    if (allDiags.length > 0) {
      printDiagnostics(allDiags, file);
    }

    const errors = allDiags.filter(d => d.severity === "error");
    const warns  = allDiags.filter(d => d.severity === "warn");
    const infos  = allDiags.filter(d => d.severity === "info");

    const ir = parseResult.ir;
    console.log(`\x1b[32m✓\x1b[0m ${file}`);
    console.log(`  nodes=${ir.nodes.length}  edges=${ir.edges.length}  groups=${ir.groups.length}  constraints=${ir.constraints.length}`);

    if (errors.length || warns.length || infos.length) {
      console.log(`  errors=${errors.length}  warnings=${warns.length}  info=${infos.length}`);
    }

    process.exit(errors.length > 0 ? 1 : 0);
  });

// ── fmt ───────────────────────────────────────────────────────────────────────

program
  .command("fmt <file>")
  .description("Print or write the canonical form of a .dtro file")
  .option("--write", "Overwrite the file in-place with canonical form")
  .option("--check", "Exit non-zero if file is not already canonical (for CI)")
  .action((file: string, opts: { write?: boolean; check?: boolean }) => {
    const ir = parseAndCheck(file);
    const canonical = format(ir);

    if (opts.write) {
      fs.writeFileSync(path.resolve(file), canonical, "utf8");
      console.log(`\x1b[32m✓\x1b[0m Formatted: ${file}`);
      return;
    }

    if (opts.check) {
      const original = readSource(file);
      if (original === canonical) {
        console.log(`\x1b[32m✓\x1b[0m Already canonical: ${file}`);
        process.exit(0);
      } else {
        console.error(`\x1b[31m✗\x1b[0m Not canonical: ${file} (run 'datro fmt --write' to fix)`);
        process.exit(1);
      }
    }

    // Default: print to stdout
    process.stdout.write(canonical);
  });

// ── export ────────────────────────────────────────────────────────────────────

program
  .command("export <file>")
  .description("Export a .dtro file to another format")
  .requiredOption("--to <format>", "Target format: dot | cytoscape | json")
  .option("--out <path>",          "Write output to file instead of stdout")
  .action((file: string, opts: { to: string; out?: string }) => {
    const ir = parseAndCheck(file);

    let output: string;
    switch (opts.to) {
      case "dot":
        output = exportDot(ir);
        break;
      case "cytoscape":
        output = exportCytoscape(ir);
        break;
      case "json":
        output = exportJsonIR(ir);
        break;
      default:
        die(`Unknown export target: '${opts.to}'. Valid: dot, cytoscape, json`);
    }

    if (opts.out) {
      fs.writeFileSync(path.resolve(opts.out), output, "utf8");
      console.log(`\x1b[32m✓\x1b[0m Exported to: ${opts.out}`);
    } else {
      process.stdout.write(output);
    }
  });

// ── render ────────────────────────────────────────────────────────────────────

program
  .command("render <file>")
  .description("Render a .dtro file to SVG or PNG (requires Graphviz)")
  .requiredOption("--out <path>", "Output file path (.svg or .png)")
  .action((file: string, opts: { out: string }) => {
    const outPath = path.resolve(opts.out);
    const ext     = path.extname(outPath).toLowerCase();

    if (ext !== ".svg" && ext !== ".png") {
      die(`Output must be .svg or .png, got: ${ext}`);
    }

    if (!isGraphvizAvailable()) {
      die("Graphviz 'dot' binary not found. Install from https://graphviz.org/download/");
    }

    const ir = parseAndCheck(file);
    const fmt = ext === ".png" ? "png" : "svg";

    const result = renderToFile(ir, outPath, fmt);

    if (!result.ok) {
      die(result.error ?? "Render failed");
    }

    console.log(`\x1b[32m✓\x1b[0m Rendered: ${outPath}`);
  });

// ── md ────────────────────────────────────────────────────────────────────────

const md = program
  .command("md")
  .description("Process Datro code blocks embedded in Markdown files");

md.command("render <file>")
  .description("Parse, validate, and render all Datro blocks in a .md file to SVG/PNG")
  .option("--out-dir <dir>",   "Directory for rendered output files (default: same dir as input)")
  .option("--format <format>", "Output format: svg | png (default: svg)")
  .option("--no-fail",         "Continue even when blocks have validation errors")
  .action((file: string, opts: { outDir?: string; format?: string; fail?: boolean }) => {
    if (!fs.existsSync(path.resolve(file))) {
      die(`File not found: ${file}`);
    }
    const fmt = (opts.format ?? "svg") as "svg" | "png";
    if (fmt !== "svg" && fmt !== "png") {
      die(`Invalid format: '${opts.format}'. Valid: svg, png`);
    }

    const result = renderMarkdownFile(file, {
      outDir:      opts.outDir,
      format:      fmt,
      failOnError: opts.fail !== false,
    });

    console.log(`\x1b[2m${file}\x1b[0m — ${result.totalBlocks} block(s)`);
    for (const br of result.blocks) {
      const errors = br.diagnostics.filter(d => d.severity === "error");
      if (!br.ok) {
        console.error(`  \x1b[31m✗\x1b[0m block at line ${br.block.startLine + 1}`);
        for (const e of errors) {
          console.error(`      ${e.code}: ${e.message}`);
        }
      } else {
        const out = br.outputPath ? ` → ${path.relative(process.cwd(), br.outputPath)}` : " (no render — Graphviz unavailable)";
        console.log(`  \x1b[32m✓\x1b[0m block at line ${br.block.startLine + 1}${out}`);
      }
    }

    if (!result.ok) {
      die(`${result.errorBlocks} block(s) had errors`, 1);
    }
  });

md.command("check <file>")
  .description("Validate all Datro blocks in a .md file (no rendering)")
  .option("--json",    "Output results as JSON")
  .option("--no-fail", "Exit 0 even when blocks have errors")
  .action((file: string, opts: { json?: boolean; fail?: boolean }) => {
    if (!fs.existsSync(path.resolve(file))) {
      die(`File not found: ${file}`);
    }

    const result = checkMarkdownFile(file, { failOnError: opts.fail !== false });

    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
      process.exit(result.ok ? 0 : 1);
    }

    console.log(`\x1b[2m${file}\x1b[0m — ${result.totalBlocks} block(s)`);
    for (const br of result.blocks) {
      const errors = br.diagnostics.filter(d => d.severity === "error");
      const warns  = br.diagnostics.filter(d => d.severity === "warn");
      if (!br.ok) {
        console.error(`  \x1b[31m✗\x1b[0m block at line ${br.block.startLine + 1} (${errors.length} error(s))`);
        for (const e of errors) {
          console.error(`      ${e.code}: ${e.message}`);
        }
      } else {
        console.log(`  \x1b[32m✓\x1b[0m block at line ${br.block.startLine + 1}${warns.length > 0 ? ` (${warns.length} warning(s))` : ""}`);
      }
    }

    process.exit(result.ok ? 0 : 1);
  });

// ── Parse ─────────────────────────────────────────────────────────────────────

program.parse(process.argv);
