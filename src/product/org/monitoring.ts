// Monitoring: visits from site visit milestones, report deadlines only from the project's own rules (working days, holiday calendars),
// recorded visit steps, the visit workspace within the reader's sites, and visit conversations.
import { VISIT_EVENTS, rulesProblem, visitDeadlines, type CalendarYear, type DeadlineContext, type MonitoringRules } from "../monitoring";
import { projectAllows, type ProjectRole } from "../permissions";
import { recordTitle, type AnyContent } from "../operational-records";
import { DENIED, NOT_FOUND, fail, id, type Row } from "./common";
import * as Records from "./records";
import type { RecordFilter } from "../organization";
import type { OrgCtx } from "./context";

// ---- Monitoring Intelligence (owner direction 2026-12-11): visits are approved site-level visit milestones; their workspace gathers what
// the reader may already see (site records, Q&A, notes, recordings, earlier visits, documents made for the visit) and the report deadlines
// computed from the project's own monitoring rules. Preparation, post-visit records and report drafting are ordinary conversations
// linked to the visit; drafts, reviews and approvals stay in the Document Workspace.

export function visitRow(db: OrgCtx, actor: string, milestoneId: string) {
  const r = db.one("SELECT * FROM records WHERE id = ? AND kind = 'milestone' AND status = 'approved' AND target_id IS NULL", milestoneId);
  if (!r || !Records.recordReadable(db, actor, r)) return null;
  const c = JSON.parse(String(r.content)) as Record<string, unknown>;
  if (c.level !== "site") return null;
  return { r, c };
}

