// Studio API: reachable only with the Studio token (see auth.ts). Authorization is server-side and record-based: a browser reaches
// a file only through a case's records (never by an arbitrary storage key). Nothing here can change the runtime configuration,
// the paid gate or the budgets; the only inputs are the case, its files and the owner's task text.
import { originalsEnabled, workspaceProfileReady } from "../runtime/think-accounting";
import { limitsOf } from "./limits";
export { limitsOf };
import { UTILITIES, unavailableReason } from "../utilities/contracts";
import { readUtilityRecord, startUtility } from "../utilities/service";
import { budgetOf, type CaseState } from "./case";
import { checkLegacyText, sourceAvailability } from "./think-sources";
import { json, CASE_ID, ledger, agent, runView, utilityRunView, studioConfig } from "./http";
import { type ProductCaseContext, type AdmittedSettings } from "./run-start";
import { judgeView } from "./review-support";
import type { StudioRoute } from "./routes/context";
import { caseFileRoutes } from "./routes/files";
import { thinkRoutes } from "./routes/think";
import { writerRoutes } from "./routes/writer";
import { judgeRoutes } from "./routes/judge";
import { productRevisionRoutes, revisionRoutes } from "./routes/revision";
import { runRoutes } from "./routes/runs";
export { type ProductCaseContext, type AdmittedSettings } from "./run-start";
export { studioConfig } from "./http";

export async function handleStudio(req: Request, env: Env, url: URL, internal?: ProductCaseContext): Promise<Response> {
  // Routes match exact segments. An empty segment ("//" or a trailing "/") is malformed and never collapses into a valid route.
  const raw = url.pathname.split("/");
  if (raw[0] !== "" || raw.slice(1).some((segment) => segment === "")) return json({ error: "not found" }, 404);
  const parts = raw.slice(1); // ["api","studio",...]
  const [, , route, caseId, sub, subId, sub2, sub3] = parts;
  const m = req.method;

  if (m === "GET" && route === "status" && parts.length === 3) return json(studioConfig(env));

  // Utility catalog (direct invocation form is rendered from these contracts)
  if (m === "GET" && route === "utilities" && parts.length === 3) {
    const runtime = env.MIRA_RUNTIME === "claude" ? "claude" : "echo";
    return json({ utilities: Object.values(UTILITIES).map((u) => ({ id: u.id, titleKo: u.titleKo, titleEn: u.titleEn, descriptionKo: u.descriptionKo, descriptionEn: u.descriptionEn, risk: u.risk, executors: u.executors, judge: u.judge, inputs: u.inputs, params: u.params, outputs: u.outputs, available: unavailableReason(u, runtime) === null, unavailableReason: unavailableReason(u, runtime) })) });
  }

  if (route !== "cases") return json({ error: "not found" }, 404);

  // ---- list / create ------------------------------------------------------------------------------------
  if (!caseId) {
    if (m === "GET") {
      const listed = await env.MIRA_FILES.list({ prefix: "studio/index/", limit: 200 });
      const items = await Promise.all(listed.objects.map(async (o) => { try { return JSON.parse(await (await env.MIRA_FILES.get(o.key))!.text()); } catch { return null; } }));
      // Only real cases are listed: internal ledgers (experiment envelopes, including entries indexed by earlier versions) are never shown or readable here.
      return json({ cases: items.filter((x) => x && CASE_ID.test(String(x.id))).sort((a, b) => b.createdAt - a.createdAt) });
    }
    if (m === "POST") {
      const body = (await req.json().catch(() => null)) as { title?: string } | null;
      const title = (body?.title ?? "").trim().slice(0, 120) || "새 케이스";
      const id = `case-${crypto.randomUUID()}`;
      await ledger(env, id).create(id, title);
      return json({ id, title }, 201);
    }
    return json({ error: "method not allowed" }, 405);
  }

  if (!CASE_ID.test(caseId)) return json({ error: "not found" }, 404);
  const L = ledger(env, caseId);
  let c: CaseState;
  try { c = await L.view(); } catch { return json({ error: "unknown case" }, 404); }
  if (c.tenant && internal?.productCase !== caseId) return json({ error: "unknown case" }, 404); // tenant content: product API only
  const limits = limitsOf(env);

  // ---- case view ----------------------------------------------------------------------------------------
  if (m === "GET" && !sub) {
    const runs = await Promise.all(c.runs.map(async (r) => {
      if (r.role === "utility") { const u = await readUtilityRecord(env, caseId, r.runId).catch(() => null); return u ? utilityRunView(u, r) : { runId: r.runId, role: r.role, status: "unknown", ledger: r }; }
      if (r.role === "think") {
        const think = env.ProjectAgent.getByName(caseId);
        const execution = await think.recordedRun(r.runId).catch(() => null);
        const art = execution?.artifact;
        return { runId: r.runId, role: r.role, status: execution?.state ?? "unknown", elapsedMs: execution?.elapsedMs ?? null,
          finished: r.settled, ledger: r, artifacts: art ? [art] : [] };
      }
      const rec = await agent(env, r.runId).status().catch(() => null);
      if (!rec) return { runId: r.runId, role: r.role, status: "unknown", ledger: r };
      const view = runView(rec, r);
      // A finished Judge run carries its validated findings, so the case page can show them (the same reader as the single-run view).
      if (r.role !== "judge" || !view.finished) return view;
      return { ...view, ...await judgeView(env, rec, r, view.artifactsUsable) };
    }));
    c = await L.view();
    const files = (await checkLegacyText(env.MIRA_FILES, caseId, c.files)).map((file) => sourceAvailability(file, originalsEnabled(env) && workspaceProfileReady(env)));
    return json({ id: c.id, title: c.title, createdAt: c.createdAt, files, acks: c.acks.map((a) => ({ at: a.at, expiresAt: a.expiresAt, remaining: a.remaining })), budget: budgetOf(c, limits.perCaseUsd), runs });
  }

  const rc: StudioRoute = { req, env, url, internal, parts, caseId, sub, subId, sub2, sub3, m, L, c, limits };
  const caseFile = await caseFileRoutes(rc);
  if (caseFile) return caseFile;

  const think = await thinkRoutes(rc);
  if (think) return think;

  // ---- start a utility run (direct invocation, no Think) -----------------------------------------------------
  if (m === "POST" && sub === "utilities" && subId && sub2 === "runs") {
    const body = (await req.json().catch(() => null)) as { files?: string[]; params?: Record<string, string> } | null;
    const files = Array.isArray(body?.files) ? body!.files.map(String) : [];
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(body?.params ?? {})) if (typeof v === "string") params[k] = v.slice(0, 4000);
    const r = await startUtility({ env, caseState: c, limits, utilityId: subId, files, params });
    if (!r.ok) return json({ error: r.error, ...(r.reason ? { reason: r.reason } : {}), ...(r.remainingUsd !== undefined ? { remainingUsd: r.remainingUsd } : {}) }, r.status as 400);
    return json({ runId: r.runId, role: "utility", status: r.record.status, outcome: r.record.outcome }, 202);
  }

  const writer = await writerRoutes(rc);
  if (writer) return writer;

  const judge = await judgeRoutes(rc);
  if (judge) return judge;

  const productRevision = await productRevisionRoutes(rc);
  if (productRevision) return productRevision;

  const revision = await revisionRoutes(rc);
  if (revision) return revision;

  const run = await runRoutes(rc);
  if (run) return run;
  return json({ error: "not found" }, 404);
}

