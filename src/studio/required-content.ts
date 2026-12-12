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
  reason: z.string().max(500).optional(),
  /**
   * G5: the conversation's evidence references (ev-0007) that support this item. They are separate from `sources` (staged file names,
   * which keep their staging and approval semantics). When the brief is saved each reference is resolved to its exact identity
   * (ProductionProposal.evidence); an unknown reference, or one whose document the Writer is not given, refuses the proposal.
   */
  evidence: z.array(z.string().regex(/^ev-\d{4,6}$/)).max(8).optional()
});
export type RequiredItem = z.infer<typeof RequiredItem>;
/** G5: one evidence reference of an approved brief, resolved when the brief was saved: the exact version, digest and location. */
export type EvidenceIdentity = { reference: string; name: string; versionId: string | null; sha256: string; location: string };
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
 * The contract's own validity (PF-09). Basis-specific fields must be present: a `specified` item states its value; a
 * `to_resolve_from_sources` item names the staged sources it is to be resolved from; a `specified` item cites the sources that support its
 * value (PF-09: the brief states the value "with a citation"); any source named must be one of the files the
 * Writer is given (`staged`, when known). Duplicate items make the contract ambiguous. An empty contract is valid only with a rationale
 * (a genuinely justified "nothing is required"); an absent one is not established. Returns human-readable issues, empty when valid.
 */
export function contractIssues(contract: RequiredItem[] | undefined, rationale: string | null | undefined, staged?: string[] | null): string[] {
  if (contract === undefined) return ["the proposal declares no required-content contract"];
  if (!contract.length) return rationale?.trim() ? [] : ["an empty required-content contract needs a rationale (why nothing is required)"];
  const out: string[] = [];
  const stagedSet = staged ? new Set(staged) : null;
  const seen = new Set<string>();
  for (const c of contract) {
    if (seen.has(key(c.item))) out.push(`"${c.item}" is listed more than once`);
    seen.add(key(c.item));
    if (c.basis === "specified" && !c.value?.trim()) out.push(`"${c.item}" is specified without a value`);
    if (c.basis === "specified" && !c.sources?.length) out.push(`"${c.item}" is specified without a citation (the sources that support the value)`);
    if (c.basis === "to_resolve_from_sources" && !c.sources?.length) out.push(`"${c.item}" names no source to resolve it from`);
    for (const s of c.sources ?? []) if (stagedSet && !stagedSet.has(s)) out.push(`"${c.item}" names a source the Writer is not given: ${s}`);
  }
  return out;
}
const itemIssues = (c: RequiredItem, staged?: string[] | null) => contractIssues([c], null, staged).filter((i) => !i.includes("more than once"));

/**
 * The platform's text check of one inclusion. It never establishes correctness, completeness or placement:
 * - text_present: the exact value (normalized for case and whitespace) occurs in the named document parts;
 * - text_absent: every supported part was read and the value occurs in none of them;
 * - not_found_in_inspected: not found, but some supported parts could not be inspected (skipped or unreadable), so absence is not established;
 * - unverified: it could not be checked (no value, a value too short to identify by text, or the document not readable);
 * - not_applicable: the item was not reported as included (placeholder, blocked, not reported).
 * For a `specified` item the APPROVED value is checked, not the value the Writer reports.
 */
export type DocumentCheck = { status: "text_present"; parts: string[] } | { status: "text_absent" } | { status: "not_found_in_inspected"; skipped: string[] }
  | { status: "unverified"; reason: string } | { status: "not_applicable" };
export type Attention = "contract_invalid" | "ledger_conflict" | "value_conflict" | "source_disallowed" | "blocked" | "verified_but_omitted" | "unresolved_mandatory" | "reported_but_not_found"
  | "source_unverified" | "inclusion_unverified" | "owner_action" | "not_reported" | "ledger_duplicate" | null;
/** Most to least severe; an item shows the first that applies and lists every issue. */
const SEVERITY: Exclude<Attention, null>[] = ["contract_invalid", "ledger_conflict", "value_conflict", "source_disallowed", "blocked", "verified_but_omitted", "unresolved_mandatory",
  "reported_but_not_found", "source_unverified", "inclusion_unverified", "owner_action", "not_reported", "ledger_duplicate"];
