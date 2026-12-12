import { digest } from "../../utilities/timeline/think-workbook";
import { approvedSkills } from "../authored-skills";
import { checkDesignation } from "../output-binding";
import { WRITER_ARTIFACT_BYTES, WRITER_INPUT_BYTES, WRITER_INPUT_FILES } from "../document-production";
import { caseInputPrefix } from "../ledger-core";
import { json } from "../http";
import type { StudioRoute } from "./context";

export async function thinkRoutes({ req, env, url, parts, caseId, sub, subId, sub2, m, L, c }: StudioRoute): Promise<Response | undefined> {
  // ---- Review exact Skill drafts through the existing private Studio authorization ----
  if (sub === "skills" && !sub2) {
    if (m === "GET" && !subId) {
      const revisions = await L.skillRevisions();
      const heads = approvedSkills(revisions);
      return json({ revisions: revisions.map((revision) => ({ ...revision, active: heads.get(revision.name)?.runId === revision.runId })), scope: "case" });
    }
    if (m === "POST" && subId && /^think-[0-9a-f-]{36}$/.test(subId)) {
      const input = (await req.json().catch(() => null)) as { sha256?: unknown; decision?: unknown; reviewed?: unknown } | null;
      if (typeof input?.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(input.sha256) ||
          (input.decision !== "approved" && input.decision !== "rejected") || (input.decision === "approved" && input.reviewed !== true)) {
        return json({ error: "An exact revision digest and review decision are required" }, 400);
      }
      const result = await L.reviewSkill(subId, input.sha256, input.decision);
      return json(result, "ok" in result ? 200 : 409);
    }
    return json({ error: "not found" }, 404);
  }

  // ---- Think Project Agent v0: natural-language requests (disabled unless explicitly enabled; see ProjectAgent.unavailableReason) ----
  if (sub === "ask") {
    const think = env.ProjectAgent.getByName(caseId);
    if (m === "POST" && !subId) {
      const body = (await req.json().catch(() => null)) as { text?: string; key?: string; task?: "timeline" | "workspace"; repeatOf?: string; skillDraft?: boolean; designated?: unknown } | null;
      const text = String(body?.text ?? "").trim();
      if (!text || text.length > 4000) return json({ error: "text required (max 4000 chars)" }, 400);
      const repeatOf = body?.repeatOf;
      if (repeatOf !== undefined && (body?.task !== "workspace" || typeof repeatOf !== "string" || !/^think-[0-9a-f-]{36}$/.test(repeatOf))) {
        return json({ error: "invalid repeat confirmation" }, 400);
      }
      if (body?.skillDraft !== undefined && (typeof body.skillDraft !== "boolean" || body.task !== "workspace")) {
        return json({ error: "Skill drafting requires the workspace profile" }, 400);
      }
      // F1: a per-request designation of case files, validated against this route's case before anything is booked. Refused with the
      // complete list (unknown, duplicate, oversize, over the count or size limit); never trimmed.
      if (body?.designated !== undefined && (body.task !== "workspace" || body.skillDraft === true)) return json({ error: "a file designation applies only to a workspace request" }, 400);
      const designation = checkDesignation(body?.designated, c.files, { maxFiles: WRITER_INPUT_FILES, maxBytes: WRITER_INPUT_BYTES, maxFileBytes: WRITER_ARTIFACT_BYTES }, caseId, caseInputPrefix(c));
      if (!designation.ok) return json({ error: designation.error, ...(designation.names ? { files: designation.names } : {}) }, designation.status);
      const r = await think.ask(text, String(body?.key ?? crypto.randomUUID()).slice(0, 80), body?.task, repeatOf, body?.skillDraft === true, designation.designated);
      if (!r.accepted && r.code === "workspace_repeat") return json({ error: r.code, reason: r.reason }, 409);
      return r.accepted ? json({ accepted: true, thinkRunId: r.thinkRunId, submission: r.submission }, 202) : json({ error: "think_unavailable", reason: r.reason }, 403);
    }
    if (m === "GET" && !subId) return json({ approvals: await think.approvals() });
    if (m === "GET" && subId === "usage" && parts.length === 6) return json({ usage: await think.lastUsage() });
    if (m === "GET" && subId === "transcript" && parts.length === 6) return json({ transcript: await think.transcript(Number(url.searchParams.get("last")) || 10) });
    if (m === "GET" && subId === "history" && parts.length === 6) return json({ turns: await think.workspaceHistory() });
    // Every route below is exact: no deeper path, and only a well-formed Think run ID may precede "/reply".
    if (parts.length > 7 || (parts.length === 7 && (m !== "GET" || parts[6] !== "reply" || !/^think-[0-9a-f-]{36}$/.test(subId ?? "")))) {
      return json({ error: "not found" }, 404);
    }
    if (m === "GET" && parts.length === 7) {
      const reply = c.runs.some((run) => run.runId === subId && run.role === "think" && run.settled) ? await think.fullReply(subId) : null;
      return reply ? json(reply) : json({ error: "No settled reply for this run in this case" }, 404);
    }
    if (m === "GET" && subId === "request-status" && parts.length === 6) {
      const key = url.searchParams.get("key");
      if (!key || key.length > 80) return json({ error: "invalid request key" }, 400);
      return json({ turn: await think.workspaceRequest(key) });
    }
    if (m === "GET" && parts.length === 6 && subId && subId !== "approve" && subId !== "reject") return json(await think.submission(subId));
    if (m === "POST" && (subId === "approve" || subId === "reject")) {
      const body = (await req.json().catch(() => null)) as { executionId?: string } | null;
      if (!body?.executionId) return json({ error: "executionId required" }, 400);
      if (subId === "approve") { const r = await think.approve(body.executionId); return json(r, r.ok ? 200 : 409); }
      return json(await think.reject(body.executionId));
    }
    return json({ error: "not found" }, 404);
  }
  return undefined;
}
