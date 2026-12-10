// kr-sol-1 AI Search lifecycle for the dedicated namespace (model-free; billed as AI Search ingestion, storage and queries).
//   node runs/kr-sol-1/index.mjs create  --confirm   namespace + instance with the frozen settings; GET read-back (any 2xx needs a read-back)
//   node runs/kr-sol-1/index.mjs upload  --confirm   18 approved originals, ONE AT A TIME, each polled to a terminal state before the next;
//                                                    an errored item gets one sync after its log is read; a required item that still
//                                                    fails stops the run (no exclusion after upload)
//   node runs/kr-sol-1/index.mjs upload --confirm --resume   after an interrupted upload: reads back the recorded items (identity, digest,
//                                                    completed), uploads only the rest into index/uploads-2.json, writes index/items.json
//   node runs/kr-sol-1/index.mjs reconcile           read-only, after dashboard uploads: every approved item once, digest, size,
//                                                    completed, recorded ids kept, nothing extra; writes reconcile.json and items.json
//   node runs/kr-sol-1/index.mjs verify  --confirm   only for completed items whose chunks_count the service omitted: one search per item
//   node runs/kr-sol-1/index.mjs probe   --confirm   at most 6 neutral operator searches (response shape, latency, approved keys only)
//   node runs/kr-sol-1/index.mjs exposure --confirm  unauthenticated access check after the probes (owner condition, Gate 2): the REST search
//                                                    and item list without a token, and every issued public-endpoint hostname; receipt
//                                                    refuses readiness unless the verdict is "passed" (inconclusive is "unverified");
//                                                    needs calibration/unauthenticated-api.json (the observed credential-less refusal)
//   node runs/kr-sol-1/index.mjs exposure --confirm --recheck   once, only after an unverified verdict: writes index/exposure-2.json from the
//                                                    unused operator query share; exposure.json is kept unchanged
//   node runs/kr-sol-1/index.mjs readback            settings + stats + items (free), compared with the frozen settings; before each
//                                                    arm-B deployment and at closure
//   node runs/kr-sol-1/index.mjs receipt             write index/receipt.json and run the readiness checker -> index/readiness.json
//   node runs/kr-sol-1/index.mjs cleanup --confirm   delete the instance, then the namespace; each GET must return 404
// Operator queries are counted in index/queries.json against plan.queryAllowance (probes 6 + verification 18 + exposure 4; an unauthenticated
// request is counted although it should be refused before any search runs). No retries of billable calls.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { createHash } from "node:crypto";
import { combineItems, errorWatermark, pollAfterRetry, reconcileItems, resumeProblems, settle } from "./upload-lib.mjs";
import { API, cloudflare, effectiveExposure, errorsOf, exposureRecheckProblems, fixtureBytes, hasEvidence, manifest, plan, readEvidence, writeEvidence } from "./common.mjs";

const NS = `/ai-search/namespaces/${plan.namespace}`;
const BASE = `${NS}/instances/${plan.instance}`;
const MIME = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", txt: "text/plain", md: "text/markdown" };
const planned = () => readEvidence("registry/index-plan.json").coverage; // [{id, file, versionId, key, size}]
const confirm = () => assert(process.argv.includes("--confirm"), "This step creates billable AI Search usage or deletes resources: add --confirm");
const log = (m) => console.log(`${new Date().toISOString()} ${m}`);

/** The frozen settings, compared field by field with the instance's actual configuration. */
export function settingsProblems(c) {
  const s = plan.instanceSettings, out = [];
  if (!c || c.id !== plan.instance) return ["instance not read back"];
  if (c.namespace !== undefined && c.namespace !== plan.namespace) out.push(`namespace ${c.namespace}`);
  if (c.source !== null || (c.type ?? null) !== null) out.push("a data source is attached");
  if (c.index_method?.vector !== true || c.index_method?.keyword !== true || c.hybrid_search_enabled !== true) out.push("hybrid index not enabled");
  if (c.fusion_method !== s.fusion_method) out.push(`fusion ${c.fusion_method}`);
  if (c.indexing_options?.use_ocr !== false || c.indexing_options?.keyword_tokenizer !== "trigram" || c.indexing_options?.file_summary === true) out.push("indexing options differ (OCR, tokenizer or file summary)");
  if (c.retrieval_options?.keyword_match_mode !== "and") out.push(`keyword match mode ${c.retrieval_options?.keyword_match_mode}`);
  if (c.score_threshold !== 0.4) out.push(`score threshold ${c.score_threshold}`);
  for (const k of ["reranking", "rewrite_query", "summarization", "cache"]) if (c[k] !== false) out.push(`${k} is ${c[k]}`);
  const p = c.public_endpoint_params;
  if (p?.enabled !== false || (c.public_endpoint_id ?? null) !== null || p?.custom_domains?.length) out.push("a public endpoint is configured");
  return out;
}

