import { z } from "zod";

const INDEX_KEY = /^(v-[0-9a-f-]{36})-([0-9a-f]{64})\.(pdf|docx|xlsx|md|txt)$/;
const MAX_CHUNKS = 20;
export const MAX_KNOWLEDGE_SEARCHES = 2;
const config = z.strictObject({
  orgId: z.string().regex(/^o-[0-9a-f-]{36}$/),
  projectId: z.string().regex(/^p-[0-9a-f-]{36}$/),
  experiment: z.string().regex(/^[a-z0-9-]{1,30}$/),
  instance: z.string().regex(/^[a-z0-9-]{1,64}$/),
  indexedKeys: z.array(z.string().regex(INDEX_KEY)).min(1).max(24),
});

export type KnowledgeCandidate = { versionId: string; sha256: string };
export type KnowledgeSearchBinding = { get(name: string): Pick<AiSearchInstance, "search"> };

export function knowledgeSearchConfig(env: Env, tenant: { orgId: string; projectId: string }) {
  if (env.MIRA_ENV !== "company-test" || env.MIRA_ENV_INDICATOR !== "TEST" || !env.MIRA_KNOWLEDGE_SEARCH) return null;
  try {
    const parsed = config.parse(JSON.parse(env.MIRA_KNOWLEDGE_SEARCH));
    return parsed.orgId === tenant.orgId && parsed.projectId === tenant.projectId &&
      parsed.experiment === env.MIRA_THINK_EXPERIMENT_ID ? parsed : null;
  } catch { return null; }
}

/**
 * kr-sol-1: the deployment's EFFECTIVE hybrid-search configuration for the mode scripts. Identities only (no content, no query). `effective`
 * holds when the gate of knowledgeSearchConfig passes for the configured tenant and the namespace binding is installed.
 */
export function knowledgeSearchStatus(env: Env) {
  const binding = !!env.MIRA_KNOWLEDGE_INDEX;
  if (!env.MIRA_KNOWLEDGE_SEARCH) return { configured: false, binding, effective: false };
  let parsed: z.infer<typeof config> | null = null;
  try { parsed = config.parse(JSON.parse(env.MIRA_KNOWLEDGE_SEARCH)); } catch { /* reported as invalid */ }
  if (!parsed) return { configured: true, valid: false, binding, effective: false };
  return { configured: true, valid: true, binding, effective: binding && knowledgeSearchConfig(env, parsed) !== null, ...parsed };
}

/** Bounded search-only call. Transport content, scores and metadata never cross the registry boundary. */
export async function searchKnowledge(binding: KnowledgeSearchBinding, selection: z.infer<typeof config>, query: string, signal: AbortSignal) {
  const started = Date.now();
  let candidates: KnowledgeCandidate[] = [];
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    if (signal.aborted) return { state: "unavailable" as const, candidates, ms: 0 };
    const stop = new Promise<null>((resolve) => {
      onAbort = () => resolve(null);
      signal.addEventListener("abort", onAbort, { once: true });
      timeout = setTimeout(onAbort, 2500);
    });
    // The binding has no abort parameter. An already sent query still counts when we stop waiting.
    const result = await Promise.race([stop, binding.get(selection.instance).search({ query, ai_search_options: {
      retrieval: { retrieval_type: "hybrid", max_num_results: MAX_CHUNKS, metadata_only: true, return_on_failure: false },
      query_rewrite: { enabled: false }, reranking: { enabled: false }, cache: { enabled: false },
    } })]);
    if (!result || signal.aborted || !Array.isArray(result.chunks)) throw new Error("search unavailable");
    const approved = new Set(selection.indexedKeys);
    const versions = new Map<string, KnowledgeCandidate>();
    for (const hit of result.chunks.slice(0, MAX_CHUNKS)) {
      const key = hit?.item?.key;
      if (typeof key !== "string" || !approved.has(key)) continue;
      const [, versionId, sha256] = INDEX_KEY.exec(key)!;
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
