// Required-content correction (S4 VEILWATER carry-forward; Product Foundation plan §11). Pure; tested under Node.
//
// Three different things are kept apart:
//   1. the proposal's contract: what the document must contain, each item with a basis (owner_reserved, to_resolve_from_sources, specified);
//   2. the Writer's report (required-content.json): what it says it included, left as a placeholder or blocked, and whether it verified the
//      value in the supplied sources. This is a claim by the Writer, NOT proof;
//   3. the platform's document check: whether an "included" value's exact text occurs in the produced document's text.
// Human review is a fourth, separate fact, recorded by the product when a person reviews the draft. Nothing here is a completion claim.
import { z } from "zod";

export const REQUIRED_CONTENT_FILE = "required-content.json";
export const RequiredBasis = z.enum(["owner_reserved", "to_resolve_from_sources", "specified"]);
export const RequiredItem = z.strictObject({
  /** What must be in the document, e.g. "reply route (recipient and channel)". */
  item: z.string().trim().min(1).max(300),
  /**
   * owner_reserved: a decision only the owner may make (signature, issuance, approval); left for the owner.
   * to_resolve_from_sources: a value the planner did not verify; the Writer resolves it from the named staged sources when they verify it.
   * specified: the brief states the value, with a citation.
   * Not having inspected a source is never a reason for owner_reserved.
   */
  basis: RequiredBasis,
  sources: z.array(z.string().min(1).max(180)).max(40).optional(),
  value: z.string().max(2000).optional(),
  reason: z.string().max(500).optional()
});
export type RequiredItem = z.infer<typeof RequiredItem>;
export const RequiredContent = z.array(RequiredItem).max(40);

const Report = z.object({
  items: z.array(z.object({
    item: z.string().max(300),
    status: z.enum(["included", "placeholder", "blocked"]),
    value: z.string().max(2000).optional(),
    location: z.string().max(300).optional(),
    verifiedInSources: z.boolean().optional(),
    sources: z.array(z.object({ file: z.string().max(180), location: z.string().max(300).optional() })).max(40).optional(),
    reason: z.string().max(1000).optional()
  })).max(80)
});
export type WriterReport = z.infer<typeof Report>;

export function parseWriterReport(text: string | null): { ok: true; report: WriterReport } | { ok: false; reason: "not_reported" | "invalid" } {
  if (text === null) return { ok: false, reason: "not_reported" };
  try {
    const parsed = Report.safeParse(JSON.parse(text));
    return parsed.success ? { ok: true, report: parsed.data } : { ok: false, reason: "invalid" };
  } catch { return { ok: false, reason: "invalid" }; }
}

/**
 * The platform's text check of one Writer-reported inclusion. It never establishes correctness, completeness or placement:
 * - text_present: the exact reported value (normalized for case and whitespace) occurs in the named document parts;
 * - text_absent: the document was read and the value does not occur in any part that was read;
 * - unverified: it could not be checked (no value reported, a value too short to identify by text, or the document not readable);
 * - not_applicable: the item was not reported as included (placeholder, blocked, not reported).
 */
export type DocumentCheck = { status: "text_present"; parts: string[] } | { status: "text_absent" } | { status: "unverified"; reason: string } | { status: "not_applicable" };
export type Attention = "verified_but_omitted" | "unresolved_mandatory" | "owner_action" | "not_reported" | "blocked" | "reported_but_not_found" | "inclusion_unverified" | null;
export interface AssessedItem {
  item: string; basis: z.infer<typeof RequiredBasis> | "writer_added";
  /** What the Writer reported: a claim for review, not proof. */
  writer: { status: "included" | "placeholder" | "blocked" | "not_reported"; value?: string; location?: string; verifiedInSources?: boolean; sources?: { file: string; location?: string }[]; reason?: string };
  documentCheck: DocumentCheck;
  attention: Attention;
}
export interface Assessment {
  schema: "mira.required-content-assessment/2";
  reportStatus: "reported" | "not_reported" | "invalid";
  /** Which document parts the text check read; null when the document could not be read. */
  partsRead: string[] | null;
  items: AssessedItem[];
  /** True when anything needs a person before any completion or release claim. Human review is required in every case. */
  needsAttention: boolean;
  limitations: string[];
}
export type DocumentPartText = { part: string; name?: string; text: string };

const norm = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
const key = (s: string) => norm(s);
/** Values shorter than this (after normalization) are too generic to identify by text ("1", "Yes", "N/A"). */
const MIN_VERIFIABLE = 4;

