// The project Timeline and the Project Workbook data: what the reader may see across records, visits and Q&A, complete or refused as too
// large (an export is never silently truncated), and the export audit entry.
import { SITE_LIMITED } from "../permissions";
import { NOT_FOUND, id, seoulDate, type Row } from "./common";
import { type OrganizationStore } from "../organization";
import { type TimelineFilter } from "../organization";
import * as Records from "./records";
import type { OrgCtx } from "./context";

/** Project Workbook datasets (record kinds plus visits and Q&A) and their bounds: beyond a bound an export is refused, never truncated. */
export type ExportDataset = "contact_log" | "issue" | "action" | "decision" | "milestone" | "visits" | "qa";
export const EXPORT_RECORD_LIMIT = 5000, EXPORT_QA_LIMIT = 2000;
export const inRange = (d: string, from?: string | null, to?: string | null) => (!from || d >= from) && (!to || d <= to);

/**
 * The Project Workbook's data (deterministic export, 2026-12-11; complete-or-refused since the 2026-12-12 review): the approved records,
 * visits and Q&A threads the exporting user may read, through the same readers as the screens (#queryRecords, monitoringOverview, listQa),
 * so site access and blinding apply unchanged. Only the requested datasets are read (one CSV sheet reads only its own); optional site and
 * date filters narrow it. An export is never truncated: when a dataset exceeds its bound (records 5000, Q&A 2000) the request is refused
 * with 413 and how to narrow it. The caller records the export (recordExport) only after the file is built.
 */
