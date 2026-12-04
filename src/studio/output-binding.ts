// S3 execution contracts (F1 Direct Evidence, F7 exact template binding, F8 traceability), as pure functions with no Cloudflare imports,
// so routes, DocumentAgent and Node tests share the exact same rules. See docs/research/s3-direct-evidence-plan.md.

/** Where a staged input came from (C2). What it IS stays in its role label (C3); designation never changes a role. */
export type Origin = "designated" | "think-added" | "owner-selected" | "case-file" | "run-artifact" | "platform-generated";

/**
 * How an output's template association was established:
 * - declared: named explicitly by the owner (owner-direct `outputs`) or by Think in the proposal (`template`);
 * - single-template: exactly one DOCX template was staged for a known output name, bound explicitly and shown before approval;
 * - inherited: copied from the base run's recorded binding, re-checked against the pinned template now staged;
 * - resolved-at-revision: a base with no recorded binding; resolved now from the staged templates. NOT a record of which template the
 *   base itself was produced with.
 */
export type BindingBasis = "declared" | "single-template" | "inherited" | "resolved-at-revision";
export interface OutputBinding { name: string; template: string | null; templateSha256: string | null; basis: BindingBasis }

/**
 * The output contract of one run.
 * - bound: output identities are known; each is bound to one template or explicitly to none. Exact binding.
 * - inferred: output names are NOT known before execution (owner-direct without `outputs`, or a revision without recorded bindings) and
 *   exactly one DOCX template is staged. Every DOCX deliverable is checked against it, reported as an inference, never as exact binding.
 * - none: no DOCX template is staged; no template verification.
 */
export type OutputPlan =
  | { mode: "bound"; bindings: OutputBinding[] }
  | { mode: "inferred"; template: string; templateSha256: string; basis: "single-template" | "resolved-at-revision" }
  | { mode: "none" };

export interface StagedRef { name: string; sha256?: string | null; role?: string }

/** Deliverables the platform itself defines; never "unexpected", never template-verified. */
export const SUPPLEMENTARY_OUTPUTS = ["notes.md", "revision-notes.md", "blocking-conflicts.md", "findings.json", "findings.md", "required-content.json"];
/** A Writer that cannot complete work without resolving a material conflict writes this file; the platform then reports the run as blocked. */
export const BLOCKING_CONFLICTS = "blocking-conflicts.md";
/** The verbatim user request, staged as context (never as an instruction source). */
export const REQUEST_NAME = "request.md";
export const REQUEST_ROLE = "original user request (context only; the owner-approved brief governs)";
const MAX_OUTPUTS = 10;

const lower = (s: string) => s.toLowerCase();
export const isDocxTemplate = (s: StagedRef) => /template/.test(s.role ?? "") && lower(s.name).endsWith(".docx");
const safeOutput = (n: string) => n.length > 0 && n.length <= 180 && !/[\\/\0]/.test(n) && n !== "." && n !== ".." && !n.startsWith(".");

type Fail = { ok: false; error: string; status: number; names?: string[] };

/** Owner-direct and production: resolve the output plan from the declared outputs (if any) and the staged inputs. */
export function resolveOutputPlan(declared: unknown, staged: StagedRef[]): { ok: true; plan: OutputPlan } | Fail {
  const templates = staged.filter(isDocxTemplate);
  if (declared === undefined || declared === null) {
    if (templates.length === 0) return { ok: true, plan: { mode: "none" } };
    if (templates.length === 1 && templates[0]!.sha256) {
      return { ok: true, plan: { mode: "inferred", template: templates[0]!.name, templateSha256: templates[0]!.sha256, basis: "single-template" } };
    }
    return { ok: false, status: 400, names: templates.map((t) => t.name),
      error: "several DOCX templates are staged: declare outputs, binding each output name to one template (or to none)" };
  }
  if (!Array.isArray(declared) || declared.length === 0 || declared.length > MAX_OUTPUTS) {
    return { ok: false, status: 400, error: `outputs must list 1 to ${MAX_OUTPUTS} outputs` };
  }
  const bindings: OutputBinding[] = [];
  const seen = new Set<string>();
  for (const raw of declared) {
    const o = raw as { name?: unknown; template?: unknown };
    if (!o || typeof o !== "object" || typeof o.name !== "string" || !(o.template === null || typeof o.template === "string")) {
      return { ok: false, status: 400, error: "each output needs a name and a template (a staged template name, or null for none)" };
    }
    const name = o.name.trim();
    if (!safeOutput(name)) return { ok: false, status: 400, error: "invalid output name", names: [name] };
    if (seen.has(lower(name))) return { ok: false, status: 400, error: "output names must be unique", names: [name] };
    if (SUPPLEMENTARY_OUTPUTS.includes(lower(name))) return { ok: false, status: 400, error: "this output name is reserved by the platform", names: [name] };
    if (staged.some((s) => lower(s.name) === lower(name))) return { ok: false, status: 400, error: "an output name must differ from every staged input name", names: [name] };
    seen.add(lower(name));
    if (o.template === null) { bindings.push({ name, template: null, templateSha256: null, basis: "declared" }); continue; }
    const t = templates.find((x) => x.name === o.template);
    if (!t?.sha256) return { ok: false, status: 400, error: "a bound template must be a staged DOCX template", names: [String(o.template)] };
    if (!lower(name).endsWith(".docx")) return { ok: false, status: 400, error: "only a DOCX output can be bound to a DOCX template", names: [name] };
    bindings.push({ name, template: t.name, templateSha256: t.sha256, basis: "declared" });
  }
  return { ok: true, plan: { mode: "bound", bindings } };
}

