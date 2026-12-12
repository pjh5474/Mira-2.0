// Project Q&A: threads, posts, confirmation and publication with pinned evidence. Participation never grants access by itself: every
// reader must be able to read what the thread's snapshots rest on. A publication is fixed (scope, applicability); changing it supersedes.
import { projectAllows, scopeReadable, SITE_LIMITED } from "../permissions";
import { DENIED, NOT_FOUND, fail, id, seoulDate, type Row } from "./common";
import { type QaPin } from "../organization";
import { type QaDependency } from "../organization";
import { type QaCoverage } from "../organization";
import * as Records from "./records";
import * as Notes from "./notes";
import { type OrganizationStore } from "../organization";
import type { OrgCtx } from "./context";

export type QaEvidence = QaPin | QaDependency | QaCoverage;

export function qaParticipant(db: OrgCtx, threadId: string, userId: string) { return db.one<{ role: string; pending: number; last_read_seq: number }>("SELECT role, pending, last_read_seq FROM qa_participants WHERE thread_id = ? AND user_id = ?", threadId, userId); }

export function qaReadable(db: OrgCtx, actor: string, t: Row) {
  const project = db.project(String(t.project_id)), m = project ? db.member(String(t.project_id), actor) : null;
  if (!project || !m || !projectAllows(m.role, "doc.read")) return false;
  // Participation alone never grants access: every reader must be able to read what the thread's Mira snapshots rest on, now.
  if (!qaSourcesReadable(db, actor, String(t.id), String(t.project_id))) return false;
  if (qaParticipant(db, String(t.id), actor)) return true;
  return (t.visibility === "project" || t.visibility === "site") && scopeReadable(m, { restrictBySite: !!project.restrict_by_site }, actor, t.visibility === "site" ? { kind: "site", siteId: String(t.site_id) } : { kind: "project" }, false);
}

/** Who among `users` cannot read every pinned source (a snapshot never carries a source to someone who could not open it). */
export function pinProblem(db: OrgCtx, users: string[], pins: { versionId: string; documentName?: string }[]) {
  for (const u of users) for (const p of pins) if (!db.canRead(u, p.versionId)) {
    const name = db.one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", u)?.name ?? "a recipient";
    return `${name} cannot open the cited source "${p.documentName ?? p.versionId}": choose another reviewer or share without that evidence`;
  }
  return null;
}

/** "Ask Mira" from a thread: its content (site, coverage) enters the new conversation, so a later shared answer carries it too (F1). */
export async function noteQaAsk(db: OrgCtx, actor: string, threadId: string, conversationId: string) {
  const t = db.sql<Row>("SELECT project_id, visibility, site_id FROM qa_threads WHERE id = ?", threadId)[0];
  const c = db.sql<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ?", conversationId)[0];
  if (!t || !c || c.user_id !== actor || c.project_id !== t.project_id) return;
  const cov = qaCoverage(db, threadId);
  const sites = [...new Set([...(t.visibility === "site" && t.site_id ? [String(t.site_id)] : []), ...cov.flatMap((x) => x.sites ?? [])])];
  db.audit(actor, "qa.agent_read", String(t.project_id), conversationId, { threads: [threadId], sites, unblinded: cov.some((x) => x.unblinded) });
}

/** Every source a thread rests on: the cited pins and the uncited dependencies of its Mira snapshots (never the coverage entries). */
export function qaPins(db: OrgCtx, threadId: string) {
  return db.sql<{ evidence: string }>("SELECT evidence FROM qa_posts WHERE thread_id = ?", threadId)
    .flatMap((p) => JSON.parse(p.evidence) as QaEvidence[]).filter((e): e is QaPin | QaDependency => !!(e as { versionId?: string }).versionId);
}

/** The operational coverage the Mira snapshots of a thread were made under (records, notes and Q&A Think could reach for their author). */
export function qaCoverage(db: OrgCtx, threadId: string) {
  return db.sql<{ evidence: string }>("SELECT evidence FROM qa_posts WHERE thread_id = ? AND kind = 'ai_answer'", threadId)
    .flatMap((p) => JSON.parse(p.evidence) as QaEvidence[]).filter((e): e is QaCoverage => !!(e as QaCoverage).coverage).map((e) => e.coverage);
}

/**
 * F1 (pilot.4 review): the information scope of a Mira answer shared from a conversation. Besides its resolved citations, Think may have
 * used anything connected to the conversation (cited or not) and the operational records, notes and Q&A its author can read. A snapshot
 * therefore carries (a) every version connected to the conversation as an uncited dependency and (b) its author's coverage where it is
 * narrower than the project (site-restricted projects, unblinded members). Refused when personal notes were given to Think in it.
 */