type Reported = WriterReport["items"][number];
export interface AssessedItem {
  item: string; basis: z.infer<typeof RequiredBasis> | "writer_added";
  /** The approved value of a `specified` item (what the document must contain), separately from what the Writer reports. */
  approvedValue?: string;
  /** What the Writer reported: a claim for review, not proof. */
  writer: { status: "included" | "placeholder" | "blocked" | "not_reported"; value?: string; location?: string; verifiedInSources?: boolean; sources?: { file: string; location?: string }[]; reason?: string };
  /** The number of ledger entries for this item (more than one is a duplicate or a contradiction). */
  ledgerEntries: number;
  documentCheck: DocumentCheck;
  attention: Attention;
  issues: Exclude<Attention, null>[];
  notes: string[];
}
export interface Assessment {
  schema: "mira.required-content-assessment/3";
  /** declared: items listed; none_required: an empty contract with a rationale; empty_unjustified / missing: requirements not established. */
  contract: { status: "declared" | "none_required" | "empty_unjustified" | "missing"; rationale: string | null; issues: string[] };
  reportStatus: "reported" | "not_reported" | "invalid";
  /** Which document parts the text check read; null when the document could not be read. */
  partsRead: string[] | null;
  /** Whether every supported part was inspected; skipped parts with the reason. Null when no document inspection was available. */
  inspection: { complete: boolean; skipped: { name: string; reason: string }[] } | null;
  items: AssessedItem[];
  /** True when anything needs a person before any completion or release claim. Human review is required in every case. */
  needsAttention: boolean;
  limitations: string[];
}
export type DocumentPartText = { part: string; name?: string; text: string };
export interface AssessmentContext {
  /** Why an empty contract is justified (the proposal's requiredContentRationale). */
  rationale?: string | null;
  /** The file names the Writer was given; a source named outside them cannot verify anything. */
  staged?: string[] | null;
  /** Inspection coverage of the document text (docxParts). */
  inspection?: { complete: boolean; skipped: { name: string; reason: string }[] } | null;
}

const norm = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
const key = (s: string) => norm(s);
/**
 * A value as text that can appear in the document: without the planner's evidence markers ("[ev-0002]"), which point to where a value was
 * read and are never part of the document (company-test 2026-12-12: an approved value carrying its marker could not match anything).
 */
const valueText = (s: string) => s.replace(/\s*[[(（]\s*ev-\d{4,6}(?:\s*[,;]\s*ev-\d{4,6})*\s*[\])）]/g, "").trim();
/**
 * A narrative "specified" value (a sentence of facts rather than a fixed string; planners before 2026-12-12 marked these specified) is checked
 * on its fixed tokens (dates, numbers, identifiers, versions: every token that carries a digit), not its wording: the Writer may reword
 * narrative. A token missing from, or added to, the Writer's value, or absent from the document, still needs attention. Owner, 2026-12-12.
 */
const fixedTokens = (s: string) => new Set((valueText(s).normalize("NFKC").match(/[A-Za-z]*\d[\w./:-]*/g) ?? []).map((t) => t.replace(/[.:/-]+$/, "").toLowerCase()));
/** A signature or seal left blank on purpose is the signer's act, not a Writer omission (owner, 2026-12-12). */
const signature = (r: { item: string; reason?: string }) => /서명|날인|signature|\bsign(?:ed|-?off)?\b|\bseal\b/i.test(`${r.item} ${r.reason ?? ""}`);
const narrative = (s: string) => { const t = valueText(s); return t.split(/\s+/).length >= 6 && /[.!?。]\s|[.!?。]$|(?:다|함|음|됨|임)\.?$/.test(t); };
/** Values shorter than this (after normalization) are too generic to identify by text ("1", "Yes", "N/A"). */
const MIN_VERIFIABLE = 4;
const worst = (issues: Exclude<Attention, null>[]): Attention => SEVERITY.find((a) => issues.includes(a)) ?? null;

