// ADR-88: the persistent Knowledge RAG index, instance mira-knowledge in the target's own namespace: mira-company-test, or
// mira-company-dev for Production (owner, 2026-12-13). Pass --env company-dev for Production; company-test is the default.
//   node scripts/knowledge-index.mjs create     namespace + instance (idempotent), then the settings read-back
//   node scripts/knowledge-index.mjs status     settings read-back, item stats
//   node scripts/knowledge-index.mjs backfill   POST /api/admin/knowledge-index/backfill on company-test (queues every indexable version)
// Credentials: %USERPROFILE%\.mira\company-test\eval-api-token (AI Search Edit) and admin-token. Account emails are stripped from responses.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cloudflare, errorsOf } from "../runs/kr-sol-1/common.mjs";
import { parseJsonc, resolveTarget } from "./lib/mode-vars.mjs";

const ENV = process.argv.includes("--env") ? process.argv[process.argv.indexOf("--env") + 1] : "company-test";
if (!["company-test", "company-dev"].includes(ENV)) throw new Error("--env must be company-test or company-dev");
const NAMESPACE = `mira-${ENV}`, INSTANCE = "mira-knowledge";
const NS = `/ai-search/namespaces/${NAMESPACE}`, BASE = `${NS}/instances/${INSTANCE}`;
// The kr-sol-1 settings, kept: hybrid (vector + trigram keyword, RRF, "and"), threshold 0.4; reranking, rewrite, summary, cache, OCR and the public endpoint off.
const SETTINGS = { index_method: { vector: true, keyword: true }, fusion_method: "rrf",
  indexing_options: { use_ocr: false, keyword_tokenizer: "trigram", file_summary: false }, retrieval_options: { keyword_match_mode: "and" },
  score_threshold: 0.4, max_num_results: 20, reranking: false, rewrite_query: false, summarization: false, cache: false, public_endpoint_params: { enabled: false } };

function problems(c) {
  const out = [];
  if (c?.index_method?.vector !== true || c?.index_method?.keyword !== true) out.push("hybrid index not enabled");
  if (c?.indexing_options?.keyword_tokenizer !== "trigram" || c?.indexing_options?.use_ocr !== false) out.push("indexing options differ");
  for (const k of ["reranking", "rewrite_query", "summarization", "cache"]) if (c?.[k] !== false) out.push(`${k} is ${c?.[k]}`);
  const p = c?.public_endpoint_params;
  if (p?.enabled !== false || (c?.public_endpoint_id ?? null) !== null || p?.custom_domains?.length) out.push("a public endpoint is configured");
  return out;
}
async function readback() {
  const r = await cloudflare("GET", BASE);
  if (!r.ok) throw new Error(`instance read: HTTP ${r.status} ${errorsOf(r)}`);
  const c = r.json.result, p = problems(c);
  console.log(`instance ${INSTANCE}: ${p.length ? `SETTINGS DIFFER: ${p.join("; ")}` : "settings verified (hybrid, no rerank/rewrite/cache, public endpoint off)"}`);
  const s = await cloudflare("GET", `${BASE}/stats`);
  console.log(`stats: ${s.ok ? JSON.stringify(s.json.result) : `HTTP ${s.status}`}`);
  return p;
}

const cmd = process.argv[2];
if (cmd === "create") {
  let r = await cloudflare("GET", NS);
  if (r.status === 404) {
    r = await cloudflare("POST", "/ai-search/namespaces", JSON.stringify({ name: NAMESPACE, description: `Mira ${ENV} Knowledge RAG` }), { "content-type": "application/json" });
    if (!r.ok) throw new Error(`namespace create: HTTP ${r.status} ${errorsOf(r)}`);
    console.log(`namespace ${NAMESPACE} created`);
  } else if (!r.ok) throw new Error(`namespace read: HTTP ${r.status} ${errorsOf(r)}`);
  r = await cloudflare("GET", BASE);
  if (r.status === 404) {
    r = await cloudflare("POST", `${NS}/instances`, JSON.stringify({ id: INSTANCE, ...SETTINGS }), { "content-type": "application/json" });
    if (!r.ok) throw new Error(`instance create: HTTP ${r.status} ${errorsOf(r)}`);
    console.log(`instance ${INSTANCE} created`);
  }
  if ((await readback()).length) process.exit(1);
} else if (cmd === "status") {
  if ((await readback()).length) process.exit(1);
} else if (cmd === "backfill") {
  const target = resolveTarget("status", ["--env", ENV, "--profile", "company"], { environ: process.env, home: homedir(), config: parseJsonc(readFileSync("wrangler.jsonc", "utf8")) }).target;
  const token = readFileSync(join(homedir(), ".mira", ENV, "admin-token"), "utf8").trim();
  const r = await fetch(`${target.base}/api/admin/knowledge-index/backfill`, { method: "POST", headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(120_000) });
  console.log(`backfill: HTTP ${r.status} ${await r.text()}`);
  if (!r.ok) process.exit(1);
} else {
  console.log("usage: node scripts/knowledge-index.mjs <create|status|backfill>");
  process.exit(1);
}
