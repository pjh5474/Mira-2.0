// kr-sol-1 owner decisions 2 and 3: focused offline tests of the authorized re-checks (no network: index.mjs runs against exposure-stub.mjs in a
// scratch copy of the repository layout). Run: node --test runs/kr-sol-1/recheck.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { effectiveExposure, effectiveTraceCheck, exposureRecheckProblems, traceRecheckProblems } from "./common.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const stub = pathToFileURL(join(repo, "runs/kr-sol-1/exposure-stub.mjs")).href;

test("exposure re-check: only once, only after unverified; never after exposure or a pass", () => {
  assert.deepEqual(exposureRecheckProblems({ verdict: "unverified" }, null), []);
  assert.match(exposureRecheckProblems({ verdict: "exposed" }, null).join(), /terminate and clean up/);
  assert.match(exposureRecheckProblems({ verdict: "passed" }, null).join(), /only an unverified/);
  assert.match(exposureRecheckProblems({ verdict: "unverified" }, { verdict: "unverified" }).join(), /already recorded/);
  assert.match(exposureRecheckProblems(null, null).join(), /no first/);
});
test("exposure admission: the second record counts only after an unverified first verdict", () => {
  assert.deepEqual(effectiveExposure({ verdict: "passed" }, null), { verdict: "passed", source: "index/exposure.json" });
  assert.deepEqual(effectiveExposure({ verdict: "unverified" }, { verdict: "passed" }), { verdict: "passed", source: "index/exposure-2.json" });
  assert.deepEqual(effectiveExposure({ verdict: "unverified" }, { verdict: "unverified" }).verdict, "unverified");
  assert.deepEqual(effectiveExposure({ verdict: "exposed" }, { verdict: "passed" }), { verdict: "exposed", source: "index/exposure.json" }, "a pass never overrides exposure");
  assert.equal(effectiveExposure({ verdict: "unverified" }, null).verdict, "unverified");
  assert.equal(effectiveExposure(null, null).verdict, "missing");
});
test("trace-check re-check: a recorded script error only; a genuine authorization failure is never re-checked", () => {
  const failed = (name, status) => ({ passed: false, checks: [{ name: "owner, own conversation: 200 with a transcript", ok: true, detail: { status: 200 } }, { name, ok: false, detail: { status } }] });
  const reason = "the check read json.transcript where the route returns json.turns";
  assert.deepEqual(traceRecheckProblems(failed("owner, own conversation: 200 with a transcript", 200), null, reason), []);
  assert.match(traceRecheckProblems(failed("same conversation under another organization: refused, no transcript", 200), null, reason).join(), /genuine authorization failure/);
  assert.match(traceRecheckProblems(failed("no sign-in: refused before the Worker (Access), no transcript", 200), null, reason).join(), /genuine/);
  assert.match(traceRecheckProblems(failed("unknown run on the owner's conversation: 404, no reply", 200), null, reason).join(), /genuine/);
  assert.deepEqual(traceRecheckProblems(failed("same conversation under another organization: refused, no transcript", 500), null, reason), [], "a 500 is not observed access");
  assert.match(traceRecheckProblems(failed("x", 404), null, "").join(), /reason/);
  assert.match(traceRecheckProblems({ passed: true, checks: [] }, null, reason).join(), /passed/);
  assert.match(traceRecheckProblems(failed("x", 404), { passed: false }, reason).join(), /already recorded/);
  assert.deepEqual(effectiveTraceCheck({ passed: false }, { passed: true }), { passed: true, source: "trace-check-2.json" });
  assert.deepEqual(effectiveTraceCheck({ passed: true }, null), { passed: true, source: "trace-check.json" });
  assert.equal(effectiveTraceCheck({ passed: false }, null).passed, false);
  assert.equal(effectiveTraceCheck(null, null).passed, false);
});

