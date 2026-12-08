/** A direct-task request: already structured, so the Project Agent is not involved. */
export interface TaskRequest {
  /** Task Skill id; must exist in src/tasks/skills.ts. */
  task: string;
  /** Free-form CRA instructions for this run. */
  instructions: string;
  /** Authorized input files, already stored in R2 under the given key. Original bytes are preserved. */
  inputs: { name: string; key: string; role?: string; expectedSha256?: string }[];
  /** Date the task is evaluated as of (ISO). Passed to the agent as a fact, not interpreted here. */
  asOf?: string;
  /** Future: Judge review after the draft. Not implemented in this milestone. */
  review?: "none" | "judge";
  /** S3/F7: the run's output contract. Absent (admin routes, records before S3): one staged template is inferred, several are not verified. */
  outputs?: import("../studio/output-binding").OutputPlan;
}

import type { RunOutcome } from "../runtime/lifecycle.ts";
export type { RunOutcome };

export type RunStatus = "staging" | "running" | "settled" | "collected" | "failed" | "refused";

export interface ArtifactRecord {
  name: string;
  kind: "deliverable" | "intermediate";
  size: number;
  sha256: string;
  r2Key: string;
  /** Magic-bytes check (PK zip for docx/xlsx/pptx, %PDF for pdf). null when the type has no check. */
  signatureOk: boolean | null;
  /** Re-read from R2 after upload; size and hash matched. */
  verifiedInR2: boolean;
  /** Deterministic PDF preview of this exact artifact (LibreOffice; layout may differ in Word/Excel). Bound to previewOfSha256. */
  previewKey?: string;
  previewOfSha256?: string;
}

/** Execution, artifacts, quality and readiness are separate facts; never merge them. */
export interface RunRecord {
  runId: string;
  task: string;
  runtime: "echo" | "claude";
  model: string | null;
  status: RunStatus;
  execution: { status: "pending" | "done" | "unanswered"; reason?: string };
  artifactsAvailable: boolean;
  draftQuality: "not_assessed";
  submissionReadiness: "not_assessed";
  /** What DocumentAgent actually staged (digests computed from the bytes it loaded), with the role label it staged them under. */
  inputs: { name: string; size: number; sha256: string; role?: string }[];
  artifacts: ArtifactRecord[];
  collectError?: string;
  stageError?: string;
  usage: {
    /** Harness "usage" events, seen live only (no cache fields, not replayed after an eviction). */
    live: { inputTokens: number; outputTokens: number; costUsd: number; events: number } | null;
    /** Summed from Claude Code's own session log in the container, after the run. null until collected. */
    sessionLog:
      | { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheCreationTokens: number; messages: number }
      | { error: string }
      | null;
  };
  /** Output of a toolchain probe run in the container after staging (soffice, pdftoppm, python libs, Korean fonts, skills). */
  toolchainProbe?: string;
  toolCalls: number;
  timings: {
    createdAt: number; stagedAt?: number; settledAt?: number; collectedAt?: number;
    /** Measurement fields (echo feasibility test). Poll granularity of runningObservedAt is ~2 s. */
    /** Container startup facts (epoch seconds, container clock): see runtime/workspace.ts parseStartup. */
    startup?: import("../runtime/startup").StartupFacts;
    submittedAt?: number; /** harness.submit() was reached: a model process may have run */ harnessSubmitAt?: number; seeded?: string; runningObservedAt?: number; stageMs?: number; scriptMs?: number; probeMs?: number; collectMs?: number; previewMs?: number;
  };
  /** Compact summary of Claude Code's own session log (tool calls, Skill use, image reads, per-message usage), and the R2 keys of the raw logs. */
  sessionTrace?: string;
  traceKeys?: string[];
  /** Result of the deterministic post-run document verification (revision runs and runs with a template). */
  verification?: { ok: boolean; at: number; scope: string; checks: { artifact: string; name: string; pass: boolean; hard: boolean; na?: boolean; detail?: string }[] };
  /** Prebuilt agent image (when on): what the run expected before start, and what its container actually ran (image identity, baked manifest). */
  agentImage?: { expected: { image: string; skillsSha256: string; role: "writer" | "judge" }; observed?: { image: string | null; imageMatches: boolean; skillsMatch: boolean; manifest: { role?: string; skillsSha256?: string; skills?: string[]; claudeCode?: string; daemonVersion?: string; documentSkillsCommit?: string } | null; ok: boolean } };
  /** The Worker version and execution configuration this run was admitted under (recorded at run start; absent on runs before 2026-12-04). */
  deployment?: { workerVersionId: string | null; workerVersionTag: string | null; executionPolicy: string; paidExecution: boolean; thinkEnabled: boolean;
    agentImages: string | null; toolProfile: string | null; seedSetup: boolean;
    /** Configured model billing route (configuration, not attestation of which route billed a request). Absent on earlier runs. */
    billingRoute?: "none_echo" | "direct_api_key" | "unconfigured" | "ai_gateway_byok_alias" | "ai_gateway_stored_key_or_unified_billing";
    recordedAt: "run_start" };
  /** Product run attribution (matrix H): the organization, project, user and conversation a product (tenant) case's run belongs to. */
  tenant?: { orgId: string; projectId: string; userId: string; conversationId: string };
  /** PF-08: the run deadline (ms after staging) the run was admitted with; the guard uses it instead of the current configuration. */
  deadlineMs?: number;
  /** PF-08 / PF-03: the complete effective settings the run was admitted with (product runs), including its execution-authorization generation. */
  admitted?: import("../studio/api").AdmittedSettings;
  /** Runtime continuity: the Worker version that recorded the terminal outcome. It differs from deployment.workerVersionId when an update
   * landed while the run was active; the run then continued under different code (ADR-61). Absent on records settled before this field. */
  settledWorkerVersionId?: string | null;
  /** Studio fields (absent on admin-API runs). */
  role?: "writer" | "judge" | "revision";
  caseId?: string;
  parentRunId?: string;
  /** Per-run estimated-spend limit applied by the server-side guard (USD). */
  limitUsd?: number;
  /** Guard-owned state merged into the record on read: last cost estimate and why the guard aborted the run, if it did. */
  guard?: { lastCostUsd: number | null; lastAt: number | null; abortReason?: string; abortRequestedAt?: number; forcedStopAt?: number };
  /** The ONE explicit terminal marker (see runtime/lifecycle.ts). A run is terminal exactly when this is set (legacy records are derived). */
  outcome?: RunOutcome;
  /** Deliverables were collected but the run did not end as succeeded: preserved and labelled, never fed to the normal Judge/Revision workflows. */
  partialArtifacts?: boolean;
  /** Cost used for the case ledger: max(estimate from the session log, CLI-reported cost). An ESTIMATE, not provider billing. */
  costUsd?: number | null;
  /** Whether a seeded setup snapshot was really restored, from a marker inside the container: restored-from-template | cold-setup | not-seeded | unknown. */
  restoration?: string;
  /** Echo-only: output of the fixed in-container document round-trip script. */
  echoScript?: string;
  /** Extension point for the independent Judge (separate session, original sources only). */
  judge: null;
}
