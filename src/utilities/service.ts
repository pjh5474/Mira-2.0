// The shared, budget-controlled utility entry point. The Studio route and (later) the Think `startUtility` action both call startUtility(): it
// reserves in the case ledger (every utility run is recorded, even a $0 deterministic one), runs the executors, writes artifacts to R2,
// settles the ledger, and leaves a record the Studio reads. Worker-side only (needs Env); the pure parts are tested in Node.
import { buildXlsx, XLSX_MIME } from "../export/xlsx";
import type { CaseState, Limits } from "../studio/ledger-core";
import { DOCUMENT_TIMELINE, UTILITIES, unavailableReason, type UtilityContract } from "./contracts";
import { normalizeRequest, type NormalizedRequest } from "./request";
import { buildTimeline, lookupApplicable, type ExtractedDocument } from "./timeline/model";
import { echoFixture } from "./timeline/extract";
import { timelineSheets } from "./timeline/workbook";

export interface UtilityArtifact { name: string; size: number; sha256: string; r2Key: string }
export interface UnresolvedItem { kind: string; severity: string; subject: string; detail: string; question: string }
export interface UtilityRecord {
  runId: string; caseId: string; utilityId: string; role: "utility"; simulated: boolean;
  status: "collected" | "failed"; outcome: "succeeded" | "failed"; error?: string;
  startedAt: number; finishedAt: number;
  inputFiles: string[]; queryErrors: string[];
  summary: { documents: number; rows: number; conflicts: number; missing: number; other: number };
  lookups: { family: string; siteId: string; eventDate: string; status: string; version?: string }[];
  unresolved: UnresolvedItem[];
  artifacts: UtilityArtifact[];
  costUsd: number; executors: string[];
}

export const utilityKey = (caseId: string, runId: string, name: string) => `studio/${caseId}/utility/${runId}/${name}`;
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export type StartResult =
  | { ok: true; runId: string; record: UtilityRecord; accountingPending?: boolean }
  | { ok: false; status: number; error: string; reason?: string; remainingUsd?: number };

export interface StartArgs { env: Env; caseState: CaseState; limits: Limits; utilityId: string; files: string[]; params: Record<string, string>; locale?: "ko" | "en" }

/** The only way a utility run starts. Ledger-first, no model call in echo mode, never an unaccounted executor. */
export async function startUtility(a: StartArgs): Promise<StartResult> {
  const contract: UtilityContract | undefined = UTILITIES[a.utilityId];
  if (!contract) return { ok: false, status: 404, error: "unknown utility" };
  const runtime = a.env.MIRA_RUNTIME === "claude" ? "claude" : "echo";
  const why = unavailableReason(contract, runtime);
  if (why) return { ok: false, status: 403, error: "utility_unavailable", reason: why };
  // ONE validation for every entry (Studio form/API and the Think action): closed arguments, a lookup is never downgraded to an inventory.
  const unknownParams = Object.keys(a.params).filter((k) => !contract.params.some((p) => p.key === k));
  if (unknownParams.length) return { ok: false, status: 400, error: "invalid_request", reason: `unknown parameter: ${unknownParams.slice(0, 3).join(", ")}` };
  const norm = normalizeRequest({ utilityId: a.utilityId, files: a.files, queries: a.params.queries }, a.caseState.files);
  if (!norm.ok) return { ok: false, status: 400, error: "invalid_request", reason: norm.errors.join("; ") };
  const ledger = a.env.CaseLedger.getByName(a.caseState.id);
  const runId = crypto.randomUUID();
  const reservation = await ledger.reserve({ runId, role: "utility", label: contract.id, task: contract.id, inputNames: a.files, fixedLimitUsd: runtime === "echo" ? 0 : contract.maxCostUsd.live }, a.limits);
  if (!reservation.ok) return { ok: false, status: reservation.reason === "duplicate_active" ? 409 : reservation.reason === "budget_zero" ? 403 : 402, error: "budget", reason: reservation.reason, remainingUsd: reservation.remainingUsd };
  const startedAt = Date.now();
  let record: UtilityRecord;
  try {
    record = await execute(a, norm.request, contract, runId, runtime, startedAt);
  } catch (e) {
    // The executor failed before any model could have run (echo/deterministic only in this increment): record why.
    record = { runId, caseId: a.caseState.id, utilityId: contract.id, role: "utility", simulated: runtime === "echo", status: "failed", outcome: "failed", error: (e as Error).message.slice(0, 300), startedAt, finishedAt: Date.now(), inputFiles: a.files, queryErrors: [], summary: { documents: 0, rows: 0, conflicts: 0, missing: 0, other: 0 }, lookups: [], unresolved: [], artifacts: [], costUsd: 0, executors: [] };
    await a.env.MIRA_FILES.put(utilityKey(a.caseState.id, runId, "record.json"), JSON.stringify(record)).catch(() => undefined);
  }
  // Accounting is separate from publication: a settlement error never rewrites a successfully published record (it is reported as pending).
  const settled = await ledger.settle(runId, { costUsd: record.costUsd, started: false, outcome: record.outcome === "succeeded" ? "collected" : "failed" }).then(() => true, () => false);
  return { ok: true, runId, record, ...(settled ? {} : { accountingPending: true }) };
}

