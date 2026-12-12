// The original reader role of DocumentAgent: the object named reader-<runId> reads one selection of an original at a time for a booked Think
// turn (and the reader preflight), in its own container, with the fixed reader script. DocumentAgent keeps the RPC methods and delegates here.
import { caseInputPrefix, type CaseFile, type CaseState } from "../studio/ledger-core";
import { executionPolicy } from "../runtime/execution-policy";
import { sha256Hex, writeFile } from "../runtime/workspace";
import { authorizeProducedArtifact, documentProductionEnabled, ThinkProductionRun } from "../studio/document-production";
import READ_ORIGINAL from "../runtime/read-original.py";
import READER_LAUNCH from "../runtime/reader-launch.py";
import READER_REQUIREMENTS from "../runtime/reader-requirements.txt";
import READER_SYSTEM from "../runtime/reader-system.txt";
import { ORIGINAL_FILE_BYTES, ORIGINAL_INIT_MS, ORIGINAL_OUTPUT_BYTES, ORIGINAL_PROCESS_MS, originalKind, readerSelection, Reading, ReadDocumentInput, type DocumentReadRequest, type DocumentReadResult, type TurnReadOutcome } from "../runtime/document-reader";
import { originalsEnabled, workspaceProfile, workspaceProfileReady } from "../runtime/think-accounting";
import { ORIGINAL_PREFLIGHT_FIXTURES, ORIGINAL_PREFLIGHT_NAME, originalPreflightCaseId, type OriginalPreflightRecord } from "../runtime/original-reader-preflight";

const READER_DIR = "/opt/mira-reader";
const READER_INPUTS = `${READER_DIR}/inputs`;
const READER_COMMAND = ["/usr/bin/setpriv", "--reuid=10001", "--regid=10001", "--clear-groups",
  "--inh-caps=-all", "--ambient-caps=-all", "--bounding-set=-all", "--no-new-privs",
  `${READER_DIR}/venv/bin/python`, "-I", "-X", "utf8", `${READER_DIR}/reader-launch.py`];
const PREFLIGHT_RECORD = "reader:preflight";
/** Set immediately before a selection's first side effect; errors before it are refusals, errors after it are executed failures. */
type ExecutionBoundary = { started: boolean };
/** Reader container size; see the sizing note at AGENT_INSTANCE in document-agent.ts. */
export const READER_INSTANCE = { vcpu: 2, memoryMib: 2048, diskMb: 4000 } as const;

export function containerOf(ctx: DurableObjectState): Container {
  if (!ctx.container) throw new Error("DocumentAgent needs a container: see wrangler.jsonc");
  return ctx.container;
}

export class OriginalReader {
  #readingOriginal = false;
  readonly ctx: DurableObjectState;
  readonly env: Env;
  constructor(ctx: DurableObjectState, env: Env) { this.ctx = ctx; this.env = env; }

  async readOriginal(req: DocumentReadRequest): Promise<DocumentReadResult> {
    return this.#readTurnOriginal(req, { started: false });
  }

  /** `boundary.started` becomes true immediately before the selection's first side effect; see #readScopedOriginal. */

