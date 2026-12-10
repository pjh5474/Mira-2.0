// Offline only. Plan immutable item keys and check captured AI Search settings and item status.
// Usage: node scripts/knowledge-rag-readiness.mjs <registry.json> [index-receipt.json]
// The registry map names orgId, projectId, experiment, namespace, instance, versions and optional excluded. With a receipt
// ({instanceConfig, items, verification?}) it emits {ready, namespace, workerConfig} only when settings and coverage pass.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, extname } from "node:path";

const corpus = new URL("../evals/knowledge-retrieval/", import.meta.url);
const { documents } = JSON.parse(readFileSync(new URL("corpus/manifest.json", corpus), "utf8"));
const [, , registryPath, receiptPath] = process.argv;
assert(registryPath, "Supply a synthetic registry map");
const { orgId, projectId, experiment, namespace, instance, versions, excluded = [] } = JSON.parse(readFileSync(registryPath, "utf8"));
assert.match(orgId, /^o-[0-9a-f-]{36}$/);
assert.match(projectId, /^p-[0-9a-f-]{36}$/);
assert.match(experiment, /^[a-z0-9-]{1,30}$/);
assert.match(instance, /^[a-z0-9-]{1,64}$/);
assert.match(namespace, /^[a-z0-9-]{1,64}$/, "Name the dedicated AI Search namespace");
assert(Array.isArray(versions) && versions.length > 0 && versions.length <= 24, "Index one bounded synthetic corpus");
const known = new Set(documents.map((doc) => doc.id));
const dispositions = [...versions, ...excluded];
assert.equal(dispositions.length, known.size, "Account for every corpus item");
assert.equal(new Set(dispositions.map(({ id }) => id)).size, known.size, "Duplicate corpus disposition");
assert(dispositions.every(({ id }) => known.has(id)), "Unapproved fixture");
assert(excluded.every(({ reason }) => typeof reason === "string" && reason.trim()), "Record the reason for each exclusion");
assert.equal(new Set(versions.map((entry) => entry.versionId)).size, versions.length, "Duplicate registered version");

const expected = versions.map(({ id, versionId, sha256 }) => {
  const doc = documents.find((entry) => entry.id === id);
  assert.match(versionId, /^v-[0-9a-f-]{36}$/);
  assert.equal(sha256, doc.sha256, `Registry digest differs for ${id}`);
  const file = new URL(doc.path, corpus);
  assert(!file.pathname.split("/").includes("evaluator"), "Evaluator materials cannot be indexed");
  const bytes = readFileSync(file);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256, `Fixture digest differs for ${id}`);
  const extension = extname(file.pathname).toLowerCase();
  assert([".pdf", ".docx", ".xlsx", ".md", ".txt"].includes(extension), `Unsupported fixture ${id}`);
  const maxSize = [".md", ".txt"].includes(extension) ? 10 : 4;
  assert(bytes.length <= maxSize * 1024 * 1024, `Record oversized fixture ${id} as excluded`);
  return { id, file: basename(file.pathname), versionId, key: `${versionId}-${sha256}${extension}`, size: bytes.length };
});

const receipt = receiptPath ? JSON.parse(readFileSync(receiptPath, "utf8")) : null;
const settings = receipt?.instanceConfig;
const settingsVerified = settings?.id === instance && settings?.namespace === namespace && settings?.source === null &&
  // Public endpoints disabled. Cloudflare refuses default_domain_enabled false without a custom domain (error 7096), so a disabled endpoint
  // with no endpoint id and no custom domain is the private state; default_domain_enabled is then inert and only recorded.
  settings.public_endpoint_params?.enabled === false && (settings.public_endpoint_id ?? null) === null &&
  !(settings.public_endpoint_params?.custom_domains?.length) &&
  settings.index_method?.keyword === true && settings.index_method?.vector === true && settings.indexing_options?.use_ocr === false &&
  settings.summarization === false && settings.rewrite_query === false && settings.reranking === false && settings.cache === false &&
  // kr-sol-1 frozen text settings (owner decision 2026-12-10): trigram tokenizer, AND keyword matching, 0.4 threshold, hybrid fusion.
  settings.hybrid_search_enabled === true && settings.indexing_options?.keyword_tokenizer === "trigram" &&
  settings.retrieval_options?.keyword_match_mode === "and" && settings.score_threshold === 0.4;
const byKey = new Map((receipt?.items ?? []).map((item) => [item.key, item]));
// Alternative coverage (owner decision 5, 2026-12-10): only where the service omits chunks_count (null or absent) for a completed item.
// A missing count never establishes readiness by itself: a bounded verification search must have returned a chunk of that exact key
// with searchable text. At most one verification query per indexed item; a count of 0 is never rescued.
const verification = receipt?.verification ?? [];
assert(Array.isArray(verification) && verification.length <= expected.length, "At most one verification query per indexed item");
assert.equal(new Set(verification.map((v) => v.key)).size, verification.length, "Duplicate verification query");
const searched = new Set(verification.filter((v) => Array.isArray(v.chunks) &&
  v.chunks.some((c) => c.key === v.key && Number.isInteger(c.textChars) && c.textChars > 0)).map((v) => v.key));
const coverage = expected.map((doc) => {
  const item = byKey.get(doc.key);
  const counted = Number.isInteger(item?.chunks_count) && item.chunks_count > 0;
  const omitted = item?.chunks_count === null || item?.chunks_count === undefined;
  const basis = item?.status !== "completed" ? null : counted ? "chunks_count" : omitted && searched.has(doc.key) ? "verification_search" : null;
  return { ...doc, indexState: item?.status ?? "missing", chunks: item?.chunks_count ?? null, basis, reason: item?.error ?? null };
});
const ready = !!settingsVerified && byKey.size === expected.length && receipt.items.length === byKey.size &&
  coverage.every((doc) => doc.indexState === "completed" && doc.basis !== null);
console.log(JSON.stringify({ ready, settingsVerified: !!settingsVerified, verificationQueries: verification.length, coverage, excluded,
  ...(ready ? { namespace, workerConfig: { orgId, projectId, experiment, instance, indexedKeys: expected.map((doc) => doc.key) } } : {}),
}, null, 2));
if (receiptPath && !ready) process.exitCode = 1;
