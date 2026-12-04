// Prepares the owner's S3 echo acceptance case (owner-authorized 2026-12-03): creates one synthetic case and uploads the SIM-PLOVER fixture.
// Starts nothing. Refuses unless the deployment is echo with paid execution and Think off. Tokens are read from git-ignored files, never printed.
// usage: node runs/s3/deploy/prepare-acceptance-case.mjs <fixtureDir>
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev";
const FIX = process.argv[2];
const st = readFileSync("runs/.studio-token", "utf8").trim();
const S = async (m, p, body, raw) => {
  const r = await fetch(B + "/api/studio" + p, { method: m, headers: { authorization: "Bearer " + st, ...(raw ? { "content-length": String(body.length) } : body ? { "content-type": "application/json" } : {}) },
    body: raw ? body : body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const status = (await S("GET", "/status")).data;
if (status.runtime !== "echo" || status.paidExecution !== false || status.thinkEnabled !== false) throw new Error("not echo with paid and Think off: refusing");
const created = await S("POST", "/cases", { title: "SIM-PLOVER S3 acceptance (synthetic, echo)" });
const C = created.data.id;
const role = (n) => (n.endsWith("-template.docx") ? "template" : n.includes("monitoring-plan") ? "reference" : "evidence");
const out = [];
for (const n of readdirSync(FIX).sort()) {
  const b = readFileSync(`${FIX}/${n}`);
  const ack = (await S("POST", `/cases/${C}/ack`)).data;
  const r = await S("PUT", `/cases/${C}/files?name=${encodeURIComponent(n)}&ack=${ack.ackId}&role=${role(n)}`, b, true);
  out.push({ name: n, role: role(n), http: r.status, sha256: createHash("sha256").update(b).digest("hex") });
}
const view = (await S("GET", `/cases/${C}`)).data;
const ok = out.every((f) => f.http === 201 && view.files.find((x) => x.name === f.name)?.sha256 === f.sha256) && view.runs.length === 0;
const rec = { deployment: status.version, case: C, title: "SIM-PLOVER S3 acceptance (synthetic, echo)", files: out, runs: view.runs.length, ok };
writeFileSync("runs/s3/deploy/acceptance-case.json", JSON.stringify(rec, null, 1));
console.log(JSON.stringify(rec, null, 1));
