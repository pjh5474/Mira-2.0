// Audio recordings and transcripts (ADR-86): registration at the audio's scope, background transcription booked once per recording,
// corrected transcripts as new versions, and recordings described in a conversation (suggested sites never override the user).
import { AUDIO_NAME, TRANSCRIPT_NAME } from "../../runtime/transcript";
import { type AnyContent } from "../operational-records";
import { DENIED, NOT_FOUND, fail, id, type Row } from "./common";
import { RECOVERY_RETRY_MS, STALE_TRANSCRIPTION_MS } from "./enrichment";
import * as Records from "./records";
import * as Enrichment from "./enrichment";
import type { DocumentMeta } from "../organization";
import type { OrgCtx } from "./context";

// ---- recordings: the direct Communications workflow (ADR-86) -------------------------------------------------------------------------

/**
 * Who may transcribe a registered audio version: a reader of it who may register documents at its access scope (the transcript is
 * registered there, derived from the audio, so it is never readable by anyone who cannot read the audio). Returns what the Worker needs.
 */
export async function audioForTranscription(db: OrgCtx, actor: string, versionId: string) {
  const r = db.canRead(actor, versionId);
  if (!r || !AUDIO_NAME.test(String(r.version.name))) return NOT_FOUND;
  const projectId = String(r.doc.project_id);
  const scope = String(r.doc.scope);
  if (scope !== "project" && scope !== "site" && !(scope === "user" && r.doc.owner_user_id === actor && r.doc.kind === "source")) return fail(400, "only project, site or your own private recordings can be transcribed");
  const meta = { title: String(r.doc.title), kind: "source" as const, scope: scope as "project" | "site" | "user", siteId: (r.doc.site_id as string | null) ?? null, blinded: !!r.doc.blinded };
  if (scope === "user") {
    const a = db.requireProject(actor, projectId, "doc.register");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
  } else {
    const allowed = await db.self.canRegister(actor, projectId, meta as DocumentMeta);
    if (!allowed.ok) return allowed;
  }
  return { ok: true as const, projectId, meta, documentId: String(r.doc.id), name: String(r.version.name), sha256: String(r.version.sha256), size: Number(r.version.size), key: String(r.version.r2_key) };
}