export function snapshotScope(db: OrgCtx, actor: string, projectId: string, conversationId: string): { ok: true; deps: QaDependency[]; coverage: QaCoverage[] } | { ok: false; status: number; error: string } {
  const c = db.one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ? AND status != 'deleted'", conversationId);
  if (!c || c.user_id !== actor || c.project_id !== projectId) return fail(404, "the source conversation is not yours in this project");
  if (db.one("SELECT 1 FROM audit WHERE action = 'notes.personal_read' AND target = ?", conversationId)) return fail(409, "this conversation used your personal notes: share the answer by writing it in the thread instead");
  const deps = db.sql<{ version_id: string; name: string }>("SELECT version_id, name FROM conversation_sources WHERE conversation_id = ?", conversationId)
    .map((r) => ({ versionId: r.version_id, documentName: r.name, dependency: true as const }));
  const project = db.project(projectId)!, m = db.member(projectId, actor)!;
  // Operational content Think received in this conversation (records, notes, Q&A; audited at each read): its site-scoped items and
  // any blinded record set the coverage, whoever the author is. A site-limited author in a site-restricted project also keeps their
  // own sites (conservative: covers anything their reads could reach).
  const reads = db.sql<{ action: string; detail: string | null }>("SELECT action, detail FROM audit WHERE target = ? AND action IN ('record.agent_read', 'notes.agent_read', 'qa.agent_read')", conversationId)
    .map((a) => ({ action: a.action, d: JSON.parse(a.detail ?? "{}") as { records?: string[]; sites?: string[]; unblinded?: boolean } }));
  const sites = new Set<string>(reads.filter((a) => a.action !== "record.agent_read").flatMap((a) => a.d.sites ?? []));
  let blindedRead = reads.some((a) => a.d.unblinded === true);
  const recordIds = [...new Set(reads.filter((a) => a.action === "record.agent_read").flatMap((a) => a.d.records ?? []))];
  for (const r of recordIds.length ? db.sql<{ scope: string | null; site_id: string | null; blinded: number }>(`SELECT scope, site_id, blinded FROM records WHERE id IN (${recordIds.map(() => "?").join(",")})`, ...recordIds) : []) {
    if (r.scope === "site" && r.site_id) sites.add(r.site_id);
    if (r.blinded) blindedRead = true;
  }
  // Q&A content Think received (published retrieval, Ask Mira): every source that thread rests on (pins and inherited dependencies) and
  // its coverage and site are inherited, so passing content through another conversation, once or repeatedly, never widens it (closure F1).
  const threadIds = [...new Set(reads.filter((a) => a.action === "qa.agent_read").flatMap((a) => (a.d as { threads?: string[] }).threads ?? []))];
  for (const tid of threadIds) {
    const t = db.one<{ visibility: string; site_id: string | null }>("SELECT visibility, site_id FROM qa_threads WHERE id = ?", tid);
    if (t?.visibility === "site" && t.site_id) sites.add(t.site_id);
    for (const pin of qaPins(db, tid)) if (!deps.some((d) => d.versionId === pin.versionId)) deps.push({ versionId: pin.versionId, documentName: pin.documentName ?? "", dependency: true });
    for (const c of qaCoverage(db, tid)) { for (const x of c.sites ?? []) sites.add(x); if (c.unblinded) blindedRead = true; }
  }
  if (project.restrict_by_site && SITE_LIMITED.includes(m.role)) for (const x of m.sites) sites.add(x);
  const coverage: QaCoverage[] = [];
  if (sites.size) coverage.push({ coverage: { sites: [...sites].sort() } });
  if (blindedRead || (project.blinded && m.unblinded)) coverage.push({ coverage: { unblinded: true } });
  return { ok: true, deps, coverage };
}

/** Whether `userId` can read everything a thread's Mira snapshots rest on, now: every pin and dependency, and the authors' coverage. */
export function qaSourcesReadable(db: OrgCtx, userId: string, threadId: string, projectId: string) {
  if (!qaPins(db, threadId).every((p) => db.canRead(userId, p.versionId))) return false;
  const cov = qaCoverage(db, threadId);
  if (!cov.length) return true;
  const project = db.project(projectId), m = project ? db.member(projectId, userId) : null;
  if (!project || !m) return false;
  return cov.every((c) => (!c.unblinded || m.unblinded) && (c.sites ?? []).every((siteId) => scopeReadable(m, { restrictBySite: !!project.restrict_by_site }, userId, { kind: "site", siteId }, false)));
}

/** Who among `users` could not read a snapshot with these dependencies and coverage (a named refusal, so the sharer can act on it). */
export function snapshotProblem(db: OrgCtx, users: string[], projectId: string, pins: { versionId: string; documentName?: string }[], coverage: QaCoverage[]) {
  const p = pinProblem(db, users, pins);
  if (p) return p;
  const project = db.project(projectId)!;
  for (const u of users) {
    const m = db.member(projectId, u);
    const ok = !!m && coverage.every(({ coverage: c }) => (!c.unblinded || m.unblinded) && (c.sites ?? []).every((siteId) => scopeReadable(m, { restrictBySite: !!project.restrict_by_site }, u, { kind: "site", siteId }, false)));
    if (!ok) return `${db.one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", u)?.name ?? "a recipient"} cannot read all the records, notes or unblinded information this answer may rest on: choose a reviewer with the same site and blinding access`;
  }
  return null;
}

