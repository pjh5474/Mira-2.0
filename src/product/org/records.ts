// Communication and operational records: proposal from a conversation, the CRA's decision, ownership, listing and the record views.
// Readability follows the record's sources (a record is never wider than what it rests on).
import { projectAllows, promotionScope, scopeReadable, SITE_LIMITED, type DocScope } from "../permissions";
import { isoDate, type RecordEvidence } from "../communication-record";
import { INACTIVE_STATES, TRACKABLE_ITEMS, futureActualDates, itemDigest, linkedIssue, mapRefs, ownable, parseRecord, recordColumns, recordDates, recordRefs, recordTitle, trackedItems, verifiedProblem, type AnyContent, type MilestoneContent, type OperationalContent } from "../operational-records";
import type { ContactLogContent } from "../communication-record";
import { DENIED, NOT_FOUND, fail, id, seoulDate, type Row } from "./common";
import { type RecordFilter } from "../organization";
import { type OwnerChoice } from "../organization";
import type { OrgCtx } from "./context";

// ---- Operational Records: Contact Log (schema 10) ----------------------------------------------------------------------------------
// Proposed by Think in its owner's private conversation (proposeRecord, through the agent with the conversation's own authorization);
// visible only to that owner until the owner approves it (record.approve). Approved records are shared project knowledge: read by any
// project member whose site assignment and blinding admit the record's ACCESS scope, and found by Think in that member's other
// conversations (agentRecords). Raw conversation history is never shared: only the approved record and its cited registry versions.
// Retrieval is a filtered, authorization-aware SQL query with cursor pagination (multicenter projects); nothing loads a whole project.

/** A record's copy of a cited evidence record; `record` when it was borrowed from an approved record (rec-<id>:ev-NNNN). */
export type StoredEvidence = RecordEvidence & { record?: string };
export type RecordSource = { versionId: string; recordId?: string; name: string; visibility: "personal" | "project" | "site" | "company"; siteId: string | null; site: string | null; blinded: boolean; taskUpload: boolean };

/** The recording titles behind audio versions (display only; access is decided by the caller). */
export function recordingTitle(db: OrgCtx, versionId: string) { return db.one<{ title: string }>("SELECT title FROM recordings WHERE version_id = ?", versionId)?.title ?? null; }

/** Visibility of each distinct cited version, plus each borrowed record (its own access scope and blinding, which the CRA may have narrowed). */
export function recordSources(db: OrgCtx, evidence: StoredEvidence[]): RecordSource[] {
  const out: RecordSource[] = [];
  for (const versionId of [...new Set(evidence.map((e) => e.versionId))]) {
    const r = db.one<{ name: string; scope: string; site_id: string | null; blinded: number; kind: string }>(
      "SELECT v.name, d.scope, d.site_id, d.blinded, d.kind FROM versions v JOIN documents d ON d.id = v.document_id WHERE v.id = ?", versionId);
    if (!r) continue;
    out.push({ versionId, name: r.name, visibility: r.scope === "user" ? "personal" : r.scope === "site" ? "site" : r.scope === "organization" ? "company" : "project",
      siteId: r.site_id, site: r.site_id ? db.siteLabel(r.site_id) : null, blinded: !!r.blinded, taskUpload: r.scope === "user" && r.kind !== "draft" });
  }
  for (const recordId of [...new Set(evidence.map((e) => e.record).filter((x): x is string => !!x))]) {
    const r = db.one("SELECT kind, scope, site_id, blinded, content FROM records WHERE id = ?", recordId);
    if (!r) continue;
    out.push({ versionId: "", recordId, name: recordTitle(String(r.kind), JSON.parse(String(r.content))), visibility: r.scope === "site" ? "site" : "project",
      siteId: (r.site_id as string | null) ?? null, site: r.site_id ? db.siteLabel(String(r.site_id)) : null, blinded: !!r.blinded, taskUpload: false });
  }
  return out;
}

/**
 * Whether the CRA changed what Think proposed for the CURRENT revision: compared with the proposal that produced it (the latest applied
 * update, else the record's own proposal). Owner links are the CRA's by design and do not count as an edit of the content.
 */
export function edited(db: OrgCtx, r: Row) {
  const strip = (j: unknown) => { const c = JSON.parse(String(j)) as Record<string, unknown>; delete c.ownerMember; delete c.ownerExternal; return JSON.stringify(c); };
  const src = r.status === "approved" ? db.one("SELECT proposed_content FROM records WHERE target_id = ? AND status = 'applied' ORDER BY decided_at DESC LIMIT 1", String(r.id)) : undefined;
  return strip(r.content) !== strip((src ?? r).proposed_content);
}

/** True when every member of the project who may read documents can read this version (and everything it was derived from). */
export function projectWide(db: OrgCtx, projectId: string, versionId: string, depth = 0): boolean {
  if (depth > 8) return false;
  const v = db.one<{ scope: string; project_id: string | null; blinded: number; derived_from: string }>(
    "SELECT d.scope, d.project_id, d.blinded, v.derived_from FROM versions v JOIN documents d ON d.id = v.document_id WHERE v.id = ?", versionId);
  if (!v) return false;
  if (v.scope === "organization") return true;
  const restricted = !!db.project(projectId)?.restrict_by_site;
  if (v.project_id !== projectId || v.blinded || v.scope === "user" || (v.scope === "site" && restricted)) return false;
  return (JSON.parse(v.derived_from || "[]") as string[]).every((parent) => projectWide(db, projectId, parent, depth + 1));
}

/**
 * The widest ACCESS scope the record's sources allow (null: they span sites). A personal source (task upload or private draft) never
 * lifts the constraint: its own site and the scopes of everything it was derived from still count, so acknowledging a private source can
 * narrow the record but never widen it past a restricted source (pre-release review, 2026-12-11).
 */
export function accessConstraint(db: OrgCtx, sources: RecordSource[]): DocScope | null {
  const scopes: DocScope[] = [];
  const seen = new Set<string>();
  const walk = (versionId: string, depth: number) => {
    if (seen.has(versionId) || depth > 16) return;
    seen.add(versionId);
    const v = db.one<{ scope: string; site_id: string | null; derived_from: string }>(
      "SELECT d.scope, d.site_id, v.derived_from FROM versions v JOIN documents d ON d.id = v.document_id WHERE v.id = ?", versionId);
    if (!v) return;
    if (v.scope === "site") scopes.push({ kind: "site", siteId: v.site_id ?? "" });
    else if (v.scope === "project") scopes.push({ kind: "project" });
    else if (v.scope === "user") {
      if (v.site_id) scopes.push({ kind: "site", siteId: v.site_id });
      for (const parent of JSON.parse(v.derived_from || "[]") as string[]) walk(parent, depth + 1);
    }
  };
  for (const s of sources) {
    if (s.recordId) scopes.push(s.visibility === "site" ? { kind: "site", siteId: s.siteId ?? "" } : { kind: "project" });
    else walk(s.versionId, 0);
  }
  return promotionScope(scopes);
}

