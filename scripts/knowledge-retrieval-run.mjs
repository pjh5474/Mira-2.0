// Knowledge retrieval evaluation: the bounded Cloudflare stages (investigation §8.2 and §8.3). Model-free. Owner-approved 2026-12-10.
//
//   node scripts/knowledge-retrieval-run.mjs convert --out <dir>     §8.2: toMarkdown once per non-text corpus file (14), no retries
//   node scripts/knowledge-retrieval-run.mjs search  --out <dir>     §8.3: one instance, 18 whole-document uploads, exactly 28 queries,
//                                                                    then delete the instance and namespace and confirm the deletion
//
// Bounds are enforced here by units, because no platform spend cap covers these services: only manifest files are submitted (never
// evaluator/), every billable call is made once (no retries), and the first unexpected status or item count stops the run and cleans up.
// The API token is read from %USERPROFILE%\.mira\company-test\eval-api-token, kept in memory and never printed or written.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const ACCOUNT = "3f56ec3309aa3e1dc475e4d21acd334a"; // company account (wrangler.jsonc env.company-test)
const API = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}`;
const NAMESPACE = "mira-eval-kr", INSTANCE = "kr-trial-1";
const MAX_CONVERSIONS = 16, QUERIES = 28;
const ROOT = new URL("../evals/knowledge-retrieval/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("corpus/manifest.json", ROOT), "utf8"));
const questions = JSON.parse(readFileSync(new URL("questions.json", ROOT), "utf8")).questions;
const docs = manifest.documents.map((d) => ({ ...d, file: fileURLToPath(new URL(d.path, ROOT)) }));
if (docs.some((d) => /[\\/]evaluator[\\/]/.test(d.file))) throw new Error("refusing: a manifest path points into evaluator/");
const TOKEN = readFileSync(join(homedir(), ".mira", "company-test", "eval-api-token"), "utf8").trim();
const auth = { authorization: `Bearer ${TOKEN}` };
const [cmd, ...rest] = process.argv.slice(2);
const out = rest[rest.indexOf("--out") + 1];
if (!out || rest.indexOf("--out") < 0) { console.error("usage: convert|search --out <dir>"); process.exit(2); }
mkdirSync(out, { recursive: true });
const save = (name, data) => writeFileSync(join(out, name), typeof data === "string" ? data : JSON.stringify(data, null, 1));
const log = [];
const note = (m) => { const line = `${new Date().toISOString()} ${m}`; log.push(line); console.log(line); };
const MIME = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", txt: "text/plain" };
const blobOf = (d) => new Blob([readFileSync(d.file)], { type: MIME[d.file.split(".").pop()] });
async function call(method, path, body, headers = {}) {
  const t0 = performance.now();
  const r = await fetch(API + path, { method, headers: { ...auth, ...headers }, body });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: r.status, json, ms: Math.round(performance.now() - t0), text: json ? undefined : text.slice(0, 300) };
}
const errs = (r) => JSON.stringify(r.json?.errors ?? r.text ?? r.status).slice(0, 400);

async function convert() {
  const targets = docs.filter((d) => !d.file.endsWith(".txt"));
  if (targets.length > MAX_CONVERSIONS) throw new Error(`refusing: ${targets.length} conversions exceed ${MAX_CONVERSIONS}`);
  note(`toMarkdown: ${targets.length} files, one request each, no retries`);
  const results = [];
  for (const d of targets) {
    const form = new FormData(); form.append("files", blobOf(d), basename(d.file));
    const r = await call("POST", "/ai/tomarkdown", form);
    const item = r.json?.result?.[0];
    results.push({ id: d.id, file: basename(d.file), status: r.status, ms: r.ms, format: item?.format ?? null, tokens: item?.tokens ?? null, chars: item?.data?.length ?? 0, error: item?.error ?? (r.status !== 200 ? errs(r) : null) });
    if (item?.data) save(`${d.id}.md`, item.data);
    note(`${d.id} ${basename(d.file)}: HTTP ${r.status}, ${item?.format ?? "-"}, ${item?.tokens ?? "-"} tokens, ${r.ms} ms`);
    if (r.status !== 200) { note("STOP: unexpected status"); break; }
  }
  save("conversion.json", { stage: "8.2 toMarkdown", at: new Date().toISOString(), requests: results.length, results });
}

async function search() {
  const created = { namespace: false, instance: false };
  const run = { arm: "B-ai-search", notes: "", results: [] }, rerank = { arm: "B-ai-search-rerank", notes: "", results: [] };
  const record = { stage: "8.3 AI Search", at: new Date().toISOString(), namespace: NAMESPACE, instance: INSTANCE, uploads: [], queries: 0, cleanup: {} };
  try {
    let r = await call("POST", "/ai-search/namespaces", JSON.stringify({ name: NAMESPACE, description: "Mira knowledge retrieval trial (synthetic, temporary)" }), { "content-type": "application/json" });
    if (r.status < 200 || r.status > 299) throw new Error(`namespace create: HTTP ${r.status} ${errs(r)}`);
    created.namespace = true; note(`namespace ${NAMESPACE} created`);
    const config = { id: INSTANCE, index_method: { keyword: true, vector: true }, indexing_options: { use_ocr: false }, public_endpoint_params: { enabled: false }, max_num_results: 20, reranking: false };
    r = await call("POST", `/ai-search/namespaces/${NAMESPACE}/instances`, JSON.stringify(config), { "content-type": "application/json" });
    if (r.status < 200 || r.status > 299) throw new Error(`instance create: HTTP ${r.status} ${errs(r)}`);
    created.instance = true; record.instanceConfig = r.json?.result; note(`instance ${INSTANCE} created (built-in storage, no source, OCR off, public endpoint off)`);
    const base = `/ai-search/namespaces/${NAMESPACE}/instances/${INSTANCE}`;
    for (const d of docs) {
      const form = new FormData(); form.append("file", blobOf(d), basename(d.file));
      const u = await call("POST", `${base}/items`, form);
      record.uploads.push({ id: d.id, file: basename(d.file), status: u.status, ms: u.ms, itemId: u.json?.result?.id ?? null, itemStatus: u.json?.result?.status ?? null });
      if (u.status < 200 || u.status > 299) throw new Error(`upload ${d.id}: HTTP ${u.status} ${errs(u)}`);
    }
    note(`${docs.length} documents uploaded whole (document-level items)`);
    const t0 = Date.now(); let items = [];
    for (;;) {
      const l = await call("GET", `${base}/items?per_page=50`);
      if (l.status !== 200) throw new Error(`list items: HTTP ${l.status} ${errs(l)}`);
      items = l.json?.result ?? [];
      const pending = items.filter((i) => ["queued", "running"].includes(i.status) || i.next_action === "INDEX");
      if (items.length === docs.length && !pending.length) break;
      if (Date.now() - t0 > 15 * 60_000) throw new Error(`indexing not finished after 15 minutes (${pending.length} pending of ${items.length})`);
      await new Promise((res) => setTimeout(res, 10_000));
    }
    record.indexingMs = Date.now() - t0;
    record.items = items.map((i) => ({ key: i.key, status: i.status, chunks: i.chunks_count ?? null, error: i.error ?? null, warnings: i.warnings ?? null }));
    const unindexed = docs.filter((d) => items.find((i) => i.key === basename(d.file))?.status !== "completed").map((d) => d.id);
    note(`indexing finished in ${record.indexingMs} ms; not indexed: ${unindexed.join(", ") || "none"}`);
    const idOf = (key) => docs.find((d) => basename(d.file) === basename(String(key)))?.id ?? String(key);
    const pageIn = (t) => { const m = [...String(t).matchAll(/(?:^|\n)\s*#*\s*(?:Page|페이지)\s*(\d+)/gi)]; return m.length ? `Page ${m[m.length - 1][1]}` : undefined; };
    for (const [target, rr] of [[run, false], [rerank, true]]) {
      for (const q of questions) {
        if (record.queries >= QUERIES) throw new Error("query bound reached");
        const body = { query: q.text, ai_search_options: { retrieval: { retrieval_type: "hybrid", max_num_results: 20, match_threshold: 0 }, reranking: { enabled: rr } } };
        const s = await call("POST", `${base}/search`, JSON.stringify(body), { "content-type": "application/json" });
        record.queries++;
        if (s.status !== 200) throw new Error(`search ${q.id}${rr ? " (rerank)" : ""}: HTTP ${s.status} ${errs(s)}`);
        const chunks = s.json?.result?.chunks ?? [];
        const ranked = [...new Set(chunks.map((c) => idOf(c.item?.key)))];
        target.results.push({ questionId: q.id, documents: ranked, passages: chunks.map((c) => ({ document: idOf(c.item?.key), text: c.text, location: pageIn(c.text), score: c.score })),
          queries: 1, reads: 0, latencyMs: s.ms, unindexed });
      }
      note(`${target.arm}: ${questions.length} queries`);
    }
    run.notes = rerank.notes = `hybrid retrieval, max 20 chunks, match_threshold 0; reranking ${"off/on"}; documents ranked by first chunk; location = last Page heading inside the chunk text, if any`;
  } catch (e) {
    record.error = String(e.message ?? e); note(`STOP: ${record.error}`);
  } finally {
    const base = `/ai-search/namespaces/${NAMESPACE}/instances/${INSTANCE}`;
    if (created.instance) { const d = await call("DELETE", base); record.cleanup.instanceDelete = d.status; const g = await call("GET", base); record.cleanup.instanceAfter = g.status; }
    if (created.namespace) { const d = await call("DELETE", `/ai-search/namespaces/${NAMESPACE}`); record.cleanup.namespaceDelete = d.status; const g = await call("GET", `/ai-search/namespaces/${NAMESPACE}`); record.cleanup.namespaceAfter = g.status; }
    note(`cleanup: ${JSON.stringify(record.cleanup)}`);
    save("search-record.json", record);
    if (run.results.length) save("arm-B.json", run);
    if (rerank.results.length) save("arm-B-rerank.json", rerank);
  }
}

// Pre-flight (free): the token is active. Account-owned tokens verify under the account, user tokens under /user.
let ok = (await call("GET", "/tokens/verify")).json?.result?.status === "active";
if (!ok) ok = (await (await fetch("https://api.cloudflare.com/client/v4/user/tokens/verify", { headers: auth })).json())?.result?.status === "active";
note(`evaluation token active: ${ok}`);
if (!ok) process.exit(1);
if (cmd === "convert") await convert();
else if (cmd === "search") await search();
else { console.error("usage: convert|search --out <dir>"); process.exit(2); }
save(`${cmd}-log.txt`, log.join("\n"));
