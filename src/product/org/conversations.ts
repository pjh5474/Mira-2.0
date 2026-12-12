// Conversations: ownership and lifecycle, their connected sources (what the agent may read), source discovery, locks when access is
// revoked, and the access checks the agents and the Reader ask for on every turn.
import { AUDIO_NAME } from "../../runtime/transcript";
import { projectAllows } from "../permissions";
import type { KnowledgeCandidate } from "../knowledge-search";
import { CONVERSATION_SOURCES, DENIED, NOT_FOUND, fail, id, seoulDate, type Row } from "./common";
import type { SourceFile } from "../organization";
import type { OrgCtx } from "./context";

const KIND_LABEL: Record<string, string> = { sop: "Company SOP", working_file: "Company working file", template: "Company template" };
/** What the agents are told about a Company Knowledge source: enough to understand and apply it, without interpretation rules. */
export function knowledgeLabel(doc: Row, version: Row) {
  const parts = [`${KIND_LABEL[String(doc.kind)] ?? "Company document"}: ${String(doc.title)}`, `version ${String(version.seq)}`];
  if (version.effective_from) parts.push(`effective ${String(version.effective_from)}`);
  if (doc.applicability) parts.push(`applies to: ${String(doc.applicability)}`);
  return parts.join("; ").slice(0, 600);
}

/** At most this many catalog entries are returned per search; the agent narrows the query for more. */
export const DISCOVERY_RESULTS = 40;

export async function createConversation(db: OrgCtx, actor: string, projectId: string, title: string, versionIds: string[], caseId: string) {
  const a = db.requireProject(actor, projectId, "assistant.use");
  if (!a) return NOT_FOUND;
  if (a === "denied") return DENIED;
  // ADR-70: a conversation can start without documents (Mira finds them); selected documents are the user's starting context.
  if (versionIds.length > CONVERSATION_SOURCES || new Set(versionIds).size !== versionIds.length) return fail(400, `choose at most ${CONVERSATION_SOURCES} distinct documents`);
  const sources: SourceFile[] = [];
  for (const v of versionIds) {
    if (AUDIO_NAME.test(String(db.one("SELECT name FROM versions WHERE id = ?", v)?.name ?? ""))) return fail(400, "an audio file is used through its transcript: transcribe it and choose the transcript");
    const r = usableSource(db, actor, projectId, v);
    if (!r) return fail(404, "a selected document is not available");
    const company = r.doc.scope === "organization";
    if (company && r.doc.retired_at) return fail(409, "a selected company document is retired");
    // The picker offers the current version; a newer one registered meanwhile means the page is stale. This is a rule of the current
    // picker, not a prohibition on historical versions: Mira can open them (ADR-70), and existing conversations keep the version they pinned.
    if (company && Number(db.one<{ s: number }>("SELECT MAX(seq) AS s FROM versions WHERE document_id = ?", r.doc.id as string)?.s) !== Number(r.version.seq)) {
      return fail(409, `a newer version of "${String(r.doc.title)}" was registered; refresh the page and choose again`);
    }
    sources.push(sourceFile(db, r, r.version.name as string, "user"));
  }
  const names = sources.map((s) => s.name.toLowerCase());
  if (new Set(names).size !== names.length) return fail(409, "two selected documents have the same file name");
  const conversationId = id("c");
  const now = Date.now();
  db.storage.transactionSync(() => {
    db.sql("INSERT INTO conversations (id, project_id, user_id, case_id, title, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'open', ?, ?)",
      conversationId, projectId, actor, caseId, title.slice(0, 160) || "새 대화", now, now);
    for (const s of sources) db.sql("INSERT INTO conversation_sources (conversation_id, version_id, name, role, origin, added_at) VALUES (?, ?, ?, ?, 'user', ?)", conversationId, s.versionId, s.name, s.role, now);
  });
  db.audit(actor, "conversation.create", projectId, conversationId, { sources: versionIds });
  return { ok: true as const, conversationId, sources };
}

/**
 * A version a conversation of this project may use as a source, decided from the current records: readable by the actor now, a document
 * of this project or the organization's Company Knowledge, and not a Mira-produced draft (ADR-66, ADR-70 decision 2). Null otherwise.
 */
