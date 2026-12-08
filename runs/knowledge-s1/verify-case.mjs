// Read-only pre-run verification of one Stage 1 case (GETs only; starts nothing).
//   node runs/knowledge-s1/verify-case.mjs --arm J0|J1 --manifest <fixture manifest path> [--case <id> | --title <regex>] [--target <file name>] [--scope-file <path>]
// Checks: the frozen manifest digest; file count (J0 10, J1 16); every file is in the manifest with an equal SHA-256 and nothing extra; roles; the review target is present
// as a DOCX with role evidence; the J0 event set (recorded by the first verified J0 case in baseline.json) is byte-identical in every other case, J1 adding exactly six
// reference files; 0 runs; budget $2.00 available; the scope text's digest equals the first recorded one. Exit code 1 on any problem.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { FROZEN, D, sha, get, parseManifest, argv } from "./common.mjs";
const U = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const prior = argv("--allow-failed-attempt"), arm = argv("--arm"), mpath = argv("--manifest"), caseId = argv("--case"), title = argv("--title"), target = argv("--target"), scopeFile = argv("--scope-file");
if (!["J0", "J1"].includes(arm) || !mpath) { console.error("usage: --arm J0|J1 --manifest <path> [--case id|--title regex] [--target name] [--scope-file path]"); process.exit(2); }
const problems = [], note = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) problems.push(msg); };
const mbytes = readFileSync(mpath); note(sha(mbytes) === FROZEN.manifestSha256, `fixture manifest digest equals the frozen ${FROZEN.manifestSha256.slice(0, 12)}... (actual ${sha(mbytes).slice(0, 12)}...)`);
const man = parseManifest(mbytes.toString("utf8")); note(man.size === 16, `manifest lists ${man.size} file(s) (16 expected)`);
const meta = parseManifest.meta, armMembers = (meta?.members ?? []).filter((m) => m.arms?.includes(arm));
const cases = (await get("/api/studio/cases")).cases;
const pick = caseId ? cases.filter((c) => c.id === caseId) : cases.filter((c) => new RegExp(title ?? "PACE|LANTERN|QVA", "i").test(c.title ?? ""));
console.log("candidate cases:", JSON.stringify(pick.map((c) => ({ id: c.id, title: c.title, created: new Date(c.createdAt).toISOString() }))));
if (pick.length !== 1) { console.error("need exactly one case: pass --case <id> or a narrower --title"); process.exit(2); }
const c = pick[0], v = await get(`/api/studio/cases/${c.id}`), led = await get(`/api/admin/ledger/${c.id}`, true);
writeFileSync(`${D}/${arm}-${c.id}-pre-case.json`, JSON.stringify(v, null, 1));
note(v.files.length === (arm === "J0" ? 10 : 16), `${arm} case "${v.title}" has ${v.files.length} file(s) (${arm === "J0" ? 10 : 16} expected)`);
if (prior) { // owner-approved exception (2026-12-04): reuse a case whose only run produced no model output (0 tokens, settled $0)
  const r = (led.runs ?? []);
  note(r.length === 1 && r[0].runId === prior && r[0].role === "judge" && r[0].settled === true && r[0].spentUsd === 0 && r[0].outcome === "failed" && !r[0].uncertain,
    `exactly one prior run ${prior}: judge, settled, failed, spent $${r[0]?.spentUsd} (the approved non-execution attempt)`);
} else note((v.runs?.length ?? 0) === 0 && (led.runs ?? []).length === 0, `0 runs (case ${v.runs?.length ?? 0}, ledger ${(led.runs ?? []).length})`);
note(v.budget?.perCaseUsd === 2 && v.budget.remainingUsd === 2 && v.budget.spentUsd === 0 && v.budget.reservedUsd === 0 && !v.budget.unreconciled, `budget ${JSON.stringify(v.budget)}`);
note(v.acks?.length > 0, `synthetic acknowledgement recorded (${v.acks?.length})`);
for (const f of v.files) { const e = man.get(f.name), mem = armMembers.find((m) => m.name === f.name); note(e === f.sha256 && !!mem && mem.case_role === f.role && mem.bytes === f.size, `${f.name} role=${f.role} ${f.size}B ${e ? (e === f.sha256 ? "sha OK" : "SHA MISMATCH") : "NOT IN MANIFEST"}${mem ? (mem.case_role === f.role ? ", role as manifest" : ", ROLE DIFFERS from manifest " + mem.case_role) : ", not a member of " + arm}`); }
for (const m of armMembers) if (!v.files.some((f) => f.name === m.name)) note(false, `MISSING ${arm} member ${m.name}`);
if (meta?.target) { const t = v.files.find((f) => f.name === meta.target.name); note(!!t && t.sha256 === meta.target.sha256 && (!target || target === meta.target.name), `review target equals the manifest target ${meta.target.name} (${meta.target.sha256.slice(0, 12)}...)`); }
const roles = (names) => Object.fromEntries(v.files.filter((f) => names.includes(f.name)).map((f) => [f.name, f.role]));
if (target) { const t = v.files.find((f) => f.name === target); note(!!t && /\.docx$/i.test(t.name) && t.role === "evidence", `review target ${target}: present=${!!t}, DOCX, role=${t?.role} (evidence expected)`); }
const bpath = `${D}/baseline.json`;
if (arm === "J0" && !existsSync(bpath)) {
  writeFileSync(bpath, JSON.stringify({ recordedFrom: c.id, files: v.files.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role })), target: target ?? null }, null, 1)); console.log("baseline (J0 event set) recorded from", c.id);
} else if (existsSync(bpath)) {
  const b = JSON.parse(readFileSync(bpath, "utf8"));
  const missing = b.files.filter((e) => !v.files.some((f) => f.name === e.name && f.sha256 === e.sha256 && f.role === e.role));
  note(missing.length === 0, `the ${b.files.length} baseline event files (name, sha256, role) are all present and identical${missing.length ? ": missing/different " + missing.map((e) => e.name) : ""}`);
  const extra = v.files.filter((f) => !b.files.some((e) => e.name === f.name));
  if (arm === "J0") note(extra.length === 0, "no file beyond the baseline event set");
  else note(extra.length === 6 && extra.every((f) => f.role === "reference"), `${extra.length} additional file(s), all reference (6 knowledge files expected): ${extra.map((f) => f.name).join(", ")}`);
  if (b.target && target) note(b.target === target, `review target identical to the baseline (${b.target})`);
}
if (scopeFile) {
  const d = sha(Buffer.from(readFileSync(scopeFile, "utf8").trim(), "utf8")), sp = `${D}/scope.sha256`;
  if (meta?.scopeSha256) note(d === meta.scopeSha256, `scope text digest equals the manifest's frozen scope digest (${d.slice(0, 12)}...)`);
  if (!existsSync(sp)) { writeFileSync(sp, d + "\n"); console.log("scope digest recorded:", d); } else note(readFileSync(sp, "utf8").trim() === d, `scope text digest equals the recorded one (${d.slice(0, 12)}...)`);
}
console.log(problems.length ? `\nNOT READY: ${problems.length} problem(s)` : `\nREADY: case ${c.id} verified for ${arm} (read-only; nothing started)`);
process.exit(problems.length ? 1 : 0);
