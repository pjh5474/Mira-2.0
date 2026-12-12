// Notes (personal, project and site): saving, editing, listing, Think's on-demand retrieval and note snapshots as evidence documents.
// Saved at once; enrichment follows in the background (alarm). Every reader of a snapshot must be able to read the note itself.
import { projectAllows, scopeReadable } from "../permissions";
import { DENIED, NOT_FOUND, fail, seoulDate, type Row } from "./common";
import type { OrgCtx } from "./context";

// ---- Notes and Project Q&A (owner direction 2026-12-11; research: docs/research/mira-human-in-the-loop-collaboration-research.md) ------
// Both live here with the rest of the project's authorization. Organizational metadata (titles, summaries, categories, tags, info type,
// suggested sites) is applied automatically by the enrichment step and stays editable; a field the user edited is never overwritten.
// Visibility is chosen by the user and never changed by enrichment. Q&A threads are shared by their participants only until a confirmed
// answer is explicitly published to the project or one site; shared AI answers are snapshots with version-pinned evidence, never the
// private conversation, and every reader of a snapshot must be able to read every pinned source.

/** The text of a note snapshot document (the same in preparation and registration). */
export const noteSnapshotText = (title: string, body: string) => `# ${title}\n\n${body}\n`;

export function noteReadable(db: OrgCtx, actor: string, n: Row) {
  if (n.deleted) return false;
  if (n.scope === "personal") return n.owner_id === actor;
  const project = db.project(String(n.project_id)), m = project ? db.member(String(n.project_id), actor) : null;
  return !!project && scopeReadable(m, { restrictBySite: !!project.restrict_by_site }, actor, n.scope === "site" ? { kind: "site", siteId: String(n.site_id) } : { kind: "project" }, false);
}

export function noteView(db: OrgCtx, actor: string, n: Row) {
  const owner = db.one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(n.owner_id))?.name ?? null;
  return { id: String(n.id), projectId: (n.project_id as string | null) ?? null, scope: String(n.scope), site: n.site_id ? { id: String(n.site_id), label: db.siteLabel(String(n.site_id)) } : null,
    title: String(n.title), titleSource: String(n.title_source), body: String(n.body), summary: (n.summary as string | null) ?? null,
    categories: JSON.parse(String(n.categories)) as string[], tags: JSON.parse(String(n.tags)) as string[], infoType: (n.info_type as string | null) ?? null,
    suggestedSites: (JSON.parse(String(n.suggested_sites ?? "[]")) as string[]).map((id) => ({ id, label: db.siteLabel(id) })), retrieval: String(n.retrieval), pinned: !!n.pinned,
    related: JSON.parse(String(n.related)) as string[], revision: Number(n.revision), userFields: JSON.parse(String(n.user_fields)) as string[], enrichStatus: String(n.enrich_status),
    mine: n.owner_id === actor, owner, createdAt: Number(n.created_at), updatedAt: Number(n.updated_at) };
}

