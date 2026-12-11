import { DocumentAgent, OPERATOR_INPUT_KEY } from "./agents/document-agent";
import { ProjectAgent } from "./agents/project-agent";
import { checkGate } from "./runtime/gate";
import { isTerminal, paidStartRefusal } from "./runtime/lifecycle";
import type { RunRecord } from "./tasks/types";
import { reconcileRun } from "./studio/ledger-core";
import { ORIGINAL_PREFLIGHT_NAME, originalPreflightCaseId } from "./runtime/original-reader-preflight";
import { adminAuthorized, studioAuthorized } from "./studio/auth";
import { handleStudio } from "./studio/api";
import { selfTest } from "./studio/selftest";
import { serveStatic } from "./studio/static";
import { TASK_SKILLS } from "./tasks/skills";
import type { TaskRequest } from "./tasks/types";

// ContainerEgress adds credentials to model requests outside the container; it must be exported from the main module.
export { ContainerEgress } from "agents/harness/container";
import { CaseLedger } from "./studio/case";
import { Directory } from "./product/directory";
import { OrganizationStore } from "./product/organization";
import { handleProduct } from "./product/api";
import { backfillKnowledge } from "./product/knowledge-search";
import { serveProduct } from "./product/static";
// ADR-84: the procedural specialist runs as a facet of ProjectAgent (runAgentTool) and must be exported from the main module; it has no binding of its own.
export { ProcedureSpecialist } from "./agents/procedure-specialist";
export { CaseLedger, Directory, DocumentAgent, OrganizationStore, ProjectAgent };

const UUID = /^(judge-|rev-)?[0-9a-f-]{36}$/;
const MAX_UPLOAD = 50 * 1024 * 1024;
const TYPES: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
  md: "text/markdown; charset=utf-8"
};

const json = (data: unknown, status = 200) => Response.json(data, { status });

// Product tenant content (Product Foundation) is never reachable with the Studio or operator credentials: a product case or a run of
// one answers exactly as an unknown id. Platform operation does not authorize customer-content access.
// PF-02: classification is tri-state and fails closed. "unknown" (the record could not be read) is NOT "not a tenant": the operator route
// is refused with 503 instead of proceeding as if the case or run were a Studio one.
type Tenancy = "tenant" | "studio" | "absent" | "unknown";
async function caseTenancy(env: Env, id: string | undefined): Promise<Tenancy> {
  if (!id) return "absent";
  if (!/^case-[0-9a-f-]{36}$/.test(id)) return /^experiment-[a-z0-9-]{1,30}$/.test(id) ? "studio" : "absent";
  try { const c = await env.CaseLedger.getByName(id).tenancy(); return c === null ? "absent" : c ? "tenant" : "studio"; } catch { return "unknown"; }
}
async function runTenancy(env: Env, runId: string | undefined): Promise<Tenancy> {
  if (!runId) return "absent";
  let rec: Awaited<ReturnType<ReturnType<Env["DocumentAgent"]["getByName"]>["status"]>>;
  try { rec = await env.DocumentAgent.getByName(runId).status(); } catch { return "unknown"; }
  if (!rec) return "absent";
  if (rec.tenant) return "tenant";
  return rec.caseId ? caseTenancy(env, rec.caseId) : "studio";
}
/**
 * PF-02: positive legacy ownership of an EXISTING run for operator reads and actions: the record exists, is not a product run, and its case
 * (if any) is a Studio case. Absent is not Studio (null: answered as unknown). Returns the classified record, which the route then uses
 * instead of a second lookup; actions re-check inside the agent (operatorAbort, operatorUsage, echo*).
 */
async function legacyRun(env: Env, runId: string): Promise<RunRecord | null | "unknown"> {
  let rec: RunRecord | null;
  try { rec = await env.DocumentAgent.getByName(runId).status(); } catch { return "unknown"; }
  if (!rec || rec.tenant) return null;
  if (!rec.caseId) return rec;
  const t = await caseTenancy(env, rec.caseId);
  return t === "unknown" ? "unknown" : t === "studio" ? rec : null;
}
/**
 * CV-02: whether a booked Writer run may still execute, for reconciliation. A terminal record ends it; an absent record ends it only once
 * its dispatch authority is irrevocably withdrawn (withdrawDispatch), because the reservation is committed before the agent writes its
 * record. Unknown (unreachable) is treated as possibly active.
 */
