// TEST-ONLY worker entry for the real-SDK lifecycle tests (scripts/think-rt). Exports the REAL ProjectAgent (pinned @cloudflare/think) and CaseLedger;
// the Workers AI binding is a service binding to FakeAI below, so no model, network or billable resource is ever touched.
import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
import { ProjectAgent } from "../../src/agents/project-agent";
import { CaseLedger } from "../../src/studio/case";
export { CaseLedger };
/** The REAL ProjectAgent plus test-only escape hatches (bypassing Mira's own approval refusal / ageing a record) so tests can prove the MODEL BOUNDARY holds on its own. */
export class ThinkTestAgent extends ProjectAgent {
  unsafeApprove(id: string) { return this.approveExecution(id); }
  testResetAcks(runId: string) { this.ctx.storage.sql.exec("UPDATE think_req SET exp_ack = 0, case_ack = 0 WHERE run_id = ?", runId); }
  testAge(runId: string, ms: number) { this.ctx.storage.sql.exec("UPDATE think_req SET created_at = created_at - ? WHERE run_id = ?", ms, runId); }
}
export { ThinkTestAgent as ProjectAgent };

type Step = { kind: "text"; text: string; usage?: { p: number; c: number } | null; delayMs?: number } | { kind: "tool"; name: string; args: unknown; usage?: { p: number; c: number } | null } | { kind: "error"; message: string } | { kind: "hang" };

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

/** Test routes: direct stubs only (no Studio auth involved; the real Studio routes are exercised by the separate studio tests). */
export default {
  async fetch(req: Request, env: Env & { FAKE_LOG: DurableObjectNamespace<FakeAiLog> }): Promise<Response> {
    const u = new URL(req.url);
    const body = req.method === "POST" ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};
    const log = env.FAKE_LOG.getByName("log");
    const [, , what, id] = u.pathname.split("/");
    const j = (x: unknown) => Response.json(x ?? null);
    switch (what) {
      case "script": await log.push(body.steps as Step[]); return j(true);
      case "reset": await log.reset(); return j(true);
      case "calls": return j(await log.calls());
      case "case": { const c = env.CaseLedger.getByName(id); if (body.create) await c.create(id, "t"); return j(await c.view()); }
      case "ledger": return j(await env.CaseLedger.getByName(id).view());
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
