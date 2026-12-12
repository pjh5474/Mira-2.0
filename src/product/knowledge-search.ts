/**
 * Knowledge RAG (ADR-88): native AI Search hybrid candidates for findDocuments, enabled by default in company-test (the development and
 * testing environment) and Production (company-dev, since pilot.8). One private, persistent instance per environment; each organization's items live under
 * their own folder and every search is filtered to it. Hits are only candidates: the live registry (OrganizationStore.discoverDocuments)
 * re-checks version, digest, access, blinding, retirement and ownership, and the Reader stays the evidence path.
 */
import { parseBudget } from "../runtime/budget-config";
import { unknownSpendAdmits } from "../studio/limits";
export const KNOWLEDGE_INSTANCE = "mira-knowledge";
/** <folder>/<versionId>-<sha256>.<ext>: the folder is derived from the organization (keys must stay within 128 characters). */
const INDEX_KEY = /^(k[0-9a-f]{16})\/(v-[0-9a-f-]{36})-([0-9a-f]{64})\.(pdf|docx|xlsx|md|txt)$/;
const INDEXABLE = /\.(pdf|docx|xlsx|md|txt)$/i;
const MAX_CHUNKS = 20;
/** Searches per Think turn. Large-document reading (2026-12-11) raised it from 2: a turn investigating several long documents searches more. */
export const MAX_KNOWLEDGE_SEARCHES = 6;
/** Passage text returned per accepted version (2026-12-11): navigation aids with page hints, never evidence. */
const PASSAGES_PER_VERSION = 3, PASSAGE_CHARS = 1500;

export type KnowledgePassage = { text: string; pages?: number[]; clipped: boolean };
export type KnowledgeCandidate = { versionId: string; sha256: string; passages?: KnowledgePassage[] };

/**
 * One indexed chunk as a passage: the converter's document header is dropped, its "### Page N" markers become [p.N] tags and page hints. A
 * chunk that starts mid-page carries no marker for its first lines; `pages` lists only the pages the chunk itself marks.
 */