export async function projectExportData(db: OrgCtx, actor: string, projectId: string, f: { datasets: ExportDataset[]; siteIds?: string[]; from?: string | null; to?: string | null }) {
  const project = db.project(projectId);
  const me = db.one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", actor);
  if (!project || !me) return NOT_FOUND;
  const want = new Set(f.datasets);
  const tooLarge = (what: string, limit: number) => ({ ok: false as const, status: 413 as const,
    error: `${what}이(가) ${limit.toLocaleString("en-US")}건을 넘어 한 번에 내보낼 수 없습니다. 기간이나 기관을 나눠 내보내세요.`, reason: "export_too_large" });
  const rows: Row[] = [];
  for (const kind of ["contact_log", "issue", "action", "decision", "milestone"] as const) {
    if (!want.has(kind)) continue;
    let cursor: { date: string; id: string } | undefined;
    do {
      const q = Records.queryRecords(db, actor, projectId, { kinds: [kind], status: "approved", limit: 100, cursor, siteIds: f.siteIds?.length ? f.siteIds : undefined,
        includeStudy: !!f.siteIds?.length, from: f.from ?? undefined, to: f.to ?? undefined });
      if (!q) return NOT_FOUND;
      rows.push(...q.rows);
      if (rows.length > EXPORT_RECORD_LIMIT) return tooLarge("승인된 기록", EXPORT_RECORD_LIMIT);
      cursor = q.next ?? undefined;
    } while (cursor);
  }
  const records = rows.map((r) => exportRecord(db, r));
  let visits: Extract<Awaited<ReturnType<OrganizationStore["monitoringOverview"]>>, { ok: true }>["visits"] = [];
  if (want.has("visits")) {
    const mon = await db.self.monitoringOverview(actor, projectId, { siteIds: f.siteIds, from: f.from ?? null, to: f.to ?? null });
    if (!mon.ok) return mon;
    if (mon.truncated) return tooLarge("방문", mon.visits.length);
    visits = mon.visits;
  }
  const who = (u: unknown) => { const m = u ? db.one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", String(u)) : null; return m ? m.name ?? m.email : null; };
  const qa = [];
  if (want.has("qa")) {
    let qaCursor: { at: number; id: string } | null = null;
    do {
      const r = await db.self.listQa(actor, projectId, { view: "all", limit: 100, cursor: qaCursor, siteIds: f.siteIds?.length ? f.siteIds : undefined });
      if (!r.ok) return r;
      for (const t of r.threads) {
        const row = db.one("SELECT * FROM qa_threads WHERE id = ?", t.id)!;
        const day = (row.question_date as string | null) ?? null;
        if ((f.from || f.to) && !inRange(day ?? seoulDate(t.createdAt), f.from, f.to)) continue;
        const post = row.confirmed_post_id ? db.one("SELECT * FROM qa_posts WHERE id = ?", String(row.confirmed_post_id)) : undefined;
        qa.push({ id: t.id, title: t.title, question: String(row.question), status: t.status, sites: t.sites, category: t.category, createdAt: t.createdAt, questionDate: day,
          questioner: (row.questioner as string | null) ?? who(row.created_by), answer: post ? String(post.body) : null,
          answerer: post ? ((post.on_behalf as string | null) ?? who(post.author_id)) : null, answeredAt: post ? Number(post.created_at) : null,
          confirmation: t.confirmation, authority: t.authority, visibility: t.visibility, applicability: t.applicability });
      }
      if (qa.length > EXPORT_QA_LIMIT) return tooLarge("Q&A", EXPORT_QA_LIMIT);
      qaCursor = r.next;
    } while (qaCursor);
  }
  return { ok: true as const, data: { project: { name: project.name, protocol: project.protocol }, asOf: Records.asOfNow(db), exportedBy: me.name ?? me.email, exportedAt: Date.now(),
    records, visits, qa, filters: { siteIds: f.siteIds ?? [], sites: (f.siteIds ?? []).map((id) => db.siteLabel(id)), from: f.from ?? null, to: f.to ?? null } } };
}

/** The audit of a delivered export (project.export), recorded by the route after the file was built. */
export async function recordExport(db: OrgCtx, actor: string, projectId: string, detail: Record<string, unknown>) {
  if (!db.member(projectId, actor)) return NOT_FOUND;
  db.audit(actor, "project.export", projectId, null, detail);
  return { ok: true as const };
}

/** The fields of an approved record the workbook uses (no evidence, sources or links: the export is a log, not a proof). */
export function exportRecord(db: OrgCtx, r: Row) {
  const content = JSON.parse(String(r.content)) as Record<string, unknown>;
  const m = (u: unknown) => (u ? db.one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", String(u)) : null);
  const owner = m(content.ownerMember), by = m(r.decided_by);
  return { id: String(r.id), kind: String(r.kind), state: (r.state as string | null) ?? null, revision: Number(r.revision ?? 1), content,
    sites: db.sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", String(r.id)).map((x) => ({ id: x.site_id, label: db.siteLabel(x.site_id) })),
    approvedBy: by ? by.name ?? by.email : null, decidedAt: (r.decided_at as number | null) ?? null, ownerName: owner ? owner.name ?? owner.email : null };
}

/**
 * The Timeline: dated facets of approved records (record_dates) and shared document events (a version registered; a formal review
 * approved), newest first or oldest first, one page per call with a cursor. Records go through #recordWhere (the reader's site and
 * blinding); document events cover project and site documents only (never personal uploads, unshared drafts or company knowledge) and
 * each is checked with #canRead. System timestamps are placed on the Korean calendar day. Owner and state filters select records only.
 */
export async function timeline(db: OrgCtx, actor: string, projectId: string, f: TimelineFilter) {
  const recordKinds = (f.types ?? []).filter((t) => t !== "document");
  const wantDocs = (!f.types?.length || f.types.includes("document")) && !f.owner && !f.states?.length;
  const wantRecords = !f.types?.length || recordKinds.length > 0;
  const w = Records.recordWhere(db, actor, projectId, { kinds: recordKinds, states: f.states, owner: f.owner, siteIds: f.siteIds, includeStudy: f.includeStudy });
  if (!w) return NOT_FOUND;
  const limit = Math.max(1, Math.min(f.limit ?? 50, 200)), desc = f.order !== "asc", cmp = desc ? "<" : ">", dir = desc ? "DESC" : "ASC";
  type Entry = { date: string; key: string; type: "record" | "document"; [k: string]: unknown };
  const out: Entry[] = [];
  // Each stream reads limit+1 rows; a truncated stream's last row read is its horizon. The page never extends past the earliest horizon,
  // so rows a stream did not read (or rows dropped as unreadable) can never be skipped by the next cursor (pre-release review, 2026-12-11).
  const order = (a: { date: string; key: string }, b: { date: string; key: string }) => (a.date === b.date ? (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) : a.date < b.date ? -1 : 1) * (desc ? -1 : 1);
  let horizon: { date: string; key: string } | null = null;
  const mark = (h: { date: string; key: string }) => { if (!horizon || order(h, horizon) < 0) horizon = h; };
  const range = (col: string, where: string[], args: SqlStorageValue[]) => {
    if (f.from) { where.push(`${col} >= ?`); args.push(f.from); }
    if (f.to) { where.push(`${col} <= ?`); args.push(f.to); }
  };
  if (wantRecords) {
    const where = [...w.where], args = [...w.args];
    range("d.date", where, args);
    if (f.cursor) { where.push(`(d.date, r.id || ':' || d.date_kind) ${cmp} (?, ?)`); args.push(f.cursor.date, f.cursor.key); }
    const rows = db.sql(`SELECT r.*, d.date_kind AS tl_kind, d.date AS tl_date FROM record_dates d JOIN records r ON r.id = d.record_id WHERE ${where.join(" AND ")}
      ORDER BY d.date ${dir}, r.id || ':' || d.date_kind ${dir} LIMIT ?`, ...args, limit + 1);
    if (rows.length > limit) mark({ date: String(rows[limit - 1]!.tl_date), key: `${rows[limit - 1]!.id}:${rows[limit - 1]!.tl_kind}` });
    for (const r of rows.slice(0, limit)) out.push({ date: String(r.tl_date), key: `${r.id}:${r.tl_kind}`, type: "record", dateKind: String(r.tl_kind), record: Records.timelineRecord(db, r) });
  }
  if (wantDocs) {
    const docWhere = (alias: string) => {
      const where = [`${alias}.project_id = ?`, `${alias}.scope IN ('project', 'site')`], args: SqlStorageValue[] = [projectId];
      if (!w.member.unblinded) where.push(`${alias}.blinded = 0`);
      if (w.project.restrict_by_site && SITE_LIMITED.includes(w.member.role)) {
        where.push(`(${alias}.scope = 'project' OR ${alias}.site_id IN (${w.member.sites.map(() => "?").join(",") || "NULL"}))`); args.push(...w.member.sites);
      }
      if (f.siteIds?.length) {
        where.push(`(${alias}.site_id IN (${f.siteIds.map(() => "?").join(",")})${f.includeStudy ? ` OR ${alias}.scope = 'project'` : ""})`); args.push(...f.siteIds);
      }
      return { where, args };
    };
    const streams: [string, string, string][] = [
      ["registered", "v.created_at", `SELECT v.id AS vid, v.name, v.seq, v.created_at AS at, d.id AS doc_id, d.title, d.site_id, 'reg:' || v.id AS k FROM versions v JOIN documents d ON d.id = v.document_id`],
      ["reviewed", "q.decided_at", `SELECT v.id AS vid, v.name, v.seq, q.decided_at AS at, d.id AS doc_id, d.title, d.site_id, 'rev:' || q.id AS k FROM review_requests q JOIN versions v ON v.id = q.version_id JOIN documents d ON d.id = v.document_id`]
    ];
    for (const [event, at, select] of streams) {
      const { where, args } = docWhere("d");
      if (event === "reviewed") where.push("q.status = 'approved' AND q.decided_at IS NOT NULL");
      const day = `date(${at} / 1000 + 32400, 'unixepoch')`;
      range(day, where, args);
      if (f.cursor) { where.push(`(${day}, ${event === "reviewed" ? "'rev:' || q.id" : "'reg:' || v.id"}) ${cmp} (?, ?)`); args.push(f.cursor.date, f.cursor.key); }
      const rows = db.sql(`${select} WHERE ${where.join(" AND ")} ORDER BY ${day} ${dir}, k ${dir} LIMIT ?`, ...args, limit + 1);
      if (rows.length > limit) mark({ date: seoulDate(Number(rows[limit - 1]!.at)), key: String(rows[limit - 1]!.k) });
      for (const x of rows.slice(0, limit)) {
        if (!db.canRead(actor, String(x.vid))) continue;
        out.push({ date: seoulDate(Number(x.at)), key: String(x.k), type: "document", event, at: Number(x.at),
          document: { id: String(x.doc_id), title: String(x.title), versionId: String(x.vid), name: String(x.name), seq: Number(x.seq), site: x.site_id ? db.siteLabel(String(x.site_id)) : null } });
      }
    }
  }
  out.sort(order);
  const h = horizon as { date: string; key: string } | null;
  const within = h ? out.filter((e) => order(e, h) <= 0) : out;
  const page = within.slice(0, limit), last = page.at(-1);
  const next = within.length > limit && last ? { date: last.date, key: last.key } : h ? { date: h.date, key: h.key } : null;
  return { ok: true as const, entries: page, next };
}

/**
 * The project overview: per site (and study level), the open issues, open actions and overdue actions and milestones the reader may see,
 * plus every milestone (planned, revised and actual dates) for the overview and the site comparison. `today` is the Korean calendar day.
 */
export async function timelineSummary(db: OrgCtx, actor: string, projectId: string, f: { siteIds?: string[] } = {}) {
  const today = Records.asOfNow(db);
  const w = Records.recordWhere(db, actor, projectId, { kinds: ["issue", "action", "milestone"], open: true });
  if (!w) return NOT_FOUND;
  const counts = db.sql<{ site_id: string | null; kind: string; n: number; overdue: number }>(`SELECT x.site_id AS site_id, r.kind AS kind, COUNT(*) AS n,
    SUM(CASE WHEN r.due_date IS NOT NULL AND r.due_date < ? THEN 1 ELSE 0 END) AS overdue FROM records r LEFT JOIN record_sites x ON x.record_id = r.id
    WHERE ${w.where.join(" AND ")} GROUP BY x.site_id, r.kind`, today, ...w.args);
  const m = Records.recordWhere(db, actor, projectId, { kinds: ["milestone"], siteIds: f.siteIds, includeStudy: true })!;
  const milestones = db.sql(`SELECT r.* FROM records r WHERE ${m.where.join(" AND ")} ORDER BY COALESCE(r.contact_date, '') ASC, r.id LIMIT 500`, ...m.args).map((r) => Records.timelineRecord(db, r));
  const sites = db.sql<{ id: string; site_number: string; institution_name: string }>("SELECT id, site_number, institution_name FROM sites WHERE project_id = ? ORDER BY site_number", projectId)
    .map((x) => ({ id: x.id, label: `${x.site_number} ${x.institution_name}` }));
  return { ok: true as const, today, sites, counts: counts.map((x) => ({ siteId: x.site_id, kind: x.kind, open: Number(x.n), overdue: Number(x.overdue) })), milestones };
}
