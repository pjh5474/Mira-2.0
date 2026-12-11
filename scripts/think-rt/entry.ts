// TEST-ONLY worker entry for the real-SDK lifecycle tests (scripts/think-rt). Exports the REAL ProjectAgent (pinned @cloudflare/think) and CaseLedger;
// the Workers AI binding is a service binding to FakeAI below, so no model, network or billable resource is ever touched.
import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
import { ProjectAgent } from "../../src/agents/project-agent";
import { CaseLedger as RealCaseLedger } from "../../src/studio/case";
import { handleStudio } from "../../src/studio/api";
import { studioAuthorized } from "../../src/studio/auth";
import { serveStatic } from "../../src/studio/static";
import { timelineKey, workspaceWorkbookName } from "../../src/utilities/timeline/think-workbook";
import { sha256Hex } from "../../src/runtime/workspace";
import { workspaceProfile } from "../../src/runtime/think-accounting";
import type { DocumentReadRequest, TurnReadOutcome } from "../../src/runtime/document-reader";
import type { ArtifactRecord, RunRecord, TaskRequest } from "../../src/tasks/types";
import { authorizeProducedArtifact } from "../../src/studio/document-production";
import { dalReading } from "./original-fixtures";
import { resolvePreviewStep } from "./workspace-preview-script.mjs";
/** The REAL CaseLedger plus test-only hooks: a proposal as an earlier build stored it, and an injected reconciliation failure (PF-06). */
export class CaseLedger extends RealCaseLedger {
  /** PF-06: interrupts a REAL paired reconciliation between its ledger applications (this case ledger fails while the flag exists). */
  /** PF-06: holds CASE ledger reads (a reconciliation's last read before its claim) while test/view-hold exists, so concurrent callers are both parked after all their reads. */
  override async view() {
    const v = await super.view();
    if (v.id.startsWith("case-") && await this.env.MIRA_FILES.head("test/view-hold")) {
      // The read has happened; its reply is delayed (in flight) until the test releases it.
      await this.env.MIRA_FILES.put(`test/view-held/${crypto.randomUUID()}`, "1");
      while (await this.env.MIRA_FILES.head("test/view-hold")) await new Promise((r) => setTimeout(r, 25));
    }
    return v;
  }
  /** PF-06: a failing settlement delivery (both ledgers) while test/settle-fail exists. */
  override async settle(...a: Parameters<RealCaseLedger["settle"]>) {
    if (await this.env.MIRA_FILES.head("test/settle-fail")) throw new Error("injected delivery failure");
    return super.settle(...a);
  }
  override async reconcile(a: Parameters<RealCaseLedger["reconcile"]>[0]) {
    if ((await super.view()).id.startsWith("case-") && await this.env.MIRA_FILES.head(`test/reconcile-fail/${a.runId}`)) throw new Error("injected interruption");
    return super.reconcile(a);
  }
  async testStoreLegacyProposal(runId: string, brief: Record<string, unknown>) {
    const entries = await this.ctx.storage.get<{ runId: string; files: unknown[] }[]>("document-proposals") ?? [];
    const prior = entries.find((entry) => entry.runId === runId);
    if (!prior) throw new Error("no proposal to replace");
    const content = { runId, ...brief, files: prior.files };
    const sha256 = await sha256Hex(new TextEncoder().encode(JSON.stringify(content)));
    await this.ctx.storage.put("document-proposals", entries.map((entry) => entry.runId === runId ? { ...content, sha256 } : entry));
    return sha256;
  }
}

/**
 * TEST-ONLY organization store stand-in for the Product Think path (PF-03, PF-07): records every agentAccess and recordAgentUse call and
 * refuses agentAccess from the Nth call on when configured. Holds no organization data.
 */
