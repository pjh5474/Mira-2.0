// Shared by the Studio API routes: JSON responses, identifiers and limits, the case ledger and agent stubs, and run views.
import { gatewayConfigured } from "../runtime/gateway";
import { ACTIVE_TOOLS, THINK_PROFILE, TIMELINE_PROFILE, TIMELINE_TOOLS, originalsEnabled, workspaceProfile, workspaceProfileName, thinkRequestUsd, workspaceFlag, workspaceProfileReady, workspaceTools, pilotEnvelope, specialistEnabled, largeDocumentsEnabled, specialistConfigured, recordsEnabled, audioEnabled } from "../runtime/think-accounting";
import { environmentIndicator } from "../runtime/environment";
import { thinkRoute } from "../runtime/pricing";
import { thinkBilling, thinkUnavailableReason, type ThinkGateEnv } from "../runtime/think-gate";
import { executionPolicy, PRODUCT_ISOLATION_LEVEL } from "../runtime/execution-policy";
import { parseBudget } from "../runtime/budget-config";
import { conversationLimitsRemoved, limitsOf } from "./limits";
import { knowledgeSearchStatus } from "../product/knowledge-search";
import { isTerminal, outcomeOf } from "../runtime/lifecycle";
import { WRITER_TASKS } from "../tasks/skills";
import type { RunRecord } from "../tasks/types";
import { summarizeVerification } from "./verification";
import { type UtilityRecord } from "../utilities/service";
import { type CaseRun } from "./case";
import { startupBreakdown } from "../runtime/startup";
import { stagingCorrespondence } from "./output-binding";
import { documentProductionEnabled } from "./document-production";

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

export const RUN_ID = /^(judge-|rev-)?[0-9a-f-]{36}$/;

export const CASE_ID = /^case-[0-9a-f-]{36}$/;

export const MAX_UPLOAD = 50 * 1024 * 1024;

export const MAX_FILES_PER_CASE = 40;

export const MAX_TEXT = 20000;

