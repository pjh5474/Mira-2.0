// The document registry: registration, listing, version reads (with the revocation linearization point) and Company Knowledge.
import { AUDIO_NAME } from "../../runtime/transcript";
import { orgAllows, projectAllows, scopeReadable, type DocScope } from "../permissions";
import { DENIED, KNOWLEDGE_KINDS, NOT_FOUND, fail, type Fail, type Row } from "./common";
import type { DocumentMeta, KnowledgeMeta } from "../organization";
import type { OrgCtx } from "./context";

// ---- Company Knowledge (slice 2) ---------------------------------------------------------------------------------------------------
// Organization-scoped registry documents: SOPs, working files and company templates. Owners and admins register, version and retire
// them; every active member reads them and may select a current one as a conversation source, from where the existing Think, Reader and
// Writer paths use it like any other registry version (pinned by version and digest). Versions are immutable; a retired document stays
// readable (conversations that pinned it keep working) but cannot be selected for new work.

export type VersionPurpose = "view" | "meta" | "export" | "review";

/** ADR-88 backfill: every registered version of shared, unblinded, non-draft documents (identities and storage keys only). */
export async function indexableVersions(db: OrgCtx) {
  return db.sql<{ versionId: string; sha256: string; name: string; key: string }>(
    "SELECT v.id AS versionId, v.sha256 AS sha256, v.name AS name, v.r2_key AS key FROM versions v JOIN documents d ON d.id = v.document_id WHERE d.kind <> 'draft' AND d.blinded = 0 AND d.owner_user_id IS NULL AND d.retired_at IS NULL");
}

/** Authorization for a new document before its bytes are written (the Worker writes them, then calls registerDocument, which re-checks). */
export async function canRegister(db: OrgCtx, actor: string, projectId: string, meta: DocumentMeta) {
  const a = db.requireProject(actor, projectId, "doc.register");
  if (!a) return NOT_FOUND;
  if (a === "denied") return DENIED;
  if (meta.scope === "site" && !db.one("SELECT id FROM sites WHERE id = ? AND project_id = ?", meta.siteId ?? "", projectId)) return fail(400, "unknown site");
  const scope: DocScope = meta.scope === "site" ? { kind: "site", siteId: meta.siteId! } : { kind: "project" };
  // One cannot place a document where one could not read it.
  if (!scopeReadable(a.member, { restrictBySite: !!a.project.restrict_by_site }, actor, scope, !!meta.blinded)) return DENIED;
  return { ok: true as const };
}

export async function registerDocument(db: OrgCtx, actor: string, projectId: string, documentId: string, versionId: string, meta: DocumentMeta, v: { name: string; sha256: string; size: number; key: string }) {
  const allowed = await db.self.canRegister(actor, projectId, meta);
  if (!allowed.ok) return allowed;
  const org = await db.info();
  if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
  db.storage.transactionSync(() => {
    db.sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, ?, ?, NULL, 'project', ?, ?, ?, ?, ?)",
      documentId, projectId, meta.scope, meta.scope === "site" ? meta.siteId! : null, meta.kind, meta.title.slice(0, 200), meta.blinded ? 1 : 0, actor, Date.now());
    db.sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)",
      versionId, documentId, v.name, v.sha256, v.size, v.key, actor, Date.now());
  });
  db.audit(actor, "document.register", projectId, documentId, { versionId, scope: meta.scope, siteId: meta.siteId ?? null, blinded: meta.blinded, sha256: v.sha256 });
  return { ok: true as const, documentId, versionId };
}