/** Registers a transcript as a new source document derived from the audio version (same scope, site and blinding). */
export async function registerTranscript(db: OrgCtx, actor: string, audioVersionId: string, documentId: string, versionId: string, v: { name: string; sha256: string; size: number; key: string }, transcript: Record<string, unknown>) {
  const a = await db.self.audioForTranscription(actor, audioVersionId);
  if (!a.ok) return a;
  const org = await db.info();
  if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}` || !TRANSCRIPT_NAME.test(v.name)) return fail(400, "storage key does not match the registry identity");
  if (db.one("SELECT transcript_version_id FROM recordings WHERE version_id = ? AND transcript_version_id IS NOT NULL", audioVersionId)) return fail(409, "this recording is already transcribed");
  const title = `${a.meta.title} (전사)`.slice(0, 200), now = Date.now();
  db.storage.transactionSync(() => {
    db.sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'project', 'source', ?, ?, ?, ?)",
      documentId, a.projectId, a.meta.scope, a.meta.siteId ?? null, a.meta.scope === "user" ? actor : null, title, a.meta.blinded ? 1 : 0, actor, now);
    db.sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, derived_from, meta) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)",
      versionId, documentId, v.name, v.sha256, v.size, v.key, actor, now, JSON.stringify([audioVersionId]),
      JSON.stringify({ transcript: { ...transcript, audio: { versionId: audioVersionId, name: a.name, sha256: a.sha256 }, reviewed: false } }));
    ensureRecording(db, actor, audioVersionId, "uploaded");
    db.sql("UPDATE recordings SET transcript_version_id = ?, status = CASE WHEN status = 'transcribing' THEN 'transcribed' ELSE status END, error = NULL, updated_at = ? WHERE version_id = ?", versionId, now, audioVersionId);
  });
  db.audit(actor, "transcript.created", a.projectId, documentId, { versionId, audioVersionId, audioSha256: a.sha256, sha256: v.sha256, model: transcript.model });
  return { ok: true as const, documentId, versionId, title };
}

/** A transcript version the actor can read, with its provenance (audio version, model, corrections). */
export async function transcriptOf(db: OrgCtx, actor: string, versionId: string) {
  const r = db.canRead(actor, versionId);
  const meta = r?.version.meta ? (JSON.parse(String(r.version.meta)) as { transcript?: Record<string, unknown> & { audio: { versionId: string } } }).transcript : undefined;
  if (!r || !meta) return NOT_FOUND;
  const latest = db.one<{ id: string; seq: number }>("SELECT id, seq FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", String(r.doc.id))!;
  const history = db.sql<{ id: string; seq: number; created_at: number; created_by: string; change_note: string | null }>(
    "SELECT id, seq, created_at, created_by, change_note FROM versions WHERE document_id = ? ORDER BY seq", String(r.doc.id))
    .map((h) => ({ versionId: h.id, seq: h.seq, at: h.created_at, by: db.one<{ name: string }>("SELECT name FROM members WHERE user_id = ?", h.created_by)?.name ?? null, note: h.change_note }));
  return { ok: true as const, documentId: String(r.doc.id), projectId: String(r.doc.project_id), title: String(r.doc.title), versionId, seq: Number(r.version.seq), latest: latest.id === versionId,
    name: String(r.version.name), sha256: String(r.version.sha256), size: Number(r.version.size), key: String(r.version.r2_key),
    audioReadable: !!db.canRead(actor, meta.audio.versionId), transcript: meta, history,
    recording: recordingBrief(db, String(meta.audio.versionId)) };
}

/** A CRA correction: a new version of the transcript document (the previous versions and the audio stay as registered). */
export async function addTranscriptVersion(db: OrgCtx, actor: string, baseVersionId: string, versionId: string, v: { name: string; sha256: string; size: number; key: string }, note: string) {
  const base = await db.self.transcriptOf(actor, baseVersionId);
  if (!base.ok) return base;
  if (!base.latest) return fail(409, "a newer version of this transcript exists: open it and correct that one");
  const a = await db.self.audioForTranscription(actor, String(base.transcript.audio.versionId));
  if (!a.ok) return a;
  const org = await db.info();
  if (!org || v.key !== `org/${org.id}/d/${base.documentId}/${versionId}/${v.name}` || v.name !== base.name) return fail(400, "storage key does not match the registry identity");
  const now = Date.now();
  const meta = { transcript: { ...base.transcript, reviewed: true, correctedFrom: baseVersionId, correctedBy: actor, correctedAt: now } };
  const ok = db.storage.transactionSync(() => {
    if (db.one<{ id: string }>("SELECT id FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", base.documentId)!.id !== baseVersionId) return false;
    db.sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, derived_from, meta, change_note, parent_version_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      versionId, base.documentId, base.seq + 1, v.name, v.sha256, v.size, v.key, actor, now, JSON.stringify([base.transcript.audio.versionId]), JSON.stringify(meta), note.slice(0, 500) || null, baseVersionId);
    return true;
  });
  if (!ok) return fail(409, "a newer version of this transcript exists: open it and correct that one");
  db.sql("UPDATE recordings SET transcript_version_id = ?, updated_at = ? WHERE version_id = ?", versionId, now, String(base.transcript.audio.versionId));
  db.audit(actor, "transcript.corrected", base.projectId, base.documentId, { versionId, from: baseVersionId, sha256: v.sha256 });
  return { ok: true as const, documentId: base.documentId, versionId, seq: base.seq + 1 };
}

/** The recording row of a registered audio version, created on first use (Documents uploads made before the row existed). */
export function ensureRecording(db: OrgCtx, actor: string, versionId: string, status: string) {
  if (db.one("SELECT 1 FROM recordings WHERE version_id = ?", versionId)) return;
  const r = db.one<{ project_id: string; title: string; scope: string; site_id: string | null; created_at: number }>(
    "SELECT d.project_id, d.title, d.scope, d.site_id, v.created_at FROM versions v JOIN documents d ON d.id = v.document_id WHERE v.id = ?", versionId);
  if (!r) return;
  db.sql("INSERT INTO recordings (version_id, project_id, title, title_source, site_mode, site_ids, status, created_by, created_at, updated_at) VALUES (?, ?, ?, 'user', ?, ?, ?, ?, ?, ?)",
    versionId, r.project_id, r.title, r.scope === "site" ? "sites" : "study", JSON.stringify(r.site_id ? [r.site_id] : []), status, actor, r.created_at, Date.now());
}

export function recordingBrief(db: OrgCtx, versionId: string) {
  const r = db.one("SELECT title, title_source, contact_date, site_mode, site_ids, suggested FROM recordings WHERE version_id = ?", versionId);
  if (!r) return null;
  const sites = (JSON.parse(String(r.site_ids)) as string[]).map((id) => ({ id, label: db.siteLabel(id) }));
  return { versionId, title: String(r.title), titleSource: String(r.title_source), contactDate: (r.contact_date as string | null) ?? null, siteMode: String(r.site_mode), sites,
    suggested: r.suggested ? JSON.parse(String(r.suggested)) as unknown : null };
}

export async function canRecord(db: OrgCtx, actor: string, projectId: string) {
  const a = db.requireProject(actor, projectId, "doc.register");
  return !a ? NOT_FOUND : a === "denied" ? DENIED : { ok: true as const };
}

/**
 * A recording uploaded through Communications or attached in a conversation. Access (who may open it) is chosen separately from the
 * relevant sites (association): one site, project-wide, or private to the uploader until confirmed (the default when Mira is asked to
 * find the sites, and always for a conversation attachment). The row is queued; the store's alarm transcribes it, then optionally starts
 * a conversation that prepares proposals. Nothing is approved automatically.
 */
export async function registerRecording(db: OrgCtx, actor: string, projectId: string, documentId: string, versionId: string, o: { access: "site" | "project" | "private"; accessSite?: string | null;
  siteMode: "sites" | "study" | "auto"; siteIds: string[]; title?: string | null; contactDate?: string | null; analyze: boolean; keyterms?: string[]; originConversationId?: string | null },
  v: { name: string; sha256: string; size: number; key: string }) {
  const a = db.requireProject(actor, projectId, "doc.register");
  if (!a) return NOT_FOUND;
  if (a === "denied") return DENIED;
  if (!AUDIO_NAME.test(v.name)) return fail(400, "not a recording");
  const known = new Set(db.sql<{ id: string }>("SELECT id FROM sites WHERE project_id = ?", projectId).map((x) => x.id));
  if (o.siteIds.some((s) => !known.has(s)) || (o.accessSite && !known.has(o.accessSite))) return fail(400, "unknown site");
  if (o.access !== "private") {
    const allowed = await db.self.canRegister(actor, projectId, { title: "", kind: "source", scope: o.access === "site" ? "site" : "project", siteId: o.accessSite ?? null, blinded: false });
    if (!allowed.ok) return allowed;
  }
  if (o.originConversationId) {
    const c = db.one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ? AND status != 'deleted'", o.originConversationId);
    if (!c || c.user_id !== actor || c.project_id !== projectId) return NOT_FOUND;
  }
  const org = await db.info();
  if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
  const now = Date.now(), title = (o.title ?? "").trim().slice(0, 120);
  const scope = o.access === "private" ? "user" : o.access;
  const dup = db.sql<{ version_id: string }>("SELECT r.version_id FROM recordings r JOIN versions v ON v.id = r.version_id WHERE r.project_id = ? AND v.sha256 = ? AND r.status <> 'failed'", projectId, v.sha256)
    .find((x) => db.canRead(actor, x.version_id));
  db.storage.transactionSync(() => {
    db.sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'project', 'source', ?, 0, ?, ?)",
      documentId, projectId, scope, scope === "site" ? o.accessSite! : o.siteIds.length === 1 ? o.siteIds[0]! : null, scope === "user" ? actor : null, title || v.name, actor, now);
    db.sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)", versionId, documentId, v.name, v.sha256, v.size, v.key, actor, now);
    db.sql(`INSERT INTO recordings (version_id, project_id, title, title_source, contact_date, site_mode, site_ids, analyze, status, origin_conversation_id, options, duplicate_of, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, versionId, projectId, title || v.name.replace(/\.[^.]+$/, ""), title ? "user" : "file", o.contactDate ?? null, o.siteMode,
      JSON.stringify(o.siteIds), o.analyze ? 1 : 0, dup ? "duplicate" : "queued", o.originConversationId ?? null, JSON.stringify({ keyterms: o.keyterms ?? [] }), dup?.version_id ?? null, actor, now, now);
  });
  db.audit(actor, "recording.register", projectId, documentId, { versionId, access: o.access, siteMode: o.siteMode, sites: o.siteIds, sha256: v.sha256, duplicateOf: dup?.version_id ?? null });
  if (!dup) await db.storage.setAlarm(Date.now());
  return { ok: true as const, documentId, versionId, status: dup ? "duplicate" : "queued", duplicateOf: dup?.version_id ?? null };
}