/** Think production: one known output per proposal. `template` undefined = not chosen by Think. */
export function resolveProductionBinding(output: string, template: string | null | undefined, staged: StagedRef[]): { ok: true; binding: OutputBinding } | Fail {
  const templates = staged.filter(isDocxTemplate);
  if (template === null) return { ok: true, binding: { name: output, template: null, templateSha256: null, basis: "declared" } };
  if (typeof template === "string") {
    const t = templates.find((x) => x.name === template);
    if (!t?.sha256) return { ok: false, status: 409, error: "template must name a DOCX template among the proposal's files", names: templates.map((x) => x.name) };
    return { ok: true, binding: { name: output, template: t.name, templateSha256: t.sha256, basis: "declared" } };
  }
  if (templates.length === 0) return { ok: true, binding: { name: output, template: null, templateSha256: null, basis: "declared" } };
  if (templates.length === 1 && templates[0]!.sha256) {
    return { ok: true, binding: { name: output, template: templates[0]!.name, templateSha256: templates[0]!.sha256, basis: "single-template" } };
  }
  return { ok: false, status: 409, error: "several DOCX templates are among the proposal's files: name the template for this output", names: templates.map((x) => x.name) };
}

/**
 * Revision: inherit the base run's recorded exact bindings when the same pinned templates are staged now; otherwise resolve from the staged
 * templates without claiming history. Stale (template missing or changed) and ambiguous associations are refused before anything is stored.
 */
export function revisionOutputPlan(basePlan: OutputPlan | undefined, staged: StagedRef[], baseOutputs: string[]): { ok: true; plan: OutputPlan } | Fail {
  const templates = staged.filter(isDocxTemplate);
  if (basePlan?.mode === "bound") {
    const bindings: OutputBinding[] = [];
    for (const b of basePlan.bindings) {
      if (!baseOutputs.some((n) => n === b.name)) continue; // only the documents this revision actually revises
      if (b.template === null) { bindings.push({ ...b, basis: "inherited" }); continue; }
      const now = templates.find((t) => t.name === b.template);
      if (!now || now.sha256 !== b.templateSha256) {
        return { ok: false, status: 409, error: "the base run's bound template is no longer staged with its recorded digest", names: [b.template] };
      }
      bindings.push({ ...b, basis: "inherited" });
    }
    if (bindings.length) return { ok: true, plan: { mode: "bound", bindings } };
  }
  if (templates.length === 0) return { ok: true, plan: { mode: "none" } };
  if (templates.length === 1 && templates[0]!.sha256) {
    return { ok: true, plan: { mode: "inferred", template: templates[0]!.name, templateSha256: templates[0]!.sha256, basis: "resolved-at-revision" } };
  }
  return { ok: false, status: 409, names: templates.map((t) => t.name),
    error: "several DOCX templates are staged and the base run records no template binding: the template of the revised document is ambiguous" };
}

export interface VerificationStep { artifact: string; template: string | null }
export interface BindingCheck { artifact: string; name: string; pass: boolean; hard: boolean; na?: boolean; detail?: string }

/**
 * Which deliverable is verified against which template, plus the binding checks themselves. Never verifies a deliverable against a template
 * it is not associated with. `plan` undefined = a record without a plan (admin route or a run started before S3): one template is inferred,
 * several give an explicit "not verified" check (no first-template fallback).
 */
