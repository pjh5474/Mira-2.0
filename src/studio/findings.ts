// Judge findings validation and revision lineage checks (pure; no Cloudflare imports). The server decides what a revision may apply:
// the Studio's selection UI is a convenience, never the control.
import type { RunOutcome } from "../runtime/lifecycle.ts";

export const CATEGORIES = ["evidence_correction", "human_confirmation", "missing_evidence", "unresolved_contradiction", "format_defect", "submission_blocker"] as const;
export const SEVERITIES = ["blocker", "major", "minor"] as const;
export const CONFIDENCES = ["high", "medium", "low"] as const;
export type Category = (typeof CATEGORIES)[number];

/**
 * Judge finding ids are namespaced to JF-nn so they can never be confused with the CRA follow-up list ids (F-nn) that the writer's
 * deliverables use. `originalId` keeps what the Judge wrote; the frozen findings.json is never rewritten.
 */
export function canonicalId(original: string): string {
  const m = /^F-?0*(\d{1,4})$/i.exec(original.trim());
  if (m) return `JF-${String(Number(m[1])).padStart(2, "0")}`;
  return `JF-${original.trim().replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 36)}`;
}

/**
 * Optional typed extensions (2026-12-02, S1). Three separate concepts, never mapped onto each other:
 * `kind` (the nature of the finding), `reviewPriority` (how urgently the owner should look) and `sopClassification` (a classification
 * that an applicable authoritative procedure supports, with its citation). The v1 `severity` stays required for backward compatibility.
 */
export const KINDS = ["confirmed_defect", "risk", "verification_request", "editorial_suggestion", "finalization_check"] as const;
export const REVIEW_PRIORITIES = ["P1", "P2", "P3"] as const;
export const BASES = ["text", "structure", "render"] as const;
export const REVIEW_BASES = ["internal_document_review", "source_verification"] as const;
export type Kind = (typeof KINDS)[number];

type EvidenceItem = { file?: string; location?: string; quote?: string; observation?: string; page?: number };
export interface ValidFinding {
  id: string; originalId: string; category: Category; severity: (typeof SEVERITIES)[number]; confidence?: string;
  artifact?: string; location?: string; claim?: string; problem?: string; recommendation?: string;
  evidence: EvidenceItem[];
  kind?: Kind; reviewPriority?: (typeof REVIEW_PRIORITIES)[number]; basis?: (typeof BASES)[number];
  sopClassification?: { label: string; source: { file: string; location: string; quote?: string } };
  relatedArtifacts?: string[];
  affectedLocations?: { location: string; correction?: string; noChange?: string }[];
}
export interface ReviewCoverage { artifact: string; pagesTotal?: number; pagesInspected?: number[]; notes?: string }
export type FindingsResult = { ok: true; findings: ValidFinding[]; coverage?: ReviewCoverage[]; reviewBasis?: (typeof REVIEW_BASES)[number] }
  | { ok: false; errors: string[]; /** missing: no findings.json collected or stored; unreadable: not JSON or not readable; invalid: fails the contract */ reason?: "missing" | "unreadable" | "invalid" };

/**
 * A JSON null in a genuinely optional field means "not given" (models often write null for a field that does not apply). Only optional keys
 * are dropped; required fields (id, category, severity, problem) and every present non-null value keep their strict checks.
 */
