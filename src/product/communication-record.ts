// Operational Records, first kind: the Contact Log (Slice 3). One record per contact (call, email, meeting, visit, message), proposed by
// Think from a registered communication source and approved, edited or rejected by the CRA. The same record shape is meant for later
// sources (an email thread, a call transcript): ingestion is "register the communication as a text version → Think reads and cites it
// (line citations, ev-NNNN) → proposal → CRA decision", so a new source type needs a registration path, not a new record or citation system.
//
// Epistemic states stay distinct (ADR-53): what someone REPORTED, what was VERIFIED against a named record, the author's or Mira's
// INTERPRETATION, a DECISION confirmed by the parties, an UNRESOLVED question, and a follow-up ACTION. Approval records that the CRA accepts
// the record as an account of the contact; it does not make a reported statement true.
import { z } from "zod";

export const RECORD_KINDS = ["contact_log"] as const;
export const CONTACT_METHODS = ["phone", "email", "meeting", "site_visit", "remote_visit", "message", "other", "unknown"] as const;
export const ITEM_TYPES = ["reported", "verified", "interpretation", "decision", "unresolved", "action"] as const;
export const REVIEW_FLAGS = ["safety", "deviation", "consent", "privacy", "other"] as const;
/** Operational topics of routine CRA communications (a contact may touch several). */
export const CONTACT_CATEGORIES = ["irb", "contract", "site_visit", "enrollment", "edc_query", "safety", "protocol_training", "payment", "cra_change", "documents", "investigational_product", "other"] as const;
const ref = z.string().regex(/^ev-\d{4,6}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const opt = (max: number) => z.string().trim().max(max).nullable().optional();

export const ContactLogContent = z.strictObject({
  method: z.enum(CONTACT_METHODS),
  contactDate: opt(40).describe("When the contact happened, as the source states it (YYYY-MM-DD when known; null when the source does not say)."),
  recordedDate: opt(40).describe("When the note, message or transcript was written, as the source states it; null when it does not say."),
  subject: text(200).describe("A short plain subject (no ev- references)."),
  direction: z.enum(["outgoing", "incoming", "both"]).nullable().optional().describe("outgoing = the CRA or sponsor side contacted the site or party; incoming = they contacted us; both = a two-way exchange both started; null when unclear."),
  categories: z.array(z.enum(CONTACT_CATEGORIES)).max(6).default([]).describe("The operational topics the contact covers (IRB, contract, site visit, enrollment, EDC query, safety, protocol or training, payment, CRA change, document delivery, investigational product, other). Routine contacts are records too."),
  responsibleCra: opt(120).describe("The CRA responsible for the site at the time of the contact, ONLY as the source states it; null otherwise."),
  sites: z.array(text(120)).max(20).default([]).describe("The study sites the contact is materially ABOUT (its findings, decisions or actions concern them), as the source names them (site number and/or institution). Empty for a study-level contact."),
  mentionedSites: z.array(text(120)).max(20).default([]).describe("Sites only mentioned in passing (a scheduling comparison, an aside) or whose relevance is uncertain. They are offered to the CRA as optional associations, not preselected."),
  participants: z.array(z.strictObject({ name: text(120), role: opt(120), organization: opt(160) })).max(20),
  items: z.array(z.strictObject({
    type: z.enum(ITEM_TYPES),
    text: text(1200),
    evidence: z.array(ref).max(6).describe("ev-NNNN references from citeText or readDocument of THIS conversation that support the item."),
    reportedBy: opt(120).describe("reported: who said it."),
    occurredDate: opt(40).describe("When the reported or decided event itself happened, as stated (not the contact date; null when not stated)."),
    verifiedAgainst: opt(240).describe("verified: the record or document it was checked against (cite it)."),
    assignment: z.enum(["assigned", "proposed"]).nullable().optional().describe("action (required): assigned = the source states that someone took on or was given this task; proposed = Mira suggests it and nobody has agreed to it."),
    owner: opt(120).describe("action: who must do it, ONLY as the source states it; null when not stated. Always null for a proposed action."),
    due: opt(40).describe("action: due date ONLY as the source states it; null when none was stated. Always null for a proposed action."),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().describe("action: the stated due as YYYY-MM-DD only when the source states a calendar date; null for vague or relative deadlines and for proposed actions."),
    followsUp: z.number().int().min(0).max(59).nullable().optional().describe("action: the index (0-based, in items) of the unresolved item this action follows up. The unresolved item stays in the record."),
    reviewFlag: z.enum(REVIEW_FLAGS).nullable().optional().describe("Set when a person must review the item: possible safety event, deviation, consent or privacy matter.")
  })).min(1).max(60),
  limitations: opt(1200).describe("What the source does not establish (missing date, unclear speaker, partial note).")
}).superRefine((c, ctx) => {
  c.items.forEach((item, i) => {
    if (item.type !== "interpretation" && !item.evidence.length) ctx.addIssue({ code: "custom", path: ["items", i, "evidence"], message: `${item.type} items need at least one evidence reference` });
    if (item.type === "verified" && !item.verifiedAgainst) ctx.addIssue({ code: "custom", path: ["items", i, "verifiedAgainst"], message: "verified items must name what they were verified against" });
    if (item.type === "action") {
      if (!item.assignment) ctx.addIssue({ code: "custom", path: ["items", i, "assignment"], message: "actions must say whether the source assigns them (assigned) or Mira suggests them (proposed)" });
      if (item.dueDate && !item.due) ctx.addIssue({ code: "custom", path: ["items", i, "dueDate"], message: "dueDate needs the stated deadline (due) it normalizes" });
      if (item.assignment === "proposed" && (item.owner || item.due || item.dueDate)) ctx.addIssue({ code: "custom", path: ["items", i], message: "a proposed action has no owner or due date: nobody has agreed to it" });
      if (item.followsUp != null && c.items[item.followsUp]?.type !== "unresolved") ctx.addIssue({ code: "custom", path: ["items", i, "followsUp"], message: "followsUp must be the index of an unresolved item" });
    } else if (item.assignment || item.followsUp != null) ctx.addIssue({ code: "custom", path: ["items", i], message: "assignment and followsUp apply to actions only" });
  });
});
export type ContactLogContent = z.infer<typeof ContactLogContent>;

// Dates (kept distinct for the future Project Timeline, which will reference records rather than copy them): contactDate is when the
// communication happened (the awareness date of what it reported); recordedDate when its source was written; item.occurredDate when a
// reported or decided event itself happened; action.due a planned date. Approval (decided_at) and proposal times are system times on the
// record. A completed-action date belongs to the later Actions records, not to the Contact Log.
/** The sortable form of a stated date (YYYY-MM-DD), or null when the source gives none or only a partial date. */
export const isoDate = (d: string | null | undefined) => (d && /^\d{4}-\d{2}-\d{2}/.test(d.trim()) ? d.trim().slice(0, 10) : null);

/** The evidence a record keeps: a copy of the conversation's evidence record, so it resolves outside that private conversation. */
export type RecordEvidence = { reference: string; versionId: string; sha256: string; documentName: string; location: string;
  selection: Record<string, unknown>; textSha256: string; reader: string };

export const recordText = (c: ContactLogContent) => [c.subject, ...(c.categories ?? []), c.responsibleCra ?? "", ...c.sites, ...(c.mentionedSites ?? []), ...c.participants.map((p) => [p.name, p.role, p.organization].filter(Boolean).join(" ")),
  ...c.items.map((i) => [i.text, i.owner ?? "", i.reportedBy ?? ""].join(" "))].join("\n").toLowerCase();

export function parseContent(kind: string, content: unknown): { ok: true; content: ContactLogContent } | { ok: false; error: string } {
  if (kind !== "contact_log") return { ok: false, error: "unknown record kind" };
  const r = ContactLogContent.safeParse(content);
  return r.success ? { ok: true, content: r.data } : { ok: false, error: r.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
}

/**
 * A verified item must cite something other than the communication itself: at least one version that the record's other items do not
 * cite (the record or document it was checked against). A note's own words are reported, never verified.
 */
export function verifiedProblem(c: ContactLogContent, evidence: { reference: string; versionId: string }[]): string | null {
  const version = new Map(evidence.map((e) => [e.reference, e.versionId]));
  const communication = new Set(c.items.filter((i) => i.type !== "verified").flatMap((i) => i.evidence.map((r) => version.get(r))));
  const bad = c.items.findIndex((i) => i.type === "verified" && !i.evidence.some((r) => { const v = version.get(r); return v && !communication.has(v); }));
  return bad < 0 ? null : `items.${bad}: a verified item must cite the record it was checked against (a source other than the communication); otherwise mark it reported`;
}

export const referencesOf = (c: ContactLogContent) => [...new Set(c.items.flatMap((i) => i.evidence))];
