/**
 * src/markdown/index.ts
 *
 * Markdown integration barrel.
 *
 * Exports:
 *  - extractDatroBlocks      pure extractor (no rendering)
 *  - remarkDatro             remark plugin
 *  - datroMarkdownItPlugin   markdown-it plugin
 *  - renderMarkdownFile      high-level file processor
 */

export { extractDatroBlocks } from "./extract";
export type { DatroBlock } from "./extract";

export { remarkDatro } from "./remark-plugin";
export type { RemarkDatroOptions } from "./remark-plugin";

export { datroMarkdownItPlugin } from "./markdown-it-plugin";
export type { MarkdownItDatroOptions } from "./markdown-it-plugin";

export { renderMarkdownFile, checkMarkdownFile } from "./pipeline";
export type { MarkdownRenderOptions, MarkdownRenderResult } from "./pipeline";