export async function listDocuments(db: OrgCtx, actor: string, projectId: string) {
  if (!db.project(projectId) || !db.member(projectId, actor)) return NOT_FOUND;
  const rows = db.sql<{ id: string; title: string; kind: string; scope: string; site_id: string | null; blinded: number; created_at: number; shared_at: number | null }>(
    "SELECT id, title, kind, scope, site_id, blinded, created_at, shared_at FROM documents WHERE project_id = ? AND NOT (scope = 'user' AND kind <> 'draft') ORDER BY created_at DESC", projectId); // task uploads belong to their conversation only
  const out = [];
  for (const d of rows) {
    const latest = db.one<{ id: string; name: string; sha256: string; size: number; seq: number; meta: string | null }>("SELECT id, name, sha256, size, seq, meta FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", d.id);
    if (!latest || !db.canRead(actor, latest.id)) continue; // permission-filtered view: unreadable documents are not discoverable
    out.push({ ...d, blinded: !!d.blinded, version: { id: latest.id, name: latest.name, sha256: latest.sha256, size: latest.size, seq: latest.seq },
      assessment: latest.meta ? (JSON.parse(latest.meta) as { assessment?: unknown }).assessment ?? null : null,
      audio: AUDIO_NAME.test(latest.name), transcript: latest.meta ? (JSON.parse(latest.meta) as { transcript?: unknown }).transcript ?? null : null });
  }
  return { ok: true as const, documents: out };
}

/**
 * Access to one version, decided from the current records (a pinned version never overrides current permissions). PF-04: the editable
 * bytes of a DRAFT are served only through the export purpose (draft.export, DRAFT-labelled); a reader without export permission reviews a
 * draft through its metadata and the read-only text view ("review": draft.review or draft.export). "view" serves the bytes of non-draft
 * documents; "meta" the metadata. Pure decision, no audit.
 */
export function versionAccess(db: OrgCtx, actor: string, versionId: string, purpose: VersionPurpose): { ok: true; r: { doc: Row; version: Row }; projectId: string | null } | (Fail & { denial?: string }) {
  const r = db.canRead(actor, versionId);
  if (!r) return NOT_FOUND;
  // Company Knowledge has no project: its events are organization-level (project null).
  const projectId = (r.doc.project_id as string) || null, draft = r.doc.kind === "draft";
  if (purpose === "export") {
    const a = db.requireProject(actor, projectId ?? "", "draft.export");
    if (!draft) return { ...DENIED, denial: "not a draft" };
    if (!a || a === "denied") return { ...DENIED, denial: "no draft.export permission" };
  } else if (purpose === "review") {
    const role = db.member(projectId ?? "", actor)?.role;
    if (!draft || !(projectAllows(role, "draft.review") || projectAllows(role, "draft.export"))) return DENIED;
  } else if (purpose === "view" && draft) {
    return fail(403, "the editable bytes of a draft are available only through the audited draft export");
  }
  return { ok: true, r, projectId };
}

/**
 * The authorization at the START of a version request (before the Worker reads any byte): the decision, plus the export attempt or denial
 * audit. Nothing is issued here: the Worker reads and verifies the bytes, then asks issue() for the final decision (PF-04).
 */
export async function readVersion(db: OrgCtx, actor: string, versionId: string, purpose: VersionPurpose) {
  const d = versionAccess(db, actor, versionId, purpose);
  if (!d.ok) {
    if (purpose === "export" && d.status === 403) db.audit(actor, "draft.export_denied", projectOfVersion(db, versionId), versionId, { reason: d.denial ?? d.error, stage: "request" });
    return { ok: false as const, status: d.status, error: d.error };
  }
  const { r, projectId } = d;
  if (purpose === "export") db.audit(actor, "draft.export_attempt", projectId, versionId, { sha256: r.version.sha256 });
  const derivedFrom = (JSON.parse(String(r.version.derived_from)) as string[]).map((v) => {
    const p = db.one<{ name: string; sha256: string }>("SELECT name, sha256 FROM versions WHERE id = ?", v);
    return { versionId: v, name: p?.name ?? null, sha256: p?.sha256 ?? null };
  });
  return { ok: true as const, key: r.version.r2_key as string, name: r.version.name as string, size: r.version.size as number, sha256: r.version.sha256 as string,
    kind: r.doc.kind as string, projectId, metaJson: metaFor(db, actor, r.version), derivedFrom,
    // OWN-01: the Writer run that produced a draft, for the Worker only (it finds that run's rendering of these exact bytes); never sent as such.
    runId: (r.version.run_id as string | null) ?? null };
}