export function passageOf(raw: string): KnowledgePassage {
  const contents = raw.indexOf("## Contents\n");
  const body = (contents >= 0 ? raw.slice(contents + 12) : raw.replace(/^# [^\n]*\n(## Metadata\n(- [^\n]*\n)*)?/, "")).trim();
  const pages = [...body.matchAll(/^### Page (\d+)\s*$/gm)].map((m) => Number(m[1]));
  const text = body.replace(/^### Page (\d+)\s*$/gm, "[p.$1]").replace(/\n{3,}/g, "\n\n");
  return { text: text.length > PASSAGE_CHARS ? `${text.slice(0, PASSAGE_CHARS - 1)}…` : text, ...(pages.length ? { pages } : {}), clipped: text.length > PASSAGE_CHARS };
}
export type KnowledgeSearchBinding = { get(name: string): Pick<AiSearchInstance, "search"> & Partial<Pick<AiSearchInstance, "items">> };

/** The search is effective with the namespace binding installed, in company-test (TEST) or, since 2026-12-13 (owner), Production
 *  (company-dev, its own namespace mira-company-dev). Every other target stays dark. */
export function knowledgeSearchEnabled(env: Env) {
  return !!env.MIRA_KNOWLEDGE_INDEX && ((env.MIRA_ENV === "company-test" && env.MIRA_ENV_INDICATOR === "TEST") || env.MIRA_ENV === "company-dev");
}

/** The deployment's effective Knowledge RAG, for the status route and the mode scripts. Identities only. */
export function knowledgeSearchStatus(env: Env) {
  const binding = !!env.MIRA_KNOWLEDGE_INDEX;
  return { binding, effective: knowledgeSearchEnabled(env), instance: KNOWLEDGE_INSTANCE };
}

export async function knowledgeFolder(orgId: string) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(orgId)));
  return `k${[...d.slice(0, 8)].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

export async function knowledgeKey(orgId: string, versionId: string, sha256: string, name: string) {
  const ext = /\.([a-z]+)$/i.exec(name)?.[1]?.toLowerCase();
  return `${await knowledgeFolder(orgId)}/${versionId}-${sha256}.${ext}`;
}

/**
 * Best-effort ingestion of one registered version (native asynchronous indexing: upload queues the item and returns). A failure never
 * fails the caller; metadata discovery remains the fallback. Blinded documents and unsupported formats are not indexed.
 */
export async function indexVersion(env: Env, orgId: string, v: { versionId: string; sha256: string; name: string; key: string; blinded?: boolean }) {
  if (!knowledgeSearchEnabled(env) || v.blinded || !INDEXABLE.test(v.name)) return { indexed: false as const, reason: "not indexable" };
  try {
    const items = env.MIRA_KNOWLEDGE_INDEX!.get(KNOWLEDGE_INSTANCE).items;
    const obj = await env.MIRA_FILES.get(v.key);
    if (!items || !obj) return { indexed: false as const, reason: "unavailable" };
    const key = await knowledgeKey(orgId, v.versionId, v.sha256, v.name);
    await items.upload(key, await obj.blob());
    return { indexed: true as const, key };
  } catch (e) {
    console.log(JSON.stringify({ event: "knowledge_index_failed", versionId: v.versionId, error: String((e as Error)?.message ?? e).slice(0, 200) }));
    return { indexed: false as const, reason: "failed" };
  }
}

/** Bounded search-only call within the organization's folder. Scores and service metadata never cross the registry boundary; passage text
 *  (2026-12-11) is carried only with its candidate and returned to Think only for versions the live registry accepted (findDocuments). */
export async function searchKnowledge(binding: KnowledgeSearchBinding | AiSearchNamespace, orgId: string, query: string, signal: AbortSignal) {
  const started = Date.now();
  let candidates: KnowledgeCandidate[] = [];
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    if (signal.aborted) return { state: "unavailable" as const, candidates, ms: 0 };
    const folder = await knowledgeFolder(orgId);
    const stop = new Promise<null>((resolve) => {
      onAbort = () => resolve(null);
      signal.addEventListener("abort", onAbort, { once: true });
      timeout = setTimeout(onAbort, 2500);
    });
    // The binding has no abort parameter. An already sent query still counts when we stop waiting.
    const result = await Promise.race([stop, binding.get(KNOWLEDGE_INSTANCE).search({ query, ai_search_options: {
      retrieval: { retrieval_type: "hybrid", max_num_results: MAX_CHUNKS, metadata_only: false, return_on_failure: false, filters: { folder: `${folder}/` } },
      query_rewrite: { enabled: false }, reranking: { enabled: false }, cache: { enabled: false },
    } })]);
    if (!result || signal.aborted || !Array.isArray(result.chunks)) throw new Error("search unavailable");
    const versions = new Map<string, KnowledgeCandidate>();
    for (const hit of result.chunks.slice(0, MAX_CHUNKS)) {
      const m = typeof hit?.item?.key === "string" ? INDEX_KEY.exec(hit.item.key) : null;
      if (!m || m[1] !== folder) continue;
      const [, , versionId, sha256] = m;
      const candidate = versions.get(versionId!) ?? { versionId: versionId!, sha256: sha256!, passages: [] };
      versions.set(versionId!, candidate);
      // Passage text stays with its candidate: the caller returns it only for versions the live registry accepted.
      if (typeof hit?.text === "string" && hit.text.trim() && candidate.passages!.length < PASSAGES_PER_VERSION) candidate.passages!.push(passageOf(hit.text));
    }
    candidates = [...versions.values()];
    return { state: candidates.length ? "hybrid" as const : "empty" as const, candidates, ms: Date.now() - started };
  } catch {
    return { state: "unavailable" as const, candidates, ms: Date.now() - started };
  } finally {
    clearTimeout(timeout);
    if (onAbort) signal.removeEventListener("abort", onAbort);
  }
}

/** Every item in one organization's folder (key and item ID), listed in pages. */
async function folderItems(env: Env, folder: string) {
  const items = env.MIRA_KNOWLEDGE_INDEX!.get(KNOWLEDGE_INSTANCE).items;
  const out: { id: string; key: string; status: string }[] = [];
  for (let page = 1; page <= 100; page++) {
    const r = await items.list({ search: `${folder}/`, per_page: 50, page });
    for (const i of r.result) if (i.key.startsWith(`${folder}/`)) out.push({ id: i.id, key: i.key, status: i.status });
    if (r.result.length < 50) break; // the service caps a page at 50 items
  }
  return out;
}

/**
 * Index retention follows the document lifecycle (2026-12-13): the folder holds exactly the organization's indexable versions
 * (indexableVersions: registered, not a draft, not blinded, not personal, not retired). Superseded versions stay indexed: discovery with
 * history may return them and the registry still decides currency. Missing versions are uploaded (upserts), and items whose version is no
 * longer indexable (retired, discarded, or never meant to be there) are deleted. Best effort, like indexVersion; the registry re-checks
 * every hit regardless. Ingestion is billed by AI Search per token and not itemized per item, so its cost is read from Billable Usage.
 */
export async function syncOrganizationIndex(env: Env, orgId: string, opts: { upload?: boolean } = {}) {
  if (!knowledgeSearchEnabled(env)) return { ok: false as const, error: "knowledge search is not enabled in this environment" };
  const folder = await knowledgeFolder(orgId);
  const versions = await env.MiraOrganization.getByName(orgId).indexableVersions();
  const expected = new Map<string, (typeof versions)[number]>();
  for (const v of versions) if (INDEXABLE.test(v.name)) expected.set(await knowledgeKey(orgId, v.versionId, v.sha256, v.name), v);
  let present: { id: string; key: string; status: string }[];
  try { present = await folderItems(env, folder); } catch (e) { return { ok: false as const, error: `index listing failed: ${String((e as Error)?.message ?? e).slice(0, 120)}` }; }
  const have = new Set(present.map((i) => i.key));
  let indexed = 0, failed = 0, deleted = 0, deleteFailed = 0;
  const items = env.MIRA_KNOWLEDGE_INDEX!.get(KNOWLEDGE_INSTANCE).items;
  for (const i of present) if (!expected.has(i.key)) {
    try { await items.delete(i.id); deleted++; } catch { deleteFailed++; }
  }
  if (opts.upload !== false) {
    const queue = [...expected.entries()].filter(([key]) => !have.has(key)).map(([, v]) => v);
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let v = queue.shift(); v; v = queue.shift()) { const r = await indexVersion(env, orgId, v); if (r.indexed) indexed++; else failed++; }
    }));
  }
  const status: Record<string, number> = {};
  for (const i of present) if (expected.has(i.key)) status[i.status] = (status[i.status] ?? 0) + 1;
  return { ok: true as const, expected: expected.size, present: present.length - deleted, indexed, failed, deleted, deleteFailed, status };
}

/** ADR-88 backfill, now a sync (operator, admin token): syncOrganizationIndex for every organization. */
export async function backfillKnowledge(env: Env) {
  if (!knowledgeSearchEnabled(env)) return { ok: false as const, error: "knowledge search is not enabled in this environment" };
  const orgs = await env.MiraDirectory.getByName("directory").organizationIds();
  const results = [];
  for (const { id } of orgs) results.push({ folder: await knowledgeFolder(id), ...(await syncOrganizationIndex(env, id)) });
  return { ok: results.every((r) => r.ok), organizations: orgs.length, results };
}

/** Hybrid query list price (AI Search, Workers Paid, 2026-12): $0.75 per 1,000 queries. Before the monthly included 1,000, so an upper bound. */
export const SEARCH_QUERY_USD = 0.00075;
/**
 * One knowledge search booked on the pilot envelope ledger as a utility entry (owner, 2026-12-13): reserved at the query price, settled
 * at that price once the query has been sent (a query that was sent counts, whatever came back). Without an envelope, or when the ledger
 * refuses the booking, no query is sent and discovery falls back to metadata.
 */
export async function bookedSearch(env: Env, orgId: string, query: string, signal: AbortSignal, runId: string) {
  const xid = (env as Env & { MIRA_THINK_EXPERIMENT_ID?: string }).MIRA_THINK_EXPERIMENT_ID;
  if (!xid) return { state: "unavailable" as const, candidates: [] as KnowledgeCandidate[], ms: 0, booking: "no envelope" };
  const ledgerName = `experiment-${xid}`, entry = `util-${crypto.randomUUID()}`;
  const X = env.CaseLedger.getByName(ledgerName);
  const booked = await X.reserve({ runId: entry, role: "utility", label: `knowledge-search:${runId}:${entry.slice(5, 13)}`, fixedLimitUsd: SEARCH_QUERY_USD },
    { perRunUsd: SEARCH_QUERY_USD, perCaseUsd: parseBudget((env as Env & { MIRA_THINK_EXPERIMENT_CAP_USD?: string }).MIRA_THINK_EXPERIMENT_CAP_USD, 0), minStartUsd: SEARCH_QUERY_USD, unknownSpendAdmits: unknownSpendAdmits(env) })
    .catch(() => ({ ok: false as const, reason: "ledger_unavailable" }));
  if (!booked.ok) return { state: "unavailable" as const, candidates: [] as KnowledgeCandidate[], ms: 0, booking: (booked as { reason?: string }).reason ?? "refused" };
  const result = await searchKnowledge(env.MIRA_KNOWLEDGE_INDEX!, orgId, query, signal);
  await X.settle(entry, { costUsd: SEARCH_QUERY_USD, started: true, outcome: result.state, note: "AI Search hybrid query, list price" }).catch(() => undefined);
  return { ...result, booking: "booked" };
}
