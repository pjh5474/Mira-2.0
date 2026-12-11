// Line-based citation of registered TEXT sources (contact notes now; emails and call transcripts later): the text counterpart of the
// Original Reader's page, block and range selections. It is pure and needs no container, because the registered bytes are already the
// text. A citation is the exact registered version (digest-checked by the caller) plus a 1-based line range of its normalized text.
// Normalization (UTF-8, CRLF and CR to LF) is the same as text staging, so the lines Think read are the lines cited.
// The excerpt is re-read on demand from the same version and range, and compared by digest with the text recorded at citation time.

/** The reader id recorded on the evidence reference (think_reader.reader). A change of normalization or range rules needs a new id. */
export const TEXT_READER_ID = "mira-text-lines-v1";
export const TEXT_SOURCE = /\.(txt|md)$/i;
export const TEXT_CITATION_LINES = 40;
const LIMITATION = "Text as written in the registered source. A note, message or transcript records what was reported to or by its author; it does not by itself verify the facts.";

export function sourceText(bytes: ArrayBuffer | Uint8Array): string | null {
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return null; }
  if (text.includes("\0") || !text.trim()) return null;
  return text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
}

const RANGE = /^(\d{1,6})(?:-(\d{1,6}))?$/;
export function parseLines(lines: string): { from: number; to: number } | null {
  const m = RANGE.exec(lines.trim());
  if (!m) return null;
  const from = Number(m[1]), to = Number(m[2] ?? m[1]);
  return from >= 1 && to >= from && to - from < TEXT_CITATION_LINES ? { from, to } : null;
}

/** The reading of one line range, in the Reader's reading shape (location, text, limitations). */
export function readLines(text: string, lines: string): { location: string; text: string; limitations: string } | { error: string } {
  const range = parseLines(lines);
  if (!range) return { error: `lines must be N or N-M (1-based, at most ${TEXT_CITATION_LINES} lines)` };
  const all = text.split("\n");
  if (range.to > all.length) return { error: `the source has ${all.length} lines` };
  const excerpt = all.slice(range.from - 1, range.to).join("\n");
  if (!excerpt.trim()) return { error: "the selected lines are empty" };
  return { location: range.from === range.to ? `line ${range.from}` : `lines ${range.from}-${range.to}`, text: excerpt, limitations: LIMITATION };
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
/**
 * The line range that contains a quoted passage, so the agent cites by quoting what it read rather than by counting lines. Exact match
 * first; then a whitespace-insensitive match within a window of lines. A quote found more than once is ambiguous: quote more.
 */
export function locateQuote(text: string, quote: string): { lines: string } | { error: "not_found" | "ambiguous" | "too_long" | "too_short" } {
  const q = quote.replace(/\r\n?/g, "\n").trim();
  if (squash(q).length < 8) return { error: "too_short" };
  const all = text.split("\n");
  const lineAt = (offset: number) => text.slice(0, offset).split("\n").length;
  const exact: number[] = [];
  for (let i = text.indexOf(q); i >= 0 && exact.length < 2; i = text.indexOf(q, i + 1)) exact.push(i);
  let found: { from: number; to: number }[] = exact.map((i) => ({ from: lineAt(i), to: lineAt(i + q.length - 1) }));
  if (!found.length) {
    const target = squash(q);
    for (let from = 0; from < all.length && found.length < 2; from++) {
      let acc = "";
      for (let to = from; to < all.length && to - from < TEXT_CITATION_LINES; to++) {
        acc = squash(acc + " " + all[to]);
        if (acc.includes(target)) {
          // The narrowest window starting here; skip windows that merely extend an earlier match.
          if (!found.some((f) => f.from <= from + 1 && f.to >= to + 1) && !squash(all.slice(from + 1, to + 1).join(" ")).includes(target)) found.push({ from: from + 1, to: to + 1 });
          break;
        }
        if (acc.length > target.length * 4 + 400) break;
      }
    }
  }
  if (!found.length) return { error: "not_found" };
  if (found.length > 1) return { error: "ambiguous" };
  const f = found[0]!;
  if (f.to - f.from >= TEXT_CITATION_LINES) return { error: "too_long" };
  return { lines: f.from === f.to ? String(f.from) : `${f.from}-${f.to}` };
}
