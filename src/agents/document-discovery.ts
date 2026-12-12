// Product document discovery for one booked Think turn (ADR-70): findDocuments searches the catalog the user can read (and the knowledge
// index when enabled); openDocument connects a version to the conversation and stages its text once per turn. ProjectAgent supplies the
// turn's booking, SQL and workspace through DiscoveryHost; every call stays synchronous where ProjectAgent's own helpers are.
import type { ThinkWorkspace } from "@cloudflare/think";
import type { ToolSet } from "ai";
import { tool } from "ai";
import { z } from "zod";
import type { CallRow } from "../runtime/think-accounting";
import { openTextLimit, stageWorkspaceSource, workspaceCatalog, writeSourceCatalog, type WorkspaceSnapshot } from "../studio/think-sources";
import { bookedSearch, knowledgeSearchEnabled, MAX_KNOWLEDGE_SEARCHES, type KnowledgeCandidate } from "../product/knowledge-search";

type BookedRow = { run_id: string; config: string };
type BookedConfig = { sources?: WorkspaceSnapshot };
export type DiscoveryHost = {
  readonly env: Env; readonly name: string; readonly workspace: ThinkWorkspace;
  sql: () => SqlStorage; row: (where: string, ...args: (string | number)[]) => BookedRow | undefined; bound: () => BookedRow;
  calls: (runId: string) => CallRow[]; checkDocumentTurn: (row: BookedRow) => number;
};