/** Combines the contract, the Writer's report and the document's text parts (null: not readable) into a per-item view. */
export function assessRequiredContent(contract: RequiredItem[], reportText: string | null, documentParts: DocumentPartText[] | null): Assessment {
  const parsed = parseWriterReport(reportText);
  const reported = parsed.ok ? parsed.report.items : [];
  const used = new Set<number>();
  const parts = documentParts?.map((p) => ({ label: p.part !== "body" && p.name ? `${p.part} (${p.name})` : p.part, text: norm(p.text) })) ?? null;
  const check = (status: string, value?: string): DocumentCheck => {
    if (status !== "included") return { status: "not_applicable" };
    if (!value || !norm(value)) return { status: "unverified", reason: "the Writer reported no value to check" };
    if (norm(value).length < MIN_VERIFIABLE) return { status: "unverified", reason: "the value is too short to identify by text" };
    if (!parts) return { status: "unverified", reason: "the document text could not be read" };
    const hits = parts.filter((p) => p.text.includes(norm(value))).map((p) => p.label);
    return hits.length ? { status: "text_present", parts: hits } : { status: "text_absent" };
  };
  const includedAttention = (c: DocumentCheck): Attention => c.status === "text_absent" ? "reported_but_not_found" : c.status === "unverified" ? "inclusion_unverified" : null;
  const items: AssessedItem[] = contract.map((c) => {
    const i = reported.findIndex((r, n) => !used.has(n) && key(r.item) === key(c.item));
    if (i < 0) return { item: c.item, basis: c.basis, writer: { status: "not_reported" as const }, documentCheck: { status: "not_applicable" as const },
      attention: c.basis === "owner_reserved" ? "owner_action" as const : "not_reported" as const };
    used.add(i);
    const r = reported[i]!;
    const documentCheck = check(r.status, r.value);
    const attention: Attention = r.status === "blocked" ? "blocked"
      : r.status === "placeholder" ? (c.basis === "owner_reserved" ? "owner_action" : r.verifiedInSources ? "verified_but_omitted" : "unresolved_mandatory")
      : includedAttention(documentCheck);
    return { item: c.item, basis: c.basis, writer: { ...r }, documentCheck, attention };
  });
  reported.forEach((r, n) => {
    if (used.has(n)) return;
    const documentCheck = check(r.status, r.value);
    items.push({ item: r.item, basis: "writer_added", writer: { ...r }, documentCheck,
      attention: r.status === "placeholder" ? (r.verifiedInSources ? "verified_but_omitted" : "unresolved_mandatory") : r.status === "blocked" ? "blocked" : includedAttention(documentCheck) });
  });
  const limitations = [
    "The Writer's ledger is its own report of what it did; it is not proof that the document contains the content.",
    "\"Text present\" means only that the exact reported value occurs in the document parts read. It does not check placement, completeness, context or factual correctness.",
    "Parts read: the main body (with its tables and text boxes), headers, footers, footnotes and endnotes. Comments, embedded objects, charts and images are not read; content there is reported as not found or unverified.",
    "Items that could not be checked are marked unverified, never as passed.",
    "A person must review the draft before any completion, approval or release claim.",
    ...(documentParts === null ? ["The document text could not be read, so no reported value was checked in the document."] : []),
    ...(parsed.ok ? [] : [parsed.reason === "not_reported" ? "The Writer did not return a required-content ledger." : "The Writer's required-content ledger was invalid and was not used."])
  ];
  return { schema: "mira.required-content-assessment/2", reportStatus: parsed.ok ? "reported" : parsed.reason, partsRead: parts ? parts.map((p) => p.label) : null, items,
    needsAttention: (!parsed.ok && contract.length > 0) || items.some((x) => x.attention !== null), limitations };
}

/** The Writer rule added to the platform's instruction wrapper (Worker-only; no Skill change). */
export function requiredContentInstruction(contract: RequiredItem[] | undefined): string {
  return [
    `Required content. ${contract?.length ? "The approved proposal lists required items: " + JSON.stringify(contract) + "." : "The proposal lists no required items; still report every field the template or brief requires."}`,
    "Basis rules: owner_reserved items are decisions only the owner makes (for example signature, issuance, approval): leave them as visible placeholders and say so. " +
      "to_resolve_from_sources items were NOT verified by the planner: resolve each from the staged sources when they verify it, cite the source and location, and include it; " +
      "a planner's statement that it could not inspect a source is not an owner reservation. specified items: use the given value after checking it against the sources. " +
      "Leave a placeholder only for owner_reserved items or values the staged sources do not verify, and give the reason. Route material conflicts through the blocking-conflicts file as instructed.",
    `Save ${REQUIRED_CONTENT_FILE} in the output folder: {"items":[{"item":"...","status":"included|placeholder|blocked","value":"the exact text as written in the document when included",` +
      `"location":"where in the document","verifiedInSources":true|false,"sources":[{"file":"...","location":"..."}],"reason":"why, for a placeholder or block"}]}. ` +
      "Report every required item and every mandatory template field you left as a placeholder. This ledger is your report for human review, not a completion claim."
  ].join("\n");
}
