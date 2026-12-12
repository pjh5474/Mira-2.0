import { readUtilityRecord } from "../../utilities/service";
import { budgetOf } from "../case";
import { digest, readPublishedWorkbook, timelineName, workspaceWorkbookName, XLSX_MIME } from "../../utilities/timeline/think-workbook";
import { json, RUN_ID, agent, runView, utilityRunView, TYPES } from "../http";
import { judgeView } from "../review-support";
import type { StudioRoute } from "./context";

export async function runRoutes({ env, internal, parts, caseId, sub, subId, sub2, sub3, m, L, c, limits }: StudioRoute): Promise<Response | undefined> {
  // ---- one run: view, abort, download ----------------------------------------------------------------------------
  if (m === "GET" && sub === "runs" && subId && /^think-[0-9a-f-]{36}$/.test(subId) && sub2 === "artifacts" && (sub3 === timelineName || sub3 === workspaceWorkbookName) && parts.length === 8) {
    const task = sub3 === timelineName ? "document-timeline" : "clinical-workspace";
    if (!c.runs.some((r) => r.runId === subId && r.role === "think" && r.task === task && r.settled && !r.unreconciled && !r.uncertain)) return json({ error: "no settled Think run in this case" }, 404);
    const art = await env.ProjectAgent.getByName(caseId).timelineArtifact(subId);
    if (!art || art.name !== sub3) return json({ error: "no published workbook" }, 404);
    const stored = await readPublishedWorkbook(env.MIRA_FILES, caseId, subId, art);
    if (!stored.ok) return json({ error: stored.error }, 410);
    return new Response(stored.bytes, { headers: { "content-type": XLSX_MIME, "content-length": String(art.size),
      "x-content-type-options": "nosniff", "cache-control": "no-store", "x-mira-sha256": art.sha256,
      "content-disposition": `attachment; filename="${art.name}"` } });
  }
  if (sub === "runs" && subId && RUN_ID.test(subId)) {
    const entry = c.runs.find((r) => r.runId === subId);
    if (!entry) return json({ error: "unknown run in this case" }, 404); // record-based: a run id from another case is refused
    if (entry.role === "utility") {
      const u = await readUtilityRecord(env, caseId, subId);
      if (!u) return json({ error: "unknown run" }, 404);
      if (m === "GET" && !sub2) return json({ ...utilityRunView(u, (await L.view()).runs.find((r) => r.runId === subId)), caseBudget: budgetOf(await L.view(), limits.perCaseUsd) });
      if (m === "POST" && sub2 === "abort") return json({ aborted: false });
      if (m === "GET" && sub2 === "artifacts" && sub3) {
        const name = decodeURIComponent(sub3);
        const art = u.artifacts.find((a) => a.name === name);
        const obj = art ? await env.MIRA_FILES.get(art.r2Key) : null;
        if (!art || !obj) return json({ error: "no such artifact" }, 404);
        return new Response(obj.body, { headers: { "content-type": TYPES[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream", "content-length": String(obj.size), "x-content-type-options": "nosniff", "cache-control": "no-store", "x-mira-sha256": art.sha256, "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
      }
      return json({ error: "not found" }, 404);
    }
    if (entry.role === "think") return json({ error: "not found" }, 404);
    const stub = agent(env, subId);
    if (m === "GET" && !sub2) {
      const rec = await stub.status();
      if (!rec) return json({ error: "unknown run" }, 404);
      const view = runView(rec, (await L.view()).runs.find((r) => r.runId === subId));
      return json({ ...view, ...(entry.role === "judge" && view.finished ? await judgeView(env, rec, entry, view.artifactsUsable) : { findings: null }), caseBudget: budgetOf(await L.view(), limits.perCaseUsd) });
    }
    if (m === "POST" && sub2 === "abort") {
      // Product users cancel only a running execution (the agent decides on its own state); Studio keeps the operator's abort.
      if (internal?.productCase === caseId) { const r = await stub.userAbort(); return json(r, r.aborted ? 200 : 409); }
      return json({ aborted: await stub.abort() });
    }
    if (m === "GET" && (sub2 === "artifacts" || sub2 === "previews") && sub3) {
      const name = decodeURIComponent(sub3);
      const rec = await stub.status();
      const art = rec?.artifacts.find((a) => a.name === name && a.kind === "deliverable");
      if (!art) return json({ error: "no such artifact" }, 404);
      const key = sub2 === "previews" ? art.previewKey : art.r2Key;
      if (!key) return json({ error: "no preview for this artifact" }, 404);
      const obj = await env.MIRA_FILES.get(key);
      if (!obj) return json({ error: "stored object missing" }, 410);
      let bytes: ArrayBuffer | null = null;
      if (entry.productionSha256 && sub2 === "artifacts") {
        if (!art.verifiedInR2 || obj.size !== art.size) return json({ error: "stored artifact failed integrity check" }, 410);
        bytes = await obj.arrayBuffer();
        if (bytes.byteLength !== art.size || await digest(bytes) !== art.sha256) {
          return json({ error: "stored artifact failed integrity check" }, 410);
        }
      }
      const ext = (sub2 === "previews" ? "pdf" : name.split(".").pop() ?? "").toLowerCase();
      return new Response(bytes ?? obj.body, { headers: {
        "content-type": TYPES[ext] ?? "application/octet-stream", "content-length": String(obj.size), "x-content-type-options": "nosniff", "cache-control": "no-store",
        "x-mira-sha256": art.sha256,
        "content-disposition": `${sub2 === "previews" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(sub2 === "previews" ? `${name}.pdf` : name)}`
      } });
    }
  }
  return undefined;
}
