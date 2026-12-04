// Read-only upload verification for SIM-ALDER (GETs only). usage: node runs/s1-alder/check-upload.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev";
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, t, raw) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + t } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return raw ? Buffer.from(await r.arrayBuffer()) : r.json(); };
const cases = (await get("/api/studio/cases", st)).cases;
const m = cases.filter((c) => /ALDER/i.test(c.title ?? ""));
console.log("cases matching ALDER:", JSON.stringify(m.map((c) => ({ id: c.id, title: c.title, created: c.createdAt }))));
const expected = { "ALD-310_Site22_RMV-03_Report_DRAFT.docx": ["3f78b23c967f5650c4d093c27407ae5875b1a5765cad2ba818fe99b56465edba", "reference"],
  "ald310-site22-rmv03-visit-record.txt": ["f7be2189706e26c53eacb2ec6964370b68c98217359bed4a05a34708e38c3afa", "reference"],
  "ALD_Site_Visit_Report_Template_v1.docx": ["c3f4d079ea564204c7dab74299bffc318f4b23a70e6aecb20c56df6b40e20c00", "template"] };
for (const c of m) {
  const v = await get(`/api/studio/cases/${c.id}`, st);
  const led = await get(`/api/admin/ledger/${c.id}`, ad);
  writeFileSync(`runs/s1-alder/pre-case-${c.id}.json`, JSON.stringify(v, null, 1));
  writeFileSync(`runs/s1-alder/pre-ledger-${c.id}.json`, JSON.stringify(led, null, 1));
  console.log(`\n${c.id} "${v.title ?? c.title}": files ${v.files.length}, runs ${v.runs?.length ?? 0}, ledger runs ${(led.runs ?? []).length}, budget ${JSON.stringify(v.budget)}`);
  for (const f of v.files) {
    const e = expected[f.name];
    console.log(` ${f.name} role=${f.role} size=${f.size} sha=${f.sha256} ->`, !e ? "UNEXPECTED FILE" : `sha ${f.sha256 === e[0] ? "OK" : "MISMATCH"}, role ${f.role === e[1] ? "OK" : "MISMATCH"}`);
  }
  for (const n of Object.keys(expected)) if (!v.files.some((f) => f.name === n)) console.log(" MISSING", n);
}
