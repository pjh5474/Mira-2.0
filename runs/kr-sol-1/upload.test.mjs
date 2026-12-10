// kr-sol-1 upload fix (owner approval 2026-12-10): stale state after a retry, pacing, upload --resume and the combined item list.
// Offline only: index.mjs runs against upload-stub.mjs in a scratch copy. Run: node --test runs/kr-sol-1/upload.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { combineItems, errorWatermark, pollAfterRetry, reconcileItems, resumeProblems, retryObservation, settle } from "./upload-lib.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const planned = JSON.parse(readFileSync(join(repo, "runs/kr-sol-1/registry/index-plan.json"), "utf8")).coverage;
const first = JSON.parse(readFileSync(join(repo, "runs/kr-sol-1/index/uploads.json"), "utf8"));
const W = errorWatermark(first.items[1].firstError.logs);

test("after a retry: a stale error is never the outcome; completed is accepted without seeing queued or running", () => {
  assert.equal(W, Date.parse("2026-12-10T10:42:52.627Z"), "the watermark is K02's recorded first-error log");
  assert.deepEqual(retryObservation({ status: "error" }, first.items[1].firstError.logs, W, false), { done: false, stale: true }, "the same log again: stale");
  assert.deepEqual(retryObservation({ status: "completed" }, [], W, false), { done: true, basis: "completed" });
  assert.deepEqual(retryObservation({ status: "running" }, [], W, false), { done: false, started: true });
  assert.equal(retryObservation({ status: "error" }, [], W, true).basis, "new-attempt-after-start");
  assert.equal(retryObservation({ status: "error" }, [{ action: "error", timestamp: "2026-12-10T10:43:30Z" }], W, false).basis, "new-attempt-log");
  assert.equal(retryObservation({ status: "error" }, [{ action: "error", timestamp: "garbage" }], W, false).stale, true);
  assert.equal(retryObservation({ status: "error" }, [{ action: "error", timestamp: "2026-12-10T10:43:30Z" }], null, false).stale, true, "no watermark: only a visible start counts");
  assert.equal(retryObservation({ status: "skipped" }, [], W, false).stale, true);
});
test("K02's actual halt replayed: the fixed poll waits through the stale error and accepts the completion", async () => {
  const seq = ["error", "running", "running", "completed"];
  const r = await pollAfterRetry({ get: async () => ({ status: seq.shift(), chunks_count: 1 }), logs: async () => first.items[1].firstError.logs, watermark: W, sleep: async () => {}, interval: 1 });
  assert.equal(r.basis, "completed"); assert.equal(r.observations[0].stale, true);
});
test("a stale state persisting to the unchanged 10-minute cap ends as stale-timeout, not as a result", async () => {
  let t = 0;
  const r = await pollAfterRetry({ get: async () => ({ status: "error" }), logs: async () => [], watermark: W, now: () => t, sleep: async (ms) => { t += ms; }, interval: 5000 });
  assert.equal(r.timedOut, true); assert.equal(r.basis, "stale-timeout");
  assert.equal(t, 10 * 60_000, "the cap is exactly 10 minutes");
  assert.equal(r.observations.length, 121);
});
test("pacing waits until nothing is queued or running, then the gap", async () => {
  const stats = [{ queued: 1, running: 0 }, { queued: 0, running: 1 }, { queued: 0, running: 0 }];
  const slept = [];
  const r = await settle({ stats: async () => stats.shift(), gapMs: 20000, interval: 5000, sleep: async (ms) => slept.push(ms) });
  assert.deepEqual(r, { settled: true }); assert.deepEqual(slept, [5000, 5000, 20000]);
  let t = 0;
  assert.deepEqual(await settle({ stats: async () => ({ queued: 0, running: 1 }), gapMs: 1, now: () => t, sleep: async (ms) => { t += ms; } }), { settled: false });
});

const live = (over = {}) => [
  { id: "K01", itemId: first.items[0].itemId, key: planned[0].key, status: "completed", chunks_count: 3, file_size: planned[0].size },
  { id: "K02", itemId: first.items[1].itemId, key: planned[1].key, status: "completed", chunks_count: 1, file_size: planned[1].size, ...over }];