export function qaMembersOk(db: OrgCtx, projectId: string, users: string[]) {
  for (const u of users) if (!db.member(projectId, u)) return fail(400, "every recipient must be a member of the project");
  return null;
}

export function qaInsertPost(db: OrgCtx, threadId: string, p: { kind: string; author: string; body: string; onBehalf?: string | null; channel?: string | null; saidDate?: string | null; evidence?: unknown[];
  sourceConversationId?: string | null; sourceRunId?: string | null; clientId?: string | null }) {
  const seq = Number(db.one<{ s: number }>("SELECT last_seq + 1 AS s FROM qa_threads WHERE id = ?", threadId)!.s), now = Date.now(), id = `qp-${crypto.randomUUID()}`;
  db.sql(`INSERT INTO qa_posts (id, thread_id, seq, kind, author_id, on_behalf, channel, said_date, body, evidence, source_conversation_id, source_run_id, client_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, threadId, seq, p.kind, p.author, p.onBehalf ?? null, p.channel ?? null, p.saidDate ?? null, p.body.slice(0, 20000),
    JSON.stringify(p.evidence ?? []), p.sourceConversationId ?? null, p.sourceRunId ?? null, p.clientId ?? null, now);
  db.sql("UPDATE qa_threads SET last_seq = ?, updated_at = ? WHERE id = ?", seq, now, threadId);
  db.sql("UPDATE qa_participants SET last_read_seq = ? WHERE thread_id = ? AND user_id = ?", seq, threadId, p.author);
  return { id, seq };
}

export function qaAdd(db: OrgCtx, threadId: string, users: string[], role: string, by: string, pending: boolean) {
  for (const u of users) db.sql(`INSERT INTO qa_participants (thread_id, user_id, role, pending, added_by, added_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(thread_id, user_id) DO UPDATE SET pending = MAX(pending, excluded.pending)`, threadId, u, role, pending ? 1 : 0, by, Date.now());
}

/**
 * A new Q&A thread. `direct`: a question to members (no model call). `manual`: a question and answer that happened elsewhere, recorded by
 * the CRA (the answer is a record of what someone said, not their confirmation; a member respondent may be asked to confirm). `review`: a
 * selected Mira answer snapshot (built by the Worker from the conversation turn) sent to reviewers. Only participants can read it.
 */
export async function createQa(db: OrgCtx, actor: string, projectId: string, x: { origin: "direct" | "manual" | "review"; question: string; title?: string | null; recipients?: string[]; siteIds?: string[];
  questioner?: string | null; questionDate?: string | null; channel?: string | null; answer?: { body: string; onBehalf?: string | null; saidDate?: string | null; channel?: string | null } | null;
  confirmer?: string | null; ai?: { body: string; evidence: QaPin[]; conversationId: string; runId: string; instructions?: string | null } | null; clientId?: string | null }) {
  const a = db.requireProject(actor, projectId, "doc.read");
  if (!a) return NOT_FOUND;
  if (a === "denied") return DENIED;
  const question = x.question.trim();
  if (!question) return fail(400, "a question is required");
  const recipients = [...new Set((x.recipients ?? []).filter((u) => u !== actor))];
  const bad = qaMembersOk(db, projectId, [...recipients, ...(x.confirmer ? [x.confirmer] : [])]);
  if (bad) return bad;
  if (x.origin === "direct" && !recipients.length) return fail(400, "choose who should answer (or ask Mira in a conversation)");
  let aiEvidence: QaEvidence[] = [];
  if (x.ai) {
    const sc = snapshotScope(db, actor, projectId, x.ai.conversationId);
    if (!sc.ok) return sc;
    const deps = sc.deps.filter((d) => !x.ai!.evidence.some((p) => p.versionId === d.versionId));
    const p = snapshotProblem(db, [actor, ...recipients, ...(x.confirmer ? [x.confirmer] : [])], projectId, [...x.ai.evidence, ...deps], sc.coverage);
    if (p) return fail(409, p);
    aiEvidence = [...x.ai.evidence, ...deps, ...sc.coverage];
  }
  const known = new Set(db.sql<{ id: string }>("SELECT id FROM sites WHERE project_id = ?", projectId).map((s) => s.id));
  if ((x.siteIds ?? []).some((s) => !known.has(s))) return fail(400, "unknown site");
  if (x.clientId) { const dup = db.one<{ thread_id: string }>("SELECT thread_id FROM qa_posts WHERE client_id = ?", x.clientId); if (dup) return { ok: true as const, threadId: dup.thread_id, duplicate: true }; }
  const id = `qa-${crypto.randomUUID()}`, now = Date.now(), userTitle = (x.title ?? "").trim().slice(0, 120);
  db.storage.transactionSync(() => {
    db.sql(`INSERT INTO qa_threads (id, project_id, title, title_source, question, status, visibility, sites, origin, questioner, question_date, question_channel, source_conversation_id, user_fields, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'participants', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, projectId, userTitle || question.split("\n")[0]!.slice(0, 60), userTitle ? "user" : "auto", question,
      x.answer || x.ai ? "answered" : "open", JSON.stringify(x.siteIds ?? []), x.origin, x.questioner ?? null, x.questionDate ?? null, x.channel ?? null, x.ai?.conversationId ?? null,
      JSON.stringify([...(userTitle ? ["title"] : []), ...(x.siteIds?.length ? ["sites"] : [])]), actor, now, now);
    qaAdd(db, id, [actor], "asker", actor, false);
    qaInsertPost(db, id, { kind: "question", author: actor, body: question, onBehalf: x.questioner ?? null, channel: x.channel ?? null, saidDate: x.questionDate ?? null, clientId: x.clientId ?? null });
    if (x.answer) qaInsertPost(db, id, { kind: "recorded_answer", author: actor, body: x.answer.body, onBehalf: x.answer.onBehalf ?? null, saidDate: x.answer.saidDate ?? null, channel: x.answer.channel ?? null });
    if (x.ai) {
      qaInsertPost(db, id, { kind: "ai_answer", author: actor, body: x.ai.body, evidence: aiEvidence, sourceConversationId: x.ai.conversationId, sourceRunId: x.ai.runId });
      qaInsertPost(db, id, { kind: "review_request", author: actor, body: x.ai.instructions?.trim() || "Mira의 답변을 검토해 주세요." });
    }
    qaAdd(db, id, recipients, x.ai ? "reviewer" : "recipient", actor, true);
    if (x.confirmer) qaAdd(db, id, [x.confirmer], "confirmer", actor, true);
  });
  db.audit(actor, "qa.create", projectId, id, { origin: x.origin, recipients, confirmer: x.confirmer ?? null, pins: x.ai?.evidence.length ?? 0 });
  await db.storage.setAlarm(Date.now());
  return { ok: true as const, threadId: id };
}

