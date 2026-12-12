// Starting a Writer-family run: Product admission (the authorization recorded by the Product route), prior-draft inputs, and the
// start itself (reservation, staging, the admitted settings the agent must match).
import { checkGate } from "../runtime/gate";
import { parseDeadlineMs } from "../runtime/budget-config";
import { startFailureAction } from "../runtime/lifecycle";
import { TASK_SKILLS } from "../tasks/skills";
import type { ReviewInputs, RevisionInputs } from "./ledger-core";
import { type CaseRun, type CaseState, type Limits, type Role } from "./case";
import { digest } from "../utilities/timeline/think-workbook";
import { originOfKey, type Origin, type OutputPlan, type RunAudit } from "./output-binding";
import { writerSettings, type WriterSettings } from "../runtime/writer-settings";
import { caseInputPrefix, productionAttempts, productionAttemptState, productionBudgetRemaining, writerReservationUsd } from "./ledger-core";
import { json, ledger, agent, runView, studioConfig } from "./http";

/**
 * internal.productCase: set ONLY by the product API (src/product/api.ts) after it has authenticated the user and authorized the operation
 * on that conversation. Without it, a product (tenant) case is unknown here: Studio credentials never read or act on tenant content.
 */
/**
 * The product API's internal caller context. `authorize` is called by the Writer admission immediately before the reservation ("admit")
 * and again after the run was dispatched ("dispatched"); a non-null result refuses before anything is reserved, or cancels the dispatched
 * run (PF-03). `approver` is the product user whose confirmation admitted the run (PF-08).
 */
export interface ProductCaseContext { productCase: string; approver?: string; authorize?: (stage: "admit" | "dispatched") => Promise<string | null>;
  /** PF-03: the conversation's execution-authorization generation observed by the last successful "admit" (carried to the Writer). */
  executionGeneration?: () => number | undefined }

export interface StartArgs { role: Role; task: string; instructions: string; inputs: { name: string; key: string; role?: string; expectedSha256?: string; origin?: Origin; size?: number }[]; label: string; parentRunId?: string; confirmPaid: boolean; inputNames?: string[]; originalInstructions?: string; runId?: string; productionSha256?: string; productionProposalId?: string; productionRetryFrom?: string; productionInputs?: CaseRun["productionInputs"]; writerInstructions?: CaseRun["writerInstructions"]; documentSkill?: CaseRun["documentSkill"]; reviewInputs?: ReviewInputs; revisionInputs?: RevisionInputs;
  /** A revision's effective authorization: the digest of the selected-findings.json to be staged and its summary. A paid start must confirm this exact digest. */
  authorization?: { sha256: string; summary: unknown }; confirmedAuthorizationSha256?: string;
  /** F7: the run's output contract (exact bindings, a reported inference, or none). Absent: DocumentAgent infers from the staged templates. */
  outputPlan?: OutputPlan;
  /** F1/F8: the verbatim user request this run descends from, by digest. */
  request?: RunAudit["request"];
  /** PF-03: product re-authorization immediately before the reservation and after dispatch (see ProductCaseContext). */
  authorize?: ProductCaseContext["authorize"];
  executionGeneration?: ProductCaseContext["executionGeneration"];
  /** PF-08: who confirmed which execution contract (product runs), recorded with the reservation. */
  approval?: RunAudit["approval"];
  /** PF-08: the reservation amount the confirmed contract states (checked inside the reservation) and the admitted agent settings. */
  expectLimitUsd?: number;
  admitted?: AdmittedSettings }

/**
 * The earlier draft a production revision edited is a run artifact, not a case file, so `inputNames` cannot restage it. Rebuild it from the
 * run's recorded provenance: a parent run of this case, the staged name and the exact digest the revision was given.
 */