async function execute(a: StartArgs, req: NormalizedRequest, contract: UtilityContract, runId: string, runtime: "echo" | "claude", startedAt: number): Promise<UtilityRecord> {
  if (contract.id !== DOCUMENT_TIMELINE.id) throw new Error("no executor for this utility");
  if (runtime !== "echo") throw new Error("live extraction is not enabled"); // unreachable: unavailableReason refuses first
  const queries = req.queries, queryErrors: string[] = []; // malformed queries are refused before this point
  // ECHO SIMULATION: a fixed synthetic extraction; no uploaded document is read and no model runs.
  const docs: ExtractedDocument[] = echoFixture();
  const sites = [...new Set(docs.flatMap((d) => d.facts.map((f) => f.siteId).filter((s): s is string => !!s)))];
  const tl = buildTimeline(docs, { sites });
  const lookups = queries.map((q) => lookupApplicable(tl, q));
  const generatedAt = new Date().toISOString();
  const bytes = await buildXlsx(timelineSheets(tl, lookups, { runId, simulated: true, generatedAt, locale: a.locale ?? "ko" }));
  const name = contract.outputs[0]!.name;
  const key = utilityKey(a.caseState.id, runId, name);
  await a.env.MIRA_FILES.put(key, bytes, { httpMetadata: { contentType: XLSX_MIME } });
  const stored = await a.env.MIRA_FILES.get(key);
  const back = stored ? new Uint8Array(await stored.arrayBuffer()) : null;
  const sha256 = hex(await crypto.subtle.digest("SHA-256", bytes));
  if (!back || back.length !== bytes.length || hex(await crypto.subtle.digest("SHA-256", back)) !== sha256) throw new Error("stored workbook failed read-back verification");
  const kinds = (k: string) => tl.findings.filter((f) => f.kind === k).length;
  const record: UtilityRecord = {
    runId, caseId: a.caseState.id, utilityId: contract.id, role: "utility", simulated: true, status: "collected", outcome: "succeeded", startedAt, finishedAt: Date.now(),
    inputFiles: a.files, queryErrors,
    summary: { documents: tl.inventory.length, rows: tl.rows.length, conflicts: kinds("conflict"), missing: kinds("missing"), other: tl.findings.length - kinds("conflict") - kinds("missing") },
    lookups: lookups.map((l) => ({ family: l.query.family, siteId: l.query.siteId, eventDate: l.query.eventDate, status: l.status, ...(l.version ? { version: l.version } : {}) })),
    unresolved: tl.findings.slice(0, 50).map((f) => ({ kind: f.kind, severity: f.severity, subject: f.subject, detail: f.detail, question: f.question })),
    artifacts: [{ name, size: bytes.length, sha256, r2Key: key }], costUsd: 0, executors: ["echo"]
  };
  await a.env.MIRA_FILES.put(utilityKey(a.caseState.id, runId, "record.json"), JSON.stringify(record));
  return record;
}

export async function readUtilityRecord(env: Env, caseId: string, runId: string): Promise<UtilityRecord | null> {
  const o = await env.MIRA_FILES.get(utilityKey(caseId, runId, "record.json"));
  if (!o) return null;
  try { return JSON.parse(await o.text()) as UtilityRecord; } catch { return null; }
}
