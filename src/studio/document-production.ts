import { z } from "zod";
import { safeName, sha256Hex } from "../runtime/workspace";
import { outcomeOf } from "../runtime/lifecycle";
import type { CaseState } from "./ledger-core";

export const documentProductionEnabled = (env: Env) =>
  (env as Env & { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED?: string }).MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED === "true";

const name = z.string().min(1).max(180).refine((value) => {
  try { safeName(value); return true; } catch { return false; }
});
export const ThinkProductionRun = z.string().regex(/^think-[0-9a-f-]{36}$/);
export const ProductionInput = z.strictObject({
  instructions: z.string().trim().min(1).max(12000),
  files: z.array(name).max(8),
  output: name.refine((value) => /\.docx$/i.test(value)),
  previousProposal: ThinkProductionRun.nullable()
}).refine((value) => value.files.length > 0 || value.previousProposal !== null, "Select sources or an earlier draft");
export type ProductionInput = z.infer<typeof ProductionInput>;
export type ProductionProposal = Omit<ProductionInput, "files"> & {
  runId: string;
  files: { name: string; sha256: string; role: string }[];
  sha256: string;
};

export const productionRunId = (proposalId: string) => proposalId.slice("think-".length);

export function readyProposal(state: CaseState, proposal: ProductionProposal) {
  return state.runs.some((run) => run.runId === proposal.runId && run.role === "think" &&
    run.task === "clinical-workspace" && run.outcome === "answered" && run.settled && !run.unreconciled && !run.uncertain);
}

export async function productionResult(env: Env, state: CaseState, proposal: ProductionProposal) {
  const id = productionRunId(proposal.runId);
  const entry = state.runs.find((run) => run.runId === id && run.role === "writer" && run.task === "custom-document-task" &&
    run.productionSha256 === proposal.sha256);
  if (!entry) return { state: "pending" as const };
  if (!entry.settled) return { state: "running" as const, runId: id };
  if (entry.uncertain || entry.unreconciled || entry.outcome !== "succeeded") return { state: "unavailable" as const, runId: id };
  const record = await env.DocumentAgent.getByName(id).status();
  if (!record?.artifactsAvailable || record.caseId !== state.id || outcomeOf(record) !== "succeeded") {
    return { state: "unavailable" as const, runId: id };
  }
  const artifacts = record.artifacts.filter((item) => item.kind === "deliverable");
  const output = artifacts.find((item) => item.name === proposal.output);
  const notes = artifacts.find((item) => item.name === "notes.md");
  const expectedPrefix = `runs/${id}/artifacts/`;
  if (!output?.verifiedInR2 || output.signatureOk !== true || output.r2Key !== expectedPrefix + proposal.output) {
    return { state: "missing_output" as const, runId: id };
  }
  const storedOutput = await env.MIRA_FILES.head(output.r2Key);
  if (storedOutput?.size !== output.size || storedOutput.customMetadata?.sha256 !== output.sha256) {
    return { state: "missing_output" as const, runId: id };
  }
  let findings: string | null = null;
  if (notes?.r2Key.startsWith(expectedPrefix) && notes.size <= 8192) {
    const stored = await env.MIRA_FILES.get(notes.r2Key);
    const bytes = stored?.size === notes.size ? await stored.arrayBuffer() : undefined;
    if (bytes && await sha256Hex(new Uint8Array(bytes)) === notes.sha256) {
      try { findings = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { /* Unreadable notes remain unavailable. */ }
    }
  }
  const file = { name: output.name, sha256: output.sha256, size: output.size,
    downloadPath: `/api/studio/cases/${state.id}/runs/${id}/artifacts/${encodeURIComponent(output.name)}` };
  return { state: "succeeded" as const, runId: id, file, findings, verification: record.verification ?? null,
    previewable: !!output.previewKey, simulated: record.runtime === "echo" };
}
