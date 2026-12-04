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

export type DocumentCheck = "found_in_document" | "not_found_in_document" | "not_checked";
export type Attention = "verified_but_omitted" | "unresolved_mandatory" | "owner_action" | "not_reported" | "blocked" | null;
export interface AssessedItem {
  item: string; basis: z.infer<typeof RequiredBasis> | "writer_added";
  writer: { status: "included" | "placeholder" | "blocked" | "not_reported"; value?: string; location?: string; verifiedInSources?: boolean; sources?: { file: string; location?: string }[]; reason?: string };
  documentCheck: DocumentCheck;
  attention: Attention;
}
export interface Assessment {
  reportStatus: "reported" | "not_reported" | "invalid";
  items: AssessedItem[];
  /** True when anything needs a person before any completion or release claim. */
  needsAttention: boolean;
  limitations: string[];
}

const norm = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
const key = (s: string) => norm(s);

/** Combines the contract, the Writer's report and the document text (null: not readable) into a per-item view. */
export function assessRequiredContent(contract: RequiredItem[], reportText: string | null, documentText: string | null): Assessment {
  const parsed = parseWriterReport(reportText);
  const reported = parsed.ok ? parsed.report.items : [];
  const used = new Set<number>();
  const docCheck = (value?: string): DocumentCheck =>
    !value || !norm(value) || documentText === null ? "not_checked" : norm(documentText).includes(norm(value)) ? "found_in_document" : "not_found_in_document";
  const items: AssessedItem[] = contract.map((c) => {
    const i = reported.findIndex((r, n) => !used.has(n) && key(r.item) === key(c.item));
    if (i < 0) return { item: c.item, basis: c.basis, writer: { status: "not_reported" as const }, documentCheck: "not_checked" as const,
      attention: c.basis === "owner_reserved" ? "owner_action" as const : "not_reported" as const };
    used.add(i);
    const r = reported[i]!;
    const check = r.status === "included" ? docCheck(r.value) : "not_checked";
    let attention: Attention = null;
    if (r.status === "blocked") attention = "blocked";
    else if (r.status === "placeholder") attention = c.basis === "owner_reserved" ? "owner_action" : r.verifiedInSources ? "verified_but_omitted" : "unresolved_mandatory";
    else if (check === "not_found_in_document") attention = "unresolved_mandatory";
    return { item: c.item, basis: c.basis, writer: { ...r }, documentCheck: check, attention };
  });
  reported.forEach((r, n) => {
    if (used.has(n)) return;
    const check = r.status === "included" ? docCheck(r.value) : "not_checked";
    items.push({ item: r.item, basis: "writer_added", writer: { ...r }, documentCheck: check,
      attention: r.status === "placeholder" && r.verifiedInSources ? "verified_but_omitted" : r.status === "blocked" ? "blocked" : null });
  });
  const limitations = [
    "The required-content ledger reports what the Writer says it did; it is not independent proof that the document contains the content.",
    "The document check only looks for the exact reported value in the document's text; it does not judge correctness or placement.",
    ...(documentText === null ? ["The document text could not be read, so no value was checked in the document."] : []),
    ...(parsed.ok ? [] : [parsed.reason === "not_reported" ? "The Writer did not return a required-content ledger." : "The Writer's required-content ledger was invalid and was not used."])
  ];
  return { reportStatus: parsed.ok ? "reported" : parsed.reason, items, needsAttention: (!parsed.ok && contract.length > 0) || items.some((x) => x.attention !== null), limitations };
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