/** The recordings the reader can open (their audio version), newest first, filtered and paged in SQL then checked per row. */
export async function listRecordings(db: OrgCtx, actor: string, projectId: string, f: { siteIds?: string[]; statuses?: string[]; query?: string; cursor?: { at: number; id: string } | null; limit?: number }) {
  if (!db.project(projectId) || !db.member(projectId, actor)) return NOT_FOUND;
  const limit = Math.max(1, Math.min(f.limit ?? 30, 100));
  const where = ["r.project_id = ?"], args: SqlStorageValue[] = [projectId];
  if (f.statuses?.length) { where.push(`r.status IN (${f.statuses.map(() => "?").join(",")})`); args.push(...f.statuses); }
  if (f.siteIds?.length) { where.push(`EXISTS (SELECT 1 FROM json_each(r.site_ids) j WHERE j.value IN (${f.siteIds.map(() => "?").join(",")}))`); args.push(...f.siteIds); }
  for (const t of (f.query ?? "").toLowerCase().split(/\s+/).filter((x) => x.length > 1).slice(0, 6)) { where.push("instr(lower(r.title || ' ' || v.name), ?) > 0"); args.push(t); }
  const out: Record<string, unknown>[] = [];
  let cursor = f.cursor ?? null, more = false;
  for (let round = 0; round < 10 && out.length < limit; round++) {
    const w = [...where], a = [...args];
    if (cursor) { w.push("(r.created_at, r.version_id) < (?, ?)"); a.push(cursor.at, cursor.id); }
    const rows = db.sql(`SELECT r.*, v.name, v.size, v.sha256, d.scope, d.site_id AS access_site FROM recordings r JOIN versions v ON v.id = r.version_id JOIN documents d ON d.id = v.document_id
      WHERE ${w.join(" AND ")} ORDER BY r.created_at DESC, r.version_id DESC LIMIT ?`, ...a, limit + 1);
    more = rows.length > limit;
    for (const r of rows.slice(0, limit)) {
      cursor = { at: Number(r.created_at), id: String(r.version_id) };
      if (!db.canRead(actor, String(r.version_id))) continue;
      out.push(recordingView(db, actor, r));
      if (out.length >= limit) break;
    }
    if (!more) break;
  }
  return { ok: true as const, recordings: out, next: more || out.length >= limit ? cursor : null };
}

