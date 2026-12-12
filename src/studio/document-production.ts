import { z } from "zod";
import { MAX_FILE_BYTES, safeName, sha256Hex } from "../runtime/workspace";
import { outcomeOf } from "../runtime/lifecycle";
import { productionAttempts, productionAttemptState, type CaseFile, type CaseState } from "./ledger-core";
import { ORIGINAL_FILE_BYTES } from "../runtime/document-reader";
import { workspaceProfile } from "../runtime/think-accounting";
import { BLOCKING_CONFLICTS, type OutputBinding, type ProposalFile } from "./output-binding";
import { RequiredContent, REQUIRED_CONTENT_FILE } from "./required-content";
import { DOCUMENT_TYPES } from "../tasks/clinical-documents";

export const WRITER_ARTIFACT_BYTES = MAX_FILE_BYTES;
export const WRITER_INPUT_BYTES = 100 * 1024 * 1024;
/** Inputs one specialist run accepts (DocumentAgent refuses more at staging; routes check first so nothing is reserved). */
export const WRITER_INPUT_FILES = 40;

export const documentProductionEnabled = (env: Env) =>
  (env as Env & { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED?: string }).MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED === "true";

const name = z.string().min(1).max(180).refine((value) => {
  try { safeName(value); return true; } catch { return false; }
});
/**
 * A production proposal ID. The first proposal of a Think turn uses the turn's run ID, exactly as every earlier proposal did; the second
 * and third use the run ID with "-p2" or "-p3".
 */
export const ThinkProductionRun = z.string().regex(/^think-[0-9a-f-]{36}(-p[23])?$/);
export const MAX_PROPOSALS_PER_TURN = 3;
export const ProductionInput = z.strictObject({
  instructions: z.string().trim().min(1).max(12000),
  /** Think's choice of files. With a per-request designation these are ADDITIONAL to the designated files, which are always staged. */
  files: z.array(name).max(WRITER_INPUT_FILES),
  output: name.refine((value) => /\.docx$/i.test(value)),
  previousProposal: ThinkProductionRun.nullable(),
  /** Declares a layout or formatting task that needs no original evidence. Absent on evidence-dependent production. */
  formattingOnly: z.literal(true).optional(),
  /** The DOCX template this output is bound to (a template among the staged files), or null for none. Omitted: bound only when unambiguous. */
  template: name.nullable().optional(),
  /** Required-content contract (S4 VEILWATER correction). Optional; when absent the proposal content, and so its digest, is unchanged. */
  requiredContent: RequiredContent.optional(),
  /**
   * PF-09: why an EMPTY requiredContent is justified (nothing specific is required of this document). Product conversations must declare
   * the contract: a list of items, or an empty list with this rationale. Optional field: absent, the proposal content and digest are unchanged.
   */
  requiredContentRationale: z.string().trim().min(1).max(500).optional(),
  /** Shared clinical writing Skill (owner, 2026-12-12). Optional field: absent, the proposal content and digest are unchanged. */
  documentType: z.enum(DOCUMENT_TYPES).optional()
    .describe("Set when this document is a monitoring visit report, a site follow-up letter, a protocol deviation report or a CAPA plan: the Writer and the Judge then apply that document type's clinical writing Skill. Omit for any other document.")
});
export type ProductionInput = z.infer<typeof ProductionInput>;
/** Non-template sources the brief names or Think read in the proposing turn, but which the Writer will not receive. Shown to the owner and the Writer. */
export type ProductionScope = { citedNotAuthorized?: string[]; inspectedNotAuthorized?: string[] };
export type ProductionProposal = Omit<ProductionInput, "files"> & {
  /** Present only for the second and third proposal of a turn; it is part of the hashed content. */
  proposalId?: string;
  runId: string;
  files: ProposalFile[];
  priorDraft?: { runId: string; name: string; sha256: string };
  scope?: ProductionScope;
  /** S3 fields; each enters the hashed content only when present, so proposals saved before S3 keep their digests. */
  designated?: { name: string; sha256: string; role: string }[];
  request?: { name: string; key: string; sha256: string; size: number };
  binding?: OutputBinding;
  /**
   * Product proposals (ADR-70 correction P1): every conversation source connected when the brief was saved (name, registry key, digest).
   * The brief and required values can carry information from any of them, so the draft's access scope (site, blinding) derives from this
   * set, not from the Writer files. Part of the hashed content: approving the proposal approves this scope; later discovery cannot change it.
   */
  context?: { name: string; key: string; sha256: string }[];
  /** G5: the exact identity of each evidence reference in requiredContent, resolved at save time. Hashed only when present. */
  evidence?: import("./required-content").EvidenceIdentity[];
  sha256: string;
};