/** A message in a thread. Answers move an open thread to answered; a clarification waits on the asker; a review request adds reviewers. */
export async function postQa(db: OrgCtx, actor: string, threadId: string, x: { kind: "answer" | "recorded_answer" | "comment" | "clarification" | "review_request" | "ai_answer"; body: string; onBehalf?: string | null;
  channel?: string | null; saidDate?: string | null; recipients?: string[]; clientId?: string | null; ai?: { evidence: QaPin[]; conversationId: string; runId: string } | null }) {
  const t = db.one("SELECT * FROM qa_threads WHERE id = ?", threadId);
  if (!t || !qaReadable(db, actor, t)) return NOT_FOUND;
  if (!x.body.trim()) return fail(400, "write something");
  if (x.clientId && db.one("SELECT 1 FROM qa_posts WHERE client_id = ?", x.clientId)) return { ok: true as const, duplicate: true };
  const recipients = [...new Set((x.recipients ?? []).filter((u) => u !== actor))];
  const bad = qaMembersOk(db, String(t.project_id), recipients);
  if (bad) return bad;
  const readers = [...new Set([...db.sql<{ user_id: string }>("SELECT user_id FROM qa_participants WHERE thread_id = ?", threadId).map((p) => p.user_id), actor, ...recipients])];
  if (t.visibility !== "participants" && x.ai) return fail(409, "a published Q&A takes no new Mira analysis: start a new thread");
  let aiEvidence: QaEvidence[] = [];
  if (x.ai) {
    const sc = snapshotScope(db, actor, String(t.project_id), x.ai.conversationId);
    if (!sc.ok) return sc;
    aiEvidence = [...x.ai.evidence, ...sc.deps.filter((d) => !x.ai!.evidence.some((p) => p.versionId === d.versionId)), ...sc.coverage];
  }
  const p = snapshotProblem(db, readers, String(t.project_id), [...qaPins(db, threadId), ...aiEvidence.filter((e): e is QaPin | QaDependency => !!(e as { versionId?: string }).versionId)],
    [...qaCoverage(db, threadId).map((coverage) => ({ coverage })), ...aiEvidence.filter((e): e is QaCoverage => !!(e as QaCoverage).coverage)]);
  if (p) return fail(409, p);
  const post = db.storage.transactionSync(() => {
    qaAdd(db, threadId, [actor], "participant", actor, false);
    const r = qaInsertPost(db, threadId, { kind: x.kind, author: actor, body: x.body.trim(), onBehalf: x.onBehalf ?? null, channel: x.channel ?? null, saidDate: x.saidDate ?? null, clientId: x.clientId ?? null,
      evidence: x.ai ? aiEvidence : undefined, sourceConversationId: x.ai?.conversationId ?? null, sourceRunId: x.ai?.runId ?? null });
    db.sql("UPDATE qa_participants SET pending = 0 WHERE thread_id = ? AND user_id = ? AND role <> 'confirmer'", threadId, actor);
    if ((x.kind === "answer" || x.kind === "recorded_answer" || x.kind === "ai_answer") && t.status === "open") db.sql("UPDATE qa_threads SET status = 'answered' WHERE id = ?", threadId);
    if (x.kind === "clarification") db.sql("UPDATE qa_participants SET pending = 1 WHERE thread_id = ? AND role = 'asker'", threadId);
    if (recipients.length) qaAdd(db, threadId, recipients, x.kind === "review_request" ? "reviewer" : "recipient", actor, true);
    return r;
  });
  return { ok: true as const, postId: post.id, seq: post.seq };
}

