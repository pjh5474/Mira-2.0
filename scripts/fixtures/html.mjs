// HTML counterpart of ooxml.mjs for fixture PDFs printed by the installed Microsoft Edge (headless). Same block API: p, run, table, pageBreak.
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const run = (text, o = {}) => {
  const style = [o.b ? "font-weight:bold" : "", o.i ? "font-style:italic" : "", o.color ? `color:#${o.color}` : "", o.size ? `font-size:${o.size}pt` : ""].filter(Boolean).join(";");
  const body = esc(text).replace(/\n/g, "<br>");
  return style ? `<span style="${style}">${body}</span>` : body;
};
const TAG = { Title: "h1", Heading1: "h2", Heading2: "h3" };
export const p = (content = "", o = {}) => {
  const tag = TAG[o.style] ?? "p";
  const cls = o.style === "Guidance" ? ' class="guidance"' : "";
  const align = o.align ? ` style="text-align:${o.align === "center" ? "center" : o.align}"` : "";
  const body = typeof content === "string" && content.startsWith("<span") ? content : run(content, o.style ? {} : o);
  return `<${tag}${cls}${align}>${body}</${tag}>`;
};
export const pageBreak = () => `<div class="pb"></div>`;
export const table = (rows, { widths } = {}) => {
  const total = widths.reduce((a, b) => a + b, 0);
  const cols = widths.map((w) => `<col style="width:${((w / total) * 100).toFixed(2)}%">`).join("");
  const cell = (c) => {
    const o = typeof c === "object" && c !== null && !Array.isArray(c) ? c : { c };
    const inner = Array.isArray(o.c) ? o.c.join("") : typeof o.c === "string" && o.c.startsWith("<") ? o.c : run(o.c ?? "");
    return `<td${o.span > 1 ? ` colspan="${o.span}"` : ""}${o.shade ? ` style="background:#${o.shade};font-weight:bold"` : ""}>${inner}</td>`;
  };
  return `<table><colgroup>${cols}</colgroup>${rows.map((r) => `<tr>${r.map(cell).join("")}</tr>`).join("")}</table>`;
};

/** A printable HTML page: A4, the document header on every page and "Page X of Y" plus the footer text at the bottom. */
export function html(blocks, meta) {
  const q = (s) => `"${String(s).replace(/"/g, '\\"')}"`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(meta.title)}</title><style>
@page { size: A4; margin: 22mm 18mm 20mm;
  @top-left { content: ${q(meta.header)}; font: 8pt 'Malgun Gothic', sans-serif; color: #444; border-bottom: 0.5pt solid #888; }
  @bottom-left { content: ${q(meta.footer)}; font: 8pt 'Malgun Gothic', sans-serif; color: #444; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt 'Malgun Gothic', sans-serif; color: #444; } }
body { font: 10pt/1.45 'Malgun Gothic', 'Calibri', sans-serif; color: #111; }
h1 { font-size: 18pt; text-align: center; margin: 14pt 0 10pt; } h2 { font-size: 12pt; margin: 12pt 0 5pt; } h3 { font-size: 10.5pt; margin: 9pt 0 4pt; }
p { margin: 0 0 5pt; } .guidance { font-style: italic; color: #1F5C99; font-size: 8.5pt; } .pb { break-after: page; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; margin: 4pt 0 8pt; } td { border: 0.6pt solid #808080; padding: 3pt 5pt; vertical-align: middle; }
</style></head><body>${blocks.join("\n")}</body></html>`;
}
