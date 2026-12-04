// Product Foundation slice 1: one SQLite-backed Durable Object per organization is the system of record for that organization's domain
// records: memberships, projects, study sites, site assignments, the document registry, conversations (ownership and lifecycle, not their
// content), audit and usage metadata. Authorization decisions for organization content are made HERE, at the organization boundary, from
// these records; the Worker only authenticates and asks. Deny by default. This store is a logical tenant boundary inside shared platform
// infrastructure, not dedicated infrastructure, and not by itself complete tenant security: the Worker routes, R2 key checks, agent-tool
// scoping and Studio/operator guards are the other layers.
import { DurableObject } from "cloudflare:workers";
import { orgAllows, projectAllows, promotionScope, scopeReadable, ORG_ROLES, PROJECT_ROLES,
  type DocScope, type MemberView, type OrgAction, type OrgRole, type ProjectAction, type ProjectRole } from "./permissions";

export const SCHEMA_VERSION = 3;
/** Invitations expire after this long (PF-05). Rows written before schema v3 have no expiry recorded and expire this long after creation. */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MIGRATIONS: string[][] = [[
  "CREATE TABLE org (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE TABLE members (user_id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT, org_role TEXT NOT NULL, status TEXT NOT NULL, joined_at INTEGER NOT NULL)",
  "CREATE TABLE invitations (id TEXT PRIMARY KEY, email TEXT NOT NULL, org_role TEXT NOT NULL, invited_by TEXT NOT NULL, created_at INTEGER NOT NULL, accepted_by TEXT, accepted_at INTEGER, revoked INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, protocol TEXT, blinded INTEGER NOT NULL, restrict_by_site INTEGER NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE TABLE project_members (project_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, unblinded INTEGER NOT NULL DEFAULT 0, unblinding_authority INTEGER NOT NULL DEFAULT 0, added_by TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (project_id, user_id))",
  "CREATE TABLE sites (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, institution_id TEXT NOT NULL, institution_name TEXT NOT NULL, site_number TEXT NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE TABLE site_assignments (site_id TEXT NOT NULL, user_id TEXT NOT NULL, assigned_by TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (site_id, user_id))",
  "CREATE TABLE documents (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, scope TEXT NOT NULL, site_id TEXT, owner_user_id TEXT, domain TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, blinded INTEGER NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, shared_at INTEGER)",
  "CREATE TABLE versions (id TEXT PRIMARY KEY, document_id TEXT NOT NULL, seq INTEGER NOT NULL, name TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL, r2_key TEXT NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, derived_from TEXT NOT NULL DEFAULT '[]', run_id TEXT UNIQUE, conversation_id TEXT, meta TEXT)",
  "CREATE TABLE conversations (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, user_id TEXT NOT NULL, case_id TEXT NOT NULL UNIQUE, title TEXT NOT NULL, status TEXT NOT NULL, status_reason TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE TABLE conversation_sources (conversation_id TEXT NOT NULL, version_id TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY (conversation_id, version_id))",
  "CREATE TABLE reviews (version_id TEXT NOT NULL, user_id TEXT NOT NULL, at INTEGER NOT NULL, note TEXT)",
  "CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, project_id TEXT, target TEXT, detail TEXT)",
  "CREATE TABLE usage (run_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, user_id TEXT NOT NULL, conversation_id TEXT NOT NULL, role TEXT NOT NULL, cost_usd REAL, settled INTEGER NOT NULL, uncertain INTEGER NOT NULL, at INTEGER NOT NULL)"
], [
  // v2 (additive): the Worker version that first recorded a usage row. Admission identity stays on the run itself (run_id → the Writer's
  // RunRecord.deployment or the Think request's config.deployment); rows recorded before v2 keep NULL.
  "ALTER TABLE usage ADD COLUMN recorded_version TEXT"
], [
  // v3 (additive, PF-05): an explicit expiry per invitation. NULL (written before v3) means created_at + INVITATION_TTL_MS.
  // The v1 `usage` table is no longer written (PF-07): organization usage is derived from the case ledgers, the authoritative settlement
  // records; rows written before v3 are kept as they are and are no longer read.
  "ALTER TABLE invitations ADD COLUMN expires_at INTEGER"
]];

export type Fail = { ok: false; status: 400 | 403 | 404 | 409; error: string };
const fail = (status: Fail["status"], error: string): Fail => ({ ok: false, status, error });
const DENIED = fail(403, "not permitted");
const NOT_FOUND = fail(404, "not found");
const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
type Row = Record<string, SqlStorageValue>;

export interface SourceFile { versionId: string; documentId: string; name: string; key: string; size: number; sha256: string; role: "template" | "reference" }
export interface DocumentMeta { title: string; kind: "source" | "template"; scope: "project" | "site"; siteId?: string | null; blinded: boolean; domain?: "project" }

export class OrganizationStore extends DurableObject<Env> {
  #ready = false;

  #sql<T extends Row = Row>(query: string, ...args: SqlStorageValue[]): T[] {
    if (!this.#ready) this.#migrate();
    return this.ctx.storage.sql.exec<T>(query, ...args).toArray();
  }
  #one<T extends Row = Row>(query: string, ...args: SqlStorageValue[]): T | undefined { return this.#sql<T>(query, ...args)[0]; }

