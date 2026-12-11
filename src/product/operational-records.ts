// Operational Records beyond the Contact Log: Issues, Actions and Decisions (Slice 3). They share the Contact Log's table, project/site scope
// model, proposal → CRA approval path, audit and filtered query (organization.ts); this module holds their content and the per-kind dispatch.
//
// Sources. An operational record rests on cited evidence: a bare `ev-NNNN` is a citation made in the PROPOSING conversation (citeText,
// readDocument); `rec-<id>:ev-NNNN` borrows a citation from an approved record (typically a Contact Log found with findRecords), so a record
// rests on what the CRA already approved without re-reading the note. The store qualifies every bare reference with the proposal's own id
// when it saves it, so references never collide across conversations or revisions.
//
// Lifecycle. A record changes through an UPDATE proposal (the same tools with `updates: <recordId>`): the whole new content, a change note,
// and the CRA's approval; every approved content is kept as a revision. Closing (an action done or cancelled, an issue resolved or closed)
// must cite what shows it. Mira never invents an owner or a due date: a proposed action has neither.
//
// Dates (for the Project Timeline, which references records rather than copying them): issue occurredDate (the event), identifiedDate
// (awareness), resolvedDate; action due (planned) and completedDate (actual); decision decidedDate. Proposal and approval times are system
// times on the record.
import { z } from "zod";
import { ContactLogContent, isoDate, recordText as contactText, verifiedProblem as contactVerified } from "./communication-record";

export const RECORD_KINDS = ["contact_log", "issue", "action", "decision", "milestone"] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];
export const OPERATIONAL_KINDS = ["issue", "action", "decision", "milestone"] as const;
export const ISSUE_CATEGORIES = ["deviation", "safety", "consent", "data_quality", "investigational_product", "regulatory", "site_process", "other"] as const;
export const MILESTONE_CATEGORIES = ["contract", "startup", "regulatory", "irb", "site_activation", "site_visit", "enrollment", "reporting", "data_management", "closeout", "other"] as const;
export const VISIT_TYPES = ["SIV", "MV", "COV", "other"] as const;
export const STATES = { issue: ["open", "monitoring", "resolved", "closed"], action: ["open", "done", "cancelled"], decision: ["active", "superseded", "reversed"],
  milestone: ["planned", "in_progress", "done", "cancelled"] } as const;
/** States that end the record's open life (they must cite what shows it). */
export const CLOSED_STATES = new Set(["resolved", "closed", "done", "cancelled"]);
/** States that are no longer open work (the `open` filter): the closing states plus decisions that no longer apply. */
export const INACTIVE_STATES = [...CLOSED_STATES, "superseded", "reversed"];
export const FACT_TYPES = ["reported", "verified", "interpretation", "unresolved"] as const;
/** Contact Log item types an operational record may track (follow-ups, open questions, decisions). */
export const TRACKABLE_ITEMS = new Set(["action", "unresolved", "decision"]);

export const OREF = /^(ev-\d{4,6}|rec-[0-9a-f-]{36}:ev-\d{4,6})$/;
const oref = z.string().regex(OREF);
const text = (max: number) => z.string().trim().min(1).max(max);
const opt = (max: number) => z.string().trim().max(max).nullable().optional();
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const recordId = z.string().regex(/^rec-[0-9a-f-]{36}$/);
const userId = z.string().regex(/^u-[0-9a-f-]{36}$/);