const OPTIONAL_FINDING_KEYS = ["confidence", "artifact", "location", "claim", "recommendation", "evidence", "kind", "reviewPriority", "basis", "sopClassification", "relatedArtifacts", "affectedLocations"];
const OPTIONAL_EVIDENCE_KEYS = ["file", "location", "quote", "observation", "page"];
const OPTIONAL_COVERAGE_KEYS = ["pagesTotal", "pagesInspected", "notes"];
const OPTIONAL_AFFECTED_KEYS = ["correction", "noChange"];
const dropNull = (v: unknown, keys: string[]) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  const o = { ...(v as Record<string, unknown>) };
  for (const k of keys) if (o[k] === null) delete o[k];
  return o;
};
function normalizeNulls(raw: unknown): unknown {
  const top = dropNull(raw, ["coverage", "reviewBasis"]) as Record<string, unknown>;
  if (!top || typeof top !== "object" || Array.isArray(top)) return raw;
  return { ...top,
    ...(Array.isArray(top.coverage) ? { coverage: top.coverage.map((c) => dropNull(c, OPTIONAL_COVERAGE_KEYS)) } : {}),
    ...(Array.isArray(top.findings) ? { findings: top.findings.map((f) => {
      const x = dropNull(f, OPTIONAL_FINDING_KEYS) as Record<string, unknown>;
      if (!x || typeof x !== "object") return x;
      return { ...x,
        ...(Array.isArray(x.evidence) ? { evidence: x.evidence.map((e) => dropNull(e, OPTIONAL_EVIDENCE_KEYS)) } : {}),
        ...(Array.isArray(x.affectedLocations) ? { affectedLocations: x.affectedLocations.map((a) => dropNull(a, OPTIONAL_AFFECTED_KEYS)) } : {}) };
    }) } : {}) };
}

const isPage = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 10_000;

const str = (v: unknown, max: number): string | undefined => (typeof v === "string" ? v.slice(0, max) : undefined);

