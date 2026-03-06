/**
 * Canonical JSON IR Exporter
 *
 * Dumps the full IR as a stable, deterministic JSON object.
 * Useful for tooling integration, debugging, and programmatic consumption.
 */

import { DatroIR } from "../ir/types";

export function exportJsonIR(ir: DatroIR): string {
  return JSON.stringify(ir, null, 2);
}