/**
 * PF-03/PF-04: the FINAL decision for one content-bearing version response, made after the Worker's I/O (R2 read, digest verification,
 * text extraction) and immediately before the response is returned, with its audit event in the same synchronous step: the issued
 * export (`draft.export`), the review view, a blinded read, or the denial when access changed during the I/O. `sha256` is the digest the
 * Worker verified; it must still be the registered one. This is the linearization point of the response: a revocation committed before it
 * suppresses the response; one committed after it is after issuance (not withdrawn).
 */
export async function issue(db: OrgCtx, actor: string, versionId: string, purpose: VersionPurpose, sha256: string, form: "text" | "pdf" | "excerpt" = "text") {
  const d = versionAccess(db, actor, versionId, purpose);
  if (!d.ok) {
    const projectId = projectOfVersion(db, versionId);
    db.audit(actor, purpose === "export" ? "draft.export_denied" : "document.issue_denied", projectId, versionId, { reason: d.denial ?? d.error, stage: "issuance", purpose });
    return { ok: false as const, status: d.status, error: d.error };
  }
  const { r, projectId } = d;
  if (r.version.sha256 !== sha256) return fail(409, "the version changed during the request");
  if (purpose === "export") db.audit(actor, "draft.export", projectId, versionId, { note: "draft export for review issued; not approval, issuance or transmission", sha256 });
  // ADR-73: the rendered PDF is a document copy (it can be saved and printed), recorded as its own action, distinct from the text view.
  if (purpose === "review" && form === "pdf") db.audit(actor, "draft.preview_pdf", projectId, versionId, { note: "rendered PDF copy of this exact version delivered (can be saved or printed); not the original DOCX", sha256 });
  else if (form === "excerpt") db.audit(actor, "document.evidence_excerpt", projectId, versionId, { note: "excerpt of one cited selection, re-read from this exact version", sha256 });
  else if (purpose === "review") db.audit(actor, "draft.review_view", projectId, versionId, { note: "extracted text view; no editable bytes" });
  if (r.doc.blinded && purpose !== "meta") db.audit(actor, "blinded.read", projectId, versionId, { purpose });
  return { ok: true as const };
}

/** The Worker's record of a version response that failed after authorization (stored bytes did not match the registered version). */
export async function outcome(db: OrgCtx, actor: string, versionId: string, action: "draft.export_failed" | "document.content_failed", detail: unknown) {
  db.audit(actor, action, projectOfVersion(db, versionId), versionId, detail);
}

export function projectOfVersion(db: OrgCtx, versionId: string) {
  return db.one<{ project_id: string }>("SELECT d.project_id FROM versions v JOIN documents d ON d.id = v.document_id WHERE v.id = ?", versionId)?.project_id || null;
}

/**
 * PF-01: a version's Writer metadata as this actor may see it. The run and proposal identifiers link a draft to the private conversation it
 * came from; they are kept only for the draft's creator (whose conversation it is), never for other readers of a shared draft.
 */
export function metaFor(db: OrgCtx, actor: string, version: Row): string | null {
  if (!version.meta) return null;
  if (version.created_by === actor && version.conversation_id && db.one<{ user_id: string }>("SELECT user_id FROM conversations WHERE id = ?", String(version.conversation_id))?.user_id === actor) return String(version.meta);
  const { runId: _runId, proposalId: _proposalId, ...rest } = JSON.parse(String(version.meta)) as Record<string, unknown>;
  return JSON.stringify(rest);
}

export async function canManageKnowledge(db: OrgCtx, actor: string) {
  return orgAllows(db.orgRole(actor), "knowledge.manage") ? { ok: true as const } : DENIED;
}

