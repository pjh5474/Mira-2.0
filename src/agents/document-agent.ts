import { DurableObject } from "cloudflare:workers";
import { ContainerHarness, claudeCode, echoAgent, type ContainerAgent } from "agents/harness/container";
import { Lifecycle, LifecycleCapability, type LifecycleJobContext, type LifecycleJobOutcome } from "agents/lifecycle";
import { checkGate } from "../runtime/gate";
import { gatewayConfigured, gatewayConnection } from "../runtime/gateway";
import { CLAUDE_CODE_VERSION, DOCUMENT_SETUP, setupFor, JUDGE_CONVENTIONS, LEAN_DISALLOWED_TOOLS, RUN_CONVENTIONS } from "../runtime/setup";
import { estimateCostUsd, guardDecision, hasPrice } from "../runtime/pricing";
import { classifyOutcome, guardPlan, isTerminal, paidStartRefusal, settlementFor, type RunOutcome } from "../runtime/lifecycle";
import { parseDeadlineMs } from "../runtime/budget-config";
import type { AdmittedSettings } from "../studio/api";
import { settingsMismatch, writerSettings, type WriterRole } from "../runtime/writer-settings";
import { caseInputPrefix, type CaseFile, type CaseState, type DocRole as Role } from "../studio/ledger-core";
import { executionPolicy, workerVersion } from "../runtime/execution-policy";
import { roundtripArgs } from "../runtime/startup";
import { checkAgentImage, imageObservation, imageRoleOf, prebuiltImages } from "../runtime/agent-image";
import { collect, dirs, probeToolchain, readFile, readSessionTrace, readStartup, readSessionUsage, safeName, sha256Hex, stageRun, writeFile, type StageFile } from "../runtime/workspace";
import { TASK_SKILLS } from "../tasks/skills";
import ROUNDTRIP_PY from "../runtime/roundtrip.py";
import DIAG_SKILLS_PY from "../runtime/diag-skills.py";
import DIAG_CAPTURE_PY from "../runtime/diag-capture.py";
import DIAG_RENDER_PY from "../runtime/diag-render.py";
import DIAG_ISOLATION_PY from "../runtime/diag-isolation.py";
import VERIFY_DOCX_PY from "../runtime/verify-docx.py";
import type { ArtifactRecord, RunRecord, TaskRequest } from "../tasks/types";
import { verificationPlan, type OutputPlan } from "../studio/output-binding";
import { simulatedClosure, simulatedFindings } from "../studio/findings";
import { authorizeProducedArtifact, documentProductionEnabled, ThinkProductionRun, WRITER_INPUT_BYTES, WRITER_INPUT_FILES } from "../studio/document-production";
import READ_ORIGINAL from "../runtime/read-original.py";
import READER_LAUNCH from "../runtime/reader-launch.py";
import READER_REQUIREMENTS from "../runtime/reader-requirements.txt";
import READER_SYSTEM from "../runtime/reader-system.txt";
import { ORIGINAL_FILE_BYTES, ORIGINAL_INIT_MS, ORIGINAL_OUTPUT_BYTES, ORIGINAL_PROCESS_MS, ORIGINAL_READS_PER_TURN, originalKind, readerSelection, Reading, ReadDocumentInput, type DocumentReadRequest, type DocumentReadResult, type TurnReadOutcome } from "../runtime/document-reader";
import { originalsEnabled, workspaceProfile, workspaceProfileReady } from "../runtime/think-accounting";
import { ORIGINAL_PREFLIGHT_FIXTURES, ORIGINAL_PREFLIGHT_NAME, originalPreflightCaseId, type OriginalPreflightRecord } from "../runtime/original-reader-preflight";
/** Closure-review context staged with its own role: never a source and never under review. */
const CLOSURE_CONTEXT = /^(owner decisions|version before revision|reviser.s claimed changes)/;

// ContainerEgress adds credentials outside the container; it must be exported from the main module (src/index.ts).

const MAX_INPUT_BYTES = WRITER_INPUT_BYTES;
const MAX_INPUT_FILES = WRITER_INPUT_FILES;
const POLL_MS = 500; // staging wait: short so the running-state timestamp is close to the truth
const STAGE_DEADLINE_MS = 20 * 60 * 1000;
/** Bounds on calls that can block on the container or harness, so they cannot keep the deadline or a cancellation from being handled. Mutable for tests only. */
/** A registry image reference pinned to its content digest. */
const PINNED_IMAGE = /@sha256:[0-9a-f]{64}$/;
export const LIFECYCLE_TIMING = { withdrawMs: 5_000, harnessCallMs: 10_000, submitWaitMs: 30_000, authorizationMs: 5_000, releaseMs: 60_000 };
/** N-01: consecutive guard passes whose Product authorization could not be established before a running Writer is cancelled (fail closed). */
export const AUTH_UNANSWERED_LIMIT = 4;
/** Resolves with the promise's value, or "timeout" after `ms`. The underlying call is not cancelled; its late result is ignored. */
const within = <T,>(p: Promise<T>, ms: number): Promise<T | "timeout"> => Promise.race([p, new Promise<"timeout">((r) => setTimeout(() => r("timeout"), ms))]);

// EXPERIMENT (agents@0.34.1, relies on harness internals): a run DO may start from the setup snapshot of a "template" DO
// instead of re-running setup. The harness keeps the snapshot record in the object's own storage under this key; the record is
// only honoured when its key (hash of image, setup steps and daemon) matches, so a stale template silently falls back to full
// setup. Only this record is ever copied: never the workspace snapshot, and the template DO is never staged with run data.
const SNAPSHOT_KEY = "container-harness:snapshot";
const WORKSPACE_KEY = "container-harness:workspace";
const TEMPLATE_NAME = "template-setup";
const GUARD_TICK_MS = 15_000;
const FORCE_STOP_GRACE_MS = 5 * 60_000; // abort requested this long ago and the run is still not terminal: stop the container (cancellation is a request, not a guarantee)
const LEDGER_MAX_ATTEMPTS = 240; // ~1 h of 15 s retries, then the undelivered settlement is reported as failed instead of re-arming forever
const GUARD_GRACE_MS = 90_000; // no readable usage this long after staging = fail closed (a paid run without cost protection stops)
const roleOf = (name: string | undefined): Role => (name?.startsWith("judge-") ? "judge" : name?.startsWith("rev-") ? "revision" : "writer");

/**
 * Durable server-side spending guard. A Lifecycle capability with its own job: it is independent of browser polling, survives
 * object eviction (the alarm wakes the object), and also re-enters staging/collection. It never touches the harness's own alarm jobs.
 */
class BudgetGuard extends LifecycleCapability {
  constructor(private readonly tick: () => Promise<number | undefined>) {
    super("mira-budget-guard");
  }
  async cancel(): Promise<void> {
    await this.lifecycle.jobs.cancel("budget-guard");
  }
  async arm(at: number): Promise<void> {
    await this.lifecycle.jobs.push({ id: "budget-guard", fn: "tick", time: at, singleflight: true, hungTimeoutSeconds: 60 });
  }
  async onJob(_ctx: LifecycleJobContext): Promise<LifecycleJobOutcome | void> {
    const next = await this.tick();
    return next ? { rescheduleAt: next } : undefined;
  }
}

type LedgerIntent = { label: string; costUsd: number | null; started: boolean; uncertain: boolean; note?: string; attempts: number };
type SnapshotRecord = { key: string; snapshot: { id: string }; usedAt?: number };
const MARKER_PATH = "/opt/mira-setup-id"; // written by the last setup step with a fresh uuid: proves WHICH setup a container came from
const READER_DIR = "/opt/mira-reader";
const READER_INPUTS = `${READER_DIR}/inputs`;
const READER_COMMAND = ["/usr/bin/setpriv", "--reuid=10001", "--regid=10001", "--clear-groups",
  "--inh-caps=-all", "--ambient-caps=-all", "--bounding-set=-all", "--no-new-privs",
  `${READER_DIR}/venv/bin/python`, "-I", "-X", "utf8", `${READER_DIR}/reader-launch.py`];
const PREFLIGHT_RECORD = "reader:preflight";
const TEMPLATE_FAILURES_TO_INVALIDATE = 2; // one transient start failure must not drop a good template
type TemplateBuild = { built: boolean; joined: boolean; ms: number; record: SnapshotRecord | null; marker: string | null };
const TEMPLATE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // platform snapshots expire 30 days after their last restore; rebuild weekly

/**
 * Document Agent: one Durable Object (and so one container) per run. The native Claude Code loop runs in the
 * container; this object owns the durable record, stages inputs, and retrieves artifacts. Files cross the
 * boundary only through ctx.container.exec() (binary streams); no storage credential enters the container.
 */
/** Set immediately before a selection's first side effect; errors before it are refusals, errors after it are executed failures. */
type ExecutionBoundary = { started: boolean };

/** Operational provenance for a run: which Worker version admitted it and under which execution configuration (no secrets). */
function runDeployment(env: Env): NonNullable<RunRecord["deployment"]> {
  const meta = workerVersion(env);
  return { workerVersionId: meta.id, workerVersionTag: meta.tag, executionPolicy: executionPolicy(env),
    paidExecution: env.MIRA_PAID_EXECUTION === "true", thinkEnabled: env.MIRA_THINK_ENABLED === "true", agentImages: env.MIRA_AGENT_IMAGES ?? null,
    toolProfile: env.MIRA_TOOL_PROFILE ?? null, seedSetup: env.MIRA_SEED_SETUP === "true", billingRoute: billingRoute(env), recordedAt: "run_start" };
}
/**
 * The model billing route the run was configured with (plan §10, matrix H). Configuration, not attestation: with a gateway and no BYOK
 * alias, the gateway uses a stored provider key when one exists and otherwise Unified Billing if the account allows it; which one applied
 * to a request is not observable here.
 */
export function billingRoute(env: Env): NonNullable<RunRecord["deployment"]>["billingRoute"] {
  if (env.MIRA_RUNTIME !== "claude") return "none_echo";
  if (!gatewayConfigured(env)) return env.ANTHROPIC_API_KEY ? "direct_api_key" : "unconfigured";
  return env.MIRA_BYOK_ALIAS ? "ai_gateway_byok_alias" : "ai_gateway_stored_key_or_unified_billing";
}
/** PF-02: the only keys a direct (operator) task may stage: objects written by the operator upload route (PUT /api/files). */
export const OPERATOR_INPUT_KEY = /^inputs\/[0-9a-f-]{36}\/[^/]+$/;
/**
 * PF-02: where a run's inputs may come from, decided from the run's own case record (never from the request). A direct task: the operator
 * upload namespace only. A Studio case: its own `studio/<caseId>/` objects and artifacts of runs of the same case. A product case: exactly
 * its registered source versions, its own request objects and artifacts of runs of the same case. Fails closed when the case cannot be read.
 */
