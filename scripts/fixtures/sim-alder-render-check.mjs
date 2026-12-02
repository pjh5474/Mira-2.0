// Deployed ECHO check (no model, no cost): render the SIM-ALDER draft in the Harness's own LibreOffice before any paid review.
// The echo Writer round-trips the only DOCX input (python-docx adds a run to the first paragraph and a row to the FIRST table, both on page 1,
// which has ample room), and the DocumentAgent renders the output with soffice into a preview PDF. This script downloads that preview,
// reports its page count and rasterizes every page for visual inspection. Pages 2-4 are unchanged by the round trip.
// usage (after an authorized echo deployment): MIRA_BASE=https://... node scripts/fixtures/sim-alder-render-check.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const B = process.env.MIRA_BASE, OUT = "runs/s1-acceptance/sim-alder-render";
const DRAFT = "ALD-310_Site22_RMV-03_Report_DRAFT.docx", SRC = `evals/document-review/sim-alder/${DRAFT}`;
const H = { authorization: `Bearer ${readFileSync("runs/.studio-token", "utf8").trim()}` };
const api = async (m, p, body, raw, extra = {}) => {
  const r = await fetch(`${B}/api/studio${p}`, { method: m, headers: { ...H, ...extra, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const buf = Buffer.from(await r.arrayBuffer()); let data = null; try { data = JSON.parse(buf.toString("utf8")); } catch { /* binary */ }
  return { status: r.status, data, buf };
};
mkdirSync(OUT, { recursive: true });
const status = (await api("GET", "/status")).data;
if (status.runtime !== "echo" || status.paidExecution) { console.log("refused: this check runs only in echo"); process.exit(2); }
const cid = (await api("POST", "/cases", { title: "SIM-ALDER render check (echo)" })).data.id;
const ack = (await api("POST", `/cases/${cid}/ack`)).data;
const bytes = readFileSync(SRC);
const up = await api("PUT", `/cases/${cid}/files?name=${encodeURIComponent(DRAFT)}&ack=${ack.ackId}&role=reference`, bytes, true, { "content-length": String(bytes.length) });
if (up.status !== 201) { console.log("upload failed", up.status); process.exit(1); }
const run = await api("POST", `/cases/${cid}/runs`, { task: "custom-document-task", instructions: "echo render check (synthetic); no model runs", files: [DRAFT] });
const rid = run.data.runId;
let rec;
for (let i = 0; i < 300; i++) { rec = (await api("GET", `/cases/${cid}/runs/${rid}`)).data; if (rec?.finished) break; await new Promise((r) => setTimeout(r, 3000)); }
const art = rec?.artifacts?.find((a) => a.previewable && a.name.endsWith(".docx"));
if (!art) { console.log("no previewable DOCX output", rec?.status, rec?.outcome); process.exit(1); }
const pdf = await api("GET", `/cases/${cid}/runs/${rid}/previews/${encodeURIComponent(art.name)}`);
const file = `${OUT}/harness-libreoffice-preview.pdf`;
writeFileSync(file, pdf.buf);
const pages = /Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [file]).toString())?.[1];
execFileSync("pdftoppm", ["-png", "-r", "80", file, `${OUT}/page`]);
console.log(JSON.stringify({ case: cid, run: rid, previewOf: art.name, pages: Number(pages), pdf: file, images: `${OUT}/page-*.png` }));
process.exit(Number(pages) === 4 ? 0 : 1);