/**
 * Classifies a production proposal's inputs. Evidence-dependent production must give the Writer at least one original beyond the templates
 * when the brief cites, or Think inspected, non-template sources. Which originals to include stays the agent's choice.
 */
export function productionScope(input: Pick<ProductionInput, "instructions" | "files" | "formattingOnly">,
  sources: { name: string; role?: string; alias?: string | null; documentId?: string; inspected: boolean }[]) {
  // Catalog identifiers are "source-NN.txt" and "document-NN"; match them as whole tokens so "document-01" does not match "document-010".
  const token = (id: string) => new RegExp(String.raw`(?<![\w.-])` + id.replace(/\./g, String.raw`\.`) + String.raw`(?![\w-])`);
  const mentioned = (source: (typeof sources)[number]) => input.instructions.includes(source.name) ||
    [source.alias, source.documentId].some((id) => !!id && token(id).test(input.instructions));
  const evidence = sources.filter((source) => source.role !== "template");
  const authorized = new Set(input.files);
  const citedNotAuthorized = evidence.filter((source) => !authorized.has(source.name) && mentioned(source)).map((source) => source.name);
  const inspectedNotAuthorized = evidence.filter((source) => !authorized.has(source.name) && source.inspected).map((source) => source.name);
  const templateOnly = !evidence.some((source) => authorized.has(source.name));
  const refused = templateOnly && input.formattingOnly !== true && (citedNotAuthorized.length > 0 || inspectedNotAuthorized.length > 0);
  // A formatting-only declaration never waives evidence the brief itself cites but withholds from the Writer.
  const contradiction = input.formattingOnly === true && citedNotAuthorized.length > 0;
  const scope: ProductionScope = {
    ...(citedNotAuthorized.length ? { citedNotAuthorized } : {}), ...(inspectedNotAuthorized.length ? { inspectedNotAuthorized } : {})
  };
  return { scope, refused, contradiction, templateOnly };
}

/** Version of the platform's Writer instruction wrapper. A proposal digest pins the brief, not this wrapper. */
export const WRITER_INSTRUCTIONS_VERSION = "2026-12-04.2"; // Studio baseline used by the historical Writer comparison.
export const PRODUCT_WRITER_INSTRUCTIONS_VERSION = "2026-12-08.2";

export const proposalIdOf = (proposal: Pick<ProductionProposal, "runId" | "proposalId">) => proposal.proposalId ?? proposal.runId;

/**
 * The Writer run ID of a proposal's first attempt. The first proposal of a turn keeps the historical rule (the turn's UUID). Later
 * proposals get a UUID derived from the proposal ID, so a repeated start resolves to the same run and the ledger refuses a duplicate.
 */