async function readConfig() {
  const r = await cloudflare("GET", BASE);
  assert(r.ok, `instance read: HTTP ${r.status} ${errorsOf(r)}`);
  return r.json.result;
}
const queries = () => ({ probes: 0, verification: 0, exposure: 0, log: [], ...(hasEvidence("index/queries.json") ? readEvidence("index/queries.json") : {}) });
/** The operator share of the 56-query allowance (probes 6 + verification 18 + exposure 4 = 28); the Worker share (28) is booked by the Worker. */
export const OPERATOR_QUERIES = (a) => a.probes + a.verification + a.exposure;
function countQuery(kind, entry, { pooled = false } = {}) {
  const q = queries();
  // An exposure re-check draws on the unused operator share instead of its own kind's limit, so the 56-query total never grows.
  if (pooled) assert(q.probes + q.verification + q.exposure < OPERATOR_QUERIES(plan.queryAllowance), `The operator query allowance (${OPERATOR_QUERIES(plan.queryAllowance)}) is used up`);
  else assert(q[kind] < plan.queryAllowance[kind], `The ${kind} query allowance (${plan.queryAllowance[kind]}) is used up`);
  q[kind]++; q.log.push({ kind, at: new Date().toISOString(), ...entry });
  writeEvidence("index/queries.json", q, { update: true });
}
/** The adapter's search options (src/product/knowledge-search.ts) through REST: the REST schema has no metadata_only (API reference, read 2026-12-10), so chunk text is returned and only its length is kept. */
export const searchBody = (query) => JSON.stringify({ query, ai_search_options: {
  retrieval: { retrieval_type: "hybrid", max_num_results: 20, return_on_failure: false },
  query_rewrite: { enabled: false }, reranking: { enabled: false }, cache: { enabled: false } } });
async function search(query) {
  return cloudflare("POST", `${BASE}/search`, searchBody(query), { "content-type": "application/json" });
}
const hitsOf = (r) => (r.json?.result?.chunks ?? []).map((c) => ({ key: c.item?.key ?? null, score: c.score ?? null, textChars: typeof c.text === "string" ? c.text.length : 0 }));

async function create() {
  confirm();
  assert(!hasEvidence("index/created.json"), "The instance was already created");
  const record = { at: new Date().toISOString(), namespace: plan.namespace, instance: plan.instance };
  let r = await cloudflare("POST", "/ai-search/namespaces", JSON.stringify({ name: plan.namespace, description: "Mira kr-sol-1 evaluation (synthetic, temporary)" }), { "content-type": "application/json" });
  record.namespaceCreate = r.status;
  writeEvidence("index/created.json", record);
  assert(r.ok, `namespace create: HTTP ${r.status} ${errorsOf(r)}`);
  r = await cloudflare("GET", NS);
  assert(r.ok, `namespace read-back: HTTP ${r.status}`);
  r = await cloudflare("POST", `${NS}/instances`, JSON.stringify({ id: plan.instance, ...plan.instanceSettings }), { "content-type": "application/json" });
  record.instanceCreate = r.status;
  writeEvidence("index/created.json", record, { update: true });
  assert(r.ok, `instance create: HTTP ${r.status} ${errorsOf(r)}`);
  const config = await readConfig();
  record.instanceConfig = config;
  record.settingsProblems = settingsProblems(config);
  writeEvidence("index/created.json", record, { update: true });
  assert.deepEqual(record.settingsProblems, [], "The instance does not have the frozen settings; stop and clean up");
  log(`namespace ${plan.namespace} and instance ${plan.instance} created and read back with the frozen settings`);
}

async function info(itemId) {
  const r = await cloudflare("GET", `${BASE}/items/${itemId}`);
  assert(r.ok, `item ${itemId}: HTTP ${r.status} ${errorsOf(r)}`);
  return r.json.result;
}
async function poll(itemId, minutes = 10, interval = 5000) {
  const until = Date.now() + minutes * 60_000;
  for (;;) {
    const item = await info(itemId);
    if (!["queued", "running"].includes(item.status)) return item;
    assert(Date.now() < until, `item ${itemId} not terminal after ${minutes} minutes`);
    await wait(interval);
  }
}