export function recordingView(db: OrgCtx, actor: string, r: Row) {
  const tv = r.transcript_version_id ? db.one<{ meta: string | null; seq: number }>("SELECT meta, seq FROM versions WHERE id = ?", String(r.transcript_version_id)) : undefined;
  const tm = tv?.meta ? (JSON.parse(tv.meta) as { transcript?: { reviewed?: boolean; durationSec?: number | null; costUsd?: number | null; speakers?: number } }).transcript : undefined;
  const conv = r.conversation_id ? db.one<{ user_id: string }>("SELECT user_id FROM conversations WHERE id = ? AND status != 'deleted'", String(r.conversation_id)) : undefined;
  const pending = r.conversation_id && conv?.user_id === actor ? Number(db.one<{ n: number }>("SELECT COUNT(*) AS n FROM records WHERE conversation_id = ? AND status = 'proposed'", String(r.conversation_id))?.n ?? 0) : null;
  const name = (u: unknown) => (u ? db.one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(u))?.name ?? null : null);
  return { versionId: String(r.version_id), name: String(r.name), size: Number(r.size), sha256: String(r.sha256), title: String(r.title), titleSource: String(r.title_source),
    contactDate: (r.contact_date as string | null) ?? null, siteMode: String(r.site_mode),
    sites: (JSON.parse(String(r.site_ids)) as string[]).map((id) => ({ id, label: db.siteLabel(id) })), suggested: r.suggested ? JSON.parse(String(r.suggested)) as unknown : null,
    access: r.scope === "user" ? "private" : String(r.scope), accessSite: r.access_site && r.scope === "site" ? { id: String(r.access_site), label: db.siteLabel(String(r.access_site)) } : null,
    status: String(r.status), error: (r.error as string | null) ?? null, analyze: !!r.analyze, duplicateOf: (r.duplicate_of as string | null) ?? null,
    transcript: r.transcript_version_id ? { versionId: String(r.transcript_version_id), seq: tv?.seq ?? 1, reviewed: !!tm?.reviewed, durationSec: tm?.durationSec ?? null, speakers: tm?.speakers ?? null } : null,
    conversationId: conv?.user_id === actor ? String(r.conversation_id) : null, pendingProposals: pending,
    originConversationId: r.created_by === actor ? (r.origin_conversation_id as string | null) ?? null : null,
    mine: r.created_by === actor, createdBy: name(r.created_by), createdAt: Number(r.created_at), updatedAt: Number(r.updated_at) };
}