const digests = { K01: planned[0].key.split("-").at(-1).split(".")[0], K02: planned[1].key.split("-").at(-1).split(".")[0] };
const keys = [planned[0].key, planned[1].key];
test("resume read-back: identity, digest, size, item id, completed status and nothing else in the instance", () => {
  assert.deepEqual(resumeProblems({ planned, first, readback: live(), localDigests: digests, instanceKeys: keys }), []);
  assert.match(resumeProblems({ planned, first, readback: live({ status: "error", chunks_count: null }), localDigests: digests, instanceKeys: keys }).join(), /K02: not completed/);
  assert.match(resumeProblems({ planned, first, readback: live(), localDigests: { ...digests, K02: "0".repeat(64) }, instanceKeys: keys }).join(), /K02: digest differs/);
  assert.match(resumeProblems({ planned, first, readback: live({ key: planned[2].key }), localDigests: digests, instanceKeys: keys }).join(), /K02: key differs/);
  assert.match(resumeProblems({ planned, first, readback: live({ file_size: 1 }), localDigests: digests, instanceKeys: keys }).join(), /K02: size/);
  assert.match(resumeProblems({ planned, first, readback: live({ itemId: "other" }), localDigests: digests, instanceKeys: keys }).join(), /item id differs/);
  assert.match(resumeProblems({ planned, first, readback: live(), localDigests: digests, instanceKeys: [...keys, planned[2].key] }).join(), /holds 3 items/);
  assert.match(resumeProblems({ planned, first: { items: [first.items[1]] }, readback: live(), localDigests: digests, instanceKeys: [keys[1]] }).join(), /not the start/);
});
test("the combined list cannot omit, duplicate, add or misidentify a fixture, and keeps K02's used retry", () => {
  const second = { items: planned.slice(2).map((p, i) => ({ id: p.id, key: p.key, itemId: `x${i}`, status: "completed", chunks_count: 2 })) };
  const ok = combineItems({ planned, first, readback: live(), second });
  assert.deepEqual(ok.problems, []); assert.equal(ok.items.length, 18);
  assert.deepEqual(ok.items.map((i) => i.id), planned.map((p) => p.id));
  assert.equal(ok.items[1].retriesUsed, 1, "K02's retry is carried over, not reset");
  assert.equal(ok.items[1].firstError.error, "vectorize_rate_limited");
  assert.equal(ok.items[0].retriesUsed, 0);
  const bad = (items) => combineItems({ planned, first, readback: live(), second: { items } }).problems.join();
  assert.match(bad(second.items.slice(1)), /K03: missing/);
  assert.match(bad([...second.items, second.items[0]]), /K03: duplicated/);
  assert.match(bad([...second.items, { ...second.items[0], id: "K99" }]), /K99: not an approved/);
  assert.match(bad([{ ...second.items[0], key: planned[3].key }, ...second.items.slice(1)]), /K03: key differs/);
  assert.match(bad([{ ...second.items[0], itemId: first.items[0].itemId }, ...second.items.slice(1)]), /item id appears twice/);
  assert.match(bad([{ ...second.items[0], status: "error" }, ...second.items.slice(1)]), /K03: error/);
  assert.match(bad([second.items[1], second.items[0], ...second.items.slice(2)]), /approved order/);
  assert.equal(combineItems({ planned, first, readback: live(), second: { items: second.items.slice(1) } }).items, null, "no list on a problem");
});

