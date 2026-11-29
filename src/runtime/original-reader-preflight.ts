import type { DocumentReadResult, ReadDocumentInput } from "./document-reader";
import { originalsEnabled, workspaceFlag } from "./think-accounting";

// One separately authorized image attempt. The historical snapshot attempt stays in its own object.
export const ORIGINAL_PREFLIGHT_NAME = "reader-preflight-sim-dal-image-01";

export function originalPreflightCaseId(env: Env) {
  const flags = env as Env & { MIRA_ORIGINAL_READER_PREFLIGHT_CASE_ID?: string; MIRA_THINK_TIMELINE_ENABLED?: string };
  const id = flags.MIRA_ORIGINAL_READER_PREFLIGHT_CASE_ID;
  if (env.MIRA_RUNTIME === "echo" && env.MIRA_PAID_EXECUTION === "false" && env.MIRA_THINK_ENABLED === "false" &&
      !originalsEnabled(env) && !workspaceFlag(env) && flags.MIRA_THINK_TIMELINE_ENABLED !== "true" &&
      id && /^case-[0-9a-f-]{36}$/.test(id)) return id;
  return null;
}

export const ORIGINAL_PREFLIGHT_FIXTURES = [
  { name: "dal-release-memo.pdf", sha256: "0f3d34213f586d9e321ccecf2bf5e05b9b781cdcfe3e7eaf353221544f601f85", selections: [{ page: 1 }] },
  { name: "dal-sponsor-release-table.pdf", sha256: "f54df466d5b4ab7d326d07ae6908c1122ebdbc03a408365969941340bd82bac8", selections: [{ page: 1, table: 1 }] },
  { name: "dal-handover.docx", sha256: "c3896c30fb7487d4c13db9caceae3c5548a7fe3764b6f5e40272ceeaad1d7324", selections: [{ block: 1 }, { table: 1 }] },
  { name: "dal-register.xlsx", sha256: "6ed0341994dae6804fa22352477312ca3143ee57bd6645c71cc1a5a3b158e209", selections: [{ sheet: "개시대장", range: "A2:G2" }] }
] satisfies { name: string; sha256: string; selections: Omit<ReadDocumentInput, "source">[] }[];

export type OriginalPreflightRecord = {
  caseId: string;
  instanceId: string;
  startedAt: number;
  deadlineAt: number;
  maxAllocationSeconds: number;
  outcome: "running" | "completed" | "failed";
  reads: { name: string; sha256: string; input: ReadDocumentInput; result: DocumentReadResult }[];
  readerImage?: string;
  toolchainVerified?: true;
  noEgressConfigured?: true;
  parserPrivilegesVerified?: true;
  stagingVerified?: true;
  stoppedAt?: number;
  finishedAt?: number;
  error?: string;
};