/** Title, contact date and relevant sites (association only; never access). By the uploader or a member who may register documents there. */
export async function updateRecording(db: OrgCtx, actor: string, versionId: string, x: { title?: string; contactDate?: string | null; siteMode?: "sites" | "study" | "auto"; siteIds?: string[] }) {
  const r = db.one("SELECT * FROM recordings WHERE version_id = ?", versionId);
  if (!r || !db.canRead(actor, versionId)) return NOT_FOUND;
  const a = db.requireProject(actor, String(r.project_id), "doc.register");
  if (!a || a === "denied") return DENIED;
  const known = new Set(db.sql<{ id: string }>("SELECT id FROM sites WHERE project_id = ?", String(r.project_id)).map((s) => s.id));
  if (x.siteIds?.some((s) => !known.has(s))) return fail(400, "unknown site");
  const title = x.title === undefined ? undefined : x.title.trim().slice(0, 120);
  if (title === "") return fail(400, "a title cannot be empty");
  db.sql(`UPDATE recordings SET title = COALESCE(?, title), title_source = CASE WHEN ? IS NULL THEN title_source ELSE 'user' END, contact_date = CASE WHEN ? THEN ? ELSE contact_date END,
    site_mode = COALESCE(?, site_mode), site_ids = COALESCE(?, site_ids), updated_at = ? WHERE version_id = ?`, title ?? null, title ?? null, x.contactDate !== undefined ? 1 : 0, x.contactDate ?? null,
    x.siteMode ?? null, x.siteIds ? JSON.stringify(x.siteIds) : null, Date.now(), versionId);
  db.audit(actor, "recording.update", String(r.project_id), versionId, { title: title ?? undefined, contactDate: x.contactDate, siteMode: x.siteMode, sites: x.siteIds });
  return { ok: true as const };
}

/** Who may open a private recording (and its transcript) from now on: one site or project-wide. Only the uploader; never narrowed back. */
export async function confirmRecordingAccess(db: OrgCtx, actor: string, versionId: string, x: { scope: "site" | "project"; siteId?: string | null }) {
  const r = db.one("SELECT r.project_id, d.id AS doc_id, d.scope, d.owner_user_id, d.blinded FROM recordings r JOIN versions v ON v.id = r.version_id JOIN documents d ON d.id = v.document_id WHERE r.version_id = ?", versionId);
  if (!r || r.owner_user_id !== actor || r.scope !== "user") return NOT_FOUND;
  const allowed = await db.self.canRegister(actor, String(r.project_id), { title: "", kind: "source", scope: x.scope, siteId: x.siteId ?? null, blinded: !!r.blinded });
  if (!allowed.ok) return allowed;
  const docs = [String(r.doc_id), ...db.sql<{ document_id: string }>("SELECT DISTINCT document_id FROM versions WHERE json_extract(meta, '$.transcript.audio.versionId') = ?", versionId).map((d) => d.document_id)];
  db.storage.transactionSync(() => {
    for (const d of docs) db.sql("UPDATE documents SET scope = ?, site_id = ?, owner_user_id = NULL WHERE id = ? AND scope = 'user'", x.scope, x.scope === "site" ? x.siteId! : null, d);
    db.sql("UPDATE recordings SET updated_at = ? WHERE version_id = ?", Date.now(), versionId);
  });
  db.audit(actor, "recording.access_confirmed", String(r.project_id), versionId, { scope: x.scope, siteId: x.siteId ?? null, documents: docs });
  return { ok: true as const };
}

