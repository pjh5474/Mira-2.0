import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev", D = "runs/cra-sim-orchard-01", R = "abac78df-debd-42f1-94d5-56b3af5d814a";
const ad = readFileSync("runs/.admin-token", "utf8").trim(), st = readFileSync("runs/.studio-token", "utf8").trim();
const s = await fetch(B + `/api/echo/${R}/state`, { method: "POST", headers: { authorization: "Bearer " + ad } });
const t = await s.text(); writeFileSync(`${D}/writer-final-container-state.json`, t);
const v = JSON.parse(t); console.log(s.status, JSON.stringify({ containerRunning: v.containerRunning, harness: v.harness, pending: v.pending, outcome: v.outcome, ledgerPending: v.ledgerPending, ledgerFailed: v.ledgerFailed, guardMeta: v.guardMeta }));
for (const name of ["orchard-site-follow-up.docx", "notes.md", "orchard-site-follow-up.pdf"]) {
  const r = await fetch(B + `/api/tasks/${R}/artifacts/${name}`, { headers: { authorization: "Bearer " + ad } });
  const b = Buffer.from(await r.arrayBuffer()); writeFileSync(`${D}/writer-post-echo-${name}`, b);
  console.log(name, r.status, b.length, createHash("sha256").update(b).digest("hex"), r.headers.get("x-mira-sha256"));
}
writeFileSync(`${D}/writer-echo-status.json`, await (await fetch(B + "/api/studio/status", { headers: { authorization: "Bearer " + st } })).text());