async function writerMayRun(env: Env, caseId: string, runId: string): Promise<boolean> {
  try { const { state } = await env.DocumentAgent.getByName(runId).withdrawDispatch({ caseId, runId }); return state !== "withdrawn" && state !== "terminal"; }
  catch { return true; } // unreachable, or a mismatch: possibly active, never reconciled
}
/**
 * N-02: a Writer recovery request is validated BEFORE any irreversible step (the dispatch withdrawal): the named case's ledger must hold
 * this run as a Writer entry, and the reconciliation must be valid and needed for it (the ledger's own rule, evaluated on a copy with
 * the run treated as inactive). Returns the refusal (no mutation has happened) or null.
 */
async function writerRecoveryRefusal(env: Env, a: RecoveryInput & { caseId: string }, roles: readonly string[] = ["writer"]): Promise<Response | null> {
  const view = await env.CaseLedger.getByName(a.caseId).view().catch(() => null);
  if (!view) return json({ ok: false, reason: "ledger_unavailable" }, 503);
  const entry = view.runs.find((r) => r.runId === a.runId);
  if (!entry) return json({ ok: false, reason: "unknown_run" }, 409);
  if (!roles.includes(entry.role)) return json({ ok: false, reason: "role_not_recoverable_here" }, 409);
  const dry = reconcileRun(structuredClone(view), { ...a, runActive: false }, Date.now());
  if (!dry.ok) return json({ ok: false, reason: dry.reason }, 409);
  if (!dry.applied) return json({ ok: true, applied: false, record: dry.record }, 200); // already reconciled with this amount: nothing to do
  return null;
}
/** N-02: a recovery request's fields, typed at the HTTP boundary (no coercion); the same validated object is used for every later step. */
type RecoveryInput = { runId: string; costUsd: number; reason: string; evidence: string };
function recoveryInput(b: unknown): (RecoveryInput & { caseId: string }) | null {
  const x = b as Record<string, unknown> | null;
  if (!x || typeof x.caseId !== "string" || !/^case-[0-9a-f-]{36}$/.test(x.caseId) || typeof x.runId !== "string" || typeof x.costUsd !== "number" ||
      !Number.isFinite(x.costUsd) || typeof x.reason !== "string" || typeof x.evidence !== "string") return null;
  return { caseId: x.caseId, runId: x.runId, costUsd: x.costUsd, reason: x.reason, evidence: x.evidence };
}
/** The refusal for an operator route that touches these ids, or null when none of them is (or may be) product content. */
async function operatorRefusal(env: Env, ids: { caseId?: string; runId?: string }, hidden: Response): Promise<Response | null> {
  const states = await Promise.all([caseTenancy(env, ids.caseId), runTenancy(env, ids.runId)]);
  if (states.includes("tenant")) return hidden;
  if (states.includes("unknown")) return json({ error: "ownership could not be established; refused" }, 503);
  return null;
}