type CatalogEntry = { versionId: string; name: string; title: string; kind?: string; domain?: string; text?: string; base64?: string; role?: "template" | "reference"; knowledge?: string };
type Connected = { versionId: string; documentId: string; name: string; key: string; size: number; sha256: string; role: "template" | "reference"; knowledge?: string; origin: "agent" };
export class FakeOrganization extends DurableObject<Env> {
  async #log() { return (await this.ctx.storage.get<unknown[]>("log")) ?? []; }
  async #push(x: unknown) { await this.ctx.storage.put("log", [...await this.#log(), x]); }
  /** ADR-70: `catalog` is the organization's discoverable documents (bytes stored under the organization prefix, not yet in any case). */
  /** `failUseOnce`: the next recordAgentUse fails (an interrupted staging record). */
  /** `refuseDispatchFrom`: F2, refuse the n-th and every later provider-dispatch authorization ("think.dispatch") only. */
  async configure(c: { refuseFrom?: number | null; refuseDispatchFrom?: number | null; catalog?: CatalogEntry[]; failUseOnce?: boolean }) {
    await this.ctx.storage.put("refuseFrom", c.refuseFrom ?? null);
    await this.ctx.storage.put("refuseDispatchFrom", c.refuseDispatchFrom ?? null);
    await this.ctx.storage.put("dispatchN", 0);
    await this.ctx.storage.put("failUseOnce", !!c.failUseOnce);
    const catalog: (CatalogEntry & Connected)[] = [];
    for (const e of c.catalog ?? []) {
      const bytes = e.text !== undefined ? new TextEncoder().encode(e.text) : Uint8Array.from(atob(String(e.base64)), (v) => v.charCodeAt(0));
      const key = `org/o-1/d/${e.versionId}/${e.name}`;
      await this.env.MIRA_FILES.put(key, bytes);
      catalog.push({ ...e, documentId: `d-${e.versionId.slice(2)}`, key, size: bytes.byteLength, sha256: await sha256Hex(bytes), role: e.role ?? "reference", origin: "agent" });
    }
    if (c.catalog) await this.ctx.storage.put("catalog", catalog);
    return true;
  }
  async calls() { return this.#log(); }
  async agentAccess(_userId: string, _conversationId: string, use: { purpose: string; sources?: { key: string }[]; audit?: boolean }) {
    // F2: provider-dispatch checks are counted and logged on their own ("dispatchAccess"), so the source-access counter (`refuseFrom`,
    // which models a removed source; a dispatch check names no source) keeps its meaning. `refuseDispatchFrom` models a membership revocation.
    if (use.purpose === "think.dispatch") {
      const d = ((await this.ctx.storage.get<number>("dispatchN")) ?? 0) + 1;
      await this.ctx.storage.put("dispatchN", d);
      await this.#push({ call: "dispatchAccess", n: d });
      const dFrom = await this.ctx.storage.get<number | null>("refuseDispatchFrom");
      return dFrom && d >= dFrom ? { ok: false as const, reason: "project membership was removed" } : { ok: true as const, versionIds: [], execGen: 0 };
    }
    const n = ((await this.ctx.storage.get<number>("n")) ?? 0) + 1;
    await this.ctx.storage.put("n", n);
    await this.#push({ call: "agentAccess", n, purpose: use.purpose, audit: !!use.audit, ...(use.sources ? { keys: use.sources.map((s) => s.key) } : {}) });
    const from = await this.ctx.storage.get<number | null>("refuseFrom");
    return from && n >= from ? { ok: false as const, reason: "access to a source of this conversation was removed" } : { ok: true as const, versionIds: [], execGen: 0 };
  }
  async recordAgentUse(_userId: string, _conversationId: string, use: { purpose: string; kind: string; sources: { key: string; sha256: string }[] }) {
    if (await this.ctx.storage.get<boolean>("failUseOnce")) {
      await this.ctx.storage.put("failUseOnce", false);
      await this.#push({ call: "recordAgentUse", failed: true });
      throw new Error("injected record failure");
    }
    await this.#push({ call: "recordAgentUse", kind: use.kind, keys: use.sources.map((s) => s.key) });
    return { recorded: use.sources.length };
  }
  async discoverDocuments(_userId: string, _conversationId: string, opts: { query?: string; includeHistory?: boolean }, candidates: { versionId: string; sha256: string }[] = []) {
    await this.#push({ call: "discoverDocuments", ...opts });
    const catalog = (await this.ctx.storage.get<(CatalogEntry & Connected)[]>("catalog")) ?? [];
    const words = String(opts.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const accepted = catalog.filter((e) => candidates.some((candidate) => candidate.versionId === e.versionId && candidate.sha256 === e.sha256));
    const documents = catalog.filter((e) => accepted.includes(e) || !words.length || words.some((w) => `${e.title} ${e.name}`.toLowerCase().includes(w)))
      .map((e) => ({ versionId: e.versionId, title: e.title, name: e.name, domain: e.domain ?? "project", kind: e.kind ?? "source", version: 1, current: true }));
    return { ok: true as const, documents, total: documents.length, truncated: false, connectedCount: 0, limit: 60, acceptedSearchCandidates: accepted.length, acceptedVersionIds: accepted.map((d) => d.versionId) };
  }
  /** No user source controls in these scenarios (none excluded, required or selected). */
  async sourceControls(_userId: string, _conversationId: string) {
    return { ok: true as const, sources: [] as { versionId: string; excluded: boolean; required: boolean; template: boolean; warnings: string[] }[] };
  }
  async attachSource(_userId: string, _conversationId: string, versionId: string) {
    const n = ((await this.ctx.storage.get<number>("n")) ?? 0) + 1;
    await this.ctx.storage.put("n", n);
    await this.#push({ call: "attachSource", n, versionId });
    const from = await this.ctx.storage.get<number | null>("refuseFrom");
    if (from && n >= from) return { ok: false as const, status: 409 as const, error: "access to a source of this conversation was removed" };
    const e = ((await this.ctx.storage.get<(CatalogEntry & Connected)[]>("catalog")) ?? []).find((x) => x.versionId === versionId);
    if (!e) return { ok: false as const, status: 404 as const, error: "not found" };
    const source: Connected = { versionId: e.versionId, documentId: e.documentId, name: e.name, key: e.key, size: e.size, sha256: e.sha256, role: e.role ?? "reference", origin: "agent",
      ...(e.knowledge ? { knowledge: e.knowledge } : {}) };
    return { ok: true as const, attached: true, source };
  }
  async record(_actor: string, action: string, _projectId: string | null, _target: string | null, detail?: unknown) { await this.#push({ call: "record", action, detail }); }
}

/** Local-only specialist stand-in. Returns the exact fixture bytes loaded by the test. */
export class FakeDocumentAgent extends DurableObject<Env> {
  status() { return this.ctx.storage.get<RunRecord>("run"); }
  async startStudio(runId: string, request: TaskRequest, options: { caseId: string; parentRunId?: string }) {
    const output = /Save the editable Word document as the file named ("[^"\n]+")/.exec(request.instructions)?.[1];
    if (!output) throw new Error("Expected delegated output name");
    const inputs = await Promise.all(request.inputs.map(async (input) => {
      const file = await this.env.MIRA_FILES.get(input.key);
      if (!file) throw new Error("Missing specialist input");
      const sha256 = await sha256Hex(new Uint8Array(await file.arrayBuffer()));
      if (sha256 !== input.expectedSha256) throw new Error("Specialist input digest differs");
      return { name: input.name, size: file.size, sha256, role: input.role };
    }));
    const outputName = JSON.parse(output) as string;
    const fixture = await this.env.MIRA_FILES.get("test/document-production/output");
    // A scripted refusal for one output name, so sibling proposals of a turn can have different outcomes.
    if (!fixture || await this.env.MIRA_FILES.head(`test/document-production/refuse/${outputName}`)) {
      return { status: "refused", execution: { reason: "Scripted pre-dispatch refusal" } };
    }
    const deliverables = [[outputName, new Uint8Array(await fixture.arrayBuffer())],
      ["notes.md", new TextEncoder().encode("Scripted specialist findings. Model and rendering checks were simulated.")],
      // A scripted Writer that reports a material conflict it could not resolve (S3): the platform must report the work as blocked.
      ...(await this.env.MIRA_FILES.head(`test/document-production/block/${outputName}`) ? [["blocking-conflicts.md", new TextEncoder().encode("Scripted blocking conflict: the request and the brief disagree on the visit date.")]] : []),
      ...(request.task === "document-review" ? [["findings.json", new TextEncoder().encode(JSON.stringify({ findings: [
        { id: "F-01", category: "format_defect", severity: "minor", problem: "Scripted Judge finding for the revision route." }] }))]] : [])] as const;
    const artifacts: ArtifactRecord[] = [];
    for (const [name, bytes] of deliverables) {
      const r2Key = `runs/${runId}/artifacts/${name}`;
      const sha256 = await sha256Hex(bytes);
      await this.env.MIRA_FILES.put(r2Key, bytes, { customMetadata: { sha256 } });
      artifacts.push({ name, kind: "deliverable", size: bytes.byteLength, sha256, r2Key, signatureOk: name === outputName ? true : null, verifiedInR2: true });
    }
    const record: RunRecord = {
      runId, caseId: options.caseId, parentRunId: options.parentRunId, role: "writer", task: request.task, runtime: "echo", model: null,
      outcome: "succeeded", status: "collected", execution: { status: "done" }, artifactsAvailable: true,
      draftQuality: "not_assessed", submissionReadiness: "not_assessed", inputs, artifacts, usage: { live: null, sessionLog: null },
      toolCalls: 0, timings: { createdAt: Date.now(), collectedAt: Date.now() }, judge: null
    };
    await this.ctx.storage.put("run", record);
    // A held Writer keeps its reservation open, as a real run does while it executes.
    if (!await this.env.MIRA_FILES.head("test/document-production/hold")) await this.env.CaseLedger.getByName(options.caseId).settle(runId, { started: true, costUsd: 0, outcome: "collected" });
    return record;
  }
}
/** The REAL ProjectAgent plus test-only escape hatches (bypassing Mira's own approval refusal / ageing a record) so tests can prove the MODEL BOUNDARY holds on its own. */
export class ThinkTestAgent extends ProjectAgent {
  constructor(ctx: DurableObjectState, env: Env & { TEST_KNOWLEDGE_KEYS?: string; TEST_KNOWLEDGE_TEXT?: string }) {
    const keys: string[] = env.TEST_KNOWLEDGE_KEYS ? JSON.parse(env.TEST_KNOWLEDGE_KEYS) : [];
    super(ctx, keys.length ? { ...env, MIRA_KNOWLEDGE_INDEX: {
      get: (name) => ({ search: async ({ query, ai_search_options: options }) => {
        if (name !== "mira-knowledge" || options?.retrieval?.retrieval_type !== "hybrid" || options.retrieval.metadata_only !== false ||
          !/^k[0-9a-f]{16}\/$/.test(String((options.retrieval.filters as { folder?: string } | undefined)?.folder)) ||
          options.reranking?.enabled !== false || options.query_rewrite?.enabled !== false || options.cache?.enabled !== false || query === "offline route") {
          throw new Error("synthetic search unavailable");
        }
        // 2026-12-11: chunks carry text. TEST_KNOWLEDGE_TEXT gives a key its passage; every other chunk's text must never reach the model.
        const texts: Record<string, string> = (env as { TEST_KNOWLEDGE_TEXT?: string }).TEST_KNOWLEDGE_TEXT ? JSON.parse((env as { TEST_KNOWLEDGE_TEXT?: string }).TEST_KNOWLEDGE_TEXT!) : {};
        return { search_query: query ?? "", chunks: keys.map((key) => ({ id: key, type: "text", score: 1, text: texts[key] ?? "never expose this snippet", item: { key } })) };
      } }),
    } as unknown as AiSearchNamespace } : env);
  }

  /**
   * ADR-82 test setup: a native overlay over `fromId`..`toId` with Mira's provenance record (`ids`, `runs`), as #compact stores one. A
   * record listing a message id that is not admitted makes the overlay unverifiable, so the next turn must bypass it.
   */
  async testOverlay(a: { summary: string; fromId: string; toId: string; runs: string[]; ids: string[] }) {
    await this.session.addCompaction(a.summary, a.fromId, a.toId);
    const record = (await this.session.getCompactions()).filter((c) => c.toMessageId === a.toId && c.summary === a.summary).at(-1)!;
    this.ctx.storage.sql.exec("INSERT INTO think_compaction (id, run_id, runs, ids, at) VALUES (?,?,?,?,?)", record.id, "test", JSON.stringify(a.runs), JSON.stringify(a.ids), Date.now());
    return record.id;
  }
  /** F3/F4 test: stored native overlays (any provenance). */
  async testCompactions() { return (await this.session.getCompactions()).length; }
  /** ADR-82 test: make a recorded overlay cover a message that is not admitted. */
  testTamperOverlay(id: string) {
    this.ctx.storage.sql.exec("UPDATE think_compaction SET ids = json_insert(ids, '$[#]', 'not-admitted') WHERE id = ?", id);
  }
  /** Native message ids of one booked request: its user message and its completed reply. */
  async testMessageIds(runId: string) {
    const record = await this.requestRecord(runId);
    const reply = await this.fullReply(runId);
    return { user: (record?.config as { userMessageId?: string }).userMessageId, reply: reply?.messageId };
  }
  /**
   * Stand-in for DocumentAgent.readOriginalForTurn with the same classification: refusals confirmed before any work return
   * executed: false; a selection that ran returns its reading or its failure with the reader's closure state.
   */
  protected async readBookedOriginal(request: DocumentReadRequest): Promise<TurnReadOutcome> {
    const fault = this.#rpcFault;
    this.#rpcFault = null;
    if (fault) {
      this.#readerCalls++;
      // The transport failed or never answered: the caller cannot know whether the selection ran.
      if (fault === "throw") throw new Error("simulated reader RPC failure");
      return new Promise<never>(() => undefined);
    }
    const refusal = this.#nextRefusal;
    this.#nextRefusal = null;
    if (refusal) { this.#readerCalls++; return { executed: false, refusal, detail: "refused by a pre-execution stage" }; }
    if (request.productionProposalId) {
      try { return { executed: true, reading: await this.#producedRead(request) }; }
      catch (error) { return { executed: true, error: (error as Error).message, readerClosed: false }; }
    }
    if (this.#stoppedReaders.has(request.runId)) { this.#closedReaderCalls++; return { executed: false, refusal: "reader_closed" }; }
    if (request.deadlineAt <= Date.now()) return { executed: false, refusal: "deadline" };
    if (this.#readerBusy) return { executed: false, refusal: "reader_busy" };
    this.#readerBusy = true;
    this.#readerCalls++;
    try { return { executed: true, reading: await this.#testRead(request) }; }
    catch (error) { return { executed: true, error: (error as Error).message, readerClosed: this.#stoppedReaders.has(request.runId) }; }
    finally { this.#readerBusy = false; }
  }
  #scopeFault: "throw" | "null" | null = null;
  /** The Writer-start evidence-scope lookup fails ("throw") or finds no record of the proposing turn ("null") until reset with null. */
  testScopeLookup(fault: "throw" | "null" | null) { this.#scopeFault = fault; }
  async proposalEvidenceScope(...args: Parameters<ProjectAgent["proposalEvidenceScope"]>) {
    if (this.#scopeFault === "throw") throw new Error("simulated scope lookup failure");
    if (this.#scopeFault === "null") return null;
    return super.proposalEvidenceScope(...args);
  }
  #nextRefusal: "reader_refused" | null = null;
  /** The next reader call is refused by a pre-execution stage, as DocumentAgent.readOriginalForTurn reports it. */
  testReaderRefusal(refusal: "reader_refused") { this.#nextRefusal = refusal; }
  #rpcFault: "throw" | "stall" | null = null;
  /** The next reader call fails in transport ("throw") or never answers ("stall"). */
  testReaderRpc(fault: "throw" | "stall") { this.#rpcFault = fault; }
  #statusFault: "throw" | "stall" | null = null;
  /**
   * Fault for the reader status call that 25ecc67 made before each booking (`originalReaderClosed`). The corrected build makes no such
   * call, so this hook only lets the same scenario run against both builds.
   */
  testReaderStatus(fault: "throw" | "stall") { this.#statusFault = fault; }
  protected async originalReaderClosed(runId: string) {
    if (this.#statusFault === "throw") throw new Error("simulated status RPC failure");
    if (this.#statusFault === "stall") return new Promise<boolean>(() => undefined);
    return this.#stoppedReaders.has(runId);
  }
  async #producedRead(request: DocumentReadRequest) {
    {
      const scope = { ...request, productionProposalId: request.productionProposalId };
      const source = await authorizeProducedArtifact(this.env, scope);
      if (!source) throw new Error("Test production authorization refused");
      if (await authorizeProducedArtifact(this.env, { ...scope, sha256: "0".repeat(64) })) throw new Error("Wrong digest was authorized");
      const artifact = await this.env.MIRA_FILES.get(source.key);
      if (!artifact || await sha256Hex(new Uint8Array(await artifact.arrayBuffer())) !== request.sha256) throw new Error("Test production artifact differs");
      const paragraph = "Monitoring follow-up call held 18 November 2035. On that date the site coordinator sent the updated training register and the CRO reviewer acknowledged receipt. Training completion remained unverified.";
      const selection = request.input.block
        ? { text: `Block 6: ${paragraph}`, location: "Body blocks 6–7" }
        : { text: `Block 6 (Normal): ${paragraph.slice(0, 100)}`, location: "DOCX body outline" };
      return { ...selection, limitations: "Main document body. Page layout is not included.", truncated: false,
        initializationMs: 0, stagingMs: 0, processingMs: 1 };
    }
  }
  #readerBusy = false;
  #readerCalls = 0;
  #closedReaderCalls = 0;
  #selfCloseOnOrdinal = 0;
  #readResults: unknown[] = [];
  /** The fake reader fails this ordinal's parser run and stops itself, as the real reader does after a failed or overrunning selection. */
  testReaderSelfCloseOn(ordinal: number) { this.#selfCloseOnOrdinal = ordinal; }
  testClosedReaderCalls() { return this.#closedReaderCalls; }
  /** readDocument results as Think's tool layer received them: a returned value, or the thrown error. */
  testReadResults() { return this.#readResults; }
  afterToolCall(ctx: Parameters<ProjectAgent["afterToolCall"]>[0]) {
    if (ctx.toolName === "readDocument") this.#readResults.push(ctx.success ? { output: ctx.output } : { thrown: String((ctx as { error?: unknown }).error ?? "error") });
    return super.afterToolCall(ctx);
  }
  /** Whether the run's read lane still holds the selection in progress (without closing it). */
  testReadLane(runId: string) { return this.readLaneState(runId); }
  #deadlineNextStepMs: number | null = null;
  /** Before the next model step, moves the request's creation time so that only remainingMs of the turn deadline is left. */
  testDeadlineNextStep(remainingMs: number) { this.#deadlineNextStepMs = remainingMs; }
  #readDelayMs = 20;
  #stoppedReaders = new Set<string>();
  testReadDelay(ms: number) { this.#readDelayMs = ms; }
  testReaderCalls() { return this.#readerCalls; }
  /** Simulates reader destruction during a live turn: the lane closes, then the stop interrupts the selection in progress. */
  async testCloseReader(runId: string) { this.closeReadLane(runId); await this.stopBookedOriginal(runId); }
  /** Rehydrates the in-memory message view under a tiny byte budget, so only the newest message stays cached (durable history is untouched). */
  async testShrinkMessageView() {
    const self = this as unknown as { hydrationByteBudget: number; _syncMessages(): Promise<void> };
    self.hydrationByteBudget = 1;
    await self._syncMessages();
    return this.messages.map((message) => message.id);
  }
  async #testRead(request: DocumentReadRequest) {
    if (request.ordinal === this.#selfCloseOnOrdinal) {
      this.#stoppedReaders.add(request.runId);
      throw new Error("original processing did not complete");
    }
    const until = Date.now() + this.#readDelayMs;
    while (Date.now() < until) {
      if (this.#stoppedReaders.has(request.runId)) throw new Error("reader turn has ended");
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    if (this.#stoppedReaders.has(request.runId)) throw new Error("reader turn has ended");
    const view = await this.env.CaseLedger.getByName(this.name).view();
    const source = view.files.find((f) => f.name === request.sourceName && f.sha256 === request.sha256);
    if (!source || request.caseId !== this.name) throw new Error("test reader scope mismatch");
    const object = await this.env.MIRA_FILES.get(source.key);
    if (!object || await sha256Hex(new Uint8Array(await object.arrayBuffer())) !== request.sha256) throw new Error("test original differs");
    const scripted = this.#productReadings.get(`${request.sourceName}:${request.input.page ?? request.input.block ?? ""}`);
    if (scripted) return { location: scripted.location, text: scripted.text, limitations: "Scripted test reading; no parser was invoked.", truncated: false, initializationMs: 0, stagingMs: 1, processingMs: 1 };
    return { ...dalReading(request), initializationMs: request.ordinal === 1 ? 12 : 0, stagingMs: 2, processingMs: 3 };
  }
  #productReadings = new Map<string, { location: string; text: string }>();
  #digestHeld = false;
  #digestRelease = false;
  /** F5 (residual): the next evidence digest waits (polling, so workerd does not treat it as hung) until testReleaseEvidenceDigest. */
  testHoldEvidenceDigest() { this.#digestHeld = true; this.#digestRelease = false; }
  #expireAtDigestEnd: string | null = null;
  /**
   * Releases the held digest. With `expireRunId` (F5 residual), the booked request is moved past its absolute deadline synchronously as
   * the digest completes: no timer can run between the expiry and the assignment check, and the request is not finalized.
   */
  testReleaseEvidenceDigest(expireRunId?: string) { this.#expireAtDigestEnd = expireRunId ?? null; this.#digestRelease = true; }
  protected async evidenceDigest(text: string) {
    if (this.#digestHeld) {
      this.#digestHeld = false;
      const until = Date.now() + 60_000;
      while (!this.#digestRelease && Date.now() < until) await new Promise((r) => setTimeout(r, 25));
    }
    const value = await super.evidenceDigest(text);
    if (this.#expireAtDigestEnd) {
      this.ctx.storage.sql.exec("UPDATE think_req SET created_at = ? WHERE run_id = ?", Date.now() - workspaceProfile(this.env).durationMs - 1000, this.#expireAtDigestEnd);
      this.#expireAtDigestEnd = null;
    }
    return value;
  }
  /** A scripted reading of a Product original (by file name and page or block) for the specialist tests. */
  testProductReading(name: string, selector: number, location: string, text: string) { this.#productReadings.set(`${name}:${selector}`, { location, text }); }
  testSpecialist(runId: string) { return this.ctx.storage.sql.exec("SELECT grant_id, child_run_id, state, outcome, calls, reads, documents FROM think_specialist WHERE run_id = ?", runId).toArray()[0] ?? null; }
  /** A child callback replayed from outside the consultation (late, forged or mismatched); returns the refusal or the result. */
  async testSpecialistCallback(kind: "fetch" | "read", grant: string, childRunId: string) {
    try {
      const r = kind === "fetch" ? await this.specialistFetch(grant, childRunId, "https://gateway.ai.cloudflare.com/x", { method: "POST", headers: {}, body: "{}" })
        : await this.specialistRead(grant, childRunId, { source: "document-01", page: 2 });
      return { accepted: true, result: r instanceof Response ? r.status : r };
    } catch (error) { return { accepted: false, refused: (error as Error).message }; }
  }
  protected async stopBookedOriginal(runId: string) { this.#stoppedReaders.add(runId); /* The local test has no container; each run has its own reader. */ }
  #probe: "run" | "fetch" | undefined;
  #probeResult: string | undefined;
  #ageNextStep = false;
  #rejectNextTurn = false;
  testRejectNextTurn() { this.#rejectNextTurn = true; }
  #deadlineAtTurnMs: number | null = null;
  /** F3: when the next turn starts (before compaction), leave only remainingMs of the booked request's absolute deadline. */
  testDeadlineAtTurnStart(remainingMs: number) { this.#deadlineAtTurnMs = remainingMs; }
  #cancelAtCompactWrite: "before" | "after" | null = null;
  /** F4 (residual): cancel the next turn's submission at the native compaction write (just before or just after session.compact). */
  testCancelAtCompactWrite(phase: "before" | "after") { this.#cancelAtCompactWrite = phase; }
  async beforeTurn(ctx: Parameters<ProjectAgent["beforeTurn"]>[0]) {
    if (this.#cancelAtCompactWrite) {
      const phase = this.#cancelAtCompactWrite, session = this.session as unknown as { compact(leaf: string): Promise<unknown> }, original = session.compact.bind(session);
      const row = this.ctx.storage.sql.exec<{ submission_id: string }>("SELECT submission_id FROM think_req WHERE request_id = ? OR submission_id = ?", ctx.requestId ?? "", ctx.requestId ?? "").toArray()[0];
      const cancel = () => this.cancelSubmission(row?.submission_id ?? ctx.requestId ?? "", "test: cancelled at the compaction write");
      this.#cancelAtCompactWrite = null;
      session.compact = async (leaf: string) => {
        delete (session as { compact?: unknown }).compact;
        if (phase === "before") { await cancel(); return original(leaf); }
        const stored = await original(leaf);
        await cancel();
        return stored;
      };
    }
    if (this.#deadlineAtTurnMs !== null) {
      this.ctx.storage.sql.exec("UPDATE think_req SET created_at = ? WHERE request_id = ?", Date.now() - workspaceProfile(this.env).durationMs + this.#deadlineAtTurnMs, ctx.requestId ?? "");
      this.#deadlineAtTurnMs = null;
    }
    if (this.#rejectNextTurn) {
      this.#rejectNextTurn = false;
      throw new Error("test failure before provider dispatch");
    }
    return super.beforeTurn(ctx);
  }
  testExpireTimelineNextStep() { this.#ageNextStep = true; }
  testTimelineStageExists(runId: string) {
    return this.workspace.fs.stat(`/workspace/timeline-inputs/${runId}`).then(() => true, () => false);
  }
  testProbeNextStep(kind: "run" | "fetch") { this.#probe = kind; }
  testProbeResult() { return this.#probeResult; }
  async beforeStep(ctx: Parameters<ProjectAgent["beforeStep"]>[0]) {
    if (this.#deadlineNextStepMs !== null) {
      const duration = workspaceProfile(this.env).durationMs;
      this.ctx.storage.sql.exec("UPDATE think_req SET created_at = ? WHERE request_id = ?", Date.now() - duration + this.#deadlineNextStepMs, this.activeTurn?.requestId ?? "");
      this.#deadlineNextStepMs = null;
    }
    if (this.#ageNextStep) {
      this.#ageNextStep = false;
      this.ctx.storage.sql.exec("UPDATE think_req SET created_at = created_at - 121000 WHERE request_id = ?", this.activeTurn?.requestId ?? "");
    }
    const kind = this.#probe;
    if (kind) {
      this.#probe = undefined;
      this.#probeResult = await this.testRawBinding(kind, kind === "run" ? "@cf/openai/gpt-oss-120b" : "https://workers-binding.ai/ai-gateway/gateways/gw-rt/openai/v1/responses", {});
    }
    return super.beforeStep(ctx);
  }
  unsafeApprove(id: string) { return this.approveExecution(id); }
  testResetAcks(runId: string) { this.ctx.storage.sql.exec("UPDATE think_req SET exp_ack = 0, case_ack = 0 WHERE run_id = ?", runId); }
  async testCorruptWorkspaceWorkbook(runId: string, size: number) {
    await this.env.MIRA_FILES.put(timelineKey(this.name, runId, workspaceWorkbookName), new Uint8Array(size));
  }
  testAge(runId: string, ms: number) { this.ctx.storage.sql.exec("UPDATE think_req SET created_at = created_at - ? WHERE run_id = ?", ms, runId); }
  /** Calls the metered binding directly, OUTSIDE any turn (what a stray code path or an SDK-scheduled continuation would do). Returns the refusal text or "reached". */
  async testRawBinding(kind: "run" | "fetch", url: string, body: unknown) {
    const ai = this.getAIBinding() as unknown as { run: (m: string, i: unknown) => Promise<unknown>; fetch: (u: string, i: RequestInit) => Promise<Response>; gateway?: unknown };
    try { if (kind === "run") await ai.run(String(url), body); else await ai.fetch(url, { method: "POST", body: JSON.stringify(body), headers: {} }); return "reached"; } catch (e) { return (e as Error).message; }
  }
  /** Creates the think_call table EXACTLY as the pre-Luna version did (no cached/cache-write/usage columns) with one row, before the agent touches its own storage. */
  testSeedOldSchema() {
    const s = this.ctx.storage.sql;
    s.exec("CREATE TABLE think_call (run_id TEXT NOT NULL, n INTEGER NOT NULL, state TEXT NOT NULL, est_in INTEGER NOT NULL, in_tok INTEGER NOT NULL DEFAULT 0, out_tok INTEGER NOT NULL DEFAULT 0, finish TEXT, req TEXT, at INTEGER NOT NULL, PRIMARY KEY (run_id, n))");
    s.exec("INSERT INTO think_call (run_id, n, state, est_in, in_tok, out_tok, finish, req, at) VALUES ('think-old', 1, 'usage', 100, 100, 10, 'stop', '{}', 1)");
  }
  testCallColumns() { return this.ctx.storage.sql.exec<{ name: string }>("PRAGMA table_info(think_call)").toArray().map((c) => c.name); }
  testOldRow() { return this.ctx.storage.sql.exec("SELECT n, state, in_tok, out_tok, cached_tok, write_tok, usage_raw FROM think_call WHERE run_id = 'think-old'").toArray(); }
  testBindingKeys() { return Object.keys(this.getAIBinding() as object).sort(); }
  /** The model the SDK would use, as seen from outside: a string id (Workers AI) or a LanguageModel descriptor (Responses route). */
  testModelKind() { const m = this.getModel(); return typeof m === "string" ? m : `${(m as { provider?: string }).provider}:${(m as { modelId?: string }).modelId}`; }
}
// The SDK resolves a sub-agent's root by constructor name (ctx.exports[name]); production's class is ProjectAgent, bound under that name.
Object.defineProperty(ThinkTestAgent, "name", { value: "ProjectAgent" });
export { ThinkTestAgent as ProjectAgent };
export { ProcedureSpecialist } from "../../src/agents/procedure-specialist";

/** Responses-route options on text/tool steps: `cached` input tokens, `terminal` (completed|incomplete|failed|none = the stream just ends|dup = the terminal event twice), `reasoning` tokens, `total` (override), `usageRaw` (replace the usage object). `http` = the gateway answers with that status. */
type Step = { kind: "text"; text: string; usage?: { p: number; c: number } | null; delayMs?: number; cached?: number; terminal?: string; reasoning?: number; total?: number; usageRaw?: unknown }
  | { kind: "tool"; name: string; args: unknown; usage?: { p: number; c: number } | null; cached?: number; terminal?: string; commentary?: string }
  | { kind: "tools"; calls: { name: string; args: unknown }[]; usage?: { p: number; c: number } | null; cached?: number; terminal?: string; commentary?: string }
  | { kind: "preview"; action: string }
  | { kind: "error"; message: string } | { kind: "hang" } | { kind: "hold"; ms?: number } | { kind: "http"; status: number };

/** Records every inference call (the single source of truth for "how many times was the provider invoked") and serves scripted steps. */
export class FakeAiLog extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS calls (seq INTEGER PRIMARY KEY AUTOINCREMENT, model TEXT, inputs TEXT, at INTEGER)");
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS script (seq INTEGER PRIMARY KEY AUTOINCREMENT, step TEXT)");
  }
  push(steps: Step[]) { for (const s of steps) this.ctx.storage.sql.exec("INSERT INTO script (step) VALUES (?)", JSON.stringify(s)); }
  reset() { this.ctx.storage.sql.exec("DELETE FROM calls"); this.ctx.storage.sql.exec("DELETE FROM script"); }
  record(model: string, inputs: unknown): Step {
    this.ctx.storage.sql.exec("INSERT INTO calls (model, inputs, at) VALUES (?,?,?)", model, JSON.stringify(inputs), Date.now());
    const row = this.ctx.storage.sql.exec<{ seq: number; step: string }>("SELECT seq, step FROM script ORDER BY seq LIMIT 1").toArray()[0];
    if (!row) return { kind: "text", text: "ok", usage: { p: 100, c: 10 } };
    this.ctx.storage.sql.exec("DELETE FROM script WHERE seq = ?", row.seq);
    return JSON.parse(row.step) as Step;
  }
  calls() { return this.ctx.storage.sql.exec<{ model: string; inputs: string }>("SELECT model, inputs FROM calls ORDER BY seq").toArray().map((r) => ({ model: r.model, inputs: JSON.parse(r.inputs) })); }
}

const sse = (chunks: unknown[]) => new ReadableStream<Uint8Array>({ start(c) { const e = new TextEncoder(); for (const x of chunks) c.enqueue(e.encode(`data: ${typeof x === "string" ? x : JSON.stringify(x)}\n\n`)); c.close(); } });

/** Fake Workers AI binding (same `run(model, inputs, options)` shape the provider calls). */
export class FakeAI extends WorkerEntrypoint<Env & { FAKE_LOG: DurableObjectNamespace<FakeAiLog> }> {
  /** The gateway path (`binding.fetch`): a service binding delivers it here as a Request. */
  async fetch(req: Request) { return fakeGateway(this.env, req); }
  async run(model: string, inputs: { stream?: boolean }) {
    const step = await this.env.FAKE_LOG.getByName("log").record(model, inputs);
    if (step.kind === "error") throw new Error(step.message);
    if (step.kind === "hang") await new Promise(() => undefined);
    if (step.kind === "text" && step.delayMs) await new Promise((r) => setTimeout(r, step.delayMs));
    const usage = "usage" in step && step.usage === null ? undefined : { prompt_tokens: (("usage" in step && step.usage?.p) || 100), completion_tokens: (("usage" in step && step.usage?.c) || 10) };
    const chunks: unknown[] = [];
    if (step.kind === "text") chunks.push({ response: step.text });
    if (step.kind === "tool") chunks.push({ tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: step.name, arguments: JSON.stringify(step.args) } }] }, { tool_calls: [{ id: null, type: null, function: { name: null } }] });
    chunks.push({ finish_reason: step.kind === "tool" ? "tool_calls" : "stop", ...(usage ? { usage } : {}) }, "[DONE]");
    if (inputs.stream) return sse(chunks);
    return { response: step.kind === "text" ? step.text : "", tool_calls: step.kind === "tool" ? [{ name: step.name, arguments: step.args }] : [], ...(usage ? { usage } : {}) };
  }
}

const ev = (e: unknown) => `event: ${(e as { type: string }).type}
data: ${JSON.stringify(e)}

`;
/** Fake AI Gateway (what `binding.fetch` reaches for the OpenAI Responses route). Records the exact URL, headers and body, then serves a scripted Responses stream. */
async function fakeGateway(env: Env & { FAKE_LOG: DurableObjectNamespace<FakeAiLog> }, req: Request): Promise<Response> {
  const body = JSON.parse(await req.text()) as { model: string; stream?: boolean; input: unknown[] };
  const step = await env.FAKE_LOG.getByName("log").record(`openai/${body.model}`, { url: req.url, method: req.method, headers: Object.fromEntries(req.headers), body });
  if (step.kind === "error") throw new Error(step.message);
  if (step.kind === "hang") await new Promise(() => undefined); // the runtime detects this as hung and cancels the request at once
  // F3: a request genuinely held in flight (a pending timer) for `ms`; only the caller's abort ends it sooner.
  if (step.kind === "hold") await new Promise((resolve) => setTimeout(resolve, step.ms ?? 60_000));
  if (step.kind === "http") return new Response(JSON.stringify({ error: { message: "provider error", type: "server_error" } }), { status: step.status, headers: { "content-type": "application/json" } });
  const s = (step.kind === "preview" ? resolvePreviewStep(step.action, body.input) : step) as Extract<Step, { kind: "text" | "tool" | "tools" }>;
  if (s.kind === "text" && s.delayMs) await new Promise((r) => setTimeout(r, s.delayMs)); // as the Workers AI fake: keeps a reservation open
  const p = s.usage === null ? null : (s.usage?.p ?? 100), c = s.usage === null ? 0 : (s.usage?.c ?? 10);
  const reasoning = "reasoning" in s ? s.reasoning : undefined;
  const usage = p === null ? undefined : (s as { usageRaw?: unknown }).usageRaw ?? { input_tokens: p, input_tokens_details: { cached_tokens: s.cached ?? 0 }, output_tokens: c, ...(reasoning !== undefined ? { output_tokens_details: { reasoning_tokens: reasoning } } : {}), total_tokens: (s as { total?: number }).total ?? p + c };
  const terminal = s.terminal ?? "completed";
  const events: unknown[] = [{ type: "response.created", response: { id: "resp_1", created_at: 1, model: body.model } }];
  if ((s.kind === "tool" || s.kind === "tools") && s.commentary) {
    const message = { type: "message", id: "commentary", phase: "commentary" }, at = s.kind === "tools" ? s.calls.length : 1;
    events.push({ type: "response.output_item.added", output_index: at, item: message },
      { type: "response.output_text.delta", item_id: message.id, output_index: at, content_index: 0, delta: s.commentary },
      { type: "response.output_item.done", output_index: at, item: { ...message, status: "completed", content: [{ type: "output_text", text: s.commentary, annotations: [] }] } });
  }
  if (s.kind === "text") events.push({ type: "response.output_item.added", output_index: 0, item: { type: "message", id: "m1" } }, { type: "response.output_text.delta", item_id: "m1", output_index: 0, content_index: 0, delta: s.text },
    { type: "response.output_item.done", output_index: 0, item: { type: "message", id: "m1", status: "completed", content: [{ type: "output_text", text: s.text, annotations: [] }] } });
  else if (s.kind === "tools") s.calls.forEach((call, i) => {
    // One model step with several native function calls, as GPT-6-Luna issued in SIM-KESTREL.
    const args = JSON.stringify(call.args), id = `fc${i + 1}`, item = { type: "function_call", id, call_id: `call_${i + 1}`, name: call.name };
    events.push({ type: "response.output_item.added", output_index: i, item: { ...item, arguments: "" } },
      { type: "response.function_call_arguments.delta", item_id: id, output_index: i, delta: args }, { type: "response.function_call_arguments.done", item_id: id, output_index: i, arguments: args },
      { type: "response.output_item.done", output_index: i, item: { ...item, arguments: args, status: "completed" } });
  });
  else { const args = JSON.stringify(s.args); events.push({ type: "response.output_item.added", output_index: 0, item: { type: "function_call", id: "fc1", call_id: "call_1", name: s.name, arguments: "" } },
    { type: "response.function_call_arguments.delta", item_id: "fc1", output_index: 0, delta: args }, { type: "response.function_call_arguments.done", item_id: "fc1", output_index: 0, arguments: args },
    { type: "response.output_item.done", output_index: 0, item: { type: "function_call", id: "fc1", call_id: "call_1", name: s.name, arguments: args, status: "completed" } }); }
  const fin = (type: string) => ({ type, response: { id: "resp_fake", ...(usage ? { usage } : {}), ...(type === "response.incomplete" ? { incomplete_details: { reason: "max_output_tokens" } } : {}) } });
  if (terminal === "completed") events.push(fin("response.completed"));
  else if (terminal === "incomplete") events.push(fin("response.incomplete"));
  else if (terminal === "failed") events.push({ type: "response.failed", sequence_number: 9, response: { ...(usage ? { usage } : {}), error: { code: "server_error", message: "failed" } } });
  else if (terminal === "dup") events.push(fin("response.completed"), fin("response.completed"));
  // terminal === "none": the stream just ends (an interrupted connection)
  const wire = events.map(ev).join("") + (terminal === "truncated" ? ev(fin("response.completed")).trimEnd() + "\n" : "");
  return new Response(wire, { status: 200, headers: { "content-type": "text/event-stream", "cf-aig-log-id": "fake-log", "x-request-id": "req_fake" } });
}

/** Test routes: direct stubs only (no Studio auth involved; the real Studio routes are exercised by the separate studio tests). */
export default {
  async fetch(req: Request, env: Env & { FAKE_LOG: DurableObjectNamespace<FakeAiLog> }): Promise<Response> {
    const u = new URL(req.url);
    const asset = serveStatic(req, u.pathname);
    if (asset) return asset;
    if (u.pathname.startsWith("/api/studio/")) {
      if (!await studioAuthorized(req, env)) return new Response("unauthorized", { status: 401 });
      // The explicit test header simulates an operator mode switch for one request. No real specialist binding exists here.
      const writer = req.headers.get("x-local-production-phase") === "writer" && (u.pathname.includes("/document-production/") || u.pathname.endsWith("/judge") || u.pathname.endsWith("/revise"));
      return handleStudio(req, writer ? { ...env, MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true", MIRA_THINK_ENABLED: "false", ANTHROPIC_API_KEY: "local-fixture" } : env, u);
    }
    const body = req.method === "POST" ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};
    const log = env.FAKE_LOG.getByName("log");
    const [, , what, id] = u.pathname.split("/");
    const j = (x: unknown) => Response.json(x ?? null);
    switch (what) {
      case "script": await log.push(body.steps as Step[]); return j(true);
      case "reset": await log.reset(); return j(true);
      case "calls": return j(await log.calls());
      case "production-hold": { await env.MIRA_FILES.put("test/document-production/hold", "hold"); return j(true); }
      case "production-refuse": {
        await env.MIRA_FILES.put(`test/document-production/refuse/${String(body.output)}`, "refuse");
        return j(true);
      }
      case "production-block": { await env.MIRA_FILES.put(`test/document-production/block/${String(body.output)}`, "block"); return j(true); }
      case "production-fixture": {
        await env.MIRA_FILES.put("test/document-production/output", Uint8Array.from(atob(String(body.docx)), (value) => value.charCodeAt(0)));
        return j(true);
      }
      case "case": { const c = env.CaseLedger.getByName(id); if (body.create) await c.create(id, "t"); return j(await c.view()); }
      case "ledger": return j(await env.CaseLedger.getByName(id).view());
      // Test-only Product case (tenant) with registry-style sources under the organization prefix, and the organization stand-in.
      case "org-case": { const c = env.CaseLedger.getByName(id); await c.create(id, "t", { tenant: body.tenant as never }); return j(await c.view()); }
      case "org-file": {
        // `legacy`: an entry as recorded before ADR-70: the same registry key and digest, without its versionId.
        const f = body as { name: string; text?: string; base64?: string; role?: string; knowledge?: string; versionId?: string; origin?: "user" | "agent"; legacy?: boolean };
        const bytes = f.text !== undefined ? new TextEncoder().encode(f.text) : Uint8Array.from(atob(String(f.base64)), (v) => v.charCodeAt(0));
        const key = `org/o-1/d/${f.versionId ? `${f.versionId}/` : ""}${f.name}`;
        if (f.legacy) delete f.versionId;
        await env.MIRA_FILES.put(key, bytes);
        return j(await env.CaseLedger.getByName(id).addProductFile({ name: f.name, key, size: bytes.byteLength, sha256: await sha256Hex(bytes), role: (f.role ?? "reference") as never,
          ...(f.knowledge ? { knowledge: f.knowledge } : {}), ...(f.versionId ? { versionId: f.versionId, origin: f.origin ?? "user" } : {}) }));
      }
      case "org": { const o = (env as unknown as { MiraOrganization: DurableObjectNamespace<FakeOrganization> }).MiraOrganization.getByName(id) as unknown as Record<string, (...x: unknown[]) => Promise<unknown>>;
        return j(await o[u.searchParams.get("m")!]!(...((body.args as unknown[]) ?? []))); }
      case "view-hold": {
        if (body.on) await env.MIRA_FILES.put("test/view-hold", "1"); else await env.MIRA_FILES.delete("test/view-hold");
        return j((await env.MIRA_FILES.list({ prefix: "test/view-held/" })).objects.length);
      }
      case "settle-fail": { if (body.on) await env.MIRA_FILES.put("test/settle-fail", "1"); else await env.MIRA_FILES.delete("test/settle-fail"); return j(true); }
      case "reconcile-fail": { if (body.on) await env.MIRA_FILES.put(`test/reconcile-fail/${id}`, "1"); else await env.MIRA_FILES.delete(`test/reconcile-fail/${id}`); return j(true); }
      // Test-only: apply a paired reconciliation to ONE ledger, as an interrupted ProjectAgent.reconcileRequest leaves it (PF-06).
      case "ledger-reconcile": return j(await env.CaseLedger.getByName(id).reconcile({ ...(body as { runId: string; costUsd: number; reason: string; evidence: string }), runActive: false, paired: true }));
      case "ledger-proposals": return j(await env.CaseLedger.getByName(id).documentProposals());
      case "ledger-proposal": return j(await (env.CaseLedger.getByName(id) as unknown as CaseLedger).testStoreLegacyProposal(String(body.runId), body.brief as Record<string, unknown>));
      case "specialist": return j(await env.DocumentAgent.getByName(id).status());
      case "file": { const c = env.CaseLedger.getByName(id); const a = await c.ack(); const f = body.file as { name: string; sha256: string }; return j(await c.addFile(a.ackId, { name: f.name, key: `inputs/${f.name}`, size: 100, sha256: f.sha256, role: "evidence" })); }
      case "agent": {
        const a = env.ProjectAgent.getByName(id) as unknown as Record<string, (...x: unknown[]) => Promise<unknown>>;
        const m = u.searchParams.get("m")!;
        return j(await a[m](...((body.args as unknown[]) ?? [])));
      }
    }
    return new Response("not found", { status: 404 });
  }
};