  /** Versioned schema: each migration runs once, in order; the version is stored with the data (export and migration stay possible). */
  #migrate() {
    this.#ready = true;
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
    const current = Number((sql.exec<{ v: string }>("SELECT v FROM meta WHERE k = 'schema'").toArray()[0]?.v) ?? 0);
    for (let v = current; v < MIGRATIONS.length; v++) {
      this.ctx.storage.transactionSync(() => {
        for (const stmt of MIGRATIONS[v]!) sql.exec(stmt);
        sql.exec("INSERT INTO meta (k, v) VALUES ('schema', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", String(v + 1));
      });
    }
  }

  #audit(actor: string, action: string, projectId: string | null, target: string | null, detail?: unknown) {
    this.#sql("INSERT INTO audit (at, actor, action, project_id, target, detail) VALUES (?, ?, ?, ?, ?, ?)",
      Date.now(), actor, action, projectId, target, detail === undefined ? null : JSON.stringify(detail));
  }

  // ---- membership and authorization (authoritative here) ------------------------------------------------------------------------------

  #orgRole(userId: string): OrgRole | null {
    const m = this.#one<{ org_role: string; status: string }>("SELECT org_role, status FROM members WHERE user_id = ?", userId);
    return m?.status === "active" && (ORG_ROLES as readonly string[]).includes(m.org_role) ? m.org_role as OrgRole : null;
  }
  #orgAllows(userId: string, action: OrgAction) { return orgAllows(this.#orgRole(userId), action); }
  /** The member's stored organization role and status, whatever the status (PF-05: privilege checks use the stored role). */
  #stored(userId: string) { return this.#one<{ org_role: string; status: string }>("SELECT org_role, status FROM members WHERE user_id = ?", userId) ?? null; }
  /** Project managers of a project who are active organization members (PF-05: a removed member is not a PM in practice). */
  #activePms(projectId: string) {
    return this.#sql<{ user_id: string }>("SELECT p.user_id FROM project_members p JOIN members m ON m.user_id = p.user_id WHERE p.project_id = ? AND p.role = 'pm' AND m.status = 'active'", projectId).map((r) => r.user_id);
  }

  #project(projectId: string) {
    return this.#one<{ id: string; name: string; protocol: string | null; blinded: number; restrict_by_site: number }>("SELECT * FROM projects WHERE id = ?", projectId);
  }
  /** The caller's project membership, or null. An organization role never substitutes for it. */
  #member(projectId: string, userId: string): (MemberView & { authority: boolean }) | null {
    if (!this.#orgRole(userId)) return null; // removed from the organization: no project access either
    const m = this.#one<{ role: string; unblinded: number; unblinding_authority: number }>("SELECT role, unblinded, unblinding_authority FROM project_members WHERE project_id = ? AND user_id = ?", projectId, userId);
    if (!m || !(PROJECT_ROLES as readonly string[]).includes(m.role)) return null;
    const sites = this.#sql<{ site_id: string }>("SELECT a.site_id FROM site_assignments a JOIN sites s ON s.id = a.site_id WHERE s.project_id = ? AND a.user_id = ?", projectId, userId).map((r) => r.site_id);
    return { role: m.role as ProjectRole, unblinded: !!m.unblinded, authority: !!m.unblinding_authority, sites };
  }
  #requireProject(userId: string, projectId: string, action: ProjectAction) {
    const project = this.#project(projectId);
    const member = project ? this.#member(projectId, userId) : null;
    if (!project || !member) return null;
    return projectAllows(member.role, action) ? { project, member } : "denied" as const;
  }

  #scopeOf(d: { scope: string; site_id: string | null; owner_user_id: string | null }): DocScope {
    return d.scope === "user" ? { kind: "user", userId: d.owner_user_id ?? "", siteId: d.site_id } : d.scope === "site" ? { kind: "site", siteId: d.site_id ?? "" } : { kind: "project" };
  }
  /** A version is readable when its document's scope and blinding allow it AND every version it was derived from is readable (no laundering). */
  #canRead(userId: string, versionId: string, depth = 0): { doc: Row; version: Row } | null {
    if (depth > 8) return null;
    const version = this.#one("SELECT * FROM versions WHERE id = ?", versionId);
    const doc = version ? this.#one("SELECT * FROM documents WHERE id = ?", version.document_id as string) : undefined;
    if (!version || !doc) return null;
    const project = this.#project(doc.project_id as string);
    const member = project ? this.#member(project.id, userId) : null;
    if (!project || !scopeReadable(member, { restrictBySite: !!project.restrict_by_site }, userId, this.#scopeOf(doc as never), !!doc.blinded)) return null;
    for (const parent of JSON.parse(String(version.derived_from)) as string[]) if (!this.#canRead(userId, parent, depth + 1)) return null;
    return { doc, version };
  }

  // ---- organization lifecycle (platform bootstrap) and invitations ------------------------------------------------------------------

  /** Platform operator bootstrap: creates the organization record and the first owner's invitation. Grants no content access to anyone. */
  async bootstrap(orgId: string, name: string, ownerEmail: string) {
    if (this.#one("SELECT id FROM org")) return fail(409, "organization exists");
    this.#sql("INSERT INTO org (id, name, created_at) VALUES (?, ?, ?)", orgId, name.slice(0, 120), Date.now());
    const inv = id("i");
    this.#sql("INSERT INTO invitations (id, email, org_role, invited_by, created_at, expires_at) VALUES (?, ?, 'owner', 'platform', ?, ?)", inv, ownerEmail.toLowerCase(), Date.now(), Date.now() + INVITATION_TTL_MS);
    this.#audit("platform", "org.bootstrap", null, orgId, { ownerInvitation: inv });
    return { ok: true as const, invitationId: inv };
  }
  async info() { const o = this.#one<{ id: string; name: string }>("SELECT id, name FROM org"); return o ? { id: o.id, name: o.name } : null; }

  /** An invitation is open while it is neither accepted, revoked nor expired (PF-05). */
  #openInvitation = (r: { accepted_by: unknown; revoked: unknown; created_at: unknown; expires_at?: unknown }, now = Date.now()) =>
    !r.accepted_by && !r.revoked && now < (r.expires_at == null ? Number(r.created_at) + INVITATION_TTL_MS : Number(r.expires_at));

  async invite(actor: string, email: string, orgRole: OrgRole) {
    if (!this.#orgAllows(actor, "org.members")) return DENIED;
    if (!ORG_ROLES.includes(orgRole) || (orgRole === "owner" && this.#orgRole(actor) !== "owner")) return fail(400, "invalid role");
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(e) || e.length > 200) return fail(400, "invalid email");
    const inv = id("i");
    const expiresAt = Date.now() + INVITATION_TTL_MS;
    this.#sql("INSERT INTO invitations (id, email, org_role, invited_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)", inv, e, orgRole, actor, Date.now(), expiresAt);
    this.#audit(actor, "org.invite", null, inv, { email: e, orgRole, expiresAt });
    return { ok: true as const, invitationId: inv, email: e, expiresAt };
  }
  /** Open invitations addressed to exactly this verified email (an explicit invitation, never a domain match); expired ones are not offered. */
  async pendingInvitations(email: string) {
    const org = await this.info();
    return this.#sql<{ id: string; org_role: string; created_at: number; expires_at: number | null; accepted_by: string | null; revoked: number }>("SELECT * FROM invitations WHERE email = ?", email.toLowerCase())
      .filter((r) => this.#openInvitation(r))
      .map((r) => ({ orgId: org?.id, orgName: org?.name, invitationId: r.id, orgRole: r.org_role, createdAt: r.created_at, expiresAt: r.expires_at ?? r.created_at + INVITATION_TTL_MS }));
  }
  /**
   * Single use, bound to the exact verified email, and checked for revocation and expiry in the same synchronous transaction that consumes
   * it (no await between the check and the write, so a concurrent acceptance or revocation cannot interleave). Accepting again as the same
   * user is answered as already accepted, so the caller can repair a failed Directory link (PF-05).
   */
  async acceptInvitation(invitationId: string, userId: string, verifiedEmail: string, name: string | null) {
    return this.ctx.storage.transactionSync(() => {
      const inv = this.#one<{ email: string; org_role: string; accepted_by: string | null; revoked: number; created_at: number; expires_at: number | null }>("SELECT * FROM invitations WHERE id = ?", invitationId);
      if (!inv || inv.email !== verifiedEmail.toLowerCase()) return NOT_FOUND;
      if (inv.accepted_by === userId && this.#stored(userId)) return { ok: true as const, orgRole: inv.org_role, already: true };
      if (!this.#openInvitation(inv)) return NOT_FOUND;
      if (this.#stored(userId)) return fail(409, "already a member");
      this.#sql("UPDATE invitations SET accepted_by = ?, accepted_at = ? WHERE id = ?", userId, Date.now(), invitationId);
      this.#sql("INSERT INTO members (user_id, email, name, org_role, status, joined_at) VALUES (?, ?, ?, ?, 'active', ?)", userId, inv.email, name, inv.org_role, Date.now());
      this.#audit(userId, "org.join", null, invitationId, { orgRole: inv.org_role });
      return { ok: true as const, orgRole: inv.org_role, already: false };
    });
  }
  /** Revokes an open invitation. Organization admins; an owner invitation only by an owner (the platform operator uses platformRevokeInvitation). */
  async revokeInvitation(actor: string, invitationId: string) {
    if (!this.#orgAllows(actor, "org.members")) return DENIED;
    const inv = this.#one<{ org_role: string; accepted_by: string | null; revoked: number; created_at: number; expires_at: number | null }>("SELECT * FROM invitations WHERE id = ?", invitationId);
    if (!inv) return NOT_FOUND;
    if (inv.org_role === "owner" && this.#orgRole(actor) !== "owner") return DENIED;
    if (inv.accepted_by || inv.revoked) return fail(409, "the invitation is no longer open");
    this.#sql("UPDATE invitations SET revoked = 1 WHERE id = ?", invitationId);
    this.#audit(actor, "org.invitation_revoked", null, invitationId);
    return { ok: true as const };
  }
  /** Platform operator: revoke an open invitation (for example the initial owner invitation). Grants no access. */
  async platformRevokeInvitation(invitationId: string) {
    const inv = this.#one<{ accepted_by: string | null; revoked: number }>("SELECT accepted_by, revoked FROM invitations WHERE id = ?", invitationId);
    if (!inv) return NOT_FOUND;
    if (inv.accepted_by || inv.revoked) return fail(409, "the invitation is no longer open");
    this.#sql("UPDATE invitations SET revoked = 1 WHERE id = ?", invitationId);
    this.#audit("platform", "org.invitation_revoked", null, invitationId);
    return { ok: true as const };
  }
  /** Platform operator: a new owner invitation, only while the organization has no active owner (recovery after an expired or revoked one). */
  async platformOwnerInvitation(email: string) {
    if (!this.#one("SELECT id FROM org")) return NOT_FOUND;
    if (this.#one("SELECT user_id FROM members WHERE org_role = 'owner' AND status = 'active'")) return fail(409, "the organization has an active owner");
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(e) || e.length > 200) return fail(400, "invalid email");
    const inv = id("i");
    this.#sql("INSERT INTO invitations (id, email, org_role, invited_by, created_at, expires_at) VALUES (?, ?, 'owner', 'platform', ?, ?)", inv, e, Date.now(), Date.now() + INVITATION_TTL_MS);
    this.#audit("platform", "org.owner_invitation", null, inv);
    return { ok: true as const, invitationId: inv, email: e };
  }
  /** Whether this user is an active member (Directory discovery repair; no other information). */
  async isActiveMember(userId: string) { return !!this.#orgRole(userId); }

  async members(actor: string) {
    if (!this.#orgRole(actor)) return DENIED;
    const admin = this.#orgAllows(actor, "org.members");
    return { ok: true as const, members: this.#sql("SELECT user_id, email, name, org_role, status FROM members ORDER BY joined_at")
      .map((m) => admin ? m : { user_id: m.user_id, name: m.name, email: m.email }),
      invitations: admin ? this.#sql<{ id: string; email: string; org_role: string; created_at: number; expires_at: number | null; accepted_by: null; revoked: number }>(
        "SELECT id, email, org_role, created_at, expires_at, accepted_by, revoked FROM invitations WHERE accepted_by IS NULL AND revoked = 0")
        .filter((r) => this.#openInvitation(r)).map(({ accepted_by: _a, revoked: _r, ...r }) => r) : [] };
  }
  /**
   * PF-05. Authorized against the target's STORED role whatever its status (an Admin can neither remove nor reactivate an Owner). Removal
   * ends every project role and site assignment of the member (listed in the audit record) and locks their open conversations; it is
   * refused when it would leave a project without an active PM or the organization without an active owner. Reactivation restores
   * organization membership only: project roles, site assignments and unblinded access are never restored implicitly and must be granted
   * again by whoever holds that authority.
   */
  async setOrgMemberStatus(actor: string, userId: string, status: "active" | "removed") {
    if (!this.#orgAllows(actor, "org.members") || actor === userId) return DENIED;
    const target = this.#stored(userId);
    if (!target) return NOT_FOUND;
    if (target.org_role === "owner" && this.#orgRole(actor) !== "owner") return DENIED;
    if (target.status === status) return { ok: true as const, changed: false };
    if (status === "active") {
      this.#sql("UPDATE members SET status = 'active' WHERE user_id = ?", userId);
      this.#audit(actor, "org.member_status", null, userId, { status, projectGrantsRestored: false });
      return { ok: true as const, changed: true, projectGrantsRestored: false };
    }
    if (target.org_role === "owner" && this.#sql("SELECT user_id FROM members WHERE org_role = 'owner' AND status = 'active'").length <= 1) return fail(409, "the organization keeps at least one active owner");
    const roles = this.#sql<{ project_id: string; role: string; unblinded: number; unblinding_authority: number }>("SELECT project_id, role, unblinded, unblinding_authority FROM project_members WHERE user_id = ?", userId);
    const orphaned = roles.filter((r) => r.role === "pm" && this.#activePms(r.project_id).every((u) => u === userId)).map((r) => r.project_id);
    if (orphaned.length) return { ok: false as const, status: 409 as const, error: "assign another active PM to these projects first", reason: orphaned.join(", ") };
    const sites = this.#sql<{ site_id: string }>("SELECT site_id FROM site_assignments WHERE user_id = ?", userId).map((r) => r.site_id);
    this.ctx.storage.transactionSync(() => {
      this.#sql("UPDATE members SET status = 'removed' WHERE user_id = ?", userId);
      this.#sql("DELETE FROM project_members WHERE user_id = ?", userId);
      this.#sql("DELETE FROM site_assignments WHERE user_id = ?", userId);
    });
    this.#audit(actor, "org.member_status", null, userId, { status, endedProjectRoles: roles, endedSiteAssignments: sites });
    this.#lockRevoked(userId);
    return { ok: true as const, changed: true };
  }

  // ---- projects, memberships, sites ------------------------------------------------------------------------------------------------

  async createProject(actor: string, p: { name: string; protocol?: string; blinded?: boolean; restrictBySite?: boolean; pmUserId: string }) {
    if (!this.#orgAllows(actor, "project.create")) return DENIED;
    if (!p.name?.trim() || !this.#orgRole(p.pmUserId)) return fail(400, "a name and an organization member as PM are required");
    const projectId = id("p");
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO projects (id, name, protocol, blinded, restrict_by_site, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        projectId, p.name.trim().slice(0, 160), p.protocol?.slice(0, 80) ?? null, p.blinded ? 1 : 0, p.restrictBySite ? 1 : 0, actor, Date.now());
      this.#sql("INSERT INTO project_members (project_id, user_id, role, added_by, added_at) VALUES (?, ?, 'pm', ?, ?)", projectId, p.pmUserId, actor, Date.now());
    });
    this.#audit(actor, "project.create", projectId, projectId, { pm: p.pmUserId });
    return { ok: true as const, projectId };
  }

  async setProjectMember(actor: string, projectId: string, userId: string, role: ProjectRole | null) {
    const a = this.#requireProject(actor, projectId, "project.members");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (role !== null && !PROJECT_ROLES.includes(role)) return fail(400, "invalid role");
    if (!this.#orgRole(userId)) return fail(400, "not an organization member");
    // PF-05: only PMs who are active organization members count; a project always keeps one.
    const pms = this.#activePms(projectId);
    if (pms.length === 1 && pms[0] === userId && role !== "pm") return fail(409, "a project keeps at least one PM");
    if (role === null) {
      this.#sql("DELETE FROM project_members WHERE project_id = ? AND user_id = ?", projectId, userId);
      this.#sql("DELETE FROM site_assignments WHERE user_id = ? AND site_id IN (SELECT id FROM sites WHERE project_id = ?)", userId, projectId);
    } else {
      this.#sql(`INSERT INTO project_members (project_id, user_id, role, added_by, added_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(project_id, user_id) DO UPDATE SET role = excluded.role`, projectId, userId, role, actor, Date.now());
    }
    this.#audit(actor, "project.member", projectId, userId, { role });
    this.#lockRevoked(userId);
    return { ok: true as const };
  }

  /**
   * PF-05 recovery path: an organization owner or admin designates an active organization member as PM of a project (for example when the
   * only PM can no longer act). It gives the actor no project role and no access to project content; audited.
   */
  async designatePm(actor: string, projectId: string, userId: string) {
    if (!this.#orgAllows(actor, "org.members")) return DENIED;
    if (!this.#project(projectId)) return NOT_FOUND;
    if (!this.#orgRole(userId)) return fail(400, "not an active organization member");
    this.#sql(`INSERT INTO project_members (project_id, user_id, role, added_by, added_at) VALUES (?, ?, 'pm', ?, ?)
      ON CONFLICT(project_id, user_id) DO UPDATE SET role = 'pm'`, projectId, userId, actor, Date.now());
    this.#audit(actor, "project.pm_designated", projectId, userId, { note: "organization recovery; grants the actor no project access" });
    return { ok: true as const };
  }

  /** Delegation of unblinding authority: organization owner only, audited. It grants the holder no unblinded access by itself. */
  async setUnblindingAuthority(actor: string, projectId: string, userId: string, on: boolean) {
    if (!this.#orgAllows(actor, "unblinding.delegate")) return DENIED;
    if (!this.#project(projectId) || !this.#member(projectId, userId)) return NOT_FOUND;
    this.#sql("UPDATE project_members SET unblinding_authority = ? WHERE project_id = ? AND user_id = ?", on ? 1 : 0, projectId, userId);
    this.#audit(actor, "project.unblinding_authority", projectId, userId, { on });
    return { ok: true as const };
  }
  /** Unblinded access: granted only by a delegated unblinding authority of that project, never to oneself; audited. PM status is irrelevant. */
  async setUnblinded(actor: string, projectId: string, userId: string, on: boolean) {
    const me = this.#member(projectId, actor);
    if (!me?.authority) return DENIED;
    if (actor === userId && on) return fail(403, "unblinded access cannot be self-granted");
    if (!this.#member(projectId, userId)) return NOT_FOUND;
    this.#sql("UPDATE project_members SET unblinded = ? WHERE project_id = ? AND user_id = ?", on ? 1 : 0, projectId, userId);
    this.#audit(actor, "project.unblinded", projectId, userId, { on });
    if (!on) this.#lockRevoked(userId);
    return { ok: true as const };
  }

  async createSite(actor: string, projectId: string, s: { institutionId: string; institutionName: string; siteNumber: string }) {
    const a = this.#requireProject(actor, projectId, "site.manage");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (!s.institutionId || !s.siteNumber?.trim()) return fail(400, "institution and site number required");
    const siteId = id("s");
    this.#sql("INSERT INTO sites (id, project_id, institution_id, institution_name, site_number, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      siteId, projectId, s.institutionId, s.institutionName.slice(0, 160), s.siteNumber.trim().slice(0, 40), actor, Date.now());
    this.#audit(actor, "site.create", projectId, siteId, s);
    return { ok: true as const, siteId };
  }
  async assignSite(actor: string, siteId: string, userId: string, on: boolean) {
    const site = this.#one<{ project_id: string }>("SELECT project_id FROM sites WHERE id = ?", siteId);
    if (!site) return NOT_FOUND;
    const a = this.#requireProject(actor, site.project_id, "site.assign");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (!this.#member(site.project_id, userId)) return fail(400, "not a project member");
    if (on) this.#sql("INSERT OR IGNORE INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, ?, ?)", siteId, userId, actor, Date.now());
    else this.#sql("DELETE FROM site_assignments WHERE site_id = ? AND user_id = ?", siteId, userId);
    this.#audit(actor, "site.assign", site.project_id, siteId, { userId, on });
    if (!on) this.#lockRevoked(userId);
    return { ok: true as const };
  }

  // ---- workspace views (permission-filtered) -----------------------------------------------------------------------------------------

  async workspace(actor: string) {
    const orgRole = this.#orgRole(actor);
    if (!orgRole) return DENIED;
    const org = await this.info();
    const projects = this.#sql<{ id: string; name: string; protocol: string | null; role: string; blinded: number; restrict_by_site: number }>(
      "SELECT p.id, p.name, p.protocol, p.blinded, p.restrict_by_site, m.role FROM project_members m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ? ORDER BY p.name", actor);
    const sites = this.#sql("SELECT s.id, s.project_id, s.site_number, s.institution_name FROM site_assignments a JOIN sites s ON s.id = a.site_id WHERE a.user_id = ? ORDER BY s.site_number", actor);
    const conversations = this.#sql("SELECT id, project_id, title, status, status_reason, updated_at FROM conversations WHERE user_id = ? AND status != 'deleted' ORDER BY updated_at DESC LIMIT 20", actor);
    const drafts = this.#sql<{ id: string; project_id: string; title: string; scope: string; version_id: string; meta: string | null; created_at: number }>(
      `SELECT d.id, d.project_id, d.title, d.scope, v.id AS version_id, v.meta, v.created_at FROM documents d JOIN versions v ON v.document_id = d.id
       WHERE d.kind = 'draft' AND d.created_by = ? ORDER BY v.created_at DESC LIMIT 20`, actor)
      .filter((d) => this.#canRead(actor, d.version_id))
      .map(({ meta, ...d }) => ({ ...d, needsAttention: meta ? !!(JSON.parse(meta) as { assessment?: { needsAttention?: boolean } }).assessment?.needsAttention : null }));
    return { ok: true as const, org, orgRole, orgActions: (["org.members", "org.audit", "org.usage", "project.create", "unblinding.delegate"] as OrgAction[]).filter((a) => orgAllows(orgRole, a)),
      projects: projects.map((p) => ({ ...p, actions: PROJECT_ACTIONS.filter((a) => projectAllows(p.role as ProjectRole, a)) })), sites, conversations, drafts };
  }

  async projectOverview(actor: string, projectId: string) {
    const project = this.#project(projectId);
    const me = project ? this.#member(projectId, actor) : null;
    if (!project || !me) return NOT_FOUND;
    const team = this.#sql("SELECT m.user_id, m.role, m.unblinded, m.unblinding_authority, o.name, o.email FROM project_members m JOIN members o ON o.user_id = m.user_id WHERE m.project_id = ? ORDER BY m.role", projectId);
    const sites = this.#sql("SELECT id, institution_id, institution_name, site_number FROM sites WHERE project_id = ? ORDER BY site_number", projectId)
      .map((s) => ({ ...s, assigned: this.#sql("SELECT user_id FROM site_assignments WHERE site_id = ?", s.id as string).map((r) => r.user_id) }));
    return { ok: true as const, project: { id: project.id, name: project.name, protocol: project.protocol, blinded: !!project.blinded, restrictBySite: !!project.restrict_by_site },
      me: { role: me.role, unblinded: me.unblinded, unblindingAuthority: me.authority, sites: me.sites, actions: PROJECT_ACTIONS.filter((a) => projectAllows(me.role, a)) },
      team, sites };
  }

  // ---- document registry ------------------------------------------------------------------------------------------------------------

  /** Authorization for a new document before its bytes are written (the Worker writes them, then calls registerDocument, which re-checks). */
  async canRegister(actor: string, projectId: string, meta: DocumentMeta) {
    const a = this.#requireProject(actor, projectId, "doc.register");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (meta.scope === "site" && !this.#one("SELECT id FROM sites WHERE id = ? AND project_id = ?", meta.siteId ?? "", projectId)) return fail(400, "unknown site");
    const scope: DocScope = meta.scope === "site" ? { kind: "site", siteId: meta.siteId! } : { kind: "project" };
    // One cannot place a document where one could not read it.
    if (!scopeReadable(a.member, { restrictBySite: !!a.project.restrict_by_site }, actor, scope, !!meta.blinded)) return DENIED;
    return { ok: true as const };
  }
  async registerDocument(actor: string, projectId: string, documentId: string, versionId: string, meta: DocumentMeta, v: { name: string; sha256: string; size: number; key: string }) {
    const allowed = await this.canRegister(actor, projectId, meta);
    if (!allowed.ok) return allowed;
    const org = await this.info();
    if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, ?, ?, NULL, 'project', ?, ?, ?, ?, ?)",
        documentId, projectId, meta.scope, meta.scope === "site" ? meta.siteId! : null, meta.kind, meta.title.slice(0, 200), meta.blinded ? 1 : 0, actor, Date.now());
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)",
        versionId, documentId, v.name, v.sha256, v.size, v.key, actor, Date.now());
    });
    this.#audit(actor, "document.register", projectId, documentId, { versionId, scope: meta.scope, siteId: meta.siteId ?? null, blinded: meta.blinded, sha256: v.sha256 });
    return { ok: true as const, documentId, versionId };
  }

  async listDocuments(actor: string, projectId: string) {
    if (!this.#project(projectId) || !this.#member(projectId, actor)) return NOT_FOUND;
    const rows = this.#sql<{ id: string; title: string; kind: string; scope: string; site_id: string | null; blinded: number; created_at: number; shared_at: number | null }>(
      "SELECT id, title, kind, scope, site_id, blinded, created_at, shared_at FROM documents WHERE project_id = ? ORDER BY created_at DESC", projectId);
    const out = [];
    for (const d of rows) {
      const latest = this.#one<{ id: string; name: string; sha256: string; size: number; seq: number; meta: string | null }>("SELECT id, name, sha256, size, seq, meta FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", d.id);
      if (!latest || !this.#canRead(actor, latest.id)) continue; // permission-filtered view: unreadable documents are not discoverable
      out.push({ ...d, blinded: !!d.blinded, version: { id: latest.id, name: latest.name, sha256: latest.sha256, size: latest.size, seq: latest.seq },
        assessment: latest.meta ? (JSON.parse(latest.meta) as { assessment?: unknown }).assessment ?? null : null });
    }
    return { ok: true as const, documents: out };
  }

  /**
   * Access to one version, checked now (a pinned version never overrides current permissions). PF-04: the editable bytes of a DRAFT are
   * served only through the export purpose (draft.export, audited, DRAFT-labelled); a reader without export permission reviews a draft
   * through its metadata and the read-only text view ("review": draft.review or draft.export). "view" serves the bytes of non-draft
   * documents and the draft metadata ("meta"). Export attempts and denials are audited here; the Worker records whether a verified
   * response was actually issued or failed (outcome()). Blinded reads are audited.
   */
  async readVersion(actor: string, versionId: string, purpose: "view" | "meta" | "export" | "review") {
    const r = this.#canRead(actor, versionId);
    if (!r) return NOT_FOUND;
    const projectId = r.doc.project_id as string, draft = r.doc.kind === "draft";
    if (purpose === "export") {
      const a = this.#requireProject(actor, projectId, "draft.export");
      if (!a || a === "denied" || !draft) {
        this.#audit(actor, "draft.export_denied", projectId, versionId, { reason: !draft ? "not a draft" : "no draft.export permission" });
        return DENIED;
      }
      this.#audit(actor, "draft.export_attempt", projectId, versionId, { sha256: r.version.sha256 });
    } else if (purpose === "review") {
      const role = this.#member(projectId, actor)?.role;
      if (!draft || !(projectAllows(role, "draft.review") || projectAllows(role, "draft.export"))) return DENIED;
      this.#audit(actor, "draft.review_view", projectId, versionId, { note: "read-only text view; no editable bytes" });
    } else if (purpose === "view" && draft) {
      return fail(403, "the editable bytes of a draft are available only through the audited draft export");
    }
    if (r.doc.blinded && purpose !== "meta") this.#audit(actor, "blinded.read", projectId, versionId, { purpose });
    const derivedFrom = (JSON.parse(String(r.version.derived_from)) as string[]).map((v) => {
      const p = this.#one<{ name: string; sha256: string }>("SELECT name, sha256 FROM versions WHERE id = ?", v);
      return { versionId: v, name: p?.name ?? null, sha256: p?.sha256 ?? null };
    });
    return { ok: true as const, key: r.version.r2_key as string, name: r.version.name as string, size: r.version.size as number, sha256: r.version.sha256 as string,
      kind: r.doc.kind as string, projectId, metaJson: r.version.meta ? String(r.version.meta) : null, derivedFrom };
  }
  /** The Worker's record of what happened to an authorized byte response: issued (bytes verified against the version) or failed. */
  async outcome(actor: string, versionId: string, action: "draft.export" | "draft.export_failed" | "document.content_failed", detail: unknown) {
    const v = this.#one<{ document_id: string }>("SELECT document_id FROM versions WHERE id = ?", versionId);
    const d = v ? this.#one<{ project_id: string }>("SELECT project_id FROM documents WHERE id = ?", v.document_id) : undefined;
    this.#audit(actor, action, d?.project_id ?? null, versionId, detail);
  }

  // ---- private conversations --------------------------------------------------------------------------------------------------------

  async createConversation(actor: string, projectId: string, title: string, versionIds: string[], caseId: string) {
    const a = this.#requireProject(actor, projectId, "assistant.use");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (!versionIds.length || versionIds.length > 30 || new Set(versionIds).size !== versionIds.length) return fail(400, "choose 1-30 documents");
    const sources: SourceFile[] = [];
    for (const v of versionIds) {
      const r = this.#canRead(actor, v);
      if (!r || r.doc.project_id !== projectId) return fail(404, "a selected document is not available");
      sources.push({ versionId: v, documentId: r.doc.id as string, name: r.version.name as string, key: r.version.r2_key as string, size: r.version.size as number,
        sha256: r.version.sha256 as string, role: r.doc.kind === "template" ? "template" : "reference" });
    }
    const names = sources.map((s) => s.name.toLowerCase());
    if (new Set(names).size !== names.length) return fail(409, "two selected documents have the same file name");
    const conversationId = id("c");
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO conversations (id, project_id, user_id, case_id, title, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'open', ?, ?)",
        conversationId, projectId, actor, caseId, title.slice(0, 160) || "새 대화", Date.now(), Date.now());
      for (const s of sources) this.#sql("INSERT INTO conversation_sources (conversation_id, version_id, name, role) VALUES (?, ?, ?, ?)", conversationId, s.versionId, s.name, s.role);
    });
    this.#audit(actor, "conversation.create", projectId, conversationId, { sources: versionIds });
    return { ok: true as const, conversationId, sources };
  }

  /** Why this user's conversation must be locked now, or null: membership, assistant permission or any source no longer readable. */
  #revocation(c: { id: string; project_id: string; user_id: string }): string | null {
    const member = this.#member(c.project_id, c.user_id);
    if (!member || !projectAllows(member.role, "assistant.use")) return "project access or assistant permission was removed";
    const sources = this.#sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ?", c.id);
    return sources.some((s) => !this.#canRead(c.user_id, s.version_id)) ? "access to a source of this conversation was removed" : null;
  }
  #lock(c: { id: string; project_id: string; user_id: string }, reason: string) {
    this.#sql("UPDATE conversations SET status = 'locked', status_reason = ?, updated_at = ? WHERE id = ? AND status = 'open'", reason, Date.now(), c.id);
    this.#audit(c.user_id, "conversation.locked", c.project_id, c.id, { reason });
  }
  /**
   * PF-03: an access change takes effect on the conversation durably at the moment it is made. Every open conversation of the affected
   * user whose access no longer holds is locked now, in the same request as the change, so a later restoration (revoke, then restore,
   * before the user's next operation) can never reopen a context that contained the revoked material.
   */
  #lockRevoked(userId: string) {
    for (const c of this.#sql<{ id: string; project_id: string; user_id: string }>("SELECT id, project_id, user_id FROM conversations WHERE user_id = ? AND status = 'open'", userId)) {
      const reason = this.#revocation(c);
      if (reason) this.#lock(c, reason);
    }
  }

  /**
   * The gate for every conversation operation: owner only (no role, organization admin or platform operator sees another user's private
   * conversation); open; the owner still a project member allowed to use the assistant (and, for execution, to approve it); and every source
   * still readable by the owner NOW. A conversation whose sources or membership were revoked is locked for good (by the access change
   * itself, and here as a fallback), so its history cannot be used to reach revoked content. Checked before every operation and again
   * after the operation's work and before its result is delivered (PF-03).
   */
  async conversationAccess(actor: string, conversationId: string, action: "assistant.use" | "execution.approve" = "assistant.use") {
    const c = this.#one<{ id: string; project_id: string; user_id: string; case_id: string; title: string; status: string; status_reason: string | null }>("SELECT * FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== actor || c.status === "deleted") return NOT_FOUND;
    if (c.status === "locked") return { ok: false as const, status: 409 as const, error: "conversation locked", reason: c.status_reason };
    const revoked = this.#revocation(c);
    if (revoked) {
      this.#lock(c, revoked);
      return { ok: false as const, status: 409 as const, error: "conversation locked", reason: revoked };
    }
    if (action !== "assistant.use" && !projectAllows(this.#member(c.project_id, actor)!.role, action)) return DENIED;
    const sources = this.#sql<{ version_id: string; name: string; role: string }>("SELECT version_id, name, role FROM conversation_sources WHERE conversation_id = ? ORDER BY name", conversationId);
    return { ok: true as const, conversation: { id: c.id, projectId: c.project_id, caseId: c.case_id, title: c.title }, sources: sources.map((s) => ({ versionId: s.version_id, name: s.name, role: s.role })) };
  }

  /**
   * The one authorization at every agent-use boundary of a product conversation (PF-03, PF-07): Think staging its sources at turn start,
   * each Reader selection (before the container starts, again before the bytes are staged and again before its result is returned), and
   * Writer admission and staging. The conversation must be open and owned by this user, the user must still hold assistant.use (and
   * execution.approve for the Writer) and read every conversation source now. Every registry storage key given must be a source version of
   * this conversation with that exact digest. A revoked conversation is locked here (durably). With `audit`, the use of blinded source
   * versions is recorded as `blinded.agent_use` (metadata: purpose, conversation, version), once per boundary crossing.
   */
  async agentAccess(userId: string, conversationId: string, use: { purpose: "think.stage" | "reader.read" | "reader.check" | "writer.admit" | "writer.stage" | "delivery";
    sources?: { key: string; sha256: string }[]; audit?: boolean }): Promise<{ ok: true; versionIds: string[] } | { ok: false; reason: string }> {
    const c = this.#one<{ id: string; project_id: string; user_id: string; status: string }>("SELECT id, project_id, user_id, status FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== userId || c.status !== "open") return { ok: false, reason: "conversation is not open for this user" };
    const revoked = this.#revocation(c);
    if (revoked) { this.#lock(c, revoked); return { ok: false, reason: revoked }; }
    const member = this.#member(c.project_id, userId);
    if (!member) { this.#lock(c, "project membership was removed"); return { ok: false, reason: "project membership was removed" }; }
    if ((use.purpose === "writer.admit" || use.purpose === "writer.stage") && !projectAllows(member.role, "execution.approve")) {
      return { ok: false, reason: "execution approval permission was removed" };
    }
    const versionIds: string[] = [];
    for (const source of use.sources ?? []) {
      const v = this.#one<{ id: string }>(`SELECT v.id FROM versions v JOIN conversation_sources s ON s.version_id = v.id
        WHERE s.conversation_id = ? AND v.r2_key = ? AND v.sha256 = ?`, conversationId, source.key, source.sha256);
      if (!v) return { ok: false, reason: "not a source version of this conversation" };
      versionIds.push(v.id);
    }
    if (use.audit) {
      const blinded = (use.sources ? versionIds : this.#sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ?", conversationId).map((r) => r.version_id))
        .filter((v) => !!this.#one<{ blinded: number }>("SELECT d.blinded FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", v)?.blinded);
      for (const v of blinded) this.#audit(userId, "blinded.agent_use", c.project_id, v, { purpose: use.purpose, conversationId });
    }
    return { ok: true, versionIds };
  }
  /**
   * The original-reader boundary (DocumentAgent, before any container or parser work): agentAccess with purpose "reader.read" (audited) for
   * a registry original, or for the delivered draft of one of the conversation's own production runs when no key is given.
   */
  async readerAccess(userId: string, conversationId: string, source?: { key: string; sha256: string }): Promise<{ ok: true; versionId: string | null } | { ok: false; reason: string }> {
    const r = await this.agentAccess(userId, conversationId, { purpose: "reader.read", ...(source ? { sources: [source] } : {}), audit: true });
    return r.ok ? { ok: true, versionId: r.versionIds[0] ?? null } : r;
  }

  /** An audit event recorded by the Worker for an action it performed after this store authorized it (no content, metadata only). */
  async record(actor: string, action: string, projectId: string | null, target: string | null, detail?: unknown) { this.#audit(actor, action, projectId, target, detail); }
  async touchConversation(conversationId: string) { this.#sql("UPDATE conversations SET updated_at = ? WHERE id = ?", Date.now(), conversationId); }

  async listConversations(actor: string, projectId: string) {
    if (!this.#member(projectId, actor)) return NOT_FOUND;
    return { ok: true as const, conversations: this.#sql("SELECT id, title, status, status_reason, updated_at FROM conversations WHERE project_id = ? AND user_id = ? AND status != 'deleted' ORDER BY updated_at DESC", projectId, actor) };
  }

  /**
   * Basic lifecycle: open -> locked (revocation) -> deleted. Deletion removes the conversation from every product view and API at once.
   * The Think session content itself is retained by the platform until session purge exists (limitations: required before genuine
   * multi-user operational use); no product route can reach it.
   */
  async deleteConversation(actor: string, conversationId: string) {
    const c = this.#one<{ user_id: string; project_id: string; status: string }>("SELECT user_id, project_id, status FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== actor || c.status === "deleted") return NOT_FOUND;
    this.#sql("UPDATE conversations SET status = 'deleted', status_reason = 'deleted by owner', updated_at = ? WHERE id = ?", Date.now(), conversationId);
    this.#audit(actor, "conversation.delete", c.project_id, conversationId);
    return { ok: true as const, caseId: this.#one<{ case_id: string }>("SELECT case_id FROM conversations WHERE id = ?", conversationId)!.case_id, projectId: c.project_id };
  }

  // ---- drafts: publication of a Writer output into the registry, review, sharing ----------------------------------------------------

  /** Idempotent by run. The draft starts personal to the conversation owner, inherits blinding, and is derived from the staged sources. */
  async publishDraft(actor: string, conversationId: string, d: { runId: string; documentId: string; versionId: string; title: string; name: string; sha256: string; size: number; key: string; derivedFrom: string[]; meta: unknown }) {
    const existing = this.#one<{ id: string; document_id: string }>("SELECT id, document_id FROM versions WHERE run_id = ?", d.runId);
    if (existing) return { ok: true as const, documentId: existing.document_id, versionId: existing.id, existing: true };
    const access = await this.conversationAccess(actor, conversationId);
    if (!access.ok) return access;
    const allowed = new Set(access.sources.map((s) => s.versionId));
    if (!d.derivedFrom.length || d.derivedFrom.some((v) => !allowed.has(v))) return fail(400, "a draft derives only from its conversation's sources");
    const org = await this.info();
    if (!org || d.key !== `org/${org.id}/d/${d.documentId}/${d.versionId}/${d.name}`) return fail(400, "storage key does not match the registry identity");
    const scopes = d.derivedFrom.map((v) => this.#scopeOf(this.#one("SELECT d.scope, d.site_id, d.owner_user_id FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", v) as never));
    const narrow = promotionScope(scopes);
    const blinded = d.derivedFrom.some((v) => !!this.#one<{ blinded: number }>("SELECT d.blinded FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", v)?.blinded);
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, 'user', ?, ?, 'project', 'draft', ?, ?, ?, ?)",
        d.documentId, access.conversation.projectId, narrow?.kind === "site" ? narrow.siteId : null, actor, d.title.slice(0, 200), blinded ? 1 : 0, actor, Date.now());
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, derived_from, run_id, conversation_id, meta) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        d.versionId, d.documentId, d.name, d.sha256, d.size, d.key, actor, Date.now(), JSON.stringify(d.derivedFrom), d.runId, conversationId, JSON.stringify(d.meta));
    });
    this.#audit(actor, "draft.publish", access.conversation.projectId, d.documentId, { versionId: d.versionId, runId: d.runId, sha256: d.sha256 });
    return { ok: true as const, documentId: d.documentId, versionId: d.versionId, existing: false };
  }
  async draftForRun(actor: string, runId: string) {
    const v = this.#one<{ id: string; document_id: string }>("SELECT id, document_id FROM versions WHERE run_id = ?", runId);
    return v && this.#canRead(actor, v.id) ? { documentId: v.document_id, versionId: v.id } : null;
  }

  /** Content review: a person records that they reviewed the draft and its required-content ledger. Not formal approval. */
  async reviewDraft(actor: string, versionId: string, note: string) {
    const r = this.#canRead(actor, versionId);
    if (!r || r.doc.kind !== "draft") return NOT_FOUND;
    const a = this.#requireProject(actor, r.doc.project_id as string, "draft.review");
    if (!a || a === "denied") return DENIED;
    this.#sql("INSERT INTO reviews (version_id, user_id, at, note) VALUES (?, ?, ?, ?)", versionId, actor, Date.now(), note.slice(0, 2000));
    this.#audit(actor, "draft.content_review", r.doc.project_id as string, versionId, { note: "content review; not formal approval" });
    return { ok: true as const };
  }
  async reviewsOf(actor: string, versionId: string) {
    if (!this.#canRead(actor, versionId)) return NOT_FOUND;
    return { ok: true as const, reviews: this.#sql<{ user_id: string; at: number; note: string | null; email: string | null }>("SELECT r.user_id, r.at, r.note, m.email FROM reviews r LEFT JOIN members m ON m.user_id = r.user_id WHERE r.version_id = ? ORDER BY r.at", versionId) };
  }

  /** Promotion of one's own draft into the shared project record: explicit, authorized, and never wider than its sources' scope. */
  async shareDraft(actor: string, documentId: string) {
    const d = this.#one<{ id: string; project_id: string; scope: string; owner_user_id: string | null; kind: string }>("SELECT * FROM documents WHERE id = ?", documentId);
    if (!d || d.kind !== "draft" || d.scope !== "user" || d.owner_user_id !== actor) return NOT_FOUND;
    const a = this.#requireProject(actor, d.project_id, "draft.share");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    const v = this.#one<{ id: string; derived_from: string }>("SELECT id, derived_from FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", documentId)!;
    if (!this.#canRead(actor, v.id)) return NOT_FOUND;
    const scopes = (JSON.parse(v.derived_from) as string[]).map((p) => this.#scopeOf(this.#one("SELECT d.scope, d.site_id, d.owner_user_id FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", p) as never));
    const target = promotionScope(scopes);
    if (!target || target.kind === "user") return fail(409, "its sources span more than one site or include personal material; it stays personal");
    this.#sql("UPDATE documents SET scope = ?, site_id = ?, owner_user_id = NULL, shared_at = ? WHERE id = ?", target.kind, target.kind === "site" ? target.siteId : null, Date.now(), documentId);
    this.#audit(actor, "draft.share", d.project_id, documentId, { scope: target });
    return { ok: true as const, scope: target };
  }

  // ---- usage and audit ---------------------------------------------------------------------------------------------------------------

  /**
   * PF-07. Which conversations' runs the actor may see usage for, with their attribution (organization implicit, project, user,
   * conversation, case). The Worker derives the amounts from those cases' ledgers, the authoritative settlement records, so usage never
   * depends on a conversation being reopened, and deleted or locked conversations stay attributed. Organization usage needs org.usage;
   * project usage needs usage.read; any other project member sees only their own conversations, without user attribution.
   */
  async usageScope(actor: string, projectId?: string) {
    const rows = (where: string, ...args: SqlStorageValue[]) => this.#sql<{ id: string; case_id: string; project_id: string; user_id: string; status: string }>(
      `SELECT id, case_id, project_id, user_id, status FROM conversations ${where}`, ...args);
    if (projectId) {
      const a = this.#requireProject(actor, projectId, "usage.read");
      if (!a) return NOT_FOUND;
      if (a === "denied") return { ok: true as const, attributed: false, conversations: rows("WHERE project_id = ? AND user_id = ?", projectId, actor) };
      return { ok: true as const, attributed: true, conversations: rows("WHERE project_id = ?", projectId) };
    }
    if (!this.#orgAllows(actor, "org.usage")) return DENIED;
    return { ok: true as const, attributed: true, conversations: rows("") };
  }
  /** Every conversation's case, for the platform's metadata-only activity inventory (PF-06): identifiers only, no titles or content. */
  async activityCases() {
    return this.#sql<{ case_id: string; status: string }>("SELECT case_id, status FROM conversations").map((r) => ({ caseId: r.case_id, conversationStatus: r.status }));
  }
  /** Project audit for permitted project roles; organization audit for organization admins is metadata (actions, ids), not content. */
  async auditLog(actor: string, projectId?: string) {
    if (projectId) {
      const a = this.#requireProject(actor, projectId, "audit.read");
      if (!a) return NOT_FOUND;
      if (a === "denied") return DENIED;
      return { ok: true as const, events: this.#sql("SELECT at, actor, action, target, detail FROM audit WHERE project_id = ? ORDER BY id DESC LIMIT 200", projectId) };
    }
    if (!this.#orgAllows(actor, "org.audit")) return DENIED;
    return { ok: true as const, events: this.#sql("SELECT at, actor, action, project_id, target FROM audit ORDER BY id DESC LIMIT 200") };
  }

  /**
   * PF-01. Portability export for an organization owner, with an explicit boundary: organization ownership grants no access to project
   * content, private conversations or blinded information, so the export applies the ordinary content restrictions record by record.
   * - Organization structure (allowlisted fields): organization, members, invitations, projects, project roles, sites, site assignments.
   * - Content-bearing records only where the exporting owner could read them through the ordinary APIs NOW: documents and versions the
   *   owner can read (title, file name, digest, storage key, derivation, Writer metadata), reviews of those versions, and the owner's own
   *   conversations with their sources. Nothing else is listed, not even as metadata.
   * - Audit: identifiers and actions for the whole organization; `detail` only for organization-level events and for projects where the
   *   owner holds audit.read.
   * No R2 bytes are included. A complete content export of other members' material is not provided (no privileged clinical-data export).
   */
  async exportRecords(actor: string) {
    if (this.#orgRole(actor) !== "owner") return DENIED;
    const pick = (row: Row, fields: readonly string[]) => Object.fromEntries(fields.map((f) => [f, row[f] ?? null]));
    const all = (table: string, fields: readonly string[]) => this.#sql(`SELECT * FROM ${table}`).map((r) => pick(r, fields));
    const readable = this.#sql<{ id: string }>("SELECT id FROM versions").map((v) => this.#canRead(actor, v.id)).filter((r): r is { doc: Row; version: Row } => !!r);
    const docIds = new Set(readable.map((r) => r.doc.id as string)), versionIds = new Set(readable.map((r) => r.version.id as string));
    const own = this.#sql("SELECT * FROM conversations WHERE user_id = ? AND status != 'deleted'", actor);
    const ownIds = new Set(own.map((c) => c.id as string));
    const auditable = (projectId: unknown) => projectId === null ? this.#orgAllows(actor, "org.members")
      : (() => { const a = this.#requireProject(actor, String(projectId), "audit.read"); return !!a && a !== "denied"; })();
    const tables = {
      org: all("org", ["id", "name", "created_at"]),
      members: all("members", ["user_id", "email", "name", "org_role", "status", "joined_at"]),
      invitations: all("invitations", ["id", "email", "org_role", "invited_by", "created_at", "expires_at", "accepted_by", "accepted_at", "revoked"]),
      projects: all("projects", ["id", "name", "protocol", "blinded", "restrict_by_site", "created_by", "created_at"]),
      project_members: all("project_members", ["project_id", "user_id", "role", "unblinded", "unblinding_authority", "added_by", "added_at"]),
      sites: all("sites", ["id", "project_id", "institution_id", "institution_name", "site_number", "created_by", "created_at"]),
      site_assignments: all("site_assignments", ["site_id", "user_id", "assigned_by", "at"]),
      documents: this.#sql("SELECT * FROM documents").filter((d) => docIds.has(d.id as string))
        .map((d) => pick(d, ["id", "project_id", "scope", "site_id", "owner_user_id", "domain", "kind", "title", "blinded", "created_by", "created_at", "shared_at"])),
      versions: this.#sql("SELECT * FROM versions").filter((v) => versionIds.has(v.id as string))
        .map((v) => pick(v, ["id", "document_id", "seq", "name", "sha256", "size", "r2_key", "created_by", "created_at", "derived_from", "run_id", "conversation_id", "meta"])),
      conversations: own.map((c) => pick(c, ["id", "project_id", "user_id", "case_id", "title", "status", "status_reason", "created_at", "updated_at"])),
      conversation_sources: this.#sql("SELECT * FROM conversation_sources").filter((s) => ownIds.has(s.conversation_id as string)).map((s) => pick(s, ["conversation_id", "version_id", "name", "role"])),
      reviews: this.#sql("SELECT * FROM reviews").filter((r) => versionIds.has(r.version_id as string)).map((r) => pick(r, ["version_id", "user_id", "at", "note"])),
      // Events of projects the owner cannot audit keep only who did which kind of action when: their target (a document, version or
      // conversation id) and detail are omitted from the persistent export.
      audit: this.#sql("SELECT * FROM audit ORDER BY id").map((e) => auditable(e.project_id) ? { ...pick(e, ["id", "at", "actor", "action", "project_id", "target"]), detail: e.detail ?? null }
        : { ...pick(e, ["id", "at", "actor", "action", "project_id"]), target: null, detail: null })
    };
    this.#audit(actor, "org.export", null, null, { boundary: "organization structure; content limited to what the exporting owner can read", documents: tables.documents.length, conversations: tables.conversations.length });
    return { ok: true as const, schema: SCHEMA_VERSION, boundary: "content-bearing records are limited to what the exporting owner can read through the ordinary APIs; usage is derived from the case ledgers (see usage)", tables };
  }
}

const PROJECT_ACTIONS: ProjectAction[] = ["doc.read", "doc.register", "assistant.use", "execution.approve", "draft.review", "draft.export", "draft.share", "project.members", "site.manage", "site.assign", "audit.read", "usage.read"];