export async function registerKnowledge(db: OrgCtx, actor: string, documentId: string, versionId: string, meta: KnowledgeMeta, v: { name: string; sha256: string; size: number; key: string }) {
  if (!orgAllows(db.orgRole(actor), "knowledge.manage")) return DENIED;
  if (!KNOWLEDGE_KINDS.includes(meta.kind) || !meta.title.trim()) return fail(400, "a title and a kind (sop, working_file or template) are required");
  const org = await db.info();
  if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
  const now = Date.now();
  db.storage.transactionSync(() => {
    db.sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at, applicability) VALUES (?, '', 'organization', NULL, NULL, 'company', ?, ?, 0, ?, ?, ?)",
      documentId, meta.kind, meta.title.trim().slice(0, 200), actor, now, meta.applicability.slice(0, 1000));
    db.sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, effective_from, change_note) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)",
      versionId, documentId, v.name, v.sha256, v.size, v.key, actor, now, meta.effectiveFrom, meta.note.slice(0, 500) || null);
  });
  db.audit(actor, "knowledge.register", null, documentId, { versionId, kind: meta.kind, sha256: v.sha256 });
  return { ok: true as const, documentId, versionId };
}

/** A new immutable version of a company document; the previous versions stay readable. */
export async function addKnowledgeVersion(db: OrgCtx, actor: string, documentId: string, versionId: string, m: { effectiveFrom: string | null; note: string; applicability?: string },
  v: { name: string; sha256: string; size: number; key: string }) {
  if (!orgAllows(db.orgRole(actor), "knowledge.manage")) return DENIED;
  const doc = db.one<{ id: string; retired_at: number | null }>("SELECT id, retired_at FROM documents WHERE id = ? AND scope = 'organization'", documentId);
  if (!doc) return NOT_FOUND;
  if (doc.retired_at) return fail(409, "the document is retired; restore it before adding a version");
  const org = await db.info();
  if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
  let seq = 0;
  db.storage.transactionSync(() => {
    seq = Number(db.one<{ s: number }>("SELECT MAX(seq) AS s FROM versions WHERE document_id = ?", documentId)?.s ?? 0) + 1;
    db.sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, effective_from, change_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      versionId, documentId, seq, v.name, v.sha256, v.size, v.key, actor, Date.now(), m.effectiveFrom, m.note.slice(0, 500) || null);
    if (m.applicability !== undefined) db.sql("UPDATE documents SET applicability = ? WHERE id = ?", m.applicability.slice(0, 1000), documentId);
  });
  db.audit(actor, "knowledge.version", null, documentId, { versionId, seq, sha256: v.sha256 });
  return { ok: true as const, documentId, versionId, seq };
}

export async function retireKnowledge(db: OrgCtx, actor: string, documentId: string, retired: boolean) {
  if (!orgAllows(db.orgRole(actor), "knowledge.manage")) return DENIED;
  if (!db.one("SELECT id FROM documents WHERE id = ? AND scope = 'organization'", documentId)) return NOT_FOUND;
  db.sql("UPDATE documents SET retired_at = ? WHERE id = ?", retired ? Date.now() : null, documentId);
  db.audit(actor, retired ? "knowledge.retire" : "knowledge.restore", null, documentId);
  return { ok: true as const };
}

/** The library as every active member sees it: each document with its versions, newest first; the current version is the latest. */
export async function listKnowledge(db: OrgCtx, actor: string) {
  if (!db.orgRole(actor)) return DENIED;
  const docs = db.sql<{ id: string; kind: string; title: string; applicability: string | null; retired_at: number | null; created_at: number }>(
    "SELECT id, kind, title, applicability, retired_at, created_at FROM documents WHERE scope = 'organization' ORDER BY title");
  return { ok: true as const, manage: orgAllows(db.orgRole(actor), "knowledge.manage"), documents: docs.map((d) => ({
    id: d.id, kind: d.kind, title: d.title, applicability: d.applicability ?? "", retired: !!d.retired_at, createdAt: d.created_at,
    versions: db.sql<{ id: string; seq: number; name: string; size: number; sha256: string; effective_from: string | null; change_note: string | null; created_at: number }>(
      "SELECT id, seq, name, size, sha256, effective_from, change_note, created_at FROM versions WHERE document_id = ? ORDER BY seq DESC", d.id)
      .map((v) => ({ id: v.id, seq: v.seq, name: v.name, size: v.size, sha256: v.sha256, effectiveFrom: v.effective_from, note: v.change_note ?? "", createdAt: v.created_at }))
  })) };
}