/** Strict schema check of the Judge's findings.json. Any malformed, duplicate or unknown-category finding rejects the whole file. */
export function validateFindings(input: unknown): FindingsResult {
  const raw = normalizeNulls(input);
  const errors: string[] = [];
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { findings?: unknown }).findings)) return { ok: false, errors: ["findings.json has no findings array"], reason: "invalid" };
  const list = (raw as { findings: unknown[] }).findings;
  if (list.length > 200) return { ok: false, errors: ["too many findings (limit 200)"], reason: "invalid" };
  const out: ValidFinding[] = [];
  const seen = new Set<string>();
  list.forEach((f, i) => {
    const at = `finding #${i + 1}`;
    if (!f || typeof f !== "object") { errors.push(`${at}: not an object`); return; }
    const o = f as Record<string, unknown>;
    const idRaw = typeof o.id === "string" ? o.id.trim() : "";
    if (!idRaw) { errors.push(`${at}: missing id`); return; }
    if (!/^[A-Za-z0-9._-]{1,40}$/.test(idRaw)) { errors.push(`${at}: invalid id`); return; }
    const id = canonicalId(idRaw);
    if (seen.has(id)) { errors.push(`${at}: duplicate id ${idRaw}`); return; }
    seen.add(id);
    if (!(CATEGORIES as readonly unknown[]).includes(o.category)) { errors.push(`${at} (${idRaw}): invalid category`); return; }
    if (!(SEVERITIES as readonly unknown[]).includes(o.severity)) { errors.push(`${at} (${idRaw}): invalid severity`); return; }
    if (o.confidence !== undefined && !(CONFIDENCES as readonly unknown[]).includes(o.confidence)) { errors.push(`${at} (${idRaw}): invalid confidence`); return; }
    if (typeof o.problem !== "string" || !o.problem.trim()) { errors.push(`${at} (${idRaw}): problem required`); return; }
    if (o.evidence !== undefined && !Array.isArray(o.evidence)) { errors.push(`${at} (${idRaw}): evidence must be an array`); return; }
    const evidence = ((o.evidence as unknown[] | undefined) ?? []).slice(0, 20).map((e) => {
      const x = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
      return { ...(str(x.file, 300) !== undefined ? { file: str(x.file, 300)! } : {}), ...(str(x.location, 300) !== undefined ? { location: str(x.location, 300)! } : {}), ...(str(x.quote, 1000) !== undefined ? { quote: str(x.quote, 1000)! } : {}),
        ...(str(x.observation, 1000) !== undefined ? { observation: str(x.observation, 1000)! } : {}), ...(isPage(x.page) ? { page: x.page as number } : {}) };
    });
    if (((o.evidence as unknown[] | undefined) ?? []).some((e) => e && typeof e === "object" && (e as Record<string, unknown>).page !== undefined && !isPage((e as Record<string, unknown>).page))) {
      errors.push(`${at} (${idRaw}): evidence page must be a page number`); return;
    }
    // ---- optional typed extensions: absent is fine (v1 files); present must be well formed
    if (o.kind !== undefined && !(KINDS as readonly unknown[]).includes(o.kind)) { errors.push(`${at} (${idRaw}): invalid kind`); return; }
    if (o.reviewPriority !== undefined && !(REVIEW_PRIORITIES as readonly unknown[]).includes(o.reviewPriority)) { errors.push(`${at} (${idRaw}): invalid reviewPriority`); return; }
    if (o.basis !== undefined && !(BASES as readonly unknown[]).includes(o.basis)) { errors.push(`${at} (${idRaw}): invalid basis`); return; }
    let sop: ValidFinding["sopClassification"];
    if (o.sopClassification !== undefined && o.sopClassification !== null) {
      const s = o.sopClassification as Record<string, unknown>;
      const src = (s && typeof s === "object" ? s.source : undefined) as Record<string, unknown> | undefined;
      // A classification is only shown with the authoritative procedure that supports it.
      if (!s || typeof s !== "object" || typeof s.label !== "string" || !s.label.trim() || !src || typeof src !== "object" || typeof src.file !== "string" || !src.file.trim() || typeof src.location !== "string" || !src.location.trim()) {
        errors.push(`${at} (${idRaw}): sopClassification needs a label and a cited source file and location`); return;
      }
      sop = { label: s.label.slice(0, 120), source: { file: src.file.slice(0, 300), location: src.location.slice(0, 300), ...(typeof src.quote === "string" ? { quote: src.quote.slice(0, 1000) } : {}) } };
    }
    let related: string[] | undefined;
    if (o.relatedArtifacts !== undefined) {
      if (!Array.isArray(o.relatedArtifacts) || o.relatedArtifacts.some((a) => typeof a !== "string")) { errors.push(`${at} (${idRaw}): relatedArtifacts must be a list of file names`); return; }
      related = (o.relatedArtifacts as string[]).slice(0, 20).map((a) => a.slice(0, 300));
    }
    let affected: ValidFinding["affectedLocations"];
    if (o.affectedLocations !== undefined) {
      const list = o.affectedLocations;
      // Each affected location carries either the proposed correction or an explicit statement that no document change is proposed.
      const bad = !Array.isArray(list) || list.length > 50 || list.some((a) => !a || typeof a !== "object" || typeof (a as Record<string, unknown>).location !== "string" || !((a as Record<string, unknown>).location as string).trim() ||
        !["correction", "noChange"].some((k) => typeof (a as Record<string, unknown>)[k] === "string" && ((a as Record<string, unknown>)[k] as string).trim()));
      if (bad) { errors.push(`${at} (${idRaw}): each affected location needs a location and a correction or a noChange reason`); return; }
      affected = (list as Record<string, string>[]).map((a) => ({ location: a.location.slice(0, 300), ...(typeof a.correction === "string" && a.correction.trim() ? { correction: a.correction.slice(0, 2000) } : {}),
        ...(typeof a.noChange === "string" && a.noChange.trim() ? { noChange: a.noChange.slice(0, 1000) } : {}) }));
    }
    out.push({
      id, originalId: idRaw, category: o.category as Category, severity: o.severity as ValidFinding["severity"],
      ...(typeof o.confidence === "string" ? { confidence: o.confidence } : {}),
      ...(str(o.artifact, 300) !== undefined ? { artifact: str(o.artifact, 300)! } : {}), ...(str(o.location, 300) !== undefined ? { location: str(o.location, 300)! } : {}),
      ...(str(o.claim, 2000) !== undefined ? { claim: str(o.claim, 2000)! } : {}), problem: o.problem.slice(0, 4000),
      ...(str(o.recommendation, 2000) !== undefined ? { recommendation: str(o.recommendation, 2000)! } : {}), evidence,
      ...(o.kind !== undefined ? { kind: o.kind as Kind } : {}), ...(o.reviewPriority !== undefined ? { reviewPriority: o.reviewPriority as ValidFinding["reviewPriority"] } : {}),
      ...(o.basis !== undefined ? { basis: o.basis as ValidFinding["basis"] } : {}), ...(sop ? { sopClassification: sop } : {}),
      ...(related ? { relatedArtifacts: related } : {}), ...(affected ? { affectedLocations: affected } : {})
    });
  });
  // Top-level optional fields: per-artifact coverage (which pages were actually inspected) and whether the review could verify against sources.
  const top = raw as Record<string, unknown>;
  let coverage: ReviewCoverage[] | undefined;
  if (top.coverage !== undefined) {
    const cv = top.coverage;
    if (!Array.isArray(cv) || cv.length > 50 || cv.some((x) => !x || typeof x !== "object" || typeof (x as Record<string, unknown>).artifact !== "string" ||
      ((x as Record<string, unknown>).pagesTotal !== undefined && !isPage((x as Record<string, unknown>).pagesTotal)) ||
      ((x as Record<string, unknown>).pagesInspected !== undefined && (!Array.isArray((x as Record<string, unknown>).pagesInspected) || ((x as Record<string, unknown>).pagesInspected as unknown[]).some((p) => !isPage(p)))))) {
      errors.push("coverage must list artifacts with page numbers");
    } else {
      coverage = (cv as Record<string, unknown>[]).map((x) => ({ artifact: (x.artifact as string).slice(0, 300), ...(x.pagesTotal !== undefined ? { pagesTotal: x.pagesTotal as number } : {}),
        ...(x.pagesInspected !== undefined ? { pagesInspected: (x.pagesInspected as number[]).slice(0, 2000) } : {}), ...(typeof x.notes === "string" ? { notes: x.notes.slice(0, 1000) } : {}) }));
    }
  }
  if (top.reviewBasis !== undefined && !(REVIEW_BASES as readonly unknown[]).includes(top.reviewBasis)) errors.push("invalid reviewBasis");
  return errors.length ? { ok: false, errors: errors.slice(0, 10), reason: "invalid" } : { ok: true, findings: out, ...(coverage ? { coverage } : {}),
    ...(top.reviewBasis !== undefined ? { reviewBasis: top.reviewBasis as (typeof REVIEW_BASES)[number] } : {}) };
}