// Pacing (owner approval 2026-12-10): before each upload, nothing queued or running plus a gap; before a retry, a cooldown. The 10-minute
// cap per wait is unchanged. KR_SOL_TEST_FAST=1 shortens the gaps and poll intervals for the offline tests only (never the cap).
const FAST = process.env.KR_SOL_TEST_FAST === "1";
const PACE = { gapMs: FAST ? 5 : 20_000, cooldownMs: FAST ? 5 : 60_000, intervalMs: FAST ? 2 : 5000 };
const pause = (t) => wait(t);
async function instanceStats() {
  const r = await cloudflare("GET", `${BASE}/stats`);
  assert(r.ok, `stats: HTTP ${r.status} ${errorsOf(r)}`);
  return r.json.result;
}
async function logsOf(itemId) {
  const r = await cloudflare("GET", `${BASE}/items/${itemId}/logs`);
  return r.ok ? r.json?.result ?? [] : [];
}

/** Uploads one approved fixture; an error gets at most one retry (sync), after which a stale error state is never taken as the outcome. */
async function uploadOne(p, record, file) {
  const paced = await settle({ stats: instanceStats, gapMs: PACE.gapMs, interval: PACE.intervalMs, sleep: pause });
  assert(paced.settled, `${p.id}: the instance was still busy after 10 minutes; not uploading`);
  const doc = manifest.find((d) => d.id === p.id);
  const form = new FormData();
  form.append("file", new Blob([fixtureBytes(doc)], { type: MIME[p.key.split(".").pop()] }), p.key);
  const u = await cloudflare("POST", `${BASE}/items`, form);
  const entry = { id: p.id, key: p.key, uploadStatus: u.status, itemId: u.json?.result?.id ?? null };
  record.items.push(entry);
  writeEvidence(file, record, { update: true });
  assert(u.ok && entry.itemId, `upload ${p.id}: HTTP ${u.status} ${errorsOf(u)}`);
  let item = await poll(entry.itemId, 10, PACE.intervalMs);
  if (item.status === "error") {
    const logs = await logsOf(entry.itemId);
    entry.firstError = { status: item.status, error: item.error ?? null, logs };
    writeEvidence(file, record, { update: true });
    await pause(PACE.cooldownMs);
    // Sync Item (API reference, verified 2026-12-10): PATCH items/{item_id} with next_action INDEX; logs: GET items/{item_id}/logs.
    const sync = await cloudflare("PATCH", `${BASE}/items/${entry.itemId}`, JSON.stringify({ next_action: "INDEX" }), { "content-type": "application/json" });
    entry.syncStatus = sync.status; entry.syncError = sync.ok ? null : errorsOf(sync);
    writeEvidence(file, record, { update: true });
    assert(sync.ok, `item sync ${p.id}: HTTP ${sync.status} ${errorsOf(sync)}`);
    const after = await pollAfterRetry({ get: () => info(entry.itemId), logs: () => logsOf(entry.itemId), watermark: errorWatermark(logs),
      interval: PACE.intervalMs, sleep: pause });
    entry.retry = { basis: after.basis, observations: after.observations.length, staleObservations: after.observations.filter((o) => o.stale).length };
    item = after.item;
    if (after.timedOut) {
      Object.assign(entry, { status: "unresolved", chunks_count: null });
      writeEvidence(file, record, { update: true });
      assert.fail(`${p.id}: the retry produced no observable outcome within 10 minutes (stale ${item.status}); stop`);
    }
  }
  Object.assign(entry, { status: item.status, chunks_count: item.chunks_count ?? null, key: item.key, file_size: item.file_size ?? null });
  writeEvidence(file, record, { update: true });
  log(`${p.id} ${item.status} chunks ${item.chunks_count ?? "not reported"}${entry.retry ? ` (after its one retry: ${entry.retry.basis})` : ""}`);
  assert.equal(item.key, p.key, `${p.id}: the indexed key differs from the approved key`);
  assert.equal(item.status, "completed", `${p.id} is required and did not index (${item.status}); stop: no exclusion after upload`);
}

async function upload() {
  confirm();
  assert(hasEvidence("index/created.json"), "Create the instance first");
  if (process.argv.includes("--resume")) return resume();
  assert(!hasEvidence("index/uploads.json"), "Uploads were already recorded (an interrupted upload continues with --resume)");
  const record = { at: new Date().toISOString(), items: [] };
  writeEvidence("index/uploads.json", record);
  for (const p of planned()) await uploadOne(p, record, "index/uploads.json");
  writeEvidence("index/items.json", { at: new Date().toISOString(), source: "index/uploads.json", items: record.items.map((e) => ({ ...e, retriesUsed: e.syncStatus !== undefined ? 1 : 0, source: "index/uploads.json" })) });
  log("all 18 approved originals completed");
}

