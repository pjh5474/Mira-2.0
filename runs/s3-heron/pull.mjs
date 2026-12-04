import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev", C = "case-37640748-7900-4ec9-9b31-96d50b5d5436", D = "runs/s3-heron";
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, t, raw) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + t } }); if (!r.ok) throw new Error(p + " " + r.status); return raw ? Buffer.from(await r.arrayBuffer()) : r.json(); };
const view = await get(`/api/studio/cases/${C}`, st); writeFileSync(`${D}/final-case.json`, JSON.stringify(view, null, 1));
for (const r of view.runs.filter((x) => x.role === "writer")) {
  const rv = await get(`/api/studio/cases/${C}/runs/${r.runId}`, st), rec = await get(`/api/tasks/${r.runId}`, ad);
  writeFileSync(`${D}/run-${r.runId}-view.json`, JSON.stringify(rv, null, 1)); writeFileSync(`${D}/run-${r.runId}-record.json`, JSON.stringify(rec, null, 1));
  mkdirSync(`${D}/out-${r.runId}`, { recursive: true });
  console.log("==", r.runId, r.status, "keys:", Object.keys(rec).join(","));
  for (const a of rec.artifacts ?? []) { if (a.kind !== "deliverable") continue; const b = await get(`/api/studio/cases/${C}/runs/${r.runId}/artifacts/${encodeURIComponent(a.name)}`, st, true); writeFileSync(`${D}/out-${r.runId}/${a.name}`, b); console.log(" deliverable", a.name, a.size, createHash("sha256").update(b).digest("hex") === a.sha256 ? "sha OK" : "SHA MISMATCH"); }
}
