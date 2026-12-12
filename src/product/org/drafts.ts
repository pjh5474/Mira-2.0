// Generated drafts and their lifecycle: publication from a run, revisions, final versions, source controls, review requests and sharing.
import { projectAllows, promotionScope } from "../permissions";
import { DENIED, NOT_FOUND, fail, id, type Row } from "./common";
import type { OrgCtx } from "./context";

// ---- formal review workflow (slice 2) -----------------------------------------------------------------------------------------------
// A review request pins one shared draft version by id and digest. Only a Reviewer/QA (draft.approve) who can read that version now, and
// who is neither the requester nor the draft's author, decides it: approved (formal approval of that exact version; not release, issuance
// or transmission) or changes requested (with a reason). The requester may withdraw an open request. One open request per version.
// Nothing here needs the user to list reference documents or assign their purposes: a request carries the draft and an optional scope.

/** The most requests one queue response shows; applied after the read check and queue eligibility (open requests first). */
export const REVIEW_QUEUE_LIMIT = 200;

/** Idempotent by run. The draft starts personal to the conversation owner, inherits blinding, and is derived from the staged sources. */
export async function publishDraft(db: OrgCtx, actor: string, conversationId: string, d: { runId: string; documentId: string; versionId: string; title: string; name: string; sha256: string; size: number; key: string; derivedFrom: string[]; meta: unknown; execGen?: number }) {
  const existing = db.one<{ id: string; document_id: string }>("SELECT id, document_id FROM versions WHERE run_id = ?", d.runId);
  if (existing) return { ok: true as const, documentId: existing.document_id, versionId: existing.id, existing: true };
  const access = await db.self.conversationAccess(actor, conversationId);
  if (!access.ok) return access;
  const allowed = new Set(access.sources.map((s) => s.versionId));
  if (!d.derivedFrom.length || d.derivedFrom.some((v) => !allowed.has(v))) return fail(400, "a draft derives only from its conversation's sources");
  const org = await db.info();
  if (!org || d.key !== `org/${org.id}/d/${d.documentId}/${d.versionId}/${d.name}`) return fail(400, "storage key does not match the registry identity");
  const scopes = d.derivedFrom.map((v) => db.scopeOf(db.one("SELECT d.scope, d.site_id, d.owner_user_id FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", v) as never));
  const narrow = promotionScope(scopes);
  const blinded = d.derivedFrom.some((v) => !!db.one<{ blinded: number }>("SELECT d.blinded FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", v)?.blinded);
  // PF-03: first publication is decided on the execution authorization the run was admitted under (synchronously, with the write below):
  // a run whose approval was withdrawn after admission (exec_gen changed, even if later restored) is never published.
  if (d.execGen === undefined || d.execGen !== Number(db.one<{ exec_gen: number }>("SELECT exec_gen FROM conversations WHERE id = ?", conversationId)?.exec_gen)) {
    return fail(409, "execution authorization was withdrawn after this run was approved");
  }
  db.storage.transactionSync(() => {
    db.sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, 'user', ?, ?, 'project', 'draft', ?, ?, ?, ?)",
      d.documentId, access.conversation.projectId, narrow?.kind === "site" ? narrow.siteId : null, actor, d.title.slice(0, 200), blinded ? 1 : 0, actor, Date.now());
    db.sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, derived_from, run_id, conversation_id, meta) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      d.versionId, d.documentId, d.name, d.sha256, d.size, d.key, actor, Date.now(), JSON.stringify(d.derivedFrom), d.runId, conversationId, JSON.stringify(d.meta));
  });
  db.audit(actor, "draft.publish", access.conversation.projectId, d.documentId, { versionId: d.versionId, runId: d.runId, sha256: d.sha256 });
  return { ok: true as const, documentId: d.documentId, versionId: d.versionId, existing: false };
}

/**
 * The working document behind a draft version the actor can read: its generating run (null for an uploaded first version), conversation,
 * digest, name and, for an uploaded first version, the conversation source it copies (the case file a Judge or revision stages). Or null.
 */
