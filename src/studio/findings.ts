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
/**
 * Element-level assessment of a compound requirement or an omission (optional, per finding). Four statuses: `missing` is an assessment that the
 * element was looked for and is absent from the inspected content (its note must say what was inspected); an element that was not fully
 * inspected is `unclear`, never `missing`. The note is the reviewer's own statement, NOT a verified citation: a citation is a finding's
 * `evidence` item with a file and a location. The validator checks structure only; whether an assessment is true stays the reviewer's judgment.
 */
export const ELEMENT_STATUSES = ["satisfied", "missing", "not_applicable", "unclear"] as const;
export type ElementStatus = (typeof ELEMENT_STATUSES)[number];
export interface FindingElement { element: string; status: ElementStatus; note: string }

type EvidenceItem = { file?: string; location?: string; quote?: string; observation?: string; page?: number };
export interface ValidFinding {
  id: string; originalId: string; category: Category; severity: (typeof SEVERITIES)[number]; confidence?: string;
  artifact?: string; location?: string; claim?: string; problem?: string; recommendation?: string;
  evidence: EvidenceItem[];
  kind?: Kind; reviewPriority?: (typeof REVIEW_PRIORITIES)[number]; basis?: (typeof BASES)[number];
  sopClassification?: { label: string; source: { file: string; location: string; quote?: string } };
  relatedArtifacts?: string[];
  affectedLocations?: { location: string; correction?: string; noChange?: string }[];
  elements?: FindingElement[];
}
export interface ReviewCoverage { artifact: string; pagesTotal?: number; pagesInspected?: number[]; notes?: string }
export const CLOSURE_STATUSES = ["implemented", "partially_implemented", "not_implemented"] as const;
/** Closure review (S2): the Judge's per-location verdict on an approved change, from its own inspection of the revised document. */
export interface ClosureEntry { findingId: string; locationIndex?: number; status: (typeof CLOSURE_STATUSES)[number]; observation: string; evidence?: EvidenceItem[] }
export interface UnapprovedChange { location: string; observation: string; artifact?: string; page?: number }
export type FindingsResult = { ok: true; findings: ValidFinding[]; coverage?: ReviewCoverage[]; reviewBasis?: (typeof REVIEW_BASES)[number]; closure?: ClosureEntry[]; unapprovedChanges?: UnapprovedChange[] }
  | { ok: false; errors: string[]; /** missing: no findings.json collected or stored; unreadable: not JSON or not readable; invalid: fails the contract */ reason?: "missing" | "unreadable" | "invalid" };

/**
 * A JSON null in a genuinely optional field means "not given" (models often write null for a field that does not apply). Only optional keys
 * are dropped; required fields (id, category, severity, problem) and every present non-null value keep their strict checks.
 */
const OPTIONAL_FINDING_KEYS = ["confidence", "artifact", "location", "claim", "recommendation", "evidence", "kind", "reviewPriority", "basis", "sopClassification", "elements", "relatedArtifacts", "affectedLocations"];
const OPTIONAL_EVIDENCE_KEYS = ["file", "location", "quote", "observation", "page"];
const OPTIONAL_COVERAGE_KEYS = ["pagesTotal", "pagesInspected", "notes"];
const OPTIONAL_AFFECTED_KEYS = ["correction", "noChange"];
const dropNull = (v: unknown, keys: string[]) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  const o = { ...(v as Record<string, unknown>) };
  for (const k of keys) if (o[k] === null) delete o[k];
  return o;
};
/**
 * Coverage entry: a page count is 1-based, so `pagesTotal: 0` can only mean "no page count" (a text, spreadsheet or unrendered artifact), the same
 * as null or an absent key, which are accepted. It is read as not given. Nothing else is relaxed: a present non-integer, negative or oversized count
 * and every pagesInspected entry keep their strict checks, and no positive count is ever invented.
 */
