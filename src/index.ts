import { DocumentAgent } from "./agents/document-agent";
import { ProjectAgent } from "./agents/project-agent";
import { checkGate } from "./runtime/gate";
import { adminAuthorized, studioAuthorized } from "./studio/auth";
import { handleStudio } from "./studio/api";
import { selfTest } from "./studio/selftest";
import { serveStatic } from "./studio/static";
import { TASK_SKILLS } from "./tasks/skills";
import type { TaskRequest } from "./tasks/types";

// ContainerEgress adds credentials to model requests outside the container; it must be exported from the main module.
export { ContainerEgress } from "agents/harness/container";
import { CaseLedger } from "./studio/case";
export { CaseLedger, DocumentAgent, ProjectAgent };

const UUID = /^[0-9a-f-]{36}$/;
const MAX_UPLOAD = 50 * 1024 * 1024;
const TYPES: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
  md: "text/markdown; charset=utf-8"
};

const json = (data: unknown, status = 200) => Response.json(data, { status });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    // Agents are deliberately NOT exposed through routeAgentRequest: every path goes through one of two disjoint auth checks.
    const url = new URL(req.url);
    // 1. The Studio page and its script/style are public static files and contain no secret.
    const page = serveStatic(req, url.pathname);
    if (page) return page;
    // 2. /api/studio/* accepts ONLY the Studio token; the admin token does not open it.
    if (url.pathname.startsWith("/api/studio/")) {
      if (!(await studioAuthorized(req, env))) return json({ error: "unauthorized" }, 401);
      return handleStudio(req, env, url);
    }
    // 3. Everything else accepts ONLY the admin token; the Studio token does not open it.
    if (!(await adminAuthorized(req, env))) return json({ error: "unauthorized" }, 401);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] !== "api") return json({ error: "not found" }, 404);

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
      const stub = env.ProjectAgent.getByName(body.study ?? "default");
      return json(await stub.ask(body.text, body.idempotencyKey ?? crypto.randomUUID()), 202);
    }

    return json({ error: "not found" }, 404);
  }
} satisfies ExportedHandler<Env>;
