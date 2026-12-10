/**
 * Slice 4 (ADR-84): one joined, read-only SOP/PMP procedural specialist for a booked Product turn.
 *
 * Main Think calls `consultProcedure`. The parent (ProjectAgent) records a short-lived durable grant and runs this child with Think's
 * native `runAgentTool` (joined, `eventDelivery: "terminal"`). The child has no provider binding, registry, storage or workspace of its
 * own. Its inference and its original reads go back to the parent over RPC (`specialistFetch`, `specialistRead`), where the grant is
 * checked and the parent's own metering (admission, dispatch row, terminal usage) and Reader admission run against the booked parent
 * request. The grant never reaches model input, client events or logs. Main Think receives a bounded finding with the exact versions and
 * locations the child read, and remains responsible for the answer.
 */
import { Think } from "@cloudflare/think";
import type { UIMessage } from "ai";
import { tool } from "ai";
import { z } from "zod";
import MONITORING from "../../skills/clinical/monitoring-follow-up/SKILL.md";
import ISSUES from "../../skills/clinical/issue-deviation-capa/SKILL.md";
import { ReadDocumentInput } from "../runtime/document-reader";
import { SPECIALIST_CHILD_TOOLS, SPECIALIST_LIMITS, workspaceProfile } from "../runtime/think-accounting";
import { thinkModel } from "./think-model";

export const SPECIALIST_TABLE = "CREATE TABLE IF NOT EXISTS think_specialist (grant_id TEXT PRIMARY KEY, run_id TEXT NOT NULL UNIQUE, child_run_id TEXT NOT NULL, "
  + "tool_call_id TEXT NOT NULL, model TEXT NOT NULL, documents TEXT NOT NULL, deadline_at INTEGER NOT NULL, calls INTEGER NOT NULL DEFAULT 0, "
  + "reads TEXT NOT NULL DEFAULT '[]', state TEXT NOT NULL, outcome TEXT, at INTEGER NOT NULL)";

/** A document the parent already connected and may let the child read: the parent's own document ID and pinned identity. */
export type GrantDocument = { documentId: string; name: string; sha256: string; versionId?: string };
/** What the child is given: the grant reference, the parent case and the documents it may read. Not model-visible. */
export type SpecialistInput = { question: string; grant: string; caseId: string; childRunId: string; model: string; deadlineAt: number; documents: GrantDocument[] };
export type GrantRow = { grant_id: string; run_id: string; child_run_id: string; tool_call_id: string; model: string; documents: string; deadline_at: number;
  calls: number; reads: string; state: "open" | "closed"; outcome: string | null; at: number };
/** One read the child made: exact version identity and location, kept for Main Think and the audit (no copy of the text). */
export type SpecialistRead = { documentId: string; name: string; sha256: string; versionId?: string; location: string; ordinal: number; evidenceReference?: string };
/** The supporting excerpt returned with each read: enough for Main Think to quote and a person to check, not the whole reading. */
const EXCERPT_CHARS = 1200;

/** Why a callback is refused. Checked by the parent on every inference and read callback. */
export function grantRefusal(grant: GrantRow | undefined, a: { childRunId: string; now: number; activeRunId: string | undefined }): string | null {
  if (!grant) return "unknown consultation";
  if (grant.child_run_id !== a.childRunId) return "consultation identity mismatch";
  if (grant.state !== "open") return "consultation closed";
  if (a.now >= grant.deadline_at) return "consultation deadline passed";
  if (grant.run_id !== a.activeRunId) return "the booked parent request is no longer active";
  return null;
}

/** The bounded result Main Think receives. Findings are labeled as the specialist's analysis, never as verified evidence. */
export function specialistResult(r: { status: string; summary?: string; error?: string }, reads: SpecialistRead[], text: (ref: string) => string | undefined = () => undefined) {
  const finding = r.status === "completed" ? (r.summary ?? "").slice(0, SPECIALIST_LIMITS.findingChars) : "";
  return {
    status: r.status === "completed" && finding.trim() ? "completed" : "incomplete",
    finding: finding || null,
    ...(r.status !== "completed" ? { detail: "The consultation did not complete. Continue without it, or read the procedure yourself." } : {}),
    // Each read is an evidence reference of this turn with its exact version, location and original excerpt, not just a consulted document.
    evidence: reads.map(({ name, versionId, sha256, location, evidenceReference }) => {
      const excerpt = evidenceReference ? text(evidenceReference) : undefined;
      return { evidenceReference: evidenceReference ?? null, name, versionId, sha256, location,
        excerpt: excerpt === undefined ? null : excerpt.slice(0, EXCERPT_CHARS), excerptTruncated: (excerpt?.length ?? 0) > EXCERPT_CHARS };
    }),
    note: "The finding is the specialist's interpretation, not verified evidence or a decision. Its statements cite the evidence references above; each reference is the original text read at that version and location and can be quoted and cited like your own readings. Check material conclusions against the excerpt (or reread the location) before relying on them. A location that is not listed was not read in this consultation."
  };
}

