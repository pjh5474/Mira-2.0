import { DocumentAgent } from "./agents/document-agent";
import { ProjectAgent } from "./agents/project-agent";
import { checkGate } from "./runtime/gate";
import { isTerminal, paidStartRefusal } from "./runtime/lifecycle";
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
import { serveProductStatic } from "./product/static";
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
async function isTenantCase(env: Env, id: string | undefined): Promise<boolean> {
  if (!id || !/^case-[0-9a-f-]{36}$/.test(id)) return false;
  const c = await env.CaseLedger.getByName(id).view().catch(() => null);
  return !!c?.tenant;
}
async function isTenantRun(env: Env, runId: string): Promise<boolean> {
  const rec = await env.DocumentAgent.getByName(runId).status().catch(() => null);
  return !!rec?.caseId && await isTenantCase(env, rec.caseId);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    // Agents are deliberately NOT exposed through routeAgentRequest: every path goes through one of two disjoint auth checks.
    const url = new URL(req.url);
    // 1. The Studio page and its script/style are public static files and contain no secret.
    const page = serveStatic(req, url.pathname) ?? serveProductStatic(req, url.pathname);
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
      if (await isTenantRun(env, runId)) return json({ error: "unknown run" }, 404);
      const stub = env.DocumentAgent.getByName(runId);
      if (req.method === "GET" && !parts[3]) {
        const rec = await stub.status();
        return rec ? json(rec) : json({ error: "unknown run" }, 404);
      }
      if (req.method === "GET" && parts[3] === "usage") return json(await stub.usageNow());
      if (req.method === "POST" && parts[3] === "abort") return json({ aborted: await stub.abort() });
      if (req.method === "GET" && parts[3] === "artifacts" && parts[4]) {
        const name = decodeURIComponent(parts[4]);
        const rec = await stub.status();
        const art = rec?.artifacts.find((a) => a.name === name);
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

    // Simulated-usage self-test of the case ledger and spending guard (admin token, echo runtime only; no model, no container).
    if (parts[1] === "admin" && parts[2] === "selftest" && req.method === "POST") {
      if (env.MIRA_RUNTIME === "claude") return json({ error: "echo-only" }, 403);
      return json(await selfTest(env));
    }

    // Operator-only: replace an UNKNOWN spend (lost execution, unreadable usage, uncertain start) with a known amount, with a mandatory reason and
    // evidence. Refused while the run may still be active. Idempotent for the same amount. See docs/development.md "Operator reconciliation".
    if (parts[1] === "admin" && parts[2] === "reconcile" && req.method === "POST") {
      const b = (await req.json().catch(() => null)) as { caseId?: string; runId?: string; costUsd?: number; reason?: string; evidence?: string } | null;
      if (!b?.caseId || !/^case-[0-9a-f-]{36}$/.test(b.caseId) || !b.runId || !UUID.test(b.runId) || typeof b.costUsd !== "number") return json({ error: "caseId, runId, costUsd (number), reason and evidence required" }, 400);
      // An unreadable run is treated as possibly active.
      const rec = await env.DocumentAgent.getByName(b.runId).status().catch(() => undefined);
      const runActive = rec === undefined ? true : rec !== null && !isTerminal(rec);
      try {
        const r = await env.CaseLedger.getByName(b.caseId).reconcile({ runId: b.runId, costUsd: b.costUsd, reason: String(b.reason ?? ""), evidence: String(b.evidence ?? ""), runActive });
        return json(r, r.ok ? 200 : 409);
      } catch { return json({ error: "unknown case" }, 404); }
    }

    // Operator-only: Think request accounting (case id + think run id). Reconcile applies one audited amount to BOTH ledgers; flush re-delivers any
    // settlement that was not acknowledged; requests lists the structured request records (identities, config, invocations, usage; no prose).
    if (parts[1] === "admin" && parts[2] === "think" && parts[3] && /^case-[0-9a-f-]{36}$/.test(parts[3])) {
      if (await isTenantCase(env, parts[3])) return json({ error: "not found" }, 404);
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
      if (await isTenantCase(env, parts[3])) return json({ error: "ledger_not_found", id: parts[3] }, 404);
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
      if (await isTenantCase(env, b.caseId)) return json({ error: "unknown case" }, 409);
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
      if (await isTenantCase(env, b.caseId) || await isTenantRun(env, b.runId)) return json({ error: "not found" }, 404);
      const rec = await env.DocumentAgent.getByName(b.runId).status();
      if (!rec?.artifactsAvailable) return json({ error: "run has no collected artifacts" }, 409);
      await env.CaseLedger.getByName(b.caseId).importRun({ runId: b.runId, role: "writer", label: "imported baseline", task: rec.task, instructions: b.instructions, inputNames: b.inputNames, spentUsd: b.spentUsd });
      return json({ imported: b.runId, artifacts: rec.artifacts.filter((a) => a.kind === "deliverable").map((a) => ({ name: a.name, sha256: a.sha256 })) });
    }

    // Platform operator bootstrap for the product (admin token): creates an organization and its first owner's invitation, or a public
    // institution reference identity. Grants the operator no membership and no access to any organization's content.
    if (parts[1] === "admin" && parts[2] === "product" && req.method === "POST" && !parts[4]) {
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
      if (await isTenantRun(env, parts[2])) return json({ error: "not found" }, 404);
      const stub = env.DocumentAgent.getByName(parts[2]);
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
      if (await isTenantCase(env, body.study)) return json({ error: "not found" }, 404);
      const stub = env.ProjectAgent.getByName(body.study ?? "default");
      return json(await stub.ask(body.text, body.idempotencyKey ?? crypto.randomUUID()), 202);
    }

    return json({ error: "not found" }, 404);
  }
} satisfies ExportedHandler<Env>;