/**
 * Confirmation of one answer: 'direct' when the person who gave the answer confirms it (its author, or the member asked to confirm a
 * recorded answer), 'recorded' when someone else records it as the answer, 'reviewed' when a person accepts Mira's answer. The stated
 * authority (PM, Medical Monitor, Sponsor...) is the confirmer's statement; a PM's answer is not by itself a medical decision.
 */
export async function confirmQa(db: OrgCtx, actor: string, threadId: string, x: { postId: string; authority?: string | null }) {
  const t = db.one("SELECT * FROM qa_threads WHERE id = ?", threadId);
  const me = t ? qaParticipant(db, threadId, actor) : undefined;
  if (!t || !me || !qaReadable(db, actor, t)) return NOT_FOUND;
  const p = db.one("SELECT * FROM qa_posts WHERE id = ? AND thread_id = ?", x.postId, threadId);
  if (!p || !["answer", "recorded_answer", "ai_answer"].includes(String(p.kind))) return fail(400, "choose an answer to confirm");
  if (t.status === "superseded") return fail(409, "this Q&A was superseded");
  // A published answer is pinned (its post, confirmation and applicability): confirming another answer never replaces it implicitly.
  if (t.status === "published") return fail(409, "this answer is published: to replace it, record the new answer in a new Q&A and supersede this one");
  const confirmation = p.kind === "ai_answer" ? "reviewed" : (p.kind === "answer" && p.author_id === actor) || (p.kind === "recorded_answer" && me.role === "confirmer") ? "direct" : "recorded";
  const now = Date.now(), authority = (x.authority ?? "").trim().slice(0, 80) || null;
  db.storage.transactionSync(() => {
    db.sql("UPDATE qa_threads SET status = 'confirmed', confirmed_post_id = ?, confirmed_by = ?, confirmed_at = ?, confirmation = ?, authority = ?, updated_at = ? WHERE id = ?",
      x.postId, actor, now, confirmation, authority, now, threadId);
    qaInsertPost(db, threadId, { kind: "confirmation", author: actor, body: `답변 확정 (${confirmation === "direct" ? "답변자 본인 확인" : confirmation === "reviewed" ? "Mira 답변 검토·채택" : "기록자 확인"}${authority ? ` · ${authority}` : ""})` });
    db.sql("UPDATE qa_participants SET pending = 0 WHERE thread_id = ? AND user_id = ?", threadId, actor);
  });
  db.audit(actor, "qa.confirm", String(t.project_id), threadId, { postId: x.postId, confirmation, authority });
  return { ok: true as const, confirmation };
}

/** Explicit publication of a confirmed answer as project knowledge, at a scope the pinned evidence allows. Never automatic. */
export async function publishQa(db: OrgCtx, actor: string, threadId: string, x: { scope: "project" | "site"; siteId?: string | null; applicability?: string | null }) {
  const t = db.one("SELECT * FROM qa_threads WHERE id = ?", threadId);
  if (!t || !qaReadable(db, actor, t)) return NOT_FOUND;
  if (!projectAllows(db.member(String(t.project_id), actor)?.role, "record.approve")) return DENIED;
  if (!t.confirmed_post_id) return fail(409, "confirm an answer before publishing");
  // F5: a publication is pinned (scope, applicability, publisher, time); changing it means a new Q&A that supersedes this one.
  // Publication is only from the confirmed state: a published or superseded thread keeps its historical publication (closure F5).
  if (t.status === "superseded") return fail(409, "this Q&A was superseded: its historical publication stays as it was");
  if (t.status === "published") return fail(409, "already published: to change its scope or applicability, record a new Q&A and supersede this one");
  if (t.status !== "confirmed") return fail(409, "confirm an answer before publishing");
  if (x.scope === "site" && !db.one("SELECT 1 FROM sites WHERE id = ? AND project_id = ?", x.siteId ?? "", String(t.project_id))) return fail(400, "unknown site");
  const pins = qaPins(db, threadId);
  if (pins.some((p) => !!db.one<{ blinded: number }>("SELECT d.blinded FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", p.versionId)?.blinded)) return fail(409, "answers resting on blinded sources stay with their participants");
  const constraint = Records.accessConstraint(db, [...new Set(pins.map((p) => p.versionId))].map((versionId) => ({ versionId, name: "", visibility: "project" as const, siteId: null, site: null, blinded: false, taskUpload: false })));
  if (!constraint) return fail(400, "the cited sources span several sites: publish separate site answers");
  if (constraint.kind === "site" && (x.scope !== "site" || x.siteId !== constraint.siteId)) return fail(400, "the cited sources are site-restricted: publish to that site");
  // An answer made under a narrower coverage (one site's records; unblinded information) is published no wider than that coverage.
  const cov = qaCoverage(db, threadId);
  if (cov.some((c) => c.unblinded)) return fail(409, "this answer may rest on unblinded information: it stays with its participants");
  const covSites = [...new Set(cov.flatMap((c) => c.sites ?? []))];
  if (covSites.length > 1 || (covSites.length === 1 && (x.scope !== "site" || x.siteId !== covSites[0]))) return fail(400, covSites.length === 1 ? "this answer may rest on one site's records: publish to that site" : "this answer may rest on several sites' records: it stays with its participants");
  const now = Date.now();
  db.sql("UPDATE qa_threads SET status = 'published', visibility = ?, site_id = ?, applicability = ?, published_by = ?, published_at = ?, updated_at = ? WHERE id = ?",
    x.scope, x.scope === "site" ? x.siteId! : null, (x.applicability ?? "").trim().slice(0, 300) || null, actor, now, now, threadId);
  db.audit(actor, "qa.publish", String(t.project_id), threadId, { scope: x.scope, siteId: x.siteId ?? null, postId: String(t.confirmed_post_id), applicability: (x.applicability ?? "").trim().slice(0, 300) || null });
  return { ok: true as const };
}