/** A scratch copy of what index.mjs needs; evidence written there never touches the repository's runs/kr-sol-1. */
function workspace({ probes = true, operatorUsed } = {}) {
  const w = mkdtempSync(join(tmpdir(), "kr-recheck-"));
  for (const d of ["runs/kr-sol-1/registry", "runs/kr-sol-1/index", "runs/kr-sol-1/calibration", "scripts", "evals/knowledge-retrieval", "home/.mira/company-test"]) mkdirSync(join(w, d), { recursive: true });
  for (const f of ["common.mjs", "index.mjs", "upload-lib.mjs", "plan.json", "registry/index-plan.json", "calibration/unauthenticated-api.json"]) cpSync(join(repo, "runs/kr-sol-1", f), join(w, "runs/kr-sol-1", f));
  cpSync(join(repo, "scripts/lib"), join(w, "scripts/lib"), { recursive: true });
  cpSync(join(repo, "wrangler.jsonc"), join(w, "wrangler.jsonc"));
  cpSync(join(repo, "evals/knowledge-retrieval/corpus"), join(w, "evals/knowledge-retrieval/corpus"), { recursive: true });
  cpSync(join(repo, "evals/knowledge-retrieval/questions.json"), join(w, "evals/knowledge-retrieval/questions.json"));
  writeFileSync(join(w, "home/.mira/company-test/eval-api-token"), "fake");
  const key = JSON.parse(readFileSync(join(w, "runs/kr-sol-1/registry/index-plan.json"), "utf8")).coverage[0].key;
  if (probes) writeFileSync(join(w, "runs/kr-sol-1/index/probes.json"), JSON.stringify([{ query: "monitoring visit report", status: 200, ms: 1, shape: ["chunks"], hits: [{ key, score: 0.8, textChars: 120 }], unapproved: 0 }]));
  if (operatorUsed) writeFileSync(join(w, "runs/kr-sol-1/index/queries.json"), JSON.stringify({ probes: 6, verification: 18, exposure: operatorUsed - 24, log: [] }));
  return { w, key, read: (f) => existsSync(join(w, "runs/kr-sol-1", f)) ? JSON.parse(readFileSync(join(w, "runs/kr-sol-1", f), "utf8")) : null, cleanup: () => rmSync(w, { recursive: true, force: true }) };
}
function run(ws, scenario, ...args) {
  const r = spawnSync(process.execPath, ["--import", stub, "runs/kr-sol-1/index.mjs", ...args], { cwd: ws.w, encoding: "utf8",
    env: { ...process.env, USERPROFILE: join(ws.w, "home"), HOME: join(ws.w, "home"), SCENARIO: scenario, KEY: ws.key } });
  return { code: r.status, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

test("end to end: an unverified first check, one re-check that passes, the first record unchanged, the receipt admits the second", (t) => {
  const ws = workspace(); t.after(ws.cleanup);
  assert.equal(run(ws, "malformed", "exposure", "--confirm").code, 1);
  const first = ws.read("index/exposure.json");
  assert.equal(first.verdict, "unverified");
  const before = readFileSync(join(ws.w, "runs/kr-sol-1/index/exposure.json"), "utf8");
  assert.equal(run(ws, "malformed", "receipt").out.includes("effective verdict unverified"), true, "no receipt on an unverified verdict");
  const second = run(ws, "private", "exposure", "--confirm", "--recheck");
  assert.equal(second.code, 0, second.out);
  assert.equal(readFileSync(join(ws.w, "runs/kr-sol-1/index/exposure.json"), "utf8"), before, "the first record is unchanged");
  const r2 = ws.read("index/exposure-2.json");
  assert.equal(r2.verdict, "passed");
  assert.deepEqual(r2.recheckOf.inconclusive.map((c) => c.surface), ["rest-search-unauthenticated"]);
  assert.deepEqual(r2.summary, { denied: ["rest-search-unauthenticated", "rest-items-unauthenticated"], "not-issued": ["public-endpoint-instance", "public-endpoint-namespace"], inconclusive: [], exposed: [] },
    "observed denial and not-issued stay distinct");
  // The receipt now passes the exposure gate (it then needs the complete item list, which this scratch copy does not have).
  const receipt = run(ws, "private", "receipt");
  assert.doesNotMatch(receipt.out, /Readiness needs a passed exposure check/);
  assert.match(receipt.out, /No complete item list/);
  assert.match(run(ws, "private", "exposure", "--confirm", "--recheck").out, /already recorded/, "only one re-check");
  assert.equal(ws.read("queries.json"), null);
  assert.equal(JSON.parse(readFileSync(join(ws.w, "runs/kr-sol-1/index/queries.json"), "utf8")).exposure, 2, "1 in the first run + 1 in the re-check");
});
test("end to end: no re-check after confirmed exposure or a pass, and none without --recheck", (t) => {
  const exposed = workspace(); t.after(exposed.cleanup);
  assert.equal(run(exposed, "rest-open", "exposure", "--confirm").code, 1);
  assert.match(run(exposed, "private", "exposure", "--confirm", "--recheck").out, /confirmed exposure: terminate and clean up/);
  assert.equal(exposed.read("index/exposure-2.json"), null);
  const passed = workspace(); t.after(passed.cleanup);
  assert.equal(run(passed, "private", "exposure", "--confirm").code, 0);
  assert.match(run(passed, "private", "exposure", "--confirm", "--recheck").out, /only an unverified/);
  const unverified = workspace(); t.after(unverified.cleanup);
  run(unverified, "dns", "exposure", "--confirm");
  assert.match(run(unverified, "private", "exposure", "--confirm").out, /already recorded/);
});
test("end to end: a re-check after an unverified one stops (still unverified), and it never exceeds the operator share of 56 queries", (t) => {
  const still = workspace(); t.after(still.cleanup);
  run(still, "malformed", "exposure", "--confirm");
  const r = run(still, "malformed", "exposure", "--confirm", "--recheck");
  assert.equal(r.code, 1); assert.match(r.out, /still unverified after the re-check: stop and clean up/);
  // Operator share is 28 (6 + 18 + 4). With 27 used, the re-check gets one query and is refused at the next.
  const tight = workspace({ operatorUsed: 26 }); t.after(tight.cleanup);
  writeFileSync(join(tight.w, "runs/kr-sol-1/index/exposure.json"), JSON.stringify({ verdict: "unverified", at: "x", control: null, checks: [{ surface: "rest-search-unauthenticated", class: "inconclusive", reason: "r" }] }));
  writeFileSync(join(tight.w, "runs/kr-sol-1/index/queries.json"), JSON.stringify({ probes: 6, verification: 18, exposure: 3, log: [] }));
  const capped = run(tight, "issued", "exposure", "--confirm", "--recheck");
  assert.match(capped.out, /operator query allowance \(28\) is used up/);
  assert.equal(JSON.parse(readFileSync(join(tight.w, "runs/kr-sol-1/index/queries.json"), "utf8")).exposure, 4);
});
