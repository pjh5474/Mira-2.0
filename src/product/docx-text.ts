// The visible text of a DOCX's story parts, for the platform's required-content document check. Minimal ZIP reader: central directory,
// stored or deflated entries; nothing else. Never throws; returns null when the package or its main body cannot be read.
//
// Parts read: the main body (word/document.xml, which also contains its tables and text boxes), headers, footers, footnotes and endnotes.
// Within them only VISIBLE run text counts (PF-10): text in <w:t> of runs that are not hidden (<w:vanish/> directly, or inherited through
// the run's character style, its paragraph style or the document defaults; text whose visibility cannot be determined is left out and
// reported, see StyleVisibility), outside deleted or moved-from
// revisions (<w:del>, <w:moveFrom>), field instructions (<w:instrText>, <w:delInstrText>) and alternate-content fallbacks (<mc:Fallback>,
// which repeats a text box). Field results, inserted revisions and moved-to text are visible and count.
// Not read: comments, embedded objects, charts, images (no OCR) and anything outside the package's XML text runs.
//
// Bounded (PF-10): each part is limited before and while it is inflated (declared and actual expanded size), and so is the total expanded
// size; the inflation is streamed and stopped at the limit, so a small compressed part cannot expand without bound in Worker memory. A
// supported part that is too large, uses an unsupported compression method or cannot be inflated is SKIPPED and recorded, and the
// inspection is then incomplete: a value not found is "not found in the inspected parts", not absent. Text is concatenated per paragraph
// (runs split by formatting are joined); the check sees the document's text, not its layout or placement.
export type DocxPart = { part: "body" | "header" | "footer" | "footnotes" | "endnotes"; name: string; text: string };
export interface DocxInspection { parts: DocxPart[]; skipped: { name: string; reason: string }[]; complete: boolean; body?: { xml: string; styles: StyleVisibility } }

const PARTS: [RegExp, DocxPart["part"]][] = [[/^word\/document\.xml$/, "body"], [/^word\/header\d*\.xml$/, "header"], [/^word\/footer\d*\.xml$/, "footer"],
  [/^word\/footnotes\.xml$/, "footnotes"], [/^word\/endnotes\.xml$/, "endnotes"]];
export const DOCX_LIMITS = { compressedPart: 20 * 1024 * 1024, expandedPart: 8 * 1024 * 1024, expandedTotal: 24 * 1024 * 1024, entries: 5000 };