/** Sizes of the earlier drafts a run restages (from the parent run's collected artifact). An unknown size is left out: staging re-checks. */
export async function priorDraftSizes(env: Env, c: CaseState, run: CaseRun): Promise<{ name: string; size?: number }[]> {
  const out: { name: string; size?: number }[] = [];
  for (const input of run.productionInputs ?? []) {
    if (!input.parentRunId || !c.runs.some((entry) => entry.runId === input.parentRunId)) continue;
    const rec = await agent(env, input.parentRunId).status().catch(() => null);
    const art = rec?.artifacts.find((a) => a.name === input.originalName && a.kind === "deliverable");
    out.push({ name: input.name, ...(art ? { size: art.size } : {}) });
  }
  return out;
}

export function priorDraftInputs(c: CaseState, run: CaseRun, role: string) {
  return (run.productionInputs ?? []).flatMap((input) => input.parentRunId && c.runs.some((entry) => entry.runId === input.parentRunId)
    ? [{ name: input.name, key: `runs/${input.parentRunId}/artifacts/${input.originalName}`, expectedSha256: input.sha256, role }] : []);
}

/**
 * PF-08: the complete effective settings a product Writer start was admitted with (the approved execution contract's material settings).
 * The agent refuses to start or stage when what would run differs; it uses the admitted deadline and reservation. PF-03: `execGen` is the
 * conversation's execution-authorization generation at admission; every later Writer authorization check requires the same generation.
 */
export interface AdmittedSettings extends WriterSettings { deadlineMs: number; reservationUsd?: number; execGen?: number; image?: string | null }

/**
 * PF-03/PF-08 for a Product Judge or revision run: the execution contract the user confirms (what the run concerns, the effective settings with
 * the role's digest-pinned image, the limits, the reservation and the deadline), the conversation's authorization re-checks and the
 * approving user. A request whose `contractSha256` is not this contract's digest gets the contract to confirm (409), in Echo too, before
 * anything is reserved. Null when the request is not a Product request.
 */
export async function productAdmission(env: Env, internal: ProductCaseContext | undefined, c: CaseState, limits: Limits & { perRunUsd: number },
  role: "judge" | "revision", subject: Record<string, unknown>, confirmed: unknown): Promise<{ args: Partial<StartArgs> } | { response: Response } | null> {
  if (internal?.productCase !== c.id) return null;
  const image = await env.DocumentAgent.getByName(role === "judge" ? "judge-settings-probe" : "rev-settings-probe").writerImage().catch(() => null);
  if (env.MIRA_RUNTIME === "claude" && !/@sha256:[0-9a-f]{64}$/.test(image ?? "")) {
    return { response: json({ error: `paid Product execution requires the digest-pinned prebuilt ${role === "judge" ? "Judge" : "Writer"} image; none is configured`, status: "not_started" }, 409) };
  }
  const admitted: AdmittedSettings = { ...writerSettings(env, role), deadlineMs: parseDeadlineMs(env.MIRA_RUN_DEADLINE_MIN), image: image ?? null };
  const reservationUsd = writerReservationUsd(c, limits, role);
  const contract = { schema: role === "judge" ? "mira.judge-contract/1" : "mira.revision-contract/1", role, ...subject, settings: admitted,
    limits: { perRunUsd: limits.perRunUsd, perCaseUsd: limits.perCaseUsd }, reservationUsd, runDeadlineMs: admitted.deadlineMs };
  const contractSha256 = await digest(new TextEncoder().encode(JSON.stringify(contract)).buffer as ArrayBuffer);
  if (confirmed !== contractSha256) {
    return { response: json({ error: "Confirm the current execution settings", needsConfirmation: true, kind: "execution", stale: typeof confirmed === "string" && !!confirmed,
      execution: { contract, sha256: contractSha256 } }, 409) };
  }
  return { args: { authorize: internal.authorize, executionGeneration: internal.executionGeneration, approval: { by: internal.approver ?? null, contractSha256 }, admitted,
    ...(reservationUsd !== null ? { expectLimitUsd: reservationUsd } : {}) } };
}