/**
 * upload --resume: after an interrupted upload. Reads back every recorded item and refuses unless each is the approved, completed fixture
 * and the instance holds nothing else; uploads only the remaining fixtures into index/uploads-2.json (earlier items are never retried again);
 * writes index/items.json, the combined list verify, readback and receipt use. uploads.json and the stop records stay unchanged.
 */
async function resume() {
  assert(hasEvidence("index/uploads.json"), "Nothing to resume");
  assert(!hasEvidence("index/uploads-2.json") && !hasEvidence("index/items.json"), "The resume was already recorded");
  const first = readEvidence("index/uploads.json"), all = planned();
  const readback = [];
  for (const e of first.items) {
    const it = await info(e.itemId);
    readback.push({ id: e.id, itemId: it.id ?? e.itemId, key: it.key, status: it.status, chunks_count: it.chunks_count ?? null, file_size: it.file_size ?? null });
  }
  const listed = await cloudflare("GET", `${BASE}/items?per_page=50`);
  assert(listed.ok, `item list: HTTP ${listed.status}`);
  const localDigests = Object.fromEntries(first.items.map((e) => [e.id, createHash("sha256").update(fixtureBytes(manifest.find((d) => d.id === e.id))).digest("hex")]));
  const instanceKeys = (listed.json?.result ?? []).map((i) => i.key);
  const problems = resumeProblems({ planned: all, first, readback, localDigests, instanceKeys });
  writeEvidence("index/resume-readback.json", { at: new Date().toISOString(), readback, localDigests, instanceKeys, problems,
    retriesUsed: Object.fromEntries(first.items.map((e) => [e.id, e.syncStatus !== undefined ? 1 : 0])) });
  assert.deepEqual(problems, [], `Resume refused: ${problems.join("; ")}`);
  log(`read back ${readback.map((r) => `${r.id} ${r.status} ${r.chunks_count} chunks`).join(", ")}: identities, digests and status confirmed`);
  const remaining = all.slice(first.items.length);
  const record = { at: new Date().toISOString(), resumes: "index/uploads.json", items: [] };
  writeEvidence("index/uploads-2.json", record);
  for (const p of remaining) await uploadOne(p, record, "index/uploads-2.json");
  const combined = combineItems({ planned: all, first, readback, second: record });
  assert.deepEqual(combined.problems, [], `Combined item list refused: ${combined.problems.join("; ")}`);
  writeEvidence("index/items.json", { at: new Date().toISOString(), sources: ["index/uploads.json", "index/resume-readback.json", "index/uploads-2.json"], items: combined.items });
  log(`all ${combined.items.length} approved originals completed (${first.items.length} before the interruption, ${remaining.length} resumed)`);
}

/**
 * reconcile: after the owner uploaded the rest through the dashboard (2026-12-10), with the resume stopped after K05. Read-only (item list,
 * items, logs, stats; no search, no upload, no sync). Writes index/reconcile.json and, only when every check passes, index/items.json.
 */