/** A newer answer replaces this one (kept, marked superseded, linked); never deleted. */
export async function supersedeQa(db: OrgCtx, actor: string, threadId: string, by: string) {
  const t = db.one("SELECT * FROM qa_threads WHERE id = ?", threadId), n = db.one("SELECT * FROM qa_threads WHERE id = ?", by);
  if (!t || !n || t.project_id !== n.project_id || threadId === by || !qaReadable(db, actor, t) || !qaReadable(db, actor, n)) return NOT_FOUND;
  if (!projectAllows(db.member(String(t.project_id), actor)?.role, "record.approve")) return DENIED;
  if (t.status === "superseded") return fail(409, "already superseded: its supersession stays as recorded");
  db.sql("UPDATE qa_threads SET status = 'superseded', superseded_by = ?, updated_at = ? WHERE id = ?", by, Date.now(), threadId);
  db.audit(actor, "qa.supersede", String(t.project_id), threadId, { by });
  return { ok: true as const };
}

export async function updateQaMeta(db: OrgCtx, actor: string, threadId: string, x: { title?: string; category?: string | null; tags?: string[]; siteIds?: string[] }) {
  const t = db.one("SELECT * FROM qa_threads WHERE id = ?", threadId);
  if (!t || !qaReadable(db, actor, t) || !qaParticipant(db, threadId, actor)) return NOT_FOUND;
  const fields = new Set(JSON.parse(String(t.user_fields)) as string[]);
  if (x.title !== undefined) fields.add("title");
  if (x.category !== undefined) fields.add("category");
  if (x.tags) fields.add("tags");
  if (x.siteIds) fields.add("sites");
  const known = new Set(db.sql<{ id: string }>("SELECT id FROM sites WHERE project_id = ?", String(t.project_id)).map((s) => s.id));
  if (x.siteIds?.some((s) => !known.has(s))) return fail(400, "unknown site");
  const title = x.title?.trim().slice(0, 120) || null;
  db.sql(`UPDATE qa_threads SET title = COALESCE(?, title), title_source = CASE WHEN ? IS NULL THEN title_source ELSE 'user' END, category = CASE WHEN ? THEN ? ELSE category END,
    tags = COALESCE(?, tags), sites = COALESCE(?, sites), user_fields = ?, updated_at = ? WHERE id = ?`, title, title,
    x.category !== undefined ? 1 : 0, x.category ?? null, x.tags ? JSON.stringify(x.tags.slice(0, 10)) : null, x.siteIds ? JSON.stringify(x.siteIds) : null, JSON.stringify([...fields]), Date.now(), threadId);
  return { ok: true as const };
}

export function qaSummary(db: OrgCtx, actor: string, t: Row) {
  const me = qaParticipant(db, String(t.id), actor);
  const name = (u: unknown) => (u ? db.one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(u))?.name ?? null : null);
  return { id: String(t.id), projectId: String(t.project_id), title: String(t.title), titleSource: String(t.title_source), question: String(t.question).slice(0, 400), status: String(t.status),
    visibility: String(t.visibility), site: t.site_id ? { id: String(t.site_id), label: db.siteLabel(String(t.site_id)) } : null,
    sites: (JSON.parse(String(t.sites)) as string[]).map((id) => ({ id, label: db.siteLabel(id) })), category: (t.category as string | null) ?? null, tags: JSON.parse(String(t.tags)) as string[],
    origin: String(t.origin), confirmation: (t.confirmation as string | null) ?? null, authority: (t.authority as string | null) ?? null, applicability: (t.applicability as string | null) ?? null,
    supersededBy: (t.superseded_by as string | null) ?? null, createdBy: name(t.created_by), createdAt: Number(t.created_at), updatedAt: Number(t.updated_at),
    me: me ? { role: me.role, pending: !!me.pending, unread: Number(t.last_seq) - Number(me.last_read_seq) } : null };
}