/** A Product request names its own run id (the Product route recorded the document version it concerns before this dispatch). */
export function productRun(internal: ProductCaseContext | undefined, caseId: string, body: unknown, role: "judge"): { runId?: string } {
  const id = (body as { productRunId?: unknown } | null)?.productRunId;
  return internal?.productCase === caseId && typeof id === "string" && new RegExp(`^${role}-[0-9a-f-]{36}$`).test(id) ? { runId: id } : {};
}

export async function startRun(env: Env, L: ReturnType<typeof ledger>, c: CaseState, limits: Limits & { perRunUsd: number }, a: StartArgs): Promise<Response> {
  if (!TASK_SKILLS[a.task]) return json({ error: "unknown task" }, 400);
  const live = env.MIRA_RUNTIME === "claude";
  if (live) {
    const gate = checkGate(env);
    if (!gate.ok) return json({ status: "refused", reason: gate.reason }, 403);
    // A revision runs only under the authorization the owner confirmed: a confirm whose digest is missing or differs (decisions changed after the
    // confirmation was shown) gets a fresh confirmation with the current summary, before any reservation.
    const stale = a.confirmPaid && !!a.authorization && a.confirmedAuthorizationSha256 !== a.authorization.sha256;
    if (!a.confirmPaid || stale) {
      const remainingUsd = productionBudgetRemaining(c, limits.perCaseUsd, a.role);
      return json({ needsConfirmation: true, kind: "paid", role: a.role, model: a.role === "judge" ? studioConfig(env).judgeModel : studioConfig(env).writerModel, perRunLimitUsd: Math.min(limits.perRunUsd, remainingUsd), remainingUsd, note: "추정 한도이며 실제 청구 금액을 보장하지 않습니다.",
        ...(a.authorization ? { authorization: a.authorization } : {}), ...(stale ? { stale: true } : {}),
        // Display only: the output plan is not part of any confirmation digest (the owner-direct confirmation is not digest-bound).
        ...(a.outputPlan ? { outputs: a.outputPlan } : {}) }, 409);
    }
  }
  const runId = a.runId ?? (a.role === "judge" ? `judge-${crypto.randomUUID()}` : a.role === "revision" ? `rev-${crypto.randomUUID()}` : crypto.randomUUID());
  // F8: what this run is authorized and planned to receive, recorded with the reservation. It never implies staging or execution:
  // DocumentAgent's own record of the staged inputs is compared with it separately (runView).
  const audit: RunAudit = { schema: "mira.run-audit/1", recordedAt: "reservation",
    instructionsSha256: await digest(new TextEncoder().encode(a.instructions).buffer as ArrayBuffer), ...(a.request ? { request: a.request } : {}),
    inputs: a.inputs.map((i) => ({ name: i.name, sha256: i.expectedSha256 ?? null, role: i.role ?? "", origin: i.origin ?? originOfKey(i.key, c.id, caseInputPrefix(c)) })),
    ...(a.outputPlan ? { outputs: a.outputPlan } : {}), ...(a.approval ? { approval: a.approval } : {}) };
  const sentInputs = a.inputs.map(({ origin: _origin, size: _size, ...input }) => input);
  // PF-03: the last authorization before anything is reserved (after every earlier await of the admission).
  const admitRefusal = a.authorize ? await a.authorize("admit") : null;
  if (admitRefusal) return json({ error: "conversation locked", reason: admitRefusal, status: "not_started" }, 409);
  // PF-03: the generation the run is admitted under travels with its booking, so publication and result delivery can decide on it.
  const execGen = a.executionGeneration?.();
  if (audit.approval && execGen !== undefined) audit.approval = { ...audit.approval, execGen };
  const reservation = await L.reserve({ runId, role: a.role, label: a.label, audit, ...(a.parentRunId ? { parentRunId: a.parentRunId } : {}), ...(a.reviewInputs ? { reviewInputs: a.reviewInputs } : {}), ...(a.revisionInputs ? { revisionInputs: a.revisionInputs } : {}), task: a.task, instructions: a.originalInstructions ?? a.instructions, inputNames: a.inputNames ?? a.inputs.map((i) => i.name),
    ...(a.productionProposalId ? { productionSha256: a.productionSha256, productionProposalId: a.productionProposalId,
      productionRetryFrom: a.productionRetryFrom, productionInputs: a.productionInputs, ...(a.writerInstructions ? { writerInstructions: a.writerInstructions } : {}) } : {}),
    ...(a.documentSkill ? { documentSkill: a.documentSkill } : {}),
    ...(a.expectLimitUsd !== undefined ? { expectLimitUsd: a.expectLimitUsd } : {}) }, limits);
  if (!reservation.ok && reservation.reason === "reservation_changed") {
    // PF-08: the available budget changed after the user confirmed: nothing is reserved; the user must confirm the new contract.
    return json({ error: "Confirm the current execution settings", needsConfirmation: true, kind: "execution", stale: true, reason: "the effective reservation changed after confirmation" }, 409);
  }
  if (!reservation.ok && a.productionProposalId && a.productionSha256 &&
      ["duplicate_run_id", "production_attempt_conflict"].includes(reservation.reason)) {
    const existing = productionAttempts(await L.view(), a.productionProposalId, a.productionSha256)
      .find((run) => run.productionRetryFrom === a.productionRetryFrom);
    if (existing) return json({ runId: existing.runId, role: a.role, status: productionAttemptState(existing), duplicate: true }, 202);
    return json({ error: "Writer attempt is not eligible for retry" }, 409);
  }
  if (!reservation.ok) return json({ error: "budget", reason: reservation.reason, remainingUsd: reservation.remainingUsd }, reservation.reason === "budget_zero" ? 403 : reservation.reason === "duplicate_active" || reservation.reason === "duplicate_run_id" ? 409 : 402);
  try {
    const rec = await agent(env, runId).startStudio(runId, { task: a.task, instructions: a.instructions, inputs: sentInputs, ...(a.outputPlan ? { outputs: a.outputPlan } : {}) }, { caseId: c.id, limitUsd: reservation.limitUsd, ...(a.parentRunId ? { parentRunId: a.parentRunId } : {}),
      ...(a.admitted ? { admitted: { ...a.admitted, reservationUsd: reservation.limitUsd, ...(a.executionGeneration?.() !== undefined ? { execGen: a.executionGeneration()! } : {}) } } : {}) });
    if (rec.status === "refused") { await L.release(runId); return json({ runId, status: a.productionProposalId ? "not_started" : "refused", reason: rec.execution.reason }, 403); }
    // PF-03: access revoked while the run was being dispatched. The run is cancelled through its own abort path, which settles it
    // (a queued prompt is withdrawn at $0; a started one is stopped and its measured spend settled). Its result is never published: the
    // conversation is locked and draft publication re-checks access.
    const revoked = a.authorize ? await a.authorize("dispatched").catch(() => "authorization could not be confirmed") : null;
    if (revoked) {
      const aborted = await agent(env, runId).abort().catch(() => false);
      return json({ error: "conversation locked", reason: revoked, runId, cancellation: aborted ? "requested" : "not_confirmed" }, 409);
    }
    return json({ runId, role: a.role, status: rec.status, limitUsd: reservation.limitUsd }, 202);
  } catch (e) {
    // Never release merely because the request failed: ask the run what it recorded.
    let probe: { reachable: boolean; rec: { status: string } | null };
    try { probe = { reachable: true, rec: await agent(env, runId).status() }; } catch { probe = { reachable: false, rec: null }; }
    const action = a.productionProposalId && !probe.rec ? "keep_uncertain" : startFailureAction(probe);
    if (action === "release") await L.release(runId).catch(() => undefined);
    else if (action === "keep_uncertain") await L.markUncertain(runId, "start response lost; the execution state is unknown").catch(() => undefined);
    return json({ error: "start failed", reservation: action === "release" ? "released" : "kept", ...(a.productionProposalId ? { status: action === "release" ? "not_started" : action === "keep_uncertain" ? "uncertain" : "recorded", runId } : action === "release" ? {} : { runId }), detail: (e as Error).message.slice(0, 200) }, 500);
  }
}
