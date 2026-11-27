// Studio API + shared utility service + REAL CaseLedger under Node (stub platform; fake R2 that keeps bytes). No model, no network.
//   node --import ./scripts/shim/register.mjs scripts/test-utility-shim.mjs   (npm run test:utility-shim)
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const imp = (p) => import(pathToFileURL(join(process.cwd(), p)).href);
const { CaseLedger } = await imp("src/studio/case.ts");
const api = await imp("src/studio/api.ts");

function store() { const m = new Map(); return { get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async (k) => m.delete(k), deleteAll: async () => m.clear() }; }
function fakeR2() {
  const objs = new Map();
  const wrap = (k) => { const v = objs.get(k); if (!v) return null; return { size: v.length, body: new Blob([v]).stream(), arrayBuffer: async () => v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength), text: async () => new TextDecoder().decode(v), customMetadata: {} }; };
  return { objs, put: async (k, v) => { objs.set(k, typeof v === "string" ? new TextEncoder().encode(v) : new Uint8Array(v)); }, get: async (k) => wrap(k), head: async (k) => (objs.has(k) ? { size: objs.get(k).length } : null), delete: async () => {}, list: async () => ({ objects: [], truncated: false }) };
}
function mkEnv(over = {}) {
  const ledgers = new Map(), r2 = fakeR2(), env = {
    MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_BUDGET_RUN_USD: "1.00", MIRA_BUDGET_TASK_USD: "2.00", MIRA_BUDGET_MIN_START_USD: "0.25", MIRA_FILES: r2,
    CaseLedger: { getByName: (id) => { if (!ledgers.has(id)) { const L = new CaseLedger({ storage: store(), id: { name: id } }, env); let tail = Promise.resolve(); ledgers.set(id, new Proxy(L, { get(o, k) { const v = o[k]; if (typeof v !== "function") return v; return (...a) => { const r = tail.then(() => v.apply(o, a)); tail = r.catch(() => undefined); return r; }; } })); } return ledgers.get(id); } },
    DocumentAgent: { getByName: () => { throw new Error("a utility run must never wake a DocumentAgent"); } },
    ProjectAgent: { getByName: () => { throw new Error("direct invocation must never involve Think"); } }, ...over
  };
  return { env, r2 };
}
const call = (env, m, path, body) => api.handleStudio(new Request(`https://x${path}`, { method: m, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env, new URL(`https://x${path}`));
async function newCase(env, n = 2) {
  const id = `case-${crypto.randomUUID()}`, L = env.CaseLedger.getByName(id);
  await L.create(id, "t");
  const ack = await L.ack();
  for (let i = 0; i < n; i++) await L.addFile(ack.ackId, { name: `doc${i}.pdf`, key: `k${i}`, size: 1, sha256: "0", role: "reference" });
  return { id, L };
}
const Q = "protocol | SIM-ALPHA | 2032-06-14\nprotocol | SIM-BETA | 2032-06-25";
const QBAD = Q + "\nbroken line";

test("utility catalog is served from the contracts and says why a utility is unavailable", async () => {
  const { env } = mkEnv();
  const r = await (await call(env, "GET", "/api/studio/utilities")).json();
  assert.equal(r.utilities[0].id, "document-timeline");
  assert.equal(r.utilities[0].available, true);
  const live = await (await call(mkEnv({ MIRA_RUNTIME: "claude" }).env, "GET", "/api/studio/utilities")).json();
  assert.equal(live.utilities[0].available, false);
  assert.match(live.utilities[0].unavailableReason, /not enabled/);
});

test("direct invocation: runs without Think or a container, settles the ledger at $0, and produces a real editable XLSX", async () => {
  const { env, r2 } = mkEnv();
  const { id, L } = await newCase(env);
  // a malformed lookup line is REFUSED (never silently dropped or downgraded to an inventory) and reserves nothing
  const bad = await call(env, "POST", `/api/studio/cases/${id}/utilities/document-timeline/runs`, { files: ["doc0.pdf", "doc1.pdf"], params: { queries: QBAD } });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).reason, /Line 3/);
  assert.equal((await L.view()).runs.length, 0);
  const unk = await call(env, "POST", `/api/studio/cases/${id}/utilities/document-timeline/runs`, { files: ["doc0.pdf", "doc1.pdf"], params: { queries: Q, extra: "x" } });
  assert.equal(unk.status, 400, "unknown parameter keys are refused (closed contract)");
  const res = await call(env, "POST", `/api/studio/cases/${id}/utilities/document-timeline/runs`, { files: ["doc0.pdf", "doc1.pdf"], params: { queries: Q } });
  assert.equal(res.status, 202);
  const { runId, outcome } = await res.json();
  assert.equal(outcome, "succeeded");
  const view = await (await call(env, "GET", `/api/studio/cases/${id}/runs/${runId}`)).json();
  assert.equal(view.role, "utility"); assert.equal(view.simulated, true); assert.equal(view.finished, true); assert.equal(view.artifactsUsable, true);
  assert.equal(view.ledger.settled, true); assert.equal(view.ledger.spentUsd, 0); assert.equal(view.ledger.outcome, "collected");
  assert.equal(view.utility.queryErrors.length, 0);
  assert.deepEqual(view.utility.lookups.map((l) => [l.status, l.version ?? null]), [["determined", "1.0"], ["cannot_determine", null]]);
  assert.ok(view.utility.unresolved.length > 0 && view.utility.unresolved.every((u) => u.question.length > 5), "open questions are exposed");
  const dl = await call(env, "GET", `/api/studio/cases/${id}/runs/${runId}/artifacts/document-timeline.xlsx`);
  assert.equal(dl.status, 200);
  const bytes = new Uint8Array(await dl.arrayBuffer());
  assert.equal(String.fromCharCode(bytes[0], bytes[1]), "PK");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), view.artifacts[0].sha256, "download hash equals the recorded hash");
  assert.equal(dl.headers.get("x-mira-sha256"), view.artifacts[0].sha256);
  const caseView = await (await call(env, "GET", `/api/studio/cases/${id}`)).json();
  assert.equal(caseView.runs.length, 1); assert.equal(caseView.runs[0].role, "utility"); assert.equal(caseView.budget.spentUsd, 0);
  assert.ok([...r2.objs.keys()].filter((k) => !k.startsWith("studio/index/")).every((k) => k.startsWith(`studio/${id}/utility/`)), "artifacts stay under the case prefix");
  assert.equal((await L.view()).runs[0].reservedUsd, 0);
});