export async function inputBoundary(env: Env, caseId: string | undefined): Promise<{ ok: true; allows: (key: string) => boolean; tenant: CaseState["tenant"] | null; registered?: CaseState["files"] } | { ok: false; reason: string }> {
  if (!caseId) return { ok: true, tenant: null, allows: (key) => OPERATOR_INPUT_KEY.test(key) };
  let c: CaseState;
  try { c = await env.CaseLedger.getByName(caseId).view(); } catch { return { ok: false, reason: "the run's case could not be established" }; }
  if (c.id !== caseId) return { ok: false, reason: "the run's case could not be established" };
  const runOf = (key: string) => { const m = /^runs\/([^/]+)\/artifacts\//.exec(key); return !!m && c.runs.some((r) => r.runId === m[1]); };
  const registered = new Set(c.files.map((f) => f.key));
  if (c.tenant) return { ok: true, tenant: c.tenant, registered: c.files, allows: (key) => registered.has(key) || key.startsWith(`studio/${caseId}/work/requests/`) || runOf(key) };
  // A Studio case: its registered files, its own storage prefix, and artifacts of its own runs. Never a product registry key.
  return { ok: true, tenant: null, allows: (key) => !key.startsWith("org/") && (registered.has(key) || (key.startsWith(`studio/${caseId}/`) && !key.includes("..")) || runOf(key)) };
}

/**
 * Container sizes (2026-12-11, from observed company-test peaks): Writer, Judge and revision runs peaked at 1.09 GiB and under 30% of 2 vCPU;
 * the Reader at 82 MiB. Memory is billed as provisioned and CPU only as used, so memory is cut to about 3x the observed peak and both vCPUs stay.
 */
export const AGENT_INSTANCE = { vcpu: 2, memoryMib: 3072, diskMb: 8000 } as const;
export const READER_INSTANCE = { vcpu: 2, memoryMib: 2048, diskMb: 4000 } as const;

export class DocumentAgent extends DurableObject<Env> {
  readonly harness = new ContainerHarness({
    container: containerOf(this.ctx),
    agent: this.#agent(),
    egress: this.ctx.exports.ContainerEgress,
    instance: AGENT_INSTANCE,
    // Keep the container up long enough to collect artifacts after the run: edits after the last snapshot can be lost.
    idleTimeoutMs: 30 * 60 * 1000,
    startTimeoutMs: 20 * 60 * 1000, // first start installs the toolchain
    onContainerLost: "fail" // never silently re-run a paid turn
  });
  readonly guard = new BudgetGuard(() => this.#guardTick());
  readonly lifecycle = Lifecycle.install(this).use(this.harness).use(this.guard);
  #inflight: Promise<void> | null = null;
  #building: Promise<Omit<TemplateBuild, "joined">> | null = null;
  #readingOriginal = false;

  #agent(): ContainerAgent {
    if (this.env.MIRA_RUNTIME !== "claude" || this.ctx.id.name === TEMPLATE_NAME) {
      // Echo adapter (no model, no egress, no credentials) on the SAME image/setup steps as the Claude path (incl. the Claude Code
      // install step), so a free test exercises the real environment and shares its setup-snapshot key (the key covers image, steps
      // and daemon, not the adapter). The dummy key is never used: only `.image` is taken from this preset.
      return { ...echoAgent(), image: this.#prebuiltImage() ?? claudeCode({ apiKey: "unused-echo", setup: setupFor(roleOf(this.ctx.id.name)) }).image };
    }
    const role = roleOf(this.ctx.id.name);
    // PF-08: the same derivation the execution contract states and start() compares (runtime/writer-settings.ts).
    const eff = writerSettings(this.env, role as WriterRole);
    const maxTurns = eff.maxTurns!;
    const model = eff.model!;
    const gw = gatewayConfigured(this.env) ? gatewayConnection(this.env, { role: role === "writer" ? "document" : role, runId: this.ctx.id.name }) : null;
    const agent = claudeCode({
      // Gateway BYOK: no apiKey (the stored provider key is used; the CLI's placeholder is stripped at egress).
      // Direct key only when no gateway is configured. start() refuses a paid run without credentials.
      ...(gw ? { baseUrl: gw.baseUrl, headers: gw.headers } : { apiKey: this.env.ANTHROPIC_API_KEY ?? "unset" }),
      model,
      maxTurns, // enforced by the CLI per run
      appendSystemPrompt: role === "judge" ? JUDGE_CONVENTIONS : RUN_CONVENTIONS,
      // Lean profile (opt-in): also drop orchestration tools a document run never uses (measured -19.9k fixed-context tokens).
      disallowedTools: eff.disallowedTools!,
      version: CLAUDE_CODE_VERSION,
      setup: setupFor(role)
    });
    // No client-side retry storms: Claude Code's own API retries off (checked: CLAUDE_CODE_MAX_RETRIES in 2.1.289).
    return { ...agent, image: this.#prebuiltImage() ?? agent.image, env: { ...agent.env, CLAUDE_CODE_MAX_RETRIES: "0" } };
  }

  /** The role's prebuilt image (SDK custom image), when prebuilt images are on and one is configured. start() refuses a run when they are on
   *  and the image or its Skills digest is missing or stale, so the managed runtime setup is never a silent fallback for a run. */
  #prebuiltImage(): { kind: "custom"; image: string } | null {
    if (!prebuiltImages(this.env) || this.ctx.id.name === TEMPLATE_NAME) return null;
    const image = this.ctx.container?.images?.[imageRoleOf(roleOf(this.ctx.id.name))];
    return image ? { kind: "custom", image } : null;
  }

  /** PF-08: the Writer image this deployment's harness would run (digest-pinned reference), or null. Read-only; bound into the Product contract. */
  async writerImage(): Promise<string | null> {
    return this.#prebuiltImage()?.image ?? null;
  }

  /** Internal capability. The named object and its container belong to one already-booked Think turn. */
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

  /**
   * Think's entry for one booked selection, classified by one rule: a selection is executed once it crosses the execution boundary
   * (see #readScopedOriginal). An error before the boundary, from any admission or authorization stage, returns `executed: false`
   * with the reason; anything after it, including a failure, returns `executed: true` with the reader's own closure state.
   */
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

  /**
   * G3/G4: a user's own request to see the excerpt behind one citation. A one-shot reader object (`evidence-<uuid>`) re-reads the cited
   * selection from the pinned registry version under that user's own authorization: it never touches a turn's reader, its booking, its
   * read allowance or any model call, and it reopens no execution contract. Authorization is the user's view of the version (as for
   * opening the document) plus access to the conversation the citation belongs to, checked before the reader starts and at each later
   * step through #readScopedOriginal's recheck. The reader is stopped when the selection ends.
   */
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

  // ---- RPC (called from the authenticated Worker) -------------------------------------------------

  /** Accept a direct task. Returns quickly; staging, execution and collection continue asynchronously. */
  /**
   * Studio entry point (called only by the Studio API, never with browser-supplied options): role comes from the object name, echo
   * runs are simulated server-side, and the run carries its case, parent and the spend limit reserved in the case ledger.
   */
  async startStudio(runId: string, req: TaskRequest, s: { caseId: string; limitUsd: number; parentRunId?: string; admitted?: AdmittedSettings }): Promise<RunRecord> {
    return this.start(runId, req, { simulateOutput: this.env.MIRA_RUNTIME !== "claude", studio: s });
  }

  /**
   * CV-02: an irrevocable withdrawal of this run id's dispatch authority, for operator recovery of a reservation whose run has no record.
   * A reservation is committed before its agent record is written, so an absent record does not prove the run cannot start. Withdrawing
   * here (one Durable Object per run id; the check and the write are one storage step) makes every later or concurrent start() of this run
   * id refuse before anything is staged or submitted. Returns "withdrawn" (no record existed; none can be created to execute), "terminal"
   * (the run ended) or "active" (the run exists and has not ended: not reconcilable now).
   */
  async withdrawDispatch(bind: { caseId: string; runId: string }): Promise<{ state: "withdrawn" | "terminal" | "active" | "mismatch" }> {
    // N-02: bound to the authoritative case and run. The caller has already validated the booking (that case's ledger holds this run as an
    // unresolved Writer entry and the recovery input is valid); here the object and any record must be that run of that case, or nothing
    // is written.
    if (this.ctx.id.name !== bind.runId) return { state: "mismatch" };
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (rec) return rec.caseId !== bind.caseId ? { state: "mismatch" } : { state: isTerminal(rec) ? "terminal" : "active" };
    if (await this.ctx.storage.get("stage")) return { state: "active" }; // committed to dispatch: its record follows in the same step
    await this.ctx.storage.put("dispatch:withdrawn", { at: Date.now(), caseId: bind.caseId });
    return { state: "withdrawn" };
  }

  async start(runId: string, req: TaskRequest, opts: { simulateOutput?: boolean; seedBogus?: boolean; studio?: { caseId: string; limitUsd: number; parentRunId?: string; admitted?: AdmittedSettings } } = {}): Promise<RunRecord> {
    const existing = await this.ctx.storage.get<RunRecord>("run");
    if (existing) return existing; // idempotent per run id
    const withdrawn = "dispatch authority was withdrawn by operator recovery (CV-02); this run never starts";
    const gate = checkGate(this.env);
    const rec: RunRecord = {
      runId, task: req.task, runtime: gate.ok ? gate.runtime : this.env.MIRA_RUNTIME === "claude" ? "claude" : "echo",
      model: this.env.MIRA_RUNTIME === "claude" ? this.env.MIRA_MODEL || "claude-sonnet-5-5" : null,
      status: "staging", execution: { status: "pending" }, artifactsAvailable: false,
      draftQuality: "not_assessed", submissionReadiness: "not_assessed", inputs: [], artifacts: [],
      usage: { live: null, sessionLog: null }, toolCalls: 0,
      timings: { createdAt: Date.now() }, judge: null,
      deployment: runDeployment(this.env),
      ...(opts.studio ? { role: roleOf(this.ctx.id.name), caseId: opts.studio.caseId, limitUsd: opts.studio.limitUsd, ...(opts.studio.parentRunId ? { parentRunId: opts.studio.parentRunId } : {}) } : {}),
      ...(opts.studio?.admitted ? { deadlineMs: opts.studio.admitted.deadlineMs } : {})
    };
    if (await this.ctx.storage.get("dispatch:withdrawn")) return this.#refuse(rec, withdrawn);
    if (rec.runtime === "claude") {
      const m = roleOf(this.ctx.id.name) === "judge" ? this.env.MIRA_JUDGE_MODEL || this.env.MIRA_MODEL || "claude-sonnet-5-5" : this.env.MIRA_MODEL || "claude-sonnet-5-5";
      rec.model = m;
      if (!hasPrice(m)) return this.#refuse(rec, `no price known for model ${m}: paid execution refused (no cost protection possible)`);
    }
    if (!gate.ok) return this.#refuse(rec, gate.reason);
    // PF-08: a product start runs only with the settings the user confirmed (runtime and model); a configuration that changed between the
    // confirmation and this start is refused instead of silently substituted. The deadline is the admitted one (rec.deadlineMs).
    const admitted = opts.studio?.admitted;
    if (admitted) {
      // Every material setting (runtime, model, turn cap, tool profile and disallowed tools, image mode) and the reservation must be what
      // the user approved; nothing is silently substituted from this deployment's configuration.
      const differs = settingsMismatch(admitted, writerSettings(this.env, roleOf(this.ctx.id.name) as WriterRole));
      if (admitted.runtime !== rec.runtime || admitted.model !== rec.model) differs.push("runtime/model");
      if (admitted.reservationUsd !== undefined && Math.abs(admitted.reservationUsd - opts.studio!.limitUsd) > 1e-9) differs.push("reservation");
      if (admitted.image !== undefined && admitted.image !== (this.#prebuiltImage()?.image ?? null)) differs.push("image");
      if (differs.length) return this.#refuse(rec, `the effective execution settings differ from the confirmed execution contract (${[...new Set(differs)].join(", ")})`);
      rec.admitted = admitted;
    }
    // Every paid execution is accounted: it needs a case budget reservation (Studio runs). Administrative routes get no implicit bypass.
    const unaccounted = paidStartRefusal(rec.runtime, opts.studio);
    if (unaccounted) return this.#refuse(rec, unaccounted);
    if (opts.simulateOutput && gate.runtime !== "echo") throw new Error("simulateOutput is only allowed with the echo runtime");
    if (opts.seedBogus && gate.runtime !== "echo") throw new Error("seedBogus is only allowed with the echo runtime");
    if (!TASK_SKILLS[req.task]) return this.#refuse(rec, `unknown task ${req.task}`);
    // Prebuilt images: the configured image and its declared task Skills must match the code before any container or model work.
    const img = await checkAgentImage(this.env, this.ctx.container?.images, roleOf(this.ctx.id.name));
    if (!img.ok) return this.#refuse(rec, img.reason);
    if (img.image) rec.agentImage = { expected: { image: img.image, skillsSha256: img.skillsSha256, role: imageRoleOf(roleOf(this.ctx.id.name)) } };
    if (req.inputs.length === 0 || req.inputs.length > MAX_INPUT_FILES) {
      return this.#refuse(rec, "input file count out of range");
    }
    // PF-02: inputs only from the run's own authorized storage boundary, decided here (not only by the route) before any byte is read.
    const scope = await inputBoundary(this.env, opts.studio?.caseId);
    if (!scope.ok) return this.#refuse(rec, scope.reason);
    const outside = req.inputs.find((i) => !scope.allows(i.key));
    if (outside) return this.#refuse(rec, opts.studio ? "an input is outside this case's storage boundary" : "a direct task input must be an operator upload (inputs/<id>/<name>)");
    // Product sources are immutable registry versions: their size and digest come from the case's registry entries, so admission reads none
    // of their bytes (staging reads and verifies each one, re-authorized per read). Only other inputs (the case's own request files) are read here.
    const registry = new Map((scope.registered ?? []).map((f) => [f.key, f]));
    if (scope.tenant) {
      const { orgId, projectId, userId, conversationId } = scope.tenant;
      rec.tenant = { orgId, projectId, userId, conversationId };
      // A paid Product run executes only the digest-pinned prebuilt image bound at confirmation (PF-08).
      if (rec.runtime === "claude" && !PINNED_IMAGE.test(admitted?.image ?? "")) return this.#refuse(rec, "a paid Product run requires the digest-pinned prebuilt Writer image bound at confirmation");
    }
    let total = 0;
    for (const i of req.inputs) {
      safeName(i.name);
      const reg = scope.tenant ? registry.get(i.key) : undefined;
      if (reg) {
        total += reg.size;
        if (total > MAX_INPUT_BYTES) return this.#refuse(rec, "inputs too large");
        if (i.expectedSha256 && reg.sha256 !== i.expectedSha256) return this.#refuse(rec, "approved input digest mismatch");
        rec.inputs.push({ name: i.name, size: reg.size, sha256: reg.sha256, ...(i.role !== undefined ? { role: i.role } : {}) });
        continue;
      }
      const obj = await this.env.MIRA_FILES.get(i.key);
      if (!obj) return this.#refuse(rec, `input not found: ${i.key}`);
      const bytes = new Uint8Array(await obj.arrayBuffer());
      total += bytes.length;
      if (total > MAX_INPUT_BYTES) return this.#refuse(rec, "inputs too large");
      const sha256 = await sha256Hex(bytes);
      if (i.expectedSha256 && sha256 !== i.expectedSha256) return this.#refuse(rec, "approved input digest mismatch");
      rec.inputs.push({ name: i.name, size: bytes.length, sha256, ...(i.role !== undefined ? { role: i.role } : {}) });
    }
    // PF-03: the dispatch authorization of a Product run, after every read above and immediately before the dispatch commits (no other await).
    if (rec.tenant) {
      const refused = await this.#tenantAccess("writer.admit", rec.tenant, opts.studio!.caseId, req.inputs.map((i) => i.key), false, admitted?.execGen);
      if (refused) return this.#refuse(rec, refused);
    }
    // CV-02: the last check before this start commits to dispatch; the check and the write below are one storage step (no other await).
    if (await this.ctx.storage.get("dispatch:withdrawn")) return this.#refuse(rec, withdrawn);
    await this.ctx.storage.put("stage", { files: req.inputs.map((i) => ({ name: i.name, key: i.key })), brief: brief(runId, req, rec.inputs), simulate: !!opts.simulateOutput, roles: Object.fromEntries(req.inputs.map((i) => [i.name, i.role ?? ""])),
      ...(req.outputs ? { outputs: req.outputs } : {}) });
    rec.timings.submittedAt = Date.now();
    await this.#save(rec);
    const seeded = await this.#seedFromTemplate(!!opts.seedBogus);
    // Conditional dispatch claim: a cancellation (or any end) recorded since the commit wins; the prompt is never submitted and the stored
    // record is never overwritten. The cancellation path settles it (the guard drives it); the check and the write are one storage step.
    const current = await this.ctx.storage.get<RunRecord>("run");
    if (!current || isTerminal(current) || await this.ctx.storage.get("abortRequested")) {
      if (current && !isTerminal(current)) await this.guard.arm(Date.now() + GUARD_TICK_MS);
      return current ?? rec;
    }
    const armed = await this.#save({ ...rec, timings: { ...rec.timings, seeded, harnessSubmitAt: Date.now() } });
    // submit() may wait on the container: do not let it hold the start (and with it the guard and the staging loop) indefinitely. After
    // submitWaitMs the run proceeds as accepted (record, guard and loop; the deadline is absolute) and a late result is still handled.
    const submitting = this.harness.submit(prompt(runId, req.task, roleOf(this.ctx.id.name)), { operationId: runId });
    const submitted = await within(submitting.then(() => "ok" as const), LIFECYCLE_TIMING.submitWaitMs).catch((e) => ({ failed: e as Error }));
    if (submitted === "timeout") {
      void submitting.catch((e) => this.#lateSubmitFailure(runId, armed, e));
      await this.guard.arm(Date.now() + GUARD_TICK_MS);
      this.ctx.waitUntil(this.#drive());
      return armed;
    }
    try {
      if (typeof submitted === "object") throw submitted.failed;
      const late = await this.ctx.storage.get<RunRecord>("run");
      if (late && isTerminal(late)) { await this.#withdrawQueued(runId); return late; } // cancelled while the submit was pending: make sure its prompt cannot run
      await this.guard.arm(Date.now() + GUARD_TICK_MS);
    } catch (e) {
      // After this point a model process may exist and the guard may not be armed: stop it, and account for it as UNCERTAIN spend.
      await this.harness.abort({ operationId: runId }).catch(() => undefined);
      const ended = await this.ctx.storage.get<RunRecord>("run");
      if (ended && isTerminal(ended)) { await this.#withdrawQueued(runId); return ended; } // cancelled while the submit was pending: already ended and accounted once
      await this.#finish(ended ?? armed, { outcome: "failed", label: "start_failed_after_submit", patch: { status: "failed", execution: { status: "unanswered", reason: `start failed after submission: ${(e as Error).message.slice(0, 160)}` } } });
      throw e;
    }
    this.ctx.waitUntil(this.#drive());
    return armed;
  }

  /** A submit that was still pending when start() returned has now failed. Same accounting as a failed start; a run that already ended (cancelled, deadline) is left alone. */
  async #lateSubmitFailure(runId: string, armed: RunRecord, e: unknown): Promise<void> {
    await within(this.harness.abort({ operationId: runId }).catch(() => undefined), LIFECYCLE_TIMING.withdrawMs);
    const ended = await this.ctx.storage.get<RunRecord>("run");
    if (ended && isTerminal(ended)) return;
    await this.#finish(ended ?? armed, { outcome: "failed", label: "start_failed_after_submit", patch: { status: "failed", execution: { status: "unanswered", reason: `start failed after submission: ${(e as Error).message.slice(0, 160)}` } } });
  }

  /** Current record. Also nudges the run forward, so polling keeps staging and collection alive. */
  async status(): Promise<RunRecord | null> {
    let rec = await this.ctx.storage.get<RunRecord>("run");
    if (rec) rec = { ...rec, guard: (await this.ctx.storage.get<RunRecord["guard"]>("guard")) ?? { lastCostUsd: null, lastAt: null } };
    if (rec && !isTerminal(rec) && (rec.status === "staging" || rec.status === "running" || rec.status === "settled")) {
      this.ctx.waitUntil(this.#drive());
    }
    return rec ?? null;
  }

  // ---- setup-snapshot template (experimental, see SNAPSHOT_KEY) -------------------------------------

  /** Template DO only: the setup snapshot record and the setup marker of the container it came from, if built. */
  async templateSeed(): Promise<{ record: SnapshotRecord; marker: string | null } | null> {
    if (this.ctx.id.name !== TEMPLATE_NAME) throw new Error("not the template object");
    const record = await this.ctx.storage.get<SnapshotRecord>(SNAPSHOT_KEY);
    if (!record) return null;
    return { record, marker: (await this.ctx.storage.get<string>("template:marker")) ?? null };
  }

  /** Template DO only: everything an operator needs to judge the template (no secrets). */
  async templateState() {
    if (this.ctx.id.name !== TEMPLATE_NAME) throw new Error("not the template object");
    return {
      record: (await this.ctx.storage.get<SnapshotRecord>(SNAPSHOT_KEY)) ?? null,
      workspaceRecord: !!(await this.ctx.storage.get(WORKSPACE_KEY)),
      marker: (await this.ctx.storage.get<string>("template:marker")) ?? null,
      failures: (await this.ctx.storage.get<number>("template:failures")) ?? 0,
      building: !!this.#building,
      isolation: (await this.ctx.storage.get<string>("template:isolation")) ?? null
    };
  }

  /**
   * Template DO only: run setup once (echo adapter: no model, no credentials, no run data) and stop. A fresh, valid template is
   * returned as is. A missing, stale or invalidated one is rebuilt FROM SCRATCH: both the setup record and the workspace record are
   * dropped first, because the harness prefers a workspace snapshot on start and would otherwise skip setup. Concurrent calls
   * share one build.
   */
  async templateBuild(): Promise<TemplateBuild> {
    if (this.ctx.id.name !== TEMPLATE_NAME) throw new Error("not the template object");
    const joined = !!this.#building;
    this.#building ??= this.#doTemplateBuild().finally(() => {
      this.#building = null;
    });
    return { ...(await this.#building), joined };
  }

  async #doTemplateBuild(): Promise<Omit<TemplateBuild, "joined">> {
    const t0 = Date.now();
    const had = await this.ctx.storage.get<SnapshotRecord>(SNAPSHOT_KEY);
    if (had && Date.now() - (had.usedAt ?? 0) < TEMPLATE_MAX_AGE_MS) {
      return { built: false, ms: 0, record: had, marker: (await this.ctx.storage.get<string>("template:marker")) ?? null };
    }
    await this.harness.stop().catch(() => undefined);
    for (const k of [SNAPSHOT_KEY, WORKSPACE_KEY, "template:marker", "template:failures", "template:isolation"]) await this.ctx.storage.delete(k);
    const op = `template-build-${t0}`;
    await this.harness.submit("template build (echo, no model)", { operationId: op });
    await this.harness.session().wait(op);
    const c = this.ctx.container;
    let marker: string | null = null;
    if (c?.running) {
      marker = (await readText(c, ["cat", MARKER_PATH])).trim() || null;
      await this.ctx.storage.put("template:isolation", (await readText(c, ["python3", "-I", "-c", DIAG_ISOLATION_PY, "-"], "agent")).slice(0, 20000));
    }
    await this.harness.stop(); // saves its own (empty) workspace snapshot; that record is never copied
    const record = (await this.ctx.storage.get<SnapshotRecord>(SNAPSHOT_KEY)) ?? null;
    if (!record || !marker) throw new Error(`template build did not produce a usable snapshot (record=${!!record}, marker=${!!marker})`);
    await this.ctx.storage.put("template:marker", marker);
    return { built: true, ms: Date.now() - t0, record, marker };
  }

  /** Template DO only: a run reports that a seeded start failed. Invalidate only after repeated failures. Returns whether it did. */
  async templateReportFailure(): Promise<boolean> {
    if (this.ctx.id.name !== TEMPLATE_NAME) throw new Error("not the template object");
    const n = ((await this.ctx.storage.get<number>("template:failures")) ?? 0) + 1;
    await this.ctx.storage.put("template:failures", n);
    if (n < TEMPLATE_FAILURES_TO_INVALIDATE) return false;
    await this.#dropTemplate();
    return true;
  }

  /** Template DO only: a run verified it restored from the template. */
  async templateReportOk(): Promise<void> {
    if (this.ctx.id.name !== TEMPLATE_NAME) throw new Error("not the template object");
    if (((await this.ctx.storage.get<number>("template:failures")) ?? 0) > 0) await this.ctx.storage.put("template:failures", 0);
  }

  /** Both records go together: a surviving workspace record would make a rebuild skip setup (the harness prefers it). */
  async #dropTemplate() {
    for (const k of [SNAPSHOT_KEY, WORKSPACE_KEY, "template:marker"]) await this.ctx.storage.delete(k);
  }

  /** Echo-only TEST helper (template DO): "id" points the record at a snapshot that does not exist; "age" makes it look 8 days old. */
  async templateCorrupt(mode: "id" | "age"): Promise<void> {
    this.#echoOnly();
    if (this.ctx.id.name !== TEMPLATE_NAME) throw new Error("not the template object");
    const rec = await this.ctx.storage.get<SnapshotRecord>(SNAPSHOT_KEY);
    if (!rec) return;
    if (mode === "id") await this.ctx.storage.put(SNAPSHOT_KEY, { ...rec, snapshot: { id: "corrupted-for-test" } });
    else await this.ctx.storage.put(SNAPSHOT_KEY, { ...rec, usedAt: Date.now() - 8 * 24 * 60 * 60 * 1000 });
  }

  /** Template DO only: forget the template entirely so the next build re-runs setup (after changing setup steps or Skills). */
  async templateReset(): Promise<void> {
    if (this.ctx.id.name !== TEMPLATE_NAME) throw new Error("not the template object");
    await this.harness.stop().catch(() => undefined);
    await this.#dropTemplate();
    await this.ctx.storage.delete("template:failures");
  }

  /**
   * Copy the template's setup-snapshot record into this (fresh) run DO before its first prompt. Never throws. The return value says
   * what was ATTEMPTED; whether the harness really restored it is verified later from the setup marker (see #restoration).
   */
  async #seedFromTemplate(bogus: boolean): Promise<string> {
    if (this.env.MIRA_SEED_SETUP !== "true") return "off";
    if (this.ctx.id.name === TEMPLATE_NAME) return "template";
    if ((await this.ctx.storage.get(SNAPSHOT_KEY)) || (await this.ctx.storage.get(WORKSPACE_KEY))) return "own";
    try {
      const seed = await this.env.DocumentAgent.getByName(TEMPLATE_NAME).templateSeed();
      if (!seed) return "no-template";
      if (Date.now() - (seed.record.usedAt ?? 0) > TEMPLATE_MAX_AGE_MS) return "stale-template";
      await this.ctx.storage.put(SNAPSHOT_KEY, { key: seed.record.key, snapshot: { id: bogus ? "bogus-snapshot-id" : seed.record.snapshot.id }, usedAt: Date.now() });
      if (seed.marker) await this.ctx.storage.put("seedMarker", seed.marker);
      return bogus ? "bogus-attempted" : "attempted";
    } catch (e) {
      return `error: ${(e as Error).message.slice(0, 100)}`;
    }
  }

  /** What really happened at container start, from the setup marker inside the container. Unknown unless it can be read. */
  async #restoration(c: Container): Promise<string> {
    try {
      const want = await this.ctx.storage.get<string>("seedMarker");
      const got = (await readText(c, ["cat", MARKER_PATH])).trim();
      if (!got) return "unknown";
      if (!want) return "not-seeded";
      return got === want ? "restored-from-template" : "cold-setup";
    } catch {
      return "unknown";
    }
  }

  /**
   * One guard pass: a pure plan (runtime/lifecycle.ts guardPlan) executed here. The job ends only when the run is terminal AND its accounting
   * was delivered to the case ledger, so a finished run cannot leave the guard re-arming, and a failed ledger delivery is retried.
   */
  async #guardTick(): Promise<number | undefined> {
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (!rec) return undefined;
    const pending = await this.ctx.storage.get<LedgerIntent>("ledger:pending");
    const terminal = isTerminal(rec);
    const g = (await this.ctx.storage.get<NonNullable<RunRecord["guard"]>>("guard")) ?? { lastCostUsd: null, lastAt: null };
    let cost: number | null = null;
    if (!terminal && rec.runtime === "claude" && rec.limitUsd && rec.status === "running" && rec.timings.stagedAt && !g.abortReason) {
      const c = this.ctx.container;
      if (c?.running) {
        // N-01: bounded; a stalled sample counts as unavailable usage (guardPlan's existing policy) and never blocks time-based enforcement.
        const u = await within(readSessionUsage(c), LIFECYCLE_TIMING.harnessCallMs);
        if (u !== "timeout" && !("error" in u)) cost = estimateCostUsd(rec.model ?? "", { inputTokens: u.inputTokens, outputTokens: u.outputTokens, cacheReadTokens: u.cacheReadTokens, cacheCreationTokens: u.cacheCreationTokens });
      }
    }
    const now = Date.now();
    const plan = guardPlan({
      now, terminal, ledgerPending: !!pending, status: rec.status, runtime: rec.runtime, costUsd: cost, tickMs: GUARD_TICK_MS, graceMs: GUARD_GRACE_MS,
      deadlineMs: rec.deadlineMs ?? parseDeadlineMs(this.env.MIRA_RUN_DEADLINE_MIN), forceGraceMs: FORCE_STOP_GRACE_MS,
      ...(rec.limitUsd ? { limitUsd: rec.limitUsd } : {}), ...(rec.timings.stagedAt ? { stagedAt: rec.timings.stagedAt } : {}),
      ...(g.abortReason ? { abortReason: g.abortReason } : {}), ...(g.abortRequestedAt ? { abortRequestedAt: g.abortRequestedAt } : {}), ...(g.forcedStopAt ? { forcedStopAt: g.forcedStopAt } : {})
    });
    // Re-enter staging / execution / collection after an eviction (single-flight, detached from this bounded job).
    if (plan.redrive) this.ctx.waitUntil(this.#drive());
    // N-01: spending and deadline protection first, independent of any authorization lookup; guard state is MERGED into the stored state
    // (never written from this pass's snapshot), so a cancellation recorded meanwhile (abortReason, abortRequestedAt) is never erased.
    if (cost !== null) await this.#patchGuard({ lastCostUsd: cost, lastAt: now });
    if (plan.abort) await this.#guardAbort(rec.runId, plan.abort); // usage_unavailable / deadline / budget: stop rather than continue unprotected
    if (plan.forceStop) {
      await this.#patchGuard({ forcedStopAt: now });
      await within(this.harness.stop().catch(() => undefined), LIFECYCLE_TIMING.withdrawMs); // escalation; the container may still be in the middle of a provider request
    }
    // Then the Product authorization (bounded; see #enforceProductAuthorization).
    if (!terminal && rec.tenant && rec.caseId) await this.#enforceProductAuthorization(rec);
    let next = plan.next;
    if (plan.retryLedger && (await this.#deliverLedger()) && terminal) next = undefined; // delivered: nothing left for the guard to do
    // Observable for the deployed echo tests: proof that the job really stops ticking once the run is terminal and accounted.
    const meta = (await this.ctx.storage.get<{ ticks: number }>("guard:meta")) ?? { ticks: 0 };
    await this.ctx.storage.put("guard:meta", { ticks: meta.ticks + 1, lastTickAt: now, ...(next === undefined ? { endedAt: now } : {}) });
    return next;
  }

  /**
   * PF-03/PF-08: a product run's authorization, re-checked on every guard pass while the run is active ("writer.continue"). The
   * organization store holds the durable invalidation (a locked or deleted conversation, a removed membership or permission); a refusal
   * here persists the cancellation intent (abortRequested + authorization_revoked) and cancels through the run's own paths: a queued prompt
   * is withdrawn and settled at $0 once that is confirmed, a started run is aborted and settled from its measured usage. The check carries
   * the admitted execution generation (ADR-64) and is bounded (N-01): one unanswered check is retried on the next pass, AUTH_UNANSWERED_LIMIT
   * consecutive ones fail closed. Settlement and publication are unchanged: publication re-checks access itself.
   */
  async #enforceProductAuthorization(rec: RunRecord) {
    if (await this.ctx.storage.get("auth:revoked")) {
      if ((await this.#cancelBeforeStart()) === "not_applicable") await this.#guardAbort(rec.runId, "authorization_revoked");
      return;
    }
    const t = rec.tenant!;
    // N-01: the RPC is bounded. An unanswered check is not a verdict for one pass, but authorization that cannot be established for
    // AUTH_UNANSWERED_LIMIT consecutive passes fails closed (the run is cancelled as for a revocation).
    const access: Promise<{ ok: boolean; reason?: string } | null> = this.env.MiraOrganization.getByName(t.orgId).agentAccess(t.userId, t.conversationId,
      { purpose: "writer.continue", ...(rec.admitted?.execGen !== undefined ? { execGen: rec.admitted.execGen } : {}) }).then((x) => ({ ok: x.ok, ...("reason" in x ? { reason: x.reason } : {}) }), () => null);
    const r = await within(access, LIFECYCLE_TIMING.authorizationMs);
    let reason: string;
    if (r === "timeout" || r === null) {
      const n = ((await this.ctx.storage.get<number>("auth:unanswered")) ?? 0) + 1;
      await this.ctx.storage.put("auth:unanswered", n);
      if (n < AUTH_UNANSWERED_LIMIT) return;
      reason = "product authorization could not be established";
    } else if (r.ok) {
      if (await this.ctx.storage.get("auth:unanswered")) await this.ctx.storage.delete("auth:unanswered");
      return;
    } else reason = r.reason ?? "product authorization refused";
    await this.ctx.storage.put("auth:revoked", { at: Date.now(), reason: reason.slice(0, 200) });
    await this.ctx.storage.put("abortRequested", { at: Date.now(), reason: "authorization_revoked" });
    if ((await this.#cancelBeforeStart()) === "not_applicable") await this.#guardAbort(rec.runId, "authorization_revoked");
  }

  /** N-01: merge a patch into the STORED guard state (one storage step: read and write with no other await in between). */
  async #patchGuard(patch: Partial<NonNullable<RunRecord["guard"]>>): Promise<NonNullable<RunRecord["guard"]>> {
    const cur = (await this.ctx.storage.get<NonNullable<RunRecord["guard"]>>("guard")) ?? { lastCostUsd: null, lastAt: null };
    const next = { ...cur, ...patch };
    await this.ctx.storage.put("guard", next);
    return next;
  }

  /**
   * Requests the stop of a running execution. The FIRST abort reason and its time are kept (the force-stop escalation is measured from it);
   * a later reason never resets them. The harness call is bounded and its failure leaves the escalation state intact.
   */
  async #guardAbort(runId: string, reason: string) {
    const cur = (await this.ctx.storage.get<NonNullable<RunRecord["guard"]>>("guard")) ?? { lastCostUsd: null, lastAt: null };
    if (cur.abortReason) return;
    const now = Date.now();
    await this.ctx.storage.put("guard", { ...cur, lastAt: now, abortReason: reason, abortRequestedAt: now });
    await within(this.harness.abort({ operationId: runId }).catch(() => undefined), LIFECYCLE_TIMING.withdrawMs);
  }

  /** Test seam (echo only): run one guard evaluation with simulated usage, without a container. Same threshold logic as #guardTick. */
  async guardSimulate(model: string, usage: { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheCreationTokens: number } | null, msSinceStaged: number, limitUsd: number) {
    this.#echoOnly();
    const cost = usage ? estimateCostUsd(model, usage) : null;
    return { abort: guardDecision(cost, limitUsd, msSinceStaged, GUARD_GRACE_MS), cost };
  }

  /** Admin-only (via the case purge route): stop the container and erase this run's durable record and any pending guard job. */
  /** Operator container hygiene (metadata only): the run's state and whether its container is running. Never starts a container. */
  async containerState() {
    const rec = await this.ctx.storage.get<RunRecord>("run");
    const open = await within(this.harness.pending().catch(() => null), LIFECYCLE_TIMING.harnessCallMs).catch(() => null);
    return { containerRunning: !!this.ctx.container?.running, run: rec ? { status: rec.status, outcome: rec.outcome ?? null, terminal: isTerminal(rec),
      artifactsAvailable: rec.artifactsAvailable ?? null, caseId: rec.caseId ?? null, tenant: !!rec.tenant } : null,
      pendingOperations: Array.isArray(open) ? open.length : null };
  }
  /**
   * Operator container hygiene: stops (harness.stop: dispose, snapshot, destroy) the container of a run that is terminal with its artifacts
   * persisted. Records, artifacts and the run's storage are kept. Anything else is reported and left running for its own lifecycle.
   */
  async releaseIdle() {
    const before = await this.containerState();
    if (!before.containerRunning) return { ...before, released: false, reason: "no running container" };
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (rec && !isTerminal(rec)) return { ...before, released: false, reason: "the run is not terminal with its artifacts persisted" };
    await within(this.harness.stop().catch(() => undefined), LIFECYCLE_TIMING.releaseMs).catch(() => undefined);
    return { ...before, released: true, containerRunningAfter: !!this.ctx.container?.running };
  }

  async purge(): Promise<void> {
    await this.harness.stop().catch(() => undefined);
    await this.guard.cancel().catch(() => undefined);
    await this.ctx.storage.deleteAll();
  }

  /** Read-only: token usage so far, from Claude Code's session log in the running container (budget watchdog input). */
  async usageNow() {
    const c = this.ctx.container;
    if (!c?.running) return { running: false as const };
    return { running: true as const, usage: await readSessionUsage(c) };
  }

  /**
   * A Product user's cancellation: only in the authoritative cancellable state, `running` (inputs staged, the model executing). Preparation
   * (staging) and finalization (collection) are not user-cancellable; they end by themselves, or by the system's own cancellation
   * (revocation, deadline, budget), which is unchanged.
   */
  async userAbort(): Promise<{ aborted: boolean; state: string }> {
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (!rec || isTerminal(rec) || rec.status !== "running") return { aborted: false, state: !rec ? "unknown" : isTerminal(rec) ? "ended" : `not cancellable while ${rec.status}` };
    await this.ctx.storage.put("abortRequested", { at: Date.now() });
    const r = await within(this.harness.abort({ operationId: undefined }).catch(() => false), LIFECYCLE_TIMING.withdrawMs);
    return { aborted: r === true, state: "running" };
  }

  async abort(): Promise<boolean> {
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (rec && !isTerminal(rec)) await this.ctx.storage.put("abortRequested", { at: Date.now() }); // lets the end path tell an owner abort from a completed run
    if ((await this.#cancelBeforeStart()) !== "not_applicable") return true; // ended, or recorded and retried until the withdrawal is confirmed
    return this.harness.abort({ operationId: undefined });
  }

  /**
   * Owner cancellation of a run that has not started: the prompt is still queued (container not up, not ready, or not yet staged).
   * It ends the run here, at once, instead of waiting for the staging deadline: the queued prompt is withdrawn (a container that starts
   * later finds nothing to run), the reservation is settled at zero exactly once (the ledger keeps the first report), and the run is
   * terminal "aborted". Returns false, changing nothing, when the run is terminal, was never asked to stop, or has started: a prompt
   * delivered to the container (operation "running") or inputs already staged keep the running-execution path (harness abort, then collection).
   * The run is settled ONLY once the withdrawal is confirmed (the prompt is no longer an open operation of the harness). If the harness
   * does not confirm in time ("unconfirmed"), the run stays open and unsettled, with the abort request recorded: the staging loop and the
   * guard job retry, so a prompt that is still queued can never start after the reservation was settled.
   */
  #cancelBeforeStart(): Promise<"ended" | "unconfirmed" | "not_applicable"> {
    this.#cancelling ??= this.#cancelBeforeStartOnce().finally(() => { this.#cancelling = null; });
    return this.#cancelling;
  }

  async #cancelBeforeStartOnce(): Promise<"ended" | "unconfirmed" | "not_applicable"> {
    const startable = (r: RunRecord | undefined): r is RunRecord => !!r && !isTerminal(r) && r.status === "staging" && !r.timings.stagedAt;
    if (!startable(await this.ctx.storage.get<RunRecord>("run")) || !(await this.ctx.storage.get("abortRequested"))) return "not_applicable";
    const runId = this.ctx.id.name!;
    const listed = await within(this.harness.pending().catch(() => "timeout" as const), LIFECYCLE_TIMING.harnessCallMs);
    if (listed === "timeout") return "unconfirmed"; // cannot tell whether the prompt was delivered: never settle, the guard retries
    const op = listed.find((p) => p.operationId === runId);
    if (op?.status === "running") return "not_applicable"; // delivered to the container: the running path ends it
    // Withdraw the queued prompt so a late-starting container cannot run it, and confirm it. Never settle on an unconfirmed withdrawal.
    if (!(await this.#withdrawQueued(runId))) return "unconfirmed";
    // Only now (the prompt can no longer be delivered) is it safe to stop a container that did come up: stop() would restart one for a queued prompt.
    if (this.ctx.container?.running) await Promise.race([this.harness.stop().catch(() => undefined), new Promise((r) => setTimeout(r, LIFECYCLE_TIMING.withdrawMs))]);
    // Re-read after the last external wait: staging may have completed, or another path ended the run, in the meantime.
    const cur = await this.ctx.storage.get<RunRecord>("run");
    if (!startable(cur)) return "not_applicable";
    // A confirmed withdrawal does not by itself prove the prompt never ran: it may have been delivered after the first look and then
    // aborted while running, or sent to the container with its start not yet processed (both leave the open list and may leave no
    // transcript entry). Settle as never run only when non-delivery is established: no container was ever launched for this run.
    const delivery = await this.#deliveryEvidence(runId, cur);
    if (delivery === "unknown") return "unconfirmed"; // cannot tell: never settle, the guard retries
    if (delivery !== "not_delivered") return "not_applicable"; // it ran or may have: the running-execution path ends it with started, possibly uncertain, accounting
    await this.#finish(cur, { outcome: "aborted", label: "aborted_before_start", neverRan: true,
      patch: { status: "settled", execution: { status: "unanswered", reason: "aborted" }, timings: { ...cur.timings, settledAt: Date.now() } } });
    return "ended";
  }
  #cancelling: Promise<"ended" | "unconfirmed" | "not_applicable"> | null = null;

  /**
   * Whether this run's prompt could have reached the container. Called only after the withdrawal is confirmed.
   * - "delivered": the staging loop observed it running, or the transcript holds the operation's user message (appended when its start is processed).
   * - "possibly_delivered": no such evidence, but a container was launched for this run. Withdrawal settles the operation in the harness store
   *   at once, even when the prompt was already sent and the daemon has started it: its start is then never recorded, so an empty transcript
   *   proves nothing.
   * - "not_delivered": no container was ever launched for this run. The harness sends a prompt only over a link to a container it launched,
   *   and it persists the launch record (container-harness:runtime) before starting that container and never deletes it; one Durable Object
   *   per run. Its absence, read after the withdrawal settled the operation (settled operations are never sent), covers the whole history
   *   in one observation, so it does not depend on two "not running" observations of a container that could have started and stopped between them.
   * - "unknown": the harness did not answer.
   */
  async #deliveryEvidence(runId: string, rec: RunRecord): Promise<"delivered" | "possibly_delivered" | "not_delivered" | "unknown"> {
    if (rec.timings.runningObservedAt) return "delivered";
    const msgs = await within(this.harness.session().messages().catch(() => "timeout" as const), LIFECYCLE_TIMING.harnessCallMs);
    if (msgs === "timeout") return "unknown";
    if (msgs.some((m) => m.id === `${runId}:user` || (m.role === "user" && m.operationId === runId))) return "delivered";
    const box = await within(this.harness.container().catch(() => "timeout" as const), LIFECYCLE_TIMING.harnessCallMs);
    if (box === "timeout") return "unknown";
    return box.runtimeId ? "possibly_delivered" : "not_delivered";
  }

  /** Withdraw this run's queued prompt and confirm it: true only when the harness no longer lists it as an open operation. Bounded; never throws. */
  async #withdrawQueued(runId: string): Promise<boolean> {
    await within(this.harness.abort({ operationId: runId }).catch(() => undefined), LIFECYCLE_TIMING.withdrawMs);
    const left = await within(this.harness.pending().catch(() => "timeout" as const), LIFECYCLE_TIMING.withdrawMs);
    return Array.isArray(left) && !left.some((p) => p.operationId === runId);
  }

  // ---- internals -----------------------------------------------------------------------------------

  #drive(): Promise<void> {
    this.#inflight ??= this.#step().finally(() => { this.#inflight = null; });
    return this.#inflight;
  }

  async #step(): Promise<void> {
    let rec = await this.ctx.storage.get<RunRecord>("run");
    if (!rec || isTerminal(rec)) return;
    const runId = rec.runId;
    const session = this.harness.session();
    type Stage = { files: { name: string; key: string }[]; brief: string; simulate: boolean; roles?: Record<string, string>; outputs?: OutputPlan };
    const st = (await this.ctx.storage.get<Stage>("stage"))!;

    const stage = async (): Promise<string | null> => {
      try {
        const t0 = Date.now();
        if (rec!.agentImage) {
          // Evidence that this container runs the expected image with the expected task Skills; a mismatch stops before inputs are staged.
          const c = this.ctx.container!;
          const inspected = await within(c.inspect().catch(() => undefined), LIFECYCLE_TIMING.harnessCallMs);
          const read = await within(readText(c, ["cat", "/opt/mira-image.json"]).catch(() => null), LIFECYCLE_TIMING.harnessCallMs);
          // Timeout classification (plan §10): a timed-out inspection is neither an image mismatch nor "no container".
          if (inspected === "timeout" || read === "timeout") return `staging failed: timed out reading the container's ${inspected === "timeout" ? "image identity" : "image manifest"} (not a mismatch; the image and task Skills were not checked)`;
          const obs = imageObservation(rec!.agentImage.expected, inspected?.image, read);
          const observed = await this.#update((r) => ({ ...r, agentImage: { ...r.agentImage!, observed: obs } }));
          if (!observed) return null; // ended meanwhile: the caller sees the terminal record and stops
          rec = observed;
          if (obs.state === "unavailable") return "staging failed: no container was available to inspect, so the image and task Skills were not checked (not a digest mismatch)";
          if (!obs.ok) return `staging failed: the container's image or baked task Skills do not match the run (${obs.imageMatches ? "skills" : "image"})`;
        }
        // PF-08: the deployment that stages may differ from the one that admitted (eviction): its settings must still be the admitted ones.
        if (rec!.admitted) {
          const differs = settingsMismatch(rec!.admitted, writerSettings(this.env, roleOf(this.ctx.id.name) as WriterRole));
          if (differs.length) return `staging failed: the effective execution settings differ from the confirmed execution contract (${differs.join(", ")})`;
        }
        // PF-03: a product run is re-authorized before EACH source read (the first check is the audited one), and again after the last read.
        const t = rec!.tenant, keys = st.files.map((f) => f.key);
        const recheck = t ? async (i: number) => {
          const refused = await this.#tenantAccess("writer.stage", t, rec!.caseId!, keys, i === 0, rec!.admitted?.execGen);
          if (refused) throw new Error(refused);
        } : undefined;
        const files = await this.#getInputs(st.files.map((f) => f.name), rec!.inputs, new Map(st.files.map((f) => [f.name, f.key])), recheck);
        // PF-03: the R2 reads above are external I/O; authorization is decided again after them, immediately before the bytes cross into
        // the container. A revocation committed after this point is handled by the guard (writer.continue): the run is cancelled.
        if (rec!.tenant) {
          const refused = await this.#tenantAccess("writer.stage", rec!.tenant, rec!.caseId!, st.files.map((f) => f.key), false, rec!.admitted?.execGen);
          if (refused) return `staging failed: ${refused}`;
        }
        await stageRun(this.ctx.container!, runId, files, {}, st.brief); // task Skills are baked into the snapshot (setup.ts)
        if (rec!.tenant) {
          // PF-07: the actual staging of product sources (blinded versions) is recorded after it happened; without the record the run stops.
          const t = rec!.tenant;
          const sources = await this.#productSources(rec!.caseId!, st.files.map((f) => f.key));
          const recorded = await this.env.MiraOrganization.getByName(t.orgId).recordAgentUse(t.userId, t.conversationId, { purpose: "writer.stage", kind: "staged", sources })
            .then(() => true, () => false);
          if (!recorded) return "staging failed: the use of the product sources could not be recorded";
        }
        const staged = await this.#update((r) => ({ ...r, status: "running", timings: { ...r.timings, stagedAt: Date.now(), stageMs: Date.now() - t0 } }));
        if (staged) rec = staged; // null: ended meanwhile (the caller sees the terminal record and stops)
        return null;
      } catch (e) {
        return `staging failed: ${(e as Error).message}`;
      }
    };

    if (rec.status === "staging") {
      // Stage once the prompt has reached the daemon ("running"): the container is then final (setup and snapshot done).
      // A very fast adapter (echo) may settle first; that case is handled after the wait.
      const deadlineAt = (rec.timings.submittedAt ?? rec.timings.createdAt) + STAGE_DEADLINE_MS; // absolute, from the persisted submission time: polling, re-entry and eviction cannot move it
      let open = true;
      for (;;) {
        const now = await this.ctx.storage.get<RunRecord>("run");
        if (!now || isTerminal(now)) return; // ended meanwhile (owner cancellation): never continue a finished run
        if ((await this.#cancelBeforeStart()) !== "not_applicable") return; // honoured while waiting for the container or prompt; unconfirmed withdrawals are retried by the guard job
        const listed = await within(this.harness.pending().catch(() => "timeout" as const), LIFECYCLE_TIMING.harnessCallMs);
        if (listed !== "timeout") {
          const pending = listed.find((p) => p.operationId === runId);
          open = !!pending;
          if (pending?.status === "running") await this.#mark({ runningObservedAt: Date.now() });
          if (!pending || pending.status === "running") break;
        } // an unanswered harness call is not a verdict: fall through to the deadline check
        if (Date.now() > deadlineAt) {
          // Withdraw the queued prompt first, so a container that starts after this verdict cannot run it. Unconfirmed: stay open, retried.
          if (!(await this.#withdrawQueued(runId))) return;
          return void (await this.#fail("container did not start in time", null, { outcome: "not_started", neverRan: true }));
        }
        await new Promise((r) => setTimeout(r, POLL_MS));
      }
      if (open) {
        const err = await stage();
        const after = await this.ctx.storage.get<RunRecord>("run");
        if (!after || isTerminal(after)) return; // ended while staging: do not overwrite or continue it
        if (err) {
          await this.harness.abort({ operationId: runId });
          return void (await this.#fail(err, err, { outcome: "failed", neverRan: false }));
        }
        if (await this.ctx.storage.get("abortRequested")) await this.harness.abort({ operationId: runId }).catch(() => undefined); // asked to stop during staging
      }
    }

    // Live usage events (not replayed after an eviction): kept in memory, folded into the single save below.
    const live = { inputTokens: 0, outputTokens: 0, costUsd: 0, events: 0 };
    const stream = await session.events();
    stream.start((events) => {
      for (const e of events as readonly { type: string; inputTokens?: number; outputTokens?: number; costUsd?: number }[]) {
        if (e.type !== "usage") continue;
        live.inputTokens += e.inputTokens ?? 0;
        live.outputTokens += e.outputTokens ?? 0;
        live.costUsd += e.costUsd ?? 0;
        live.events++;
      }
    });
    let result;
    try {
      result = await session.wait(runId);
    } finally {
      await stream.stop();
    }
    { const ended = await this.ctx.storage.get<RunRecord>("run"); if (!ended || isTerminal(ended)) return; } // cancelled before start while waiting: already ended and accounted
    if (result.status === "unanswered" && result.reason === "container_unavailable" && (await this.ctx.storage.get<RunRecord>("run"))?.timings.seeded === "attempted") {
      // A seeded start failed. Count it; the template is dropped only after repeated failures. No automatic retry of this run.
      await this.env.DocumentAgent.getByName(TEMPLATE_NAME).templateReportFailure().catch(() => undefined);
    }
    const msgs = await session.messages();
    const toolCalls = msgs.reduce((n, m) => n + m.parts.filter((p) => p.type === "tool").length, 0);
    rec = (await this.ctx.storage.get<RunRecord>("run"))!;
    const c = this.ctx.container;
    const containerUp = !!c?.running;

    // An operation that settled before staging (echo): stage now, if the container is still up. Otherwise record why not.
    let stageError = rec.stageError;
    if (!rec.timings.stagedAt) {
      if (st.simulate && containerUp) stageError = (await stage()) ?? undefined;
      else stageError = "operation settled before inputs were staged";
    }
    const settledRec = await this.#update((r) => ({
      ...r, status: stageError && !r.timings.stagedAt && !stageError.startsWith("operation settled") ? "failed" : "settled", toolCalls, ...(stageError ? { stageError } : {}),
      execution: { status: result.status, ...(result.reason ? { reason: result.reason } : {}) },
      usage: { ...r.usage, live: live.events ? live : null },
      timings: { ...r.timings, settledAt: r.timings.settledAt ?? Date.now() }
    }));
    if (!settledRec) return; // ended by another path while staging: already accounted once
    rec = settledRec;
    const ownerAbort = !!(await this.ctx.storage.get("abortRequested"));
    const neverRan = result.reason === "container_unavailable";
    if (!containerUp || !c) {
      // The container is gone: what the agent did and spent is UNKNOWN. Never represented as completed.
      await this.#finish(rec, { outcome: "lost", label: "container_lost", neverRan, patch: { restoration: "unknown", collectError: "container stopped before artifacts were collected" } });
      return;
    }
    if (!rec.timings.stagedAt) { // nothing was staged: do not pretend to collect
      const log = rec.runtime === "claude" && !neverRan ? await readSessionUsage(c).catch(() => null) : null;
      await this.#finish(rec, { outcome: "not_started", label: "not_started", neverRan, ...(log ? { sessionLog: log } : {}) });
      return;
    }

    // Evidence for the free echo test and for Gate 1: is the document toolchain really there?
    const tp = Date.now();
    const toolchainProbe = await probeToolchain(c);
    const probeMs = Date.now() - tp;
    const startup = await readStartup(c); // S3 workflow (candidate 6): provisioning vs runtime installation vs readiness
    const restoration = await this.#restoration(c);
    if (restoration === "restored-from-template") await this.env.DocumentAgent.getByName(TEMPLATE_NAME).templateReportOk().catch(() => undefined);
    const sessionLog = await readSessionUsage(c); // durable, includes cache tokens when the CLI logged them
    const trace = this.env.MIRA_RUNTIME === "claude" ? await readSessionTrace(c, this.env.MIRA_FILES, runId) : null;

    // Simulated agent output (echo runtime only): a FIXED script does a real python-docx edit, LibreOffice PDF render and
    // Poppler PNG render inside the container (no model). Not arbitrary exec: the command is constant.
    let collectError: string | undefined;
    let echoScript: string | undefined;
    let scriptMs: number | undefined;
    if (st.simulate && this.env.MIRA_RUNTIME !== "claude") {
      const r = await this.#simulate(roleOf(this.ctx.id.name), runId, st.files.map((f) => f.name), st.roles ?? {}, st.outputs);
      echoScript = r.out; scriptMs = r.ms;
      if (r.error) collectError = r.error;
    }

    const tc = Date.now();
    // Collect from the real filesystem, before the idle snapshot/stop.
    const got = await collect(c, runId, this.env.MIRA_FILES);
    // Originals are collected and verified in R2 at this point. Previews and verification are optional extras: they run AFTER
    // collection, are timed separately, and can never turn a collected run into a failed one.
    const post = await this.#postprocess(c, runId, got.artifacts, st.roles ?? {}, st.files.map((f) => f.name), rec.parentRunId, st.outputs, rec.inputs);
    got.artifacts = post.artifacts;
    const deliverables = got.artifacts.filter((a) => a.kind === "deliverable");
    collectError = collectError ?? got.error ?? (deliverables.length === 0 ? "no deliverable files in output/" : undefined);
    const guardState = await this.ctx.storage.get<NonNullable<RunRecord["guard"]>>("guard");
    // Execution outcome and artifact availability are separate facts: only a run that ENDED successfully has usable artifacts.
    const outcome = classifyOutcome({
      exec: result.status, ...(result.reason ? { reason: result.reason } : {}), ...(guardState?.abortReason ? { guardAbort: guardState.abortReason } : {}), ownerAbort,
      staged: true, containerUp: true, deliverables: deliverables.length, allVerified: deliverables.every((a) => a.verifiedInR2 && a.signatureOk !== false), ...(collectError ? { collectError } : {})
    });
    const ok = outcome === "succeeded";
    const costUsd = this.#costOf(rec, sessionLog);
    await this.#finish(rec, {
      outcome, label: guardState?.abortReason ? `aborted:${guardState.abortReason}` : ok ? "collected" : outcome, neverRan,
      patch: {
        artifacts: got.artifacts, artifactsAvailable: ok, partialArtifacts: !ok && deliverables.length > 0, toolchainProbe, restoration, costUsd, ...(trace ? { sessionTrace: trace.summary, traceKeys: trace.keys } : {}), ...(echoScript ? { echoScript } : {}),
        usage: { ...rec.usage, sessionLog },
        ...(collectError ? { collectError } : {}),
        status: ok ? "collected" : "settled",
        timings: { ...rec.timings, collectedAt: Date.now(), probeMs, ...(startup ? { startup } : {}), previewMs: post.previewMs, ...(scriptMs !== undefined ? { scriptMs } : {}), collectMs: Date.now() - tc - post.previewMs - post.verifyMs },
        ...(post.verification ? { verification: post.verification } : {})
      }
    });
  }

  /** Deterministic previews and (when a template is present) document verification. Never throws. */
  async #postprocess(c: Container, runId: string, arts: ArtifactRecord[], roles: Record<string, string>, names: string[], parentRunId?: string,
    outputs?: OutputPlan, stagedInputs: RunRecord["inputs"] = []): Promise<{ artifacts: ArtifactRecord[]; previewMs: number; verifyMs: number; verification?: RunRecord["verification"] }> {
    const d = dirs(runId);
    const out = [...arts];
    const t0 = Date.now();
    for (const [i, art] of out.entries()) {
      if (art.kind !== "deliverable") continue;
      try {
        const ext = art.name.split(".").pop()?.toLowerCase() ?? "";
        if (ext === "pdf") { out[i] = { ...art, previewKey: art.r2Key, previewOfSha256: art.sha256 }; continue; }
        if (!["docx", "xlsx", "pptx"].includes(ext) || art.size > 20 * 1024 * 1024) continue;
        const reused = await this.#reusePreview(parentRunId, art);
        if (reused) { out[i] = { ...art, ...reused }; continue; }
        const dir = `/tmp/mira-preview/${i}`;
        // Render only if the file in the container still has the SHA-256 that was collected (provenance), with a timeout.
        const r = await readText(c, ["sh", "-c", 'mkdir -p "$2" && h=$(sha256sum -- "$1" | cut -d" " -f1) && echo "$h" && timeout 120 soffice -env:UserInstallation=file:///tmp/mira-preview-profile --headless --convert-to pdf --outdir "$2" "$1" >/dev/null 2>&1; ls "$2"/*.pdf 2>/dev/null | head -1', "sh", `${d.output}/${art.name}`, dir], "agent");
        const [h, pdfPath] = r.trim().split("\n");
        if (h !== art.sha256 || !pdfPath) continue;
        const bytes = await readFile(c, pdfPath);
        if (bytes.length < 5 || bytes.length > 30 * 1024 * 1024 || String.fromCharCode(...bytes.slice(0, 4)) !== "%PDF") continue;
        const key = `runs/${runId}/previews/${art.name}.pdf`;
        await this.env.MIRA_FILES.put(key, bytes, { customMetadata: { sourceSha256: art.sha256 } });
        out[i] = { ...art, previewKey: key, previewOfSha256: art.sha256 };
      } catch { /* a failed preview is simply absent */ }
    }
    const previewMs = Date.now() - t0;

    const t1 = Date.now();
    let verification: RunRecord["verification"];
    try {
      // S3/F7: each deliverable is verified only against the template it is associated with (an exact binding, or a reported inference
      // from a single staged template). Several templates without a binding are never resolved to the first one.
      const staged = names.map((n) => ({ name: n, role: roles[n] ?? "", sha256: stagedInputs.find((i) => i.name === n)?.sha256 ?? null }));
      const plan = verificationPlan(outputs, staged, out.filter((x) => x.kind === "deliverable"));
      const checks: NonNullable<RunRecord["verification"]>["checks"] = [...plan.checks];
      if (plan.steps.length) await writeFile(c, "/tmp/mira-verify/verify.py", new TextEncoder().encode(VERIFY_DOCX_PY));
      for (const step of plan.steps) {
        if (!step.template) continue;
        const raw = await readText(c, ["python3", "-I", "/tmp/mira-verify/verify.py", `${d.input}/${step.template}`, `${d.output}/${step.artifact}`, "/home/agent/.claude/skills/docx/scripts/office/validate.py"], "agent");
        for (const k of JSON.parse(raw) as Omit<(typeof checks)[number], "artifact">[]) checks.push({ artifact: step.artifact, name: k.name, pass: k.pass, hard: k.hard,
          ...(k.na === true ? { na: true } : {}), ...(k.detail ? { detail: k.detail } : {}) });
      }
      if (checks.length) verification = { ok: checks.filter((k) => k.hard && !k.na).every((k) => k.pass), at: Date.now(), scope: plan.scope, checks };
    } catch { /* verification unavailable: reported as absent, never as passed */ }
    return { artifacts: out, previewMs, verifyMs: Date.now() - t1, ...(verification ? { verification } : {}) };
  }

  /** A preview already stored for the SAME artifact content (same name and SHA-256) in the parent run: reuse it instead of rendering. */
  async #reusePreview(parentRunId: string | undefined, art: ArtifactRecord): Promise<Pick<ArtifactRecord, "previewKey" | "previewOfSha256"> | null> {
    if (!parentRunId) return null;
    const parent = await this.env.DocumentAgent.getByName(parentRunId).status().catch(() => null);
    const prev = parent?.artifacts.find((x) => x.name === art.name && x.sha256 === art.sha256 && x.previewKey && x.previewOfSha256 === art.sha256);
    if (!prev?.previewKey) return null;
    const head = await this.env.MIRA_FILES.head(prev.previewKey);
    return head?.customMetadata?.sourceSha256 === art.sha256 || prev.previewKey === prev.r2Key ? { previewKey: prev.previewKey, previewOfSha256: art.sha256 } : null;
  }

  /** max(estimate from the session log, CLI-reported cost); 0 for echo; null when a started paid run has no readable usage. */
  #costOf(rec: RunRecord, sessionLog: RunRecord["usage"]["sessionLog"]): number | null {
    if (rec.runtime === "echo") return 0;
    const est = sessionLog && !("error" in sessionLog) ? estimateCostUsd(rec.model ?? "", { inputTokens: sessionLog.inputTokens, outputTokens: sessionLog.outputTokens, cacheReadTokens: sessionLog.cacheReadTokens, cacheCreationTokens: sessionLog.cacheCreationTokens }) : null;
    const cli = rec.usage.live?.costUsd ?? null;
    if (est === null && cli === null) return rec.timings.stagedAt ? null : 0;
    return Math.max(est ?? 0, cli ?? 0);
  }

  /** Estimated cost from readable usage (max of the session-log estimate and the CLI-reported cost), or null when neither is readable. */
  #measured(rec: RunRecord, sessionLog: RunRecord["usage"]["sessionLog"]): number | null {
    const est = sessionLog && !("error" in sessionLog) ? estimateCostUsd(rec.model ?? "", { inputTokens: sessionLog.inputTokens, outputTokens: sessionLog.outputTokens, cacheReadTokens: sessionLog.cacheReadTokens, cacheCreationTokens: sessionLog.cacheCreationTokens }) : null;
    const cli = rec.usage.live?.costUsd ?? null;
    return est === null && cli === null ? null : Math.max(est ?? 0, cli ?? 0);
  }

  /**
   * The single way a run ends. Order matters for recovery: (1) persist the ledger intent, (2) persist the terminal outcome with the record,
   * (3) deliver the intent. If the object is evicted between steps, the guard job re-delivers; delivery is idempotent at the ledger.
   */
  async #finish(rec: RunRecord, o: { outcome: RunOutcome; label: string; neverRan?: boolean; sessionLog?: RunRecord["usage"]["sessionLog"]; patch?: Partial<RunRecord> }): Promise<RunRecord> {
    const next: RunRecord = { ...rec, ...(o.patch ?? {}), outcome: o.outcome, settledWorkerVersionId: workerVersion(this.env).id };
    if (rec.caseId) {
      const g = await this.ctx.storage.get<NonNullable<RunRecord["guard"]>>("guard");
      const measured = next.costUsd !== undefined ? next.costUsd : this.#measured(next, o.sessionLog ?? next.usage.sessionLog);
      const st = settlementFor({ runtime: next.runtime, submitted: !!next.timings.harnessSubmitAt, neverRan: !!o.neverRan, measuredUsd: measured, outcome: o.outcome });
      const intent: LedgerIntent = { label: o.label, costUsd: st.costUsd, started: st.started, uncertain: st.uncertain, ...(g?.abortReason ? { note: g.abortReason } : {}), attempts: 0 };
      await this.ctx.storage.put("ledger:pending", intent);
    }
    const saved = await this.#save(next);
    if (rec.caseId) await this.#deliverLedger();
    this.ctx.waitUntil(this.#releaseContainer()); // detached: cancellation, deletion and start-failure responses never wait for the snapshot
    return saved;
  }

  /**
   * A terminal run no longer needs its container: callers reach #finish only after collection, persistence and post-processing (or when
   * nothing can be collected). Native stop (workspace snapshot, then destroy). Skipped while an operation is still open, because stop()
   * would wake a new container for it; the harness idle timeout stays the fallback. Bounded; never throws.
   */
  async #releaseContainer() {
    if (!this.ctx.container?.running) return;
    const open = await within(this.harness.pending().catch(() => "timeout" as const), LIFECYCLE_TIMING.harnessCallMs).catch(() => "timeout" as const);
    if (open === "timeout" || open.length > 0) return;
    await within(this.harness.stop().catch(() => undefined), LIFECYCLE_TIMING.releaseMs).catch(() => undefined);
  }

  /** Deliver the pending ledger intent. Never throws; a failure leaves it pending so the guard job retries (bounded). */
  async #deliverLedger(): Promise<boolean> {
    const intent = await this.ctx.storage.get<LedgerIntent>("ledger:pending");
    if (!intent) return true;
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (!rec?.caseId) { await this.ctx.storage.delete("ledger:pending"); return true; }
    try {
      await this.env.CaseLedger.getByName(rec.caseId).settle(rec.runId, { costUsd: intent.costUsd, started: intent.started, uncertain: intent.uncertain, outcome: intent.label, ...(intent.note ? { note: intent.note } : {}) });
      await this.ctx.storage.delete("ledger:pending");
      return true;
    } catch {
      if (intent.attempts + 1 >= LEDGER_MAX_ATTEMPTS) { await this.ctx.storage.put("ledger:failed", { ...intent, at: Date.now() }); await this.ctx.storage.delete("ledger:pending"); return false; }
      await this.ctx.storage.put("ledger:pending", { ...intent, attempts: intent.attempts + 1 });
      return false;
    }
  }

  async #refuse(rec: RunRecord, reason: string): Promise<RunRecord> {
    // Terminal provenance (matrix H): a refusal is a terminal outcome and records the Worker version that recorded it, like #finish.
    return this.#save({ ...rec, status: "refused", outcome: "refused", execution: { status: "unanswered", reason }, settledWorkerVersionId: workerVersion(this.env).id });
  }

  /**
   * Product runs (PF-03, PF-07): the conversation's current authorization at the Writer's admission and again immediately before its inputs
   * are staged (with the blinded-use audit at staging). Returns the refusal reason, or null; fails closed when it cannot be established.
   */
  async #tenantAccess(purpose: "writer.admit" | "writer.stage" | "writer.continue", tenant: NonNullable<RunRecord["tenant"]>, caseId: string, keys: string[], audit = purpose === "writer.stage", execGen?: number): Promise<string | null> {
    const sources = await this.#productSources(caseId, keys).catch(() => null);
    if (!sources) return "product authorization could not be established";
    const r = await this.env.MiraOrganization.getByName(tenant.orgId).agentAccess(tenant.userId, tenant.conversationId, { purpose, sources, audit, ...(execGen !== undefined ? { execGen } : {}) })
      .catch(() => ({ ok: false as const, reason: "product authorization could not be established" }));
    return r.ok ? null : `product authorization refused: ${r.reason}`;
  }
  /** The registered source versions among these input keys (request objects and run artifacts of the same case were bounded by inputBoundary). */
  async #productSources(caseId: string, keys: string[]): Promise<{ key: string; sha256: string }[]> {
    const files = (await this.env.CaseLedger.getByName(caseId).view()).files;
    return keys.flatMap((k) => { const f = files.find((x) => x.key === k && x.key.startsWith("org/")); return f ? [{ key: f.key, sha256: f.sha256 }] : []; });
  }

  /**
   * ECHO ONLY: fixed, deterministic stand-ins for what a model run would write, chosen by role (the browser sends no options).
   * writer: real python-docx edit + LibreOffice + Poppler round trip on the template (or first DOCX); judge: a clearly marked
   * simulated findings file; revision: copies the previous artifacts and writes simulated notes.
   */
  async #simulate(role: Role, runId: string, names: string[], roles: Record<string, string>, outputs?: OutputPlan): Promise<{ out?: string; ms?: number; error?: string }> {
    const c = this.ctx.container!;
    const d = dirs(runId);
    const enc = new TextEncoder();
    const t0 = Date.now();
    if (role === "judge") {
      // Closure review: report every approved location as simulated, from the owner decisions actually staged (no model compared anything).
      const decisionsName = names.find((n) => /^owner decisions/.test(roles[n] ?? ""));
      let selection: Parameters<typeof simulatedClosure>[0] = null;
      if (decisionsName) { try { selection = JSON.parse(new TextDecoder().decode(await readFile(c, `${d.input}/${decisionsName}`))); } catch { selection = null; } }
      const findings = { ...simulatedFindings(names.filter((n) => !CLOSURE_CONTEXT.test(roles[n] ?? "")), roles), ...(decisionsName ? { closure: simulatedClosure(selection), unapprovedChanges: [] } : {}) };
      await writeFile(c, `${d.output}/findings.json`, enc.encode(JSON.stringify(findings, null, 1)));
      await writeFile(c, `${d.output}/findings.md`, enc.encode("# Findings (ECHO SIMULATION)\n\nNo model ran. See findings.json.\n"));
      return { out: "simulated judge", ms: Date.now() - t0 };
    }
    if (role === "revision") {
      const prev = names.filter((n) => /artifact under review|previous version/.test(roles[n] ?? ""));
      for (const n of prev) {
        const p = await c.exec(["cp", `${d.input}/${n}`, `${d.output}/${n}`], { user: "agent", stdout: "ignore", stderr: "pipe" });
        if ((await p.exitCode) !== 0) return { error: `simulated revision copy failed: ${n}` };
      }
      await writeFile(c, `${d.output}/revision-notes.md`, enc.encode("# Revision notes (ECHO SIMULATION)\n\nNo model ran; previous artifacts were copied unchanged.\n"));
      return { out: "simulated revision", ms: Date.now() - t0 };
    }
    if (outputs?.mode === "bound") {
      // One stand-in per declared output, from that output's own bound template and under its declared name, so per-binding verification
      // is observable in echo. A declared text output gets a text stand-in; any other output without a template is left unproduced
      // (reported as a missing declared output, truthfully).
      const made: string[] = [];
      for (const [i, b] of outputs.bindings.entries()) {
        if (b.template) {
          const work = `${d.work}/binding-${i + 1}`;
          await (await c.exec(["mkdir", "-p", work], { user: "agent", stdout: "ignore", stderr: "ignore" })).exitCode;
          const r = await this.#runRoundtrip(runId, b.template, work);
          if (r.code !== 0) return { error: `roundtrip script failed (${r.code}): ${r.err.slice(0, 300)}` };
          const p = await c.exec(["cp", `${work}/edited.docx`, `${d.output}/${b.name}`], { user: "agent", stdout: "ignore", stderr: "pipe" });
          if ((await p.exitCode) !== 0) return { error: `simulated output copy failed: ${b.name}` };
          made.push(b.name);
        } else if (/\.(md|txt)$/i.test(b.name)) {
          await writeFile(c, `${d.output}/${b.name}`, enc.encode(`# ${b.name} (ECHO SIMULATION)\n\nNo model ran.\n`));
          made.push(b.name);
        }
      }
      await writeFile(c, `${d.output}/notes.md`, enc.encode(`# Notes (ECHO SIMULATION)\n\nNo model ran. Simulated outputs: ${made.join(", ") || "none"}.\n`));
      return { out: `simulated bound outputs: ${made.join(", ")}`, ms: Date.now() - t0 };
    }
    const docx = names.find((n) => /template/.test(roles[n] ?? "") && n.toLowerCase().endsWith(".docx")) ?? names.find((n) => n.toLowerCase().endsWith(".docx"));
    if (!docx) {
      await writeFile(c, `${d.output}/notes.md`, enc.encode("# Notes (ECHO SIMULATION)\n\nNo DOCX input to edit; no model ran.\n"));
      return { out: "simulated notes", ms: Date.now() - t0 };
    }
    const r = await this.#runRoundtrip(runId, docx);
    return { out: r.out, ms: r.ms, ...(r.code !== 0 ? { error: `roundtrip script failed (${r.code}): ${r.err.slice(0, 300)}` } : {}) };
  }

  async #mark(t: Partial<RunRecord["timings"]>) {
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (rec && !rec.timings.runningObservedAt) await this.#save({ ...rec, timings: { ...rec.timings, ...t } });
  }

  /** Echo-only. Runs the checked-in round-trip script as the unprivileged agent user. */
  async #runRoundtrip(runId: string, name: string, outDir?: string): Promise<{ code: number; out: string; err: string; ms: number }> {
    const c = this.ctx.container!;
    const d = dirs(runId);
    const script = `${d.work}/roundtrip.py`;
    await writeFile(c, script, new TextEncoder().encode(ROUNDTRIP_PY));
    const rt = roundtripArgs(d, name, outDir); // work and output directories always differ (tested: scripts/test-dev-loop.mjs)
    if (rt.mkdir) await (await c.exec(["mkdir", "-p", rt.mkdir], { user: "agent", stdout: "ignore", stderr: "ignore" })).exitCode;
    const t0 = Date.now();
    const p = await c.exec(["python3", "-I", script, ...rt.args], { user: "agent", stdout: "pipe", stderr: "pipe", env: { HOME: "/home/agent" } });
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exitCode]);
    return { code, out: out.slice(0, 4000), err, ms: Date.now() - t0 };
  }

  // ---- echo-only measurement RPC (every caller is bearer-authed and echo-gated in the Worker) ---------

  #echoOnly() { if (this.env.MIRA_RUNTIME === "claude") throw new Error("echo-only"); }
  /**
   * PF-02: positive legacy ownership, decided inside this object at the moment of an operator action (not by a separate earlier lookup):
   * the run record exists, is not a product run, and its case (if any) is a Studio case. An absent record is not a Studio run. The record's
   * case never changes once written, so the case classification cannot go stale after this check.
   */
  async #operatorRun(): Promise<RunRecord> {
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (!rec || rec.tenant) throw new Error("unknown run");
    if (rec.caseId && (await this.env.CaseLedger.getByName(rec.caseId).tenancy()) !== false) throw new Error("unknown run");
    return rec;
  }
  /** Operator routes only (PF-02): abort and usage of a positively classified legacy run. */
  async operatorAbort(): Promise<boolean> { await this.#operatorRun(); return this.abort(); }
  async operatorUsage() { await this.#operatorRun(); return this.usageNow(); }

  async echoState() {
    this.#echoOnly();
    await this.#operatorRun();
    const c = this.ctx.container;
    const rec = await this.ctx.storage.get<RunRecord>("run");
    return {
      containerRunning: !!c?.running, harness: await this.harness.container(), pending: await this.harness.pending(), status: rec?.status ?? null,
      outcome: rec?.outcome ?? null, artifactsAvailable: rec?.artifactsAvailable ?? null, partialArtifacts: rec?.partialArtifacts ?? null,
      ledgerPending: !!(await this.ctx.storage.get("ledger:pending")), ledgerFailed: !!(await this.ctx.storage.get("ledger:failed")),
      guardMeta: (await this.ctx.storage.get("guard:meta")) ?? null
    };
  }

  /** Native lifecycle stop: workspace snapshot, then destroy. Sessions survive. */
  async echoStop() {
    this.#echoOnly();
    await this.#operatorRun();
    const t0 = Date.now();
    await this.harness.stop();
    return { ms: Date.now() - t0, containerRunning: !!this.ctx.container?.running };
  }

  /** Deliver one more echo operation to the same DO (starts or restores the container if needed), then report timings. */
  async echoWake(opId: string) {
    this.#echoOnly();
    await this.#operatorRun();
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (!rec) throw new Error("unknown run");
    const wasRunning = !!this.ctx.container?.running;
    const t0 = Date.now();
    await this.harness.submit(`echo ${opId}`, { operationId: opId });
    const result = await this.harness.session().wait(opId);
    const waitMs = Date.now() - t0;
    const c = this.ctx.container!;
    const d = dirs(rec.runId);
    const ls = await c.exec(["sh", "-c", `ls -l ${d.input} ${d.output} 2>&1 | head -30; echo ---; cat /var/log/mira-setup-times.log 2>&1`], { stdout: "pipe", stderr: "pipe" });
    const listing = await new Response(ls.stdout).text();
    return { wasRunning, nowRunning: !!c.running, waitMs, result: result.status, listing };
  }

  /** Echo-only diagnostics, fixed scripts only (no model, no credentials): skills environment, request-capture stub, render comparison. */
  async echoDiag(kind: "skills" | "capture" | "render" | "isolation", arg?: string, disallow?: string) {
    this.#echoOnly();
    await this.#operatorRun();
    if (!["skills", "capture", "render", "isolation"].includes(kind)) throw new Error("unknown diagnostic kind");
    const c = this.ctx.container;
    if (!c?.running) throw new Error("container not running");
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (!rec) throw new Error("unknown run");
    const d = dirs(rec.runId);
    const enc = new TextEncoder();
    const scripts = { skills: DIAG_SKILLS_PY, capture: DIAG_CAPTURE_PY, render: DIAG_RENDER_PY, isolation: DIAG_ISOLATION_PY };
    const script = `/tmp/mira-diag/${kind}.py`;
    await writeFile(c, script, enc.encode(scripts[kind]));
    let args: string[];
    if (kind === "isolation") args = [rec.runId];
    else if (kind === "skills") args = [`${d.input}/${rec.inputs[0]!.name}`, `${d.output}/edited.docx`];
    else if (kind === "capture") {
      await writeFile(c, "/tmp/mira-diag/append.txt", enc.encode(RUN_CONVENTIONS));
      args = ["/tmp/mira-diag/append.txt", ...(disallow && /^[A-Za-z,]+$/.test(disallow) ? [disallow] : [])];
    } else {
      const name = rec.inputs.find((i) => i.name === arg)?.name;
      if (!name) throw new Error("unknown input name");
      args = [`${d.input}/${name}`, `/tmp/mira-diag/render-${name.replace(/[^A-Za-z0-9]/g, "_")}`];
    }
    const t0 = Date.now();
    const p = await c.exec(["python3", "-I", script, ...args], { user: "agent", stdout: "pipe", stderr: "pipe", env: { HOME: "/home/agent" } });
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exitCode]);
    return { code, ms: Date.now() - t0, out: out.slice(0, 600000), err: err.slice(0, 500) };
  }

  /** Echo-only, no model: install the pinned Claude Code CLI as claudeCode() would, then run `claude --version`. Fixed commands. */
  async echoCliCheck() {
    this.#echoOnly();
    await this.#operatorRun();
    const c = this.ctx.container;
    if (!c?.running) throw new Error("container not running");
    const sh = async (cmd: string, user?: string) => {
      const t0 = Date.now();
      const p = await c.exec(["sh", "-c", cmd], { stdout: "pipe", stderr: "combined", ...(user ? { user } : {}), env: { HOME: user ? "/home/agent" : "/root" } });
      const [out, code] = await Promise.all([new Response(p.stdout).text(), p.exitCode]);
      return { code, ms: Date.now() - t0, out: out.slice(-600) };
    };
    return {
      install: await sh("npm install -g @anthropic-ai/claude-code@2.1.289 2>&1 | tail -3"),
      version: await sh("command -v claude; claude --version", "agent")
    };
  }

  /** Re-run the fixed round-trip script on the already-staged input (warm exec, no container start). */
  async echoRerun() {
    this.#echoOnly();
    await this.#operatorRun();
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (!rec?.inputs[0]) throw new Error("unknown run");
    if (!this.ctx.container?.running) throw new Error("container not running");
    const r = await this.#runRoundtrip(rec.runId, rec.inputs[0].name);
    return { code: r.code, ms: r.ms, out: r.out, err: r.err.slice(0, 300) };
  }

  async #fail(reason: string, stageError: string | null | undefined, o: { outcome: RunOutcome; neverRan: boolean }) {
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (!rec) return;
    const c = this.ctx.container;
    const log = rec.runtime === "claude" && !o.neverRan && c?.running ? await readSessionUsage(c).catch(() => null) : null;
    await this.#finish(rec, { outcome: o.outcome, label: "failed", neverRan: o.neverRan, ...(log ? { sessionLog: log } : {}), patch: { status: "failed", ...(stageError ? { stageError } : {}), execution: { status: "unanswered", reason } } });
  }

  /**
   * Compare-and-set update of the run record: applies `f` to the record as stored now (not to a snapshot read before an external wait),
   * and refuses to write over a terminal record. No await between the read and the write, so no other path can interleave.
   */
  async #update(f: (r: RunRecord) => RunRecord): Promise<RunRecord | null> {
    const cur = await this.ctx.storage.get<RunRecord>("run");
    if (!cur || isTerminal(cur)) return null;
    return this.#save(f(cur));
  }

  async #save(rec: RunRecord): Promise<RunRecord> {
    await this.ctx.storage.put("run", rec);
    return rec;
  }

  /** Re-read the originals from R2 at staging time and verify they still match the hashes recorded at accept time. */
  async #getInputs(names: string[], expected: RunRecord["inputs"], keys: Map<string, string>, recheck?: (i: number) => Promise<void>): Promise<StageFile[]> {
    const out: StageFile[] = [];
    for (const [i, name] of names.entries()) {
      await recheck?.(i);
      const obj = await this.env.MIRA_FILES.get(keys.get(name)!);
      if (!obj) throw new Error(`input vanished from R2: ${name}`);
      const bytes = new Uint8Array(await obj.arrayBuffer());
      if ((await sha256Hex(bytes)) !== expected.find((e) => e.name === name)?.sha256) throw new Error(`input changed since accept: ${name}`);
      out.push({ name, bytes });
    }
    return out;
  }

  /** Test helper for the echo path only: read a file out of the container. */
  async debugRead(path: string): Promise<Uint8Array> {
    if (this.env.MIRA_RUNTIME === "claude") throw new Error("disabled");
    return readFile(this.ctx.container!, path);
  }
  /** Test helper for the echo path only: write a file into the container. */
  async debugWrite(path: string, bytes: Uint8Array): Promise<void> {
    if (this.env.MIRA_RUNTIME === "claude") throw new Error("disabled");
    return writeFile(this.ctx.container!, path, bytes);
  }
}

