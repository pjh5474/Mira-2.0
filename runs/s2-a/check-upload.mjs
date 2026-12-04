// Read-only upload verification for S2-A (GETs only). usage: node runs/s2-a/check-upload.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev";
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, t, raw) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + t } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return raw ? Buffer.from(await r.arrayBuffer()) : r.json(); };
const cases = (await get("/api/studio/cases", st)).cases;
const m = cases.filter((c) => /^S2-A-NRV118-FOLLOWUP$/.test(c.title ?? ""));
console.log("cases matching S2-A:", JSON.stringify(m.map((c) => ({ id: c.id, title: c.title, created: c.createdAt }))));
const expected = { "NRV-118_Site07_RMV4_Followup_Letter_DRAFT.docx": ["f17a067a9b8adbf182df0b026b05bfe31bc7b546114799290cf5d0a38487da35", "reference"],
  "nrv118-site07-rmv4-visit-notes.txt": ["0beb366828d31c44ca271000d764b3fde7a27e946a973eb763057ca5e6c3419e", "reference"],
  "NB-MF-02_Monitoring_Followup_Letter_TEMPLATE_v3.docx": ["c99e08cd54edbdb12751b7abc8297bc06337324738aba55cc793da11f27b8ba9", "template"] };
for (const c of m) {
  const v = await get(`/api/studio/cases/${c.id}`, st);
  const led = await get(`/api/admin/ledger/${c.id}`, ad);
  writeFileSync(`runs/s2-a/pre-case-${c.id}.json`, JSON.stringify(v, null, 1));
  writeFileSync(`runs/s2-a/pre-ledger-${c.id}.json`, JSON.stringify(led, null, 1));
  console.log(`\n${c.id} "${v.title ?? c.title}": files ${v.files.length}, runs ${v.runs?.length ?? 0}, ledger runs ${(led.runs ?? []).length}, budget ${JSON.stringify(v.budget)}`);
  for (const f of v.files) {
    const e = expected[f.name];
    console.log(` ${f.name} role=${f.role} size=${f.size} sha=${f.sha256} ->`, !e ? "UNEXPECTED FILE" : `sha ${f.sha256 === e[0] ? "OK" : "MISMATCH"}, role ${f.role === e[1] ? "OK" : "MISMATCH"}`);
  }
  for (const n of Object.keys(expected)) if (!v.files.some((f) => f.name === n)) console.log(" MISSING", n);
}