export const studioConfig = (env: Env) => ({
  runtime: env.MIRA_RUNTIME === "claude" ? ("claude" as const) : ("echo" as const),
  paidExecution: env.MIRA_PAID_EXECUTION === "true" && env.MIRA_RUNTIME === "claude",
  writerModel: env.MIRA_MODEL || "claude-sonnet-5-5",
  judgeModel: env.MIRA_JUDGE_MODEL || env.MIRA_MODEL || "claude-sonnet-5-5",
  judgeEnabled: env.MIRA_JUDGE_ENABLED !== "false",
  maxTurns: Number(env.MIRA_MAX_TURNS) || 60,
  toolProfile: env.MIRA_TOOL_PROFILE === "lean" ? "lean" : "full",
  snapshotSeeding: env.MIRA_SEED_SETUP === "true",
  // Think Project Agent (Workers AI): reported, never changeable from the browser
  // Think readiness uses the SAME gate as ProjectAgent.ask (flag, no paid Claude, experiment id, positive cap, priced model, AI binding), never a partial copy of it.
  thinkEnabled: thinkUnavailableReason(env as ThinkGateEnv, env.MIRA_THINK_MODEL || "@cf/openai/gpt-oss-120b", "case-00000000-0000-0000-0000-000000000000") === null,
  runtimeFlags: { runtime: env.MIRA_RUNTIME, paid: env.MIRA_PAID_EXECUTION, think: env.MIRA_THINK_ENABLED },
  thinkProfile: { ...THINK_PROFILE, activeTools: [...ACTIVE_TOOLS], approvalExecution: false },
  thinkTimelineEnabled: (env as Env & { MIRA_THINK_TIMELINE_ENABLED?: string }).MIRA_THINK_TIMELINE_ENABLED === "true"
    && !workspaceFlag(env)
    && env.MIRA_THINK_MODEL === "openai/gpt-6-luna"
    && thinkUnavailableReason(env as ThinkGateEnv, env.MIRA_THINK_MODEL, "case-00000000-0000-0000-0000-000000000000") === null,
  thinkTimelineProfile: { ...TIMELINE_PROFILE, activeTools: [...TIMELINE_TOOLS] },
  thinkWorkspaceEnabled: workspaceProfileReady(env)
    && thinkUnavailableReason(env as ThinkGateEnv, env.MIRA_THINK_MODEL ?? "", "case-00000000-0000-0000-0000-000000000000") === null,
  thinkOriginalsEnabled: originalsEnabled(env) && workspaceProfileReady(env),
  thinkDocumentProductionEnabled: documentProductionEnabled(env) && workspaceProfileReady(env),
  thinkWorkspaceProfile: { ...workspaceProfile(env), name: workspaceProfileName(env), activeTools: workspaceTools(originalsEnabled(env), false, documentProductionEnabled(env)), approvalExecution: false },
  // Exact deployed version (Workers version metadata): lets the mode scripts prove WHICH deployment answers, not just that some deployment matches the mode.
  version: (env as { CF_VERSION_METADATA?: { id?: string } }).CF_VERSION_METADATA?.id ?? null,
  // kind: "pilot" for a monthly pilot envelope (pilot-YYYY-MM, think-accounting.ts), otherwise "experiment".
  thinkExperiment: env.MIRA_THINK_EXPERIMENT_ID ? { id: env.MIRA_THINK_EXPERIMENT_ID, capUsd: parseBudget(env.MIRA_THINK_EXPERIMENT_CAP_USD, 0), kind: pilotEnvelope(env) ? "pilot" : "experiment" } : null,
  environmentIndicator: environmentIndicator(env),
  thinkModel: env.MIRA_THINK_MODEL || "@cf/openai/gpt-oss-120b",
  thinkRoute: thinkRoute(env.MIRA_THINK_MODEL || "@cf/openai/gpt-oss-120b"),
  // Booleans only: whether the OpenAI route has its gateway id and its billing configured: a BYOK alias, or Unified Billing without one (no key is visible here).
  thinkOpenAiRouteConfigured: !!env.AI_GATEWAY_ID && (thinkBilling(env as ThinkGateEnv) === "unified" ? !env.MIRA_THINK_BYOK_ALIAS : thinkBilling(env as ThinkGateEnv) === "byok" && !!env.MIRA_THINK_BYOK_ALIAS),
  thinkBilling: thinkBilling(env as ThinkGateEnv) ?? "invalid",
  // F6: the procedural specialist. `thinkSpecialistEnabled` is the EFFECTIVE state (switch, trusted company-test identity, and a Think
  // workspace with originals that can offer it); `thinkSpecialistConfigured` is the switch alone. Booleans only.
  // Released capabilities (2026-12-12): large-document reading and the record tools with automatic organization (company-test and
  // Production); audio transcription (company-test only). Effective environment gates; booleans only.
  thinkLargeDocuments: largeDocumentsEnabled(env),
  thinkRecords: recordsEnabled(env),
  audioTranscription: audioEnabled(env),
  thinkSpecialistEnabled: specialistEnabled(env) && originalsEnabled(env) && workspaceProfileReady(env)
    && thinkUnavailableReason(env as ThinkGateEnv, env.MIRA_THINK_MODEL ?? "", "case-00000000-0000-0000-0000-000000000000") === null,
  thinkSpecialistConfigured: specialistConfigured(env),
  thinkBudgetUsd: parseBudget(env.MIRA_BUDGET_THINK_USD, 0.1),
  thinkRequestUsd: thinkRequestUsd(env.MIRA_THINK_REQUEST_USD),
  budget: limitsOf(env),
  conversationLimits: conversationLimitsRemoved(env) ? "none" : "case-budget",
  writerTasks: WRITER_TASKS,
  modelCredentialsConfigured: gatewayConfigured(env) || !!env.ANTHROPIC_API_KEY, // a boolean only, never a value
  // PF-11: the execution policy in force and the Product isolation level of this code (a rollback target must report at least the floor).
  executionPolicy: executionPolicy(env),
  productIsolation: PRODUCT_ISOLATION_LEVEL,
  // kr-sol-1: the effective hybrid knowledge search (default off; company-test evaluation only). Identities only, no content.
  thinkKnowledgeSearch: knowledgeSearchStatus(env)
});

export const ledger = (env: Env, caseId: string) => env.CaseLedger.getByName(caseId);

export const agent = (env: Env, runId: string) => env.DocumentAgent.getByName(runId);