function prompt(runId: string, task: string, role: Role = "writer"): string {
  const d = dirs(runId);
  if (role === "judge") {
    return [
      `Review run ${runId}. Task Skill: ${task}.`,
      `1. The run directory is being staged by the system. Before anything else, wait until ${d.root}/.staged exists (poll every 3 seconds, at most 20 minutes).`,
      `2. Read ${d.root}/BRIEF.md, then follow the "${task}" Skill. Use only that Skill and the document Skills (invoke docx / pdf / xlsx with the Skill tool when you read or inspect those formats). Do not use any other task Skill.`,
      `3. Write findings.json and findings.md only into ${d.output}/. Never modify input/. List only files you actually wrote.`
    ].join("\n");
  }
  return [
    `Run ${runId}. Task Skill: ${task}.`,
    `1. The run directory is being staged by the system. Before anything else, wait until ${d.root}/.staged exists (poll every 3 seconds, at most 20 minutes).`,
    `2. Read ${d.root}/BRIEF.md, then follow the "${task}" Skill. For any Word template or DOCX you read or edit, first invoke the docx Skill with the Skill tool and follow it; invoke the pdf Skill when reading or producing PDFs. Use other Skills only if needed.`,
    `3. Write deliverables only into ${d.output}/. The system verifies the files on disk; in your final reply list only files you actually wrote.`
  ].join("\n");
}