const Fact = z.strictObject({
  type: z.enum(FACT_TYPES),
  text: text(1200),
  evidence: z.array(oref).max(6).describe("ev-NNNN cited in THIS conversation, or rec-<id>:ev-NNNN from an approved record found with findRecords."),
  reportedBy: opt(120).describe("reported: who said it."),
  verifiedAgainst: opt(240).describe("verified: the record it was checked against (cite it)."),
  occurredDate: opt(40).describe("When the event itself happened, as stated; null when not stated.")
});
/** A Contact Log item this record follows up: the log (approved, or proposed in this conversation) and the item's 0-based index. */
const Tracked = z.strictObject({ record: recordId, item: z.number().int().min(0).max(59), digest: z.string().regex(/^[0-9a-f]{16}$/).optional() });
const common = {
  title: text(200),
  sites: z.array(text(120)).max(20).default([]).describe("The sites the record is materially about, as the sources name them. Empty for a study-level record."),
  mentionedSites: z.array(text(120)).max(20).default([]).describe("Sites only mentioned in passing or of uncertain relevance (offered to the CRA, not preselected)."),
  facts: z.array(Fact).min(1).max(30).describe("The basis, each fact typed and cited: reported (who said it), verified (checked against a cited record), interpretation, unresolved."),
  stateEvidence: z.array(oref).max(6).default([]).describe("Required when the state is closing (resolved, closed, done, cancelled): the citations that show it."),
  tracks: z.array(Tracked).max(10).default([]).describe("The Contact Log items (action, unresolved or decision) this record follows up: {record: the log's recordId, item: the item's index}. Only links you are sure of; never because two records cite the same note."),
  limitations: opt(1200)
};
/** Ownership the CRA sets at approval (never Mira): a project member, or a confirmed external person; history is kept in revisions. */
const ownership = {
  ownerMember: userId.nullable().optional(),
  ownerExternal: z.boolean().optional()
};
const update = {
  updates: recordId.nullable().optional().describe("To change an EXISTING record (found with findRecords), its recordId: give the whole new content. Omit to propose a new record."),
  change: opt(600).describe("With updates: what changed and why, in one or two sentences.")
};

export const IssueContent = z.strictObject({
  ...common, ...ownership,
  category: z.enum(ISSUE_CATEGORIES),
  description: text(2000),
  state: z.enum(STATES.issue),
  subjects: z.array(text(40)).max(30).default([]).describe("Pseudonymous subject identifiers as the sources give them (never names)."),
  owner: opt(120).describe("The person responsible, ONLY as a source states it; null when not stated."),
  occurredDate: opt(40).describe("When the problem itself happened, as stated."),
  identifiedDate: opt(40).describe("When the team became aware of it (usually the contact or visit date)."),
  resolvedDate: opt(40).describe("When it was resolved, as stated; null while open."),
  resolution: opt(1200),
  reviewFlag: z.enum(["safety", "deviation", "consent", "privacy", "other"]).nullable().optional()
});
export const ActionContent = z.strictObject({
  ...common, ...ownership,
  description: text(2000),
  assignment: z.enum(["assigned", "proposed"]).describe("assigned = a source states someone took on or was given the task; proposed = Mira suggests it and nobody has agreed to it."),
  owner: opt(120).describe("ONLY as a source states it; null when not stated. Always null for a proposed action."),
  due: opt(40).describe("ONLY as a source states it (its own words, e.g. '12/19까지'); null when not stated. Always null for a proposed action."),
  dueDate: iso.describe("The stated due date as YYYY-MM-DD only when the source states a specific calendar date (year from the source's own dates); null for relative or vague deadlines ('before the visit'), when due is null, and for proposed actions."),
  state: z.enum(STATES.action),
  completedDate: opt(40).describe("When it was actually done, as stated; null otherwise."),
  issue: recordId.nullable().optional().describe("The issue this action addresses (an approved issue, or one proposed in this conversation).")
});
export const DecisionContent = z.strictObject({
  ...common,
  decision: text(1600).describe("What the parties decided, as the source states it. Mira's own recommendations are not decisions."),
  decidedBy: opt(160),
  decidedDate: opt(40),
  state: z.enum(STATES.decision),
  issue: recordId.nullable().optional()
});
export const MilestoneContent = z.strictObject({
  ...common, ...ownership,
  category: z.enum(MILESTONE_CATEGORIES),
  level: z.enum(["study", "site"]).describe("study: a study-level milestone (contract, first patient in, database lock); site: one site's milestone (SIV, IRB approval, a monitoring visit)."),
  visitType: z.enum(VISIT_TYPES).nullable().optional().describe("For site visits: SIV, MV (monitoring visit), COV (close-out visit) or other."),
  plannedDate: iso.describe("The ORIGINAL planned date (baseline) as YYYY-MM-DD, as a plan states it. Never changed by an update: a new plan goes in revisedPlannedDate."),
  revisedPlannedDate: iso.describe("The current revised planned date when a source states a change of plan; null when the plan has not changed."),
  revisionReason: opt(600),
  actualDate: iso.describe("When it actually happened, as a source states it (state done)."),
  owner: opt(120).describe("The responsible person ONLY as a source states it."),
  state: z.enum(STATES.milestone)
});
export type IssueContent = z.infer<typeof IssueContent>;
export type ActionContent = z.infer<typeof ActionContent>;
export type DecisionContent = z.infer<typeof DecisionContent>;
export type MilestoneContent = z.infer<typeof MilestoneContent>;
export type OperationalContent = IssueContent | ActionContent | DecisionContent | MilestoneContent;
export type AnyContent = ContactLogContent | OperationalContent;