export function usableSource(db: OrgCtx, actor: string, projectId: string, versionId: string) {
  const r = db.canRead(actor, versionId);
  // Audio is used through its transcript (a text version derived from it), never staged as a conversation source itself.
  if (!r || r.doc.kind === "draft" || AUDIO_NAME.test(String(r.version.name))) return null;
  return r.doc.scope === "organization" || r.doc.project_id === projectId ? r : null;
}

export function sourceFile(db: OrgCtx, r: { doc: Row; version: Row }, name: string, origin: "user" | "agent"): SourceFile {
  return { versionId: r.version.id as string, documentId: r.doc.id as string, name, key: r.version.r2_key as string, size: r.version.size as number,
    sha256: r.version.sha256 as string, role: r.doc.kind === "template" ? "template" : "reference", knowledge: label(db, r.doc, r.version), origin };
}

/** What the agent is told a source is: domain, kind, title, version and (company) effective date and applicability. Metadata, not evidence. */
export function label(db: OrgCtx, doc: Row, version: Row) {
  if (doc.scope === "organization") return knowledgeLabel(doc, version);
  const site = doc.site_id ? db.one<{ site_number: string }>("SELECT site_number FROM sites WHERE id = ?", doc.site_id as string)?.site_number : null;
  return [`Project ${doc.kind === "template" ? "template" : "document"}: ${String(doc.title)}`, `version ${String(version.seq)}`,
    ...(site ? [`site ${site}`] : []), `registered ${seoulDate(Number(version.created_at))}`].join("; ").slice(0, 600);
}

/**
 * ADR-70: the metadata catalog Mira searches during a turn of this conversation: the project's documents and the organization's Company
 * Knowledge the owner can read now, drafts excluded; the current version of each (with `includeHistory`, every version and retired
 * company documents). Metadata only: returning an entry grants no access to its content and is not evidence; nothing is attached or
 * audited here. `connected` marks the versions already sources of this conversation.
 */