/** The scope offered by default: the constraint, except that a private source leaves a project-wide choice to the CRA. */
export function scopeSuggestion(db: OrgCtx, sources: RecordSource[]): DocScope | null {
  const c = accessConstraint(db, sources);
  return c?.kind === "site" || !sources.some((s) => s.visibility === "personal") ? c : null;
}

/**
 * Site associations suggested for the CRA: `selected` (preselected) are the sites the record is materially about and the sites of the
 * cited sources; `candidates` are sites only mentioned in passing or of uncertain relevance, offered unticked. Neither changes access.
 */
export function siteSuggestions(db: OrgCtx, projectId: string, content: { sites?: string[]; mentionedSites?: string[] }, sources: RecordSource[]) {
  const sites = db.sql<{ id: string; site_number: string; institution_name: string }>("SELECT id, site_number, institution_name FROM sites WHERE project_id = ?", projectId);
  const match = (names: string[] | undefined) => {
    const out = new Set<string>();
    for (const n of (names ?? []).map((x) => x.toLowerCase())) {
      for (const s of sites) if (n.includes(s.institution_name.toLowerCase()) || new RegExp(`(^|[^0-9])0*${Number(s.site_number) || s.site_number}([^0-9]|$)`).test(n)) out.add(s.id);
    }
    return out;
  };
  const selected = match(content.sites);
  for (const s of sources) if (s.siteId && sites.some((x) => x.id === s.siteId)) selected.add(s.siteId);
  return { selected: [...selected], candidates: [...match(content.mentionedSites)].filter((x) => !selected.has(x)) };
}

/**
 * A citation borrowed from an approved record (`rec-<id>:ev-NNNN`): the record (or the applied update proposal that added it, whose
 * record is its target) must be approved and readable by the actor; the cited version must be readable too.
 */
export function borrow(db: OrgCtx, actor: string, ref: string): StoredEvidence | null {
  const [rid, ev] = ref.split(":");
  const row = db.one("SELECT * FROM records WHERE id = ?", rid ?? "");
  if (!row) return null;
  const owner = row.target_id && row.status === "applied" ? db.one("SELECT * FROM records WHERE id = ?", String(row.target_id)) : row;
  if (!owner || owner.status !== "approved" || owner.target_id || !recordReadable(db, actor, owner)) return null;
  const e = (JSON.parse(String(row.evidence)) as StoredEvidence[]).find((x) => x.reference === ev || x.reference === ref);
  if (!e || !db.canRead(actor, e.versionId)) return null;
  return { ...e, reference: ref, record: String(owner.id) };
}