export async function draftOrigin(db: OrgCtx, actor: string, versionId: string) {
  const r = db.canRead(actor, versionId);
  if (!r || r.doc.kind !== "draft" || !r.version.conversation_id) return null;
  const meta = r.version.meta ? JSON.parse(String(r.version.meta)) as { origin?: string; uploadedFrom?: { versionId: string; name: string } } : {};
  return { runId: (r.version.run_id as string | null) ?? null, conversationId: r.version.conversation_id as string, sha256: r.version.sha256 as string,
    name: r.version.name as string, documentId: r.doc.id as string, ownerUserId: r.doc.owner_user_id as string | null,
    uploadedFrom: meta.origin === "uploaded" ? meta.uploadedFrom ?? null : null };
}

/** Records, before dispatch, which version of which working document a Judge or revision run concerns (idempotent by run). */
export async function recordDocumentRun(db: OrgCtx, actor: string, versionId: string, runId: string, role: "judge" | "revision", request: Record<string, unknown>) {
  const r = db.canRead(actor, versionId);
  if (!r || r.doc.kind !== "draft" || r.doc.owner_user_id !== actor || !r.version.conversation_id) return NOT_FOUND;
  db.sql("INSERT INTO document_runs (run_id, document_id, version_id, conversation_id, role, request, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(run_id) DO NOTHING",
    runId, r.doc.id as string, versionId, r.version.conversation_id as string, role, JSON.stringify(request ?? null).slice(0, 20000), actor, Date.now());
  return { ok: true as const };
}

/**
 * The user's control of one conversation source: exclude (or include again), required reading, and template selection (at most one per
 * conversation; selecting another replaces it). Excluding clears required and template. Applies to tasks started from now on; earlier
 * versions keep the sources they were made from. No approval step: the conversation owner decides.
 */
export async function setSourceControl(db: OrgCtx, actor: string, conversationId: string, versionId: string, x: { excluded?: boolean; required?: boolean; template?: boolean }) {
  const access = await db.self.conversationAccess(actor, conversationId);
  if (!access.ok) return access;
  const row = db.one<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ? AND version_id = ?", conversationId, versionId);
  if (!row) return NOT_FOUND;
  db.storage.transactionSync(() => {
    if (x.excluded !== undefined) db.sql(`UPDATE conversation_sources SET excluded = ?${x.excluded ? ", required = 0, task_role = NULL" : ""} WHERE conversation_id = ? AND version_id = ?`, x.excluded ? 1 : 0, conversationId, versionId);
    if (x.required !== undefined) db.sql("UPDATE conversation_sources SET required = ? WHERE conversation_id = ? AND version_id = ? AND excluded = 0", x.required ? 1 : 0, conversationId, versionId);
    if (x.template === true) {
      db.sql("UPDATE conversation_sources SET task_role = NULL WHERE conversation_id = ? AND task_role = 'template'", conversationId);
      db.sql("UPDATE conversation_sources SET task_role = 'template', excluded = 0 WHERE conversation_id = ? AND version_id = ?", conversationId, versionId);
    } else if (x.template === false) db.sql("UPDATE conversation_sources SET task_role = NULL WHERE conversation_id = ? AND version_id = ?", conversationId, versionId);
  });
  db.audit(actor, "conversation.source_control", access.conversation.projectId, conversationId, { versionId, ...x });
  const after = await db.self.conversationAccess(actor, conversationId);
  return after.ok ? { ok: true as const, sources: after.sources } : after;
}

/** The user's source controls of a conversation, for a Think turn's booking (owner-only, as every conversation operation). */
export async function sourceControls(db: OrgCtx, actor: string, conversationId: string) {
  const access = await db.self.conversationAccess(actor, conversationId);
  return access.ok ? { ok: true as const, sources: access.sources.map((s) => ({ versionId: s.versionId, excluded: s.excluded, required: s.required, template: s.template, warnings: s.warnings })) }
    : { ok: false as const };
}