const dropZeroPagesTotal = (c: unknown) => {
  if (!c || typeof c !== "object" || Array.isArray(c) || (c as Record<string, unknown>).pagesTotal !== 0) return c;
  const o = { ...(c as Record<string, unknown>) };
  delete o.pagesTotal;
  return o;
};
function normalizeNulls(raw: unknown): unknown {
  const top = dropNull(raw, ["coverage", "reviewBasis", "closure", "unapprovedChanges"]) as Record<string, unknown>;
  if (!top || typeof top !== "object" || Array.isArray(top)) return raw;
  return { ...top,
    ...(Array.isArray(top.coverage) ? { coverage: top.coverage.map((c) => dropZeroPagesTotal(dropNull(c, OPTIONAL_COVERAGE_KEYS))) } : {}),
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
    // Optional element-level assessment: strictly checked when present, never silently dropped, so an invalid block fails the whole file closed
    // (raw file kept, diagnostics returned) like every other malformed optional field.
    let elements: FindingElement[] | undefined;
    if (o.elements !== undefined) {
      const list = o.elements;
      const bad = !Array.isArray(list) || list.length < 1 || list.length > 30 || list.some((e) => !e || typeof e !== "object" || Array.isArray(e) ||
        typeof (e as Record<string, unknown>).element !== "string" || !((e as Record<string, unknown>).element as string).trim() ||
        !(ELEMENT_STATUSES as readonly unknown[]).includes((e as Record<string, unknown>).status) ||
        typeof (e as Record<string, unknown>).note !== "string" || !((e as Record<string, unknown>).note as string).trim());
      if (bad) { errors.push(`${at} (${idRaw}): elements must list 1-30 entries, each with an element, a status (satisfied, missing, not_applicable or unclear) and a note`); return; }
      elements = (list as Record<string, string>[]).map((e) => ({ element: e.element.trim().slice(0, 500), status: e.status as ElementStatus, note: e.note.trim().slice(0, 1000) }));
      // Structural consistency only: a confirmed defect stated through elements needs a demonstrated missing element. Unclear elements do not
      // downgrade a finding, and the kind is never rewritten here.
      if (o.kind === "confirmed_defect" && !elements.some((e) => e.status === "missing")) {
        errors.push(`${at} (${idRaw}): a confirmed_defect with elements needs at least one missing element`); return;
      }
    }
    out.push({
      id, originalId: idRaw, category: o.category as Category, severity: o.severity as ValidFinding["severity"],
      ...(typeof o.confidence === "string" ? { confidence: o.confidence } : {}),
      ...(str(o.artifact, 300) !== undefined ? { artifact: str(o.artifact, 300)! } : {}), ...(str(o.location, 300) !== undefined ? { location: str(o.location, 300)! } : {}),
      ...(str(o.claim, 2000) !== undefined ? { claim: str(o.claim, 2000)! } : {}), problem: o.problem.slice(0, 4000),
      ...(str(o.recommendation, 2000) !== undefined ? { recommendation: str(o.recommendation, 2000)! } : {}), evidence,
      ...(o.kind !== undefined ? { kind: o.kind as Kind } : {}), ...(o.reviewPriority !== undefined ? { reviewPriority: o.reviewPriority as ValidFinding["reviewPriority"] } : {}),
      ...(o.basis !== undefined ? { basis: o.basis as ValidFinding["basis"] } : {}), ...(sop ? { sopClassification: sop } : {}),
      ...(related ? { relatedArtifacts: related } : {}), ...(affected ? { affectedLocations: affected } : {}), ...(elements ? { elements } : {})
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
  // Closure reviews (S2): optional; present values are strictly checked like every other optional field.
  let closure: ClosureEntry[] | undefined;
  if (top.closure !== undefined) {
    const cl = top.closure;
    const badEntry = (x: unknown) => {
      if (!x || typeof x !== "object" || Array.isArray(x)) return true;
      const o = x as Record<string, unknown>;
      return typeof o.findingId !== "string" || !/^[A-Za-z0-9._-]{1,40}$/.test(o.findingId.trim()) || !(CLOSURE_STATUSES as readonly unknown[]).includes(o.status) ||
        typeof o.observation !== "string" || !o.observation.trim() || (o.locationIndex !== undefined && o.locationIndex !== null && !(Number.isInteger(o.locationIndex) && (o.locationIndex as number) >= 0 && (o.locationIndex as number) < 50)) ||
        (o.evidence !== undefined && o.evidence !== null && !Array.isArray(o.evidence));
    };
    if (!Array.isArray(cl) || cl.length > 500 || cl.some(badEntry)) errors.push("closure entries need a findingId, a status (implemented, partially_implemented or not_implemented), an observation and an optional locationIndex");
    else closure = (cl as Record<string, unknown>[]).map((o) => ({ findingId: /^JF-/.test((o.findingId as string).trim()) ? (o.findingId as string).trim() : canonicalId((o.findingId as string).trim()), status: o.status as ClosureEntry["status"], observation: (o.observation as string).slice(0, 2000),
      ...(Number.isInteger(o.locationIndex) ? { locationIndex: o.locationIndex as number } : {}),
      ...(Array.isArray(o.evidence) ? { evidence: (o.evidence as unknown[]).slice(0, 10).map((e) => { const x = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
        return { ...(str(x.file, 300) !== undefined ? { file: str(x.file, 300)! } : {}), ...(str(x.location, 300) !== undefined ? { location: str(x.location, 300)! } : {}),
          ...(str(x.quote, 1000) !== undefined ? { quote: str(x.quote, 1000)! } : {}), ...(str(x.observation, 1000) !== undefined ? { observation: str(x.observation, 1000)! } : {}), ...(isPage(x.page) ? { page: x.page as number } : {}) }; }) } : {}) }));
  }
  let unapproved: UnapprovedChange[] | undefined;
  if (top.unapprovedChanges !== undefined) {
    const uc = top.unapprovedChanges;
    if (!Array.isArray(uc) || uc.length > 100 || uc.some((x) => !x || typeof x !== "object" || typeof (x as Record<string, unknown>).location !== "string" || !((x as Record<string, unknown>).location as string).trim() ||
      typeof (x as Record<string, unknown>).observation !== "string" || !((x as Record<string, unknown>).observation as string).trim() ||
      ((x as Record<string, unknown>).page !== undefined && (x as Record<string, unknown>).page !== null && !isPage((x as Record<string, unknown>).page)))) {
      errors.push("unapprovedChanges entries need a location and an observation");
    } else unapproved = (uc as Record<string, unknown>[]).map((x) => ({ location: (x.location as string).slice(0, 300), observation: (x.observation as string).slice(0, 2000),
      ...(typeof x.artifact === "string" ? { artifact: x.artifact.slice(0, 300) } : {}), ...(isPage(x.page) ? { page: x.page as number } : {}) }));
  }
  return errors.length ? { ok: false, errors: errors.slice(0, 10), reason: "invalid" } : { ok: true, findings: out, ...(coverage ? { coverage } : {}),
    ...(top.reviewBasis !== undefined ? { reviewBasis: top.reviewBasis as (typeof REVIEW_BASES)[number] } : {}), ...(closure ? { closure } : {}), ...(unapproved ? { unapprovedChanges: unapproved } : {}) };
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

/**
 * Task roles (C3): the meaning of a selected SOURCE within THIS review request only. Per selected source; absent means today's behaviour
 * ("source document"). `target` is not a source role (targets are always the artifact under review). The stored role of the uploaded file
 * (reference, evidence, template) is never changed by a task role.
 */
export const TASK_ROLES = ["requirement", "evidence"] as const;
export type TaskRole = (typeof TASK_ROLES)[number];
export const TASK_ROLE_LABELS: Record<TaskRole, string> = {
  requirement: "requirement for this review (normative source: states what must be done, included or true)",
  evidence: "evidence for this review (event evidence: establishes what happened)"
};
export function checkTaskRoles(raw: unknown, sources: string[]): { ok: true; roles: Record<string, TaskRole> } | { ok: false; error: string; status: number; names?: string[] } {
  if (raw === undefined || raw === null) return { ok: true, roles: {} };
  if (typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "taskRoles must map selected source names to a role", status: 400 };
  const roles: Record<string, TaskRole> = {};
  const outside: string[] = [];
  for (const [name, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === undefined || v === null || v === "" || v === "source") continue; // absent or the default: nothing to record
    if (!(TASK_ROLES as readonly unknown[]).includes(v)) return { ok: false, error: `unknown task role for ${name}: use requirement or evidence`, status: 400, names: [name] };
    if (!sources.includes(name)) { outside.push(name); continue; }
    roles[name] = v as TaskRole;
  }
  if (outside.length) return { ok: false, error: "a task role can be set only for a source selected in this request", status: 400, names: outside.slice(0, 20) };
  return { ok: true, roles };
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
export async function uploadReviewKey(targets: { name: string; sha256: string }[], sources: { name: string; sha256: string; taskRole?: string }[], scope: string): Promise<string> {
  const canon = (xs: { name: string; sha256: string }[]) => [...xs].map((x) => JSON.stringify([x.name, x.sha256])).sort();
  // Task roles are part of the execution identity, but only when set: a review without them keeps exactly the key it always had.
  const roles = sources.filter((x) => x.taskRole).map((x) => JSON.stringify([x.name, x.taskRole])).sort();
  const text = JSON.stringify({ t: canon(targets), s: canon(sources), scope: scope.trim(), ...(roles.length ? { r: roles } : {}) });
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}


// ---- S2: owner decisions on Judge findings (approve, revise, re-review) --------------------------------------------------------------------

export const DECISIONS = ["accepted", "rejected", "deferred"] as const;
export type Decision = (typeof DECISIONS)[number];
const MAX_INSTRUCTION = 2000;

/** One finding that the owner approved for a document change, with exactly the locations approved. */
export interface ApprovedChange {
  id: string; kind?: Kind; category: Category; severity: ValidFinding["severity"]; reviewPriority?: ValidFinding["reviewPriority"];
  artifact?: string; claim?: string; problem: string; recommendation?: string; evidence: ValidFinding["evidence"];
  /** The Judge's element-level assessment, carried as context only. It authorizes no change beyond the approved locations. */
  elements?: FindingElement[];
  /** Whole finding (it has no affectedLocations) or the approved affectedLocations, by their index in the finding. */
  scope: "finding" | "locations";
  approvedLocations: { index: number; location: string; correction?: string; noChange?: string }[];
  notApprovedLocations: { index: number; location: string }[];
  instruction?: string;
}
export interface AcceptedWithoutChange { id: string; kind?: Kind; category: Category; problem: string; state: "accepted_pending_verification" | "accepted_pending_finalization" | "accepted_no_document_change" }
export interface ResolvedDecisions {
  approvedChanges: ApprovedChange[]; acceptedWithoutModification: AcceptedWithoutChange[];
  rejectedFindingIds: string[]; deferredFindingIds: string[]; undecidedFindingIds: string[];
}
type Fail = { ok: false; error: string; status: number; ids?: string[] };

/**
 * Resolve the owner's per-finding decisions against the validated findings. Pure and strict: anything stale, unknown, contradictory or
 * ambiguous is refused, never repaired. Accepting a finding never authorizes a change; only an explicit `modify` does, and only for an
 * accepted finding. `modify` names affectedLocations indices (or `true` for a finding that has no locations). An instruction is accepted only
 * together with an approved change and never widens it. `baseArtifacts` are the documents the revision may change: an approved change whose
 * finding concerns another document is refused.
 */
export function resolveDecisions(findings: ValidFinding[], raw: unknown, baseArtifacts: string[]): { ok: true; value: ResolvedDecisions } | Fail {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: "decisions must be a non-empty list", status: 400 };
  if (raw.length > 200) return { ok: false, error: "too many decisions (limit 200)", status: 400 };
  const byId = new Map(findings.map((f) => [f.id, f]));
  const seen = new Set<string>();
  const out: ResolvedDecisions = { approvedChanges: [], acceptedWithoutModification: [], rejectedFindingIds: [], deferredFindingIds: [], undecidedFindingIds: [] };
  const unknown: string[] = [];
  for (const [i, entry] of raw.entries()) {
    const at = `decision #${i + 1}`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return { ok: false, error: `${at}: not an object`, status: 400 };
    const d = entry as Record<string, unknown>;
    const extra = Object.keys(d).filter((k) => !["id", "decision", "modify", "instruction"].includes(k));
    if (extra.length) return { ok: false, error: `${at}: unknown fields ${extra.slice(0, 5).join(", ")}`, status: 400 };
    if (typeof d.id !== "string" || !/^[A-Za-z0-9._-]{1,40}$/.test(d.id)) return { ok: false, error: `${at}: invalid finding id`, status: 400 };
    // exact Judge ids only (JF-nn), as the legacy selection requires: an F-nn id is unknown, never silently mapped
    const id = d.id;
    const f = byId.get(id);
    if (!f) { unknown.push(d.id); continue; }
    if (seen.has(id)) return { ok: false, error: `${at}: more than one decision for ${id}`, status: 400 };
    seen.add(id);
    if (!(DECISIONS as readonly unknown[]).includes(d.decision)) return { ok: false, error: `${at} (${id}): decision must be accepted, rejected or deferred`, status: 400 };
    const decision = d.decision as Decision;
    if (d.instruction !== undefined && (typeof d.instruction !== "string" || !d.instruction.trim() || d.instruction.length > MAX_INSTRUCTION)) {
      return { ok: false, error: `${at} (${id}): instruction must be non-empty text (max ${MAX_INSTRUCTION} chars)`, status: 400 };
    }
    const instruction = typeof d.instruction === "string" ? d.instruction.trim() : undefined;
    if (d.modify === undefined) {
      if (instruction) return { ok: false, error: `${at} (${id}): an instruction is accepted only together with an approved modification`, status: 400 };
      if (decision === "rejected") out.rejectedFindingIds.push(id);
      else if (decision === "deferred") out.deferredFindingIds.push(id);
      else out.acceptedWithoutModification.push({ id, ...(f.kind ? { kind: f.kind } : {}), category: f.category, problem: f.problem ?? "",
        state: f.kind === "verification_request" ? "accepted_pending_verification" : f.kind === "finalization_check" ? "accepted_pending_finalization" : "accepted_no_document_change" });
      continue;
    }
    if (decision !== "accepted") return { ok: false, error: `${at} (${id}): only an accepted finding can authorize a modification`, status: 400 };
    if (f.artifact && !baseArtifacts.includes(f.artifact)) {
      return { ok: false, error: `${at} (${id}): the finding concerns ${f.artifact}, which is not a document of this revision`, status: 409 };
    }
    const locs = f.affectedLocations ?? [];
    let approved: ApprovedChange["approvedLocations"] = [];
    let scope: ApprovedChange["scope"];
    if (locs.length === 0) {
      if (d.modify !== true) return { ok: false, error: `${at} (${id}): this finding lists no affected locations; approve it as a whole with modify: true`, status: 400 };
      scope = "finding";
    } else {
      const m = d.modify;
      if (!Array.isArray(m) || m.length === 0 || m.some((x) => !Number.isInteger(x) || x < 0 || x >= locs.length) || new Set(m).size !== m.length) {
        return { ok: false, error: `${at} (${id}): modify must list distinct affected-location numbers between 0 and ${locs.length - 1}`, status: 400 };
      }
      const idx = [...(m as number[])].sort((a, b) => a - b);
      for (const k of idx) {
        // A location for which the Judge proposed no change has nothing to apply: the owner must state the change, or not approve it.
        if (!locs[k].correction && !instruction) return { ok: false, error: `${at} (${id}): location ${k} proposes no change; add an instruction or do not approve it`, status: 400 };
      }
      approved = idx.map((k) => ({ index: k, ...locs[k] }));
      scope = "locations";
    }
    out.approvedChanges.push({ id, ...(f.kind ? { kind: f.kind } : {}), category: f.category, severity: f.severity, ...(f.reviewPriority ? { reviewPriority: f.reviewPriority } : {}),
      ...(f.artifact ? { artifact: f.artifact } : {}), ...(f.claim ? { claim: f.claim } : {}), problem: f.problem ?? "", ...(f.recommendation ? { recommendation: f.recommendation } : {}),
      evidence: f.evidence, ...(f.elements ? { elements: f.elements } : {}), scope, approvedLocations: approved,
      notApprovedLocations: locs.map((l, k) => ({ index: k, location: l.location })).filter((l) => !approved.some((a) => a.index === l.index)),
      ...(instruction ? { instruction } : {}) });
  }
  if (unknown.length) return { ok: false, error: "unknown finding ids (Judge findings are JF-nn)", status: 400, ids: unknown.slice(0, 10) };
  if (out.approvedChanges.length === 0) return { ok: false, error: "no modification is approved: accepting a finding does not authorize a document change", status: 400 };
  out.undecidedFindingIds = findings.map((f) => f.id).filter((id) => !seen.has(id));
  return { ok: true, value: out };
}

/** The file the reviser receives (selected-findings.json, schema 2). Self-describing: the approval scope and its rules travel with it. */
export function selectionDocument(binding: { judgeRunId: string; findingsSha256: string; mode: "uploaded" | "run"; base: { name: string; sha256: string }[] }, d: ResolvedDecisions) {
  return {
    schema: "mira.selected-findings/2", binding,
    rules: [
      "Change the document ONLY for approvedChanges, and only at their approvedLocations (scope \"finding\": the finding as a whole). Everything else stays as it is.",
      "An owner instruction applies only within its approved locations. It never authorizes any other change. If it conflicts with the sources or the approved scope, do not apply it; report it.",
      "acceptedWithoutModification, rejected, deferred and undecided findings authorize NO document change.",
      "Accepting a finding, or revising the document, does not mean that any clinical or operational issue is resolved, verified, signed or approved.",
      // Only when an approved finding carries elements, so every other selection document stays byte-identical.
      // Elements never act as authorization or as a veto: the approved locations and the owner instruction define the change (readiness review F2).
      ...(d.approvedChanges.some((c) => c.elements) ? ["An approved change may carry elements (the Judge's assessment of each part of a compound requirement). They are context only: they neither authorize a change nor withhold an approved one. The approvedLocations and any owner instruction define the change; handle every approved location whatever the element statuses (satisfied, missing, not_applicable or unclear). Change nothing outside the approved locations because of an element, and do not treat an element note as a verified citation. An approval is not proof that the change is correct: re-check it against the sources, and if it conflicts with them or cannot be made safely, do not apply it and report it as not applied."] : [])
    ],
    approvedChanges: d.approvedChanges, acceptedWithoutModification: d.acceptedWithoutModification,
    rejectedFindingIds: d.rejectedFindingIds, deferredFindingIds: d.deferredFindingIds, undecidedFindingIds: d.undecidedFindingIds
  };
}

/** The server-resolved origin of a revision's decisions and its base document, shown with the paid confirmation (readiness review F3). */
export type AuthorizationBinding = {
  judgeRunId: string;
  /** initial: review of an uploaded case file; run: review of a Writer run's output; closure / independent: re-review of a revision run. */
  review: "initial" | "run" | "closure" | "independent";
  /** The document version the revision will change, pinned by digest. */
  base: { name: string; sha256: string }[];
  /** Where that version came from: the uploaded case file, or the deliverables of a recorded run. */
  baseOrigin: { kind: "case_file" } | { kind: "run_output"; runId: string; role: string };
};

export function reviewKindOf(ri: { mode: "uploaded" | "run"; purpose?: "closure" | "independent" } | undefined): AuthorizationBinding["review"] {
  return ri?.purpose ?? (ri?.mode === "uploaded" ? "initial" : "run");
}

/**
 * What a revision will be authorized to change, taken from the server-resolved decisions. The paid confirmation shows it, and the confirm
 * request is bound to it by the digest of the exact selected-findings.json that will be staged. It never widens or reinterprets a decision.
 */
export function authorizationSummary(d: ResolvedDecisions, binding?: AuthorizationBinding) {
  const ref = (id: string) => (binding ? { ref: `${binding.judgeRunId}#${id}` } : {});
  return {
    // Readiness review F3: which review the decisions come from and which document version will be revised (display only; the
    // confirmation stays bound to the digest of the staged selected-findings.json, whose own binding carries the same facts).
    ...(binding ? { binding } : {}),
    approvedChanges: d.approvedChanges.map((c) => ({ id: c.id, ...ref(c.id), scope: c.scope, locations: c.approvedLocations.map((l) => ({ index: l.index, location: l.location })),
      instruction: c.instruction ?? null })),
    acceptedWithoutModification: d.acceptedWithoutModification.map((a) => a.id),
    rejected: d.rejectedFindingIds, deferred: d.deferredFindingIds, undecided: d.undecidedFindingIds
  };
}

/**
 * The base of an uploaded-document revision is exactly what the uploaded review examined: its recorded target, still present in the case with
 * the recorded digest, and its recorded sources likewise. One target only in S2: a multi-target review is refused rather than guessed.
 */
export function checkUploadRevisionBase(review: { mode: string; targets: { name: string; sha256: string }[]; sources: { name: string; sha256: string; role: string }[] } | undefined,
  files: { name: string; sha256: string }[]): { ok: true; target: { name: string; sha256: string } } | Fail {
  if (!review || review.mode !== "uploaded") return { ok: false, error: "this Judge run is not a review of uploaded documents", status: 409 };
  if (review.targets.length !== 1) return { ok: false, error: "revision of a review with several target documents is not supported: review one document per request to revise it", status: 409 };
  const stale = [...review.targets, ...review.sources].filter((x) => !files.some((f) => f.name === x.name && f.sha256 === x.sha256)).map((x) => x.name);
  if (stale.length) return { ok: false, error: "a reviewed document or source is no longer in the case with the reviewed digest", status: 409, ids: stale.slice(0, 10) };
  return { ok: true, target: review.targets[0] };
}

/**
 * Deterministic closure summary from the owner's decisions and the Judge's closure entries. Every approved location gets a status; one the
 * Judge did not report is "not_reported", never assumed done. Open items are listed from the decisions. This is the state of the DOCUMENT
 * correction only: it never says that an underlying clinical or operational issue is resolved.
 */
export function closureSummary(selection: { approvedChanges?: ApprovedChange[]; acceptedWithoutModification?: AcceptedWithoutChange[]; deferredFindingIds?: string[]; undecidedFindingIds?: string[]; rejectedFindingIds?: string[] },
  fr: { closure?: ClosureEntry[]; unapprovedChanges?: UnapprovedChange[] }) {
  const entries = fr.closure ?? [];
  const items = (selection.approvedChanges ?? []).flatMap((c) => (c.scope === "finding" ? [undefined] : c.approvedLocations.map((l) => l.index)).map((index) => {
    const hit = entries.find((e) => e.findingId === c.id && (index === undefined ? e.locationIndex === undefined : e.locationIndex === index));
    return { findingId: c.id, ...(index !== undefined ? { locationIndex: index, location: c.approvedLocations.find((l) => l.index === index)!.location } : {}),
      status: hit ? hit.status : "not_reported" as const, ...(hit ? { observation: hit.observation } : {}) };
  }));
  const approvedKeys = new Set(items.map((i) => `${i.findingId}#${i.locationIndex ?? ""}`));
  const outOfScope = entries.filter((e) => !approvedKeys.has(`${e.findingId}#${e.locationIndex ?? ""}`)).map((e) => ({ findingId: e.findingId, ...(e.locationIndex !== undefined ? { locationIndex: e.locationIndex } : {}), status: e.status }));
  const open = [
    ...items.filter((i) => i.status !== "implemented").map((i) => ({ findingId: i.findingId, ...(i.locationIndex !== undefined ? { locationIndex: i.locationIndex } : {}), state: i.status })),
    ...(selection.acceptedWithoutModification ?? []).map((a) => ({ findingId: a.id, state: a.state })),
    ...(selection.deferredFindingIds ?? []).map((id) => ({ findingId: id, state: "deferred" })),
    ...(selection.undecidedFindingIds ?? []).map((id) => ({ findingId: id, state: "undecided" }))
  ];
  return { items, unapprovedChanges: fr.unapprovedChanges ?? [], outOfScopeEntries: outOfScope, openItems: open, rejectedFindingIds: selection.rejectedFindingIds ?? [],
    complete: items.length > 0 && items.every((i) => i.status === "implemented") && (fr.unapprovedChanges ?? []).length === 0,
    statement: "Document-correction status only. It does not establish that any clinical or operational issue is resolved, verified, signed or approved." };
}

/** Echo-only closure entries: every approved location is reported as simulated, so the closure view can be exercised without a model. */
export function simulatedClosure(selection: { approvedChanges?: ApprovedChange[] } | null) {
  return (selection?.approvedChanges ?? []).flatMap((c) => (c.scope === "finding" ? [undefined] : c.approvedLocations.map((l) => l.index))
    .map((index) => ({ findingId: c.id, ...(index !== undefined ? { locationIndex: index } : {}), status: "implemented", observation: "(simulated) no model compared the documents" })));
}