  async #readTurnOriginal(req: DocumentReadRequest, boundary: ExecutionBoundary): Promise<DocumentReadResult> {
    const named = `reader-${req.runId}`;
    if (this.ctx.id.name !== named || !/^think-[0-9a-f-]{36}$/.test(req.runId) || !/^case-[0-9a-f-]{36}$/.test(req.caseId) || !/^[0-9a-f]{64}$/.test(req.sha256) ||
        !originalsEnabled(this.env) || !workspaceProfileReady(this.env) || this.env.MIRA_THINK_ENABLED !== "true" ||
        // Legacy policy: Think (and so its reader) only while the Writer is not in paid Claude mode. Per-role policy gates Think and the
        // Writer independently; the reader runs no model and stays bound to the Think turn's own booking below.
        (executionPolicy(this.env) === "legacy" && (this.env.MIRA_RUNTIME !== "echo" || this.env.MIRA_PAID_EXECUTION !== "false"))) throw new Error("original reader is disabled");
    const production = req.productionProposalId;
    if (production && (!documentProductionEnabled(this.env) || !ThinkProductionRun.safeParse(production).success || originalKind(req.sourceName) !== "docx")) {
      throw new Error("production draft reading is not enabled");
    }
    // Studio cases read their uploads; a product case reads its organization's registry versions. The prefix comes from the case record,
    // never from the request, and a product read is re-authorized below against the organization's current records.
    let prefix = production ? "runs/" : `studio/${req.caseId}/inputs/`;
    let tenant: CaseState["tenant"] | undefined;
    const tenantAccess = async (study: CaseState, source?: { key: string; sha256: string }) => {
      if (!study.tenant) return;
      tenant = study.tenant;
      const r = await this.env.MiraOrganization.getByName(study.tenant.orgId).readerAccess(study.tenant.userId, study.tenant.conversationId, source);
      if (!r.ok) throw new Error(`original is outside the authorized product scope: ${r.reason}`);
    };
    // PF-03: a product selection is re-authorized at each step after its first authorization (before the boundary, after container start,
    // before and after staging the bytes, and before its result is returned), so a revocation during the selection stops it.
    const recheck = async () => {
      if (!tenant) return;
      const r = await this.env.MiraOrganization.getByName(tenant.orgId).agentAccess(tenant.userId, tenant.conversationId, { purpose: "reader.check" })
        .catch(() => ({ ok: false as const, reason: "authorization could not be confirmed" }));
      if (!r.ok) throw new Error(`original is outside the authorized product scope: ${r.reason}`);
    };
    let readSource: { key: string; sha256: string } | undefined;
    const reading = await this.#readScopedOriginal(req, async () => {
      // Studio only: authorizeProducedArtifact refuses every Product case (ADR-66).
      if (production) return authorizeProducedArtifact(this.env, { ...req, productionProposalId: production });
      const [study, experiment] = await Promise.all([
        this.env.CaseLedger.getByName(req.caseId).view(),
        this.env.CaseLedger.getByName(`experiment-${this.env.MIRA_THINK_EXPERIMENT_ID}`).view()
      ]);
      const reserved = (row: { runId: string; role: string; settled: boolean; reservedUsd: number; uncertain?: boolean; unreconciled: boolean }) =>
        row.runId === req.runId && row.role === "think" && !row.settled && !row.uncertain && !row.unreconciled && row.reservedUsd === workspaceProfile(this.env).requestUsd;
      if (!study.runs.some((row) => reserved(row) && row.task === "clinical-workspace") || !experiment.runs.some(reserved)) {
        throw new Error("original is outside the booked reader scope");
      }
      const file = study.files.find((entry) => entry.name === req.sourceName && entry.sha256 === req.sha256);
      if (file && study.tenant) {
        prefix = caseInputPrefix(study);
        await tenantAccess(study, { key: file.key, sha256: file.sha256 });
        readSource = { key: file.key, sha256: file.sha256 };
      }
      return file;
    }, () => prefix, boundary, recheck, async () => {
      // PF-07 / N-03: the actual read of a product source is recorded (blinded versions) INSIDE the Reader's bounded lifecycle: the parser
      // has run, so the record describes what occurred; it authorizes nothing. The caller bounds this by the deadline and then decides
      // delivery with the full check (deadline, closure, current authorization) before the reading is returned.
      if (!tenant || !readSource) return;
      await this.env.MiraOrganization.getByName(tenant.orgId).recordAgentUse(tenant.userId, tenant.conversationId, { purpose: "reader.read", kind: "read", sources: [readSource] })
        .catch(() => { throw new Error("the use of the original could not be recorded"); });
    });
    return reading;
  }

  async originalPreflightStatus() {
    if (this.ctx.id.name !== ORIGINAL_PREFLIGHT_NAME) throw new Error("reader identity mismatch");
    return { authorizedCaseId: originalPreflightCaseId(this.env), readerImage: this.ctx.container?.images?.reader ?? null,
      record: (await this.ctx.storage.get<OriginalPreflightRecord>(PREFLIGHT_RECORD)) ?? null };
  }

  async runOriginalPreflight() {
    const caseId = originalPreflightCaseId(this.env);
    if (this.ctx.id.name !== ORIGINAL_PREFLIGHT_NAME || !caseId) return { error: "original reader preflight is disabled" };
    const study = await this.env.CaseLedger.getByName(caseId).view().catch(() => null);
    if (!study || study.id !== caseId || study.protectedCase !== false || study.runs.length || study.files.length !== ORIGINAL_PREFLIGHT_FIXTURES.length ||
        !ORIGINAL_PREFLIGHT_FIXTURES.every((fixture) => study.files.some((file) => file.name === fixture.name && file.sha256 === fixture.sha256 &&
          !file.representation && file.size > 0 && file.size <= ORIGINAL_FILE_BYTES && file.key.startsWith(`studio/${caseId}/inputs/`)))) {
      return { error: "preflight requires a fresh case with the four registered SIM-DAL originals" };
    }
    const record = await this.ctx.storage.transaction(async (txn) => {
      if (await txn.get(PREFLIGHT_RECORD)) return null;
      const startedAt = Date.now();
      const claim: OriginalPreflightRecord = {
        caseId, instanceId: this.ctx.id.toString(), startedAt, deadlineAt: startedAt + workspaceProfile(this.env).durationMs,
        maxAllocationSeconds: workspaceProfile(this.env).durationMs / 1000 + 1, outcome: "running", reads: []
      };
      await txn.put(PREFLIGHT_RECORD, claim);
      return claim;
    });
    if (!record) return { error: "the preflight compute reservation has already been claimed" };
    const run = this.#finishOriginalPreflight(record, study.files);
    this.ctx.waitUntil(run);
    return run;
  }

  async #finishOriginalPreflight(record: OriginalPreflightRecord, files: CaseFile[]) {
    try {
      for (const [index, fixture] of ORIGINAL_PREFLIGHT_FIXTURES.entries()) {
        const file = files.find(({ name, sha256 }) => name === fixture.name && sha256 === fixture.sha256)!;
        for (const selection of fixture.selections) {
          const input = { source: `document-0${index + 1}`, ...selection };
          const result = await this.#readScopedOriginal({ caseId: record.caseId, sourceName: file.name, sha256: file.sha256,
            deadlineAt: record.deadlineAt, ordinal: record.reads.length + 1, input }, async () => file);
          record.reads.push({ name: file.name, sha256: file.sha256, input, result });
          await this.ctx.storage.put(PREFLIGHT_RECORD, record);
        }
      }
      const c = containerOf(this.ctx);
      const remaining = record.deadlineAt - Date.now();
      if (remaining <= 0) throw new Error("preflight deadline reached before verifying staging");
      const signal = AbortSignal.timeout(Math.min(ORIGINAL_PROCESS_MS, remaining));
      const image = (await c.inspect())?.image;
      if (!image || image !== c.images.reader) throw new Error("reader image identity could not be confirmed");
      record.readerImage = image;
      record.toolchainVerified = true;
      record.noEgressConfigured = true;
      // Every successful selection came from the launcher after checking its own privileges and the original's access.
      record.parserPrivilegesVerified = true;
      const paths = ORIGINAL_PREFLIGHT_FIXTURES.map(({ name, sha256 }) => `${READER_INPUTS}/${sha256}.${originalKind(name)}`);
      const hash = await c.exec(["/usr/bin/sha256sum", "--", ...paths], { user: "root", signal, stdout: "pipe", stderr: "ignore" });
      const output = (await new Response(hash.stdout).text()).trim();
      const expected = ORIGINAL_PREFLIGHT_FIXTURES.map(({ sha256 }, i) => `${sha256}  ${paths[i]}`).join("\n");
      if (await hash.exitCode !== 0 || signal.aborted || output !== expected) throw new Error("reader staged hashes could not be verified");
      record.stagingVerified = true;
    } catch (error) {
      record.error = String((error as Error).message).slice(0, 240);
    } finally {
      try {
        await this.#stopReader();
        const c = containerOf(this.ctx);
        if (await c.inspect() !== null || c.running) throw new Error("reader is still running");
        record.stoppedAt = Date.now();
      } catch {
        record.error = [record.error, "reader teardown could not be confirmed"].filter(Boolean).join("; ");
      }
      record.finishedAt = Date.now();
      record.outcome = record.error || !record.stoppedAt || record.stoppedAt > record.deadlineAt + 1000 ? "failed" : "completed";
      if (!record.error && record.outcome === "failed") record.error = "reader termination exceeded the allocation window";
      await this.ctx.storage.put(PREFLIGHT_RECORD, record);
    }
    return record;
  }

  /**
   * One selection. The execution boundary is the first side effect: the lease write for a new reader, or, for a running reader, the
   * lease update (or the stop after a failed image check). Every check before it, including asynchronous authorization, only reads
   * state; a failure there is a refusal the caller can treat as not executed. Authorization is bounded by the turn deadline, and the
   * closure and deadline are checked again after it, so a late authorization cannot start a container, write a lease or run the parser.
   */

  async #readScopedOriginal(req: Omit<DocumentReadRequest, "runId">,
    authorize: () => Promise<Pick<CaseFile, "key" | "size" | "sha256"> | undefined>,
    bucketPrefix: string | (() => string) = `studio/${req.caseId}/inputs/`, boundary: ExecutionBoundary = { started: false }, recheck?: () => Promise<void>,
    beforeDelivery?: () => Promise<void>): Promise<DocumentReadResult> {
    if (this.#readingOriginal) throw new Error("read one original selection at a time");
    this.#readingOriginal = true;
    try {
      if (!Number.isInteger(req.ordinal) || req.ordinal < 1 || req.ordinal > workspaceProfile(this.env).maxOriginalReads || !Number.isSafeInteger(req.deadlineAt) ||
          req.deadlineAt <= Date.now() || req.deadlineAt > Date.now() + workspaceProfile(this.env).durationMs) throw new Error("invalid reader limits");
      const input = ReadDocumentInput.parse(req.input);
      const kind = originalKind(req.sourceName);
      if (!kind) throw new Error("unsupported original format");
      readerSelection(kind, input);
      let authorizationTimer: ReturnType<typeof setTimeout> | undefined;
      const source = await Promise.race([authorize(), new Promise<never>((_, reject) => {
        authorizationTimer = setTimeout(() => reject(new Error("reader turn has ended")), Math.max(0, req.deadlineAt - Date.now()));
      })]).finally(() => clearTimeout(authorizationTimer));
      if (!source?.key.startsWith(typeof bucketPrefix === "function" ? bucketPrefix() : bucketPrefix)) throw new Error("original is outside the booked reader scope");
      if (source.size > ORIGINAL_FILE_BYTES) throw new Error("Original exceeds the 8 MiB inspection limit");
      const lease = await this.ctx.storage.get<{ caseId: string; deadlineAt: number; ordinal: number; image?: string }>("reader:lease");
      if (lease && (lease.caseId !== req.caseId || lease.deadlineAt !== req.deadlineAt || req.ordinal <= lease.ordinal)) throw new Error("reader lease mismatch or reused operation");
      // The deadline is checked again after the awaited closure lookup: a lookup that starts in time but resolves after the deadline
      // must not let the caller cross the execution boundary.
      // CV-03: the Product authorization RPC is part of this contract. It is bounded by the remaining turn deadline, and the deadline and
      // the reader's closure are checked again AFTER it resolves, immediately before the protected action: a late positive reply cannot let
      // the reader start a container, stage bytes, run the parser or return a result after the deadline or after the turn closed.
      const closedOrLate = async () => {
        if (Date.now() >= req.deadlineAt) throw new Error("reader turn has ended");
        const closed = await this.ctx.storage.get("reader:closed");
        if (closed || Date.now() >= req.deadlineAt) throw new Error("reader turn has ended");
      };
      /** Any external call inside the Reader lifecycle is bounded by the remaining turn deadline (N-01/N-03 invariant: an added RPC never
       *  extends a deadline). */
      const bounded = async <T>(p: Promise<T>): Promise<T> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        return await Promise.race([p, new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("reader turn has ended")), Math.max(0, req.deadlineAt - Date.now()));
        })]).finally(() => clearTimeout(timer));
      };
      const check = async () => {
        await closedOrLate();
        if (!recheck) return;
        await bounded(recheck());
        await closedOrLate();
      };
      await check();
      const c = containerOf(this.ctx);
      let initializationMs = 0;
      const image = c.images?.reader;
      if (!lease) {
        const started = Date.now();
        if (!image || !/^registry\.cloudflare\.com\/[a-f0-9]{32}\/[a-z0-9_./-]+@sha256:[a-f0-9]{64}$/.test(image)) {
          throw new Error("approved reader image is unavailable");
        }
        await check();
        boundary.started = true;
        await this.ctx.storage.put("reader:lease", { caseId: req.caseId, deadlineAt: req.deadlineAt, ordinal: req.ordinal });
        await check();
        const startupDeadline = Math.min(req.deadlineAt, started + ORIGINAL_INIT_MS);
        const remaining = startupDeadline - Date.now();
        if (remaining <= 0) throw new Error("reader startup deadline exceeded");
        const signal = AbortSignal.timeout(remaining);
        let stopped: Promise<void> | undefined;
        const stop = () => stopped ??= this.#stopReader().catch(() => undefined);
        const onTimeout = () => this.ctx.waitUntil(stop());
        signal.addEventListener("abort", onTimeout, { once: true });
        try {
          // Image startup counts against the booked turn.
          c.start({ image, instance: READER_INSTANCE, enableInternet: false,
            entrypoint: ["/bin/sh", "-c", 'remaining=$(($1 - $(date +%s))); if [ "$remaining" -gt 0 ]; then exec /usr/bin/sleep "$remaining"; fi',
              "mira-reader", String(Math.ceil(req.deadlineAt / 1000))] });
          while (!c.running && Date.now() < startupDeadline) await new Promise((resolve) => setTimeout(resolve, 200));
          if (!c.running || Date.now() >= startupDeadline) throw new Error("reader startup deadline exceeded");
          await check();
          await c.setInactivityTimeout(Math.max(1000, req.deadlineAt - Date.now()));
          const probe = await c.exec([...READER_COMMAND, "--probe"], { user: "root", stdout: "pipe", stderr: "ignore", signal });
          const { stdout, exitCode } = await probe.output();
          if (exitCode !== 0) throw new Error("reader toolchain or privilege probe failed");
          if ((await c.inspect())?.image !== image) throw new Error("reader image identity does not match");
          const expected = await Promise.all([READ_ORIGINAL, READER_LAUNCH, READER_REQUIREMENTS, READER_SYSTEM]
            .map((content) => sha256Hex(new TextEncoder().encode(content))));
          if (new TextDecoder().decode(stdout).trim() !== expected.join("\n")) throw new Error("reader toolchain hashes do not match");
          if (signal.aborted || Date.now() >= startupDeadline) throw new Error("reader startup deadline exceeded");
          await this.ctx.storage.put("reader:lease", { caseId: req.caseId, deadlineAt: req.deadlineAt, ordinal: req.ordinal, image });
          if (signal.aborted || Date.now() >= startupDeadline) throw new Error("reader startup deadline exceeded");
          initializationMs = Date.now() - started;
        } catch (error) {
          await stop();
          throw error;
        } finally {
          signal.removeEventListener("abort", onTimeout);
        }
      } else {
        if (!lease.image || lease.image !== image) {
          boundary.started = true;
          await this.#stopReader();
          throw new Error("reader image verification is unavailable for this turn");
        }
        if (!c.running) throw new Error("reader container ended; no restart is permitted for this turn");
        boundary.started = true;
        await this.ctx.storage.put("reader:lease", { ...lease, ordinal: req.ordinal });
      }
      await check();
      const stagedAt = Date.now();
      const path = `${READER_INPUTS}/${source.sha256}.${kind}`;
      const stageKey = `reader:staged:${source.sha256}.${kind}`;
      const stageSignal = AbortSignal.timeout(Math.max(1, Math.min(ORIGINAL_PROCESS_MS, req.deadlineAt - Date.now())));
      if (!await this.ctx.storage.get(stageKey)) {
        const object = await this.env.MIRA_FILES.get(source.key);
        if (!object || object.size !== source.size) throw new Error("original is unavailable");
        const bytes = new Uint8Array(await object.arrayBuffer());
        if (await sha256Hex(bytes) !== source.sha256 || stageSignal.aborted) throw new Error("original integrity or staging deadline failed");
        await check();
        await writeFile(c, path, bytes, "root", stageSignal);
        const permissions = await c.exec(["chmod", "0444", path], { user: "root", stderr: "ignore", signal: stageSignal });
        if (await permissions.exitCode !== 0) throw new Error("original staging permissions failed");
        if (stageSignal.aborted) throw new Error("original staging deadline failed");
        await this.ctx.storage.put(stageKey, true);
      }
      const stagingMs = Date.now() - stagedAt;
      await check();
      const processingAt = Date.now();
      const safetyMs = Math.max(1, Math.min(ORIGINAL_PROCESS_MS, req.deadlineAt - processingAt));
      const signal = AbortSignal.timeout(safetyMs);
      let stopped: Promise<void> | undefined;
      const stop = () => stopped ??= this.#stopReader().catch(() => undefined);
      // A parser child can hold stdout open after exec's abort kills the timeout wrapper.
      const onTimeout = () => this.ctx.waitUntil(stop());
      signal.addEventListener("abort", onTimeout, { once: true });
      let stopReader = false;
      try {
        const process = await c.exec(["/usr/bin/timeout", "-k", "1s", `${safetyMs / 1000}s`, ...READER_COMMAND, kind, path, JSON.stringify(input)],
          { user: "root", stdout: "pipe", stderr: "ignore", signal });
        const reader = process.stdout!.getReader();
        const bytes = [];
        let size = 0;
        try {
          for (;;) {
            const chunk = await reader.read();
            if (chunk.done) break;
            size += chunk.value.byteLength;
            if (size > ORIGINAL_OUTPUT_BYTES) { stopReader = true; throw new Error("reader response exceeded its budget"); }
            bytes.push(chunk.value);
          }
        } finally { reader.releaseLock(); }
        const code = await process.exitCode;
        stopReader = code !== 0; // includes failed privilege checks or a timeout with a surviving child
        if (code !== 0 || signal.aborted) throw new Error("original processing did not complete");
        await check();
        const output = JSON.parse(await new Blob(bytes).text());
        if (typeof output?.error === "string") throw new Error(output.error.slice(0, 240));
        const reading = { ...Reading.parse(output), initializationMs, stagingMs, processingMs: Date.now() - processingAt };
        // N-03: the post-parser audit RPC is part of the bounded lifecycle, and delivery is decided AFTER it: deadline, closure and the
        // current Product authorization (the lease was checked before staging and is not changed after it).
        if (beforeDelivery) await bounded(beforeDelivery());
        await check();
        return reading;
      } finally {
        signal.removeEventListener("abort", onTimeout);
        if (stopReader || signal.aborted) await stop();
      }
    } finally {
      this.#readingOriginal = false;
    }
  }

  async readOriginalForTurn(req: DocumentReadRequest): Promise<TurnReadOutcome> {
    if (this.ctx.id.name !== `reader-${req.runId}` || !/^think-[0-9a-f-]{36}$/.test(req.runId)) throw new Error("reader identity mismatch");
    const boundary: ExecutionBoundary = { started: false };
    try {
      return { executed: true, reading: await this.#readTurnOriginal(req, boundary) };
    } catch (error) {
      const message = (error as Error).message.slice(0, 240);
      const closed = (await this.ctx.storage.get<boolean>("reader:closed")) === true;
      if (boundary.started) return { executed: true, error: message, readerClosed: closed };
      if (closed) return { executed: false, refusal: "reader_closed" };
      if (!Number.isSafeInteger(req.deadlineAt) || Date.now() >= req.deadlineAt) return { executed: false, refusal: "deadline" };
      if (message === "read one original selection at a time") return { executed: false, refusal: "reader_busy" };
      return { executed: false, refusal: "reader_refused", detail: message };
    }
  }

  async readEvidenceExcerpt(req: { orgId: string; userId: string; conversationId: string; caseId: string; versionId: string; sha256: string;
    sourceName: string; input: ReadDocumentInput }): Promise<DocumentReadResult> {
    if (!/^evidence-[0-9a-f-]{36}$/.test(this.ctx.id.name ?? "") || !originalsEnabled(this.env) || !workspaceProfileReady(this.env)) throw new Error("excerpt reading is not enabled");
    if (!/^case-[0-9a-f-]{36}$/.test(req.caseId) || !/^[0-9a-f]{64}$/.test(req.sha256)) throw new Error("invalid excerpt request");
    const org = this.env.MiraOrganization.getByName(req.orgId);
    const recheck = async () => {
      const [conversation, version] = await Promise.all([org.conversationAccess(req.userId, req.conversationId, "assistant.use"), org.readVersion(req.userId, req.versionId, "view")]);
      if (!conversation.ok || !version.ok) throw new Error("the original is not available to this user");
      if (version.sha256 !== req.sha256) throw new Error("the registered version does not match the citation");
    };
    try {
      return await this.#readScopedOriginal({ caseId: req.caseId, sourceName: req.sourceName, sha256: req.sha256, ordinal: 1,
        deadlineAt: Date.now() + Math.min(workspaceProfile(this.env).durationMs, ORIGINAL_INIT_MS + 2 * ORIGINAL_PROCESS_MS), input: req.input }, async () => {
        await recheck();
        const version = await org.readVersion(req.userId, req.versionId, "view");
        return version.ok && version.sha256 === req.sha256 ? { key: version.key, size: version.size, sha256: version.sha256 } : undefined;
      }, `org/${req.orgId}/`, { started: false }, recheck);
    } finally {
      await this.#stopReader().catch(() => undefined);
    }
  }

  async stopOriginalReader(runId: string) {
    if (this.ctx.id.name !== `reader-${runId}` || !/^think-[0-9a-f-]{36}$/.test(runId)) throw new Error("reader identity mismatch");
    await this.#stopReader();
  }

  async #stopReader() {
    await this.ctx.storage.put("reader:closed", true);
    await this.ctx.container?.destroy();
  }
}
