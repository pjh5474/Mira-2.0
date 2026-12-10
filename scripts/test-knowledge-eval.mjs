// kr-sol-1 evaluation tooling, offline: the coverage checker (frozen settings, private endpoint, alternative coverage), the deployment option
// helpers, the instance settings comparison and the analysis classifier. No network, no Cloudflare, no model.
//   node --import ./scripts/shim/register.mjs scripts/test-knowledge-eval.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { evaluationFlagProblems, knowledgeDeployConfig, knowledgeSearchProblems, knowledgeSearchValue, knowledgeStatusProblems, violations } from "./lib/mode-vars.mjs";
import { classifyCalls, classifyTurn, replayMetadata } from "../runs/kr-sol-1/analyze.mjs";
import { carriesContent, classifyPublic, classifyRest, exposureVerdict, issuedEndpoint, refusalShapes, searchBody, settingsProblems } from "../runs/kr-sol-1/index.mjs";
import { knowledgeSearchStatus } from "../src/product/knowledge-search.ts";
import { EXPERIMENT_CAPS_USD as RUNTIME_CAPS, envelopeCapReady, workspaceProfileReady } from "../src/runtime/think-accounting.ts";
import { EXPERIMENT_CAPS_USD, evaluationCapProblems, modeVars, productConfigIssues } from "./lib/mode-vars.mjs";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok ${name}`); };
const dir = mkdtempSync(join(tmpdir(), "kr-sol-1-test-"));
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));

// ---- coverage checker ----------------------------------------------------------------------------------------------------------------
const documents = JSON.parse(readFileSync(new URL("../evals/knowledge-retrieval/corpus/manifest.json", import.meta.url), "utf8")).documents;
const registry = { orgId: `o-${randomUUID()}`, projectId: `p-${randomUUID()}`, experiment: "kr-sol-1", namespace: "mira-eval-kr-sol-1", instance: "kr-sol-1",
  versions: documents.map((d) => ({ id: d.id, versionId: `v-${randomUUID()}`, sha256: d.sha256 })) };
const ext = (d) => d.path.slice(d.path.lastIndexOf("."));
const keys = registry.versions.map((v) => `${v.versionId}-${v.sha256}${ext(documents.find((d) => d.id === v.id))}`);
const config = (over = {}) => ({ id: "kr-sol-1", namespace: "mira-eval-kr-sol-1", source: null, public_endpoint_id: null,
  public_endpoint_params: { enabled: false, default_domain_enabled: true, custom_domains: null }, index_method: { vector: true, keyword: true },
  hybrid_search_enabled: true, fusion_method: "rrf", indexing_options: { use_ocr: false, keyword_tokenizer: "trigram", file_summary: false },
  retrieval_options: { keyword_match_mode: "and" }, score_threshold: 0.4, summarization: false, rewrite_query: false, reranking: false, cache: false, ...over });
const items = (chunks) => keys.map((key) => ({ key, status: "completed", chunks_count: chunks }));
const own = (key, textChars = 900) => ({ key, query: "title", chunks: [{ key, textChars }] });
writeFileSync(join(dir, "registry.json"), JSON.stringify(registry));
function check(receipt) {
  writeFileSync(join(dir, "receipt.json"), JSON.stringify(receipt));
  const r = spawnSync(process.execPath, ["scripts/knowledge-rag-readiness.mjs", join(dir, "registry.json"), join(dir, "receipt.json")], { encoding: "utf8" });
  return { code: r.status, report: r.stdout ? JSON.parse(r.stdout) : null, stderr: r.stderr };
}
test("checker: integer chunk counts and the frozen settings are ready", () => {
  const { code, report } = check({ instanceConfig: config(), items: items(4) });
  assert.equal(code, 0); assert.equal(report.ready, true); assert.equal(report.namespace, "mira-eval-kr-sol-1");
  assert.deepEqual(report.workerConfig.indexedKeys, keys);
  assert(report.coverage.every((c) => c.basis === "chunks_count"));
});
test("checker: omitted chunk counts never establish readiness alone", () => {
  const { code, report } = check({ instanceConfig: config(), items: items(null) });
  assert.equal(code, 1); assert.equal(report.ready, false); assert.equal(report.workerConfig, undefined);
});
test("checker: omitted counts plus an own-key verification hit with text are ready", () => {
  const { code, report } = check({ instanceConfig: config(), items: items(null), verification: keys.map((k) => own(k)) });
  assert.equal(code, 0); assert(report.coverage.every((c) => c.basis === "verification_search")); assert.equal(report.verificationQueries, 18);
});
test("checker: a hit on another key, an empty chunk or a zero count is not coverage", () => {
  const other = keys.map((k, i) => i === 3 ? { key: k, query: "t", chunks: [{ key: keys[4], textChars: 500 }] } : own(k));
  assert.equal(check({ instanceConfig: config(), items: items(null), verification: other }).report.ready, false);
  const empty = keys.map((k, i) => i === 3 ? own(k, 0) : own(k));
  assert.equal(check({ instanceConfig: config(), items: items(null), verification: empty }).report.ready, false);
  assert.equal(check({ instanceConfig: config(), items: items(0), verification: keys.map((k) => own(k)) }).report.ready, false);
});
test("checker: more than one verification query per item is refused", () => {
  const { code, stderr } = check({ instanceConfig: config(), items: items(null), verification: [...keys.map((k) => own(k)), own(keys[0])] });
  assert.equal(code, 1); assert.match(stderr, /At most one verification query per indexed item/);
});
test("checker: the frozen settings and the private endpoint are enforced", () => {
  for (const over of [{ indexing_options: { use_ocr: false, keyword_tokenizer: "porter" } }, { retrieval_options: { keyword_match_mode: "or" } },
    { score_threshold: 0 }, { cache: true }, { reranking: true }, { hybrid_search_enabled: false }, { namespace: "other" },
    { public_endpoint_params: { enabled: true, default_domain_enabled: false } }, { public_endpoint_id: "abc" },
    { public_endpoint_params: { enabled: false, custom_domains: ["x.example"] } }]) {
    const { report } = check({ instanceConfig: config(over), items: items(4) });
    assert.equal(report.settingsVerified, false, JSON.stringify(over)); assert.equal(report.ready, false);
  }
});
test("checker: an item that failed indexing is not ready", () => {
  const failed = items(4); failed[12] = { key: keys[12], status: "error", chunks_count: null, error: "vectorize_rate_limited" };
  assert.equal(check({ instanceConfig: config(), items: failed, verification: [own(keys[12])] }).report.ready, false);
});

// ---- Sol experiment cap (owner-approved 2026-12-10: $4.00 or $5.00) -------------------------------------------------------------------
test("Sol experiment cap: $5.00 only for product-think on company-test (TEST), otherwise $4.00, in the preset, the deploy check and the runtime; Luna unchanged", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(RUNTIME_CAPS)), JSON.parse(JSON.stringify(EXPERIMENT_CAPS_USD)), "runtime and preset agree");
  const sol = (capUsd) => modeVars("think", { workspace: true, model: "openai/gpt-6.2-sol", unifiedBilling: true, capUsd, experimentId: "kr-sol-1" });
  for (const cap of [4, 5]) {
    const v = sol(cap);
    assert.equal(Number(v.MIRA_THINK_EXPERIMENT_CAP_USD), cap);
    const test = { ...v, MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST" };
    assert.equal(envelopeCapReady(test), true);
    assert.equal(workspaceProfileReady({ ...test, MIRA_THINK_TIMELINE_ENABLED: "false" }), true, `workspace stays enabled at $${cap} on company-test`);
    // Outside company-test (TEST) only the $4.00 reservation is a valid Sol experiment cap, at deploy time and in the runtime.
    assert.equal(envelopeCapReady(v), cap === 4, `runtime without company-test at $${cap}`);
    assert.equal(envelopeCapReady({ ...v, MIRA_ENV: "company-test" }), cap === 4, "the TEST indicator is required");
    assert.deepEqual(evaluationCapProblems({ env: "company-test" }, "product-think", v), []);
    for (const [env, cmd] of [["company-dev", "product-think"], [undefined, "product-think"], ["company-test", "product-live"]]) {
      assert.equal(evaluationCapProblems({ env }, cmd, v).length, cap === 4 ? 0 : 1, `${env} ${cmd} at $${cap}`);
    }
    assert.ok(!productConfigIssues("product-think", { ...v, MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false" }).some((x) => /experiment cap/.test(x)));
  }
  for (const cap of [3, 4.5, 6, 200]) {
    assert.throws(() => sol(cap), /one of its experiment caps/);
    assert.equal(envelopeCapReady({ MIRA_THINK_MODEL: "openai/gpt-6.2-sol", MIRA_THINK_EXPERIMENT_ID: "kr-sol-1", MIRA_THINK_EXPERIMENT_CAP_USD: String(cap), MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST" }), false);
  }
  assert.throws(() => modeVars("think", { workspace: true, model: "openai/gpt-6-luna", byokAlias: "a", capUsd: 4, experimentId: "x" }), /one of its experiment caps/);
});

// ---- exposure check (owner condition for Gate 2) -----------------------------------------------------------------------------------------
test("exposure: only an explicit authentication refusal with no content is denial; malformed, unknown or failed requests stay inconclusive", () => {
  const ok = { ok: true };
  const r = (status, json) => ({ status, json });
  // The live calibration (2026-12-10) observed 400/9106 for credential-less requests; the AI Search docs document 401/10000.
  const shapes = refusalShapes(JSON.parse(readFileSync(new URL("../runs/kr-sol-1/calibration/unauthenticated-api.json", import.meta.url), "utf8")));
  assert.deepEqual(shapes, [{ status: 401, code: 10000 }, { status: 400, code: 9106 }, { status: 400, code: 9106 }]);
  assert.equal(classifyRest(r(401, { success: false, errors: [{ code: 10000, message: "Authentication error" }] }), ok, shapes).class, "denied");
  assert.equal(classifyRest(r(400, { success: false, errors: [{ code: 9106, message: "Missing X-Auth-Key, X-Auth-Email or Authorization headers" }] }), ok, shapes).class, "denied");
  assert.equal(classifyRest(r(400, { success: false, errors: [{ code: 9106 }] }), ok).class, "inconclusive", "an uncalibrated shape is not denial");
  assert.equal(classifyRest(r(403, { success: false, errors: [{ code: 10000 }] }), ok, shapes).class, "inconclusive", "status and code must both match");
  assert.equal(classifyRest(r(400, { success: false, errors: [{ code: 9106 }, { code: 7001 }] }), ok, shapes).class, "inconclusive", "a mixed error list is not a clean refusal");
  // Content without credentials is exposure whatever the status says.
  assert.equal(classifyRest(r(200, { success: true, result: { chunks: [{ id: "c", text: "SOP text", item: { key: "k" } }] } }), ok).class, "exposed");
  assert.equal(classifyRest(r(200, { success: true, result: [{ key: "v-1-abc.pdf", status: "completed" }] }), ok).class, "exposed", "item metadata");
  assert.equal(classifyRest(r(401, { errors: [{ code: 10000 }], result: { chunks: [{ text: "x" }] } }), ok).class, "exposed");
  // Not proof of denial: a malformed request, a missing instance, a rate limit, an empty 200, a network failure, no control.
  assert.equal(classifyRest(r(400, { errors: [{ code: 7001, message: "invalid request" }] }), ok).class, "inconclusive");
  assert.equal(classifyRest(r(404, { errors: [{ code: 7002, message: "ai_search_not_found" }] }), ok).class, "inconclusive");
  assert.equal(classifyRest(r(429, { errors: [{ code: 7069 }] }), ok).class, "inconclusive");
  assert.equal(classifyRest(r(200, { success: true, result: { chunks: [] } }), ok).class, "inconclusive");
  assert.equal(classifyRest(r(403, null), ok).class, "inconclusive", "an HTML or empty 403 is not an authentication error");
  assert.equal(classifyRest({ error: "ENOTFOUND" }, ok).class, "inconclusive");
  assert.equal(classifyRest(r(401, { errors: [{ code: 10000 }] }), { ok: false }).class, "inconclusive", "denial needs a positive control");
});
test("exposure: public hostnames are judged by documented disabled responses; a never-issued identifier means no hostname exists", () => {
  const r = (status, json) => ({ status, json });
  for (const [status, code] of [[404, 60004], [404, 60003], [404, 60018], [401, 60008]]) assert.equal(classifyPublic(r(status, { errors: [{ code }] })).class, "denied", `${status} ${code}`);
  assert.equal(classifyPublic(r(200, { result: { chunks: [{ text: "x" }] } })).class, "exposed");
  assert.equal(classifyPublic(r(200, { chunks: [{ text: "x" }] })).class, "exposed");
  assert.equal(classifyPublic(r(404, { errors: [{ code: 60002 }] })).class, "inconclusive", "hash not found: a wrong URL is not denial");
  assert.equal(classifyPublic(r(400, { errors: [{ code: 60015 }] })).class, "inconclusive", "malformed body");
  assert.equal(classifyPublic(r(429, { errors: [{ code: 60005 }] })).class, "inconclusive");
  assert.equal(classifyPublic({ error: "ENOTFOUND" }).class, "inconclusive");
  assert.deepEqual(issuedEndpoint({ public_endpoint_id: null, public_endpoint_params: { enabled: false, default_domain_enabled: true } }),
    { known: true, id: null, enabled: false, customDomains: [], defaultDomainEnabled: true });
  assert.equal(issuedEndpoint({}).id, null, "a namespace that never had an endpoint reports no identifier");
  assert.equal(issuedEndpoint(null).known, false);
  assert.equal(issuedEndpoint({ public_endpoint_id: "abc123", public_endpoint_params: { enabled: false } }).id, "abc123");
  assert.equal(exposureVerdict([{ class: "denied" }, { class: "denied" }, { class: "not-issued" }, { class: "not-issued" }]), "passed");
  assert.equal(exposureVerdict([{ class: "denied" }, { class: "inconclusive" }]), "unverified");
  assert.equal(exposureVerdict([{ class: "denied" }, { class: "exposed" }, { class: "inconclusive" }]), "exposed");
  assert.equal(exposureVerdict([]), "unverified");
  assert.equal(carriesContent({ success: false, errors: [{ code: 10000 }], result: {} }), false, "the error envelope's empty result is not content");
  assert.equal(carriesContent({ success: false, errors: [], result: null }), false);
  assert.deepEqual(JSON.parse(searchBody("q")).ai_search_options.retrieval, { retrieval_type: "hybrid", max_num_results: 20, return_on_failure: false });
});

// ---- deployment option -----------------------------------------------------------------------------------------------------------------
const selection = { orgId: registry.orgId, projectId: registry.projectId, experiment: "kr-sol-1", instance: "kr-sol-1", indexedKeys: keys };
test("deploy option: only a ready report for this experiment is accepted", () => {
  assert.deepEqual(knowledgeSearchProblems({ ready: true, settingsVerified: true, namespace: "mira-eval-kr-sol-1", workerConfig: selection }, "kr-sol-1"), []);
  assert.equal(knowledgeSearchProblems({ ready: false }, "kr-sol-1").length, 1);
  assert.match(knowledgeSearchProblems({ ready: true, settingsVerified: true, namespace: "n", workerConfig: selection }, "kr-sol-2").join(), /experiment kr-sol-1/);
  assert.match(knowledgeSearchProblems({ ready: true, settingsVerified: true, workerConfig: selection }, "kr-sol-1").join(), /namespace/);
});
test("deploy option: the derived config adds the binding and variable to the target environment only", () => {
  const base = { name: "mira", vars: { MIRA_ENV: "dev" }, env: { "company-test": { name: "t", vars: { MIRA_ENV: "company-test" } }, other: { vars: {} } } };
  const derived = knowledgeDeployConfig(base, "company-test", "mira-eval-kr-sol-1", selection);
  assert.deepEqual(derived.env["company-test"].ai_search_namespaces, [{ binding: "MIRA_KNOWLEDGE_INDEX", namespace: "mira-eval-kr-sol-1" }]);
  assert.equal(derived.env["company-test"].vars.MIRA_KNOWLEDGE_SEARCH, knowledgeSearchValue(selection));
  assert.equal(derived.env["company-test"].vars.MIRA_ENV, "company-test");
  assert.equal(derived.env.other.ai_search_namespaces, undefined); assert.equal(derived.ai_search_namespaces, undefined);
  assert.equal(base.env["company-test"].ai_search_namespaces, undefined, "the checked-in configuration object is not modified");
  assert.throws(() => knowledgeDeployConfig(derived, "company-test", "x", selection), /already declares/);
});
test("deploy option: evaluation-only target and mode", () => {
  assert.deepEqual(evaluationFlagProblems({ env: "company-test" }, "product-think", ["--knowledge-search"]), []);
  assert.equal(evaluationFlagProblems({ env: "company-dev" }, "product-think", ["--knowledge-search"]).length, 1);
  assert.equal(evaluationFlagProblems({ env: "company-test" }, "product-live", ["--knowledge-search"]).length, 1);
});
test("deployed status: exactly the selection for B, off otherwise", () => {
  const on = { thinkKnowledgeSearch: { configured: true, valid: true, binding: true, effective: true, ...selection } };
  assert.deepEqual(knowledgeStatusProblems(on, selection), []);
  assert.equal(knowledgeStatusProblems(on, undefined).length, 1, "arm A or Echo must not carry search");
  assert.match(knowledgeStatusProblems({ thinkKnowledgeSearch: { ...on.thinkKnowledgeSearch, indexedKeys: keys.slice(1) } }, selection).join(), /differs/);
  assert.match(knowledgeStatusProblems({ thinkKnowledgeSearch: { ...on.thinkKnowledgeSearch, binding: false, effective: false } }, selection).join(), /not effective/);
  assert.match(knowledgeStatusProblems({}, selection).join(), /does not report/);
  assert.deepEqual(knowledgeStatusProblems({ thinkKnowledgeSearch: { configured: false, binding: false, effective: false } }, undefined), []);
  assert.deepEqual(knowledgeStatusProblems({}, undefined), [], "older code without the field verifies as off");
  assert(violations("echo", { thinkKnowledgeSearch: on.thinkKnowledgeSearch }, {}).some((p) => /knowledge search/.test(p)));
});

test("worker status: effective only with company-test, TEST, the experiment and the binding", () => {
  const value = knowledgeSearchValue(selection);
  const env = { MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST", MIRA_THINK_EXPERIMENT_ID: "kr-sol-1", MIRA_KNOWLEDGE_SEARCH: value, MIRA_KNOWLEDGE_INDEX: { get() {} } };
  const s = knowledgeSearchStatus(env);
  assert.equal(s.effective, true); assert.deepEqual(knowledgeStatusProblems({ thinkKnowledgeSearch: s }, selection), []);
  assert.equal(knowledgeSearchStatus({ ...env, MIRA_KNOWLEDGE_INDEX: undefined }).effective, false);
  assert.equal(knowledgeSearchStatus({ ...env, MIRA_THINK_EXPERIMENT_ID: "other" }).effective, false);
  assert.equal(knowledgeSearchStatus({ ...env, MIRA_ENV: "company-dev" }).effective, false);
  assert.deepEqual(knowledgeSearchStatus({ ...env, MIRA_KNOWLEDGE_SEARCH: "{bad" }), { configured: true, valid: false, binding: true, effective: false });
  assert.deepEqual(knowledgeSearchStatus({ MIRA_ENV: "company-test" }), { configured: false, binding: false, effective: false });
});

// ---- instance settings comparison (index.mjs) -------------------------------------------------------------------------------------------
test("index: the frozen settings comparison", () => {
  assert.deepEqual(settingsProblems(config()), []);
  assert(settingsProblems(config({ indexing_options: { use_ocr: false, keyword_tokenizer: "porter" } })).length);
  assert(settingsProblems(config({ cache: true })).some((p) => /cache/.test(p)));
  assert(settingsProblems(config({ public_endpoint_params: { enabled: true } })).some((p) => /public endpoint/.test(p)));
});

// ---- analysis -------------------------------------------------------------------------------------------------------------------------
const snapshot = {
  documents: [{ title: "KST-204 Project Management Plan", kind: "source", created_at: 3, version: { id: "v-pmp", name: "KST-204_PMP.pdf" } },
    { title: "KST-118 Project Management Plan", kind: "source", created_at: 2, version: { id: "v-118", name: "KST-118_PMP.docx" } }],
  knowledge: [{ title: "Regular Monitoring Visit", kind: "sop", applicability: "CR projects", retired: false,
    versions: [{ id: "v-sop21", name: "SOP_V2.1.pdf", note: "deviation log timing", createdAt: 5 }, { id: "v-sop20", name: "SOP_V2.0.docx", note: "superseded", createdAt: 4 }] }],
};
test("analysis: metadata replay follows the discovery rules", () => {
  assert.deepEqual(replayMetadata(snapshot, "project management plan"), ["v-pmp", "v-118", "v-sop21"], "substring matching: \"project\" matches \"CR projects\"");
  assert.deepEqual(replayMetadata(snapshot, "monitoring"), ["v-sop21"]);
  assert.deepEqual(replayMetadata(snapshot, "monitoring", true), ["v-sop21", "v-sop20"]);
  assert.deepEqual(replayMetadata(snapshot, ""), ["v-sop21", "v-pmp", "v-118"]);
  assert.deepEqual(replayMetadata(snapshot, "irb deadline"), []);
});
test("analysis: calls are classified from the actual tool output", () => {
  const calls = [
    { input: JSON.stringify({ query: "irb deadline" }), output: { contentSearch: "hybrid", versionIds: ["v-sop21"] } },
    { input: JSON.stringify({ query: "monitoring" }), output: { contentSearch: "empty", versionIds: ["v-sop21"] } },
    { input: JSON.stringify({ query: "plan" }), output: { contentSearch: "limit", versionIds: ["v-pmp", "v-118"] } },
    { input: JSON.stringify({ query: "monitoring" }), output: { versionIds: ["v-sop21"] } },
  ];
  const activity = [{ tool: "knowledgeSearch", detail: "hybrid 640ms" }, { tool: "knowledgeSearch", detail: "hybrid 700ms" }];
  const c = classifyCalls(calls, activity, snapshot);
  assert.deepEqual(c.map((x) => x.kind), ["accepted", "rejected", "limit", "unexercised"]);
  assert.deepEqual(c[0].hybridOnly, ["v-sop21"]);
  assert.equal(c[1].replayExact, true); assert.equal(c[3].replayExact, true);
  assert.deepEqual((({ class: k, contributed }) => ({ class: k, contributed }))(classifyTurn(c, ["v-sop21"])), { class: "hybrid-contributed", contributed: ["v-sop21"] });
  // Promotion (pre-declared window 5): returned within 5 while the metadata replay ranked it lower.
  const promo = { kind: "accepted", query: "q", returned: ["v1", "v2", "v3"], metadata: ["a", "b", "c", "d", "e", "f", "v3"], hybridOnly: ["v1", "v2"] };
  const pt = classifyTurn([promo], ["v3"]);
  assert.equal(pt.class, "hybrid-promoted");
  assert.deepEqual(pt.ranks, [{ versionId: "v3", calls: [{ query: "q", returnedRank: 3, metadataRank: 7 }] }]);
  assert.equal(classifyTurn([{ ...promo, metadata: ["v3"] }], ["v3"]).class, "hybrid-accepted-metadata-sufficient");
  assert.equal(classifyTurn(c, ["v-pmp"]).class, "hybrid-accepted-metadata-sufficient");
  assert.equal(classifyTurn([c[1]], []).class, "search-rejected");
  assert.equal(classifyTurn([c[2]], []).class, "metadata-fallback");
  assert.equal(classifyTurn(classifyCalls([{ input: "{}", output: { contentSearch: "unavailable", versionIds: [] } }], [], snapshot), []).class, "metadata-fallback");
  assert.equal(classifyTurn([c[3]], []).class, "unexercised");
});

console.log(`\n${passed} passed`);
