// kr-sol-1 AI Search lifecycle for the dedicated namespace (model-free; billed as AI Search ingestion, storage and queries).
//   node runs/kr-sol-1/index.mjs create  --confirm   namespace + instance with the frozen settings; GET read-back (any 2xx needs a read-back)
//   node runs/kr-sol-1/index.mjs upload  --confirm   18 approved originals, ONE AT A TIME, each polled to a terminal state before the next;
//                                                    an errored item gets one sync after its log is read; a required item that still
//                                                    fails stops the run (no exclusion after upload)
//   node runs/kr-sol-1/index.mjs verify  --confirm   only for completed items whose chunks_count the service omitted: one search per item
//   node runs/kr-sol-1/index.mjs probe   --confirm   at most 6 neutral operator searches (response shape, latency, approved keys only)
//   node runs/kr-sol-1/index.mjs readback            settings + stats + items (free), compared with the frozen settings; before each
//                                                    arm-B deployment and at closure
//   node runs/kr-sol-1/index.mjs receipt             write index/receipt.json and run the readiness checker -> index/readiness.json
//   node runs/kr-sol-1/index.mjs cleanup --confirm   delete the instance, then the namespace; each GET must return 404
// Operator queries are counted in index/queries.json against plan.queryAllowance (probes 6 + verification 18). No retries of billable calls.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { cloudflare, errorsOf, fixtureBytes, hasEvidence, manifest, plan, readEvidence, writeEvidence } from "./common.mjs";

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
const queries = () => hasEvidence("index/queries.json") ? readEvidence("index/queries.json") : { probes: 0, verification: 0, log: [] };
function countQuery(kind, entry) {
  const q = queries();
  assert(q[kind] < plan.queryAllowance[kind], `The ${kind} query allowance (${plan.queryAllowance[kind]}) is used up`);
  q[kind]++; q.log.push({ kind, at: new Date().toISOString(), ...entry });
  writeEvidence("index/queries.json", q, { update: true });
}
/** The adapter's search options (src/product/knowledge-search.ts) through REST: the REST schema has no metadata_only (API reference, read 2026-12-10), so chunk text is returned and only its length is kept. */
async function search(query) {
  return cloudflare("POST", `${BASE}/search`, JSON.stringify({ query, ai_search_options: {
    retrieval: { retrieval_type: "hybrid", max_num_results: 20, return_on_failure: false },
    query_rewrite: { enabled: false }, reranking: { enabled: false }, cache: { enabled: false } } }), { "content-type": "application/json" });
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
async function poll(itemId, minutes = 10) {
  const until = Date.now() + minutes * 60_000;
  for (;;) {
    const item = await info(itemId);
    if (!["queued", "running"].includes(item.status)) return item;
    assert(Date.now() < until, `item ${itemId} not terminal after ${minutes} minutes`);
    await wait(5000);
  }
}

async function upload() {
  confirm();
  assert(hasEvidence("index/created.json"), "Create the instance first");
  assert(!hasEvidence("index/uploads.json"), "Uploads were already recorded");
  const record = { at: new Date().toISOString(), items: [] };
  writeEvidence("index/uploads.json", record);
  for (const p of planned()) {
    const doc = manifest.find((d) => d.id === p.id);
    const form = new FormData();
    form.append("file", new Blob([fixtureBytes(doc)], { type: MIME[p.key.split(".").pop()] }), p.key);
    const u = await cloudflare("POST", `${BASE}/items`, form);
    const entry = { id: p.id, key: p.key, uploadStatus: u.status, itemId: u.json?.result?.id ?? null };
    record.items.push(entry);
    writeEvidence("index/uploads.json", record, { update: true });
    assert(u.ok && entry.itemId, `upload ${p.id}: HTTP ${u.status} ${errorsOf(u)}`);
    let item = await poll(entry.itemId);
    if (item.status === "error") {
      const logs = await cloudflare("GET", `${BASE}/items/${entry.itemId}/logs`);
      entry.firstError = { status: item.status, error: item.error ?? null, logs: logs.json?.result ?? logs.status };
      // Sync Item (API reference, verified 2026-12-10): PATCH items/{item_id} with next_action INDEX; logs: GET items/{item_id}/logs.
      const sync = await cloudflare("PATCH", `${BASE}/items/${entry.itemId}`, JSON.stringify({ next_action: "INDEX" }), { "content-type": "application/json" });
      entry.syncStatus = sync.status; entry.syncError = sync.ok ? null : errorsOf(sync);
      writeEvidence("index/uploads.json", record, { update: true });
      assert(sync.ok, `item sync ${p.id}: HTTP ${sync.status} ${errorsOf(sync)}`);
      item = await poll(entry.itemId);
    }
    Object.assign(entry, { status: item.status, chunks_count: item.chunks_count ?? null, key: item.key, file_size: item.file_size ?? null });
    writeEvidence("index/uploads.json", record, { update: true });
    log(`${p.id} ${item.status} chunks ${item.chunks_count ?? "not reported"}`);
    assert.equal(item.key, p.key, `${p.id}: the indexed key differs from the approved key`);
    assert.equal(item.status, "completed", `${p.id} is required and did not index (${item.status}); stop: no exclusion after upload`);
  }
  log("all 18 approved originals completed");
}

async function verify() {
  confirm();
  const uploads = readEvidence("index/uploads.json").items;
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
  const config = await readConfig(); // the actual settings now, not the creation response
  const latest = readEvidence("index/uploads.json").items;
  const verification = hasEvidence("index/verification.json") ? readEvidence("index/verification.json")
    .map(({ key, query, chunks }) => ({ key, query, chunks: chunks.map(({ key: k, textChars }) => ({ key: k, textChars })) })) : [];
  writeEvidence("index/receipt.json", { instanceConfig: config, items: latest.map((i) => ({ key: i.key, status: i.status, chunks_count: i.chunks_count,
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

const commands = { create, upload, verify, probe, readback, receipt, cleanup };
const command = commands[process.argv[2]];
if (/[\\/]kr-sol-1[\\/]index\.mjs$/.test(process.argv[1] ?? "")) {
  if (!command) throw new Error(`usage: ${Object.keys(commands).join("|")}`);
  await command();
}