/**
 * Combines the contract, the Writer's report and the document's text parts (null: not readable) into a per-item view (PF-09). A missing,
 * unjustified-empty or invalid contract, an absent or invalid ledger, and any item issue each need attention: missing evidence is never
 * presented as an all-clear. Only a declared (or justified-empty) valid contract, a valid ledger and items without issues can end without
 * attention, and even then a person must review the draft.
 */
export function assessRequiredContent(contract: RequiredItem[] | undefined, reportText: string | null, documentParts: DocumentPartText[] | null, ctx: AssessmentContext = {}): Assessment {
  const parsed = parseWriterReport(reportText);
  const reported = parsed.ok ? parsed.report.items : [];
  const used = new Set<number>();
  const parts = documentParts?.map((p) => ({ label: p.part !== "body" && p.name ? `${p.part} (${p.name})` : p.part, text: norm(p.text) })) ?? null;
  const inspection = documentParts ? ctx.inspection ?? { complete: true, skipped: [] } : null;
  const staged = ctx.staged ? new Set(ctx.staged) : null;
  const check = (value?: string): DocumentCheck => {
    if (!value || !norm(value)) return { status: "unverified", reason: "no value to check" };
    if (norm(value).length < MIN_VERIFIABLE) return { status: "unverified", reason: "the value is too short to identify by text" };
    if (!parts) return { status: "unverified", reason: "the document text could not be read" };
    const hits = parts.filter((p) => p.text.includes(norm(value))).map((p) => p.label);
    if (hits.length) return { status: "text_present", parts: hits };
    return inspection && !inspection.complete ? { status: "not_found_in_inspected", skipped: inspection.skipped.map((s) => s.name) } : { status: "text_absent" };
  };
  const checkIssue = (c: DocumentCheck): Exclude<Attention, null> | null => c.status === "text_absent" ? "reported_but_not_found"
    : c.status === "unverified" || c.status === "not_found_in_inspected" ? "inclusion_unverified" : null;
  // PF-09: evidence is checked against the approved source set OF THAT ITEM (the contract's sources for it; the staged set only when the
  // item names none), not merely against everything staged. A citation outside it is disallowed; support needs at least one cited file
  // inside it, reported as verified. Nothing here establishes that the cited file actually supports the value: that remains human review.
  const evidence = (c: RequiredItem, r: Reported) => {
    const allowed = c.sources?.length ? new Set(c.sources) : staged;
    const files = (r.sources ?? []).map((s) => s.file);
    const disallowed = allowed ? files.filter((f) => !allowed.has(f)) : [];
    const supported = r.verifiedInSources === true && files.some((f) => !allowed || allowed.has(f)) && disallowed.length === 0;
    return { disallowed, supported };
  };
  const ledgerIssue = (entries: Reported[]): Exclude<Attention, null> | null => entries.length < 2 ? null
    : entries.every((e) => e.status === entries[0]!.status && norm(e.value ?? "") === norm(entries[0]!.value ?? "")) ? "ledger_duplicate" : "ledger_conflict";

  const items: AssessedItem[] = (contract ?? []).map((c) => {
    const idx = reported.flatMap((r, n) => !used.has(n) && key(r.item) === key(c.item) ? [n] : []);
    idx.forEach((n) => used.add(n));
    const entries = idx.map((n) => reported[n]!);
    const issues: Exclude<Attention, null>[] = [];
    const notes: string[] = [];
    const invalid = itemIssues(c, ctx.staged);
    if (invalid.length) { issues.push("contract_invalid"); notes.push(...invalid); }
    const base = { item: c.item, basis: c.basis, ...(c.basis === "specified" && c.value ? { approvedValue: c.value } : {}), ledgerEntries: entries.length };
    if (!entries.length) {
      issues.push(c.basis === "owner_reserved" ? "owner_action" : "not_reported");
      return { ...base, writer: { status: "not_reported" as const }, documentCheck: { status: "not_applicable" as const }, attention: worst(issues), issues, notes };
    }
    const dup = ledgerIssue(entries);
    if (dup) { issues.push(dup); notes.push(`the Writer's ledger has ${entries.length} entries for this item`); }
    const r = entries[0]!;
    let documentCheck: DocumentCheck = { status: "not_applicable" };
    if (c.basis === "owner_reserved") {
      issues.push("owner_action");
      if (r.status === "included") { notes.push("an owner-reserved item was reported as filled in by the Writer"); documentCheck = check(r.value); }
    } else if (r.status === "blocked") issues.push("blocked");
    else if (r.status === "placeholder") issues.push(signature(r) ? "owner_action" : r.verifiedInSources ? "verified_but_omitted" : "unresolved_mandatory");
    else {
      // Included. A specified item is checked against the APPROVED value; a differing reported value is a conflict, never a pass.
      const story = c.basis === "specified" && !!c.value && narrative(c.value);
      if (story) {
        const want = [...fixedTokens(c.value!)];
        documentCheck = !want.length ? { status: "unverified", reason: "a narrative value without dates, numbers or identifiers: its wording is not compared" }
          : !parts ? { status: "unverified", reason: "the document text could not be read" }
          : want.every((t) => parts.some((p) => p.text.normalize("NFKC").toLowerCase().includes(t))) ? { status: "text_present", parts: parts.filter((p) => want.some((t) => p.text.normalize("NFKC").toLowerCase().includes(t))).map((p) => p.label) }
          : inspection && !inspection.complete ? { status: "not_found_in_inspected", skipped: inspection.skipped.map((s) => s.name) } : { status: "text_absent" };
        notes.push("narrative value: checked on its dates, numbers and identifiers; the wording may differ (facts and status are for review)");
      } else documentCheck = check(valueText((c.basis === "specified" ? c.value : r.value) ?? ""));
      const ci = checkIssue(documentCheck);
      if (ci) issues.push(ci);
      if (c.basis === "specified" && c.value && r.value !== undefined) {
        const a = fixedTokens(c.value), b = fixedTokens(r.value);
        const differs = story ? a.size !== b.size || [...a].some((t) => !b.has(t)) : norm(valueText(r.value)) !== norm(valueText(c.value));
        if (differs) { issues.push("value_conflict"); notes.push(story ? "a date, number or identifier in the Writer's value differs from the approved value" : "the value the Writer reports differs from the approved value"); }
      }
      if (c.basis === "to_resolve_from_sources" || c.basis === "specified") {
        const ev = evidence(c, r);
        if (ev.disallowed.length) { issues.push("source_disallowed"); notes.push(`the Writer cites a source outside this item's approved sources: ${ev.disallowed.join(", ")}`); }
        if (!ev.supported) {
          issues.push("source_unverified");
          notes.push(c.basis === "specified" ? "the Writer did not report checking the approved value in this item's cited sources" : "the Writer did not report verifying the value in this item's approved sources");
        }
      }
    }
    return { ...base, writer: { ...r }, documentCheck, attention: worst(issues), issues, notes };
  });
  const extra = new Map<string, Reported[]>();
  reported.forEach((r, n) => { if (!used.has(n)) extra.set(key(r.item), [...(extra.get(key(r.item)) ?? []), r]); });
  for (const entries of extra.values()) {
    const r = entries[0]!;
    const issues: Exclude<Attention, null>[] = [];
    const dup = ledgerIssue(entries);
    if (dup) issues.push(dup);
    let documentCheck: DocumentCheck = { status: "not_applicable" };
    if (r.status === "placeholder") issues.push(signature(r) ? "owner_action" : r.verifiedInSources ? "verified_but_omitted" : "unresolved_mandatory");
    else if (r.status === "blocked") issues.push("blocked");
    else { documentCheck = check(r.value); const ci = checkIssue(documentCheck); if (ci) issues.push(ci); }
    items.push({ item: r.item, basis: "writer_added", writer: { ...r }, ledgerEntries: entries.length, documentCheck, attention: worst(issues), issues, notes: [] });
  }
  const contractStatus = contract === undefined ? "missing" as const : !contract.length ? (ctx.rationale?.trim() ? "none_required" as const : "empty_unjustified" as const) : "declared" as const;
  const issues = contractIssues(contract, ctx.rationale, ctx.staged);
  const limitations = [
    "The Writer's ledger is its own report of what it did; it is not proof that the document contains the content.",
    "\"Text present\" means only that the exact value occurs in the document parts read. It does not check placement, completeness, context or factual correctness.",
    "Parts read: the visible text of the main body (with its tables and text boxes), headers, footers, footnotes and endnotes. Deleted revisions, field instructions and hidden text are not counted. Comments, embedded objects, charts and images are not read; content there is reported as not found or unverified.",
    "An explicit contract lists what the proposal declared. It does not prove that every requirement applicable to this document was identified.",
    "Evidence is checked only as cited: each item's cited files must be among that item's approved sources. Whether a cited file actually supports the value, and whether the document is clinically complete, is for human review.",
    "Items that could not be checked are marked unverified, never as passed.",
    "A person must review the draft before any completion, approval or release claim.",
    ...(contractStatus === "missing" ? ["The proposal declared no required-content contract, so the requirements were not established."] : []),
    ...(contractStatus === "empty_unjustified" ? ["The proposal's required-content contract is empty without a rationale, so the requirements were not established."] : []),
    ...(contractStatus === "none_required" ? [`The proposal declared that nothing specific is required: ${ctx.rationale!.trim()}`] : []),
    ...(documentParts === null ? ["The document text could not be read, so no value was checked in the document."] : []),
    ...(inspection && !inspection.complete ? [`Some document parts could not be inspected (${inspection.skipped.map((s) => `${s.name}: ${s.reason}`).join("; ")}); a value not found may be in them.`] : []),
    ...(parsed.ok ? [] : [parsed.reason === "not_reported" ? "The Writer did not return a required-content ledger." : "The Writer's required-content ledger was invalid and was not used."])
  ];
  return { schema: "mira.required-content-assessment/3", contract: { status: contractStatus, rationale: ctx.rationale?.trim() || null, issues },
    reportStatus: parsed.ok ? "reported" : parsed.reason, partsRead: parts ? parts.map((p) => p.label) : null, inspection, items,
    needsAttention: !parsed.ok || issues.length > 0 || items.some((x) => x.attention !== null), limitations };
}