function workspace() {
  const w = mkdtempSync(join(tmpdir(), "kr-upload-"));
  for (const d of ["runs/kr-sol-1/registry", "runs/kr-sol-1/index", "scripts", "evals/knowledge-retrieval", "home/.mira/company-test"]) mkdirSync(join(w, d), { recursive: true });
  for (const f of ["common.mjs", "index.mjs", "upload-lib.mjs", "plan.json", "registry/index-plan.json", "index/created.json", "index/uploads.json", "index/stop-K02.json", "index/stop-K02-observed.json"])
    cpSync(join(repo, "runs/kr-sol-1", f), join(w, "runs/kr-sol-1", f));
  cpSync(join(repo, "scripts/lib"), join(w, "scripts/lib"), { recursive: true });
  cpSync(join(repo, "wrangler.jsonc"), join(w, "wrangler.jsonc"));
  cpSync(join(repo, "evals/knowledge-retrieval/corpus"), join(w, "evals/knowledge-retrieval/corpus"), { recursive: true });
  cpSync(join(repo, "evals/knowledge-retrieval/questions.json"), join(w, "evals/knowledge-retrieval/questions.json"));
  cpSync(join(repo, "evals/company-knowledge"), join(w, "evals/company-knowledge"), { recursive: true }); // the synthetic fixtures (bytes are uploaded)
  writeFileSync(join(w, "home/.mira/company-test/eval-api-token"), "fake");
  const ev = (f) => join(w, "runs/kr-sol-1/index", f);
  return { w, ev, read: (f) => existsSync(ev(f)) ? JSON.parse(readFileSync(ev(f), "utf8")) : null, cleanup: () => rmSync(w, { recursive: true, force: true }) };
}
function run(ws, scenario, ...args) {
  const r = spawnSync(process.execPath, ["--import", pathToFileURL(join(repo, "runs/kr-sol-1/upload-stub.mjs")).href, "runs/kr-sol-1/index.mjs", ...args], { cwd: ws.w, encoding: "utf8",
    env: { ...process.env, USERPROFILE: join(ws.w, "home"), HOME: join(ws.w, "home"), SCENARIO: scenario, KR_SOL_TEST_FAST: "1",
      PLAN: join(ws.w, "runs/kr-sol-1/registry/index-plan.json"), FIRST_IDS: JSON.stringify({ K01: first.items[0].itemId, K02: first.items[1].itemId }) } });
  return { code: r.status, out: (r.stdout ?? "") + (r.stderr ?? "") };
}
const historical = ["uploads.json", "stop-K02.json", "stop-K02-observed.json", "created.json"];