/** Tool input schemas: the content plus the optional update target; ownership links are the CRA's, never Mira's. */
const noOwnership = { ownerMember: true, ownerExternal: true } as const;
export const ProposeIssue = IssueContent.omit(noOwnership).extend(update);
export const ProposeAction = ActionContent.omit(noOwnership).extend(update);
export const ProposeDecision = DecisionContent.extend(update);
export const ProposeMilestone = MilestoneContent.omit(noOwnership).extend(update);

const SCHEMA = { contact_log: ContactLogContent, issue: IssueContent, action: ActionContent, decision: DecisionContent, milestone: MilestoneContent } as const;

function operationalProblems(kind: string, c: OperationalContent): string | null {
  const bad = c.facts.findIndex((f) => f.type !== "interpretation" && !f.evidence.length);
  if (bad >= 0) return `facts.${bad}: ${c.facts[bad].type} facts need at least one evidence reference`;
  const unv = c.facts.findIndex((f) => f.type === "verified" && !f.verifiedAgainst);
  if (unv >= 0) return `facts.${unv}: verified facts must name what they were verified against`;
  if (CLOSED_STATES.has(c.state) && !c.stateEvidence.length) return `state ${c.state}: cite what shows it in stateEvidence`;
  if (kind === "action") {
    const a = c as ActionContent;
    if (a.assignment === "proposed" && (a.owner || a.due || a.dueDate)) return "a proposed action has no owner or due date: nobody has agreed to it";
    if (a.dueDate && !a.due) return "dueDate needs the stated deadline (due) it normalizes";
  }
  if (kind === "milestone") {
    const m = c as MilestoneContent;
    if (m.state === "done" && !m.actualDate) return "a done milestone states its actualDate";
    if (m.actualDate && m.state !== "done") return "actualDate is set only when the milestone is done";
    if (!m.plannedDate && !m.revisedPlannedDate && !m.actualDate) return "a milestone needs a planned, revised or actual date";
  }
  if ("ownerExternal" in c && c.ownerExternal && c.ownerMember) return "an owner is either a project member or external, not both";
  return null;
}