/**
 * A task-specific upload: a document for this conversation's task only (scope 'user', readable by its uploader alone, connected to this
 * conversation). It is not registered in the project or the company knowledge and is never indexed for search.
 */
export async function canRegisterTask(db: OrgCtx, actor: string, conversationId: string) {
  const access = await db.self.conversationAccess(actor, conversationId);
  return access.ok ? { ok: true as const } : access;
}

export async function registerTaskDocument(db: OrgCtx, actor: string, conversationId: string, documentId: string, versionId: string, kind: "source" | "template", v: { name: string; sha256: string; size: number; key: string }) {
  const access = await db.self.conversationAccess(actor, conversationId);
  if (!access.ok) return access;
  const org = await db.info();
  if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
  const projectId = access.conversation.projectId;
  db.storage.transactionSync(() => {
    db.sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, 'user', NULL, ?, 'project', ?, ?, 0, ?, ?)",
      documentId, projectId, actor, kind, `${v.name} (this conversation only)`.slice(0, 200), actor, Date.now());
    db.sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)",
      versionId, documentId, v.name, v.sha256, v.size, v.key, actor, Date.now());
  });
  db.audit(actor, "document.task_upload", projectId, documentId, { versionId, conversationId, sha256: v.sha256, kind });
  return { ok: true as const, documentId, versionId };
}

/** Removes a run binding the engine refused (nothing was admitted under it). */
export async function dropDocumentRun(db: OrgCtx, actor: string, runId: string) {
  db.sql("DELETE FROM document_runs WHERE run_id = ? AND created_by = ?", runId, actor);
}

/**
 * The Document Workspace view of one working document: every version the actor can read (number, parent, author or generating run,
 * time, request, the runs that concern it) and the final designation. Older versions stay readable; nothing is overwritten.
 */
export async function documentLifecycle(db: OrgCtx, actor: string, versionId: string) {
  const r = db.canRead(actor, versionId);
  if (!r || r.doc.kind !== "draft") return NOT_FOUND;
  const documentId = r.doc.id as string;
  const versions = db.sql("SELECT * FROM versions WHERE document_id = ? ORDER BY seq", documentId).filter((v) => !!db.canRead(actor, v.id as string)).map((v) => ({
    id: v.id as string, seq: v.seq as number, name: v.name as string, sha256: v.sha256 as string, size: v.size as number, createdAt: v.created_at as number,
    createdBy: v.created_by as string, parentVersionId: (v.parent_version_id as string | null) ?? null, runId: (v.run_id as string | null) ?? null,
    metaJson: (v.meta as string | null) ?? null }));
  const runs = db.sql("SELECT run_id, version_id, role, request, created_at FROM document_runs WHERE document_id = ? ORDER BY created_at", documentId).map((x) => ({
    runId: x.run_id as string, versionId: x.version_id as string, role: x.role as string, requestJson: (x.request as string | null) ?? null, createdAt: x.created_at as number }));
  return { ok: true as const, document: { id: documentId, title: r.doc.title as string, ownerUserId: r.doc.owner_user_id as string | null, projectId: r.doc.project_id as string,
    finalVersionId: (r.doc.final_version_id as string | null) ?? null }, conversationId: (r.version.conversation_id as string | null) ?? null, versions, runs };
}

/** Revision runs of a working document still awaiting publication (the Worker checks each run and publishes a succeeded one). */
export async function pendingRevisions(db: OrgCtx, actor: string, documentId: string) {
  return db.sql("SELECT d.run_id, d.version_id, d.request FROM document_runs d LEFT JOIN versions v ON v.run_id = d.run_id WHERE d.document_id = ? AND d.role = 'revision' AND v.id IS NULL AND d.created_by = ?", documentId, actor)
    .map((x) => ({ runId: x.run_id as string, parentVersionId: x.version_id as string, requestJson: (x.request as string | null) ?? null }));
}

/**
 * Publishes a succeeded revision as the NEXT immutable version of the same working document, with its actual parent (idempotent by run).
 * As the first draft: personal, derived from the parent's sources and every source staged for the run (all of the conversation's), and
 * only under the execution authorization the run was admitted with (PF-03).
 */