/** The Writer rule added to the platform's instruction wrapper (Worker-only; no Skill change). */
export function requiredContentInstruction(contract: RequiredItem[] | undefined, rationale?: string | null, evidence?: EvidenceIdentity[]): string {
  return [
    // G5: only when the brief cites evidence references, so earlier contracts keep their exact instruction text and digest.
    ...(evidence?.length ? ["Evidence references in required items point to where the planner read the original: " +
      evidence.map((e) => `${e.reference} = ${e.name}, ${e.location}`).join("; ") + ". They are pointers for your own check in the staged originals, not verification."] : []),
    `Required content. ${contract?.length ? "The approved proposal lists required items: " + JSON.stringify(contract) + "." : "The proposal lists no required items" +
      (rationale?.trim() ? ` (stated reason: ${JSON.stringify(rationale.trim())})` : "") + "; still report every field the template or brief requires."}`,
    "Basis rules: owner_reserved items are decisions only the owner makes (for example signature, issuance, approval): leave them as visible placeholders and say so. " +
      "to_resolve_from_sources items were NOT verified by the planner: resolve each from the staged sources when they verify it, cite the source and location, and include it; " +
      "a planner's statement that it could not inspect a source is not an owner reservation. Narrative items may be worded naturally, but keep every fact, value, decision, uncertainty and status as the sources state it (planned vs completed, suspected vs confirmed, requested vs performed, under review vs approved, unknown vs negative). " +
      "specified items: use exactly the given value after checking it against the sources; if the sources contradict it, do not substitute another value: report the item as blocked with the reason. " +
      "Leave a placeholder only for owner_reserved items or values the staged sources do not verify, and give the reason. Route material conflicts through the blocking-conflicts file as instructed.",
    `Save ${REQUIRED_CONTENT_FILE} in the output folder: {"items":[{"item":"...","status":"included|placeholder|blocked","value":"the exact text as written in the document when included",` +
      `"location":"where in the document","verifiedInSources":true|false,"sources":[{"file":"...","location":"..."}],"reason":"why, for a placeholder or block"}]}. ` +
      "Report every required item exactly once, and every mandatory template field you left as a placeholder. This ledger is your report for human review, not a completion claim."
  ].join("\n");
}
