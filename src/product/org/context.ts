// The shared core of OrganizationStore, used by the class and by its feature modules: SQL through the store's migrating executor,
// the audit log, and the membership and read-authorization checks (authoritative here). One context per store instance; it holds no state.
import { orgAllows as roleAllows, projectAllows, scopeReadable, ORG_ROLES, PROJECT_ROLES,
  type DocScope, type MemberView, type OrgAction, type OrgRole, type ProjectAction, type ProjectRole } from "../permissions";
import type { OrganizationStore } from "../organization";
import type { Row } from "./common";

export type Sql = <T extends Row = Row>(query: string, ...args: SqlStorageValue[]) => T[];

/** `sql` must be the store's own executor: it runs pending migrations before the first statement. `self` is the store: a module calls the
 *  store's public methods through it (the same dispatch as the class's own `this.method()` calls). */
export function storeContext(storage: DurableObjectStorage, env: Env, sql: Sql, self: OrganizationStore) {
  function one<T extends Row = Row>(query: string, ...args: SqlStorageValue[]): T | undefined { return sql<T>(query, ...args)[0]; }
  function audit(actor: string, action: string, projectId: string | null, target: string | null, detail?: unknown) {
    sql("INSERT INTO audit (at, actor, action, project_id, target, detail) VALUES (?, ?, ?, ?, ?, ?)",
      Date.now(), actor, action, projectId, target, detail === undefined ? null : JSON.stringify(detail));
  }
  function orgRole(userId: string): OrgRole | null {
    const m = one<{ org_role: string; status: string }>("SELECT org_role, status FROM members WHERE user_id = ?", userId);
    return m?.status === "active" && (ORG_ROLES as readonly string[]).includes(m.org_role) ? m.org_role as OrgRole : null;
  }
  function orgAllows(userId: string, action: OrgAction) { return roleAllows(orgRole(userId), action); }
  /** The member's stored organization role and status, whatever the status (PF-05: privilege checks use the stored role). */
  function stored(userId: string) { return one<{ org_role: string; status: string }>("SELECT org_role, status FROM members WHERE user_id = ?", userId) ?? null; }
  /** Project managers of a project who are active organization members (PF-05: a removed member is not a PM in practice). */
  function activePms(projectId: string) {
    return sql<{ user_id: string }>("SELECT p.user_id FROM project_members p JOIN members m ON m.user_id = p.user_id WHERE p.project_id = ? AND p.role = 'pm' AND m.status = 'active'", projectId).map((r) => r.user_id);
  }
  function getProject(projectId: string) {
    return one<{ id: string; name: string; protocol: string | null; blinded: number; restrict_by_site: number }>("SELECT * FROM projects WHERE id = ?", projectId);
  }
  /** The caller's project membership, or null. An organization role never substitutes for it. */
  function getMember(projectId: string, userId: string): (MemberView & { authority: boolean }) | null {
    if (!orgRole(userId)) return null; // removed from the organization: no project access either
    const m = one<{ role: string; unblinded: number; unblinding_authority: number }>("SELECT role, unblinded, unblinding_authority FROM project_members WHERE project_id = ? AND user_id = ?", projectId, userId);
    if (!m || !(PROJECT_ROLES as readonly string[]).includes(m.role)) return null;
    const sites = sql<{ site_id: string }>("SELECT a.site_id FROM site_assignments a JOIN sites s ON s.id = a.site_id WHERE s.project_id = ? AND a.user_id = ?", projectId, userId).map((r) => r.site_id);
    return { role: m.role as ProjectRole, unblinded: !!m.unblinded, authority: !!m.unblinding_authority, sites };
  }
  function requireProject(userId: string, projectId: string, action: ProjectAction) {
    const project = getProject(projectId);
    const member = project ? getMember(projectId, userId) : null;
    if (!project || !member) return null;
    return projectAllows(member.role, action) ? { project, member } : "denied" as const;
  }
  function scopeOf(d: { scope: string; site_id: string | null; owner_user_id: string | null }): DocScope {
    return d.scope === "user" ? { kind: "user", userId: d.owner_user_id ?? "", siteId: d.site_id } : d.scope === "site" ? { kind: "site", siteId: d.site_id ?? "" } : { kind: "project" };
  }
  /** A version is readable when its document's scope and blinding allow it AND every version it was derived from is readable (no laundering). */
  function canRead(userId: string, versionId: string, depth = 0): { doc: Row; version: Row } | null {
    if (depth > 8) return null;
    const version = one("SELECT * FROM versions WHERE id = ?", versionId);
    const doc = version ? one("SELECT * FROM documents WHERE id = ?", version.document_id as string) : undefined;
    if (!version || !doc) return null;
    // Company Knowledge (slice 2): readable by every active member of this organization; never blinded, never derived.
    if (doc.scope === "organization") return orgRole(userId) ? { doc, version } : null;
    const project = getProject(doc.project_id as string);
    const member = project ? getMember(project.id, userId) : null;
    if (!project || !scopeReadable(member, { restrictBySite: !!project.restrict_by_site }, userId, scopeOf(doc as never), !!doc.blinded)) return null;
    for (const parent of JSON.parse(String(version.derived_from)) as string[]) if (!canRead(userId, parent, depth + 1)) return null;
    return { doc, version };
  }
  function siteLabel(siteId: string) {
    const s = one<{ institution_name: string; site_number: string }>("SELECT institution_name, site_number FROM sites WHERE id = ?", siteId);
    return s ? `${s.site_number} ${s.institution_name}` : null;
  }
  const info = () => self.info();
  return { storage, env, sql, self, one, info, audit, orgRole, orgAllows, stored, activePms, project: getProject, member: getMember, requireProject, scopeOf, canRead, siteLabel };
}
export type OrgCtx = ReturnType<typeof storeContext>;
