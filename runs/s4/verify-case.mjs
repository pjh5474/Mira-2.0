// S4 read-only pre-run verification of one Studio case (GET requests only; starts nothing, changes nothing).
//   node runs/s4/verify-case.mjs --package <scenario id> --case <case id> [--also <scenario id>] [--runs <n>] [--mode echo|live|think]
// Checks: the deployed version and mode; every case file is a member of the package manifest(s) with equal name, SHA-256, size and case role,
// nothing missing or extra; the expected number of prior runs (default 0); the case budget; a synthetic acknowledgement.
// Writes the case snapshot to runs/s4/pre-<package>-<case>.json. Never opens the fixture's owner-only folder. Exit code 1 on any problem.
import { readFileSync, writeFileSync } from "node:fs";
const ROOT = "C:/Users/warwa/Documents/Mira-S4-Independent-2026-12-04", B = "https://mira-dev.warwarsn.workers.dev";
const argv = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
const DEPLOYED = argv("--version") ?? "c0ac4e8f-9776-461a-8189-7a7da1296f32";
const pkg = argv("--package"), caseId = argv("--case"), also = argv("--also"), runs = Number(argv("--runs") ?? 0), mode = argv("--mode") ?? "echo";
if (!pkg || !caseId) { console.error("usage: --package <id> --case <case id> [--also <id>] [--runs n] [--mode echo|live|think]"); process.exit(2); }
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, admin) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + (admin ? ad : st) } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return r.json(); };
let bad = 0; const note = (ok, m) => { if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${m}`); };

const members = [pkg, ...(also ? [also] : [])].flatMap((id) => JSON.parse(readFileSync(`${ROOT}/manifests/${id}.json`, "utf8")).members.map((m) => ({ ...m, pkg: id })));
const s = await get("/api/studio/status");
note(s.version === DEPLOYED, `deployed version ${s.version} (expected ${DEPLOYED})`);
const want = { echo: ["echo", false, false], live: ["claude", true, false], think: ["echo", false, true] }[mode];
note(s.runtime === want[0] && !!s.paidExecution === want[1] && !!s.thinkEnabled === want[2], `mode ${mode}: runtime ${s.runtime}, paid ${s.paidExecution}, Think ${s.thinkEnabled}`);
const v = await get(`/api/studio/cases/${caseId}`), led = await get(`/api/admin/ledger/${caseId}`, true);
writeFileSync(`runs/s4/pre-${pkg}-${caseId}.json`, JSON.stringify({ at: new Date().toISOString(), status: s, case: v }, null, 1));
console.log(`case "${v.title}" (${caseId}): ${v.files.length} file(s), expected ${members.length}`);
note(v.files.length === members.length, `file count ${v.files.length} = ${members.length}`);
for (const m of members) {
  const f = v.files.find((x) => x.name === m.name);
  note(!!f && f.sha256 === m.sha256 && f.size === m.bytes && f.role === m.case_role, `${m.name}: ${f ? `role ${f.role}, ${f.size} B, ${f.sha256.slice(0, 12)}…` : "MISSING"} (expected ${m.case_role}, ${m.bytes} B, ${m.sha256.slice(0, 12)}…)`);
}
for (const f of v.files) if (!members.some((m) => m.name === f.name)) note(false, `EXTRA file ${f.name}`);
note((v.runs?.length ?? 0) === runs && (led.runs ?? []).length === runs, `${runs} prior run(s) expected (case ${v.runs?.length ?? 0}, ledger ${(led.runs ?? []).length})`);
const b = v.budget ?? {};
note(b.perCaseUsd === 2 && !b.unreconciled && (runs > 0 || (b.spentUsd === 0 && b.reservedUsd === 0 && b.remainingUsd === 2)), `budget ${JSON.stringify(b)}`);
note((v.acks?.length ?? 0) > 0, `synthetic acknowledgement recorded (${v.acks?.length ?? 0})`);
console.log(`\n${bad ? "FAIL" : "PASS"}: ${bad} problem(s)`);
process.exit(bad ? 1 : 0);
