// Offline only. Plan immutable item keys and check captured AI Search settings and item status.
// Usage: node scripts/knowledge-rag-readiness.mjs <registry.json> [index-receipt.json]
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, extname } from "node:path";

const corpus = new URL("../evals/knowledge-retrieval/", import.meta.url);
const { documents } = JSON.parse(readFileSync(new URL("corpus/manifest.json", corpus), "utf8"));
const [, , registryPath, receiptPath] = process.argv;
assert(registryPath, "Supply a synthetic registry map");
const { orgId, projectId, experiment, instance, versions, excluded = [] } = JSON.parse(readFileSync(registryPath, "utf8"));
assert.match(orgId, /^o-[0-9a-f-]{36}$/);
assert.match(projectId, /^p-[0-9a-f-]{36}$/);
assert.match(experiment, /^[a-z0-9-]{1,30}$/);
assert.match(instance, /^[a-z0-9-]{1,64}$/);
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
const settingsVerified = settings?.id === instance && settings?.source === null &&
  settings.public_endpoint_params?.enabled === false && settings.public_endpoint_params?.default_domain_enabled === false &&
  settings.index_method?.keyword === true && settings.index_method?.vector === true && settings.indexing_options?.use_ocr === false &&
  settings.summarization === false && settings.rewrite_query === false && settings.reranking === false && settings.cache === false;
const byKey = new Map((receipt?.items ?? []).map((item) => [item.key, item]));
const coverage = expected.map((doc) => {
  const item = byKey.get(doc.key);
  return { ...doc, indexState: item?.status ?? "missing", chunks: item?.chunks_count ?? 0, reason: item?.error ?? null };
});
const ready = !!settingsVerified && byKey.size === expected.length && receipt.items.length === byKey.size &&
  coverage.every((doc) => doc.indexState === "completed" && Number.isInteger(doc.chunks) && doc.chunks > 0);
console.log(JSON.stringify({ ready, settingsVerified: !!settingsVerified, coverage, excluded,
  ...(ready ? { workerConfig: { orgId, projectId, experiment, instance, indexedKeys: expected.map((doc) => doc.key) } } : {}),
}, null, 2));
if (receiptPath && !ready) process.exitCode = 1;
