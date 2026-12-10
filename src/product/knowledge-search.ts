/**
 * Knowledge RAG (ADR-88): native AI Search hybrid candidates for findDocuments, enabled by default in company-test (the development and
 * testing environment) and never in Production. One private, persistent instance per environment; each organization's items live under
 * their own folder and every search is filtered to it. Hits are only candidates: the live registry (OrganizationStore.discoverDocuments)
 * re-checks version, digest, access, blinding, retirement and ownership, and the Reader stays the evidence path.
 */
export const KNOWLEDGE_INSTANCE = "mira-knowledge";
/** <folder>/<versionId>-<sha256>.<ext>: the folder is derived from the organization (keys must stay within 128 characters). */
const INDEX_KEY = /^(k[0-9a-f]{16})\/(v-[0-9a-f-]{36})-([0-9a-f]{64})\.(pdf|docx|xlsx|md|txt)$/;
const INDEXABLE = /\.(pdf|docx|xlsx|md|txt)$/i;
const MAX_CHUNKS = 20;
export const MAX_KNOWLEDGE_SEARCHES = 2;

export type KnowledgeCandidate = { versionId: string; sha256: string };
export type KnowledgeSearchBinding = { get(name: string): Pick<AiSearchInstance, "search"> & Partial<Pick<AiSearchInstance, "items">> };

/** The search is effective only in the trusted company-test environment with the namespace binding installed. Production stays dark. */
export function knowledgeSearchEnabled(env: Env) {
  return !!env.MIRA_KNOWLEDGE_INDEX && env.MIRA_ENV === "company-test" && env.MIRA_ENV_INDICATOR === "TEST";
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

/** Bounded search-only call within the organization's folder. Transport content, scores and metadata never cross the registry boundary. */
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
      retrieval: { retrieval_type: "hybrid", max_num_results: MAX_CHUNKS, metadata_only: true, return_on_failure: false, filters: { folder: `${folder}/` } },
      query_rewrite: { enabled: false }, reranking: { enabled: false }, cache: { enabled: false },
    } })]);
    if (!result || signal.aborted || !Array.isArray(result.chunks)) throw new Error("search unavailable");
    const versions = new Map<string, KnowledgeCandidate>();
    for (const hit of result.chunks.slice(0, MAX_CHUNKS)) {
      const m = typeof hit?.item?.key === "string" ? INDEX_KEY.exec(hit.item.key) : null;
      if (!m || m[1] !== folder) continue;
      const [, , versionId, sha256] = m;
      if (!versions.has(versionId!)) versions.set(versionId!, { versionId: versionId!, sha256: sha256! });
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

/**
 * ADR-88 backfill (operator, admin token): queue every indexable registered version of every organization. Uploads are upserts under the
 * same key, so a repeat is harmless. Concurrency is bounded; the service queues and recovers its own rate limits.
 */
export async function backfillKnowledge(env: Env) {
  if (!knowledgeSearchEnabled(env)) return { ok: false as const, error: "knowledge search is not enabled in this environment" };
  const orgs = await env.MiraDirectory.getByName("directory").organizationIds();
  const work: { orgId: string; v: { versionId: string; sha256: string; name: string; key: string } }[] = [];
  for (const { id } of orgs) for (const v of await env.MiraOrganization.getByName(id).indexableVersions()) work.push({ orgId: id, v });
  let indexed = 0, skipped = 0, failed = 0;
  const queue = [...work];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const r = await indexVersion(env, next.orgId, next.v);
      if (r.indexed) indexed++; else if (r.reason === "failed" || r.reason === "unavailable") failed++; else skipped++;
    }
  }));
  return { ok: true as const, organizations: orgs.length, versions: work.length, indexed, skipped, failed };
}