export async function publishRevision(db: OrgCtx, actor: string, d: { runId: string; versionId: string; name: string; sha256: string; size: number; key: string; derivedFrom: string[]; meta: Record<string, unknown>; execGen?: number }) {
  const existing = db.one<{ id: string; document_id: string }>("SELECT id, document_id FROM versions WHERE run_id = ?", d.runId);
  if (existing) return { ok: true as const, documentId: existing.document_id, versionId: existing.id, existing: true };
  const run = db.one<{ document_id: string; version_id: string; conversation_id: string; created_by: string }>("SELECT * FROM document_runs WHERE run_id = ? AND role = 'revision'", d.runId);
  if (!run || run.created_by !== actor) return NOT_FOUND;
  const parent = db.canRead(actor, run.version_id);
  if (!parent || parent.doc.owner_user_id !== actor) return NOT_FOUND;
  const access = await db.self.conversationAccess(actor, run.conversation_id);
  if (!access.ok) return access;
  const allowed = new Set([...access.sources.map((s) => s.versionId), ...(JSON.parse(String(parent.version.derived_from)) as string[])]);
  if (d.derivedFrom.some((v) => !allowed.has(v))) return fail(400, "a revision derives only from its parent's and its conversation's sources");
  const org = await db.info();
  if (!org || d.key !== `org/${org.id}/d/${run.document_id}/${d.versionId}/${d.name}`) return fail(400, "storage key does not match the registry identity");
  if (d.execGen === undefined || d.execGen !== Number(db.one<{ exec_gen: number }>("SELECT exec_gen FROM conversations WHERE id = ?", run.conversation_id)?.exec_gen)) {
    return fail(409, "execution authorization was withdrawn after this run was approved");
  }
  const derived = [...new Set([...(JSON.parse(String(parent.version.derived_from)) as string[]), ...d.derivedFrom])];
  db.storage.transactionSync(() => {
    const seq = Number(db.one<{ n: number }>("SELECT MAX(seq) AS n FROM versions WHERE document_id = ?", run.document_id)?.n ?? 0) + 1;
    db.sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, derived_from, run_id, conversation_id, meta, parent_version_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      d.versionId, run.document_id, seq, d.name, d.sha256, d.size, d.key, actor, Date.now(), JSON.stringify(derived), d.runId, run.conversation_id, JSON.stringify(d.meta), run.version_id);
  });
  db.audit(actor, "draft.revision_publish", access.conversation.projectId, run.document_id, { versionId: d.versionId, parentVersionId: run.version_id, runId: d.runId, sha256: d.sha256 });
  return { ok: true as const, documentId: run.document_id, versionId: d.versionId, existing: false };
}

/**
 * An uploaded document enters the same lifecycle: its working document's first version is a byte copy (own key) of a source connected to
 * the conversation; the registered original stays unchanged. Personal to the conversation owner, derived from that source.
 */
