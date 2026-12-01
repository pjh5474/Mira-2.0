import { z } from "zod";

export const ORIGINAL_FILE_BYTES = 8 * 1024 * 1024;
export const ORIGINAL_READS_PER_TURN = 12;
export const ORIGINAL_INIT_MS = 30000;
export const ORIGINAL_PROCESS_MS = 8000;
export const ORIGINAL_OUTPUT_BYTES = 6500;
export const originalKind = (name: string) => /\.(pdf|docx|xlsx)$/i.exec(name)?.[1]?.toLowerCase() as "pdf" | "docx" | "xlsx" | undefined;

const positive = z.number().int().min(1);
export const ReadDocumentInput = z.strictObject({
  source: z.string().regex(/^document-[0-9]{2}$/),
  page: positive.max(2000).optional(),
  block: positive.max(10000).optional(),
  table: positive.max(100).optional(),
  sheet: z.string().min(1).max(31).optional(),
  range: z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,6}(:[A-Z]{1,3}[1-9][0-9]{0,6})?$/).optional()
});
export type ReadDocumentInput = z.infer<typeof ReadDocumentInput>;

export const Reading = z.strictObject({
  location: z.string().max(180),
  text: z.string().max(5000),
  limitations: z.string().max(600),
  truncated: z.boolean(),
  cells: z.array(z.strictObject({
    cell: z.string(), type: z.string(), value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
    formula: z.string().optional(), cached: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional()
  })).optional()
});
export type Reading = z.infer<typeof Reading>;
export type DocumentReadRequest = {
  caseId: string; runId: string; sourceName: string; sha256: string; deadlineAt: number; ordinal: number; input: ReadDocumentInput;
  productionProposalId?: string;
};
export type DocumentReadResult = Reading & { initializationMs: number; stagingMs: number; processingMs: number };
/**
 * What the reader reports for one booked Think selection. `executed: false` is a refusal the reader confirms before its first side
 * effect (lease write, container start, staging or parser), so the selection did not run. Every other result, including a failure,
 * counts as executed. A thrown or unanswered call is not an outcome: its execution state is unknown.
 */
export type TurnReadOutcome =
  | { executed: false; refusal: "reader_closed" | "deadline" | "reader_busy" | "reader_refused"; detail?: string }
  | { executed: true; reading: DocumentReadResult }
  | { executed: true; error: string; readerClosed: boolean };

/** Surface excerpt limits and normalize typed cell display from the pinned reader. */
export function normalizeDocumentReading(reading: Reading): Reading {
  if (reading.location === "DOCX body outline") {
    return {
      ...reading,
      truncated: true,
      limitations: `${reading.limitations} Outline only. Paragraph previews contain at most the first 100 characters. To check wording, select a body block or numbered table. Verify visual layout on a rendered page.`
    };
  }
  if (!reading.cells?.some((cell) => cell.formula?.startsWith("==") || cell.value === null && cell.type !== "blank" && cell.type !== "formula")) {
    return reading;
  }
  const cells = reading.cells.map((cell) => {
    if (cell.type === "formula") return { ...cell, formula: cell.formula?.replace(/^==+/, "=") };
    return cell.value === null ? { ...cell, type: "blank" } : cell;
  });
  const display = (value: (typeof cells)[number]["value"] | undefined) =>
    value == null ? "None" : typeof value === "boolean" ? value ? "True" : "False" : String(value);
  const text = cells.map(({ cell, type, value, formula, cached }) => formula === undefined
    ? `${cell} [${type}]: ${display(value)}`
    : `${cell} [formula]: ${formula} | stored result: ${display(cached)}`).join("\n");
  return { ...reading, cells, text };
}

export function readerSelection(kind: NonNullable<ReturnType<typeof originalKind>>, input: ReadDocumentInput) {
  if (kind === "pdf" && !input.block && !input.sheet && !input.range && (!input.table || input.page)) return;
  if (kind === "docx" && !input.page && !input.sheet && !input.range && !(input.block && input.table)) return;
  if (kind === "xlsx" && !input.page && !input.block && !input.table && (!input.range || input.sheet)) return;
  throw new Error("selection is not valid for this document format");
}