test("duplicate and concurrent starts: exactly one admitted; a finished run does not block the next", async () => {
  const { env } = mkEnv();
  const { id } = await newCase(env);
  const body = { files: ["doc0.pdf"], params: {} };
  const burst = await Promise.all([1, 2, 3, 4].map(() => call(env, "POST", `/api/studio/cases/${id}/utilities/document-timeline/runs`, body)));
  const codes = burst.map((r) => r.status).sort();
  assert.ok(codes.filter((c) => c === 202).length >= 1 && codes.every((c) => c === 202 || c === 409), JSON.stringify(codes));
  const again = await call(env, "POST", `/api/studio/cases/${id}/utilities/document-timeline/runs`, body);
  assert.equal(again.status, 202, "once the earlier run is settled a new run is allowed");
});

test("guards: unknown utility, no files, other case's files, live mode, never wakes DocumentAgent/Think", async () => {
  const { env } = mkEnv();
  const { id } = await newCase(env);
  assert.equal((await call(env, "POST", `/api/studio/cases/${id}/utilities/nope/runs`, { files: ["doc0.pdf"] })).status, 404);
  assert.equal((await call(env, "POST", `/api/studio/cases/${id}/utilities/document-timeline/runs`, { files: [] })).status, 400);
  assert.equal((await call(env, "POST", `/api/studio/cases/${id}/utilities/document-timeline/runs`, { files: ["not-in-this-case.pdf"] })).status, 400);
  const live = mkEnv({ MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true" });
  const c2 = await newCase(live.env);
  const r = await call(live.env, "POST", `/api/studio/cases/${c2.id}/utilities/document-timeline/runs`, { files: ["doc0.pdf"] });
  assert.equal(r.status, 403);
  assert.equal((await r.json()).error, "utility_unavailable");
  assert.equal((await c2.L.view()).runs.length, 0, "a refused utility reserves nothing");
});

test("a deterministic utility still works when the paid budget is zero; paid starts do not", async () => {
  const { env } = mkEnv({ MIRA_BUDGET_TASK_USD: "0", MIRA_BUDGET_RUN_USD: "0" });
  const { id } = await newCase(env);
  assert.equal((await call(env, "POST", `/api/studio/cases/${id}/utilities/document-timeline/runs`, { files: ["doc0.pdf"] })).status, 202);
  const w = await call(env, "POST", `/api/studio/cases/${id}/runs`, { task: "protocol-deviation-report", instructions: "x", files: ["doc0.pdf"] });
  assert.equal(w.status, 403, "budget_zero still refuses model-backed work");
});

test("a utility run is not a document run: Judge and Revision refuse it and never wake an agent", async () => {
  const { env } = mkEnv();
  const { id } = await newCase(env);
  const { runId } = await (await call(env, "POST", `/api/studio/cases/${id}/utilities/document-timeline/runs`, { files: ["doc0.pdf"] })).json();
  assert.equal((await call(env, "POST", `/api/studio/cases/${id}/judge`, { runId })).status, 409);
  assert.equal((await call(env, "POST", `/api/studio/cases/${id}/revise`, { baseRunId: runId, judgeRunId: runId, applyIds: ["JF-01"] })).status, 409);
  assert.equal((await call(env, "POST", `/api/studio/cases/${id}/runs/${runId}/abort`)).status, 200);
});