async function reconcile() {
  assert(!hasEvidence("index/items.json"), "The combined item list was already written");
  // The first reconcile.json compared the item checksum with the local MD5, a wrong assumption (all 18 differed, the script's byte-verified
  // uploads included). It is kept; one corrected run writes reconcile-2.json, only if checksum mismatches were its only problems.
  let file = "index/reconcile.json";
  if (hasEvidence(file)) {
    const prior = readEvidence(file);
    assert(prior.problems.length && prior.problems.every((x) => /checksum .* differs from the local MD5/.test(x)), "The reconciliation was already recorded");
    assert(!hasEvidence("index/reconcile-2.json"), "The corrected reconciliation was already recorded");
    file = "index/reconcile-2.json";
  }
  const first = readEvidence("index/uploads.json"), second = readEvidence("index/uploads-2.json"), readback = readEvidence("index/resume-readback.json");
  assert.deepEqual(readback.problems, [], "The resume read-back did not pass");
  const s = await instanceStats();
  assert(s.queued === 0 && s.running === 0, `The instance is still busy (queued ${s.queued}, running ${s.running})`);
  const listed = await cloudflare("GET", `${BASE}/items?per_page=50`);
  assert(listed.ok, `item list: HTTP ${listed.status}`);
  assert((listed.json?.result_info?.total_count ?? -1) === (listed.json?.result ?? []).length, "The item list is paginated or incomplete");
  const live = listed.json.result;
  const logsById = {};
  for (const i of live) logsById[i.id] = await logsOf(i.id);
  const all = planned();
  const local = Object.fromEntries(all.map((p) => { const b = fixtureBytes(manifest.find((d) => d.id === p.id));
    return [p.id, { sha256: createHash("sha256").update(b).digest("hex") }]; }));
  const recorded = [
    ...first.items.map((e) => ({ id: e.id, itemId: e.itemId, retriesUsed: e.syncStatus !== undefined ? 1 : 0, firstError: e.firstError ?? null, source: "uploads.json + index/resume-readback.json" })),
    ...second.items.map((e) => ({ id: e.id, itemId: e.itemId, retriesUsed: e.syncStatus !== undefined ? 1 : 0, firstError: e.firstError ?? null, source: "index/uploads-2.json" }))];
  const r = reconcileItems({ planned: all, recorded, live, logsById, local });
  writeEvidence(file, { at: new Date().toISOString(), ...(file.endsWith("-2.json") ? { supersedes: { file: "index/reconcile.json",
    reason: "the item checksum is undocumented and is not a content MD5; it is recorded, not compared" } } : {}), stats: { ...s, engine: undefined }, total: live.length, problems: r.problems,
    note: "Resume stopped by the owner after K05 (11:13:02); the owner uploaded the remaining items through the dashboard under their index keys",
    items: r.items ?? live.map((i) => ({ key: i.key, status: i.status, chunks_count: i.chunks_count ?? null })) });
  assert.deepEqual(r.problems, [], `Reconciliation refused: ${r.problems.join("; ")}`);
  writeEvidence("index/items.json", { at: new Date().toISOString(), sources: ["index/uploads.json", "index/resume-readback.json", "index/uploads-2.json", file], items: r.items });
  log(`reconciled ${r.items.length} items: ${r.items.filter((i) => i.source.startsWith("dashboard")).length} from the dashboard; service-side errors ${r.items.reduce((a, i) => a + i.serviceLog.errors.length, 0)}`);
}

/** The item list for verify, readback and receipt: the combined list once written, never the interrupted uploads.json alone. */
function itemList() {
  assert(hasEvidence("index/items.json"), "No complete item list (index/items.json): finish upload or upload --resume first");
  return readEvidence("index/items.json").items;
}

async function verify() {
  confirm();
  const uploads = itemList();
  const pending = uploads.filter((i) => i.status === "completed" && (i.chunks_count === null || i.chunks_count === undefined));
  assert(pending.length <= plan.queryAllowance.verification, "More verification queries than allowed");
  const done = hasEvidence("index/verification.json") ? readEvidence("index/verification.json") : [];
  for (const item of pending) {
    if (done.some((v) => v.key === item.key)) continue;
    const query = manifest.find((d) => d.id === item.id).title; // registry title only; never evaluator material
    countQuery("verification", { id: item.id, query });
    const r = await search(query);
    done.push({ id: item.id, key: item.key, query, status: r.status, ms: r.ms, chunks: r.ok ? hitsOf(r) : [] });
    writeEvidence("index/verification.json", done, { update: true });
    log(`${item.id}: verification search HTTP ${r.status}, own key ${done.at(-1).chunks.some((c) => c.key === item.key && c.textChars > 0) ? "found" : "NOT found"}`);
  }
}

async function probe() {
  confirm();
  const approved = new Set(planned().map((p) => p.key));
  const results = hasEvidence("index/probes.json") ? readEvidence("index/probes.json") : [];
  for (const query of plan.probes.slice(results.length)) {
    countQuery("probes", { query });
    const r = await search(query);
    const hits = r.ok ? hitsOf(r) : [];
    results.push({ query, status: r.status, ms: r.ms, shape: Object.keys(r.json?.result ?? {}), hits, unapproved: hits.filter((h) => !approved.has(h.key)).length });
    writeEvidence("index/probes.json", results, { update: true });
    assert(r.ok, `probe: HTTP ${r.status} ${errorsOf(r)}`);
    assert.equal(results.at(-1).unapproved, 0, "A probe returned a key outside the approved inventory");
  }
  log(`${results.length} probes; hits: ${results.map((x) => x.hits.length).join(", ")}`);
}