export async function productionRunId(proposalId: string) {
  if (!/-p[23]$/.test(proposalId)) return proposalId.slice("think-".length);
  const hex = await sha256Hex(new TextEncoder().encode(`mira-writer-run:${proposalId}`));
  const v = `8${hex.slice(13, 16)}`, variant = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16) + hex.slice(17, 20);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${v}-${variant}-${hex.slice(20, 32)}`;
}

export function readyProposal(state: CaseState, proposal: ProductionProposal) {
  return state.runs.some((run) => run.runId === proposal.runId && run.role === "think" &&
    run.task === "clinical-workspace" && run.outcome === "answered" && run.settled && !run.unreconciled && !run.uncertain);
}

/** The proposing Think turn has not finished yet (no outcome): the proposal is still being prepared, not unusable. */
export function preparingProposal(state: CaseState, proposal: ProductionProposal) {
  return state.runs.some((run) => run.runId === proposal.runId && run.role === "think" && run.task === "clinical-workspace" && !run.outcome && !run.settled);
}

/**
 * The existing result classification, without loading result content: Product Think's status-only path (ADR-67). It reads the run record
 * and the output object's metadata; it never reads or decodes the draft, specialist notes, required-content or conflict reports.
 */
export async function productionStatus(env: Env, state: CaseState, proposal: ProductionProposal) {
  const r = await classifyProduction(env, state, proposal);
  return r.state === "verified" ? { state: "succeeded" as const, runId: r.runId } : { state: r.state, ...("runId" in r ? { runId: r.runId } : {}) };
}

export async function productionResult(env: Env, state: CaseState, proposal: ProductionProposal) {
  const r = await classifyProduction(env, state, proposal);
  if (r.state !== "verified") return r;
  const { runId: id, record, notes, output, artifacts, expectedPrefix } = r;
  // The Writer's required-content ledger: a report for review, read as text here; the product assesses it against the document.
  const required = artifacts.find((item) => item.name === REQUIRED_CONTENT_FILE);
  let requiredContentReport: string | null = null;
  if (required?.r2Key.startsWith(expectedPrefix) && required.size <= 200_000) {
    const stored = await env.MIRA_FILES.get(required.r2Key);
    const bytes = stored?.size === required.size ? await stored.arrayBuffer() : undefined;
    if (bytes && await sha256Hex(new Uint8Array(bytes)) === required.sha256) {
      try { requiredContentReport = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { /* unreadable: not reported */ }
    }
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
  return { state: "succeeded" as const, runId: id, file, findings, requiredContentReport, outputKey: output.r2Key, verification: record.verification ?? null,
    previewable: !!output.previewKey, simulated: record.runtime === "echo" };
}

/** Classification only: run state, record and output identity (object metadata). No result content is read here. */
async function classifyProduction(env: Env, state: CaseState, proposal: ProductionProposal) {
  const entry = productionAttempts(state, proposalIdOf(proposal), proposal.sha256).at(-1);
  if (!entry) return { state: "pending" as const };
  const id = entry.runId;
  const attempt = productionAttemptState(entry);
  if (attempt !== "completed") return { state: attempt, runId: id };
  // The Writer settles successful collection as "collected". The separate run record
  // below still has to establish successful execution before the artifact can be reused.
  if (entry.outcome !== "collected" && entry.outcome !== "succeeded") return { state: "unavailable" as const, runId: id };
  const record = await env.DocumentAgent.getByName(id).status();
  if (!record?.artifactsAvailable || record.caseId !== state.id || outcomeOf(record) !== "succeeded") {
    return { state: "unavailable" as const, runId: id };
  }
  const artifacts = record.artifacts.filter((item) => item.kind === "deliverable");
  const output = artifacts.find((item) => item.name === proposal.output);
  const notes = artifacts.find((item) => item.name === "notes.md");
  const expectedPrefix = `runs/${id}/artifacts/`;
  // The Writer reports a material conflict it could not resolve without the owner: the affected work is blocked, never presented as completed.
  const blocking = artifacts.find((item) => item.name.toLowerCase() === BLOCKING_CONFLICTS);
  if (blocking) return { state: "blocked" as const, runId: id, blockingConflicts: { name: blocking.name, sha256: blocking.sha256, size: blocking.size } };
  if (!output?.verifiedInR2 || output.signatureOk !== true || output.r2Key !== expectedPrefix + proposal.output) {
    return { state: "missing_output" as const, runId: id };
  }
  const storedOutput = await env.MIRA_FILES.head(output.r2Key);
  if (storedOutput?.size !== output.size || storedOutput.customMetadata?.sha256 !== output.sha256) {
    return { state: "missing_output" as const, runId: id };
  }
  return { state: "verified" as const, runId: id, record, notes, output, artifacts, expectedPrefix };
}

/** inputPrefix: the case's source prefix (caseInputPrefix); omitted means the Studio upload prefix of caseId. */
export async function writerSource(env: Env, caseId: string, file?: Pick<CaseFile, "key" | "size">, inputPrefix = `studio/${caseId}/inputs/`) {
  return !!file?.key.startsWith(inputPrefix) && file.size > 0 && file.size <= WRITER_ARTIFACT_BYTES &&
    (await env.MIRA_FILES.head(file.key))?.size === file.size;
}

export async function authorizeProducedArtifact(env: Env, req: { caseId: string; runId: string; productionProposalId: string; sourceName: string; sha256: string }) {
  const ledger = env.CaseLedger.getByName(req.caseId);
  const [study, experiment, proposals] = await Promise.all([
    ledger.view(), env.CaseLedger.getByName(`experiment-${env.MIRA_THINK_EXPERIMENT_ID}`).view(), ledger.documentProposals()
  ]);
  const reserved = (row: (typeof study.runs)[number]) => row.runId === req.runId && row.role === "think" &&
    !row.settled && !row.uncertain && !row.unreconciled && row.reservedUsd === workspaceProfile(env).requestUsd;
  if (!study.runs.some((row) => reserved(row) && row.task === "clinical-workspace" && row.documentProduction) || !experiment.runs.some(reserved)) return undefined;
  // PF-03 (ADR-66): never for a Product case; its Writer output is published through the Product registry, not read by Think.
  if (study.tenant) return undefined;
  const proposal = proposals.find((entry) => proposalIdOf(entry) === req.productionProposalId && readyProposal(study, entry));
  const result = proposal && await productionResult(env, study, proposal);
  if (result?.state !== "succeeded" || result.file.name !== req.sourceName || result.file.sha256 !== req.sha256) return undefined;
  if (result.file.size > ORIGINAL_FILE_BYTES) throw new Error("Produced DOCX exceeds the 8 MiB inspection limit");
  return { key: `runs/${result.runId}/artifacts/${result.file.name}`, size: result.file.size, sha256: result.file.sha256 };
}