function brief(runId: string, req: TaskRequest, inputs: RunRecord["inputs"]): string {
  const roles = new Map(req.inputs.map((i) => [i.name, i.role]));
  return [
    `# Run ${runId}`,
    `Task: ${req.task}`,
    ...(req.asOf ? [`As-of date: ${req.asOf}`] : []),
    "",
    "## Instructions from the CRA",
    req.instructions,
    "",
    "## Authorized input files (originals, read-only, in input/)",
    ...inputs.map((i) => `- ${i.name} (${i.size} bytes, sha256 ${i.sha256.slice(0, 12)}…)${roles.get(i.name) ? ` — ${roles.get(i.name)}` : ""}`)
  ].filter((l) => l !== "" || true).join("\n");
}

function containerOf(ctx: DurableObjectState): Container {
  if (!ctx.container) throw new Error("DocumentAgent needs a container: see wrangler.jsonc");
  return ctx.container;
}

/** Run a fixed command in the container and return stdout (never throws on a non-zero exit). */
async function readText(c: Container, cmd: string[], user?: string): Promise<string> {
  const p = await c.exec(cmd, { stdout: "pipe", stderr: "ignore", ...(user ? { user } : {}), env: { HOME: user ? "/home/agent" : "/root" } });
  const out = await new Response(p.stdout).text();
  await p.exitCode;
  return out;
}