/** One thread with its messages; opening it marks it read. Pinned evidence is shown as available only to readers who can open it now. */
export async function getQa(db: OrgCtx, actor: string, threadId: string) {
  const t = db.one("SELECT * FROM qa_threads WHERE id = ?", threadId);
  if (!t || !qaReadable(db, actor, t)) return NOT_FOUND;
  const name = (u: unknown) => (u ? db.one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(u))?.name ?? null : null);
  const posts = db.sql("SELECT * FROM qa_posts WHERE thread_id = ? ORDER BY seq", threadId).map((p) => ({ id: String(p.id), seq: Number(p.seq), kind: String(p.kind), author: name(p.author_id),
    authorId: String(p.author_id), onBehalf: (p.on_behalf as string | null) ?? null, channel: (p.channel as string | null) ?? null, saidDate: (p.said_date as string | null) ?? null, body: String(p.body),
    evidence: (JSON.parse(String(p.evidence)) as QaEvidence[]).filter((e): e is QaPin => !!(e as QaPin).reference).map((e) => ({ documentName: e.documentName, location: e.location, reference: e.reference, versionId: e.versionId, available: !!db.canRead(actor, e.versionId) })),
    conversationId: p.author_id === actor ? (p.source_conversation_id as string | null) ?? null : null, at: Number(p.created_at) }));
  const participants = db.sql<{ user_id: string; role: string; pending: number }>("SELECT user_id, role, pending FROM qa_participants WHERE thread_id = ?", threadId)
    .map((p) => ({ userId: p.user_id, name: name(p.user_id), role: p.role, pending: !!p.pending }));
  const summary = qaSummary(db, actor, t);
  db.sql("UPDATE qa_participants SET last_read_seq = ? WHERE thread_id = ? AND user_id = ?", Number(t.last_seq), threadId, actor);
  return { ok: true as const, thread: { ...summary, question: String(t.question), questioner: (t.questioner as string | null) ?? null, questionDate: (t.question_date as string | null) ?? null,
    questionChannel: (t.question_channel as string | null) ?? null, confirmedPostId: (t.confirmed_post_id as string | null) ?? null, confirmedBy: name(t.confirmed_by), confirmedAt: (t.confirmed_at as number | null) ?? null,
    publishedBy: name(t.published_by), publishedAt: (t.published_at as number | null) ?? null, userFields: JSON.parse(String(t.user_fields)) as string[] }, posts, participants };
}

/** Threads: inbox (waiting on me or unread), mine (I take part), published (project knowledge I may read), or all I can read. Paged, checked per row. */
export async function listQa(db: OrgCtx, actor: string, projectId: string | null, f: { view?: "inbox" | "mine" | "published" | "all"; statuses?: string[]; category?: string; siteIds?: string[]; query?: string; cursor?: { at: number; id: string } | null; limit?: number }) {
  if (!db.orgRole(actor)) return DENIED;
  if (projectId && !db.member(projectId, actor)) return NOT_FOUND;
  const limit = Math.max(1, Math.min(f.limit ?? 30, 100));
  const where = ["t.project_id IN (SELECT project_id FROM project_members WHERE user_id = ?)"], args: SqlStorageValue[] = [actor];
  if (projectId) { where.push("t.project_id = ?"); args.push(projectId); }
  const part = "EXISTS (SELECT 1 FROM qa_participants q WHERE q.thread_id = t.id AND q.user_id = ?";
  if (f.view === "inbox") { where.push(`${part} AND (q.pending = 1 OR q.last_read_seq < t.last_seq))`); args.push(actor); }
  else if (f.view === "mine") { where.push(`${part})`); args.push(actor); }
  else if (f.view === "published") where.push("t.status = 'published'");
  else { where.push(`(${part}) OR t.visibility <> 'participants')`); args.push(actor); }
  if (f.statuses?.length) { where.push(`t.status IN (${f.statuses.map(() => "?").join(",")})`); args.push(...f.statuses); }
  if (f.category) { where.push("t.category = ?"); args.push(f.category); }
  if (f.siteIds?.length) { const q = f.siteIds.map(() => "?").join(","); where.push(`(t.site_id IN (${q}) OR EXISTS (SELECT 1 FROM json_each(t.sites) j WHERE j.value IN (${q})))`); args.push(...f.siteIds, ...f.siteIds); }
  for (const w of (f.query ?? "").toLowerCase().split(/\s+/).filter((x) => x.length > 1).slice(0, 6)) {
    where.push("(instr(lower(t.title || ' ' || t.question || ' ' || t.tags), ?) > 0 OR EXISTS (SELECT 1 FROM qa_posts p WHERE p.thread_id = t.id AND instr(lower(p.body), ?) > 0))"); args.push(w, w);
  }
  const out: (ReturnType<OrganizationStore["qaSummaryPublic"]> & { project: { id: string; name: string | null } })[] = [];
  let cursor = f.cursor ?? null, more = false;
  for (let round = 0; round < 10 && out.length < limit; round++) {
    const w = [...where], a = [...args];
    if (cursor) { w.push("(t.updated_at, t.id) < (?, ?)"); a.push(cursor.at, cursor.id); }
    const rows = db.sql(`SELECT t.* FROM qa_threads t WHERE ${w.join(" AND ")} ORDER BY t.updated_at DESC, t.id DESC LIMIT ?`, ...a, limit + 1);
    more = rows.length > limit;
    for (const t of rows.slice(0, limit)) {
      cursor = { at: Number(t.updated_at), id: String(t.id) };
      if (qaReadable(db, actor, t)) out.push({ ...qaSummary(db, actor, t), project: { id: String(t.project_id), name: (db.project(String(t.project_id))?.name as string | undefined) ?? null } });
      if (out.length >= limit) break;
    }
    if (!more) break;
  }
  return { ok: true as const, threads: out, next: more || out.length >= limit ? cursor : null };
}

