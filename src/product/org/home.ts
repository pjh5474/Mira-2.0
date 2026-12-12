// The member's home views: the workspace (organization and projects), My Work across projects and the project overview.
import { orgAllows, projectAllows, type OrgAction, type ProjectAction, type ProjectRole } from "../permissions";
import { DENIED, NOT_FOUND } from "./common";
import * as Records from "./records";
import type { OrgCtx } from "./context";

const PROJECT_ACTIONS: ProjectAction[] = ["doc.read", "doc.register", "assistant.use", "execution.approve", "draft.review", "draft.export", "draft.share", "draft.approve", "record.approve", "project.members", "site.manage", "site.assign", "audit.read", "usage.read"];

export async function workspace(db: OrgCtx, actor: string) {
  const orgRole = db.orgRole(actor);
  if (!orgRole) return DENIED;
  const org = await db.info();
  const projects = db.sql<{ id: string; name: string; protocol: string | null; role: string; blinded: number; restrict_by_site: number }>(
    "SELECT p.id, p.name, p.protocol, p.blinded, p.restrict_by_site, m.role FROM project_members m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ? ORDER BY p.name", actor);
  const sites = db.sql("SELECT s.id, s.project_id, s.site_number, s.institution_name FROM site_assignments a JOIN sites s ON s.id = a.site_id WHERE a.user_id = ? ORDER BY s.site_number", actor);
  const conversations = db.sql("SELECT id, project_id, title, status, status_reason, updated_at FROM conversations WHERE user_id = ? AND status != 'deleted' ORDER BY updated_at DESC LIMIT 20", actor);
  const drafts = db.sql<{ id: string; project_id: string; title: string; scope: string; version_id: string; meta: string | null; created_at: number }>(
    `SELECT d.id, d.project_id, d.title, d.scope, v.id AS version_id, v.meta, v.created_at FROM documents d JOIN versions v ON v.document_id = d.id
     WHERE d.kind = 'draft' AND d.created_by = ? ORDER BY v.created_at DESC LIMIT 20`, actor)
    .filter((d) => db.canRead(actor, d.version_id))
    .map(({ meta, ...d }) => ({ ...d, needsAttention: meta ? !!(JSON.parse(meta) as { assessment?: { needsAttention?: boolean } }).assessment?.needsAttention : null }));
  return { ok: true as const, org, orgRole, orgActions: (["org.members", "org.audit", "org.usage", "project.create", "unblinding.delegate", "knowledge.manage"] as OrgAction[]).filter((a) => orgAllows(orgRole, a)),
    projects: projects.map((p) => ({ ...p, actions: PROJECT_ACTIONS.filter((a) => projectAllows(p.role as ProjectRole, a)) })), sites, conversations, drafts };
}

/**
 * My Workspace / My Actions: across my projects, through the same record query and authorization as every other list (site restriction,
 * blinding, approved records only). `mine`: open actions, issues and milestones the CRA linked to me as owner (never a name match),
 * overdue first. `unlinked`: open actions and issues at my sites (or project-wide) with neither a member link nor an external owner, for
 * members who may link owners. `proposals`: record proposals awaiting my decision in my own conversations. Each list is capped and says so.
 */