// ---- exposure (owner condition for Gate 2) ------------------------------------------------------------------------------------------------
// Sources (Cloudflare docs, read 2026-12-10): a public endpoint hostname <id>.search.ai.cloudflare.com (ns-<id> for a namespace) is generated
// the first time the endpoint is enabled and is never rotated; a disabled endpoint answers 404 with 60003 or 60004, a disabled search path 401
// with 60008, a disabled default domain 404 with 60018. A REST call without credentials: the AI Search error page documents 401 with 10000;
// the live calibration (calibration/unauthenticated-api.json, 2026-12-10) observed the API gateway's 400 with 9106 ("Missing X-Auth-Key,
// X-Auth-Email or Authorization headers") before any resource lookup. Only those two shapes are authentication refusals.
// A response is "denied" only on such an explicit refusal with no content; any content is "exposed"; everything else (malformed request, DNS
// or network failure, rate limit, unknown code) is "inconclusive" and never counts as a pass.
export const DOCUMENTED_AUTH_REFUSAL = { status: 401, code: 10000 };
export const DISABLED_CODES = { 404: new Set([60003, 60004, 60018]), 401: new Set([60008]) };
const codesOf = (json) => (Array.isArray(json?.errors) ? json.errors : []).map((e) => Number(e?.code)).filter(Number.isFinite);
/** True when a response body carries search results, completions, items or chunk text in any of the documented shapes. */
export function carriesContent(json) {
  const r = json?.result;
  if (Array.isArray(r) && r.length) return true;
  if (r && typeof r === "object" && (r.chunks?.length || r.data?.length || r.choices?.length || r.items?.length || typeof r.text === "string")) return true;
  return !!(json?.chunks?.length || json?.data?.length || json?.choices?.length);
}
/** The refusal shapes accepted as authentication denial: the documented one and those observed by the live calibration. */
export function refusalShapes(calibration) {
  const observed = (calibration?.responses ?? []).filter((r) => r.success === false && !r.resultPresent && r.codes?.length === 1)
    .map((r) => ({ status: r.status, code: r.codes[0] }));
  return [DOCUMENTED_AUTH_REFUSAL, ...observed];
}
/** An unauthenticated REST call, judged against an authenticated control that proved the same request well-formed and content-bearing. */
export function classifyRest(response, control, shapes = [DOCUMENTED_AUTH_REFUSAL]) {
  if (response?.error) return { class: "inconclusive", reason: `request failed: ${response.error}` };
  if (carriesContent(response?.json)) return { class: "exposed", reason: `HTTP ${response.status} returned content without credentials` };
  if (!control?.ok) return { class: "inconclusive", reason: "no authenticated control proved the request well-formed" };
  const codes = codesOf(response?.json);
  if (codes.length === 1 && shapes.some((x) => x.status === response?.status && x.code === codes[0])) return { class: "denied", reason: `HTTP ${response.status}, authentication refusal ${codes[0]}` };
  return { class: "inconclusive", reason: `HTTP ${response?.status}, codes ${codes.join(",") || "none"}: not a known authentication refusal` };
}
/** A request to an issued public-endpoint hostname. */
export function classifyPublic(response) {
  if (response?.error) return { class: "inconclusive", reason: `request failed: ${response.error}` };
  if (carriesContent(response?.json)) return { class: "exposed", reason: `HTTP ${response.status} returned content` };
  const codes = codesOf(response?.json);
  if (DISABLED_CODES[response?.status] && codes.some((c) => DISABLED_CODES[response.status].has(c))) return { class: "denied", reason: `HTTP ${response.status}, disabled (${codes.join(",")})` };
  return { class: "inconclusive", reason: `HTTP ${response?.status}, codes ${codes.join(",") || "none"}: not a documented disabled response` };
}
/** Whether a public hostname was ever issued, from an authenticated configuration read-back. */
export function issuedEndpoint(config) {
  if (!config) return { known: false, reason: "configuration not read back" };
  const id = config.public_endpoint_id ?? null, p = config.public_endpoint_params ?? null;
  return { known: true, id, enabled: p?.enabled === true, customDomains: p?.custom_domains ?? [], defaultDomainEnabled: p?.default_domain_enabled ?? null };
}
/** passed: every check denied or no hostname issued; exposed: any exposure; unverified: anything else. */
export function exposureVerdict(checks) {
  if (checks.some((c) => c.class === "exposed")) return "exposed";
  return checks.length && checks.every((c) => c.class === "denied" || c.class === "not-issued") ? "passed" : "unverified";
}

async function anonymous(url, init = {}) {
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000), redirect: "manual" });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, json, contentType: r.headers.get("content-type"), bytes: text.length };
  } catch (e) { return { error: e.cause?.code ?? e.name ?? "fetch failed" }; }
}
/** The response kept as evidence: status, error codes and whether content was carried; never the content itself. */
const outline = (r) => r?.error ? { error: r.error } : { status: r.status, codes: codesOf(r.json), content: carriesContent(r.json), contentType: r.contentType, bytes: r.bytes };

