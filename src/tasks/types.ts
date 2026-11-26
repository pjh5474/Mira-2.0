/** A direct-task request: already structured, so the Project Agent is not involved. */
export interface TaskRequest {
  /** Task Skill id; must exist in src/tasks/skills.ts. */
  task: string;
  /** Free-form CRA instructions for this run. */
  instructions: string;
  /** Authorized input files, already stored in R2 under the given key. Original bytes are preserved. */
  inputs: { name: string; key: string; role?: string }[];
  /** Date the task is evaluated as of (ISO). Passed to the agent as a fact, not interpreted here. */
  asOf?: string;
  /** Future: Judge review after the draft. Not implemented in this milestone. */
  review?: "none" | "judge";
}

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
  inputs: { name: string; size: number; sha256: string }[];
  artifacts: ArtifactRecord[];
  collectError?: string;
  stageError?: string;
  usage: { inputTokens: number; outputTokens: number; costUsd: number; reported: boolean };
  toolCalls: number;
  timings: { createdAt: number; stagedAt?: number; settledAt?: number; collectedAt?: number };
  /** Extension point for the independent Judge (separate session, original sources only). */
  judge: null;
}