const HIDDEN = new Set(["w:del", "w:moveFrom", "w:instrText", "w:delInstrText", "w:delText", "mc:Fallback"]);
const ENTITY: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
const decode = (s: string) => s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|lt|gt|quot|apos|amp);/g, (_, e: string) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITY[e]!);
const off = (attrs: string) => /\bw:val\s*=\s*["'](false|0|off)["']/.test(attrs);
const valOf = (attrs: string) => /\bw:val\s*=\s*["']([^"']*)["']/.exec(attrs)?.[1] ?? null;

/**
 * PF-10: inherited visibility. Word hides a run when its effective `vanish` is on: direct run properties first, then its character style
 * (w:rStyle), then its paragraph style (w:pStyle), each following its `basedOn` chain, then the document defaults. A table style that
 * sets `vanish` anywhere (including conditional formatting) cannot be resolved by this reader: text in such a table is UNCERTAIN.
 * `unknown` means word/styles.xml exists but could not be read: then every run that uses any style is uncertain.
 * Uncertain text is never counted as present; its part is reported as not completely inspected.
 */
export interface StyleVisibility { hidden: Map<string, boolean>; basedOn: Map<string, string>; tableHides: Set<string>; defaultHidden: boolean; unknown: boolean }
export const NO_STYLES: StyleVisibility = { hidden: new Map(), basedOn: new Map(), tableHides: new Set(), defaultHidden: false, unknown: false };
export const UNKNOWN_STYLES: StyleVisibility = { ...NO_STYLES, unknown: true };

/** The supported visibility facts of word/styles.xml (direct `w:vanish` in each style's own run properties; table styles that use it). */
export function styleVisibility(xml: string): StyleVisibility {
  const v: StyleVisibility = { hidden: new Map(), basedOn: new Map(), tableHides: new Set(), defaultHidden: false, unknown: false };
  const defaults = /<w:rPrDefault\b[\s\S]*?<\/w:rPrDefault>/.exec(xml)?.[0] ?? "";
  const dv = /<w:vanish\b([^>]*)\/?>/.exec(defaults);
  v.defaultHidden = !!dv && !off(dv[1]!);
  for (const m of xml.matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
    const attrs = m[1]!, body = m[2]!;
    const id = /\bw:styleId\s*=\s*["']([^"']+)["']/.exec(attrs)?.[1];
    if (!id) continue;
    const type = /\bw:type\s*=\s*["']([^"']+)["']/.exec(attrs)?.[1];
    const based = /<w:basedOn\b([^>]*)\/?>/.exec(body);
    if (based) { const b = valOf(based[1]!); if (b) v.basedOn.set(id, b); }
    if (type === "table") { if (/<w:vanish\b/.test(body)) v.tableHides.add(id); continue; }
    // The style's own run properties (not those of table-style conditional blocks).
    const own = body.replace(/<w:tblStylePr\b[\s\S]*?<\/w:tblStylePr>/g, "");
    const rpr = /<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/.exec(own)?.[1];
    const vanish = rpr ? /<w:vanish\b([^>]*)\/?>/.exec(rpr) : null;
    if (vanish) v.hidden.set(id, !off(vanish[1]!));
  }
  return v;
}
/**
 * Every `vanish` value specified along a style's basedOn chain (closest first). `vanish` is a TOGGLE property: in the style hierarchy a
 * value does not simply override the inherited one (false leaves an inherited toggle unchanged; true toggles), so only an unambiguous
 * case is decided here; anything else is uncertain (PF-10).
 */
function chainSpecs(v: StyleVisibility, id: string | undefined): boolean[] | null {
  const out: boolean[] = [];
  let s: string | undefined = id;
  for (let n = 0; s && n < 16; s = v.basedOn.get(s), n++) if (v.hidden.has(s)) out.push(v.hidden.get(s)!);
  return s ? null : out; // null: the chain was not resolved to its end (traversal limit or a cycle): unverified, never visible
}

/**
 * Visible text of one WordprocessingML story part (a small tag scanner, not a general XML parser). `uncertain` counts the text runs whose
 * visibility could not be determined; their text is left out.
 */
export function visibleTextOf(xml: string, styles: StyleVisibility = NO_STYLES): { text: string; uncertain: number } {
  const out: string[] = [];
  const stack: string[] = [];
  const runs: { direct?: boolean; style?: string }[] = [];
  const paras: { style?: string }[] = [];
  const tables: { style?: string }[] = [];
  let hiddenDepth = 0, inText = 0, uncertain = 0, uncertainRun = false;
  /** "visible" | "hidden" | "uncertain" for text at the current position. */
  const state = (): "visible" | "hidden" | "uncertain" => {
    if (hiddenDepth > 0) return "hidden";
    if (tables.some((t) => t.style && (styles.unknown || styles.tableHides.has(t.style)))) return "uncertain";
    const r = runs.at(-1);
    if (r?.direct !== undefined) return r.direct ? "hidden" : "visible";
    const p = paras.at(-1);
    if (styles.unknown && (r?.style || p?.style)) return "uncertain";
    // Direct run formatting (above) is absolute. Through styles, the supported cases are: no style level specifies vanish (the document
    // default decides), or exactly ONE level specifies it over a visible default (true: hidden; false: no change, visible). Two or more
    // levels (a basedOn chain, or a character style over a paragraph style), or a style over a hidden default, combine toggles and are
    // reported as uncertain instead of guessed.
    const rs = chainSpecs(styles, r?.style), ps = chainSpecs(styles, p?.style);
    if (!rs || !ps) return "uncertain";
    const specs = [...rs, ...ps];
    if (!specs.length) return styles.defaultHidden ? "hidden" : "visible";
    if (specs.length === 1 && !styles.defaultHidden) return specs[0] ? "hidden" : "visible";
    return "uncertain";
  };
  const visible = () => state() === "visible";
  const property = (name: string, attrs: string) => {
    const parent = stack.at(-1), grand = stack.at(-2);
    if ((name === "w:vanish" || name === "w:specVanish") && parent === "w:rPr" && grand === "w:r" && runs.length) runs.at(-1)!.direct = !off(attrs);
    else if (name === "w:rStyle" && parent === "w:rPr" && grand === "w:r" && runs.length) runs.at(-1)!.style = valOf(attrs) ?? undefined;
    else if (name === "w:pStyle" && parent === "w:pPr" && grand === "w:p" && paras.length) paras.at(-1)!.style = valOf(attrs) ?? undefined;
    else if (name === "w:tblStyle" && parent === "w:tblPr" && grand === "w:tbl" && tables.length) tables.at(-1)!.style = valOf(attrs) ?? undefined;
  };
  const close = (name: string) => {
    if (HIDDEN.has(name)) hiddenDepth--;
    else if (name === "w:r") { runs.pop(); uncertainRun = false; }
    else if (name === "w:t") inText--;
    else if (name === "w:p") { if (visible()) out.push("\n"); paras.pop(); }
    else if (name === "w:tbl") tables.pop();
  };
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w.:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
  for (const m of xml.matchAll(re)) {
    const [, cdata, slash, name, attrs = "", selfClosing, text] = m;
    if (text !== undefined || cdata !== undefined) {
      if (inText <= 0) continue;
      const st = state();
      if (st === "visible") out.push(cdata ?? decode(text!));
      else if (st === "uncertain" && !uncertainRun) { uncertain++; uncertainRun = true; }
      continue;
    }
    if (!name) continue; // comment or processing instruction
    if (slash) {
      const at = stack.lastIndexOf(name);
      if (at < 0) continue;
      while (stack.length > at) close(stack.pop()!);
      continue;
    }
    if (selfClosing) {
      property(name, attrs);
      if (!visible()) continue;
      if ((name === "w:tab" || name === "w:ptab") && stack.at(-1) === "w:r") out.push("\t");
      else if ((name === "w:br" || name === "w:cr") && stack.at(-1) === "w:r") out.push("\n");
      else if (name === "w:p") out.push("\n");
      continue;
    }
    property(name, attrs);
    stack.push(name);
    if (HIDDEN.has(name)) hiddenDepth++;
    else if (name === "w:r") runs.push({});
    else if (name === "w:p") paras.push({});
    else if (name === "w:tbl") tables.push({});
    else if (name === "w:t") inText++;
  }
  return { text: out.join(""), uncertain };
}
/** Visible text only (direct properties; no style information). */
export function visibleText(xml: string): string { return visibleTextOf(xml).text; }

/**
 * Inflates at most `limit` bytes; stops reading as soon as the limit is passed. `inflated` is the decompression work actually done (bytes
 * produced), whatever the result, so the caller can debit it from the aggregate budget (PF-10).
 */
async function inflate(raw: Uint8Array, limit: number): Promise<{ data: Uint8Array | "too_large" | "unreadable"; inflated: number }> {
  let total = 0;
  try {
    const reader = new Blob([raw.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) { await reader.cancel().catch(() => undefined); return { data: "too_large", inflated: total }; }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.byteLength; }
    return { data: out, inflated: total };
  } catch { return { data: "unreadable", inflated: total }; }
}

/**
 * Every inspected story part (body first), the skipped ones and whether the inspection is complete; null when the package or body is
 * unreadable. PF-10: the aggregate budget is debited by the decompression work of EVERY attempt (kept, oversized or failed parts, and the
 * style part), so it bounds actual extraction work, not only the retained output. word/styles.xml is read first, for inherited visibility.
 */
export async function docxParts(bytes: Uint8Array, limits = DOCX_LIMITS): Promise<DocxInspection | null> {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return null;
    const count = v.getUint16(eocd + 10, true);
    if (count > limits.entries) return null;
    let p = v.getUint32(eocd + 16, true);
    type Entry = { name: string; method: number; size: number; declared: number; local: number };
    const entries: Entry[] = [];
    for (let n = 0; n < count; n++) {
      if (v.getUint32(p, true) !== 0x02014b50) return null;
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), declared = v.getUint32(p + 24, true);
      const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
      const local = v.getUint32(p + 42, true);
      entries.push({ name: new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen)), method, size, declared, local });
      p += 46 + nameLen + extraLen + commentLen;
    }
    const parts: DocxPart[] = [], skipped: { name: string; reason: string }[] = [];
    let budget = limits.expandedTotal;
    /** Reads one entry within the remaining budget; every byte inflated is debited, whatever the outcome. */
    const read = async (e: Entry): Promise<Uint8Array | string> => {
      if (budget <= 0) return "total inspection size limit reached";
      const limit = Math.min(limits.expandedPart, budget);
      if (e.local + 30 > bytes.length || v.getUint32(e.local, true) !== 0x04034b50) return "unreadable entry";
      if (e.size > limits.compressedPart || e.declared > limit) return e.declared > budget && e.declared <= limits.expandedPart ? "total inspection size limit reached" : "part exceeds the inspection size limit";
      const start = e.local + 30 + v.getUint16(e.local + 26, true) + v.getUint16(e.local + 28, true);
      if (start + e.size > bytes.length) return "unreadable entry";
      const raw = bytes.subarray(start, start + e.size);
      if (e.method === 0) { if (raw.byteLength > limit) return "part exceeds the inspection size limit"; budget -= raw.byteLength; return raw; }
      if (e.method !== 8) return `unsupported compression method ${e.method}`;
      const r = await inflate(raw, limit);
      budget -= r.inflated;
      if (r.data === "too_large") return limit < limits.expandedPart ? "total inspection size limit reached" : "part exceeds the inspection size limit";
      if (r.data === "unreadable") return "part could not be decompressed";
      return r.data;
    };
    let styles = NO_STYLES;
    let body: DocxInspection["body"];
    const styleEntry = entries.find((e) => e.name === "word/styles.xml");
    if (styleEntry) {
      const r = await read(styleEntry);
      if (typeof r === "string") { styles = UNKNOWN_STYLES; skipped.push({ name: styleEntry.name, reason: `${r} (text visibility through styles could not be determined)` }); }
      else styles = styleVisibility(new TextDecoder().decode(r));
    }
    for (const e of entries) {
      const kind = PARTS.find(([re]) => re.test(e.name))?.[1];
      if (!kind) continue;
      const r = await read(e);
      if (typeof r === "string") { skipped.push({ name: e.name, reason: r }); continue; }
      const xml = new TextDecoder().decode(r);
      if (kind === "body") body = { xml, styles };
      const t = visibleTextOf(xml, styles);
      if (t.uncertain) skipped.push({ name: e.name, reason: `${t.uncertain} text run(s) whose visibility could not be determined were not counted` });
      parts.push({ part: kind, name: e.name, text: t.text });
    }
    if (!parts.some((x) => x.part === "body")) return null;
    parts.sort((a, b) => (a.part === "body" ? -1 : b.part === "body" ? 1 : a.name.localeCompare(b.name)));
    return { parts, skipped, complete: skipped.length === 0, ...(body ? { body } : {}) };
  } catch { return null; }
}