export function discoveryTools(host: DiscoveryHost, row: BookedRow, tenant: { orgId: string; projectId: string; userId: string; conversationId: string }, config: BookedConfig,
  sources: ReturnType<typeof workspaceCatalog>): ToolSet {
  const snapshot = config.sources!;
  const store = () => host.env.MiraOrganization.getByName(tenant.orgId);
  const admitted = (signal?: AbortSignal) => host.bound().run_id === row.run_id && !signal?.aborted && !host.calls(row.run_id).some((call) => call.state !== "usage");
  const searchConfig = knowledgeSearchEnabled(host.env);
  const opened = new Map<string, number>();
  // ADR-70 P2: one opening per version per turn. A repeated or concurrent call for the same version shares the opening in progress (or its
  // result), so a version gets exactly one catalog entry and path; a failed opening is forgotten, so it can be retried.
  const openings = new Map<string, Promise<Record<string, unknown>>>();
  const authorize = async (file?: { key: string; sha256: string }) => {
    const r = await store().agentAccess(tenant.userId, tenant.conversationId, file ? { purpose: "think.stage", sources: [file], audit: true } : { purpose: "think.stage" })
      .catch(() => ({ ok: false as const, reason: "product authorization could not be established" }));
    if (!r.ok) throw new Error(`product authorization refused: ${r.reason}`);
  };
  const open = async (versionId: string, signal?: AbortSignal): Promise<Record<string, unknown>> => {
    // The canonical entry: by version, or (an entry recorded before ADR-70 has no versionId) by the registry key and digest.
    const canonical = (s: { key: string; sha256: string }) => snapshot.files.findIndex((file) => file.key === s.key && file.sha256 === s.sha256);
    let index = snapshot.files.findIndex((file) => file.versionId === versionId);
    let connected: "earlier" | "now" = "earlier";
    if (index < 0) {
      const r = await store().attachSource(tenant.userId, tenant.conversationId, versionId).catch(() => null);
      if (!r) return { error: "open_unavailable", detail: "The document could not be connected. Nothing was opened." };
      if (!r.ok) return r.status === 404 ? { error: "not_available", detail: "This version is not available here: unreadable for this user, a Mira draft, or outside this project and the company knowledge." }
        : { error: "not_connected", detail: r.error };
      const s = r.source;
      index = canonical(s);
      if (index < 0) {
        const entry = { name: s.name, key: s.key, size: s.size, sha256: s.sha256, role: s.role, versionId: s.versionId, origin: s.origin ?? "agent" as const, ...(s.knowledge ? { knowledge: s.knowledge } : {}) };
        const added = await host.env.CaseLedger.getByName(host.name).addProductFile(entry).catch(() => ({ ok: false as const, reason: "the case could not be updated" }));
        if (!added.ok) return { error: "open_unavailable", detail: `The document is connected but could not be prepared for this turn (${added.reason}).` };
        if (!admitted(signal)) throw new Error("document opening is not admitted");
        index = canonical(s);
      }
      if (index < 0) {
        const file = { name: s.name, key: s.key, size: s.size, sha256: s.sha256, role: s.role, versionId: s.versionId, origin: s.origin ?? "agent" as const,
          ...(s.knowledge ? { knowledge: s.knowledge } : {}), ackId: "product", at: Date.now() };
        // The booked catalog grows with the turn (append-only), so later steps, proposals and the turn record see the same versions.
        const booked = JSON.parse(host.row("run_id = ?", row.run_id)!.config) as BookedConfig;
        booked.sources!.files.push(file);
        host.sql().exec("UPDATE think_req SET config = ? WHERE run_id = ?", JSON.stringify(booked), row.run_id);
        snapshot.files.push(file);
        index = snapshot.files.length - 1;
        sources.push(workspaceCatalog(snapshot)[index]!);
        await writeSourceCatalog(host.workspace, row.run_id, snapshot, sources);
        connected = "now";
      }
    }
    const file = snapshot.files[index]!, entry = sources[index]!;
    const about = { versionId, name: entry.name, role: entry.role, ...(entry.knowledge ? { label: entry.knowledge } : {}), connected };
    const audit = (access: string) => store().record(tenant.userId, "conversation.source_opened", tenant.projectId, tenant.conversationId, { versionId, runId: row.run_id, access })
      .catch(() => { throw new Error("the opening could not be recorded"); });
    if (entry.documentId) {
      await audit("reader");
      return { ...about, documentId: entry.documentId, next: "Read it with readDocument (an outline first if you need one)." };
    }
    // Connected but not readable here (for example a DOCX template without the original reader): it can still be a Writer input.
    if (!entry.alias) return { ...about, access: entry.access, note: `${entry.reason ?? "Its content cannot be read in this turn."} It is connected and can be given to the Writer, for example as a template.` };
    if (opened.has(entry.alias)) return { ...about, path: entry.alias, note: "Already open in this turn." };
    const used = [...opened.values()].reduce((a, b) => a + b, 0);
    const limit = openTextLimit(snapshot);
    if (opened.size >= limit.files || used + file.size > limit.bytes) {
      return { ...about, error: "turn_text_limit", detail: "This turn has opened as much text as it can hold. Work with what is open and say what is left, or continue in a new message." };
    }
    // The budget is reserved before any await, so parallel openings in one step cannot exceed it; a failed opening releases it.
    opened.set(entry.alias, file.size);
    try {
      await authorize({ key: file.key, sha256: file.sha256 });
      const staged = await stageWorkspaceSource(host.env, host.workspace, host.name, row.run_id, snapshot, file, entry.alias, () => authorize());
      opened.set(entry.alias, staged.size);
    } catch (e) {
      opened.delete(entry.alias);
      return { ...about, error: "open_refused", detail: (e as Error).message.slice(0, 200) };
    }
    // PF-07: the bytes are in the workspace now; the (blinded) staging is recorded as staged, and the opening as an opening. If either
    // record fails, the opening is not complete: its byte reservation is released (the version's shared opening is cleared by the
    // caller), so a retry stages and records again instead of reporting the unrecorded path as open.
    try {
      await store().recordAgentUse(tenant.userId, tenant.conversationId, { purpose: "think.stage", kind: "staged", sources: [{ key: file.key, sha256: file.sha256 }] })
        .catch(() => { throw new Error("the use of the product sources could not be recorded"); });
      await audit("text_staged");
    } catch (e) {
      opened.delete(entry.alias);
      throw e;
    }
    return { ...about, path: entry.alias, next: "Read it at this path before relying on it." };
  };
  return {
    findDocuments: tool({
      description: "Search the metadata of this project's documents and the company's knowledge (SOPs, working files, company templates) that the user can read: title, file name, kind, site, version, effective date, applicability and whether the version is already connected. Use words from the task (document type, site, visit, topic) or omit the query to list everything. includeHistory adds earlier versions and retired company documents. Metadata is not evidence: open a document to read it.",
      inputSchema: z.strictObject({ query: z.string().max(200).optional(), includeHistory: z.boolean().optional() }),
      execute: async (input, options) => {
        if (!admitted(options.abortSignal)) throw new Error("document discovery is not admitted");
        let candidates: KnowledgeCandidate[] = [];
        let contentSearch: string | undefined;
        const query = input.query?.trim();
        if (searchConfig && query) {
          const gate = await store().agentAccess(tenant.userId, tenant.conversationId, { purpose: "think.discover" }).catch(() => null);
          if (!gate?.ok) return { error: "discovery_refused", detail: "Product discovery authorization could not be established." };
          if (!admitted(options.abortSignal)) throw new Error("document discovery is not admitted");
          const remaining = host.checkDocumentTurn(row);
          const used = host.sql().exec<{ n: number }>("SELECT COUNT(*) AS n FROM think_activity WHERE run_id = ? AND tool = 'knowledgeSearch'", row.run_id).one().n;
          contentSearch = host.env.MIRA_KNOWLEDGE_INDEX ? "limit" : "unavailable";
          if (host.env.MIRA_KNOWLEDGE_INDEX && used < MAX_KNOWLEDGE_SEARCHES) {
            const attempt = host.sql().exec<{ id: number }>("INSERT INTO think_activity (run_id, tool, detail, ok) VALUES (?, 'knowledgeSearch', 'started', 0) RETURNING id", row.run_id).one();
            const signal = AbortSignal.any([...(options.abortSignal ? [options.abortSignal] : []), AbortSignal.timeout(remaining)]);
            // Booked on the pilot envelope as a known-cost utility entry (2026-12-13); a refused booking sends no query.
            const result = await bookedSearch(host.env, tenant.orgId, query, signal, row.run_id);
            candidates = result.candidates;
            contentSearch = result.state;
            host.sql().exec("UPDATE think_activity SET detail = ?, ok = ? WHERE id = ?", `${result.state} ${result.ms}ms${result.booking === "booked" ? "" : ` (${result.booking})`}`, result.state === "unavailable" ? 0 : 1, attempt.id);
            if (!admitted(signal)) throw new Error("document discovery is not admitted");
          }
        }
        const r = await store().discoverDocuments(tenant.userId, tenant.conversationId, input, candidates).catch(() => null);
        if (!r) return { error: "discovery_unavailable", detail: "The catalog could not be searched." };
        if (!r.ok) return { error: "discovery_refused", detail: r.error };
        if (searchConfig && !admitted(options.abortSignal)) throw new Error("document discovery is not admitted");
        if (contentSearch === "hybrid" && !r.acceptedSearchCandidates) contentSearch = "empty";
        // Passages (2026-12-11): only for versions the live registry accepted for this user and conversation (r.acceptedVersionIds).
        const accepted = new Set((r as { acceptedVersionIds?: string[] }).acceptedVersionIds ?? []);
        const passages = new Map(candidates.filter((c) => accepted.has(c.versionId) && c.passages?.length).map((c) => [c.versionId, c.passages!]));
        const documents = r.documents.map((d) => passages.has(d.versionId) ? { ...d, passages: passages.get(d.versionId) } : d);
        return { documents, total: r.total, truncated: r.truncated, connectedVersions: r.connectedCount, conversationLimit: r.limit,
          ...(contentSearch ? { contentSearch } : {}),
          note: passages.size
            ? "Catalog metadata plus matching passages for some versions. Passages are navigation aids with page hints ([p.N]), not evidence: open the document and confirm at that page (readDocument) before relying on a passage."
            : "Catalog metadata only: nothing here is open or evidence until you open and read it." };
      }
    }),
    openDocument: tool({
      description: "Open one document version for this turn by its versionId (from sources.txt or findDocuments). A version not yet connected is connected to this conversation first; it never replaces another version. Returns the path to read for a text document, or the documentId to read an original PDF, DOCX or XLSX with readDocument. Opening is not reading.",
      inputSchema: z.strictObject({ versionId: z.string().regex(/^v-[0-9a-f-]{36}$/) }),
      execute: async ({ versionId }, options) => {
        if (!admitted(options.abortSignal)) throw new Error("document opening is not admitted");
        const earlier = openings.get(versionId);
        if (earlier) return { ...await earlier, note: "Already opened in this turn: the same path or document ID." };
        const opening = open(versionId, options.abortSignal);
        openings.set(versionId, opening);
        const result = await opening.catch((e: unknown) => { openings.delete(versionId); throw e; });
        if ("error" in result) openings.delete(versionId);
        return result;
      }
    })
  };
}