export async function startUploadedDocument(db: OrgCtx, actor: string, conversationId: string, d: { sourceVersionId: string; documentId: string; versionId: string; key: string; title: string }) {
  const access = await db.self.conversationAccess(actor, conversationId, "execution.approve");
  if (!access.ok) return access;
  const source = access.sources.find((s) => s.versionId === d.sourceVersionId);
  const src = source ? db.canRead(actor, d.sourceVersionId) : null;
  if (!source || !src) return fail(404, "connect the document to this conversation first");
  const existing = db.one<{ id: string; document_id: string }>("SELECT v.id, v.document_id FROM versions v JOIN documents d ON d.id = v.document_id WHERE d.kind = 'draft' AND d.owner_user_id = ? AND v.conversation_id = ? AND v.seq = 1 AND v.meta LIKE ?",
    actor, conversationId, `%"uploadedFrom":{"versionId":"${d.sourceVersionId}"%`);
  if (existing) return { ok: true as const, documentId: existing.document_id, versionId: existing.id, existing: true };
  const org = await db.info();
  const name = src.version.name as string;
  if (!org || d.key !== `org/${org.id}/d/${d.documentId}/${d.versionId}/${name}`) return fail(400, "storage key does not match the registry identity");
  const scope = db.scopeOf(src.doc as never);
  const meta = { origin: "uploaded", uploadedFrom: { versionId: d.sourceVersionId, name: source.name, sha256: src.version.sha256 }, notice: "Working copy of an uploaded document. The registered original is unchanged." };
  db.storage.transactionSync(() => {
    db.sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, 'user', ?, ?, 'project', 'draft', ?, ?, ?, ?)",
      d.documentId, access.conversation.projectId, scope.kind === "site" ? scope.siteId : null, actor, d.title.slice(0, 200), src.doc.blinded ? 1 : 0, actor, Date.now());
    db.sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, derived_from, run_id, conversation_id, meta) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)",
      d.versionId, d.documentId, name, src.version.sha256 as string, src.version.size as number, d.key, actor, Date.now(), JSON.stringify([d.sourceVersionId]), conversationId, JSON.stringify(meta));
  });
  db.audit(actor, "draft.upload_start", access.conversation.projectId, d.documentId, { versionId: d.versionId, sourceVersionId: d.sourceVersionId });
  return { ok: true as const, documentId: d.documentId, versionId: d.versionId, existing: false, sourceKey: src.version.r2_key as string, sha256: src.version.sha256 as string, size: src.version.size as number };
}

/** The CRA's final-version designation: a selection of one version of their working document, audited; later revisions stay possible. */
export async function setFinalVersion(db: OrgCtx, actor: string, versionId: string, final: boolean) {
  const r = db.canRead(actor, versionId);
  if (!r || r.doc.kind !== "draft" || r.doc.owner_user_id !== actor) return NOT_FOUND;
  db.sql("UPDATE documents SET final_version_id = ? WHERE id = ?", final ? versionId : null, r.doc.id as string);
  db.audit(actor, final ? "draft.final_designated" : "draft.final_cleared", r.doc.project_id as string, r.doc.id as string, { versionId, seq: r.version.seq });
  return { ok: true as const };
}

/** User control of a conversation's sources (Sources panel): connect a readable project or Company Knowledge version. */
export async function connectSource(db: OrgCtx, actor: string, conversationId: string, versionId: string) {
  const access = await db.self.conversationAccess(actor, conversationId);
  if (!access.ok) return access;
  // A user adding a document back includes it again (an exclusion is the user's own choice, reversed only by the user).
  db.sql("UPDATE conversation_sources SET excluded = 0, origin = 'user' WHERE conversation_id = ? AND version_id = ? AND excluded = 1", conversationId, versionId);
  const r = await db.self.attachSource(actor, conversationId, versionId);
  if (r.ok && r.attached) db.sql("UPDATE conversation_sources SET origin = 'user' WHERE conversation_id = ? AND version_id = ?", conversationId, versionId);
  return r.ok ? { ...r, source: { ...r.source, origin: "user" as const } } : r;
}

export async function draftForRun(db: OrgCtx, actor: string, runId: string) {
  const v = db.one<{ id: string; document_id: string }>("SELECT id, document_id FROM versions WHERE run_id = ?", runId);
  return v && db.canRead(actor, v.id) ? { documentId: v.document_id, versionId: v.id } : null;
}

/** Content review: a person records that they reviewed the draft and its required-content ledger. Not formal approval. */
export async function reviewDraft(db: OrgCtx, actor: string, versionId: string, note: string) {
  const r = db.canRead(actor, versionId);
  if (!r || r.doc.kind !== "draft") return NOT_FOUND;
  const a = db.requireProject(actor, r.doc.project_id as string, "draft.review");
  if (!a || a === "denied") return DENIED;
  db.sql("INSERT INTO reviews (version_id, user_id, at, note) VALUES (?, ?, ?, ?)", versionId, actor, Date.now(), note.slice(0, 2000));
  db.audit(actor, "draft.content_review", r.doc.project_id as string, versionId, { note: "content review; not formal approval" });
  return { ok: true as const };
}

