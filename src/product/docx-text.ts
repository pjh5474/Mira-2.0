// The text of a DOCX's story parts, for the platform's required-content document check. Minimal ZIP reader: central directory, stored or
// deflated entries; nothing else. Never throws; returns null when the package cannot be read.
//
// Parts read: the main body (word/document.xml, which also contains its tables and text boxes), headers, footers, footnotes and endnotes.
// Not read: comments, embedded objects, charts, images (no OCR), fields whose cached result is absent, and anything outside the package's
// XML text runs. Text is concatenated per paragraph (runs split by formatting are joined), so the check sees the document's text, not its
// layout: it cannot say where on a page something appears or whether it is in the right place.
export type DocxPart = { part: "body" | "header" | "footer" | "footnotes" | "endnotes"; name: string; text: string };

const PARTS: [RegExp, DocxPart["part"]][] = [[/^word\/document\.xml$/, "body"], [/^word\/header\d*\.xml$/, "header"], [/^word\/footer\d*\.xml$/, "footer"],
  [/^word\/footnotes\.xml$/, "footnotes"], [/^word\/endnotes\.xml$/, "endnotes"]];
const MAX_PART = 20 * 1024 * 1024;

const xmlText = (xml: string) => xml.replace(/<\/w:p>/g, "\n").replace(/<w:tab\/>/g, "\t").replace(/<w:br\/>/g, "\n").replace(/<[^>]+>/g, "")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** Every readable story part, body first; null when the package or its body cannot be read. */
export async function docxParts(bytes: Uint8Array): Promise<DocxPart[] | null> {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return null;
    const count = v.getUint16(eocd + 10, true);
    let p = v.getUint32(eocd + 16, true);
    const out: DocxPart[] = [];
    for (let n = 0; n < count; n++) {
      if (v.getUint32(p, true) !== 0x02014b50) return null;
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
      const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
      const local = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + commentLen;
      const kind = PARTS.find(([re]) => re.test(name))?.[1];
      if (!kind) continue;
      if (v.getUint32(local, true) !== 0x04034b50 || size > MAX_PART) { if (kind === "body") return null; continue; }
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const raw = bytes.subarray(start, start + size);
      let xml: string | null = null;
      if (method === 0) xml = new TextDecoder().decode(raw);
      else if (method === 8) xml = await new Response(new Blob([raw.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
      if (xml === null) { if (kind === "body") return null; continue; }
      out.push({ part: kind, name, text: xmlText(xml) });
    }
    if (!out.some((x) => x.part === "body")) return null;
    return out.sort((a, b) => (a.part === "body" ? -1 : b.part === "body" ? 1 : a.name.localeCompare(b.name)));
  } catch { return null; }
}

/** The main body text only (kept for callers that need just the body). */
export async function docxText(bytes: Uint8Array): Promise<string | null> {
  return (await docxParts(bytes))?.find((x) => x.part === "body")?.text ?? null;
}
