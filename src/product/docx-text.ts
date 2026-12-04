// The visible text of a DOCX's story parts, for the platform's required-content document check. Minimal ZIP reader: central directory,
// stored or deflated entries; nothing else. Never throws; returns null when the package or its main body cannot be read.
//
// Parts read: the main body (word/document.xml, which also contains its tables and text boxes), headers, footers, footnotes and endnotes.
// Within them only VISIBLE run text counts (PF-10): text in <w:t> of runs that are not hidden (<w:vanish/>), outside deleted or moved-from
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
export interface DocxInspection { parts: DocxPart[]; skipped: { name: string; reason: string }[]; complete: boolean }

const PARTS: [RegExp, DocxPart["part"]][] = [[/^word\/document\.xml$/, "body"], [/^word\/header\d*\.xml$/, "header"], [/^word\/footer\d*\.xml$/, "footer"],
  [/^word\/footnotes\.xml$/, "footnotes"], [/^word\/endnotes\.xml$/, "endnotes"]];
export const DOCX_LIMITS = { compressedPart: 20 * 1024 * 1024, expandedPart: 8 * 1024 * 1024, expandedTotal: 24 * 1024 * 1024, entries: 5000 };

const HIDDEN = new Set(["w:del", "w:moveFrom", "w:instrText", "w:delInstrText", "w:delText", "mc:Fallback"]);
const ENTITY: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
const decode = (s: string) => s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|lt|gt|quot|apos|amp);/g, (_, e: string) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITY[e]!);
const off = (attrs: string) => /\bw:val\s*=\s*["'](false|0|off)["']/.test(attrs);

/** Visible text of one WordprocessingML story part (a small tag scanner, not a general XML parser). */
export function visibleText(xml: string): string {
  const out: string[] = [];
  const stack: string[] = [];
  const runs: { hidden: boolean }[] = [];
  let hiddenDepth = 0, inText = 0;
  const visible = () => hiddenDepth === 0 && !runs.at(-1)?.hidden;
  const vanish = (name: string, attrs: string) => {
    if ((name === "w:vanish" || name === "w:specVanish") && stack.at(-1) === "w:rPr" && stack.at(-2) === "w:r" && runs.length && !off(attrs)) runs.at(-1)!.hidden = true;
  };
  const close = (name: string) => {
    if (HIDDEN.has(name)) hiddenDepth--;
    else if (name === "w:r") runs.pop();
    else if (name === "w:t") inText--;
    else if (name === "w:p" && visible()) out.push("\n");
  };
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w.:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
  for (const m of xml.matchAll(re)) {
    const [, cdata, slash, name, attrs = "", selfClosing, text] = m;
    if (text !== undefined || cdata !== undefined) { if (inText > 0 && visible()) out.push(cdata ?? decode(text!)); continue; }
    if (!name) continue; // comment or processing instruction
    if (slash) {
      const at = stack.lastIndexOf(name);
      if (at < 0) continue;
      while (stack.length > at) close(stack.pop()!);
      continue;
    }
    if (selfClosing) {
      vanish(name, attrs);
      if (!visible()) continue;
      if ((name === "w:tab" || name === "w:ptab") && stack.at(-1) === "w:r") out.push("\t");
      else if ((name === "w:br" || name === "w:cr") && stack.at(-1) === "w:r") out.push("\n");
      else if (name === "w:p") out.push("\n");
      continue;
    }
    vanish(name, attrs);
    stack.push(name);
    if (HIDDEN.has(name)) hiddenDepth++;
    else if (name === "w:r") runs.push({ hidden: false });
    else if (name === "w:t") inText++;
  }
  return out.join("");
}

/** Inflates at most `limit` bytes; stops reading as soon as the limit is passed. */
async function inflate(raw: Uint8Array, limit: number): Promise<Uint8Array | "too_large" | "unreadable"> {
  try {
    const reader = new Blob([raw.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) { await reader.cancel().catch(() => undefined); return "too_large"; }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.byteLength; }
    return out;
  } catch { return "unreadable"; }
}

/** Every inspected story part (body first), the skipped ones and whether the inspection is complete; null when the package or body is unreadable. */
export async function docxParts(bytes: Uint8Array, limits = DOCX_LIMITS): Promise<DocxInspection | null> {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return null;
    const count = v.getUint16(eocd + 10, true);
    if (count > limits.entries) return null;
    let p = v.getUint32(eocd + 16, true);
    const parts: DocxPart[] = [], skipped: { name: string; reason: string }[] = [];
    let budget = limits.expandedTotal;
    for (let n = 0; n < count; n++) {
      if (v.getUint32(p, true) !== 0x02014b50) return null;
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), declared = v.getUint32(p + 24, true);
      const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
      const local = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + commentLen;
      const kind = PARTS.find(([re]) => re.test(name))?.[1];
      if (!kind) continue;
      const limit = Math.min(limits.expandedPart, budget);
      const skip = (reason: string) => { skipped.push({ name, reason }); };
      if (local + 30 > bytes.length || v.getUint32(local, true) !== 0x04034b50) { skip("unreadable entry"); continue; }
      if (size > limits.compressedPart || declared > limit) { skip(declared > budget && declared <= limits.expandedPart ? "total inspection size limit reached" : "part exceeds the inspection size limit"); continue; }
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      if (start + size > bytes.length) { skip("unreadable entry"); continue; }
      const raw = bytes.subarray(start, start + size);
      let data: Uint8Array | "too_large" | "unreadable";
      if (method === 0) data = raw.byteLength > limit ? "too_large" : raw;
      else if (method === 8) data = await inflate(raw, limit);
      else { skip(`unsupported compression method ${method}`); continue; }
      if (data === "too_large") { skip("part exceeds the inspection size limit"); continue; }
      if (data === "unreadable") { skip("part could not be decompressed"); continue; }
      budget -= data.byteLength;
      parts.push({ part: kind, name, text: visibleText(new TextDecoder().decode(data)) });
    }
    if (!parts.some((x) => x.part === "body")) return null;
    parts.sort((a, b) => (a.part === "body" ? -1 : b.part === "body" ? 1 : a.name.localeCompare(b.name)));
    return { parts, skipped, complete: skipped.length === 0 };
  } catch { return null; }
}

/** The main body text only (kept for callers that need just the body). */
export async function docxText(bytes: Uint8Array): Promise<string | null> {
  return (await docxParts(bytes))?.parts.find((x) => x.part === "body")?.text ?? null;
}
