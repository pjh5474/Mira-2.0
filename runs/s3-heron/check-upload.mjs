// Read-only upload verification for SIM-HERON (GETs only).
import { readFileSync, writeFileSync } from "node:fs";
const B = "https://mira-dev.warwarsn.workers.dev";
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, t) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + t } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return r.json(); };
const expected = new Map(readFileSync("C:/Users/warwa/Documents/mira-s3-paid-fixture/MANIFEST.sha256", "utf8").trim().split(/\r?\n/).map((l) => { const [h, n] = l.split(/\s+\*?/); return [n, h]; }));
const cases = (await get("/api/studio/cases", st)).cases.filter((c) => /SIM-HERON/i.test(c.title ?? ""));
console.log("matching cases:", JSON.stringify(cases.map((c) => ({ id: c.id, title: c.title }))));
for (const c of cases) {
  const v = await get(`/api/studio/cases/${c.id}`, st), led = await get(`/api/admin/ledger/${c.id}`, ad);
  writeFileSync(`runs/s3-heron/pre-case-${c.id}.json`, JSON.stringify(v, null, 1));
  console.log(`${c.id}: files ${v.files.length}, runs ${v.runs?.length ?? 0}, ledger runs ${(led.runs ?? []).length}, budget ${JSON.stringify(v.budget)}, acks ${v.acks?.length}`);
  let bad = 0;
  for (const f of v.files) { const e = expected.get(f.name); const ok = e === f.sha256; if (!ok) bad++; console.log(` ${f.name.slice(0,48).padEnd(48)} ${String(f.role).padEnd(10)} ${String(f.size).padStart(6)} ${e ? (ok ? "sha OK" : "SHA MISMATCH") : "UNEXPECTED"}`); }
  for (const n of expected.keys()) if (!v.files.some((f) => f.name === n)) { bad++; console.log(" MISSING", n); }
  console.log("problems:", bad);
}