/** Retry a failed step, or prepare proposals again from the existing transcript (a new conversation; never a new transcription). */
export async function retryRecording(db: OrgCtx, actor: string, versionId: string, mode: "process" | "analyze") {
  const r = db.one("SELECT * FROM recordings WHERE version_id = ?", versionId);
  if (!r || !db.canRead(actor, versionId)) return NOT_FOUND;
  if (r.created_by !== actor) return fail(403, "only the uploader can restart processing");
  if (mode === "process" && !["failed", "uploaded"].includes(String(r.status))) return fail(409, `the recording is ${r.status}`);
  if (mode === "analyze" && !r.transcript_version_id) return fail(409, "transcribe the recording first");
  if (mode === "analyze" && r.status === "queued") return fail(409, "already queued");
  db.sql("UPDATE recordings SET status = 'queued', analyze = CASE WHEN ? THEN 1 ELSE analyze END, conversation_id = CASE WHEN ? THEN NULL ELSE conversation_id END, error = NULL, updated_at = ? WHERE version_id = ?",
    mode === "analyze" ? 1 : 0, mode === "analyze" ? 1 : 0, Date.now(), versionId);
  await db.storage.setAlarm(Date.now());
  return { ok: true as const };
}

/**
 * Claim a recording for transcription (one paid run per recording): queued, uploaded or failed -> transcribing. Refused while another
 * run holds it or once a transcript exists. A transcription left 'transcribing' for 20 minutes is a lost run: recovery records its booking
 * as unknown cost and fails it; a new claim of a recording run before waits only until that recording's own booking is settled.
 */
export async function claimTranscription(db: OrgCtx, actor: string, versionId: string) {
  if (!db.canRead(actor, versionId)) return NOT_FOUND;
  ensureRecording(db, actor, versionId, "uploaded");
  const r = db.one("SELECT status, transcript_version_id, updated_at FROM recordings WHERE version_id = ?", versionId)!;
  if (r.transcript_version_id) return fail(409, "this recording is already transcribed");
  if (r.status === "transcribing" && Number(r.updated_at) > Date.now() - STALE_TRANSCRIPTION_MS) return fail(409, "this recording is being transcribed");
  // A stale run (lost invocation) is first recorded as unknown cost; until the ledger acknowledges it no new run starts.
  // A recording run before (attempts > 0) may have a booking left open: recovery runs (best effort), and the claim waits only for this
  // recording's own booking. A recording never run starts at once, whatever else is being recovered.
  if (Number(db.one("SELECT attempts FROM recordings WHERE version_id = ?", versionId)?.attempts ?? 0) > 0) {
    await Enrichment.recoverBookings(db);
    if (await Enrichment.bookingOpen(db, (l) => l === `transcription:${versionId}`)) {
      await db.storage.setAlarm(Date.now() + RECOVERY_RETRY_MS);
      return fail(409, "the interrupted transcription's cost is still being recorded; try again in a minute");
    }
  }
  // Another request may have claimed it while the ledger was being called: decide again on the current state.
  const now0 = db.one("SELECT status, transcript_version_id, updated_at FROM recordings WHERE version_id = ?", versionId)!;
  if (now0.transcript_version_id || (now0.status === "transcribing" && Number(now0.updated_at) > Date.now() - STALE_TRANSCRIPTION_MS)) return fail(409, "this recording is being transcribed");
  const now = Date.now();
  db.sql("UPDATE recordings SET status = 'transcribing', attempts = attempts + 1, error = NULL, updated_at = ? WHERE version_id = ?", now, versionId);
  // Closure F7: every claim (foreground or background) arms its own recovery check for when it would expire, unless an earlier alarm
  // is already set (each alarm run re-arms for the oldest running transcription).
  const due = now + STALE_TRANSCRIPTION_MS + 1000, armed = await db.storage.getAlarm();
  if (armed === null || armed > due) await db.storage.setAlarm(due);
  return { ok: true as const };
}