export function verificationPlan(plan: OutputPlan | undefined, staged: StagedRef[], deliverables: { name: string }[]): { steps: VerificationStep[]; checks: BindingCheck[]; scope: string } {
  const docx = deliverables.filter((d) => lower(d.name).endsWith(".docx"));
  const effective: OutputPlan = plan ?? (() => {
    const t = staged.filter(isDocxTemplate);
    return t.length === 0 ? { mode: "none" as const } : t.length === 1 ? { mode: "inferred" as const, template: t[0]!.name, templateSha256: t[0]!.sha256 ?? "", basis: "single-template" as const }
      : { mode: "bound" as const, bindings: [] };
  })();
  const steps: VerificationStep[] = [], checks: BindingCheck[] = [];
  const stagedSha = (name: string) => staged.find((s) => s.name === name)?.sha256 ?? null;
  if (effective.mode === "none") return { steps, checks, scope: "no DOCX template staged: no template verification" };
  if (effective.mode === "inferred") {
    if (stagedSha(effective.template) !== effective.templateSha256) {
      for (const d of docx) checks.push({ artifact: d.name, name: "binding: template digest", pass: false, hard: true, detail: `staged ${effective.template} does not match the planned digest` });
      return { steps, checks, scope: `template ${effective.template} digest mismatch: not verified` };
    }
    for (const d of docx) steps.push({ artifact: d.name, template: effective.template });
    return { steps, checks, scope: `DOCX deliverables vs template ${effective.template} (${effective.templateSha256.slice(0, 12)}), INFERRED (${effective.basis}; output names were not declared before execution, not an exact binding); structural and validator checks only, not semantic correctness` };
  }
  if (!plan) {
    for (const d of docx) checks.push({ artifact: d.name, name: "binding: not verified", pass: false, hard: false, detail: "several DOCX templates were staged and no output binding was recorded" });
    return { steps, checks, scope: "ambiguous: several DOCX templates and no recorded output binding; not verified against any template" };
  }
  const parts: string[] = [];
  for (const b of effective.bindings) {
    const found = deliverables.find((d) => d.name === b.name);
    if (!found) { checks.push({ artifact: b.name, name: "binding: declared output present", pass: false, hard: true, detail: "the declared output was not produced" }); continue; }
    if (b.template === null) {
      if (lower(b.name).endsWith(".docx")) checks.push({ artifact: b.name, name: "binding: no template bound", pass: true, hard: false, na: true, detail: "declared without a template: no template or validator checks were performed" });
      parts.push(`${b.name} → (no template, ${b.basis})`);
      continue;
    }
    if (stagedSha(b.template) !== b.templateSha256) {
      checks.push({ artifact: b.name, name: "binding: template digest", pass: false, hard: true, detail: `staged ${b.template} does not match the bound digest` });
      continue;
    }
    steps.push({ artifact: b.name, template: b.template });
    parts.push(`${b.name} → ${b.template} (${(b.templateSha256 ?? "").slice(0, 12)}, ${b.basis})`);
  }
  for (const d of deliverables) {
    if (effective.bindings.some((b) => b.name === d.name) || SUPPLEMENTARY_OUTPUTS.includes(lower(d.name))) continue;
    if (lower(d.name).endsWith(".docx")) checks.push({ artifact: d.name, name: "binding: unexpected output", pass: false, hard: false, detail: "not a declared output: not verified against any template" });
  }
  return { steps, checks, scope: `exact output bindings: ${parts.join("; ") || "(none produced)"}; structural and validator checks only, not semantic correctness` };
}

// ---- F1: designation and the assembled staged set ---------------------------------------------------------------------------------

export interface DesignatableFile { name: string; size: number; sha256: string; role: string; key: string }

/** Validates a per-request designation against the route's case files. Refuses with the full list; never trims. */
export function checkDesignation(raw: unknown, files: DesignatableFile[], limits: { maxFiles: number; maxBytes: number; maxFileBytes: number }, caseId: string, inputPrefix?: string):
  { ok: true; designated: string[] } | Fail {
  if (raw === undefined) return { ok: true, designated: [] };
  if (!Array.isArray(raw) || raw.some((x) => typeof x !== "string")) return { ok: false, status: 400, error: "designated must be a list of case file names" };
  const names = raw as string[];
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  if (dup.length) return { ok: false, status: 400, error: "a designated file is listed twice", names: [...new Set(dup)] };
  const unknown = names.filter((n) => !files.some((f) => f.name === n));
  if (unknown.length) return { ok: false, status: 400, error: "designated files must be files of this case", names: unknown.slice(0, 20) };
  const picked = names.map((n) => files.find((f) => f.name === n)!);
  const unusable = picked.filter((f) => !f.key.startsWith(inputPrefix ?? `studio/${caseId}/inputs/`) || f.size <= 0 || f.size > limits.maxFileBytes).map((f) => f.name);
  if (unusable.length) return { ok: false, status: 400, error: "designated files must be stored case files within the per-file Writer limit", names: unusable.slice(0, 20) };
  // Room is kept for the platform's request.md and one earlier draft, so a designation that is accepted here can always be staged.
  if (names.length > limits.maxFiles - 2) return { ok: false, status: 400, error: `at most ${limits.maxFiles - 2} designated files per request`, names: names.slice(limits.maxFiles - 2) };
  const bytes = picked.reduce((n, f) => n + f.size, 0);
  if (bytes > limits.maxBytes) return { ok: false, status: 400, error: "designated files exceed the Writer's combined size limit", names };
  return { ok: true, designated: names };
}