/** PF-06: every product case's unsettled runs (metadata only), across all organizations. */
export async function productActivity(env: Env) {
  const problems: string[] = [];
  let schemaMax = 0;
  const active: { orgId: string; caseId: string; runId: string; role: string; state: string }[] = [];
  let orgs: { id: string }[];
  try { orgs = await env.MiraDirectory.getByName("directory").organizationIds(); } catch { return { complete: false, active, problems: ["directory unreadable"], cases: 0 }; }
  let cases = 0;
  for (const o of orgs) {
    let list: { caseId: string }[];
    try {
      const store = env.MiraOrganization.getByName(o.id);
      list = await store.activityCases();
      schemaMax = Math.max(schemaMax, await store.storedSchema()); // PF-11: the newest persisted schema a deployment target must read
    } catch { problems.push(`organization ${o.id} unreadable`); continue; }
    for (const c of list) {
      cases++;
      const view = await env.CaseLedger.getByName(c.caseId).accountingView().catch(() => undefined);
      if (view === undefined) { problems.push(`ledger ${c.caseId} unreadable`); continue; }
      if (view === null) continue; // conversation whose case was never created
      for (const r of view.runs.filter((x) => !x.settled || x.uncertain || x.unreconciled)) {
        active.push({ orgId: o.id, caseId: c.caseId, runId: r.runId, role: r.role, state: !r.settled ? (r.uncertain ? "uncertain" : "active") : "unknown_spend" });
      }
    }
  }
  return { complete: problems.length === 0, cases, active, problems, organizations: orgs.length, persistedSchema: { organizationStore: schemaMax } };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    // Agents are deliberately NOT exposed through routeAgentRequest: every path goes through one of two disjoint auth checks.
    const url = new URL(req.url);
    // 1. The Studio page and its script/style, and the Product application (/app, React; /app-next redirects to it), are public static files
    //    and contain no secret.
    const page = serveStatic(req, url.pathname) ?? await serveProduct(req, env, url);
    if (page) return page;
    // 2a. /api/app/* (Product Foundation): ONLY a verified Cloudflare Access identity of a Mira user; neither token opens it.
    if (url.pathname.startsWith("/api/app/")) return handleProduct(req, env, url);
    // 2. /api/studio/* accepts ONLY the Studio token; the admin token does not open it.
    if (url.pathname.startsWith("/api/studio/")) {
      if (!(await studioAuthorized(req, env))) return json({ error: "unauthorized" }, 401);
      return handleStudio(req, env, url);
    }
    // 3. Everything else accepts ONLY the admin token; the Studio token does not open it.
    if (!(await adminAuthorized(req, env))) return json({ error: "unauthorized" }, 401);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] !== "api") return json({ error: "not found" }, 404);

    // ADR-88: queue every registered, indexable version for Knowledge RAG (company-test only; idempotent upserts).
    if (url.pathname === "/api/admin/knowledge-index/backfill" && req.method === "POST") {
      const r = await backfillKnowledge(env);
      return Response.json(r, { status: r.ok ? 200 : 409, headers: { "cache-control": "no-store" } });
    }
    if (url.pathname === "/api/admin/original-reader-preflight") {
      const stub = env.DocumentAgent.getByName(ORIGINAL_PREFLIGHT_NAME);
      const headers = { "cache-control": "no-store" };
      if (req.method === "GET") return Response.json(await stub.originalPreflightStatus(), { headers });
      if (req.method === "POST" && !url.search) {
        if (!originalPreflightCaseId(env)) return json({ error: "original reader preflight is disabled" }, 403);
        // A remote POST can expose a body stream even when it carries zero bytes.
        const body = req.body?.getReader();
        if (body) {
          try {
            for (;;) {
              const chunk = await body.read();
              if (chunk.done) break;
              if (chunk.value.byteLength) return json({ error: "expected GET or POST without payload" }, 400);
            }
          } finally { body.releaseLock(); }
        }
        const result = await stub.runOriginalPreflight();
        return Response.json(result, { headers, status: "outcome" in result ? 200 : 409 });
      }
      return json({ error: "expected GET or POST without payload" }, 400);
    }

    // PUT /api/files/<name>  -> stores an authorized input in R2 (synthetic data only in this milestone)
    if (req.method === "PUT" && parts[1] === "files" && parts[2]) {
      const name = decodeURIComponent(parts[2]);
      if (/[\\/\u0000-\u001f]/.test(name) || name.startsWith("-") || name.length > 200) return json({ error: "bad name" }, 400);
      const len = Number(req.headers.get("content-length") ?? "0");
      if (!len || len > MAX_UPLOAD) return json({ error: "content-length required and <= 50 MiB" }, 400);
      const key = `inputs/${crypto.randomUUID()}/${name}`;
      await env.MIRA_FILES.put(key, req.body);
      return json({ key, name, size: len }, 201);
    }

    // POST /api/tasks  -> direct task path (no Project Agent)
    if (req.method === "POST" && parts[1] === "tasks" && !parts[2]) {
      const body = (await req.json().catch(() => null)) as (TaskRequest & { simulateOutput?: boolean }) | null;
      if (!body?.task || !body.instructions || !Array.isArray(body.inputs)) return json({ error: "task, instructions, inputs required" }, 400);
      // PF-02: a direct task stages only operator uploads (PUT /api/files), never an arbitrary storage key (product sources, other cases).
      // The Document Agent enforces the same boundary itself.
      if (body.inputs.some((i) => typeof i?.key !== "string" || !OPERATOR_INPUT_KEY.test(i.key))) return json({ error: "inputs must be operator uploads (inputs/<id>/<name>)" }, 400);
      // Paid execution accepts only the task contract: fault-injection / test options (seedBogus, simulateOutput, anything unknown) are refused.
      if (env.MIRA_RUNTIME === "claude") {
        const extra = Object.keys(body).filter((k) => !["task", "instructions", "inputs", "asOf", "review"].includes(k));
        if (extra.length) return json({ error: "options not accepted on paid execution", options: extra }, 400);
      }
      // Paid execution is accounted only through the Studio (case budget ledger + spend guard). An administrative token is not a budget
      // bypass: refuse here, before waking the agent (which refuses too).
      const unaccounted = paidStartRefusal(env.MIRA_RUNTIME === "claude" ? "claude" : "echo", undefined);
      if (unaccounted) return json({ status: "refused", reason: unaccounted }, 403);
      // Refuse before waking the Document Agent (the agent re-checks; this is defense in depth).
      const gate = checkGate(env);
      if (!gate.ok) return json({ status: "refused", reason: gate.reason }, 403);
      if (!TASK_SKILLS[body.task]) return json({ status: "refused", reason: `unknown task ${body.task}` }, 400);
      const runId = crypto.randomUUID();
      const { simulateOutput, ...task } = body;
      const rec = await env.DocumentAgent.getByName(runId).start(runId, task, { simulateOutput: !!simulateOutput, seedBogus: !!(body as { seedBogus?: boolean }).seedBogus });
      return json(rec, rec.status === "refused" ? 403 : 202);
    }

    if (parts[1] === "tasks" && parts[2] && UUID.test(parts[2])) {
      const runId = parts[2];
      const rec = await legacyRun(env, runId);
      if (rec === "unknown") return json({ error: "ownership could not be established; refused" }, 503);
      if (!rec) return json({ error: "unknown run" }, 404);
      const stub = env.DocumentAgent.getByName(runId);
      if (req.method === "GET" && !parts[3]) return json(rec);
      if (req.method === "GET" && parts[3] === "usage") return stub.operatorUsage().then((u) => json(u), () => json({ error: "unknown run" }, 404));
      if (req.method === "POST" && parts[3] === "abort") return stub.operatorAbort().then((aborted) => json({ aborted }), () => json({ error: "unknown run" }, 404));
      if (req.method === "GET" && parts[3] === "artifacts" && parts[4]) {
        const name = decodeURIComponent(parts[4]);
        const art = rec.artifacts.find((a) => a.name === name);
        if (!art) return json({ error: "no such artifact" }, 404);
        const obj = await env.MIRA_FILES.get(art.r2Key);
        if (!obj) return json({ error: "artifact missing from storage" }, 410);
        const ext = name.split(".").pop()?.toLowerCase() ?? "";
        return new Response(obj.body, {
          headers: {
            "content-type": TYPES[ext] ?? "application/octet-stream",
            "content-length": String(art.size),
            "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
            "x-mira-sha256": art.sha256
          }
        });
      }
    }

    // Operator container hygiene (metadata only): inspect a run's container, or stop it when the run is terminal with its artifacts persisted.
    if (parts[1] === "admin" && parts[2] === "runs" && parts[3] && /^((judge|rev)-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(parts[3]) && parts[4] === "container" && !parts[5]) {
      const stub = env.DocumentAgent.getByName(parts[3]);
      if (req.method === "GET") return json(await stub.containerState());
      if (req.method === "POST") return json(await stub.releaseIdle());
    }

    // Operator container sweep (metadata only): every Writer, Judge and revision run of every Studio and Product case; reports running
    // containers and, with ?release=1, stops those whose runs are terminal (releaseIdle). Records and artifacts are never touched.
    if (parts[1] === "admin" && parts[2] === "containers" && parts[3] === "sweep" && !parts[4] && req.method === "POST") {
      const release = url.searchParams.get("release") === "1";
      const caseIds = new Set<string>();
      let cursor: string | undefined;
      do {
        const page = await env.MIRA_FILES.list({ prefix: "studio/index/", limit: 1000, ...(cursor ? { cursor } : {}) });
        for (const o of page.objects) { const m = /(case-[0-9a-f-]{36})/.exec(o.key); if (m) caseIds.add(m[1]!); }
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
      for (const o of await env.MiraDirectory.getByName("directory").organizationIds().catch(() => [])) {
        for (const c of await env.MiraOrganization.getByName(o.id).activityCases().catch(() => [])) caseIds.add(c.caseId);
      }
      let runs = 0;
      const running: unknown[] = [];
      for (const caseId of caseIds) {
        const view = await env.CaseLedger.getByName(caseId).accountingView().catch(() => null);
        for (const r of view?.runs ?? []) {
          if (!["writer", "judge", "revision"].includes(r.role)) continue;
          runs++;
          const stub = env.DocumentAgent.getByName(r.runId);
          const st = await stub.containerState().catch(() => null);
          if (!st?.containerRunning) continue;
          running.push({ caseId, runId: r.runId, role: r.role, ...(release && st.run?.terminal ? await stub.releaseIdle() : st) });
        }
      }
      return json({ cases: caseIds.size, runs, running, released: release });
    }

    // Simulated-usage self-test of the case ledger and spending guard (admin token, echo runtime only; no model, no container).
    if (parts[1] === "admin" && parts[2] === "selftest" && req.method === "POST") {
      if (env.MIRA_RUNTIME === "claude") return json({ error: "echo-only" }, 403);
      return json(await selfTest(env));
    }

    // Operator-only: replace an UNKNOWN spend (lost execution, unreadable usage, uncertain start) with a known amount, with a mandatory reason and
    // evidence. Refused while the run may still be active. Idempotent for the same amount. See docs/development.md "Operator reconciliation".
    if (parts[1] === "admin" && parts[2] === "reconcile" && req.method === "POST") {
      const input = recoveryInput(await req.json().catch(() => null));
      if (!input || !UUID.test(input.runId)) return json({ error: "caseId, runId, costUsd (number), reason (string) and evidence (string) required" }, 400);
      // PF-06: product cases are reconciled only through /api/admin/product/recovery (metadata only); Think entries only through the paired route.
      const refused = await operatorRefusal(env, { caseId: input.caseId, runId: input.runId }, json({ error: "unknown case" }, 404));
      if (refused) return refused;
      // N-02: the booking and the input are validated first (Studio Writer, Judge and Revision entries); CV-02: then an absent record's
      // dispatch authority is withdrawn (bound to this case and run); unreachable counts as possibly active.
      const invalid = await writerRecoveryRefusal(env, input, ["writer", "judge", "revision"]);
      if (invalid) return invalid;
      const runActive = await writerMayRun(env, input.caseId, input.runId);
      try {
        const { caseId: _c, ...rest } = input;
        const r = await env.CaseLedger.getByName(input.caseId).reconcile({ ...rest, runActive });
        return json(r, r.ok ? 200 : 409);
      } catch { return json({ error: "unknown case" }, 404); }
    }

    // Operator-only: Think request accounting (case id + think run id). Reconcile applies one audited amount to BOTH ledgers; flush re-delivers any
    // settlement that was not acknowledged; requests lists the structured request records (identities, config, invocations, usage; no prose).
    if (parts[1] === "admin" && parts[2] === "think" && parts[3] && /^case-[0-9a-f-]{36}$/.test(parts[3])) {
      const refused = await operatorRefusal(env, { caseId: parts[3] }, json({ error: "not found" }, 404));
      if (refused) return refused;
      // RPC result types of the request record are deep; the admin routes treat them as JSON.
      const agent = env.ProjectAgent.getByName(parts[3]) as unknown as { requests(): Promise<string[]>; requestRecord(id: string): Promise<unknown>; flushSettlements(): Promise<unknown>; reconcileRequest(a: { runId: string; costUsd: number; reason: string; evidence: string }): Promise<{ ok: boolean }> };
      if (req.method === "GET" && parts[4] === "requests") {
        const ids = await agent.requests();
        return json({ requests: await Promise.all(ids.map((id) => agent.requestRecord(id))) });
      }
      if (req.method === "POST" && parts[4] === "flush") return json(await agent.flushSettlements());
      if (req.method === "POST" && parts[4] === "reconcile") {
        const b = (await req.json().catch(() => null)) as { runId?: string; costUsd?: number; reason?: string; evidence?: string } | null;
        if (!b?.runId || !/^think-[0-9a-f-]{36}$/.test(b.runId) || typeof b.costUsd !== "number") return json({ error: "runId (think-...), costUsd (number), reason and evidence required" }, 400);
        const r = await agent.reconcileRequest({ runId: b.runId, costUsd: b.costUsd, reason: String(b.reason ?? ""), evidence: String(b.evidence ?? "") });
        return json(r, r.ok ? 200 : 409);
      }
    }

    // Operator-only read of a case's accounting (runs, spend, uncertain flags, the reconciliation audit records). Admin token only.
    if (parts[1] === "admin" && parts[2] === "ledger" && parts[3] && /^(case-[0-9a-f-]{36}|experiment-[a-z0-9-]{1,30})$/.test(parts[3]) && req.method === "GET") {
      const refused = await operatorRefusal(env, { caseId: parts[3] }, json({ error: "ledger_not_found", id: parts[3] }, 404));
      if (refused) return refused;
      try {
        const view = await env.CaseLedger.getByName(parts[3]).accountingView();
        return view ? json(view) : json({ error: "ledger_not_found", id: parts[3] }, 404);
      } catch { return json({ error: "ledger_unavailable" }, 503); }
    }

    // Operator-only destructive route: erase one test case (records, uploads, run artifacts, previews, traces). Never reachable with the
    // Studio token. Requires the case id repeated as confirmation; refuses protected evaluation baselines.
    if (parts[1] === "admin" && parts[2] === "case-purge" && req.method === "POST") {
      const b = (await req.json().catch(() => null)) as { caseId?: string; confirm?: string } | null;
      if (!b?.caseId || !/^case-[0-9a-f-]{36}$/.test(b.caseId) || b.confirm !== b.caseId) return json({ error: "caseId and confirm (same value) required" }, 400);
      const refused = await operatorRefusal(env, { caseId: b.caseId }, json({ error: "unknown case" }, 409));
      if (refused) return refused;
      let gone: { runIds: string[]; inputKeys: string[] };
      try { gone = await env.CaseLedger.getByName(b.caseId).purge(); } catch (e) { return json({ error: (e as Error).message === "protected_case" ? "protected evaluation baseline: refused" : "unknown case" }, 409); }
      let deleted = 0;
      const wipe = async (prefix: string) => {
        for (let cursor: string | undefined; ; ) {
          const page = await env.MIRA_FILES.list({ prefix, limit: 500, ...(cursor ? { cursor } : {}) });
          if (page.objects.length) { await env.MIRA_FILES.delete(page.objects.map((o) => o.key)); deleted += page.objects.length; }
          if (!page.truncated) break;
          cursor = page.cursor;
        }
      };
      for (const id of gone.runIds) { await env.DocumentAgent.getByName(id).purge().catch(() => undefined); await wipe(`runs/${id}/`); }
      await wipe(`studio/${b.caseId}/`);
      await env.MIRA_FILES.delete(`studio/index/${b.caseId}.json`);
      return json({ purged: b.caseId, runs: gone.runIds.length, objectsDeleted: deleted });
    }

    // Admin: register a finished run (the preserved Gate 2 baseline) in a Studio case. Moves no data and starts nothing.
    if (parts[1] === "admin" && parts[2] === "import-run" && req.method === "POST") {
      const b = (await req.json().catch(() => null)) as { caseId?: string; runId?: string; instructions?: string; inputNames?: string[]; spentUsd?: number; role?: "writer" } | null;
      if (!b?.caseId || !b.runId || !b.instructions || !Array.isArray(b.inputNames) || typeof b.spentUsd !== "number") return json({ error: "caseId, runId, instructions, inputNames, spentUsd required" }, 400);
      const refused = await operatorRefusal(env, { caseId: b.caseId }, json({ error: "not found" }, 404));
      if (refused) return refused;
      const rec = await legacyRun(env, b.runId);
      if (rec === "unknown") return json({ error: "ownership could not be established; refused" }, 503);
      if (!rec) return json({ error: "not found" }, 404);
      if (!rec.artifactsAvailable) return json({ error: "run has no collected artifacts" }, 409);
      await env.CaseLedger.getByName(b.caseId).importRun({ runId: b.runId, role: "writer", label: "imported baseline", task: rec.task, instructions: b.instructions, inputNames: b.inputNames, spentUsd: b.spentUsd });
      return json({ imported: b.runId, artifacts: rec.artifacts.filter((a) => a.kind === "deliverable").map((a) => ({ name: a.name, sha256: a.sha256 })) });
    }

    // Platform operator bootstrap for the product (admin token): creates an organization and its first owner's invitation, or a public
    // institution reference identity. Grants the operator no membership and no access to any organization's content.
    if (parts[1] === "admin" && parts[2] === "product" && (parts[3] === "orgs" || parts[3] === "institutions") && req.method === "POST" && !parts[4]) {
      const b = (await req.json().catch(() => null)) as { name?: string; ownerEmail?: string; country?: string } | null;
      const dir = env.MiraDirectory.getByName("directory");
      if (parts[3] === "orgs") {
        if (!b?.name?.trim() || !/^[^\s@]+@[^\s@]+$/.test(b.ownerEmail ?? "")) return json({ error: "name and ownerEmail required" }, 400);
        const orgId = `o-${crypto.randomUUID()}`;
        const r = await env.MiraOrganization.getByName(orgId).bootstrap(orgId, b.name.trim(), b.ownerEmail!);
        if (!r.ok) return json({ error: r.error }, r.status);
        await dir.addOrganization(orgId, b.name.trim().slice(0, 120));
        await dir.indexInvitation(r.invitationId, b.ownerEmail!, orgId);
        return json({ orgId, ownerInvitation: r.invitationId }, 201);
      }
      if (parts[3] === "institutions") {
        if (!b?.name?.trim()) return json({ error: "name required" }, 400);
        return json({ institutionId: await dir.addInstitution(b.name.trim(), b.country ?? null) }, 201);
      }
    }

    // PF-06: Product activity for the deployment quiescence check, metadata only (ids, roles, states; no titles, content or names).
    // Incomplete when any organization, conversation index or ledger could not be read: then 503, never "no activity".
    if (parts[1] === "admin" && parts[2] === "product" && parts[3] === "activity" && !parts[4] && req.method === "GET") {
      const r = await productActivity(env);
      return json(r, r.complete ? 200 : 503);
    }
    // PF-06: scoped Product recovery. Reconciles one unknown-spend entry of a product case, keeping the coupled records together: a Writer
    // entry through the case ledger (refused while its run may be active), a Think entry through the paired request/case/experiment
    // settlement. The operator sees metadata only; nothing here reads or returns conversation or document content.
    if (parts[1] === "admin" && parts[2] === "product" && parts[3] === "recovery" && !parts[4] && req.method === "POST") {
      const v = recoveryInput(await req.json().catch(() => null));
      if (!v) return json({ error: "caseId, runId, costUsd (number), reason (string) and evidence (string) required" }, 400);
      const b = v;
      const tenancy = await caseTenancy(env, b.caseId);
      if (tenancy === "unknown") return json({ error: "ownership could not be established; refused" }, 503);
      if (tenancy !== "tenant") return json({ error: "not a product case (use the operator reconciliation routes)" }, 404);
      const input: RecoveryInput = { runId: b.runId, costUsd: b.costUsd, reason: b.reason, evidence: b.evidence };
      if (/^think-[0-9a-f-]{36}$/.test(b.runId)) {
        const r = await (env.ProjectAgent.getByName(b.caseId) as unknown as { reconcileRequest(a: typeof input): Promise<{ ok: boolean; reason?: string; ledgers?: unknown }> }).reconcileRequest(input);
        return json({ ok: r.ok, kind: "think", ...(r.reason ? { reason: r.reason } : {}), ledgers: r.ledgers ?? null }, r.ok ? 200 : 409);
      }
      if (!UUID.test(b.runId)) return json({ error: "runId must be a Writer run id or think-<uuid>" }, 400);
      const rec = await env.DocumentAgent.getByName(b.runId).status().catch(() => undefined);
      if (rec && rec.caseId !== b.caseId) return json({ error: "run does not belong to this case" }, 409);
      // N-02: nothing irreversible before the booking and the input are validated against THIS case's ledger.
      const invalid = await writerRecoveryRefusal(env, { caseId: b.caseId, ...input });
      if (invalid) { const d = await invalid.json() as Record<string, unknown>; return json({ ...d, kind: "writer" }, invalid.status); }
      // CV-02: a booked run without a record may still be dispatched (the reservation precedes the record): its dispatch authority is
      // withdrawn irrevocably (bound to this case and run) before anything is reconciled; an existing record must be terminal.
      const runActive = rec === undefined ? true : await writerMayRun(env, b.caseId, b.runId);
      const r = await env.CaseLedger.getByName(b.caseId).reconcile({ ...input, runActive }).catch(() => ({ ok: false as const, reason: "ledger_unavailable" }));
      return json(r.ok ? { ok: true, kind: "writer", applied: r.applied, record: r.record } : { ok: false, kind: "writer", reason: r.reason }, r.ok ? 200 : 409);
    }
    // Pilot.4 review F4/F7: an unknown-spend utility or transcription entry (util-*, stt-*) of the pilot experiment ledger. These calls are
    // synchronous within one invocation, so an entry is reconcilable once its outcome is recorded as unknown (settled unreconciled, or
    // flagged uncertain by the lost-transcription sweep); a still-open entry may be running and is refused. Metadata only.
    if (parts[1] === "admin" && parts[2] === "product" && parts[3] === "utility-recovery" && !parts[4] && req.method === "POST") {
      const x = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      const xid = (env as { MIRA_THINK_EXPERIMENT_ID?: string }).MIRA_THINK_EXPERIMENT_ID;
      if (!xid) return json({ error: "no pilot experiment ledger in this environment" }, 404);
      if (!x || typeof x.runId !== "string" || !/^(util|stt)-[0-9a-f-]{36}$/.test(x.runId) || typeof x.costUsd !== "number" || !Number.isFinite(x.costUsd) || typeof x.reason !== "string" || typeof x.evidence !== "string")
        return json({ error: "runId (util-<uuid> or stt-<uuid>), costUsd (number), reason and evidence required" }, 400);
      const L = env.CaseLedger.getByName(`experiment-${xid}`);
      const entry = (await L.view().catch(() => null))?.runs.find((r) => r.runId === x.runId);
      if (!entry || entry.role !== "utility") return json({ ok: false, reason: "unknown_run" }, 409);
      const r = await L.reconcile({ runId: x.runId, costUsd: x.costUsd, reason: x.reason, evidence: x.evidence, runActive: !entry.settled && !entry.uncertain })
        .catch(() => ({ ok: false as const, reason: "ledger_unavailable" }));
      return json(r, r.ok ? 200 : 409);
    }
    // Owner recovery (PF-05): revoke an outstanding invitation, or issue a new owner invitation when the organization has no active owner.
    if (parts[1] === "admin" && parts[2] === "product" && parts[3] === "orgs" && parts[4] && /^o-[0-9a-f-]{36}$/.test(parts[4]) && req.method === "POST") {
      const org = env.MiraOrganization.getByName(parts[4]);
      const b = (await req.json().catch(() => null)) as { invitationId?: string; ownerEmail?: string } | null;
      if (parts[5] === "revoke-invitation" && b?.invitationId) { const r = await org.platformRevokeInvitation(b.invitationId); return json(r, r.ok ? 200 : r.status); }
      if (parts[5] === "owner-invitation" && /^[^\s@]+@[^\s@]+$/.test(b?.ownerEmail ?? "")) {
        const r = await org.platformOwnerInvitation(b!.ownerEmail!);
        if (!r.ok) return json({ error: r.error }, r.status);
        await env.MiraDirectory.getByName("directory").indexInvitation(r.invitationId, b!.ownerEmail!, parts[4]);
        return json({ ownerInvitation: r.invitationId }, 201);
      }
      return json({ error: "not found" }, 404);
    }

    // Template snapshot admin (bearer-authed above). The template DO always runs the echo adapter: no model, no credentials.
    if (parts[1] === "admin" && parts[2] === "template" && req.method === "POST") {
      const tpl = env.DocumentAgent.getByName("template-setup");
      if (parts[3] === "build") return json(await tpl.templateBuild());
      if (parts[3] === "reset") return json({ reset: await tpl.templateReset().then(() => true) });
      if (parts[3] === "state") return json(await tpl.templateState());
      if (parts[3] === "corrupt" && env.MIRA_RUNTIME !== "claude") {
        const mode = url.searchParams.get("mode") === "age" ? "age" : "id";
        return json({ corrupted: mode, ok: await tpl.templateCorrupt(mode).then(() => true) });
      }
    }

    // Echo-only measurement routes (bearer-authed above; refused unless MIRA_RUNTIME is echo). Fixed actions, no exec passthrough.
    if (parts[1] === "echo" && parts[2] && UUID.test(parts[2]) && parts[3] && req.method === "POST") {
      if (env.MIRA_RUNTIME === "claude") return json({ error: "echo-only" }, 403);
      const owned = await legacyRun(env, parts[2]);
      if (owned === "unknown") return json({ error: "ownership could not be established; refused" }, 503);
      if (!owned) return json({ error: "not found" }, 404);
      const stub = env.DocumentAgent.getByName(parts[2]); // each echo action re-checks positive legacy ownership inside the agent
      switch (parts[3]) {
        case "state": return json(await stub.echoState());
        case "stop": return json(await stub.echoStop());
        case "wake": return json(await stub.echoWake(crypto.randomUUID()));
        case "diag": if (!["skills", "capture", "render", "isolation"].includes(parts[4] ?? "")) return json({ error: "unknown diagnostic kind" }, 400);
          return json(await stub.echoDiag(parts[4] as "skills" | "capture" | "render" | "isolation", url.searchParams.get("name") ?? undefined, url.searchParams.get("disallow") ?? undefined));
        case "clicheck": return json(await stub.echoCliCheck());
        case "rerun": return json(await stub.echoRerun());
      }
    }

    // POST /api/project/ask  -> Project Agent path (open-ended requests)
    if (req.method === "POST" && parts[1] === "project" && parts[2] === "ask") {
      const body = (await req.json().catch(() => null)) as { study?: string; text?: string; idempotencyKey?: string } | null;
      if (!body?.text) return json({ error: "text required" }, 400);
      const refused = await operatorRefusal(env, { caseId: body.study }, json({ error: "not found" }, 404));
      if (refused) return refused;
      const stub = env.ProjectAgent.getByName(body.study ?? "default");
      return json(await stub.ask(body.text, body.idempotencyKey ?? crypto.randomUUID()), 202);
    }

    return json({ error: "not found" }, 404);
  }
} satisfies ExportedHandler<Env>;