test("end to end: resume uploads only K03-K18, survives a stale error after K05's retry, keeps history unchanged, writes a complete list", (t) => {
  const ws = workspace(); t.after(ws.cleanup);
  const before = Object.fromEntries(historical.map((f) => [f, readFileSync(ws.ev(f), "utf8")]));
  const r = run(ws, "resume-ok", "upload", "--confirm", "--resume");
  assert.equal(r.code, 0, r.out);
  for (const f of historical) assert.equal(readFileSync(ws.ev(f), "utf8"), before[f], `${f} unchanged`);
  const second = ws.read("uploads-2.json");
  assert.deepEqual(second.items.map((i) => i.id), planned.slice(2).map((p) => p.id), "only K03-K18");
  const k05 = second.items.find((i) => i.id === "K05");
  assert.equal(k05.syncStatus, 200); assert.equal(k05.retry.basis, "completed"); assert.equal(k05.retry.staleObservations, 2);
  const items = ws.read("items.json").items;
  assert.deepEqual(items.map((i) => [i.id, i.key, i.status]), planned.map((p) => [p.id, p.key, "completed"]));
  assert.equal(items[1].retriesUsed, 1); assert.equal(items.find((i) => i.id === "K05").retriesUsed, 1);
  assert.deepEqual(JSON.parse(r.out.match(/SYNCS (.*)/)[1]).map((x) => x[1]), [1], "exactly one retry in the whole resume (K05's), none for K01 or K02");
  assert.equal(ws.read("resume-readback.json").problems.length, 0);
  assert.match(run(ws, "resume-ok", "upload", "--confirm", "--resume").out, /already recorded/, "resume runs once");
  assert.match(run(ws, "resume-ok", "upload", "--confirm").out, /already recorded/);
});
test("end to end: a retry that visibly starts and fails again stops the run; completion without an active state is accepted", (t) => {
  const g = workspace(); t.after(g.cleanup);
  const r = run(g, "resume-genuine", "upload", "--confirm", "--resume");
  assert.equal(r.code, 1); assert.match(r.out, /K05 is required and did not index \(error\)/);
  assert.equal(g.read("uploads-2.json").items.find((i) => i.id === "K05").retry.basis, "new-attempt-after-start");
  assert.equal(g.read("items.json"), null);
  const s = workspace(); t.after(s.cleanup);
  assert.equal(run(s, "resume-started", "upload", "--confirm", "--resume").code, 0);
});
test("end to end: resume refused when K02 is not completed or the instance holds an extra item; nothing uploaded", (t) => {
  for (const sc of ["k02-not-completed", "stray"]) {
    const ws = workspace(); t.after(ws.cleanup);
    const r = run(ws, sc, "upload", "--confirm", "--resume");
    assert.equal(r.code, 1); assert.match(r.out, /Resume refused/);
    assert.equal(ws.read("uploads-2.json"), null); assert.doesNotMatch(r.out, /POST \/items"/);
    assert.equal(ws.read("resume-readback.json").problems.length > 0, true);
  }
});
test("verify and receipt never fall back to the interrupted uploads.json", (t) => {
  const ws = workspace(); t.after(ws.cleanup);
  assert.match(run(ws, "resume-ok", "verify", "--confirm").out, /No complete item list/);
});

test("dashboard reconciliation: every approved item once, digest, size, completed, recorded ids kept, nothing extra", () => {
  const local = Object.fromEntries(planned.map((p) => [p.id, { sha256: p.key.split("-").at(-1).split(".")[0], md5: `m${p.id}` }]));
  const live = planned.map((p, i) => ({ id: `id${i}`, key: p.key, status: "completed", chunks_count: 1, file_size: p.size, checksum: `m${p.id}`, created_at: "2026-12-10 11:11:26" }));
  const recorded = [{ id: "K01", itemId: "id0", retriesUsed: 0, source: "uploads.json" }, { id: "K02", itemId: "id1", retriesUsed: 1, firstError: { error: "vectorize_rate_limited" }, source: "uploads.json" }];
  const logsById = { id1: [{ action: "error", errorType: "vectorize_rate_limited", timestamp: "2026-12-10T10:42:52Z" }, { action: "reindexed", timestamp: "2026-12-10T10:49:03Z", processingTimeMs: 900 }],
    id5: [{ action: "error", errorType: "vectorize_rate_limited", timestamp: "t1" }, { action: "reindexed", timestamp: "t2" }] };
  const ok = reconcileItems({ planned, recorded, live, logsById, local });
  assert.deepEqual(ok.problems, []); assert.equal(ok.items.length, 18);
  assert.equal(ok.items[1].retriesUsed, 1, "K02's used retry carries over");
  assert.equal(ok.items[5].source.startsWith("dashboard"), true); assert.equal(ok.items[5].retriesUsed, 0, "a dashboard item has none of our retries");
  assert.deepEqual(ok.items[5].serviceLog.errors, ["vectorize_rate_limited"], "the service's own retries are reported apart");
  const bad = (mut, more = {}) => reconcileItems({ planned, recorded, live: mut(structuredClone(live)), logsById, local, ...more }).problems.join();
  assert.match(bad((l) => l.slice(1)), /K01: 0 items/);
  assert.match(bad((l) => [...l, { ...l[4], id: "dup" }]), /K05: 2 items/);
  assert.match(bad((l) => [...l, { ...l[0], id: "x", key: "v-other.pdf" }]), /unapproved item/);
  assert.deepEqual(bad((l) => { l[6].checksum = "zz"; return l; }), "", "the undocumented checksum is recorded, not compared");
  assert.match(bad((l) => { l[6].file_size = 1; return l; }), /size/);
  assert.match(bad((l) => { l[6].status = "error"; return l; }), /not completed/);
  assert.match(bad((l) => { l[6].chunks_count = 0; return l; }), /not completed/);
  assert.match(bad((l) => { l[0].id = "other"; return l; }), /K01: item id differs/);
  assert.match(bad((l) => l, { local: { ...local, K07: { ...local.K07, sha256: "0".repeat(64) } } }), /digest/);
  assert.equal(reconcileItems({ planned, recorded, live: live.slice(1), logsById, local }).items, null, "no list on a problem");
});

test("privacy: created_by and modified_by never reach a persisted read-back", async () => {
  const { withoutPersonal } = await import("./common.mjs");
  const cfg = { success: true, result: { id: "kr-sol-1", created_by: "a@b.example", modified_by: "a@b.example", keyword_tokenizer: "trigram", nested: [{ created_by: "x@y.example", k: 1 }] } };
  const out = withoutPersonal(cfg);
  assert.doesNotMatch(JSON.stringify(out), /@|created_by|modified_by/);
  assert.equal(out.result.keyword_tokenizer, "trigram"); assert.equal(out.result.nested[0].k, 1);
});