export interface ProposalFile { name: string; sha256: string; role: string; inspected?: boolean; origin?: "designated" | "think-added"; thinkSelected?: boolean }

/**
 * Merges the turn's designated files with Think's additional choice. A designated file is never dropped or replaced: when Think also
 * selects it (same name, hence the same pinned snapshot entry) it keeps origin "designated" with thinkSelected. Without a designation the
 * historical shape (no origin fields) is kept, so earlier proposal digests stay valid.
 */
export function mergeProposalFiles(designated: ProposalFile[], thinkSelected: ProposalFile[]): ProposalFile[] {
  if (!designated.length) return thinkSelected;
  const out: ProposalFile[] = designated.map((d) => ({ ...d, origin: "designated" as const,
    ...(thinkSelected.some((t) => t.name === d.name) ? { thinkSelected: true } : {}) }));
  for (const t of thinkSelected) if (!out.some((o) => o.name === t.name)) out.push({ ...t, origin: "think-added" as const });
  return out;
}

/** The complete final staged set: unique names (case-insensitive) and the same count and size limits as the Writer's staging. */
export function checkStagedSet(items: { name: string; size?: number }[], limits: { maxFiles: number; maxBytes: number }): { ok: true } | Fail {
  const seen = new Map<string, string>();
  for (const i of items) {
    const k = lower(i.name);
    if (seen.has(k)) return { ok: false, status: 409, error: "two staged inputs would share one name", names: [seen.get(k)!, i.name] };
    seen.set(k, i.name);
  }
  if (items.length > limits.maxFiles) return { ok: false, status: 409, error: `too many inputs for one run (${items.length} of at most ${limits.maxFiles})`, names: items.map((i) => i.name) };
  const bytes = items.reduce((n, i) => n + (i.size ?? 0), 0);
  if (bytes > limits.maxBytes) return { ok: false, status: 409, error: "inputs exceed the combined size limit", names: items.map((i) => i.name) };
  return { ok: true };
}

// ---- F8: the audit record and its correspondence with what was actually staged ----------------------------------------------------

export interface PlannedInput { name: string; sha256: string | null; role: string; origin: Origin; runId?: string }
/**
 * Recorded at reservation: what the run was AUTHORIZED and PLANNED to receive. It never implies staging or execution; staging is established
 * separately by DocumentAgent's record and compared by `stagingCorrespondence`.
 */
export interface RunAudit {
  schema: "mira.run-audit/1"; recordedAt: "reservation";
  instructionsSha256: string;
  request?: { name: string; sha256: string; thinkRunId: string };
  inputs: PlannedInput[];
  /** Absent for runs whose deliverables are not documents (Judge). */
  outputs?: OutputPlan;
  /** PF-08 (product runs): the user whose explicit confirmation admitted the run, and the execution-contract digest they confirmed. */
  /** Product runs: who confirmed, the confirmed contract, and the execution-authorization generation it was admitted under (PF-03). */
  approval?: { by: string | null; contractSha256: string; execGen?: number };
}

/** Mechanical origin from the storage key, when a route does not state a more specific one. */
export function originOfKey(key: string, caseId: string, inputPrefix = `studio/${caseId}/inputs/`): Origin {
  return key.startsWith(inputPrefix) ? "case-file" : key.startsWith("runs/") ? "run-artifact" : "platform-generated";
}

export type Correspondence =
  | { state: "not_staged" }
  | { state: "matches"; inputs: number }
  | { state: "mismatch"; missing: string[]; unexpected: string[]; digest: string[]; role: string[] };

/** Planned (reservation) versus staged (DocumentAgent) inputs: names, digests and, where DocumentAgent recorded them, roles. */
export function stagingCorrespondence(planned: PlannedInput[] | undefined, staged: { name: string; sha256: string; role?: string }[] | undefined): Correspondence | null {
  if (!planned) return null;
  if (!staged || staged.length === 0) return { state: "not_staged" };
  const missing = planned.filter((p) => !staged.some((s) => s.name === p.name)).map((p) => p.name);
  const unexpected = staged.filter((s) => !planned.some((p) => p.name === s.name)).map((s) => s.name);
  const digest = planned.filter((p) => { const s = staged.find((x) => x.name === p.name); return !!s && p.sha256 !== null && s.sha256 !== p.sha256; }).map((p) => p.name);
  const role = planned.filter((p) => { const s = staged.find((x) => x.name === p.name); return !!s && s.role !== undefined && s.role !== p.role; }).map((p) => p.name);
  return missing.length || unexpected.length || digest.length || role.length ? { state: "mismatch", missing, unexpected, digest, role } : { state: "matches", inputs: planned.length };
}