const INSTRUCTIONS = [
  "You are Mira's read-only SOP/PMP procedural specialist inside one Product conversation turn. Main Think asked you one bounded question and owns the task and every user interaction.",
  "Read only the listed documents, with readProcedure, and only what the question needs (at most two selections). Answer from what you read.",
  "Return a concise finding: which procedure and version applies and under which conditions; required actions, owners and clocks with their start events; conflicts between sources; evidence that is missing; and decisions reserved for a responsible person.",
  "Cite every material statement with the evidenceReference returned by readProcedure, for example [ev-0001], and quote the exact original words it rests on. Mark each statement as ORIGINAL (stated in the source), INTERPRETATION (your reading or application) or CALCULATION (show the arithmetic, for example a deadline from its start event), and list what is UNRESOLVED. A statement without an evidence reference is not supported.",
  "Do not invent facts, versions, locations or approvals. If what you read does not settle the question, say what is missing. You cannot ask the user anything and you do not approve or decide anything.",
  "", "Reference Skills (methods, not evidence):", MONITORING, ISSUES
].join("\n");

/**
 * The child. A facet of the parent case's ProjectAgent, started only by `runAgentTool`. Its model and its read tool are mediated by the
 * parent; everything it may use is in the grant it receives with its input.
 */
export class ProcedureSpecialist extends Think<Env> {
  chatRecovery = { maxAttempts: 1, maxInterruptedAttempts: 1, shouldKeepRecovering: () => false, terminalMessage: "The consultation was interrupted and was not retried." };
  #input: SpecialistInput | null = null;

  /** The grant stays in this instance and its storage; only the question and the readable document list become the user message. */
  protected formatAgentToolInput(input: unknown): UIMessage {
    const i = input as SpecialistInput;
    this.#input = i;
    void this.ctx.storage.put("specialist-input", i);
    const list = i.documents.map((d) => `- ${d.documentId}: ${d.name}${d.versionId ? ` (${d.versionId})` : ""}`).join("\n");
    return { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: `${i.question}\n\nDocuments you may read:\n${list}` }] };
  }

  async #grant(): Promise<SpecialistInput> {
    this.#input ??= (await this.ctx.storage.get<SpecialistInput>("specialist-input")) ?? null;
    if (!this.#input) throw new Error("specialist consultation has no grant");
    return this.#input;
  }

  async #parent() {
    const i = await this.#grant();
    // Loaded on use: the package root pulls in Workers-only modules that the plain Node suites do not load.
    const { getAgentByName } = await import("agents");
    return getAgentByName(this.env.ProjectAgent, i.caseId);
  }

  /** The only binding the child's model sees: every request goes to the parent, which checks the grant and meters it as its own. */
  getAIBinding() {
    return {
      run: async () => { throw new Error("inference refused: the specialist has no Workers AI route"); },
      fetch: async (url: unknown, init?: RequestInit) => {
        const i = await this.#grant();
        const parent = await this.#parent();
        // F3: an AbortSignal cannot cross the RPC boundary; the child's cancellation is forwarded, and the parent aborts the request it made.
        if (init?.signal?.aborted) throw new Error("inference refused: the specialist request was cancelled");
        init?.signal?.addEventListener("abort", () => { void parent.specialistAbort(i.grant, i.childRunId).catch(() => undefined); }, { once: true });
        return parent.specialistFetch(i.grant, i.childRunId, String(url), {
          method: init?.method ?? "GET", headers: Object.fromEntries(new Headers(init?.headers).entries()), body: typeof init?.body === "string" ? init.body : undefined });
      }
    } as unknown as Ai;
  }

  getModel() {
    // The booked parent model; the parent refuses any other on every call.
    const model = this.#input?.model ?? String(this.env.MIRA_THINK_MODEL);
    return thinkModel(this.env, model, this.getAIBinding());
  }

  getSystemPrompt() { return INSTRUCTIONS; }

  getTools() {
    return {
      readProcedure: tool({
        description: "Read one listed original by document ID: PDF page (optional table), DOCX block or table, XLSX sheet and range. Omit selectors for an outline.",
        inputSchema: ReadDocumentInput,
        execute: async (input) => {
          const i = await this.#grant();
          const parent = await this.#parent();
          return parent.specialistRead(i.grant, i.childRunId, input);
        }
      })
    };
  }

  async beforeTurn() {
    const i = await this.#grant();
    const profile = workspaceProfile(this.env);
    return {
      maxSteps: SPECIALIST_LIMITS.childCalls,
      maxOutputTokens: profile.maxOutputTokens,
      maxRetries: 0,
      timeout: { totalMs: Math.max(1, i.deadlineAt - Date.now()) },
      providerOptions: { openai: { reasoningEffort: profile.reasoningEffort, reasoningSummary: null, store: false, include: ["reasoning.encrypted_content"] } },
      sendReasoning: false,
      activeTools: [...SPECIALIST_CHILD_TOOLS]
    };
  }
}

/** Main Think's tool. `consult` is the parent's grant, dispatch and close sequence (ProjectAgent keeps the binding and accounting). */
export const consultProcedureTool = (consult: (input: { question: string; documentIds: string[] }, toolCallId: string, signal?: AbortSignal) => Promise<unknown>) => tool({
  description: "Optionally ask Mira's read-only procedural specialist one bounded SOP/PMP or procedure question (issue management, conditional deadlines, deviation reporting) about originals already open in this turn. At most once per message. It returns a finding with the versions and locations it read; you remain responsible for the answer and must verify material conclusions. Do not use it for simple questions you can answer from what you have read.",
  inputSchema: z.strictObject({ question: z.string().min(1).max(SPECIALIST_LIMITS.questionChars), documentIds: z.array(z.string().regex(/^document-[0-9]{2}$/)).min(1).max(SPECIALIST_LIMITS.documents) }),
  execute: (input, options) => consult(input, options.toolCallId, options.abortSignal)
});