/** Approved open records of the same kind whose titles share most words with this one (advisory: shown to Think and on the card). */
export function similarRecords(db: OrgCtx, actor: string, projectId: string, kind: string, title: string, exclude: string) {
  if (kind === "contact_log") return [];
  const words = [...new Set(title.toLowerCase().split(/[\s,.;:()[\]{}"'“”‘’/·\-]+/).filter((w) => w.length > 1))];
  if (!words.length) return [];
  const q = queryRecords(db, actor, projectId, { kinds: [kind], open: true, limit: 100 });
  return (q?.rows ?? []).filter((r) => r.id !== exclude).map((r) => ({ r, score: words.filter((w) => String(r.search_text).includes(w)).length / words.length }))
    .filter((x) => x.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, 3)
    .map(({ r }) => ({ id: String(r.id), title: recordTitle(kind, JSON.parse(String(r.content))), state: (r.state as string | null) ?? null, date: (r.contact_date as string | null) ?? null }));
}

export function recordBrief(db: OrgCtx, actor: string, x: Row | null | undefined) {
  return x && (x.status === "approved" ? recordReadable(db, actor, x) : x.proposed_by === actor)
    ? { id: String(x.id), kind: String(x.kind), title: recordTitle(String(x.kind), JSON.parse(String(x.content))), status: String(x.status), state: (x.state as string | null) ?? null } : null;
}

export function recordLinks(db: OrgCtx, actor: string, r: Row, kind: string, content: AnyContent, evidence: StoredEvidence[]) {
  if (r.status !== "approved") return null;
  const row = (id: string) => db.one("SELECT * FROM records WHERE id = ?", id);
  const brief = (x: Row | null | undefined) => recordBrief(db, actor, x);
  const related = (relation: string) => db.sql("SELECT r.* FROM record_links l JOIN records r ON r.id = l.record_id WHERE l.linked_id = ? AND l.relation = ? AND r.status = 'approved' LIMIT 50", String(r.id), relation)
    .map(brief).filter((x) => x !== null);
  const issueId = linkedIssue(kind, content);
  // Contact Log items -> the tracked records that follow them up (only those this reader may open), with their CURRENT state.
  const items = new Map<number, NonNullable<ReturnType<typeof brief>>[]>();
  if (kind === "contact_log") {
    for (const x of db.sql("SELECT l.item AS tl_item, r.* FROM record_items l JOIN records r ON r.id = l.record_id WHERE l.log_id = ? AND r.status = 'approved' LIMIT 200", String(r.id))) {
      const b = brief(x);
      if (b) items.set(Number(x.tl_item), [...(items.get(Number(x.tl_item)) ?? []), b]);
    }
  }
  const linkedRecords = [...new Map([...items.values()].flat().map((b) => [b.id, b])).values()];
  return {
    issue: issueId ? brief(row(issueId)) : null,
    related: kind === "issue" ? related("issue") : kind === "contact_log" ? related("source") : [],
    items: [...items.entries()].sort((x, y) => x[0] - y[0]).map(([item, records]) => ({ item, records })),
    openLinked: linkedRecords.filter((b) => !b.state || !INACTIVE_STATES.includes(b.state)).length,
    sources: [...new Set(evidence.map((e) => e.record).filter((x): x is string => !!x && x !== r.id))].map((x) => brief(row(x))).filter((x) => x !== null)
  };
}

/** The Contact Log items a record follows up, as the reader may see them (proposals too: a log proposed in the same conversation is the owner's). */
export function trackedView(db: OrgCtx, actor: string, kind: string, content: AnyContent) {
  return trackedItems(kind, content).map((t) => {
    const log = db.one("SELECT * FROM records WHERE id = ?", t.record), b = recordBrief(db, actor, log);
    const item = b && log ? (JSON.parse(String(log.content)) as ContactLogContent).items[t.item] : null;
    return b ? { log: b, item: t.item, type: item?.type ?? null, text: item?.text ?? null, changed: !!(item && t.digest && itemDigest(item.text) !== t.digest) } : null;
  }).filter((x) => x !== null);
}

export function recordView(db: OrgCtx, r: Row, forOwner: boolean, actor: string) {
  const kind = String(r.kind);
  const evidence = JSON.parse(String(r.evidence)) as StoredEvidence[];
  const sources = recordSources(db, evidence);
  const content = JSON.parse(String(r.content)) as AnyContent;
  const sitesOf = (id: string) => db.sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", id).map((x) => x.site_id);
  const linked = sitesOf(String(r.id));
  const name = (u: unknown) => u ? db.one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", u as string)?.name ?? null : null;
  const target = r.target_id ? db.one("SELECT * FROM records WHERE id = ?", String(r.target_id)) : null;
  const pendingUpdate = r.status === "proposed" && !!target;
  let suggestedScope: { scope: "project" } | { scope: "site"; siteId: string } | null | undefined;
  let suggestedSites: { selected: string[]; candidates: string[] } | undefined;
  if (r.status === "proposed") {
    const s = siteSuggestions(db, r.project_id as string, content, sources);
    if (pendingUpdate && target) {
      suggestedScope = target.scope === "site" ? { scope: "site", siteId: String(target.site_id) } : { scope: "project" };
      const keep = sitesOf(String(target.id));
      suggestedSites = { selected: [...new Set([...keep, ...s.selected])], candidates: s.candidates.filter((x) => !keep.includes(x)) };
    } else {
      const sc = scopeSuggestion(db, sources);
      suggestedScope = sc ? (sc.kind === "site" ? { scope: "site", siteId: sc.siteId } : { scope: "project" }) : null;
      suggestedSites = s;
    }
  }
  return { id: r.id as string, kind, status: r.status as string, projectId: r.project_id as string,
    scope: r.scope as string | null, siteId: (r.site_id as string | null) ?? null, site: r.site_id ? db.siteLabel(r.site_id as string) : null, blinded: !!r.blinded,
    sites: linked.map((id) => ({ id, label: db.siteLabel(id) })),
    content, edited: edited(db, r), state: (r.state as string | null) ?? null, revision: Number(r.revision ?? 1),
    evidence: evidence.map((e) => {
      const audio = (e.selection as { audio?: { versionId: string; start: number; end: number } } | undefined)?.audio;
      return { reference: e.reference, documentName: e.documentName, versionId: e.versionId, location: e.location, available: !!db.canRead(actor, e.versionId), record: e.record ?? null,
        ...(audio && db.canRead(actor, audio.versionId) ? { audio: { versionId: audio.versionId, start: audio.start, end: audio.end, title: recordingTitle(db, audio.versionId) } } : {}) };
    }),
    sources: forOwner ? sources : sources.map(({ versionId, recordId, name, visibility, site, blinded }) => ({ versionId, recordId, name, visibility, site, blinded })),
    ...(forOwner ? { conversationId: r.conversation_id as string } : {}),
    proposedBy: name(r.proposed_by), proposedAt: r.proposed_at as number, decidedAt: (r.decided_at as number | null) ?? null, decisionNote: (r.decision_note as string | null) ?? null,
    approvedBy: r.status === "approved" ? name(r.decided_by) ?? "CRA" : null, links: recordLinks(db, actor, r, kind, content, evidence),
    ownerName: name((content as { ownerMember?: string }).ownerMember),
    tracked: trackedView(db, actor, kind, content),
    ...(r.target_id ? { targetId: String(r.target_id), change: (r.change_note as string | null) ?? null, baseRevision: Number(r.base_revision ?? 0) } : {}),
    ...(pendingUpdate && target && recordReadable(db, actor, target) ? { target: { content: JSON.parse(String(target.content)) as AnyContent, revision: Number(target.revision),
      state: (target.state as string | null) ?? null, scope: target.scope as string, site: target.site_id ? db.siteLabel(String(target.site_id)) : null } } : {}),
    ...(r.status === "proposed" ? { dateIssues: futureActualDates(kind, content, asOfNow(db)), asOf: asOfNow(db), suggestedScope, suggestedSites, ...(!r.target_id ? { similar: similarRecords(db, actor, r.project_id as string, kind, recordTitle(kind, content), String(r.id)) } : {}) } : {}) };
}

/**
 * Think's proposal, through the conversation's own authorization. A bare reference must be a citation of this conversation's connected,
 * non-excluded source; `rec-<id>:ev-NNNN` must be evidence of an approved record the user can read. Bare references of operational
 * records are stored qualified with the proposal's id. `updates` proposes a new revision of an existing approved record.
 */
export async function proposeRecord(db: OrgCtx, userId: string, conversationId: string, p: { kind: string; content: unknown; evidence: RecordEvidence[]; runId: string; updates?: string | null; change?: string | null }) {
  const c = db.one<{ id: string; project_id: string; user_id: string; status: string }>("SELECT id, project_id, user_id, status FROM conversations WHERE id = ?", conversationId);
  if (!c || c.user_id !== userId || c.status !== "open") return fail(404, "conversation is not open for this user");
  const member = db.member(c.project_id, userId);
  if (!member || !projectAllows(member.role, "assistant.use")) return DENIED;
  const kind = p.kind;
  // Ownership links are the CRA's (never Mira's); item digests are the store's.
  const raw = p.content && typeof p.content === "object" ? { ...(p.content as Record<string, unknown>) } : p.content;
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    delete o.ownerMember; delete o.ownerExternal;
    // A subject or title is a plain label: citation markers belong to the items.
    for (const k of ["subject", "title"]) if (typeof o[k] === "string") o[k] = (o[k] as string).replace(/\s*\[(?:rec-[0-9a-f-]{36}:)?ev-\d{4,6}\]/g, "").trim();
  }
  const parsed = parseRecord(kind, raw);
  if (!parsed.ok) return fail(400, parsed.error);
  if (kind === "contact_log" && p.updates) return fail(400, "a Contact Log is an account of one contact: propose a new one instead of updating it");
  const tracks: { record: string; item: number; digest: string }[] = [];
  if (kind !== "contact_log") {
    const seen = new Set<string>();
    for (const t of trackedItems(kind, parsed.content)) {
      if (seen.has(`${t.record}:${t.item}`)) continue;
      seen.add(`${t.record}:${t.item}`);
      const log = db.one("SELECT * FROM records WHERE id = ?", t.record);
      const usable = log && log.kind === "contact_log" && log.project_id === c.project_id && !log.target_id &&
        ((log.status === "approved" && recordReadable(db, userId, log)) || (log.status === "proposed" && log.conversation_id === conversationId));
      if (!usable) return fail(400, "tracks: each record must be an approved Contact Log you can read, or one proposed in this conversation");
      const item = (JSON.parse(String(log.content)) as ContactLogContent).items[t.item];
      if (!item || !TRACKABLE_ITEMS.has(item.type)) return fail(400, `tracks: item ${t.item} of that Contact Log is not a follow-up action, unresolved item or decision`);
      tracks.push({ record: t.record, item: t.item, digest: itemDigest(item.text) });
    }
    parsed.content = { ...(parsed.content as OperationalContent), tracks };
  }
  const refs = recordRefs(kind, parsed.content);
  const bare = new Set(refs.filter((x) => !x.includes(":")));
  const own = p.evidence.filter((e) => bare.has(e.reference));
  if (own.length !== bare.size) return fail(400, "every cited reference needs its evidence record");
  for (const e of own) {
    const v = db.one<{ sha256: string; excluded: number }>("SELECT v.sha256, s.excluded FROM versions v JOIN conversation_sources s ON s.version_id = v.id WHERE s.conversation_id = ? AND v.id = ?", conversationId, e.versionId);
    if (!v || v.excluded || v.sha256 !== e.sha256 || !db.canRead(userId, e.versionId)) return fail(400, `${e.reference} does not cite a readable source of this conversation`);
  }
  const borrowed: StoredEvidence[] = [];
  for (const ref of refs.filter((x) => x.includes(":"))) {
    const e = borrow(db, userId, ref);
    if (!e) return fail(400, `${ref} is not evidence of an approved record you can read`);
    borrowed.push(e);
  }
  const recordId = id("rec");
  const qualify = (ref: string) => (kind !== "contact_log" && !ref.includes(":") ? `${recordId}:${ref}` : ref);
  const content = mapRefs(kind, parsed.content, qualify);
  const evidence: StoredEvidence[] = [...own.map((e) => ({ ...e, reference: qualify(e.reference) })), ...borrowed];
  const unverified = verifiedProblem(kind, content, evidence);
  if (unverified) return fail(400, unverified);
  const issueId = linkedIssue(kind, content);
  if (issueId) {
    const i = db.one("SELECT * FROM records WHERE id = ?", issueId);
    const usable = i && i.kind === "issue" && i.project_id === c.project_id && !i.target_id &&
      ((i.status === "approved" && recordReadable(db, userId, i)) || (i.status === "proposed" && i.conversation_id === conversationId));
    if (!usable) return fail(400, "issue must be an approved issue you can read, or an issue proposed in this conversation");
  }
  let base: number | null = null;
  if (p.updates) {
    const t = db.one("SELECT * FROM records WHERE id = ?", p.updates);
    if (!t || t.project_id !== c.project_id || t.target_id || t.status !== "approved" || !recordReadable(db, userId, t)) return fail(404, "the record to update was not found");
    if (t.kind !== kind) return fail(400, `the record to update is a ${t.kind}, not a ${kind}`);
    const baseline = baselineProblem(db, kind, JSON.parse(String(t.content)) as AnyContent, content);
    if (baseline) return fail(400, baseline);
    base = Number(t.revision);
  }
  if ((db.one<{ n: number }>("SELECT COUNT(*) AS n FROM records WHERE conversation_id = ? AND status = 'proposed'", conversationId)?.n ?? 0) >= 20) return fail(409, "this conversation has 20 open proposals; decide some first");
  const now = Date.now(), json = JSON.stringify(content), col = recordColumns(kind, content);
  db.sql(`INSERT INTO records (id, project_id, kind, status, conversation_id, proposed_by, proposed_at, run_id, method, contact_date, recorded_date, state, due_date, search_text, content, proposed_content,
    evidence, target_id, base_revision, change_note, updated_at) VALUES (?, ?, ?, 'proposed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, recordId, c.project_id, kind, conversationId, userId, now, p.runId,
    col.method, col.date, col.recordedDate, col.state, col.dueDate, col.text, json, json, JSON.stringify(evidence), p.updates ?? null, base, p.updates ? (p.change ?? "").slice(0, 600) || null : null, now);
  db.audit(userId, "record.proposed", c.project_id, recordId, { kind, conversationId, runId: p.runId, evidence: [...new Set(evidence.map((e) => e.versionId))],
    borrowedFrom: [...new Set(borrowed.map((e) => e.record))], updates: p.updates ?? null });
  const asOf = asOfNow(db), dateIssues = futureActualDates(kind, content, asOf);
  const similar = p.updates ? [] : similarRecords(db, userId, c.project_id, kind, recordTitle(kind, content), recordId);
  // Titles of similar records are given to Think: recorded against the conversation like any record read (closure F1 coverage).
  if (similar.length) db.audit(userId, "record.agent_read", c.project_id, conversationId, { records: similar.map((x) => x.id), similar: true });
  return { ok: true as const, recordId, dateIssues, asOf, sources: recordSources(db, evidence), similar };
}

/** The proposals and records of one conversation, for its owner (the conversation card). */
export async function conversationRecords(db: OrgCtx, userId: string, conversationId: string) {
  const c = db.one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ?", conversationId);
  if (!c || c.user_id !== userId || !db.member(c.project_id, userId)) return NOT_FOUND;
  const rows = db.sql("SELECT * FROM records WHERE conversation_id = ? ORDER BY proposed_at", conversationId);
  return { ok: true as const, records: rows.map((r) => recordView(db, r, true, userId)) };
}

/**
 * The owner's decision on a proposal: approve (optionally with edited content, a narrower access scope, the sites it concerns, or
 * blinding) or reject. A record citing a personal source (a task upload) is never promoted silently: the CRA must acknowledge that
 * other members cannot open that source and choose the scope. The access scope may never be wider than the sources (and borrowed
 * records) allow; blinding is inherited. Site associations are validated project sites; they do not change access. An update keeps its
 * record's access scope and blinding, applies only to the revision it was proposed against, and keeps every approved content as a revision.
 */
export async function decideRecord(db: OrgCtx, actor: string, recordId: string, d: { action: "approve" | "reject"; content?: unknown; scope?: "project" | "site"; siteId?: string | null;
  siteIds?: string[]; blinded?: boolean; note?: string; acknowledgePrivateSources?: boolean; owner?: OwnerChoice; issue?: string | null; tracks?: { record: string; item: number }[] }) {
  return db.storage.transactionSync(() => {
    const r = db.one("SELECT * FROM records WHERE id = ?", recordId);
    if (!r || r.proposed_by !== actor) return NOT_FOUND;
    const kind = String(r.kind);
    const c = db.one<{ user_id: string; status: string }>("SELECT user_id, status FROM conversations WHERE id = ?", r.conversation_id as string);
    const member = db.member(r.project_id as string, actor);
    if (!c || c.user_id !== actor || !member) return NOT_FOUND;
    if (r.status !== "proposed") return fail(409, `already ${r.status}`);
    const note = typeof d.note === "string" ? d.note.slice(0, 1000) : null;
    if (d.action === "reject") {
      db.sql("UPDATE records SET status = 'rejected', decided_by = ?, decided_at = ?, decision_note = ?, updated_at = ? WHERE id = ?", actor, Date.now(), note, Date.now(), recordId);
      db.audit(actor, "record.rejected", r.project_id as string, recordId, { kind, note, updates: r.target_id ?? null });
      return { ok: true as const, status: "rejected" };
    }
    if (!projectAllows(member.role, "record.approve")) return DENIED;
    if (c.status !== "open") return fail(409, "the conversation is locked");
    let evidence = JSON.parse(String(r.evidence)) as StoredEvidence[];
    let content = JSON.parse(String(r.content)) as AnyContent;
    if (d.content !== undefined) {
      const parsed = parseRecord(kind, d.content);
      if (!parsed.ok) return fail(400, parsed.error);
      const known = new Set(evidence.map((e) => e.reference));
      if (recordRefs(kind, parsed.content).some((x) => !known.has(x))) return fail(400, "edited items may cite only the proposal's evidence");
      const unverified = verifiedProblem(kind, parsed.content, evidence);
      if (unverified) return fail(400, unverified);
      content = parsed.content;
    }
    // Citation cleanup: the record keeps only the evidence its final content cites, but AUTHORIZATION (scope, blinding, private sources)
    // follows everything the proposal was built from, so removing a citation never widens who may read content derived from it.
    const asOf = asOfNow(db), future = futureActualDates(kind, content, asOf);
    if (future.length) return fail(400, `an actual date cannot be later than the as-of date ${asOf} (${future.join(", ")}): correct the date or reject the proposal`);
    const proposed = evidence;
    const cited = new Set(recordRefs(kind, content));
    evidence = evidence.filter((e) => cited.has(e.reference));
    const evidenceJson = JSON.stringify(evidence);
    // The CRA's link overrides: undefined keeps the proposal's, null (issue) or [] (tracks) removes, a value replaces.
    if (kind === "action" || kind === "decision") { if (d.issue !== undefined) content = { ...(content as OperationalContent), issue: d.issue } as AnyContent; }
    else if (d.issue) return fail(400, "only actions and decisions link to an issue");
    if (kind !== "contact_log" && d.tracks !== undefined) content = { ...(content as OperationalContent), tracks: d.tracks.slice(0, 10).map((t) => ({ record: t.record, item: t.item })) };
    for (const e of proposed) if (!db.canRead(actor, e.versionId)) return fail(409, "a cited source is no longer readable by you");
    for (const rid of new Set(proposed.map((e) => e.record).filter((x): x is string => !!x))) {
      const b = db.one("SELECT * FROM records WHERE id = ?", rid);
      if (!b || b.status !== "approved" || !recordReadable(db, actor, b)) return fail(409, "a record this proposal relies on is no longer approved or readable by you");
    }
    const target = r.target_id ? db.one("SELECT * FROM records WHERE id = ?", String(r.target_id)) : null;
    if (r.target_id) {
      if (!target || target.status !== "approved" || !recordReadable(db, actor, target)) return fail(409, "the record to update is no longer available to you");
      if (Number(target.revision) !== Number(r.base_revision)) return fail(409, "the record has changed since this update was proposed (for example its owner was changed): ask Mira to propose the update again");
      const baseline = baselineProblem(db, kind, JSON.parse(String(target.content)) as AnyContent, content);
      if (baseline) return fail(400, baseline);
    }
    const sources = recordSources(db, proposed);
    const personal = sources.filter((s) => s.visibility === "personal");
    if (personal.length && d.acknowledgePrivateSources !== true) {
      return { ok: false as const, status: 409 as const, error: "private sources", privateSources: personal.map((s) => ({ versionId: s.versionId, name: s.name })),
        detail: "This record cites a source only you can open (a task upload). Other members will see the record but not that source. Confirm with acknowledgePrivateSources, or register the note as a project or site document and propose again." };
    }
    const constraint = accessConstraint(db, sources), suggested = scopeSuggestion(db, sources);
    const siteRestricted = !!db.project(String(r.project_id))?.restrict_by_site;
    // An update keeps its record's access scope: the new evidence must allow it.
    const want = target ? { scope: target.scope as "project" | "site", siteId: (target.site_id as string | null) ?? null } : { scope: d.scope, siteId: d.siteId ?? null };
    let scope: DocScope;
    if (want.scope === "site") {
      const site = db.one<{ project_id: string }>("SELECT project_id FROM sites WHERE id = ?", want.siteId ?? "");
      if (!site || site.project_id !== r.project_id) return fail(400, "unknown site");
      if (constraint?.kind === "site" && constraint.siteId !== want.siteId) return fail(400, target ? "the new evidence belongs to another site than the record" : "the sources belong to another site");
      if (!constraint && siteRestricted) return fail(400, target ? "the new evidence spans several sites: propose separate site records" : "the sources span several sites: propose a separate record per site");
      scope = { kind: "site", siteId: want.siteId! };
    } else if (want.scope === "project") {
      if (constraint?.kind === "site") return fail(400, target ? "the new evidence is site-restricted and the record is project-wide: propose a separate site record" : "the sources are site-restricted: the record stays at that site");
      if (!constraint) return fail(400, target ? "the new evidence spans several sites and the record is project-wide: propose separate site records" : "the sources span several sites: propose a separate record per site");
      scope = { kind: "project" };
    } else if (suggested) scope = suggested;
    else return fail(400, "choose who may read the record (project or one site)");
    let blinded = sources.some((s) => s.blinded) || d.blinded === true;
    if (target) {
      if (blinded && !target.blinded) return fail(400, "blinded evidence cannot be added to an unblinded record: propose a separate blinded record");
      blinded = !!target.blinded;
    }
    if (!scopeReadable(member, { restrictBySite: !!db.project(r.project_id as string)?.restrict_by_site }, actor, scope, blinded)) return fail(400, "you could not read a record with this scope");
    const issueId = linkedIssue(kind, content);
    if (issueId) {
      const i = db.one("SELECT * FROM records WHERE id = ?", issueId);
      if (!i || i.kind !== "issue" || i.project_id !== r.project_id || i.target_id || !recordReadable(db, actor, i)) return fail(409, "the linked issue is not available: remove or replace the link");
      if (i.status !== "approved") return fail(409, i.status === "proposed" ? "approve the linked issue first, or remove or replace the link" : "the linked issue was rejected: remove or replace the link");
    }
    // Contact Log item links: the log must be approved and readable, the item still the one the link was made for.
    const tracked: { record: string; item: number; digest: string }[] = [];
    for (const t of trackedItems(kind, content)) {
      const log = db.one("SELECT * FROM records WHERE id = ?", t.record);
      if (!log || log.kind !== "contact_log" || log.project_id !== r.project_id || log.target_id || !recordReadable(db, actor, log)) return fail(409, "a linked Contact Log is not available: remove or replace the link");
      if (log.status !== "approved") return fail(409, log.status === "proposed" ? "approve the linked Contact Log first, or remove the link" : "the linked Contact Log was rejected: remove the link");
      const item = (JSON.parse(String(log.content)) as ContactLogContent).items[t.item];
      if (!item || !TRACKABLE_ITEMS.has(item.type)) return fail(409, `item ${t.item} of the linked Contact Log is not a follow-up action, unresolved item or decision: link it again or remove the link`);
      const digest = itemDigest(item.text);
      if (t.digest && t.digest !== digest) return fail(409, "the linked Contact Log item was edited before approval: link it again or remove the link");
      if (!tracked.some((x) => x.record === t.record && x.item === t.item)) tracked.push({ record: t.record, item: t.item, digest });
    }
    if (kind !== "contact_log") content = { ...(content as OperationalContent), tracks: tracked };
    // Ownership: only through the CRA's choice (d.owner); an update keeps the record's current owner link unless the CRA changes it.
    if (ownable(kind)) {
      const { ownerMember: _m, ownerExternal: _e, ...rest } = content as OperationalContent & { ownerMember?: string | null; ownerExternal?: boolean };
      const prev = target ? JSON.parse(String(target.content)) as { ownerMember?: string | null; ownerExternal?: boolean } : {};
      const own: OwnerChoice = d.owner ?? { member: prev.ownerMember ?? null, external: !!prev.ownerExternal };
      const problem = ownerProblem(db, String(r.project_id), kind, rest as AnyContent, own, scope, blinded);
      if (problem) return fail(400, problem);
      content = { ...rest, ...(own.member ? { ownerMember: own.member } : {}), ...(own.external ? { ownerExternal: true } : {}) } as AnyContent;
    }
    const recordKey = String((target ?? r).id);
    const existing = target ? db.sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", recordKey).map((x) => x.site_id) : [];
    // Without an explicit choice only the preselected sites are associated, never the incidental candidates.
    const siteIds = [...new Set(d.siteIds ?? [...existing, ...siteSuggestions(db, r.project_id as string, content, sources).selected])].slice(0, 200);
    for (const s of siteIds) if (db.one<{ project_id: string }>("SELECT project_id FROM sites WHERE id = ?", s)?.project_id !== r.project_id) return fail(400, "unknown site");
    if (scope.kind === "site" && !siteIds.includes(scope.siteId)) siteIds.push(scope.siteId);
    const now = Date.now(), json = JSON.stringify(content), col = recordColumns(kind, content);
    const revision = target ? Number(target.revision) + 1 : 1;
    if (target) {
      db.sql(`UPDATE records SET method = ?, contact_date = ?, recorded_date = ?, state = ?, due_date = ?, owner_member = ?, search_text = ?, content = ?, evidence = ?, revision = ?, updated_at = ? WHERE id = ?`,
        col.method, col.date, col.recordedDate, col.state, col.dueDate, col.owner, col.text, json, evidenceJson, revision, now, recordKey);
      db.sql("UPDATE records SET status = 'applied', content = ?, evidence = ?, decided_by = ?, decided_at = ?, decision_note = ?, updated_at = ? WHERE id = ?", json, evidenceJson, actor, now, note, now, recordId);
    } else {
      db.sql(`UPDATE records SET status = 'approved', scope = ?, site_id = ?, blinded = ?, method = ?, contact_date = ?, recorded_date = ?, state = ?, due_date = ?, owner_member = ?, search_text = ?, content = ?,
        evidence = ?, decided_by = ?, decided_at = ?, decision_note = ?, revision = 1, updated_at = ? WHERE id = ?`, scope.kind, scope.kind === "site" ? scope.siteId : null, blinded ? 1 : 0, col.method,
        col.date, col.recordedDate, col.state, col.dueDate, col.owner, col.text, json, evidenceJson, actor, now, note, now, recordId);
    }
    db.sql("INSERT INTO record_revisions (record_id, revision, content, evidence, decided_by, decided_at, change_note, proposal_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      recordKey, revision, json, evidenceJson, actor, now, (r.change_note as string | null) ?? null, recordId);
    db.sql("DELETE FROM record_sites WHERE record_id = ?", recordKey);
    for (const s of siteIds) db.sql("INSERT OR IGNORE INTO record_sites (record_id, site_id) VALUES (?, ?)", recordKey, s);
    indexRecord(db, recordKey, kind, content, evidence);
    db.audit(actor, target ? "record.updated" : "record.approved", r.project_id as string, recordKey, { kind, proposal: recordId, revision, scope: scope.kind, siteId: scope.kind === "site" ? scope.siteId : null,
      sites: siteIds, blinded, state: col.state, edited: json !== r.proposed_content, privateSourcesAcknowledged: personal.map((s) => s.versionId), note });
    return { ok: true as const, status: "approved", recordId: recordKey, revision, scope: scope.kind, siteId: scope.kind === "site" ? scope.siteId : null, sites: siteIds, blinded };
  });
}

/**
 * The as-of date for actual-date checks and overdue counts: today (Korea), or MIRA_SYNTHETIC_AS_OF (YYYY-MM-DD) in the trusted
 * company-test environment only, for synthetic scenarios dated ahead of the calendar.
 */
export function asOfNow(db: OrgCtx) {
  const e = db.env as unknown as { MIRA_ENV?: string; MIRA_ENV_INDICATOR?: string; MIRA_SYNTHETIC_AS_OF?: string };
  return e.MIRA_ENV === "company-test" && e.MIRA_ENV_INDICATOR === "TEST" && /^\d{4}-\d{2}-\d{2}$/.test(e.MIRA_SYNTHETIC_AS_OF ?? "") ? e.MIRA_SYNTHETIC_AS_OF! : seoulDate(Date.now());
}

/** The derived indexes of an approved record (links, Contact Log items, Timeline dates), rebuilt from its content in the same transaction. */
export function indexRecord(db: OrgCtx, recordKey: string, kind: string, content: AnyContent, evidence: StoredEvidence[]) {
  db.sql("DELETE FROM record_links WHERE record_id = ?", recordKey);
  const issueId = linkedIssue(kind, content);
  if (issueId) db.sql("INSERT OR IGNORE INTO record_links (record_id, linked_id, relation) VALUES (?, ?, 'issue')", recordKey, issueId);
  for (const src of new Set(evidence.map((e) => e.record).filter((x): x is string => !!x && x !== recordKey))) {
    db.sql("INSERT OR IGNORE INTO record_links (record_id, linked_id, relation) VALUES (?, ?, 'source')", recordKey, src);
  }
  db.sql("DELETE FROM record_items WHERE record_id = ?", recordKey);
  for (const t of trackedItems(kind, content)) db.sql("INSERT OR IGNORE INTO record_items (record_id, log_id, item) VALUES (?, ?, ?)", recordKey, t.record, t.item);
  db.sql("DELETE FROM record_dates WHERE record_id = ?", recordKey);
  for (const x of recordDates(kind, content)) db.sql("INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) VALUES (?, ?, ?)", recordKey, x.kind, x.date);
}

/** A milestone's original planned date is its baseline: an update may set it once, never change it (a new plan is revisedPlannedDate). */
export function baselineProblem(db: OrgCtx, kind: string, before: AnyContent, after: AnyContent) {
  if (kind !== "milestone") return null;
  const was = (before as MilestoneContent).plannedDate ?? null, now = (after as MilestoneContent).plannedDate ?? null;
  return was && now !== was ? `the original planned date (${was}) is the baseline and is kept: put the new plan in revisedPlannedDate` : null;
}

/** A CRA's owner link: an active project member who could read the record, or an external person; never on a Mira-proposed action. */
export function ownerProblem(db: OrgCtx, projectId: string, kind: string, content: AnyContent, own: OwnerChoice, scope: DocScope, blinded: boolean) {
  if (!own.member && !own.external) return null;
  if (own.member && own.external) return "an owner is either a project member or external, not both";
  if (kind === "action" && (content as { assignment?: string }).assignment === "proposed") return "a Mira-proposed action has no owner: mark it assigned (with the owner as stated) before linking an owner";
  if (!own.member) return null;
  const m = db.member(projectId, own.member);
  if (!m) return "the owner must be a member of this project";
  if (!scopeReadable(m, { restrictBySite: !!db.project(projectId)?.restrict_by_site }, own.member, scope, blinded)) return "that member could not read this record (site or blinding): choose another owner";
  return null;
}

/**
 * The CRA links, changes or removes a record's owner (a new revision; the stated owner wording is kept). A pending update proposed
 * against the previous revision then no longer applies (409), as for any other change.
 */
export async function assignRecord(db: OrgCtx, actor: string, recordId: string, a: OwnerChoice & { revision: number }) {
  return db.storage.transactionSync(() => {
    const r = db.one("SELECT * FROM records WHERE id = ?", recordId);
    if (!r || r.status !== "approved" || r.target_id || !recordReadable(db, actor, r)) return NOT_FOUND;
    const kind = String(r.kind);
    if (!ownable(kind)) return fail(400, "only issues, actions and milestones have owners");
    const member = db.member(String(r.project_id), actor);
    if (!member || !projectAllows(member.role, "record.approve")) return DENIED;
    if (Number(r.revision) !== a.revision) return fail(409, "the record has changed: reload it and choose again");
    const content = JSON.parse(String(r.content)) as OperationalContent & { ownerMember?: string | null; ownerExternal?: boolean };
    const before = { member: content.ownerMember ?? null, external: !!content.ownerExternal };
    if (before.member === a.member && before.external === a.external) return { ok: true as const, revision: Number(r.revision), unchanged: true };
    const scope: DocScope = r.scope === "site" ? { kind: "site", siteId: String(r.site_id) } : { kind: "project" };
    const { ownerMember: _m, ownerExternal: _e, ...rest } = content;
    const problem = ownerProblem(db, String(r.project_id), kind, rest as AnyContent, a, scope, !!r.blinded);
    if (problem) return fail(400, problem);
    const next = { ...rest, ...(a.member ? { ownerMember: a.member } : {}), ...(a.external ? { ownerExternal: true } : {}) } as AnyContent;
    const label = (o: OwnerChoice) => o.member ? db.one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", o.member)?.name ?? "구성원" : o.external ? "외부 담당자" : "연결 없음";
    const now = Date.now(), json = JSON.stringify(next), revision = Number(r.revision) + 1, change = `담당자 연결 변경: ${label(before)} → ${label(a)}`;
    db.sql("UPDATE records SET content = ?, owner_member = ?, revision = ?, updated_at = ? WHERE id = ?", json, a.member, revision, now, recordId);
    db.sql("INSERT INTO record_revisions (record_id, revision, content, evidence, decided_by, decided_at, change_note, proposal_id) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)",
      recordId, revision, json, String(r.evidence), actor, now, change);
    db.audit(actor, "record.owner_changed", String(r.project_id), recordId, { kind, revision, from: before, to: { member: a.member, external: a.external } });
    return { ok: true as const, revision };
  });
}

/**
 * The reader's authorization and the shared filters, as SQL over `records r` (approved, current records only). Every list, count and
 * Timeline query goes through it, so a site-limited or blinded reader never counts what they could not open.
 */
export function recordWhere(db: OrgCtx, actor: string, projectId: string, f: RecordFilter) {
  const project = db.project(projectId);
  const member = project ? db.member(projectId, actor) : null;
  if (!project || !member || !projectAllows(member.role, "doc.read")) return null;
  const where = ["r.project_id = ?", "r.target_id IS NULL"], args: SqlStorageValue[] = [projectId];
  const status = f.status ?? "approved";
  where.push("r.status = ?"); args.push(status);
  if (status !== "approved") { where.push("r.proposed_by = ?"); args.push(actor); }
  else {
    if (!member.unblinded) where.push("r.blinded = 0");
    if (project.restrict_by_site && SITE_LIMITED.includes(member.role)) {
      where.push(`(r.scope = 'project' OR r.site_id IN (${member.sites.map(() => "?").join(",") || "NULL"}))`); args.push(...member.sites);
    }
  }
  if (f.kinds?.length) { where.push(`r.kind IN (${f.kinds.map(() => "?").join(",")})`); args.push(...f.kinds); }
  if (f.states?.length) { where.push(`r.state IN (${f.states.map(() => "?").join(",")})`); args.push(...f.states); }
  if (f.open) { where.push(`(r.state IS NULL OR r.state NOT IN (${INACTIVE_STATES.map(() => "?").join(",")}))`); args.push(...INACTIVE_STATES); }
  if (f.dueBefore) { where.push("r.due_date IS NOT NULL AND r.due_date <= ?"); args.push(f.dueBefore); }
  if (f.owner) { where.push("r.owner_member = ?"); args.push(f.owner); }
  if (f.categories?.length) { where.push(`EXISTS (SELECT 1 FROM json_each(r.content, '$.categories') j WHERE j.value IN (${f.categories.map(() => "?").join(",")}))`); args.push(...f.categories); }
  if (f.siteIds?.length) {
    const any = `EXISTS (SELECT 1 FROM record_sites x WHERE x.record_id = r.id AND x.site_id IN (${f.siteIds.map(() => "?").join(",")}))`;
    where.push(f.includeStudy ? `(${any} OR NOT EXISTS (SELECT 1 FROM record_sites y WHERE y.record_id = r.id))` : any); args.push(...f.siteIds);
  }
  return { where, args, project, member };
}

/**
 * The one record query: project, then the reader's authorization IN SQL (record access scope against the reader's site assignments,
 * blinding), then the filters (kinds, states, associated sites, sort-date range, due date, methods, proposer or approver, words), newest
 * first, with a cursor. Approved records are shared; proposed and rejected ones are listed only for their own proposer. Update proposals
 * are never listed as records.
 */
export function queryRecords(db: OrgCtx, actor: string, projectId: string, f: RecordFilter) {
  const w = recordWhere(db, actor, projectId, f);
  if (!w) return null;
  const { where, args } = w;
  if (f.from) { where.push("r.contact_date >= ?"); args.push(f.from); }
  if (f.to) { where.push("r.contact_date <= ?"); args.push(f.to); }
  if (f.methods?.length) { where.push(`r.method IN (${f.methods.map(() => "?").join(",")})`); args.push(...f.methods); }
  if (f.by) { where.push("(r.proposed_by = ? OR r.decided_by = ?)"); args.push(f.by, f.by); }
  for (const t of (f.query ?? "").toLowerCase().split(/\s+/).filter((x) => x.length > 1).slice(0, 8)) { where.push("instr(r.search_text, ?) > 0"); args.push(t); }
  if (f.cursor) { where.push("(COALESCE(r.contact_date, ''), r.id) < (?, ?)"); args.push(f.cursor.date, f.cursor.id); }
  const limit = Math.max(1, Math.min(f.limit ?? 50, 100));
  const rows = db.sql(`SELECT r.* FROM records r WHERE ${where.join(" AND ")} ORDER BY COALESCE(r.contact_date, '') DESC, r.id DESC LIMIT ?`, ...args, limit + 1);
  const page = rows.slice(0, limit), last = page.at(-1);
  return { rows: page, next: rows.length > limit && last ? { date: String(last.contact_date ?? ""), id: String(last.id) } : null };
}

/** A project list of records (Communications, Issues and Actions; project-wide or per site): one filtered, authorized page. */
export async function listRecords(db: OrgCtx, actor: string, projectId: string, f: RecordFilter = {}) {
  const q = queryRecords(db, actor, projectId, { ...f, kinds: f.kinds?.length ? f.kinds : ["contact_log"] });
  if (!q) return NOT_FOUND;
  return { ok: true as const, records: q.rows.map((r) => recordView(db, r, false, actor)), next: q.next };
}

/**
 * Think's discovery of approved records in the user's project, from any conversation (owner decision 2026-12-11: approved records are
 * shared project knowledge). Under the conversation's own authorization; structured filters plus words; only approved records the user
 * may read; at most 10 per call; audited.
 */
export async function agentRecords(db: OrgCtx, userId: string, conversationId: string, q: { query?: string; sites?: string[]; from?: string; to?: string; methods?: string[]; kinds?: string[]; states?: string[];
  open?: boolean; dueBefore?: string; limit?: number }) {
  const c = db.one<{ project_id: string; user_id: string; status: string }>("SELECT project_id, user_id, status FROM conversations WHERE id = ?", conversationId);
  if (!c || c.user_id !== userId || c.status !== "open") return fail(404, "conversation is not open for this user");
  const all = db.sql<{ id: string; site_number: string; institution_name: string }>("SELECT id, site_number, institution_name FROM sites WHERE project_id = ?", c.project_id);
  const siteIds = (q.sites ?? []).flatMap((n) => { const x = n.toLowerCase().trim(); return all.filter((s) => s.site_number.toLowerCase() === x || s.institution_name.toLowerCase().includes(x)).map((s) => s.id); });
  if (q.sites?.length && !siteIds.length) return { ok: true as const, records: [], total: 0, note: "No project site matches those names." };
  const r = queryRecords(db, userId, c.project_id, { query: q.query, siteIds, from: isoDate(q.from) ?? undefined, to: isoDate(q.to) ?? undefined, methods: q.methods,
    kinds: q.kinds, states: q.states, open: q.open, dueBefore: isoDate(q.dueBefore) ?? undefined, limit: Math.min(q.limit ?? 10, 10) });
  if (!r) return NOT_FOUND;
  const picked = r.rows.map((x) => recordView(db, x, false, userId));
  db.audit(userId, "record.agent_read", c.project_id, conversationId, { records: picked.map((p) => p.id), query: q.query ?? null, sites: siteIds, kinds: q.kinds ?? null });
  return { ok: true as const, records: picked, more: !!r.next };
}

/** Every approved revision of a record (oldest first), for a reader who may see the record. */
export async function recordHistory(db: OrgCtx, actor: string, recordId: string) {
  const r = db.one("SELECT * FROM records WHERE id = ?", recordId);
  if (!r || r.status !== "approved" || !recordReadable(db, actor, r)) return NOT_FOUND;
  const name = (u: unknown) => db.one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(u))?.name ?? null;
  return { ok: true as const, revisions: db.sql("SELECT * FROM record_revisions WHERE record_id = ? ORDER BY revision", recordId).map((x) => ({ revision: Number(x.revision),
    content: JSON.parse(String(x.content)) as AnyContent, decidedBy: name(x.decided_by), decidedAt: Number(x.decided_at), change: (x.change_note as string | null) ?? null })) };
}

/** One approved record for a reader who may see it (a Timeline entry opens the authoritative record). */
export async function getRecord(db: OrgCtx, actor: string, recordId: string) {
  const r = db.one("SELECT * FROM records WHERE id = ?", recordId);
  if (!r || r.status !== "approved" || r.target_id || !recordReadable(db, actor, r)) return NOT_FOUND;
  return { ok: true as const, record: recordView(db, r, false, actor) };
}

/** A Timeline entry's reference to its record: the identity and the few fields a timeline row shows, read from the record now (never copied). */
export function timelineRecord(db: OrgCtx, r: Row) {
  const kind = String(r.kind), c = JSON.parse(String(r.content)) as Record<string, unknown>;
  const pick = (k: string) => (typeof c[k] === "string" ? c[k] as string : null);
  const owner = r.owner_member ? db.one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(r.owner_member))?.name ?? null : null;
  return { id: String(r.id), kind, title: recordTitle(kind, c as unknown as AnyContent), state: (r.state as string | null) ?? null, revision: Number(r.revision ?? 1),
    sites: db.sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", String(r.id)).map((x) => ({ id: x.site_id, label: db.siteLabel(x.site_id) })),
    level: pick("level"), category: pick("category"), visitType: pick("visitType"), plannedDate: pick("plannedDate"), revisedPlannedDate: pick("revisedPlannedDate"),
    actualDate: pick("actualDate"), due: pick("due"), dueDate: pick("dueDate"), method: pick("method"), assignment: pick("assignment"), owner: pick("owner"),
    ownerMember: (r.owner_member as string | null) ?? null, ownerName: owner, ownerExternal: c.ownerExternal === true };
}

/** One record's cited evidence, for the excerpt route: the reader must see the record AND open the cited version now. */
export async function recordEvidence(db: OrgCtx, actor: string, recordId: string, reference: string) {
  const r = db.one("SELECT * FROM records WHERE id = ?", recordId);
  if (!r) return NOT_FOUND;
  const visible = r.status === "approved" ? recordReadable(db, actor, r) : r.proposed_by === actor;
  if (!visible) return NOT_FOUND;
  const e = (JSON.parse(String(r.evidence)) as StoredEvidence[]).find((x) => x.reference === reference);
  if (!e) return NOT_FOUND;
  return { ok: true as const, evidence: e, projectId: r.project_id as string };
}

export function recordReadable(db: OrgCtx, actor: string, r: Row) {
  const project = db.project(r.project_id as string);
  const member = project ? db.member(project.id, actor) : null;
  return !!project && scopeReadable(member, { restrictBySite: !!project.restrict_by_site }, actor, r.scope === "site" ? { kind: "site", siteId: String(r.site_id) } : { kind: "project" }, !!r.blinded);
}
