import { DurableObject } from "cloudflare:workers";
import { ContainerHarness, claudeCode, echoAgent, type ContainerAgent } from "agents/harness/container";
import { Lifecycle } from "agents/lifecycle";
import { checkGate } from "../runtime/gate";
import { DOCUMENT_SETUP, RUN_CONVENTIONS } from "../runtime/setup";
import { collect, dirs, readFile, safeName, sha256Hex, stageRun, writeFile, type StageFile } from "../runtime/workspace";
import { TASK_SKILLS } from "../tasks/skills";
import type { RunRecord, TaskRequest } from "../tasks/types";

// ContainerEgress adds credentials outside the container; it must be exported from the main module (src/index.ts).

const MAX_INPUT_BYTES = 100 * 1024 * 1024;
const MAX_INPUT_FILES = 40;
const POLL_MS = 2000;
const STAGE_DEADLINE_MS = 20 * 60 * 1000;

/**
 * Document Agent: one Durable Object (and so one container) per run. The native Claude Code loop runs in the
 * container; this object owns the durable record, stages inputs, and retrieves artifacts. Files cross the
 * boundary only through ctx.container.exec() (binary streams); no storage credential enters the container.
 */
export class DocumentAgent extends DurableObject<Env> {
  readonly harness = new ContainerHarness({
    container: containerOf(this.ctx),
    agent: this.#agent(),
    egress: this.ctx.exports.ContainerEgress,
    instance: "standard-3",
    // Keep the container up long enough to collect artifacts after the run: edits after the last snapshot can be lost.
    idleTimeoutMs: 30 * 60 * 1000,
    startTimeoutMs: 20 * 60 * 1000, // first start installs the toolchain
    onContainerLost: "fail" // never silently re-run a paid turn
  });
  readonly lifecycle = Lifecycle.install(this).use(this.harness);
  #inflight: Promise<void> | null = null;