export async function myWork(db: OrgCtx, actor: string) {
  if (!db.orgRole(actor)) return DENIED;
  const asOf = Records.asOfNow(db), soon = new Date(Date.parse(`${asOf}T00:00:00Z`) + 7 * 86400_000).toISOString().slice(0, 10);
  const CAP = 200;
  const projects = db.sql<{ id: string; name: string }>("SELECT p.id, p.name FROM project_members m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ? ORDER BY p.name", actor);
  const mine: Record<string, unknown>[] = [], unlinked: Record<string, unknown>[] = [], proposals: Record<string, unknown>[] = [];
  let truncated = false;
  const due = (d: unknown) => (typeof d === "string" ? d : null);
  for (const p of projects) {
    const project = { id: p.id, name: p.name };
    const w = Records.recordWhere(db, actor, p.id, { kinds: ["action", "issue", "milestone"], open: true, owner: actor });
    if (!w) continue;
    const rows = db.sql(`SELECT r.* FROM records r WHERE ${w.where.join(" AND ")} ORDER BY r.due_date IS NULL, r.due_date, r.id LIMIT ?`, ...w.args, CAP + 1);
    if (rows.length > CAP) truncated = true;
    for (const r of rows.slice(0, CAP)) {
      const d = due(r.due_date);
      mine.push({ project, ...Records.timelineRecord(db, r), date: d, when: !d ? "undated" : d < asOf ? "overdue" : d <= soon ? "soon" : "later" });
    }
    if (projectAllows(w.member.role, "record.approve")) {
      const sites = w.member.sites;
      const u = Records.recordWhere(db, actor, p.id, { kinds: ["action", "issue"], open: true, ...(sites.length ? { siteIds: sites, includeStudy: true } : {}) })!;
      u.where.push("r.owner_member IS NULL", "COALESCE(json_extract(r.content, '$.ownerExternal'), 0) = 0", "COALESCE(json_extract(r.content, '$.assignment'), '') <> 'proposed'");
      const urows = db.sql(`SELECT r.* FROM records r WHERE ${u.where.join(" AND ")} ORDER BY r.due_date IS NULL, r.due_date, r.id LIMIT ?`, ...u.args, CAP + 1);
      if (urows.length > CAP) truncated = true;
      for (const r of urows.slice(0, CAP)) unlinked.push({ project, ...Records.timelineRecord(db, r), date: due(r.due_date) });
    }
    const pr = Records.recordWhere(db, actor, p.id, { status: "proposed" })!;
    const prow = db.sql(`SELECT r.* FROM records r WHERE ${pr.where.join(" AND ")} ORDER BY r.proposed_at DESC LIMIT ?`, ...pr.args, CAP + 1);
    if (prow.length > CAP) truncated = true;
    for (const r of prow.slice(0, CAP)) proposals.push({ project, ...Records.timelineRecord(db, r), conversationId: String(r.conversation_id), proposedAt: Number(r.proposed_at) });
  }
  const rank = { overdue: 0, soon: 1, later: 2, undated: 3 } as Record<string, number>;
  mine.sort((a, b) => rank[String(a.when)]! - rank[String(b.when)]! || String(a.date ?? "").localeCompare(String(b.date ?? "")));
  // Q&A waiting on me or with new messages, across my projects (the thread's own state; no Action is created for it).
  const qa = await db.self.listQa(actor, null, { view: "inbox", limit: 50 });
  return { ok: true as const, asOf, mine, unlinked, proposals, truncated, questions: qa.ok ? qa.threads : [] };
}

export async function projectOverview(db: OrgCtx, actor: string, projectId: string) {
  const project = db.project(projectId);
  const me = project ? db.member(projectId, actor) : null;
  if (!project || !me) return NOT_FOUND;
  const team = db.sql("SELECT m.user_id, m.role, m.unblinded, m.unblinding_authority, o.name, o.email FROM project_members m JOIN members o ON o.user_id = m.user_id WHERE m.project_id = ? ORDER BY m.role", projectId);
  const sites = db.sql("SELECT id, institution_id, institution_name, site_number FROM sites WHERE project_id = ? ORDER BY site_number", projectId)
    .map((s) => ({ ...s, assigned: db.sql("SELECT user_id FROM site_assignments WHERE site_id = ?", s.id as string).map((r) => r.user_id) }));
  return { ok: true as const, project: { id: project.id, name: project.name, protocol: project.protocol, blinded: !!project.blinded, restrictBySite: !!project.restrict_by_site },
    me: { role: me.role, unblinded: me.unblinded, unblindingAuthority: me.authority, sites: me.sites, actions: PROJECT_ACTIONS.filter((a) => projectAllows(me.role, a)) },
    team, sites };
}