/**
 * Per-request selection for a review of uploaded case files. Pure: the route passes the case's file records. Targets and sources must be
 * case files, distinct, disjoint and within the Writer DO's limits; nothing is trimmed. Sources may be empty (document-only review).
 */
export function checkUploadReview(files: { name: string; size: number }[], targets: unknown, sources: unknown,
  limits: { maxFiles: number; maxBytes: number }): { ok: true; targets: string[]; sources: string[] } | { ok: false; error: string; status: number; names?: string[] } {
  const list = (v: unknown) => (v === undefined ? [] : Array.isArray(v) && v.every((x) => typeof x === "string") ? (v as string[]) : null);
  const t = list(targets), s = list(sources);
  if (!t || !s) return { ok: false, error: "targets and sources must be lists of case file names", status: 400 };
  if (t.length === 0) return { ok: false, error: "select at least one document to review", status: 400 };
  const dup = [...t, ...s].filter((n, i, all) => all.indexOf(n) !== i);
  const overlap = t.filter((n) => s.includes(n));
  if (overlap.length) return { ok: false, error: "a document cannot be both a review target and a reference source", status: 400, names: [...new Set(overlap)] };
  if (dup.length) return { ok: false, error: "duplicate file selection", status: 400, names: [...new Set(dup)] };
  const unknown = [...t, ...s].filter((n) => !files.some((f) => f.name === n));
  if (unknown.length) return { ok: false, error: "unknown files: choose uploaded files of this case", status: 400, names: unknown };
  if (t.length + s.length > limits.maxFiles) return { ok: false, error: `too many files for one review (${t.length + s.length} of at most ${limits.maxFiles}); deselect some`, status: 409 };
  const bytes = [...t, ...s].reduce((n, name) => n + (files.find((f) => f.name === name)?.size ?? 0), 0);
  if (bytes > limits.maxBytes) return { ok: false, error: "selected files exceed the combined size limit; deselect some", status: 409 };
  return { ok: true, targets: t, sources: s };
}

