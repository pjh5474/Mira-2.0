// Usage scope, activity cases, the audit log view and the records export (metadata only; never document content).
import { type MonitoringRules } from "../monitoring";
import { DENIED, NOT_FOUND, id, type Row } from "./common";
import * as Monitoring from "./monitoring";
import * as Documents from "./documents";
import { SCHEMA_VERSION } from "../organization";
import type { OrgCtx } from "./context";

/**
 * PF-07. Which conversations' runs the actor may see usage for, with their attribution (organization implicit, project, user,
 * conversation, case). The Worker derives the amounts from those cases' ledgers, the authoritative settlement records, so usage never
 * depends on a conversation being reopened, and deleted or locked conversations stay attributed. Organization usage needs org.usage;
 * project usage needs usage.read; any other project member sees only their own conversations, without user attribution.
 */
export async function usageScope(db: OrgCtx, actor: string, projectId?: string) {
  const rows = (where: string, ...args: SqlStorageValue[]) => db.sql<{ id: string; case_id: string; project_id: string; user_id: string; status: string }>(
    `SELECT id, case_id, project_id, user_id, status FROM conversations ${where}`, ...args);
  if (projectId) {
    const a = db.requireProject(actor, projectId, "usage.read");
    if (!a) return NOT_FOUND;
    if (a === "denied") return { ok: true as const, attributed: false, conversations: rows("WHERE project_id = ? AND user_id = ?", projectId, actor) };
    return { ok: true as const, attributed: true, conversations: rows("WHERE project_id = ?", projectId) };
  }
  if (!db.orgAllows(actor, "org.usage")) return DENIED;
  return { ok: true as const, attributed: true, conversations: rows("") };
}

/** Every conversation's case, for the platform's metadata-only activity inventory (PF-06): identifiers only, no titles or content. */
export async function activityCases(db: OrgCtx) {
  return db.sql<{ case_id: string; status: string }>("SELECT case_id, status FROM conversations").map((r) => ({ caseId: r.case_id, conversationStatus: r.status }));
}

/**
 * PF-01: one audit event as this actor may see it. Audit permission is permission to see that actions happened, not to inspect what
 * they touched: a referenced record (target or any id in the detail) is shown only when the actor could reach it through the ordinary
 * APIs now: a conversation only its owner, a version only when readable (scope and blinding), a document when one of its versions is.
 * Detail is shown only when every record it references is visible; identifiers that link an event to a private conversation (run, case,
 * conversation, sources) are shown only when that conversation is the actor's own. Organization structure (users, projects, sites,
 * invitations) is visible to whoever may see the event.
 */
export function eventView(db: OrgCtx, actor: string, e: Row, withDetail: boolean) {
  const ownConversation = (id: string) => db.one<{ user_id: string }>("SELECT user_id FROM conversations WHERE id = ?", id)?.user_id === actor;
  const visible = (id: string): boolean => {
    if (/^c-[0-9a-f-]{36}$/.test(id)) return ownConversation(id);
    if (/^v-[0-9a-f-]{36}$/.test(id)) return !!db.canRead(actor, id);
    if (/^d-[0-9a-f-]{36}$/.test(id)) return db.sql<{ id: string }>("SELECT id FROM versions WHERE document_id = ?", id).some((v) => !!db.canRead(actor, v.id));
    return true;
  };
  const target = typeof e.target === "string" && !visible(e.target) ? null : e.target ?? null;
  let detail: string | null = null;
  if (withDetail && e.detail && target === (e.target ?? null) && e.action === "monitoring.rules") {
    // Rule changes: the stored record is kept; its delivery is redacted like the rules themselves (closure F2).
    return { target, detail: JSON.stringify(Monitoring.rulesView(db, actor, JSON.parse(String(e.detail)) as MonitoringRules)) };
  }
  if (withDetail && e.detail && target === (e.target ?? null)) {
    const parsed = JSON.parse(String(e.detail)) as unknown;
    const ids: string[] = [];
    const walk = (x: unknown) => { if (typeof x === "string") { if (/^[cvd]-[0-9a-f-]{36}$/.test(x)) ids.push(x); } else if (x && typeof x === "object") Object.values(x).forEach(walk); };
    walk(parsed);
    if (ids.every(visible)) {
      const conversation = [e.target, (parsed as { conversationId?: unknown })?.conversationId].find((x): x is string => typeof x === "string" && /^c-/.test(x));
      if (conversation && ownConversation(conversation)) detail = String(e.detail);
      else if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const { runId: _r, conversationId: _c, caseId: _k, sources: _s, ...rest } = parsed as Record<string, unknown>;
        detail = JSON.stringify(rest);
      } else detail = String(e.detail);
    }
  }
  return { target, detail };
}

/** Project audit for permitted project roles; organization audit for organization admins is metadata (actions, ids), not content. */
export async function auditLog(db: OrgCtx, actor: string, projectId?: string) {
  if (projectId) {
    const a = db.requireProject(actor, projectId, "audit.read");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    return { ok: true as const, events: db.sql("SELECT at, actor, action, target, detail FROM audit WHERE project_id = ? ORDER BY id DESC LIMIT 200", projectId)
      .map((e) => ({ at: e.at, actor: e.actor, action: e.action, ...eventView(db, actor, e, true) })) };
  }
  if (!db.orgAllows(actor, "org.audit")) return DENIED;
  return { ok: true as const, events: db.sql("SELECT at, actor, action, project_id, target FROM audit ORDER BY id DESC LIMIT 200")
    .map((e) => ({ at: e.at, actor: e.actor, action: e.action, project_id: e.project_id, target: eventView(db, actor, e, false).target })) };
}