export async function reviewsOf(db: OrgCtx, actor: string, versionId: string) {
  if (!db.canRead(actor, versionId)) return NOT_FOUND;
  return { ok: true as const, reviews: db.sql<{ user_id: string; at: number; note: string | null; email: string | null }>("SELECT r.user_id, r.at, r.note, m.email FROM reviews r LEFT JOIN members m ON m.user_id = r.user_id WHERE r.version_id = ? ORDER BY r.at", versionId) };
}

export async function requestReview(db: OrgCtx, actor: string, versionId: string, scope: string) {
  const r = db.canRead(actor, versionId);
  if (!r || r.doc.kind !== "draft") return NOT_FOUND;
  const projectId = r.doc.project_id as string;
  const a = db.requireProject(actor, projectId, "draft.share");
  if (!a) return NOT_FOUND;
  if (a === "denied") return DENIED;
  if (r.doc.scope === "user") return fail(409, "share the draft with the project before requesting a formal review");
  if (db.one("SELECT id FROM review_requests WHERE version_id = ? AND status = 'open'", versionId)) return fail(409, "this version already has an open review request");
  // An approval binds this exact version: it is not reopened by an ordinary new request (a new version gets its own). Withdrawal or
  // reopening of an approval is a later, explicit lifecycle decision (ADR-69 decision 2b).
  if (db.one("SELECT id FROM review_requests WHERE version_id = ? AND sha256 = ? AND status = 'approved'", versionId, String(r.version.sha256)))
    return fail(409, "this version is formally approved; request the review of a new version instead");
  const rid = id("r");
  db.sql("INSERT INTO review_requests (id, project_id, version_id, sha256, requested_by, scope, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)",
    rid, projectId, versionId, String(r.version.sha256), actor, scope.trim().slice(0, 2000) || null, Date.now());
  db.audit(actor, "review.request", projectId, versionId, { requestId: rid, sha256: r.version.sha256 });
  return { ok: true as const, requestId: rid };
}

export function reviewView(db: OrgCtx, actor: string, q: Row) {
  const r = db.canRead(actor, String(q.version_id));
  if (!r) return null; // permission-filtered: a request on an unreadable version is not visible
  const role = db.member(String(q.project_id), actor)?.role;
  const email = (u: unknown) => u ? db.one<{ email: string }>("SELECT email FROM members WHERE user_id = ?", String(u))?.email ?? null : null;
  return { id: String(q.id), projectId: String(q.project_id), versionId: String(q.version_id), sha256: String(q.sha256), title: String(r.doc.title), name: String(r.version.name),
    status: String(q.status), scope: q.scope ?? null, requestedBy: email(q.requested_by), createdAt: Number(q.created_at),
    decidedBy: email(q.decided_by), decidedAt: q.decided_at ?? null, decisionNote: q.decision_note ?? null,
    canDecide: q.status === "open" && projectAllows(role, "draft.approve") && q.requested_by !== actor && r.version.created_by !== actor,
    canWithdraw: q.status === "open" && q.requested_by === actor, mine: q.requested_by === actor };
}

export async function decideReview(db: OrgCtx, actor: string, requestId: string, decision: "approved" | "changes_requested", note: string) {
  const q = db.one("SELECT * FROM review_requests WHERE id = ?", requestId);
  const view = q ? reviewView(db, actor, q) : null;
  if (!q || !view) return NOT_FOUND;
  const a = db.requireProject(actor, String(q.project_id), "draft.approve");
  if (!a || a === "denied") return DENIED;
  if (q.status !== "open") return fail(409, "the review request is no longer open");
  if (!view.canDecide) return fail(403, "the requester or the draft's author cannot decide its formal review");
  if (decision === "changes_requested" && !note.trim()) return fail(400, "say what needs to change");
  const current = db.one<{ sha256: string }>("SELECT sha256 FROM versions WHERE id = ?", String(q.version_id));
  if (current?.sha256 !== q.sha256) return fail(409, "the version changed after the review was requested");
  db.sql("UPDATE review_requests SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ? AND status = 'open'",
    decision, actor, Date.now(), note.trim().slice(0, 2000) || null, requestId);
  db.audit(actor, decision === "approved" ? "review.approved" : "review.changes_requested", String(q.project_id), String(q.version_id),
    { requestId, sha256: q.sha256, ...(decision === "approved" ? { note: "formal approval of this exact version; not release, issuance or transmission" } : {}) });
  return { ok: true as const, status: decision };
}