export interface RunLite { runId: string; role: string; parentRunId?: string }

/**
 * Server-side lineage rules for a revision: both runs belong to this case's records, the base is a writer or revision run (never a
 * Judge run), the Judge run reviewed exactly this base, and both finished as succeeded.
 */
export function checkRevisionLineage(
  caseRuns: RunLite[],
  base: { runId?: string; outcome?: RunOutcome; artifactsAvailable?: boolean } | null,
  judge: { runId?: string; outcome?: RunOutcome; artifactsAvailable?: boolean } | null
): { ok: true } | { ok: false; error: string; status: number } {
  const b = caseRuns.find((r) => r.runId === base?.runId);
  const j = caseRuns.find((r) => r.runId === judge?.runId);
  if (!b || !j) return { ok: false, error: "unknown base or judge run in this case", status: 404 };
  if (b.role === "utility" || b.role === "think") return { ok: false, error: "the base run is not a document run", status: 409 };
  if (b.role === "judge") return { ok: false, error: "the base run must be a writer or revision run, not a Judge run", status: 409 };
  if (j.role !== "judge") return { ok: false, error: "the findings run is not a Judge run", status: 409 };
  if (j.parentRunId !== b.runId) return { ok: false, error: "the Judge run did not review this base run (lineage mismatch)", status: 409 };
  if (!base?.artifactsAvailable || base.outcome !== "succeeded") return { ok: false, error: "the base run did not finish successfully; partial artifacts cannot be revised", status: 409 };
  if (!judge?.artifactsAvailable || judge.outcome !== "succeeded") return { ok: false, error: "the Judge run did not finish successfully", status: 409 };
  return { ok: true };
}

/** A Judge review needs a finished, successful writer or revision run. */
export function checkJudgeTarget(target: { role: string } | undefined, rec: { outcome?: RunOutcome; artifactsAvailable?: boolean } | null): { ok: true } | { ok: false; error: string; status: number } {
  if (!target) return { ok: false, error: "unknown run in this case", status: 404 };
  if (target.role === "judge") return { ok: false, error: "a Judge run cannot be reviewed", status: 409 };
  if (target.role === "utility" || target.role === "think") return { ok: false, error: "only document runs are reviewed by the Judge", status: 409 };
  if (!rec?.artifactsAvailable || rec.outcome !== "succeeded") return { ok: false, error: "the run did not finish successfully; partial artifacts are not reviewed by the normal workflow", status: 409 };
  return { ok: true };
}

/** Which selected ids are unknown. Rejecting these instead of silently dropping them. */
export function unknownIds(selected: string[], findings: { id: string }[]): string[] {
  const known = new Set(findings.map((f) => f.id));
  return selected.filter((s) => !known.has(s));
}