export function parseRecord(kind: string, content: unknown): { ok: true; content: AnyContent } | { ok: false; error: string } {
  const schema = SCHEMA[kind as RecordKind];
  if (!schema) return { ok: false, error: "unknown record kind" };
  const r = schema.safeParse(content);
  if (!r.success) return { ok: false, error: r.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  if (kind !== "contact_log") { const p = operationalProblems(kind, r.data as OperationalContent); if (p) return { ok: false, error: p }; }
  return { ok: true, content: r.data };
}

/** Every reference the content cites. */
export function recordRefs(kind: string, c: AnyContent): string[] {
  if (kind === "contact_log") return [...new Set((c as ContactLogContent).items.flatMap((i) => i.evidence))];
  const o = c as OperationalContent;
  return [...new Set([...o.facts.flatMap((f) => f.evidence), ...o.stateEvidence])];
}
/** The content with every reference rewritten (the store qualifies bare references with the proposal's id). */
export function mapRefs<T extends AnyContent>(kind: string, c: T, fn: (ref: string) => string): T {
  if (kind === "contact_log") { const x = c as ContactLogContent; return { ...x, items: x.items.map((i) => ({ ...i, evidence: i.evidence.map(fn) })) } as T; }
  const o = c as OperationalContent;
  return { ...o, facts: o.facts.map((f) => ({ ...f, evidence: f.evidence.map(fn) })), stateEvidence: o.stateEvidence.map(fn) } as T;
}
/** A verified statement must cite something other than the source it reports from (see communication-record.ts). */
export function verifiedProblem(kind: string, c: AnyContent, evidence: { reference: string; versionId: string }[]): string | null {
  if (kind === "contact_log") return contactVerified(c as ContactLogContent, evidence);
  const o = c as OperationalContent;
  const version = new Map(evidence.map((e) => [e.reference, e.versionId]));
  const other = new Set(o.facts.filter((f) => f.type !== "verified").flatMap((f) => f.evidence.map((r) => version.get(r))));
  const bad = o.facts.findIndex((f) => f.type === "verified" && !f.evidence.some((r) => { const v = version.get(r); return v && !other.has(v); }));
  return bad < 0 ? null : `facts.${bad}: a verified fact must cite the record it was checked against (a source other than the one reporting it); otherwise mark it reported`;
}
/** An action's calendar deadline: the normalized dueDate, or a stated due that is itself a full calendar date. Wording alone ("before the visit") is not a date. */
export const actionDueDate = (a: ActionContent) => isoDate(a.dueDate) ?? (a.due && /^\d{4}-\d{2}-\d{2}$/.test(a.due.trim()) ? a.due.trim() : null);
const milestoneCurrent = (m: MilestoneContent) => isoDate(m.revisedPlannedDate) ?? isoDate(m.plannedDate);

/**
 * The record's queryable columns. `date` is the list's sort date: contact date, issue awareness (else occurrence), action due, decision
 * date, milestone actual (else current plan). `dueDate` serves the overdue checks (action deadline, milestone current plan).
 */
export function recordColumns(kind: string, c: AnyContent) {
  if (kind === "contact_log") {
    const x = c as ContactLogContent;
    return { method: x.method as string | null, date: isoDate(x.contactDate), recordedDate: isoDate(x.recordedDate), state: null as string | null, dueDate: null as string | null,
      owner: null as string | null, text: contactText(x) };
  }
  const o = c as OperationalContent;
  const date = kind === "issue" ? isoDate((o as IssueContent).identifiedDate) ?? isoDate((o as IssueContent).occurredDate)
    : kind === "action" ? actionDueDate(o as ActionContent)
    : kind === "milestone" ? isoDate((o as MilestoneContent).actualDate) ?? milestoneCurrent(o as MilestoneContent)
    : isoDate((o as DecisionContent).decidedDate);
  const extra = kind === "issue" ? [(o as IssueContent).description, (o as IssueContent).category, (o as IssueContent).owner ?? "", ...(o as IssueContent).subjects]
    : kind === "action" ? [(o as ActionContent).description, (o as ActionContent).owner ?? ""]
    : kind === "milestone" ? [(o as MilestoneContent).category, (o as MilestoneContent).visitType ?? "", (o as MilestoneContent).owner ?? ""]
    : [(o as DecisionContent).decision, (o as DecisionContent).decidedBy ?? ""];
  return { method: null, date, recordedDate: null, state: o.state as string,
    dueDate: kind === "action" ? actionDueDate(o as ActionContent) : kind === "milestone" ? milestoneCurrent(o as MilestoneContent) : null,
    owner: "ownerMember" in o ? o.ownerMember ?? null : null,
    text: [o.title, ...o.sites, ...o.mentionedSites, ...extra, ...o.facts.map((f) => f.text)].join("\n").toLowerCase() };
}
/**
 * The dated facets of a record for the Timeline, each kept distinct (record_dates; rebuilt on every approval and revision). Only full
 * calendar dates are indexed; stated wording without a date stays in the record.
 */
export function recordDates(kind: string, c: AnyContent): { kind: string; date: string }[] {
  const out: [string, string | null | undefined][] = [];
  if (kind === "contact_log") { const x = c as ContactLogContent; out.push(["contact", isoDate(x.contactDate)], ["recorded", isoDate(x.recordedDate)]); }
  else if (kind === "issue") { const x = c as IssueContent; out.push(["occurred", isoDate(x.occurredDate)], ["identified", isoDate(x.identifiedDate)], ["resolved", isoDate(x.resolvedDate)]); }
  else if (kind === "action") { const x = c as ActionContent; out.push(["due", actionDueDate(x)], ["completed", isoDate(x.completedDate)]); }
  else if (kind === "decision") out.push(["decided", isoDate((c as DecisionContent).decidedDate)]);
  else if (kind === "milestone") { const x = c as MilestoneContent; out.push(["planned", isoDate(x.plannedDate)], ["revised", isoDate(x.revisedPlannedDate)], ["actual", isoDate(x.actualDate)]); }
  return out.filter((x): x is [string, string] => !!x[1]).map(([k, d]) => ({ kind: k, date: d }));
}
/** The issue an action or decision belongs to. */
export const linkedIssue = (kind: string, c: AnyContent) => (kind === "action" || kind === "decision" ? (c as ActionContent | DecisionContent).issue ?? null : null);
export const trackedItems = (kind: string, c: AnyContent) => (kind === "contact_log" ? [] : (c as OperationalContent).tracks ?? []);
export const ownable = (kind: string) => kind === "issue" || kind === "action" || kind === "milestone";
export const recordTitle = (kind: string, c: AnyContent) => (kind === "contact_log" ? (c as ContactLogContent).subject : (c as OperationalContent).title);
/** A short digest of a Contact Log item's text: an item link holds it so a link never lands on an item edited or shifted before approval. */
export function itemDigest(text: string) {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x01000193 + 2) >>> 0; }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
/**
 * Actual dates later than the as-of date (owner decision 2026-12-11): planned, revised and due dates may lie ahead, but when something
 * happened (contact, occurrence, awareness, completion, resolution, decision, an actual milestone date) cannot. The wording is kept and
 * the proposal flagged; approval is refused until the CRA corrects it.
 */
export function futureActualDates(kind: string, c: AnyContent, asOf: string): string[] {
  const out: string[] = [];
  const check = (label: string, d: string | null | undefined) => { const x = isoDate(d); if (x && x > asOf) out.push(`${label} ${x}`); };
  if (kind === "contact_log") {
    const x = c as ContactLogContent;
    check("contactDate", x.contactDate); check("recordedDate", x.recordedDate);
    x.items.forEach((i, n) => check(`items.${n}.occurredDate`, i.occurredDate));
    return out;
  }
  const o = c as OperationalContent;
  o.facts.forEach((f, n) => check(`facts.${n}.occurredDate`, f.occurredDate));
  if (kind === "issue") { const x = o as IssueContent; check("occurredDate", x.occurredDate); check("identifiedDate", x.identifiedDate); check("resolvedDate", x.resolvedDate); }
  if (kind === "action") check("completedDate", (o as ActionContent).completedDate);
  if (kind === "decision") check("decidedDate", (o as DecisionContent).decidedDate);
  if (kind === "milestone") check("actualDate", (o as MilestoneContent).actualDate);
  return out;
}