export async function withdrawReview(db: OrgCtx, actor: string, requestId: string) {
  const q = db.one("SELECT * FROM review_requests WHERE id = ?", requestId);
  if (!q || q.requested_by !== actor || !reviewView(db, actor, q)) return NOT_FOUND;
  if (q.status !== "open") return fail(409, "the review request is no longer open");
  db.sql("UPDATE review_requests SET status = 'withdrawn', decided_at = ? WHERE id = ? AND status = 'open'", Date.now(), requestId);
  db.audit(actor, "review.withdrawn", String(q.project_id), String(q.version_id), { requestId });
  return { ok: true as const };
}

/**
 * Review requests the actor may see: of one version (its full history, newest first), of one project (the PM queue), or the actor's own
 * queue across projects. A queue is a workspace, not a history list: open requests come first, and the display limit is applied only
 * after the read check and queue eligibility, so newer closed or unreadable requests can never hide actionable pending work.
 */
export async function reviewRequests(db: OrgCtx, actor: string, filter: { versionId?: string; projectId?: string; mine?: boolean }) {
  if (!db.orgRole(actor)) return DENIED;
  if (filter.projectId && !db.member(filter.projectId, actor)) return NOT_FOUND;
  const queueOrder = "ORDER BY (status = 'open') DESC, created_at DESC";
  const rows = filter.versionId ? db.sql("SELECT * FROM review_requests WHERE version_id = ? ORDER BY created_at DESC", filter.versionId)
    : filter.projectId ? db.sql(`SELECT * FROM review_requests WHERE project_id = ? ${queueOrder}`, filter.projectId)
    : db.sql(`SELECT * FROM review_requests WHERE status = 'open' OR requested_by = ? ${queueOrder}`, actor);
  const requests = [];
  for (const q of rows) {
    const v = reviewView(db, actor, q);
    if (!v || (filter.mine && !v.canDecide && !v.mine)) continue;
    requests.push(v);
    if (!filter.versionId && requests.length >= REVIEW_QUEUE_LIMIT) break;
  }
  return { ok: true as const, requests };
}

/** Promotion of one's own draft into the shared project record: explicit, authorized, and never wider than its sources' scope. */
export async function shareDraft(db: OrgCtx, actor: string, documentId: string) {
  const d = db.one<{ id: string; project_id: string; scope: string; owner_user_id: string | null; kind: string }>("SELECT * FROM documents WHERE id = ?", documentId);
  if (!d || d.kind !== "draft" || d.scope !== "user" || d.owner_user_id !== actor) return NOT_FOUND;
  const a = db.requireProject(actor, d.project_id, "draft.share");
  if (!a) return NOT_FOUND;
  if (a === "denied") return DENIED;
  const v = db.one<{ id: string; derived_from: string }>("SELECT id, derived_from FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", documentId)!;
  if (!db.canRead(actor, v.id)) return NOT_FOUND;
  const scopes = (JSON.parse(v.derived_from) as string[]).map((p) => db.scopeOf(db.one("SELECT d.scope, d.site_id, d.owner_user_id FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", p) as never));
  const target = promotionScope(scopes);
  if (!target || target.kind === "user") return fail(409, "its sources span more than one site or include personal material; it stays personal");
  db.sql("UPDATE documents SET scope = ?, site_id = ?, owner_user_id = NULL, shared_at = ? WHERE id = ?", target.kind, target.kind === "site" ? target.siteId : null, Date.now(), documentId);
  db.audit(actor, "draft.share", d.project_id, documentId, { scope: target });
  return { ok: true as const, scope: target };
}
