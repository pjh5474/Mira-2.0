// Read-only upload verification for S2-B (GETs only). usage: node runs/s2-b/check-upload.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev";
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, t, raw) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + t } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return raw ? Buffer.from(await r.arrayBuffer()) : r.json(); };
const cases = (await get("/api/studio/cases", st)).cases;
const m = cases.filter((c) => /^S2-B-NRV118-IPRECON$/.test(c.title ?? ""));
console.log("cases matching S2-B:", JSON.stringify(m.map((c) => ({ id: c.id, title: c.title, created: c.createdAt }))));
const expected = { "NRV-118_Site07_IP_Reconciliation_Memo_DRAFT.docx": ["40f029605aeff482db3ac5618224802143a5f84606660dc3551ac46b7c6657dd", "reference"],
  "nrv118-site07-ip-log-extract.txt": ["d3f8c44c023344f4652c1a5bba07e7759ce1fa4aed498ed1d41f12a7ffce9916", "reference"] };
for (const c of m) {
  const v = await get(`/api/studio/cases/${c.id}`, st);
  const led = await get(`/api/admin/ledger/${c.id}`, ad);
  writeFileSync(`runs/s2-b/pre-case-${c.id}.json`, JSON.stringify(v, null, 1));
  writeFileSync(`runs/s2-b/pre-ledger-${c.id}.json`, JSON.stringify(led, null, 1));
  console.log(`\n${c.id} "${v.title ?? c.title}": files ${v.files.length}, runs ${v.runs?.length ?? 0}, ledger runs ${(led.runs ?? []).length}, budget ${JSON.stringify(v.budget)}`);
  for (const f of v.files) {
    const e = expected[f.name];
    console.log(` ${f.name} role=${f.role} size=${f.size} sha=${f.sha256} ->`, !e ? "UNEXPECTED FILE" : `sha ${f.sha256 === e[0] ? "OK" : "MISMATCH"}, role ${f.role === e[1] ? "OK" : "MISMATCH"}`);
  }
  for (const n of Object.keys(expected)) if (!v.files.some((f) => f.name === n)) console.log(" MISSING", n);
}