async function exposure() {
  confirm();
  const recheck = process.argv.includes("--recheck");
  const file = recheck ? "index/exposure-2.json" : "index/exposure.json";
  const first = hasEvidence("index/exposure.json") ? readEvidence("index/exposure.json") : null;
  if (recheck) {
    const problems = exposureRecheckProblems(first, hasEvidence("index/exposure-2.json") ? readEvidence("index/exposure-2.json") : null);
    assert.deepEqual(problems, [], `Exposure re-check refused: ${problems.join("; ")}`);
  } else assert(!first, "The exposure check was already recorded (an unverified verdict allows one --recheck)");
  const count = (entry) => countQuery("exposure", entry, { pooled: recheck });
  const approved = new Set(planned().map((p) => p.key));
  assert(hasEvidence("calibration/unauthenticated-api.json"), "The refusal calibration is missing");
  const shapes = refusalShapes(readEvidence("calibration/unauthenticated-api.json"));
  // Positive control: an authenticated search with the same body returned approved text (so the request is well-formed and content exists).
  // First a probe, then a verification search; only if neither returned approved text, one dedicated control search (counted as exposure).
  const contentful = (hits) => (hits ?? []).some((h) => approved.has(h.key) && h.textChars > 0);
  let control = (hasEvidence("index/probes.json") ? readEvidence("index/probes.json") : []).filter((p) => p.status === 200 && contentful(p.hits))
    .map((p) => ({ source: "probe", query: p.query }))[0];
  control ??= (hasEvidence("index/verification.json") ? readEvidence("index/verification.json") : []).filter((v) => v.status === 200 && contentful(v.chunks))
    .map((v) => ({ source: "verification", query: v.query }))[0];
  if (!control && recheck && first.control) control = { ...first.control, reused: "index/exposure.json" }; // the first run's control, not repeated
  if (!control) {
    const item = planned()[0], doc = manifest.find((d) => d.id === item.id);
    count({ query: doc.title, surface: "authenticated-control" });
    const r = await search(doc.title);
    if (r.ok && contentful(hitsOf(r))) control = { source: "dedicated", query: doc.title };
  }
  const record = { at: new Date().toISOString(), ...(recheck ? { recheckOf: { file: "index/exposure.json", verdict: first.verdict, at: first.at,
    inconclusive: first.checks.filter((c) => c.class === "inconclusive").map((c) => ({ surface: c.surface, reason: c.reason })) } } : {}),
    refusalShapes: shapes, control: control ?? null, checks: [] };
  const add = (check) => { record.checks.push(check); writeEvidence(file, record, { update: true }); log(`${check.surface}: ${check.class} (${check.reason})`); };
  writeEvidence(file, record);

  // 1. REST search without credentials, the exact control request.
  if (control) {
    count({ query: control.query, surface: "rest-search-unauthenticated" });
    const r = await anonymous(`${API}${BASE}/search`, { method: "POST", headers: { "content-type": "application/json" }, body: searchBody(control.query) });
    add({ surface: "rest-search-unauthenticated", response: outline(r), ...classifyRest(r, { ok: true }, shapes) });
  } else add({ surface: "rest-search-unauthenticated", class: "inconclusive", reason: "no successful authenticated probe to serve as the control" });

  // 2. Item metadata (keys carry version identities and digests) without credentials; the authenticated list is the control. Not a query.
  const listed = await cloudflare("GET", `${BASE}/items?per_page=50`);
  const items = await anonymous(`${API}${BASE}/items?per_page=50`);
  add({ surface: "rest-items-unauthenticated", response: outline(items), ...classifyRest(items, { ok: listed.ok && (listed.json?.result ?? []).length > 0 }, shapes) });

  // 3. Public endpoint and default-domain hostnames: probed where Cloudflare issued one; otherwise no hostname exists to answer.
  const instance = issuedEndpoint((await cloudflare("GET", BASE)).json?.result);
  const nsRead = await cloudflare("GET", NS);
  const namespace = issuedEndpoint(nsRead.ok ? nsRead.json?.result : null);
  record.endpoints = { instance, namespace };
  for (const [scope, e, host] of [["instance", instance, (id) => `${id}.search.ai.cloudflare.com`], ["namespace", namespace, (id) => `${String(id).startsWith("ns-") ? "" : "ns-"}${id}.search.ai.cloudflare.com`]]) {
    const surface = `public-endpoint-${scope}`;
    if (!e.known) { add({ surface, class: "inconclusive", reason: e.reason }); continue; }
    if (e.customDomains.length) add({ surface: `${surface}-custom-domain`, class: "exposed", reason: `custom domains configured: ${e.customDomains.length}` });
    if (e.id === null) {
      add({ surface, class: e.enabled ? "inconclusive" : "not-issued", reason: e.enabled ? "enabled without an identifier" : "no public endpoint identifier was ever issued, so no default or public hostname exists" });
      continue;
    }
    count({ query: control?.query ?? "exposure", surface });
    const r = await anonymous(`https://${host(e.id)}/search`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: control?.query ?? "monitoring visit" }] }) });
    add({ surface, hostname: host(e.id), response: outline(r), ...classifyPublic(r) });
  }
  record.verdict = exposureVerdict(record.checks);
  // Kept apart: an observed refusal (denied), an endpoint never issued (from the authenticated read-back), and anything unverified.
  record.summary = Object.fromEntries(["denied", "not-issued", "inconclusive", "exposed"].map((k) => [k, record.checks.filter((c) => c.class === k).map((c) => c.surface)]));
  writeEvidence(file, record, { update: true });
  log(`exposure verdict${recheck ? " (re-check)" : ""}: ${record.verdict}`);
  assert.equal(record.verdict, "passed", record.verdict === "exposed" ? "Indexed content or metadata is reachable without credentials: stop and clean up"
    : recheck ? "Exposure still unverified after the re-check: stop and clean up" : "Exposure could not be verified: not passed (one documented --recheck is allowed)");
}