  #agent(): ContainerAgent {
    if (this.env.MIRA_RUNTIME !== "claude") return echoAgent();
    const maxTurns = Number(this.env.MIRA_MAX_TURNS) || 60;
    return claudeCode({
      // A placeholder when unset: start() refuses a paid run without a real key, so it is never sent.
      apiKey: this.env.ANTHROPIC_API_KEY ?? "unset",
      ...(this.env.AI_GATEWAY_URL ? { baseUrl: `${this.env.AI_GATEWAY_URL}/anthropic` } : {}),
      model: this.env.MIRA_MODEL || "claude-sonnet-5-5",
      maxTurns, // enforced by the CLI per run
      appendSystemPrompt: RUN_CONVENTIONS,
      disallowedTools: ["WebFetch", "WebSearch"],
      setup: DOCUMENT_SETUP
    });
  }

  // ---- RPC (called from the authenticated Worker) -------------------------------------------------

  /** Accept a direct task. Returns quickly; staging, execution and collection continue asynchronously. */
  async start(runId: string, req: TaskRequest, opts: { simulateOutput?: boolean } = {}): Promise<RunRecord> {
    const existing = await this.ctx.storage.get<RunRecord>("run");
    if (existing) return existing; // idempotent per run id
    const gate = checkGate(this.env);
    const rec: RunRecord = {
      runId, task: req.task, runtime: gate.ok ? gate.runtime : this.env.MIRA_RUNTIME === "claude" ? "claude" : "echo",
      model: this.env.MIRA_RUNTIME === "claude" ? this.env.MIRA_MODEL || "claude-sonnet-5-5" : null,
      status: "staging", execution: { status: "pending" }, artifactsAvailable: false,
      draftQuality: "not_assessed", submissionReadiness: "not_assessed", inputs: [], artifacts: [],
      usage: { inputTokens: 0, outputTokens: 0, costUsd: 0, reported: false }, toolCalls: 0,
      timings: { createdAt: Date.now() }, judge: null
    };
    if (!gate.ok) return this.#save({ ...rec, status: "refused", execution: { status: "unanswered", reason: gate.reason } });
    if (opts.simulateOutput && gate.runtime !== "echo") throw new Error("simulateOutput is only allowed with the echo runtime");
    if (!TASK_SKILLS[req.task]) return this.#save({ ...rec, status: "refused", execution: { status: "unanswered", reason: `unknown task ${req.task}` } });
    if (req.inputs.length === 0 || req.inputs.length > MAX_INPUT_FILES) {
      return this.#save({ ...rec, status: "refused", execution: { status: "unanswered", reason: "input file count out of range" } });
    }

    // Load originals from R2 now (Worker side) so the hashes are of the preserved originals.
    let total = 0;
    for (const i of req.inputs) {
      safeName(i.name);
      const obj = await this.env.MIRA_FILES.get(i.key);
      if (!obj) return this.#save({ ...rec, status: "refused", execution: { status: "unanswered", reason: `input not found: ${i.key}` } });
      const bytes = new Uint8Array(await obj.arrayBuffer());
      total += bytes.length;
      if (total > MAX_INPUT_BYTES) return this.#save({ ...rec, status: "refused", execution: { status: "unanswered", reason: "inputs too large" } });
      rec.inputs.push({ name: i.name, size: bytes.length, sha256: await sha256Hex(bytes) });
    }
    await this.ctx.storage.put("stage", { files: req.inputs.map((i) => ({ name: i.name, key: i.key })), brief: brief(runId, req, rec.inputs), simulate: !!opts.simulateOutput });
    await this.#save(rec);
    await this.harness.submit(prompt(runId, req.task), { operationId: runId });
    this.ctx.waitUntil(this.#drive());
    return rec;
  }

  /** Current record. Also nudges the run forward, so polling keeps staging and collection alive. */
  async status(): Promise<RunRecord | null> {
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (rec && (rec.status === "staging" || rec.status === "running" || (rec.status === "settled" && !rec.artifactsAvailable))) {
      this.ctx.waitUntil(this.#drive());
    }
    return rec ?? null;
  }

  async abort(): Promise<boolean> {
    return this.harness.abort({ operationId: undefined });
  }

  // ---- internals -----------------------------------------------------------------------------------

  #drive(): Promise<void> {
    this.#inflight ??= this.#step().finally(() => { this.#inflight = null; });
    return this.#inflight;
  }

  async #step(): Promise<void> {
    let rec = await this.ctx.storage.get<RunRecord>("run");
    if (!rec || rec.status === "collected" || rec.status === "failed" || rec.status === "refused") return;
    const runId = rec.runId;
    const session = this.harness.session();

    if (rec.status === "staging") {
      // Stage only once the prompt has reached the daemon ("running"): the container is then final (setup and snapshot done).
      const deadline = Date.now() + STAGE_DEADLINE_MS;
      for (;;) {
        const pending = (await this.harness.pending()).find((p) => p.operationId === runId);
        if (pending?.status === "running") break;
        if (!pending) break; // already settled (e.g. failed to start): handled below
        if (Date.now() > deadline) return void (await this.#fail("container did not start in time"));
        await new Promise((r) => setTimeout(r, POLL_MS));
      }
      const stillPending = (await this.harness.pending()).some((p) => p.operationId === runId);
      if (stillPending) {
        try {
          const st = (await this.ctx.storage.get<{ files: { name: string; key: string }[]; brief: string; simulate: boolean }>("stage"))!;
          const files = await this.#getInputs(st.files.map((f) => f.name), rec.inputs, new Map(st.files.map((f) => [f.name, f.key])));
          await stageRun(this.ctx.container!, runId, files, { [rec.task]: TASK_SKILLS[rec.task]! }, st.brief);
          rec = await this.#save({ ...rec, status: "running", timings: { ...rec.timings, stagedAt: Date.now() } });
        } catch (e) {
          await this.harness.abort({ operationId: runId });
          return void (await this.#fail(`staging failed: ${(e as Error).message}`, false));
        }
      }
    }

    // Usage events are live-only; record what we see while the operation runs (best-effort).
    const stream = await session.events();
    stream.start((events) => {
      void this.#recordUsage(events as readonly { type: string; inputTokens?: number; outputTokens?: number; costUsd?: number }[]);
    });
    let result;
    try {
      result = await session.wait(runId);
    } finally {
      await stream.stop();
    }
    const msgs = await session.messages();
    const toolCalls = msgs.reduce((n, m) => n + m.parts.filter((p) => p.type === "tool").length, 0);
    rec = (await this.ctx.storage.get<RunRecord>("run"))!;
    rec = await this.#save({
      ...rec, status: "settled", toolCalls,
      execution: { status: result.status, ...(result.reason ? { reason: result.reason } : {}) },
      timings: { ...rec.timings, settledAt: rec.timings.settledAt ?? Date.now() }
    });

    // Simulated agent output (echo runtime only): copy an input inside the container so the binary round trip is exercised.
    const st = await this.ctx.storage.get<{ files: { name: string }[]; simulate: boolean }>("stage");
    const first = st?.files[0]?.name;
    if (st?.simulate && this.ctx.container?.running && first) {
      const d = dirs(runId);
      const p = await this.ctx.container.exec(["cp", `${d.input}/${first}`, `${d.output}/SIMULATED-${first}`], { user: "agent", stdout: "ignore", stderr: "ignore" });
      await p.exitCode;
    }

    // Collect from the real filesystem, before the idle snapshot/stop.
    if (!this.ctx.container?.running) {
      await this.#save({ ...rec, collectError: "container stopped before artifacts were collected" });
      return;
    }
    const got = await collect(this.ctx.container, runId, this.env.MIRA_FILES);
    const deliverables = got.artifacts.filter((a) => a.kind === "deliverable");
    const ok = !got.error && deliverables.length > 0 && deliverables.every((a) => a.verifiedInR2 && a.signatureOk !== false);
    await this.#save({
      ...rec, artifacts: got.artifacts, artifactsAvailable: ok,
      ...(got.error ? { collectError: got.error } : deliverables.length === 0 ? { collectError: "no deliverable files in output/" } : {}),
      status: ok ? "collected" : "settled",
      timings: { ...rec.timings, collectedAt: Date.now() }
    });
  }

  async #recordUsage(events: readonly { type: string; inputTokens?: number; outputTokens?: number; costUsd?: number }[]) {
    const u = events.filter((e) => e.type === "usage");
    if (u.length === 0) return;
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (!rec) return;
    const usage = { ...rec.usage, reported: true };
    for (const e of u) {
      usage.inputTokens += e.inputTokens ?? 0;
      usage.outputTokens += e.outputTokens ?? 0;
      usage.costUsd += e.costUsd ?? 0;
    }
    await this.#save({ ...rec, usage });
  }

  async #fail(reason: string, save = true) {
    const rec = await this.ctx.storage.get<RunRecord>("run");
    if (rec && save) await this.#save({ ...rec, status: "failed", execution: { status: "unanswered", reason } });
    else if (rec) await this.#save({ ...rec, status: "failed", stageError: reason, execution: { status: "unanswered", reason } });
  }

  async #save(rec: RunRecord): Promise<RunRecord> {
    await this.ctx.storage.put("run", rec);
    return rec;
  }

  /** Re-read the originals from R2 at staging time and verify they still match the hashes recorded at accept time. */
  async #getInputs(names: string[], expected: RunRecord["inputs"], keys: Map<string, string>): Promise<StageFile[]> {
    const out: StageFile[] = [];
    for (const name of names) {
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

function prompt(runId: string, task: string): string {
  const d = dirs(runId);
  return [
    `Run ${runId}. Task Skill: ${task}.`,
    `1. The run directory is being staged by the system. Before anything else, wait until ${d.root}/.staged exists (poll every 3 seconds, at most 20 minutes).`,
    `2. Read ${d.root}/BRIEF.md, then follow the "${task}" Skill; use the docx, pdf and xlsx Skills for document work.`,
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
