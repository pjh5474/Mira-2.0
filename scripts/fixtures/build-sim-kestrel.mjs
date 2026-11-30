// Builds the SIM-KESTREL synthetic company-knowledge fixtures (local only, no network, no model).
//   node scripts/fixtures/build-sim-kestrel.mjs            -> DOCX templates, TXT sources and procedure PDFs (printed by the installed Microsoft Edge)
//   python scripts/fixtures/sim-kestrel-deviation-log.py    -> Protocol Deviation Log XLSX (openpyxl)
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { docx } from "./ooxml.mjs";
import { html } from "./html.mjs";
import { PROCEDURES } from "./sim-kestrel-procedures.mjs";
import { TEMPLATES } from "./sim-kestrel-templates.mjs";
import { TEXT } from "./sim-kestrel-text.mjs";

const out = "evals/company-knowledge/sim-kestrel";
const build = "runs/company-knowledge/build";
mkdirSync(out, { recursive: true });
mkdirSync(build, { recursive: true });
for (const t of TEMPLATES) writeFileSync(`${out}/${t.file}`, docx(t.blocks, t.meta));
const EDGE = process.env.MIRA_EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
for (const d of PROCEDURES) {
  const source = resolve(`${build}/${d.file}.html`);
  writeFileSync(source, html(d.blocks, d.meta));
  const r = spawnSync(EDGE, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--user-data-dir=" + resolve(build, "edge-profile"),
    `--print-to-pdf=${resolve(`${out}/${d.file}.pdf`)}`, "file:///" + source.split("\\").join("/")], { encoding: "utf8", timeout: 60_000 });
  if (r.status !== 0 || !/bytes written/.test(r.stderr + r.stdout)) throw new Error(`PDF print failed for ${d.file}: ${r.stderr}`);
}
let total = 0;
for (const [name, text] of Object.entries(TEXT)) {
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > 6144) throw new Error(`${name} is ${bytes} bytes, over the 6,144-byte direct-source limit`);
  total += bytes;
  writeFileSync(`${out}/${name}`, text);
}
if (total > 16000) throw new Error(`text sources total ${total} bytes, over the 16,000-byte turn limit`);
console.log(`templates ${TEMPLATES.length}, procedure sources ${PROCEDURES.length} (in ${build}), text ${Object.keys(TEXT).length} = ${total} bytes`);
