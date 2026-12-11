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
const ref = z.string().regex(/^ev-\d{4,6}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const opt = (max: number) => z.string().trim().max(max).nullable().optional();

export const ContactLogContent = z.strictObject({
  method: z.enum(CONTACT_METHODS),
  contactDate: opt(40).describe("When the contact happened, as the source states it (YYYY-MM-DD when known; null when the source does not say)."),
  recordedDate: opt(40).describe("When the note, message or transcript was written, as the source states it; null when it does not say."),
  subject: text(200),
  sites: z.array(text(120)).max(20).default([]).describe("Every study site the contact concerns, as the source names it (site number and/or institution). Empty for a study-level contact."),
  participants: z.array(z.strictObject({ name: text(120), role: opt(120), organization: opt(160) })).max(20),
  items: z.array(z.strictObject({
    type: z.enum(ITEM_TYPES),
    text: text(1200),
    evidence: z.array(ref).max(6).describe("ev-NNNN references from citeText or readDocument of THIS conversation that support the item."),
    reportedBy: opt(120).describe("reported: who said it."),
    occurredDate: opt(40).describe("When the reported or decided event itself happened, as stated (not the contact date; null when not stated)."),
    verifiedAgainst: opt(240).describe("verified: the record or document it was checked against (cite it)."),
    owner: opt(120).describe("action: who must do it."),
    due: opt(40).describe("action: due date as stated; null when none was stated."),
    reviewFlag: z.enum(REVIEW_FLAGS).nullable().optional().describe("Set when a person must review the item: possible safety event, deviation, consent or privacy matter.")
  })).min(1).max(60),
  limitations: opt(1200).describe("What the source does not establish (missing date, unclear speaker, partial note).")
}).superRefine((c, ctx) => {
  c.items.forEach((item, i) => {
    if (item.type !== "interpretation" && !item.evidence.length) ctx.addIssue({ code: "custom", path: ["items", i, "evidence"], message: `${item.type} items need at least one evidence reference` });
    if (item.type === "verified" && !item.verifiedAgainst) ctx.addIssue({ code: "custom", path: ["items", i, "verifiedAgainst"], message: "verified items must name what they were verified against" });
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

export const recordText = (c: ContactLogContent) => [c.subject, ...c.sites, ...c.participants.map((p) => [p.name, p.role, p.organization].filter(Boolean).join(" ")),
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