export async function failRecording(db: OrgCtx, versionId: string, error: string) {
  db.sql("UPDATE recordings SET status = 'failed', error = ?, updated_at = ? WHERE version_id = ?", error.slice(0, 300), Date.now(), versionId);
}

/** Internal (the alarm): the job of one queued recording, with what the pipeline needs. */
export async function recordingJob(db: OrgCtx, versionId: string) {
  const r = db.one("SELECT * FROM recordings WHERE version_id = ?", versionId);
  if (!r) return null;
  const c = r.origin_conversation_id ? db.one<{ case_id: string }>("SELECT case_id FROM conversations WHERE id = ? AND status != 'deleted'", String(r.origin_conversation_id)) : undefined;
  return { versionId, projectId: String(r.project_id), userId: String(r.created_by), status: String(r.status), title: String(r.title), titleSource: String(r.title_source),
    contactDate: (r.contact_date as string | null) ?? null, siteMode: String(r.site_mode), sites: (JSON.parse(String(r.site_ids)) as string[]).map((id) => db.siteLabel(id) ?? id),
    analyze: !!r.analyze, transcriptVersionId: (r.transcript_version_id as string | null) ?? null, originConversation: c ? { id: String(r.origin_conversation_id), caseId: c.case_id } : null,
    keyterms: (JSON.parse(String(r.options ?? "{}")) as { keyterms?: string[] }).keyterms ?? [],
    projectSites: db.sql<{ site_number: string; institution_name: string }>("SELECT site_number, institution_name FROM sites WHERE project_id = ? ORDER BY site_number", String(r.project_id))
      .map((x) => `${x.site_number} ${x.institution_name}`) };
}

export async function recordingAnalyzing(db: OrgCtx, versionId: string, conversationId: string | null) {
  db.sql("UPDATE recordings SET status = 'analyzing', conversation_id = COALESCE(?, conversation_id), updated_at = ? WHERE version_id = ?", conversationId, Date.now(), versionId);
}

export async function recordingTranscribed(db: OrgCtx, versionId: string) {
  db.sql("UPDATE recordings SET status = 'transcribed', updated_at = ? WHERE version_id = ? AND status IN ('queued', 'transcribing')", Date.now(), versionId);
}

/**
 * Think's description of a recording it analyzed (describeRecording): a short title, only when the user gave none, and suggested sites
 * (materially related vs mentioned). Suggestions only: the user confirms sites, and access never changes here.
 */
export async function describeRecording(db: OrgCtx, actor: string, conversationId: string, d: { title?: string | null; sites: string[]; mentionedSites: string[] }) {
  const c = db.one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ?", conversationId);
  if (!c || c.user_id !== actor) return NOT_FOUND;
  const sources = db.sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ? AND excluded = 0", conversationId).map((x) => x.version_id);
  const rec = db.sql<{ version_id: string; title_source: string }>(`SELECT version_id, title_source FROM recordings WHERE transcript_version_id IN (${sources.map(() => "?").join(",") || "NULL"})
    OR version_id IN (SELECT json_extract(meta, '$.transcript.audio.versionId') FROM versions WHERE id IN (${sources.map(() => "?").join(",") || "NULL"}))`, ...sources, ...sources);
  if (rec.length !== 1) return fail(400, rec.length ? "this conversation has several recordings: describe them in your reply" : "this conversation has no recording transcript");
  const s = Records.siteSuggestions(db, c.project_id, { sites: d.sites, mentionedSites: d.mentionedSites } as unknown as AnyContent, []);
  const title = (d.title ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const applyTitle = !!title && rec[0]!.title_source !== "user";
  db.sql("UPDATE recordings SET suggested = ?, title = CASE WHEN ? THEN ? ELSE title END, title_source = CASE WHEN ? THEN 'ai' ELSE title_source END, updated_at = ? WHERE version_id = ?",
    JSON.stringify({ selected: s.selected, candidates: s.candidates }), applyTitle ? 1 : 0, title, applyTitle ? 1 : 0, Date.now(), rec[0]!.version_id);
  return { ok: true as const, titleApplied: applyTitle, suggested: s };
}
