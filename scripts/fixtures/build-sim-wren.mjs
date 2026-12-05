// Builds the SIM-WREN synthetic source collection (local only, no network, no model):
//   node scripts/fixtures/build-sim-wren.mjs [--only xlsx|docx|pdf]   -> evals/sim-wren/sources/*.docx|pdf|xlsx and evals/sim-wren/sources.sha256
// PDF printing is not byte-reproducible (timestamps), so a correction to one format rebuilds only that format; the digests cover the files on disk.
// PDFs are printed by the installed Microsoft Edge (headless), as for SIM-KESTREL. The XLSX is a minimal SpreadsheetML package.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { zipSync, strToU8 } from "fflate";
import * as ooxml from "./ooxml.mjs";
import * as html from "./html.mjs";
import { ACTION_LOG, DOCUMENTS } from "./sim-wren-documents.mjs";

const out = "evals/sim-wren/sources";
const build = "runs/sim-wren/build";
mkdirSync(out, { recursive: true });
mkdirSync(build, { recursive: true });
const EDGE = process.env.MIRA_EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const FIXED = new Date("2026-12-03T09:00:00Z");
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;

function xlsx({ sheet, title, columns, rows, note }) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const col = (i) => String.fromCharCode(65 + i);
  const serial = (iso) => (Date.UTC(...iso.split("-").map((n, i) => (i === 1 ? Number(n) - 1 : Number(n)))) - Date.UTC(1899, 11, 30)) / 86400000;
  const cell = (r, i, v, style = 0) => /^\d{4}-\d{2}-\d{2}$/.test(v) ? `<c r="${col(i)}${r}" s="2"><v>${serial(v)}</v></c>`
    : v === "" ? "" : `<c r="${col(i)}${r}" t="inlineStr"${style ? ` s="${style}"` : ""}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  const lines = [`<row r="1">${cell(1, 0, title)}</row>`, `<row r="3">${columns.map(([h], i) => cell(3, i, h, 1)).join("")}</row>`,
    ...rows.map((row, n) => `<row r="${n + 4}">${row.map((v, i) => cell(n + 4, i, v, 3)).join("")}</row>`),
    `<row r="${rows.length + 5}">${cell(rows.length + 5, 0, note)}</row>`];
  const files = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts><fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="164" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf><xf applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${columns.map(([, w], i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${lines.join("")}</sheetData></worksheet>`
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [strToU8(v), { mtime: FIXED }]])), { level: 6 });
}

const written = [];
for (const d of DOCUMENTS) {
  const path = `${out}/${d.file}.${d.format}`;
  if (only && d.format !== only) { written.push(`${createHash("sha256").update(readFileSync(path)).digest("hex")}  ${d.file}.${d.format}`); continue; }
  if (d.format === "xlsx") writeFileSync(path, xlsx(ACTION_LOG));
  else if (d.format === "docx") writeFileSync(path, ooxml.docx(d.build(ooxml), d.meta));
  else {
    const source = resolve(`${build}/${d.file}.html`);
    writeFileSync(source, html.html(d.build(html), d.meta));
    const r = spawnSync(EDGE, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--user-data-dir=" + resolve(build, "edge-profile"),
      `--print-to-pdf=${resolve(path)}`, "file:///" + source.split("\\").join("/")], { encoding: "utf8", timeout: 60_000 });
    if (r.status !== 0 || !/bytes written/.test(r.stderr + r.stdout)) throw new Error(`PDF print failed for ${d.file}: ${r.stderr}`);
  }
  written.push(`${createHash("sha256").update(readFileSync(path)).digest("hex")}  ${d.file}.${d.format}`);
}
writeFileSync("evals/sim-wren/sources.sha256", written.join("\n") + "\n");
console.log(written.join("\n"));