export function qaSummaryPublic(db: OrgCtx, actor: string, t: Row) { return qaSummary(db, actor, t); }

/**
 * Q&A counts for the project overview (review 2026-12-12 M3): every thread the reader may read in the project (same readability as listQa's
 * "all" view, checked per row), counted by status, plus the threads waiting on the reader. Not paged, so counts never stop at the first page.
 */
export function qaCounts(db: OrgCtx, actor: string, projectId: string) {
  if (!db.member(projectId, actor)) return NOT_FOUND;
  const rows = db.sql(`SELECT t.*, (SELECT q.pending FROM qa_participants q WHERE q.thread_id = t.id AND q.user_id = ?) AS my_pending FROM qa_threads t
    WHERE t.project_id = ? AND (t.visibility <> 'participants' OR EXISTS (SELECT 1 FROM qa_participants q WHERE q.thread_id = t.id AND q.user_id = ?))`, actor, projectId, actor);
  const byStatus: Record<string, number> = {};
  let mine = 0;
  for (const t of rows) {
    if (!qaReadable(db, actor, t)) continue;
    byStatus[String(t.status)] = (byStatus[String(t.status)] ?? 0) + 1;
    if (Number(t.my_pending) === 1) mine++;
  }
  return { ok: true as const, byStatus, mine };
}

/** Think's Q&A retrieval: published answers the user may read (confirmed knowledge, to be checked for current applicability), newest first. */
export async function agentQa(db: OrgCtx, actor: string, conversationId: string, f: { query?: string; sites?: string[] }) {
  const c = db.one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ? AND status != 'deleted'", conversationId);
  if (!c || c.user_id !== actor) return NOT_FOUND;
  const r = await db.self.listQa(actor, c.project_id, { view: "published", siteIds: Notes.siteIdsByName(db, c.project_id, f.sites ?? []), query: f.query, limit: 8 });
  if (!r.ok) return r;
  if (r.threads.length) db.audit(actor, "qa.agent_read", c.project_id, conversationId, { threads: r.threads.map((t) => t.id), sites: [...new Set(r.threads.filter((t) => t.visibility === "site" && t.site).map((t) => t.site!.id))] });
  const out = [];
  for (const s of r.threads) {
    const t = db.one("SELECT * FROM qa_threads WHERE id = ?", s.id)!;
    const answer = t.confirmed_post_id ? db.one("SELECT * FROM qa_posts WHERE id = ?", String(t.confirmed_post_id)) : undefined;
    const pins = answer ? (JSON.parse(String(answer.evidence)) as QaEvidence[]).filter((e): e is QaPin => !!(e as QaPin).reference && !!db.canRead(actor, (e as QaPin).versionId)) : [];
    out.push({ qaId: s.id, title: s.title, question: String(t.question).slice(0, 1500), answer: answer ? String(answer.body).slice(0, 2000) : null,
      answeredBy: answer ? (answer.on_behalf as string | null) ?? ((m) => m?.name || m?.email || null)(db.one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", String(answer.author_id))) : null,
      answerKind: answer ? String(answer.kind) : null, answerDate: answer ? (answer.said_date as string | null) ?? seoulDate(Number(answer.created_at)) : null,
      confirmation: s.confirmation, authority: s.authority, applicability: s.applicability, scope: s.visibility, site: s.site?.label ?? null,
      publishedAt: t.published_at ? seoulDate(Number(t.published_at)) : null, evidence: pins.map((e) => ({ documentName: e.documentName, location: e.location })) });
  }
  return { ok: true as const, qa: out };
}