/**
 * PF-01. Portability export for an organization owner, with an explicit boundary: organization ownership grants no access to project
 * content, private conversations or blinded information, so every content-bearing field is authorized record by record against what the
 * exporting owner could reach through the ordinary APIs NOW, with explicit field allowlists:
 * - organization structure: organization, members, invitations, projects, project roles, sites, site assignments;
 * - documents and versions the owner can read (title, file name, digest, storage key, derivation, Writer metadata as #metaFor shows it).
 *   A version's run and conversation linkage is included only when that conversation is the owner's own;
 * - reviews of those versions;
 * - the owner's own conversations, each with only the sources the owner can read now (a locked conversation's revoked sources are not
 *   listed, not even by name);
 * - audit events through #eventView (targets and details only where the referenced records are visible to the owner; details of project
 *   events only where the owner holds audit.read, of organization events only with org.members).
 * No R2 bytes are included. There is no privileged export of other members' material.
 */
export async function exportRecords(db: OrgCtx, actor: string) {
  if (db.orgRole(actor) !== "owner") return DENIED;
  const pick = (row: Row, fields: readonly string[]) => Object.fromEntries(fields.map((f) => [f, row[f] ?? null]));
  const all = (table: string, fields: readonly string[]) => db.sql(`SELECT * FROM ${table}`).map((r) => pick(r, fields));
  const readable = db.sql<{ id: string }>("SELECT id FROM versions").map((v) => db.canRead(actor, v.id)).filter((r): r is { doc: Row; version: Row } => !!r);
  const docIds = new Set(readable.map((r) => r.doc.id as string));
  const own = db.sql("SELECT * FROM conversations WHERE user_id = ? AND status != 'deleted'", actor);
  const ownIds = new Set(own.map((c) => c.id as string));
  const mayDetail = (projectId: unknown) => projectId === null ? db.orgAllows(actor, "org.members")
    : (() => { const a = db.requireProject(actor, String(projectId), "audit.read"); return !!a && a !== "denied"; })();
  const tables = {
    org: all("org", ["id", "name", "created_at"]),
    members: all("members", ["user_id", "email", "name", "org_role", "status", "joined_at"]),
    invitations: all("invitations", ["id", "email", "org_role", "invited_by", "created_at", "expires_at", "accepted_by", "accepted_at", "revoked"]),
    projects: all("projects", ["id", "name", "protocol", "blinded", "restrict_by_site", "created_by", "created_at"]),
    project_members: all("project_members", ["project_id", "user_id", "role", "unblinded", "unblinding_authority", "added_by", "added_at"]),
    sites: all("sites", ["id", "project_id", "institution_id", "institution_name", "site_number", "created_by", "created_at"]),
    site_assignments: all("site_assignments", ["site_id", "user_id", "assigned_by", "at"]),
    documents: db.sql("SELECT * FROM documents").filter((d) => docIds.has(d.id as string))
      .map((d) => pick(d, ["id", "project_id", "scope", "site_id", "owner_user_id", "domain", "kind", "title", "blinded", "created_by", "created_at", "shared_at", "applicability", "retired_at"])),
    versions: readable.map(({ version: v }) => {
      const linked = typeof v.conversation_id === "string" && ownIds.has(v.conversation_id);
      return { ...pick(v, ["id", "document_id", "seq", "name", "sha256", "size", "r2_key", "created_by", "created_at", "derived_from", "effective_from", "change_note"]),
        run_id: linked ? v.run_id ?? null : null, conversation_id: linked ? v.conversation_id : null, meta: Documents.metaFor(db, actor, v) };
    }),
    conversations: own.map((c) => pick(c, ["id", "project_id", "user_id", "case_id", "title", "status", "status_reason", "created_at", "updated_at"])),
    conversation_sources: db.sql("SELECT * FROM conversation_sources").filter((s) => ownIds.has(s.conversation_id as string) && !!db.canRead(actor, s.version_id as string))
      .map((s) => pick(s, ["conversation_id", "version_id", "name", "role"])),
    reviews: db.sql("SELECT * FROM reviews").filter((r) => readable.some((x) => x.version.id === r.version_id)).map((r) => pick(r, ["version_id", "user_id", "at", "note"])),
    review_requests: db.sql("SELECT * FROM review_requests").filter((r) => readable.some((x) => x.version.id === r.version_id))
      .map((r) => pick(r, ["id", "project_id", "version_id", "sha256", "requested_by", "scope", "status", "created_at", "decided_by", "decided_at", "decision_note"])),
    audit: db.sql("SELECT * FROM audit ORDER BY id").map((e) => ({ ...pick(e, ["id", "at", "actor", "action", "project_id"]), ...eventView(db, actor, e, mayDetail(e.project_id)) }))
  };
  db.audit(actor, "org.export", null, null, { boundary: "organization structure; content limited to what the exporting owner can read", documents: tables.documents.length, conversations: tables.conversations.length });
  return { ok: true as const, schema: SCHEMA_VERSION, boundary: "content-bearing records and audit fields are limited to what the exporting owner can reach through the ordinary APIs now; usage is derived from the case ledgers (see usage)", tables };
}