/** Echo-only placeholder findings (no model ran). They exercise every field of the findings contract so Studio and the validator are tested. */
export function simulatedFindings(names: string[], roles: Record<string, string>) {
  const reviewed = names.filter((n) => /artifact under review/.test(roles[n] ?? ""));
  const sources = names.filter((n) => !/artifact under review/.test(roles[n] ?? ""));
  return { simulated: true, note: "ECHO SIMULATION: no model ran; these are fixed placeholder findings that exercise the Studio plumbing.", reviewedArtifacts: reviewed,
        reviewBasis: sources.length ? "source_verification" : "internal_document_review",
        coverage: reviewed.map((artifact) => ({ artifact, pagesTotal: 1, pagesInspected: [1], notes: "(simulated) no page was actually rendered or viewed" })),
        findings: [
          { id: "F-01", category: "human_confirmation", severity: "major", confidence: "high", kind: "verification_request", reviewPriority: "P1", basis: "text", artifact: reviewed[0] ?? "", location: "(simulated)", claim: "(simulated claim)", problem: "(simulated) a person must confirm an item", evidence: [{ file: sources[0] ?? reviewed[0] ?? "", location: "(simulated)", quote: "(simulated)" }], recommendation: "(simulated) confirm with the responsible person",
            affectedLocations: [{ location: "(simulated)", noChange: "(simulated) verification only; no document change is proposed" }] },
          { id: "F-02", category: "evidence_correction", severity: "minor", confidence: "medium", kind: "confirmed_defect", reviewPriority: "P2", basis: "text", artifact: reviewed[0] ?? "", location: "(simulated)", claim: "(simulated claim)", problem: "(simulated) a value differs from its source", evidence: [{ file: sources[0] ?? reviewed[0] ?? "", location: "(simulated)", quote: "(simulated)" }], recommendation: "(simulated) replace with the source value",
            affectedLocations: [{ location: "(simulated)", correction: "(simulated) replace the value" }] },
          { id: "F-03", category: "format_defect", severity: "minor", confidence: "low", kind: "editorial_suggestion", reviewPriority: "P3", basis: "render", artifact: reviewed[0] ?? "", location: "(simulated) page 1", claim: "(simulated claim)", problem: "(simulated) a layout observation", evidence: [{ file: reviewed[0] ?? "", location: "(simulated) page 1", observation: "(simulated) observed on the rendered page", page: 1 }], recommendation: "(simulated) optional wording or layout change",
            ...(reviewed.length > 1 ? { relatedArtifacts: reviewed.slice(1) } : {}), affectedLocations: [{ location: "(simulated) page 1", correction: "(simulated) adjust the layout" }] }
        ], verifiedOk: ["(simulated)"], notChecked: ["Word pagination (not observable in the container)"] };
}

/**
 * Input limits of one specialist run, checked on the assembled input list before any reservation (the DocumentAgent re-checks at staging).
 * A size that cannot be known before staging is reported, never guessed: the route then relies on the staging check.
 */
export function checkInputLimits(inputs: { name: string; size?: number }[], limits: { maxFiles: number; maxBytes: number }): { ok: true } | { ok: false; error: string; status: number } {
  if (inputs.length > limits.maxFiles) return { ok: false, error: `too many inputs for one run (${inputs.length} of at most ${limits.maxFiles})`, status: 409 };
  const bytes = inputs.reduce((n, i) => n + (typeof i.size === "number" ? i.size : 0), 0);
  if (bytes > limits.maxBytes) return { ok: false, error: "inputs exceed the combined size limit", status: 409 };
  return { ok: true };
}

/**
 * Execution identity of an uploaded-document review: the pinned targets, the pinned sources and the scope. Order is not meaningful, so names
 * are sorted. Two requests with the same identity are the same review (the ledger refuses a concurrent duplicate); different selections differ.
 */
export async function uploadReviewKey(targets: { name: string; sha256: string }[], sources: { name: string; sha256: string }[], scope: string): Promise<string> {
  const canon = (xs: { name: string; sha256: string }[]) => [...xs].map((x) => JSON.stringify([x.name, x.sha256])).sort();
  const text = JSON.stringify({ t: canon(targets), s: canon(sources), scope: scope.trim() });
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