/** The public view of a run. Only fields the owner needs: no storage keys, no container paths, no secrets. */
export function runView(rec: RunRecord, entry: CaseRun | undefined) {
  const t = rec.timings, now = Date.now();
  const end = t.collectedAt ?? t.settledAt ?? now;
  const log = rec.usage.sessionLog && !("error" in rec.usage.sessionLog) ? rec.usage.sessionLog : null;
  const outcome = outcomeOf(rec) ?? null;
  const deliverables = rec.artifacts.filter((a) => a.kind === "deliverable");
  const terminal = isTerminal(rec);
  return {
    runId: rec.runId, role: rec.role ?? "writer", task: rec.task, parentRunId: rec.parentRunId ?? null, simulated: rec.runtime === "echo",
    status: rec.status, execution: rec.execution, restoration: rec.restoration ?? null, stageError: rec.stageError ?? null, collectError: rec.collectError ?? null,
    elapsedMs: t.submittedAt ? end - t.submittedAt : 0, finished: terminal,
    // Execution outcome and artifact availability are separate: only a succeeded run's artifacts are usable by the normal Judge/Revision workflow.
    outcome, artifactsUsable: !!rec.artifactsAvailable && outcome === "succeeded", partial: terminal && outcome !== "succeeded" && deliverables.length > 0,
    timings: { startup: startupBreakdown(t), initMs: t.stagedAt && t.submittedAt ? t.stagedAt - t.submittedAt : null, agentMs: t.settledAt && t.stagedAt ? t.settledAt - t.stagedAt : null, collectMs: t.collectMs ?? null, previewMs: t.previewMs ?? null },
    usage: { cliCostUsd: rec.usage.live?.costUsd ?? null, estimatedCostUsd: rec.costUsd ?? rec.guard?.lastCostUsd ?? null, tokens: log, note: "estimate, not provider billing" },
    guard: { limitUsd: rec.limitUsd ?? null, lastCostUsd: rec.guard?.lastCostUsd ?? null, abortReason: rec.guard?.abortReason ?? null },
    ledger: entry ? { reservedUsd: entry.reservedUsd, spentUsd: entry.spentUsd, settled: entry.settled, unreconciled: entry.unreconciled, uncertain: !!entry.uncertain, reconciled: (entry.reconciliations?.length ?? 0) > 0, outcome: entry.outcome ?? null } : null,
    artifacts: rec.artifacts.filter((a) => a.kind === "deliverable").map((a) => ({ name: a.name, size: a.size, sha256: a.sha256, previewable: !!a.previewKey, kind: previewKind(a.name) })),
    // Structural checks only. level: failed | limited | structural_ok | not_performed (see studio/verification.ts); never "the document is correct".
    // F8: the planned inputs (recorded at reservation) and their correspondence with what DocumentAgent actually staged. Digests only.
    audit: entry?.audit ? { ...entry.audit, staging: stagingCorrespondence(entry.audit.inputs, rec.inputs) } : null,
    verification: rec.verification || (terminal && deliverables.length && rec.role !== "judge") ? { ok: rec.verification?.ok ?? false, at: rec.verification?.at ?? null, checks: rec.verification?.checks ?? [], ...summarizeVerification(rec.verification, deliverables.map((a) => a.name)) } : null
  };
}

/** Utility runs have no container, no usage log and no previews; the shape matches runView where the UI reads it. */
export function utilityRunView(u: UtilityRecord, entry: CaseRun | undefined) {
  return {
    runId: u.runId, role: "utility" as const, task: u.utilityId, parentRunId: null, simulated: u.simulated, status: u.status, outcome: u.outcome, execution: { status: u.outcome === "succeeded" ? "done" : "unanswered", ...(u.error ? { reason: u.error } : {}) },
    restoration: null, stageError: null, collectError: u.error ?? null, elapsedMs: u.finishedAt - u.startedAt, finished: true, artifactsUsable: u.outcome === "succeeded", partial: false,
    timings: { initMs: null, agentMs: u.finishedAt - u.startedAt, collectMs: null, previewMs: null },
    usage: { cliCostUsd: null, estimatedCostUsd: u.costUsd, tokens: null, note: "no model call (deterministic or simulated)" },
    guard: { limitUsd: 0, lastCostUsd: null, abortReason: null },
    ledger: entry ? { reservedUsd: entry.reservedUsd, spentUsd: entry.spentUsd, settled: entry.settled, unreconciled: entry.unreconciled, uncertain: !!entry.uncertain, reconciled: (entry.reconciliations?.length ?? 0) > 0, outcome: entry.outcome ?? null } : null,
    artifacts: u.artifacts.map((a) => ({ name: a.name, size: a.size, sha256: a.sha256, previewable: false, kind: previewKind(a.name) })),
    verification: null, utility: { id: u.utilityId, summary: u.summary, lookups: u.lookups, unresolved: u.unresolved, queryErrors: u.queryErrors, executors: u.executors }
  };
}

export function previewKind(name: string): "pdf" | "image" | "text" | "office" | "other" {
  const e = name.split(".").pop()?.toLowerCase() ?? "";
  if (e === "pdf") return "pdf";
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(e)) return "image";
  if (["md", "txt", "json", "csv"].includes(e)) return "text";
  if (["docx", "xlsx", "pptx"].includes(e)) return "office";
  return "other";
}

export const TYPES: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", md: "text/plain; charset=utf-8", txt: "text/plain; charset=utf-8", json: "text/plain; charset=utf-8", csv: "text/plain; charset=utf-8"
};
