/**
 * WCAG 2.1 Colour Contrast Utilities
 *
 * Addresses Mermaid gap N — accessibility/contrast not enforced.
 *
 * References:
 *   https://www.w3.org/TR/WCAG21/#dfn-relative-luminance
 *   https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio
 */

// ── Relative Luminance ────────────────────────────────────────────────────────

/**
 * Convert a sRGB 0-255 channel to linear light.
 */
function toLinear(channel8bit: number): number {
  const c = channel8bit / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Relative luminance of a colour (0 = black, 1 = white).
 * Accepts #RGB, #RRGGBB, or #RRGGBBAA (alpha ignored for luminance).
 *
 * Returns null if the hex string is invalid.
 */
export function relativeLuminance(hex: string): number | null {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;

  let r8: number, g8: number, b8: number;

  if (clean.length === 3) {
    r8 = parseInt(clean[0] + clean[0], 16);
    g8 = parseInt(clean[1] + clean[1], 16);
    b8 = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length === 6 || clean.length === 8) {
    r8 = parseInt(clean.slice(0, 2), 16);
    g8 = parseInt(clean.slice(2, 4), 16);
    b8 = parseInt(clean.slice(4, 6), 16);
  } else {
    return null;
  }

  if (isNaN(r8) || isNaN(g8) || isNaN(b8)) return null;

  return 0.2126 * toLinear(r8) + 0.7152 * toLinear(g8) + 0.0722 * toLinear(b8);
}

/**
 * WCAG contrast ratio between two colours (always ≥ 1.0).
 * Returns null if either hex string is invalid.
 */
export function contrastRatio(hex1: string, hex2: string): number | null {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  if (l1 === null || l2 === null) return null;
  const lighter = Math.max(l1, l2);
  const darker  = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

// ── WCAG level checks ─────────────────────────────────────────────────────────

/** WCAG AA: 4.5:1 normal text, 3.0:1 large text */
export const WCAG_AA_NORMAL = 4.5;
export const WCAG_AA_LARGE  = 3.0;

/** WCAG AAA: 7.0:1 normal text, 4.5:1 large text */
export const WCAG_AAA_NORMAL = 7.0;
export const WCAG_AAA_LARGE  = 4.5;

export type WCAGLevel = "AA" | "AAA";

/**
 * Check whether two colours meet the given WCAG level for normal text.
 */
export function meetsContrast(fg: string, bg: string, level: WCAGLevel): boolean {
  const ratio = contrastRatio(fg, bg);
  if (ratio === null) return false;
  return level === "AA"
    ? ratio >= WCAG_AA_NORMAL
    : ratio >= WCAG_AAA_NORMAL;
}

/**
 * Determine the best foreground text colour (black or white)
 * to place over a given background colour for maximum contrast.
 */
export function bestForeground(bgHex: string): "#000000" | "#FFFFFF" {
  const l = relativeLuminance(bgHex) ?? 0;
  // White on dark, black on light
  const contrastWhite = (1 + 0.05) / (l + 0.05);
  const contrastBlack = (l + 0.05) / (0 + 0.05);
  return contrastWhite >= contrastBlack ? "#FFFFFF" : "#000000";
}