/** The main body text only (kept for callers that need just the body). */
export async function docxText(bytes: Uint8Array): Promise<string | null> {
  return (await docxParts(bytes))?.parts.find((x) => x.part === "body")?.text ?? null;
}

/** One top-level body block, numbered like the original Reader (python-docx iter_inner_content: direct w:p and w:tbl children of w:body). */
export type DocxBlock = { n: number; kind: "paragraph" | "table"; style?: string; heading?: number; text: string; rows?: string[][] };

/**
 * The body's top-level paragraphs and tables in order, with visible text, so a block number here is the readDocument block number. Content
 * controls (w:sdt) and section properties at body level are not blocks for the Reader and are skipped here too.
 */
export function docxBodyBlocks(xml: string, styles: StyleVisibility = NO_STYLES): DocxBlock[] {
  const start = xml.search(/<w:body\b[^>]*>/);
  if (start < 0) return [];
  const open = /<w:body\b[^>]*>/.exec(xml.slice(start))!;
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([A-Za-z_][\w.:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  re.lastIndex = start + open[0].length;
  const blocks: DocxBlock[] = [];
  let depth = 0, at = -1, name = "";
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const [, slash, tag, , selfClosing] = m;
    if (!tag) continue;
    if (slash) {
      if (depth === 0) break; // </w:body>
      depth--;
      if (depth === 0 && at >= 0 && tag === name) { blocks.push(blockOf(xml.slice(at, m.index + m[0].length), name, blocks.length + 1, styles)); at = -1; }
      continue;
    }
    if (selfClosing) { if (depth === 0 && tag === "w:p") blocks.push({ n: blocks.length + 1, kind: "paragraph", text: "" }); continue; }
    if (depth === 0) { at = tag === "w:p" || tag === "w:tbl" ? m.index : -1; name = tag; }
    depth++;
  }
  return blocks;
}

function blockOf(xml: string, kind: string, n: number, styles: StyleVisibility): DocxBlock {
  if (kind === "w:tbl") {
    const rows = [...xml.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)].map((r) => [...r[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)]
      .map((c) => visibleTextOf(c[0], styles).text.replace(/\s+/g, " ").trim()));
    return { n, kind: "table", text: rows.map((r) => r.join(" | ")).join("\n"), rows };
  }
  const style = /<w:pStyle\b[^>]*w:val\s*=\s*["']([^"']*)["']/.exec(xml)?.[1];
  const outline = /<w:outlineLvl\b[^>]*w:val\s*=\s*["'](\d)["']/.exec(xml)?.[1];
  const level = style && /^title$/i.test(style) ? 0 : style && /heading\s*(\d)|^(\d)$/i.exec(style) ? Number(/(\d)/.exec(style)![1]) : outline !== undefined ? Number(outline) + 1 : undefined;
  return { n, kind: "paragraph", ...(style ? { style } : {}), ...(level !== undefined ? { heading: level } : {}), text: visibleTextOf(xml, styles).text.replace(/\n+$/, "") };
}