export async function monitoringRules(db: OrgCtx, actor: string, projectId: string) {
  if (!db.member(projectId, actor)) return NOT_FOUND;
  const row = db.one<{ rules: string; set_by: string; set_at: number }>("SELECT rules, set_by, set_at FROM monitoring_rules WHERE project_id = ?", projectId);
  const rules = row ? rulesView(db, actor, JSON.parse(row.rules) as MonitoringRules) : null;
  return { ok: true as const, rules, setBy: row ? db.one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", row.set_by)?.name ?? null : null, setAt: row?.set_at ?? null };
}

/**
 * Every delivery of monitoring rules (current rules, overview, visit workspace, audit details) goes through here. The governing source's
 * name, location and quotation are issued only to a reader who can open that source now; a quotation stored without its source document
 * (before the closure F2 check) is unverified content and never issued. Rule values and the user's own note stay.
 */
export function rulesView(db: OrgCtx, actor: string, rules: MonitoringRules): MonitoringRules {
  if (!rules?.source) return rules;
  if (rules.source.versionId && !db.canRead(actor, rules.source.versionId)) return { ...rules, source: { documentName: "", versionId: null, location: "", quote: "", withheld: true } };
  if (!rules.source.versionId && rules.source.quote) return { ...rules, source: { ...rules.source, quote: "" } };
  return rules;
}

/** The organization's shared public-holiday calendars (country and year, with source and retrieval time). */
export async function holidayCalendars(db: OrgCtx, actor: string, country?: string | null) {
  if (!db.orgRole(actor)) return DENIED;
  const rows = db.sql<{ country: string; year: number; dates: string; source: string; retrieved_at: number }>(
    `SELECT country, year, dates, source, retrieved_at FROM holiday_calendars ${country ? "WHERE country = ?" : ""} ORDER BY country, year`, ...(country ? [country] : []));
  return { ok: true as const, calendars: rows.map((r) => ({ country: r.country, year: r.year, dates: JSON.parse(r.dates) as string[], source: r.source, retrievedAt: r.retrieved_at })) };
}

/** Stores one country-year calendar (loaded by the Worker from the public source); an organization owner, admin or a member who may approve records. */
export async function saveHolidayCalendar(db: OrgCtx, actor: string, c: CalendarYear) {
  const role = db.orgRole(actor);
  const approver = db.sql<{ role: string }>("SELECT role FROM project_members WHERE user_id = ?", actor).some((m) => projectAllows(m.role as ProjectRole, "record.approve"));
  if (!role || !(role === "owner" || role === "admin" || approver)) return DENIED;
  db.sql("INSERT INTO holiday_calendars (country, year, dates, source, retrieved_at, loaded_by) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(country, year) DO UPDATE SET dates = excluded.dates, source = excluded.source, retrieved_at = excluded.retrieved_at, loaded_by = excluded.loaded_by",
    c.country, c.year, JSON.stringify(c.dates), c.source, c.retrievedAt, actor);
  db.audit(actor, "calendar.load", null, `${c.country}-${c.year}`, { dates: c.dates.length, source: c.source });
  return { ok: true as const, country: c.country, year: c.year, dates: c.dates.length };
}

export function deadlineContext(db: OrgCtx, projectId: string, siteId: string | null): DeadlineContext {
  const row = db.one<{ rules: string; set_at: number }>("SELECT rules, set_at FROM monitoring_rules WHERE project_id = ?", projectId);
  const country = row ? (JSON.parse(row.rules) as MonitoringRules).calendar?.country ?? null : null;
  const calendars = country ? db.sql<{ country: string; year: number; dates: string; source: string; retrieved_at: number }>("SELECT * FROM holiday_calendars WHERE country = ?", country)
    .map((r) => ({ country: r.country, year: r.year, dates: JSON.parse(r.dates) as string[], source: r.source, retrievedAt: r.retrieved_at })) : [];
  return { calendars, siteId, rulesSetAt: row?.set_at ?? null };
}

/** The project's report deadlines, set by a member who may approve records, citing the governing document they come from. */
export async function setMonitoringRules(db: OrgCtx, actor: string, projectId: string, rules: MonitoringRules) {
  const a = db.requireProject(actor, projectId, "record.approve");
  if (!a) return NOT_FOUND;
  if (a === "denied") return DENIED;
  const p = rulesProblem(rules);
  if (p) return fail(400, p);
  // A pinned source must be a registered version of this project (or Company Knowledge) that the setter can open and that every member
  // who reads the rules could open: a quotation from a site-restricted, personal or blinded source is not published project-wide.
  // A quotation is document content: it needs its pinned, project-wide source (a null versionId is no bypass). A reference label without a
  // quotation (name, location) and the user's own note stay source-free (closure F2).
  if (rules.source && rules.source.quote?.trim() && !rules.source.versionId) return fail(400, "a source quotation needs its source document selected (or write your own wording as a note)");
  if (rules.source?.versionId) {
    const src = db.canRead(actor, rules.source.versionId);
    if (!src || (src.doc.scope !== "organization" && src.doc.project_id !== projectId)) return fail(400, "the cited source is not a document of this project that you can open");
    if (!Records.projectWide(db, projectId, rules.source.versionId)) return fail(409, "the cited source is not readable by every project member (site-restricted, personal or blinded): cite a project-wide document");
    rules = { ...rules, source: { ...rules.source, documentName: String(src.version.name) } };
  }
  const now = Date.now();
  db.storage.transactionSync(() => {
    db.sql("INSERT INTO monitoring_rules (project_id, rules, set_by, set_at) VALUES (?, ?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET rules = excluded.rules, set_by = excluded.set_by, set_at = excluded.set_at",
      projectId, JSON.stringify(rules), actor, now);
    db.sql("INSERT INTO monitoring_rules_history (project_id, rules, set_by, set_at) VALUES (?, ?, ?, ?)", projectId, JSON.stringify(rules), actor, now);
  });
  db.audit(actor, "monitoring.rules", projectId, projectId, rules);
  return { ok: true as const };
}

export function visitEvents(db: OrgCtx, milestoneId: string) {
  return db.sql<{ kind: string; date: string; note: string | null; by: string; at: number; basis: string | null }>("SELECT kind, date, note, by, at, basis FROM visit_events WHERE milestone_id = ? ORDER BY date, at", milestoneId)
    .map((e) => ({ kind: e.kind, date: e.date, note: e.note, by: db.one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", e.by)?.name ?? null, at: e.at,
      recordedAgainst: e.basis ? JSON.parse(e.basis) as { due: string; coverage: string } : null }));
}

export function visitSummary(db: OrgCtx, actor: string, r: Row, c: Record<string, unknown>, rules: MonitoringRules | null, asOf: string) {
  const events = visitEvents(db, String(r.id));
  const actual = typeof c.actualDate === "string" ? c.actualDate : null;
  const planned = (c.revisedPlannedDate as string | null) ?? (c.plannedDate as string | null) ?? null;
  return { ...Records.timelineRecord(db, r), date: actual ?? planned, actualDate: actual, plannedDate: (c.plannedDate as string | null) ?? null, revisedPlannedDate: (c.revisedPlannedDate as string | null) ?? null,
    phase: actual ? "after" : planned && planned < asOf ? "overdue_visit" : "upcoming", events,
    deadlines: visitDeadlines(actual, rules, events, asOf, deadlineContext(db, String(r.project_id), db.one<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ? LIMIT 1", String(r.id))?.site_id ?? null)),
    links: db.sql<{ purpose: string; n: number }>("SELECT purpose, COUNT(*) AS n FROM visit_links WHERE milestone_id = ? GROUP BY purpose", String(r.id)) };
}

/** Visits (site-level visit milestones the reader may see) around the as-of date, with their report deadlines. */
export async function monitoringOverview(db: OrgCtx, actor: string, projectId: string, f: { siteIds?: string[]; from?: string | null; to?: string | null } = {}) {
  const w = Records.recordWhere(db, actor, projectId, { kinds: ["milestone"], siteIds: f.siteIds });
  if (!w) return NOT_FOUND;
  w.where.push("json_extract(r.content, '$.level') = 'site'", "(json_extract(r.content, '$.visitType') IN ('SIV', 'MV', 'COV') OR json_extract(r.content, '$.category') = 'site_visit')",
    "json_extract(r.content, '$.state') <> 'cancelled'");
  const asOf = Records.asOfNow(db), rules = (await db.self.monitoringRules(actor, projectId) as { rules?: MonitoringRules | null }).rules ?? null;
  const rows = db.sql(`SELECT r.* FROM records r WHERE ${w.where.join(" AND ")} ORDER BY COALESCE(json_extract(r.content, '$.actualDate'), json_extract(r.content, '$.revisedPlannedDate'), json_extract(r.content, '$.plannedDate')) LIMIT 300`, ...w.args);
  const visits = rows.map((r) => visitSummary(db, actor, r, JSON.parse(String(r.content)) as Record<string, unknown>, rules, asOf))
    .filter((v) => (!f.from || !v.date || v.date >= f.from) && (!f.to || !v.date || v.date <= f.to));
  return { ok: true as const, asOf, rules, visits, truncated: rows.length >= 300 };
}

/** One visit's workspace: the visit, its site's open work and communications, Q&A, notes, recordings, earlier visits and its own documents. */
export async function visitWorkspace(db: OrgCtx, actor: string, milestoneId: string) {
  const v = visitRow(db, actor, milestoneId);
  if (!v) return NOT_FOUND;
  const projectId = String(v.r.project_id);
  const siteIds = db.sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", milestoneId).map((s) => s.site_id);
  const asOf = Records.asOfNow(db), rules = (await db.self.monitoringRules(actor, projectId) as { rules?: MonitoringRules | null }).rules ?? null;
  const brief = (r: Row) => Records.timelineRecord(db, r);
  const q = (f: RecordFilter, extra = "", limit = 30) => {
    const w = Records.recordWhere(db, actor, projectId, { ...f, siteIds, includeStudy: f.includeStudy })!;
    return db.sql(`SELECT r.* FROM records r WHERE ${w.where.join(" AND ")} ${extra} LIMIT ?`, ...w.args, limit);
  };
  const open = q({ kinds: ["issue", "action"], open: true, includeStudy: true }, "ORDER BY r.due_date IS NULL, r.due_date", 60).map(brief);
  const contacts = q({ kinds: ["contact_log"] }, "ORDER BY r.contact_date DESC", 10).map(brief);
  const decisions = q({ kinds: ["decision"] }, "ORDER BY r.updated_at DESC", 10).map(brief);
  const visits = q({ kinds: ["milestone"] }, "AND json_extract(r.content, '$.level') = 'site' ORDER BY COALESCE(json_extract(r.content, '$.actualDate'), json_extract(r.content, '$.revisedPlannedDate'), json_extract(r.content, '$.plannedDate'))", 30)
    .map((r) => visitSummary(db, actor, r, JSON.parse(String(r.content)) as Record<string, unknown>, rules, asOf));
  // Published Q&A for this site or project-wide (no site association applies to every site).
  const qaAll = await db.self.listQa(actor, projectId, { view: "published", limit: 50 });
  const qa = qaAll.ok ? { ok: true as const, threads: qaAll.threads.filter((t) => !t.sites.length || t.sites.some((x) => siteIds.includes(x.id)) || (t.site && siteIds.includes(t.site.id))).slice(0, 10) } : qaAll;
  const notes = await db.self.listNotes(actor, { projectId, scopes: ["project", "site"], siteIds, limit: 10 });
  const recordings = await db.self.listRecordings(actor, projectId, { siteIds, limit: 10 });
  // Documents made for this visit: drafts produced in the visit's conversations (latest version, its newest formal review).
  const conversations = db.sql<{ conversation_id: string; purpose: string; created_at: number }>("SELECT conversation_id, purpose, created_at FROM visit_links WHERE milestone_id = ? ORDER BY created_at", milestoneId);
  const documents = [];
  for (const c of conversations) {
    for (const d of db.sql<{ id: string; title: string; created_at: number }>("SELECT DISTINCT d.id, d.title, d.created_at FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.conversation_id = ? AND d.kind = 'draft'", c.conversation_id)) {
      const latest = db.one<{ id: string; seq: number; name: string }>("SELECT id, seq, name FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", d.id)!;
      if (!db.canRead(actor, latest.id)) continue;
      const review = db.one<{ status: string; decided_at: number | null; created_at: number }>("SELECT status, decided_at, created_at FROM review_requests WHERE version_id = ? ORDER BY created_at DESC LIMIT 1", latest.id);
      documents.push({ documentId: d.id, title: d.title, versionId: latest.id, seq: latest.seq, name: latest.name, purpose: c.purpose, review: review ? { status: review.status, requestedAt: review.created_at, decidedAt: review.decided_at } : null });
    }
  }
  const mine = new Set(db.sql<{ id: string }>("SELECT id FROM conversations WHERE user_id = ? AND status != 'deleted'", actor).map((x) => x.id));
  return { ok: true as const, asOf, rules, visit: { ...visitSummary(db, actor, v.r, v.c, rules, asOf), sites: siteIds.map((id) => ({ id, label: db.siteLabel(id) })) },
    open, contacts, decisions, visits: visits.filter((x) => x.id !== milestoneId), qa: qa.ok ? qa.threads : [], notes: notes.ok ? notes.notes : [], recordings: recordings.ok ? recordings.recordings : [],
    documents, conversations: conversations.filter((c) => mine.has(c.conversation_id)).map((c) => ({ conversationId: c.conversation_id, purpose: c.purpose, createdAt: c.created_at })) };
}

/** Context for a visit conversation: what the Worker puts in its first request (registry facts, no document content). */
export async function visitContext(db: OrgCtx, actor: string, milestoneId: string) {
  const v = visitRow(db, actor, milestoneId);
  if (!v) return NOT_FOUND;
  const projectId = String(v.r.project_id), siteIds = db.sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", milestoneId).map((s) => s.site_id);
  const rules = (await db.self.monitoringRules(actor, projectId) as { rules?: MonitoringRules | null }).rules ?? null;
  return { ok: true as const, projectId, title: recordTitle("milestone", v.c as unknown as AnyContent), visitType: (v.c.visitType as string | null) ?? null, plannedDate: (v.c.plannedDate as string | null) ?? null,
    revisedPlannedDate: (v.c.revisedPlannedDate as string | null) ?? null, actualDate: (v.c.actualDate as string | null) ?? null, sites: siteIds.map((id) => db.siteLabel(id) ?? id), siteIds,
    rules, deadlines: visitDeadlines((v.c.actualDate as string | null) ?? null, rules, visitEvents(db, milestoneId), Records.asOfNow(db), deadlineContext(db, projectId, siteIds[0] ?? null)) };
}

export async function linkVisitConversation(db: OrgCtx, actor: string, milestoneId: string, conversationId: string, purpose: string) {
  if (!visitRow(db, actor, milestoneId)) return NOT_FOUND;
  const c = db.one<{ user_id: string }>("SELECT user_id FROM conversations WHERE id = ?", conversationId);
  if (!c || c.user_id !== actor) return NOT_FOUND;
  db.sql("INSERT OR IGNORE INTO visit_links (milestone_id, conversation_id, purpose, created_by, created_at) VALUES (?, ?, ?, ?, ?)", milestoneId, conversationId, purpose, actor, Date.now());
  return { ok: true as const };
}

/** A dated step the CRA records for the visit (report submitted, approved, follow-up letter sent). Not a clinical record; editable by adding. */
export async function addVisitEvent(db: OrgCtx, actor: string, milestoneId: string, x: { kind: string; date: string; note?: string | null }) {
  const v = visitRow(db, actor, milestoneId);
  if (!v) return NOT_FOUND;
  if (!projectAllows(db.member(String(v.r.project_id), actor)?.role, "assistant.use")) return DENIED;
  if (!(VISIT_EVENTS as readonly string[]).includes(x.kind) || !/^\d{4}-\d{2}-\d{2}$/.test(x.date)) return fail(400, "an event kind and a date (YYYY-MM-DD) are required");
  if (x.date > Records.asOfNow(db)) return fail(400, "a recorded step cannot be later than today");
  // The deadline and calendar basis in force when the step is recorded stay with it (rules and calendars may change later).
  const ctx = await db.self.visitContext(actor, milestoneId);
  const step = { report_submitted: "report_draft", report_approved: "report_final", followup_sent: "followup_letter" }[x.kind as string];
  const due = ctx.ok && "deadlines" in ctx ? ctx.deadlines.find((d) => d.step === step) ?? null : null;
  db.sql("INSERT INTO visit_events (milestone_id, kind, date, note, by, at, basis) VALUES (?, ?, ?, ?, ?, ?, ?)", milestoneId, x.kind, x.date, (x.note ?? "").slice(0, 300) || null, actor, Date.now(),
    due ? JSON.stringify({ due: due.due, coverage: due.coverage, basis: due.basis }) : null);
  db.audit(actor, "visit.event", String(v.r.project_id), milestoneId, x);
  return { ok: true as const };
}
