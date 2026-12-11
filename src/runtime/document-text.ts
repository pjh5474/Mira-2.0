/**
 * Large-document reading (2026-12-11): the full text of one authorized original as a line-tagged workspace file, so Think's native `read` and
 * `grep` give whole-document reading, multi-page reading and in-document search with locations. Every line carries its location: `[p.N]` is
 * the PDF page (the readDocument page number) and `[b.N]` the DOCX body block (the readDocument block number). The text is derived from the
 * exact registered version (its digest is checked by the caller before conversion) and is a navigation and reading aid: a material claim is
 * confirmed and cited with a bounded readDocument selection, which carries the evidence reference.
 *
 * PDF: the platform's document conversion (Workers AI toMarkdown, text layer only; no OCR). DOCX: the Worker's own body reader
 * (docxBodyBlocks), numbered exactly like the original Reader. XLSX is not converted: spreadsheets are read by sheet and range.
 */
import { docxBodyBlocks, docxParts } from "../product/docx-text";

export type DocumentText = {
  kind: "pdf" | "docx";
  /** The workspace file content: a header, then one tagged line per text line. */
  text: string;
  units: number;
  unit: "page" | "block";
  outline: { at: string; level: number; title: string }[];
  /** Pages (PDF) with no text layer: they were not read and must be named as not covered. */
  emptyUnits: number[];
  notes: string[];
};

const OUTLINE_MAX = 400;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const NUMBERED = /^(?:section\s+)?(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+(\S.{1,110})$/i;

export async function documentText(ai: Ai, name: string, bytes: Uint8Array, header: { alias: string; versionId?: string; sha256: string }): Promise<DocumentText | { error: string }> {
  const kind = /\.pdf$/i.test(name) ? "pdf" : /\.docx$/i.test(name) ? "docx" : null;
  if (!kind) return { error: "Full-text extraction supports PDF and DOCX. Read spreadsheets with readDocument (sheet and range)." };
  const body = kind === "pdf" ? await pdfLines(ai, name, bytes) : await docxLines(bytes);
  if ("error" in body) return body;
  const covered = body.units - body.emptyUnits.length;
  const head = [
    `# Full text of ${header.alias}: ${name}${header.versionId ? ` (version ${header.versionId})` : ""}, sha256 ${header.sha256}`,
    `# ${kind === "pdf" ? `${body.units} PDF pages; every line is tagged [p.N] with its page` : `${body.units} body blocks; every line is tagged [b.N] with its readDocument block number`}.`,
    `# Coverage: ${kind === "pdf" ? `text layer of ${covered} of ${body.units} pages` : `all ${body.units} body blocks`}${body.emptyUnits.length ? `; pages without a text layer (not read, no OCR): ${body.emptyUnits.join(", ")}` : ""}.${body.notes.length ? ` ${body.notes.join(" ")}` : ""}`,
    "# Derived text for finding and reading. Confirm a material claim with readDocument at the tagged page or block to cite it with an evidence reference.",
    ""
  ];
  return { kind, text: [...head, ...body.lines].join("\n") + "\n", units: body.units, unit: kind === "pdf" ? "page" : "block", outline: body.outline, emptyUnits: body.emptyUnits, notes: body.notes };
}

type Lines = { lines: string[]; units: number; outline: DocumentText["outline"]; emptyUnits: number[]; notes: string[] };

async function pdfLines(ai: Ai, name: string, bytes: Uint8Array): Promise<Lines | { error: string }> {
  let markdown: string;
  try {
    const r = await ai.toMarkdown({ name, blob: new Blob([bytes.slice()], { type: "application/pdf" }) });
    if (r.format === "error") return { error: `The PDF could not be converted: ${r.error.slice(0, 200)}` };
    markdown = r.data;
  } catch (e) {
    return { error: `The PDF conversion is unavailable: ${(e as Error).message.slice(0, 160)}` };
  }
  const contents = markdown.indexOf("\n## Contents\n");
  const pages = (contents >= 0 ? markdown.slice(contents + 13) : markdown).split(/^### Page (\d+)\s*$/m);
  const lines: string[] = [], outline: DocumentText["outline"] = [], emptyUnits: number[] = [];
  let units = 0;
  for (let i = 1; i < pages.length; i += 2) {
    const page = Number(pages[i]);
    units = Math.max(units, page);
    const text = (pages[i + 1] ?? "").split("\n").map((l) => l.trimEnd()).filter((l) => l.trim());
    if (!text.length) { emptyUnits.push(page); continue; }
    for (const line of text) {
      lines.push(`[p.${page}] ${line}`);
      const md = /^(#{1,4})\s+(.+)$/.exec(line), num = md ? null : NUMBERED.exec(line.trim());
      if (md) outline.push({ at: `p.${page}`, level: md[1]!.length, title: clip(md[2]!.trim(), 120) });
      else if (num && line.trim().length <= 120 && !/[.;:]$/.test(line.trim())) outline.push({ at: `p.${page}`, level: num[1]!.split(".").length, title: clip(line.trim(), 120) });
    }
  }
  if (!units) return { error: "The PDF has no readable pages (no text layer; OCR is unavailable)." };
  return { lines, units, outline, emptyUnits, notes: [] };
}

async function docxLines(bytes: Uint8Array): Promise<Lines | { error: string }> {
  const inspection = await docxParts(bytes);
  if (!inspection?.body) return { error: "The DOCX body could not be read." };
  const blocks = docxBodyBlocks(inspection.body.xml, inspection.body.styles);
  const lines: string[] = [], outline: DocumentText["outline"] = [];
  let tables = 0;
  for (const b of blocks) {
    if (b.kind === "table") {
      lines.push(`[b.${b.n}] [readDocument table ${++tables}: ${b.rows?.length ?? 0} rows]`);
      for (const row of b.rows ?? []) lines.push(`[b.${b.n}] | ${row.join(" | ")} |`);
      continue;
    }
    for (const line of b.text.split("\n").filter((l) => l.trim())) lines.push(`[b.${b.n}]${b.heading !== undefined ? ` ${"#".repeat(Math.max(1, b.heading))}` : ""} ${line}`);
    const first = b.text.split("\n")[0]?.trim() ?? "";
    if (first && (b.heading !== undefined || (NUMBERED.test(first) && first.length <= 120))) outline.push({ at: `b.${b.n}`, level: b.heading ?? first.split(" ")[0]!.split(".").length, title: clip(first, 120) });
  }
  const notes = inspection.complete ? [] : [`Some parts were not inspected: ${inspection.skipped.map((s) => `${s.name} (${s.reason})`).join("; ").slice(0, 300)}.`];
  notes.push("Headers, footers and footnotes are not in the body text.");
  return { lines, units: blocks.length, outline, emptyUnits: [], notes };
}

/** The outline returned to the model: complete up to OUTLINE_MAX entries, and says so when it is not. */
export function outlineView(t: DocumentText) {
  return { entries: t.outline.slice(0, OUTLINE_MAX).map((o) => `${o.at} ${"  ".repeat(Math.max(0, o.level - 1))}${o.title}`), total: t.outline.length,
    complete: t.outline.length <= OUTLINE_MAX };
}
