// Reusable spreadsheet export (one capability, not one exporter per utility). Pure and Worker-safe: no filesystem, no container.
// Library: write-excel-file 4.1.1 (MIT, one dependency: fflate, MIT) via its `universal` entry (Blob output; works in Workers and Node).
// Safety: string cells are always written as TEXT (never evaluated); a formula exists only when a caller passes `formula` explicitly.
import writeXlsxFile from "write-excel-file/universal";
import type { SheetData } from "write-excel-file/universal";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export type Plain = string | number | boolean | Date | null | undefined;
export interface Styled {
  value?: Plain;
  /** Explicit spreadsheet formula such as "=SUM(A2:A9)". The only way a cell is evaluated. */
  formula?: string;
  bold?: boolean;
  wrap?: boolean;
  fill?: string;   // "#RRGGBB"
  color?: string;  // "#RRGGBB"
  format?: string; // number/date format
}
export type CellValue = Plain | Styled;

export interface ColumnSpec { header: string; width?: number }
export interface SheetSpec {
  name: string;
  /** Optional bold title row and a wrapped note row above the table. */
  title?: string;
  note?: string;
  columns: ColumnSpec[];
  rows: CellValue[][];
  /** Freeze the title/note/header rows (default true). */
  freezeHeader?: boolean;
  /** Excel AutoFilter on the header row over the data rows (write-excel-file has none: added to the sheet XML after writing). */
  autoFilter?: boolean;
}

/** A workbook too large to build within the Worker's ceilings: the caller should ask for a narrower export (never a partial file). */
export class XlsxLimitError extends Error {}

const MAX_SHEETS = 20, MAX_ROWS = 20000, MAX_CELL_CHARS = 32000;
/** Aggregate ceilings checked BEFORE anything is allocated (Workers memory is 128 MB; the workbook is materialized, compressed and read back). */
const MAX_COLUMNS = 60, MAX_TOTAL_CELLS = 200_000, MAX_TOTAL_CHARS = 4_000_000;
const HEADER_FILL = "#E8EEF4";
const DATE_FORMAT = "yyyy-mm-dd";

/** Excel sheet names: at most 31 characters, none of : \ / ? * [ ], unique ignoring case, never empty. */
export function safeSheetName(name: string, used: Set<string>): string {
  let base = name.replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Sheet";
  let n = base, i = 2;
  while (used.has(n.toLowerCase())) { const suffix = ` (${i++})`; n = base.slice(0, 31 - suffix.length) + suffix; }
  used.add(n.toLowerCase());
  return n;
}

const clip = (s: string) => (s.length > MAX_CELL_CHARS ? s.slice(0, MAX_CELL_CHARS) + " …[truncated]" : s);

function cell(v: CellValue): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "object" && !(v instanceof Date)) {
    const base: Record<string, unknown> = {};
    if (v.bold) base.fontWeight = "bold";
    if (v.wrap) base.wrap = true;
    if (v.fill) base.backgroundColor = v.fill;
    if (v.color) base.textColor = v.color;
    if (v.format) base.format = v.format;
    if (v.formula !== undefined) return { ...base, type: "Formula", value: v.formula };
    const inner = v.value;
    if (inner === null || inner === undefined) return { ...base, value: "" };
    if (typeof inner === "string") return { ...base, value: clip(inner), type: String };
    if (inner instanceof Date) return { format: DATE_FORMAT, ...base, value: inner, type: Date };
    return { ...base, value: inner };
  }
  if (typeof v === "string") return { value: clip(v), type: String, ...(v.length > 40 || v.includes("\n") ? { wrap: true, alignVertical: "top" } : {}) };
  if (v instanceof Date) return { value: v, type: Date, format: DATE_FORMAT };
  return v;
}