/** A note is saved at once (title from the user or the first line); enrichment follows in the background and never blocks it. */
export async function createNote(db: OrgCtx, actor: string, x: { projectId?: string | null; scope: "personal" | "project" | "site"; siteId?: string | null; title?: string | null; body: string; pinned?: boolean; related?: string[] }) {
  if (!db.orgRole(actor)) return DENIED;
  const body = x.body.trim();
  if (!body || body.length > 20000) return fail(400, "a note needs text (at most 20,000 characters)");
  if (x.projectId) {
    const a = db.requireProject(actor, x.projectId, x.scope === "personal" ? "doc.read" : "assistant.use");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (x.siteId && !db.one("SELECT 1 FROM sites WHERE id = ? AND project_id = ?", x.siteId, x.projectId)) return fail(400, "unknown site");
    if (x.scope === "site" && (!x.siteId || !scopeReadable(a.member, { restrictBySite: !!a.project.restrict_by_site }, actor, { kind: "site", siteId: x.siteId }, false))) return DENIED;
  } else if (x.scope !== "personal") return fail(400, "a project or site note needs its project");
  const id = `note-${crypto.randomUUID()}`, now = Date.now();
  const userTitle = (x.title ?? "").trim().slice(0, 120);
  const title = userTitle || body.split("\n").find((l) => l.trim())!.trim().slice(0, 60);
  db.storage.transactionSync(() => {
    db.sql(`INSERT INTO notes (id, project_id, scope, site_id, owner_id, title, title_source, body, pinned, related, user_fields, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, x.projectId ?? null, x.scope, x.scope === "project" ? null : (x.siteId ?? null), actor, title,
      userTitle ? "user" : "auto", body, x.pinned ? 1 : 0, JSON.stringify((x.related ?? []).slice(0, 20)), JSON.stringify(userTitle ? ["title"] : []), now, now);
    db.sql("INSERT INTO note_revisions (note_id, revision, title, body, by, at) VALUES (?, 1, ?, ?, ?, ?)", id, title, body, actor, now);
  });
  await db.storage.setAlarm(Date.now());
  return { ok: true as const, note: noteView(db, actor, db.one("SELECT * FROM notes WHERE id = ?", id)!) };
}

/** Edits: text changes make a new revision (earlier revisions stay; evidence cites a snapshot); edited metadata becomes the user's. */
export async function updateNote(db: OrgCtx, actor: string, id: string, x: { title?: string; body?: string; categories?: string[]; tags?: string[]; infoType?: string | null; pinned?: boolean; retrieval?: "auto" | "never"; deleted?: boolean }) {
  const n = db.one("SELECT * FROM notes WHERE id = ?", id);
  if (!n || !noteReadable(db, actor, n)) return NOT_FOUND;
  const own = n.owner_id === actor;
  if (!own && (x.deleted !== undefined || x.retrieval !== undefined)) return fail(403, "only the note's author can delete it or change how Mira uses it");
  if (!own && n.project_id && !projectAllows(db.member(String(n.project_id), actor)?.role, "assistant.use")) return DENIED;
  const fields = new Set(JSON.parse(String(n.user_fields)) as string[]);
  const body = x.body?.trim(), title = x.title?.trim().slice(0, 120);
  if (body === "" || title === "") return fail(400, "a note needs a title and text");
  for (const [k, v] of [["title", title], ["categories", x.categories], ["tags", x.tags], ["infoType", x.infoType]] as const) if (v !== undefined) fields.add(k);
  const textChanged = (body !== undefined && body !== n.body) || (title !== undefined && title !== n.title);
  const bodyChanged = body !== undefined && body !== n.body;
  const now = Date.now(), revision = Number(n.revision) + (textChanged ? 1 : 0);
  db.storage.transactionSync(() => {
    db.sql(`UPDATE notes SET title = COALESCE(?, title), title_source = CASE WHEN ? IS NULL THEN title_source ELSE 'user' END, body = COALESCE(?, body), categories = COALESCE(?, categories),
      tags = COALESCE(?, tags), info_type = CASE WHEN ? THEN ? ELSE info_type END, pinned = COALESCE(?, pinned), retrieval = COALESCE(?, retrieval), deleted = COALESCE(?, deleted),
      user_fields = ?, revision = ?, enrich_status = CASE WHEN ? THEN 'pending' ELSE enrich_status END, updated_at = ? WHERE id = ?`,
      title ?? null, title ?? null, body ?? null, x.categories ? JSON.stringify(x.categories.slice(0, 6)) : null, x.tags ? JSON.stringify(x.tags.map((t) => t.slice(0, 30)).slice(0, 10)) : null,
      x.infoType !== undefined ? 1 : 0, x.infoType ?? null, x.pinned === undefined ? null : x.pinned ? 1 : 0, x.retrieval ?? null, x.deleted === undefined ? null : x.deleted ? 1 : 0,
      JSON.stringify([...fields]), revision, bodyChanged ? 1 : 0, now, id);
    if (textChanged) db.sql("INSERT INTO note_revisions (note_id, revision, title, body, by, at) VALUES (?, ?, ?, ?, ?, ?)", id, revision, title ?? String(n.title), body ?? String(n.body), actor, now);
  });
  if (bodyChanged) await db.storage.setAlarm(Date.now());
  return { ok: true as const, note: noteView(db, actor, db.one("SELECT * FROM notes WHERE id = ?", id)!) };
}

/** Notes the reader may open: their personal notes, and project and site notes of their projects (site restriction applies). */
export async function listNotes(db: OrgCtx, actor: string, f: { projectId?: string | null; scopes?: string[]; siteIds?: string[]; category?: string; query?: string; mine?: boolean; cursor?: { at: number; id: string } | null; limit?: number }) {
  if (!db.orgRole(actor)) return DENIED;
  if (f.projectId && !db.member(f.projectId, actor)) return NOT_FOUND;
  const limit = Math.max(1, Math.min(f.limit ?? 30, 100));
  const where = ["n.deleted = 0", "((n.scope = 'personal' AND n.owner_id = ?) OR (n.scope <> 'personal' AND n.project_id IN (SELECT project_id FROM project_members WHERE user_id = ?)))"], args: SqlStorageValue[] = [actor, actor];
  if (f.projectId) { where.push("n.project_id = ?"); args.push(f.projectId); }
  if (f.scopes?.length) { where.push(`n.scope IN (${f.scopes.map(() => "?").join(",")})`); args.push(...f.scopes); }
  if (f.mine) { where.push("n.owner_id = ?"); args.push(actor); }
  if (f.siteIds?.length) { const q = f.siteIds.map(() => "?").join(","); where.push(`(n.site_id IN (${q}) OR EXISTS (SELECT 1 FROM json_each(COALESCE(n.suggested_sites, '[]')) j WHERE j.value IN (${q})))`); args.push(...f.siteIds, ...f.siteIds); }
  if (f.category) { where.push("EXISTS (SELECT 1 FROM json_each(n.categories) j WHERE j.value = ?)"); args.push(f.category); }
  for (const t of (f.query ?? "").toLowerCase().split(/\s+/).filter((w) => w.length > 1).slice(0, 6)) { where.push("instr(lower(n.title || ' ' || n.body || ' ' || n.tags || ' ' || COALESCE(n.summary, '')), ?) > 0"); args.push(t); }
  const out: ReturnType<typeof noteView>[] = [];
  let cursor = f.cursor ?? null, more = false;
  for (let round = 0; round < 10 && out.length < limit; round++) {
    const w = [...where], a = [...args];
    if (cursor) { w.push("(n.pinned * 10000000000000 + n.updated_at, n.id) < (?, ?)"); a.push(cursor.at, cursor.id); }
    const rows = db.sql(`SELECT n.* FROM notes n WHERE ${w.join(" AND ")} ORDER BY n.pinned * 10000000000000 + n.updated_at DESC, n.id DESC LIMIT ?`, ...a, limit + 1);
    more = rows.length > limit;
    for (const n of rows.slice(0, limit)) {
      cursor = { at: Number(n.pinned) * 1e13 + Number(n.updated_at), id: String(n.id) };
      if (noteReadable(db, actor, n)) out.push(noteView(db, actor, n));
      if (out.length >= limit) break;
    }
    if (!more) break;
  }
  return { ok: true as const, notes: out, next: more || out.length >= limit ? cursor : null };
}

export function noteViewPublic(db: OrgCtx, actor: string, n: Row) { return noteView(db, actor, n); }

export function siteIdsByName(db: OrgCtx, projectId: string, names: string[]) {
  return names.flatMap((s) => db.sql<{ id: string }>("SELECT id FROM sites WHERE project_id = ? AND (site_number = ? OR instr(lower(institution_name), lower(?)) > 0 OR instr(lower(?), site_number) > 0)",
    projectId, s, s, s).map((x) => x.id));
}

/** Think's on-demand note retrieval: informal reference. Personal notes only when the user asked about their own notes; 'never' excluded. */
export async function agentNotes(db: OrgCtx, actor: string, conversationId: string, f: { query?: string; sites?: string[]; personal?: boolean }) {
  const c = db.one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ? AND status != 'deleted'", conversationId);
  if (!c || c.user_id !== actor) return NOT_FOUND;
  const r = await db.self.listNotes(actor, { projectId: c.project_id, scopes: f.personal ? ["personal", "project", "site"] : ["project", "site"], siteIds: siteIdsByName(db, c.project_id, f.sites ?? []), query: f.query, limit: 10 });
  if (!r.ok) return r;
  // Personal content given to Think is recorded against the conversation: an answer from it is never shared for review (F1).
  if (r.notes.some((n) => n.scope === "personal" && n.retrieval !== "never")) db.audit(actor, "notes.personal_read", c.project_id, conversationId);
  // The sites of what Think received, kept against the conversation: a shared answer's coverage comes from what was actually read (F1).
  const noteSites = [...new Set(r.notes.filter((n) => n.scope === "site" && n.retrieval !== "never" && n.site).map((n) => n.site!.id))];
  if (r.notes.length) db.audit(actor, "notes.agent_read", c.project_id, conversationId, { notes: r.notes.map((n) => n.id), sites: noteSites });
  return { ok: true as const, notes: r.notes.filter((n) => n.retrieval !== "never").map((x) => ({ noteId: x.id, revision: x.revision, scope: x.scope, site: x.site?.label ?? null, title: x.title,
    generatedSummary: x.summary, text: x.body.slice(0, 4000), truncated: x.body.length > 4000, categories: x.categories, infoType: x.infoType, author: x.owner, updatedAt: seoulDate(x.updatedAt) })) };
}

/** Destination authorization for a note snapshot: a current project member allowed to register documents and use the assistant. */
export function snapshotDestination(db: OrgCtx, actor: string, projectId: string) {
  for (const action of ["doc.register", "assistant.use"] as const) {
    const a = db.requireProject(actor, projectId, action);
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
  }
  return null;
}

/** A registered note snapshot whose conversation could not start: removed again (never usable evidence). Returns its storage key. */
export async function discardNoteSnapshot(db: OrgCtx, actor: string, versionId: string) {
  const v = db.one<{ document_id: string; r2_key: string; created_by: string; meta: string | null }>("SELECT document_id, r2_key, created_by, meta FROM versions WHERE id = ?", versionId);
  if (!v || v.created_by !== actor || !(JSON.parse(v.meta ?? "{}") as { note?: unknown }).note) return null;
  if (db.one("SELECT 1 FROM conversation_sources s JOIN conversations c ON c.id = s.conversation_id WHERE s.version_id = ? AND c.status != 'deleted'", versionId)) return null; // in use: kept
  const d = db.one<{ project_id: string }>("SELECT project_id FROM documents WHERE id = ?", v.document_id);
  db.storage.transactionSync(() => {
    db.sql("DELETE FROM versions WHERE id = ?", versionId);
    db.sql("DELETE FROM documents WHERE id = ? AND NOT EXISTS (SELECT 1 FROM versions WHERE document_id = ?)", v.document_id, v.document_id);
  });
  db.audit(actor, "note.snapshot_discarded", d?.project_id ?? null, v.document_id, { versionId });
  return v.r2_key;
}

/** A note's current revision for a snapshot document (evidence): what, where and who may read it. */
export async function noteForSnapshot(db: OrgCtx, actor: string, id: string) {
  const n = db.one("SELECT * FROM notes WHERE id = ?", id);
  if (!n || !noteReadable(db, actor, n) || !n.project_id) return NOT_FOUND;
  const dest = snapshotDestination(db, actor, String(n.project_id));
  if (dest) return dest;
  return { ok: true as const, projectId: String(n.project_id), scope: String(n.scope), siteId: (n.site_id as string | null) ?? null, title: String(n.title), body: String(n.body), revision: Number(n.revision) };
}

/** The note snapshot document: the note's revision as a registered text version with the note's own visibility (personal stays personal). */
export async function registerNoteSnapshot(db: OrgCtx, actor: string, noteId: string, documentId: string, versionId: string, v: { name: string; sha256: string; size: number; key: string }, expectedRevision: number) {
  const n = await db.self.noteForSnapshot(actor, noteId);
  if (!n.ok) return n;
  // The bytes must be exactly the note as it is now, at the revision they were made from: an edit during storage is a conflict, never
  // a snapshot registered under the wrong revision.
  const now0 = new TextEncoder().encode(noteSnapshotText(n.title, n.body));
  const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", now0))].map((x) => x.toString(16).padStart(2, "0")).join("");
  if (n.revision !== expectedRevision || digest !== v.sha256 || now0.byteLength !== v.size) return fail(409, "the note changed while its snapshot was being prepared; try again");
  const org = await db.info();
  if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
  // Last synchronous check before registration (no await from here to the insert): the note still exists, the user can still read it,
  // and it is still exactly this revision and text. Deletion or an access change during hashing is refused (closure F6).
  const cur = db.one("SELECT * FROM notes WHERE id = ?", noteId);
  if (!cur || !noteReadable(db, actor, cur)) return NOT_FOUND;
  // ... and the destination: still a member of the project who may register documents and start a conversation (closure F6).
  const dest = snapshotDestination(db, actor, n.projectId);
  if (dest) return dest;
  if (Number(cur.revision) !== expectedRevision || String(cur.body) !== n.body || String(cur.title) !== n.title || String(cur.scope) !== n.scope || ((cur.site_id as string | null) ?? null) !== n.siteId)
    return fail(409, "the note changed while its snapshot was being prepared; try again");
  const scope = n.scope === "personal" ? "user" : n.scope, now = Date.now();
  db.storage.transactionSync(() => {
    db.sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'project', 'source', ?, 0, ?, ?)",
      documentId, n.projectId, scope, scope === "site" ? n.siteId : null, scope === "user" ? actor : null, `노트: ${n.title}`.slice(0, 200), actor, now);
    db.sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, meta) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)",
      versionId, documentId, v.name, v.sha256, v.size, v.key, actor, now, JSON.stringify({ note: { id: noteId, revision: n.revision } }));
  });
  db.audit(actor, "note.snapshot", n.projectId, documentId, { noteId, revision: n.revision, versionId });
  return { ok: true as const, projectId: n.projectId, versionId, title: n.title };
}