export async function discoverDocuments(db: OrgCtx, actor: string, conversationId: string, opts: { query?: string; includeHistory?: boolean } = {}, candidates: KnowledgeCandidate[] = []) {
  const gate = await db.self.agentAccess(actor, conversationId, { purpose: "think.discover" });
  if (!gate.ok) return { ok: false as const, status: 409 as const, error: gate.reason };
  const c = db.one<{ project_id: string }>("SELECT project_id FROM conversations WHERE id = ?", conversationId)!;
  const connected = new Set(db.sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ? AND excluded = 0", conversationId).map((x) => x.version_id));
  const excluded = new Set(db.sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ? AND excluded = 1", conversationId).map((x) => x.version_id));
  const words = String(opts.query ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  type Entry = { versionId: string; title: string; name: string; domain: "company" | "project"; kind: string; site: string | null;
    version: number; current: boolean; registered: string; effectiveFrom?: string | null; applicability?: string; changeNote?: string;
    retired?: boolean; blinded?: boolean; connected: boolean };
  const found: { score: number; at: number; entry: Entry }[] = [];
  const byId = new Map(candidates.slice(0, 20).map((candidate) => [candidate.versionId, candidate.sha256]));
  const hybrid = new Map<string, Entry>();
  for (const doc of db.sql("SELECT * FROM documents WHERE (project_id = ? OR scope = 'organization') AND kind <> 'draft' AND scope <> 'user'", c.project_id)) { // task uploads: their own conversation only
    const company = doc.scope === "organization";
    if (company && doc.retired_at && !opts.includeHistory) continue;
    const versions = db.sql("SELECT * FROM versions WHERE document_id = ? ORDER BY seq DESC", doc.id as string);
    for (const [i, version] of (opts.includeHistory ? versions : versions.slice(0, 1)).entries()) {
      const versionId = version.id as string;
      if (!usableSource(db, actor, c.project_id, versionId) || excluded.has(versionId)) continue; // the user excluded it from this conversation
      const site = doc.site_id ? db.one<{ site_number: string }>("SELECT site_number FROM sites WHERE id = ?", doc.site_id as string)?.site_number ?? null : null;
      const entry: Entry = { versionId, title: doc.title as string, name: version.name as string, domain: company ? "company" : "project", kind: doc.kind as string, site,
        version: version.seq as number, current: i === 0, registered: seoulDate(Number(version.created_at)),
        ...(company ? { effectiveFrom: (version.effective_from as string | null) ?? null, applicability: (doc.applicability as string | null) ?? "",
          changeNote: (version.change_note as string | null) ?? "", retired: !!doc.retired_at } : {}),
        ...(doc.blinded ? { blinded: true } : {}), connected: connected.has(versionId) };
      const hay = [doc.title, version.name, doc.kind, doc.applicability, version.change_note, site ? `site ${site}` : ""].join(" ").toLowerCase();
      const score = words.filter((w) => hay.includes(w)).length;
      if (byId.get(versionId) === version.sha256 && !doc.blinded && !doc.retired_at && !doc.owner_user_id &&
        (doc.scope === "project" || company)) hybrid.set(versionId, entry);
      if (!words.length || score) found.push({ score, at: Number(version.created_at), entry });
    }
  }
  found.sort((x, y) => y.score - x.score || y.at - x.at);
  const ranked = [...byId.keys()].flatMap((id) => hybrid.has(id) ? [hybrid.get(id)!] : []);
  const merged = new Map<string, Entry>();
  for (let i = 0; i < Math.max(found.length, ranked.length); i++) {
    for (const entry of [found[i]?.entry, ranked[i]]) if (entry && !merged.has(entry.versionId)) merged.set(entry.versionId, entry);
  }
  const total = merged.size;
  return { ok: true as const, documents: [...merged.values()].slice(0, DISCOVERY_RESULTS), total, truncated: total > DISCOVERY_RESULTS,
    ...(candidates.length ? { acceptedSearchCandidates: ranked.length, acceptedVersionIds: ranked.map((entry) => entry.versionId) } : {}),
    connectedCount: connected.size, limit: CONVERSATION_SOURCES };
}

/**
 * ADR-70: connects one version to this conversation when Mira opens it during a turn (append-only; a version already connected is
 * returned as it is). The same rules as a user selection (#usableSource), checked now; historical versions are allowed. The conversation
 * keeps at most CONVERSATION_SOURCES versions: at the limit nothing is evicted or replaced and the caller is told why. A file name already
 * used by another version gets a version suffix, so every source keeps one citation name. Audited as an attachment, not as a reading.
 */
export async function attachSource(db: OrgCtx, actor: string, conversationId: string, versionId: string) {
  const gate = await db.self.agentAccess(actor, conversationId, { purpose: "think.open" });
  if (!gate.ok) return { ok: false as const, status: 409 as const, error: gate.reason };
  const c = db.one<{ project_id: string }>("SELECT project_id FROM conversations WHERE id = ?", conversationId)!;
  const r = usableSource(db, actor, c.project_id, versionId);
  if (!r) return NOT_FOUND;
  const rows = db.sql<{ version_id: string; name: string; origin: string | null; excluded: number }>("SELECT version_id, name, origin, excluded FROM conversation_sources WHERE conversation_id = ?", conversationId);
  const existing = rows.find((x) => x.version_id === versionId);
  if (existing?.excluded) return fail(409, "the user excluded this document from this conversation; it is not used unless the user adds it again");
  if (existing) return { ok: true as const, attached: false, source: sourceFile(db, r, existing.name, existing.origin === "agent" ? "agent" : "user") };
  if (rows.length >= CONVERSATION_SOURCES) {
    return fail(409, `this conversation already uses ${CONVERSATION_SOURCES} document versions, the limit; nothing was replaced. Continue with the connected documents or start a new conversation.`);
  }
  const taken = new Set(rows.map((x) => x.name.toLowerCase()));
  const original = r.version.name as string, dot = original.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [original.slice(0, dot), original.slice(dot)] : [original, ""];
  const name = [original, `${stem}.v${String(r.version.seq)}${ext}`, `${stem}.v${String(r.version.seq)}-${versionId.slice(2, 10)}${ext}`].find((n) => !taken.has(n.toLowerCase()));
  if (!name) return fail(409, "a connected source already uses this file name");
  db.sql("INSERT INTO conversation_sources (conversation_id, version_id, name, role, origin, added_at) VALUES (?, ?, ?, ?, 'agent', ?)",
    conversationId, versionId, name, r.doc.kind === "template" ? "template" : "reference", Date.now());
  db.audit(actor, "conversation.source_attached", c.project_id, conversationId, { versionId, documentId: r.doc.id, name, origin: "agent" });
  return { ok: true as const, attached: true, source: sourceFile(db, r, name, "agent") };
}

/** Why this user's conversation must be locked now, or null: membership, assistant permission or any source no longer readable. */
export function revocation(db: OrgCtx, c: { id: string; project_id: string; user_id: string }): string | null {
  const member = db.member(c.project_id, c.user_id);
  if (!member || !projectAllows(member.role, "assistant.use")) return "project access or assistant permission was removed";
  const sources = db.sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ?", c.id);
  return sources.some((s) => !db.canRead(c.user_id, s.version_id)) ? "access to a source of this conversation was removed" : null;
}

export function lock(db: OrgCtx, c: { id: string; project_id: string; user_id: string }, reason: string) {
  db.sql("UPDATE conversations SET status = 'locked', status_reason = ?, updated_at = ? WHERE id = ? AND status = 'open'", reason, Date.now(), c.id);
  db.audit(c.user_id, "conversation.locked", c.project_id, c.id, { reason });
}

/**
 * PF-03: an access change takes effect on the conversation durably at the moment it is made. Every open conversation of the affected
 * user whose access no longer holds is locked now, in the same request as the change, so a later restoration (revoke, then restore,
 * before the user's next operation) can never reopen a context that contained the revoked material.
 */
export function lockRevoked(db: OrgCtx, userId: string) {
  for (const c of db.sql<{ id: string; project_id: string; user_id: string }>("SELECT id, project_id, user_id FROM conversations WHERE user_id = ? AND status = 'open'", userId)) {
    const reason = revocation(db, c);
    if (reason) lock(db, c, reason);
  }
}

/**
 * The gate for every conversation operation: owner only (no role, organization admin or platform operator sees another user's private
 * conversation); open; the owner still a project member allowed to use the assistant (and, for execution, to approve it); and every source
 * still readable by the owner NOW. A conversation whose sources or membership were revoked is locked for good (by the access change
 * itself, and here as a fallback), so its history cannot be used to reach revoked content. Checked before every operation and again
 * after the operation's work and before its result is delivered (PF-03).
 */
export async function conversationAccess(db: OrgCtx, actor: string, conversationId: string, action: "assistant.use" | "execution.approve" = "assistant.use") {
  const c = db.one<{ id: string; project_id: string; user_id: string; case_id: string; title: string; status: string; status_reason: string | null; exec_gen: number }>("SELECT * FROM conversations WHERE id = ?", conversationId);
  if (!c || c.user_id !== actor || c.status === "deleted") return NOT_FOUND;
  if (c.status === "locked") return { ok: false as const, status: 409 as const, error: "conversation locked", reason: c.status_reason };
  const revoked = revocation(db, c);
  if (revoked) {
    lock(db, c, revoked);
    return { ok: false as const, status: 409 as const, error: "conversation locked", reason: revoked };
  }
  if (action !== "assistant.use" && !projectAllows(db.member(c.project_id, actor)!.role, action)) return DENIED;
  const sources = db.sql<{ version_id: string; name: string; role: string; origin: string | null; added_at: number | null; seq: number; title: string; scope: string;
    excluded: number; required: number; task_role: string | null; document_id: string; latest: number; retired_at: number | null; applicability: string | null; kind: string }>(
    `SELECT s.version_id, s.name, s.role, s.origin, s.added_at, s.excluded, s.required, s.task_role, v.seq, v.document_id, d.title, d.scope, d.kind, d.retired_at, d.applicability,
     (SELECT MAX(seq) FROM versions x WHERE x.document_id = v.document_id) AS latest
     FROM conversation_sources s JOIN versions v ON v.id = s.version_id
     JOIN documents d ON d.id = v.document_id WHERE s.conversation_id = ? ORDER BY s.added_at, s.rowid`, conversationId);
  // Applicability and version conflicts (warnings, never refusals): a newer registered version, a retired company document, the same
  // document connected at two versions, two templates in use, or an applicability statement the user should check against the task.
  const active = sources.filter((s) => !s.excluded);
  const templates = active.filter((s) => s.task_role === "template" || s.kind === "template");
  const warningsOf = (s: (typeof sources)[number]) => s.excluded ? [] : [
    ...(Number(s.latest) > Number(s.seq) ? [`a newer version (v${s.latest}) of this document is registered`] : []),
    ...(s.retired_at ? ["this company document is retired"] : []),
    ...(active.some((o) => o !== s && o.document_id === s.document_id) ? ["another version of the same document is also connected"] : []),
    ...(templates.length > 1 && templates.includes(s) && !active.some((o) => o.task_role === "template") ? ["more than one template is connected; select the template for this document"] : []),
    ...(s.applicability ? [`applicability: ${s.applicability.slice(0, 200)}`] : [])];
  return { ok: true as const, conversation: { id: c.id, projectId: c.project_id, caseId: c.case_id, title: c.title },
    sources: sources.map((s) => ({ versionId: s.version_id, name: s.name, role: s.role, origin: s.origin === "agent" ? "agent" as const : "user" as const,
      addedAt: s.added_at, version: s.seq, title: s.title, domain: s.scope === "organization" ? "company" as const : s.scope === "user" ? "task" as const : "project" as const,
      excluded: !!s.excluded, required: !!s.required, template: s.task_role === "template", latestVersion: Number(s.latest), warnings: warningsOf(s) })),
    execGen: Number(c.exec_gen) };
}

/**
 * The one authorization at every agent-use boundary of a product conversation (PF-03, PF-07): Think staging its sources at turn start,
 * each Reader selection (before the container starts, again before the bytes are staged and again before its result is returned), and
 * Writer admission and staging. The conversation must be open and owned by this user, the user must still hold assistant.use (and
 * execution.approve for the Writer) and read every conversation source now. Every registry storage key given must be a source version of
 * this conversation with that exact digest. A revoked conversation is locked here (durably). With `audit`, the AUTHORIZATION of agent
 * access to blinded source versions is recorded as `blinded.access_authorized` (purpose, conversation, version). It is not a record that
 * the bytes were staged or read: the agent records that separately, after it happened (recordAgentUse; PF-07).
 * "writer.continue" is the running Writer's periodic check (its guard): a refusal cancels the run (PF-03).
 */
export async function agentAccess(db: OrgCtx, userId: string, conversationId: string, use: { purpose: "think.stage" | "think.discover" | "think.open" | "think.dispatch" | "reader.read" | "reader.check" | "writer.admit" | "writer.stage" | "writer.continue" | "delivery";
  sources?: { key: string; sha256: string }[]; audit?: boolean; execGen?: number }): Promise<{ ok: true; versionIds: string[]; execGen: number } | { ok: false; reason: string }> {
  const c = db.one<{ id: string; project_id: string; user_id: string; status: string; exec_gen: number }>("SELECT id, project_id, user_id, status, exec_gen FROM conversations WHERE id = ?", conversationId);
  if (!c || c.user_id !== userId || c.status !== "open") return { ok: false, reason: "conversation is not open for this user" };
  const revoked = revocation(db, c);
  if (revoked) { lock(db, c, revoked); return { ok: false, reason: revoked }; }
  const member = db.member(c.project_id, userId);
  if (!member) { lock(db, c, "project membership was removed"); return { ok: false, reason: "project membership was removed" }; }
  if ((use.purpose === "writer.admit" || use.purpose === "writer.stage" || use.purpose === "writer.continue") && !projectAllows(member.role, "execution.approve")) {
    return { ok: false, reason: "execution approval permission was removed" };
  }
  // PF-03: a Writer (or its delivery) admitted under an earlier execution-authorization generation never continues.
  if (use.execGen !== undefined && use.execGen !== Number(c.exec_gen)) return { ok: false, reason: "execution authorization was withdrawn after this run was approved" };
  const versionIds: string[] = [];
  for (const source of use.sources ?? []) {
    const v = db.one<{ id: string; excluded: number }>(`SELECT v.id, s.excluded FROM versions v JOIN conversation_sources s ON s.version_id = v.id
      WHERE s.conversation_id = ? AND v.r2_key = ? AND v.sha256 = ?`, conversationId, source.key, source.sha256);
    if (!v) return { ok: false, reason: "not a source version of this conversation" };
    if (v.excluded) return { ok: false, reason: "the user excluded this source from this conversation" };
    versionIds.push(v.id);
  }
  if (use.audit) {
    const blinded = (use.sources ? versionIds : db.sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ?", conversationId).map((r) => r.version_id))
      .filter((v) => !!db.one<{ blinded: number }>("SELECT d.blinded FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", v)?.blinded);
    for (const v of blinded) db.audit(userId, "blinded.access_authorized", c.project_id, v, { purpose: use.purpose, conversationId });
  }
  return { ok: true, versionIds, execGen: Number(c.exec_gen) };
}

/**
 * PF-07: the record of an agent's ACTUAL use of blinded source versions, made by the agent after it happened: "staged" (the bytes were
 * placed into the agent's environment: Think's workspace or the Writer's container) or "read" (the Reader returned a reading of it).
 * Only blinded versions that are sources of this conversation are recorded. Records a fact; authorizes nothing.
 */
export async function recordAgentUse(db: OrgCtx, userId: string, conversationId: string, use: { purpose: string; kind: "staged" | "read"; sources: { key: string; sha256: string }[] }) {
  const c = db.one<{ project_id: string; user_id: string }>("SELECT project_id, user_id FROM conversations WHERE id = ?", conversationId);
  if (!c || c.user_id !== userId) return { recorded: 0 };
  let recorded = 0;
  for (const s of use.sources.slice(0, 60)) {
    const v = db.one<{ id: string; blinded: number }>(`SELECT v.id, d.blinded FROM versions v JOIN documents d ON d.id = v.document_id
      JOIN conversation_sources cs ON cs.version_id = v.id WHERE cs.conversation_id = ? AND v.r2_key = ? AND v.sha256 = ?`, conversationId, s.key, s.sha256);
    if (!v?.blinded) continue;
    db.audit(userId, use.kind === "read" ? "blinded.agent_read" : "blinded.agent_staged", c.project_id, v.id, { purpose: String(use.purpose).slice(0, 40), conversationId });
    recorded++;
  }
  return { recorded };
}

/**
 * The original-reader boundary (DocumentAgent, before any container or parser work): agentAccess with purpose "reader.read" (audited) for
 * a registry original, or for the delivered draft of one of the conversation's own production runs when no key is given.
 */
export async function readerAccess(db: OrgCtx, userId: string, conversationId: string, source?: { key: string; sha256: string }): Promise<{ ok: true; versionId: string | null } | { ok: false; reason: string }> {
  const r = await db.self.agentAccess(userId, conversationId, { purpose: "reader.read", ...(source ? { sources: [source] } : {}), audit: true });
  return r.ok ? { ok: true, versionId: r.versionIds[0] ?? null } : r;
}

export async function touchConversation(db: OrgCtx, conversationId: string) { db.sql("UPDATE conversations SET updated_at = ? WHERE id = ?", Date.now(), conversationId); }

export async function listConversations(db: OrgCtx, actor: string, projectId: string) {
  if (!db.member(projectId, actor)) return NOT_FOUND;
  return { ok: true as const, conversations: db.sql("SELECT id, title, status, status_reason, updated_at FROM conversations WHERE project_id = ? AND user_id = ? AND status != 'deleted' ORDER BY updated_at DESC", projectId, actor) };
}

/**
 * Basic lifecycle: open -> locked (revocation) -> deleted. Deletion removes the conversation from every product view and API at once.
 * The Think session content itself is retained by the platform until session purge exists (limitations: required before genuine
 * multi-user operational use); no product route can reach it.
 */
export async function deleteConversation(db: OrgCtx, actor: string, conversationId: string) {
  const c = db.one<{ user_id: string; project_id: string; status: string }>("SELECT user_id, project_id, status FROM conversations WHERE id = ?", conversationId);
  if (!c || c.user_id !== actor || c.status === "deleted") return NOT_FOUND;
  db.sql("UPDATE conversations SET status = 'deleted', status_reason = 'deleted by owner', updated_at = ? WHERE id = ?", Date.now(), conversationId);
  db.audit(actor, "conversation.delete", c.project_id, conversationId);
  return { ok: true as const, caseId: db.one<{ case_id: string }>("SELECT case_id FROM conversations WHERE id = ?", conversationId)!.case_id, projectId: c.project_id };
}