/** Build a workbook. Throws on structural misuse (too many sheets/rows, ragged rows are padded, never silently dropped). */
export async function buildXlsx(sheets: SheetSpec[]): Promise<Uint8Array<ArrayBuffer>> {
  if (sheets.length === 0 || sheets.length > MAX_SHEETS) throw new Error(`workbook needs 1-${MAX_SHEETS} sheets`);
  let cells = 0, chars = 0;
  for (const s of sheets) {
    if (s.columns.length > MAX_COLUMNS) throw new XlsxLimitError(`sheet "${s.name}" exceeds ${MAX_COLUMNS} columns`);
    cells += Math.max(s.columns.length, 1) * (s.rows.length + 4);
    for (const r of s.rows) for (const v of r) { const x = typeof v === "object" && v !== null && !(v instanceof Date) ? v.value : v; if (typeof x === "string") chars += Math.min(x.length, MAX_CELL_CHARS); }
    if (cells > MAX_TOTAL_CELLS || chars > MAX_TOTAL_CHARS) throw new XlsxLimitError(`workbook exceeds the aggregate limit (${MAX_TOTAL_CELLS} cells, ${MAX_TOTAL_CHARS} characters)`);
  }
  const used = new Set<string>();
  const out = sheets.map((s) => {
    if (s.rows.length > MAX_ROWS) throw new XlsxLimitError(`sheet "${s.name}" exceeds ${MAX_ROWS} rows`);
    const width = s.columns.length;
    const pad = (r: unknown[]) => (r.length >= width ? r : [...r, ...Array(width - r.length).fill(null)]);
    const data: unknown[][] = [];
    if (s.title) data.push(pad([{ value: s.title, type: String, fontWeight: "bold", fontSize: 13 }]));
    if (s.note) data.push(pad([{ value: clip(s.note), type: String, wrap: true, alignVertical: "top", columnSpan: Math.max(1, width), height: 48 }]));
    if (s.title || s.note) data.push(pad([]));
    data.push(s.columns.map((c) => ({ value: c.header, type: String, fontWeight: "bold", backgroundColor: HEADER_FILL, wrap: true, alignVertical: "center" })));
    const headerRows = data.length;
    // Data cells are top-aligned so a row with wrapped text reads as one row (unwrapped cells would otherwise sit at the bottom).
    const top = (v: unknown) => (v === null || v === undefined || v === "" ? v : typeof v === "object" && !(v instanceof Date) ? { alignVertical: "top", ...(v as object) } : { value: v, alignVertical: "top" });
    for (const r of s.rows) data.push(pad(r.map((v) => top(cell(v)))));
    return {
      sheet: safeSheetName(s.name, used),
      data: data as SheetData,
      columns: s.columns.map((c) => ({ width: c.width ?? 18 })),
      ...(s.freezeHeader === false ? {} : { stickyRowsCount: headerRows })
    };
  });
  const blob = await writeXlsxFile(out).toBlob();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const filters = sheets.map((s, i) => (s.autoFilter && s.rows.length ? { index: i, name: out[i]!.sheet, ref: filterRef(headerRowOf(s), s.rows.length, s.columns.length) } : null)).filter((x) => !!x);
  return filters.length ? withAutoFilters(bytes, filters) : bytes;
}

const headerRowOf = (s: SheetSpec) => (s.title ? 1 : 0) + (s.note ? 1 : 0) + (s.title || s.note ? 1 : 0) + 1;
const colName = (n: number) => { let x = ""; for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) x = String.fromCharCode(65 + ((k - 1) % 26)) + x; return x; };
const filterRef = (header: number, rows: number, cols: number) => `A${header}:${colName(cols)}${header + rows}`;
const xmlEscape = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** Adds <autoFilter> to each sheet (right after </sheetData>, where the schema puts it) and Excel's hidden _FilterDatabase names. */
function withAutoFilters(bytes: Uint8Array<ArrayBuffer>, filters: { index: number; name: string; ref: string }[]): Uint8Array<ArrayBuffer> {
  const files = unzipSync(bytes);
  for (const f of filters) {
    const path = `xl/worksheets/sheet${f.index + 1}.xml`, xml = files[path] && strFromU8(files[path]);
    if (!xml || !xml.includes("</sheetData>")) throw new Error(`autoFilter: ${path} not found`);
    files[path] = strToU8(xml.replace("</sheetData>", `</sheetData><autoFilter ref="${f.ref}"/>`));
  }
  const wb = strFromU8(files["xl/workbook.xml"]!);
  const names = filters.map((f) => { const [a, b] = f.ref.split(":"); const abs = (c: string) => c.replace(/^([A-Z]+)(\d+)$/, "$$$1$$$2");
    return `<definedName name="_xlnm._FilterDatabase" localSheetId="${f.index}" hidden="1">'${xmlEscape(f.name.replace(/'/g, "''"))}'!${abs(a!)}:${abs(b!)}</definedName>`; }).join("");
  // One <definedNames> only (the library writes an empty <definedNames/>; a second element makes Excel refuse the file).
  files["xl/workbook.xml"] = strToU8(wb.includes("<definedNames/>") ? wb.replace("<definedNames/>", `<definedNames>${names}</definedNames>`)
    : wb.includes("<definedNames>") ? wb.replace("<definedNames>", `<definedNames>${names}`) : wb.replace("</sheets>", `</sheets><definedNames>${names}</definedNames>`));
  return zipSync(files, { level: 6 }) as Uint8Array<ArrayBuffer>;
}