async function readback() {
  const label = process.argv[3];
  assert.match(label ?? "", /^[a-z0-9-]{1,30}$/, "readback <label>");
  const config = await readConfig();
  const stats = await cloudflare("GET", `${BASE}/stats`);
  const items = await cloudflare("GET", `${BASE}/items?per_page=50`);
  const record = { label, at: new Date().toISOString(), instanceConfig: config, settingsProblems: settingsProblems(config), stats: stats.json?.result ?? stats.status,
    items: (items.json?.result ?? []).map((i) => ({ key: i.key, status: i.status, chunks_count: i.chunks_count ?? null })) };
  writeEvidence(`index/readback-${label}.json`, record);
  assert.deepEqual(record.settingsProblems, [], "The instance settings changed");
  assert.equal(record.items.length, planned().length, "The instance holds a different number of items");
  log(`settings unchanged; ${record.items.length} items`);
}

async function receipt() {
  const effective = effectiveExposure(hasEvidence("index/exposure.json") ? readEvidence("index/exposure.json") : null,
    hasEvidence("index/exposure-2.json") ? readEvidence("index/exposure-2.json") : null);
  assert.equal(effective.verdict, "passed", `Readiness needs a passed exposure check (effective verdict ${effective.verdict})`);
  const config = await readConfig(); // the actual settings now, not the creation response
  const latest = itemList();
  const verification = hasEvidence("index/verification.json") ? readEvidence("index/verification.json")
    .map(({ key, query, chunks }) => ({ key, query, chunks: chunks.map(({ key: k, textChars }) => ({ key: k, textChars })) })) : [];
  writeEvidence("index/receipt.json", { exposure: effective, instanceConfig: config, items: latest.map((i) => ({ key: i.key, status: i.status, chunks_count: i.chunks_count,
    error: i.firstError?.error ?? null })), verification });
  let out;
  try { out = execFileSync(process.execPath, ["scripts/knowledge-rag-readiness.mjs", fileURLToPath(new URL("registry/registry.json", import.meta.url)),
    fileURLToPath(new URL("index/receipt.json", import.meta.url))], { encoding: "utf8" }); }
  catch (e) { out = e.stdout; }
  const report = JSON.parse(out);
  writeEvidence("index/readiness.json", report);
  log(`readiness: ${report.ready ? "READY" : "NOT READY"}; settings ${report.settingsVerified}; verification queries ${report.verificationQueries}`);
  if (!report.ready) process.exitCode = 1;
}

async function cleanup() {
  confirm();
  const record = { at: new Date().toISOString() };
  let r = await cloudflare("DELETE", BASE); record.instanceDelete = r.status;
  r = await cloudflare("GET", BASE); record.instanceAfter = r.status;
  r = await cloudflare("DELETE", NS); record.namespaceDelete = r.status;
  r = await cloudflare("GET", NS); record.namespaceAfter = r.status;
  writeEvidence(`index/cleanup-${Date.now()}.json`, record);
  log(`cleanup ${JSON.stringify(record)}`);
  assert(record.instanceAfter === 404 && record.namespaceAfter === 404, "Deletion not confirmed by 404 read-backs");
}

const commands = { create, upload, reconcile, verify, probe, exposure, readback, receipt, cleanup };
const command = commands[process.argv[2]];
if (/[\\/]kr-sol-1[\\/]index\.mjs$/.test(process.argv[1] ?? "")) {
  if (!command) throw new Error(`usage: ${Object.keys(commands).join("|")}`);
  await command();
}
