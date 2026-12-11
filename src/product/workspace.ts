// Document Workspace (Product): one logical working document with immutable versions. A version is either the first draft of a Writer run,
// a revision run's output (published lazily, idempotently by run, as the next version with its actual parent) or the working copy of an
// uploaded document. Judge reviews and revisions run in the conversation's case through the Studio case engine, under the same Product
// admission as document production (confirmed execution contract, conversation re-checks, approver, admitted settings). Every response
// passes the delivery fence; review findings follow the final per-generation decision (PF-03).
import type { ProductCaseContext } from "../studio/api";
import type { OrganizationStore } from "./organization";
import { sha256Hex } from "../runtime/workspace";

type Org = DurableObjectStub<OrganizationStore>;
type Engine = (env: Env, url: URL, caseId: string, method: string, path: string, payload?: unknown, ctx?: Omit<ProductCaseContext, "productCase">) => Promise<Response>;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
const denied = (r: { status: number; error: string; reason?: string | null }) => json({ error: r.error, ...(r.reason ? { reason: r.reason } : {}) }, r.status);
const NOTES = /^revision-notes\.md$/i;

/** Registry identities of a revision's published version, derived from the run (a retried publication reuses the same key). */
async function versionIdOf(runId: string) {
  const h = await sha256Hex(new TextEncoder().encode(`mira-revision-version:${runId}`));
  return `v-${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** The Product admission context of one request: approver and the conversation's admit/dispatch re-checks (as document production). */
function admissionContext(org: Org, userId: string, conversationId: string): Omit<ProductCaseContext, "productCase"> {
  let execGen: number | undefined;
  return { approver: userId, authorize: async (stage) => {
    const r = await org.agentAccess(userId, conversationId, { purpose: stage === "admit" ? "writer.admit" : "delivery", ...(stage === "dispatched" && execGen !== undefined ? { execGen } : {}) });
    if (r.ok && stage === "admit") execGen = r.execGen;
    return r.ok ? null : r.reason;
  }, executionGeneration: () => execGen };
}

/** PF-03: the delivery fence of a state-changing request; on a late denial only the run's own non-content facts are kept. */
async function fenced(org: Org, userId: string, conversationId: string, action: "assistant.use" | "execution.approve", res: Response) {
  const again = await org.conversationAccess(userId, conversationId, action);
  if (again.ok) return res;
  const data = await res.clone().json().catch(() => ({})) as { runId?: unknown; cancellation?: unknown };
  return json({ error: again.error, ...("reason" in again && again.reason ? { reason: again.reason } : {}),
    ...(typeof data.runId === "string" ? { runId: data.runId } : {}), ...(typeof data.cancellation === "string" ? { cancellation: data.cancellation } : {}) }, again.status);
}

/** Publishes each succeeded revision run of the document as its next version (idempotent by run). Never throws. */
async function publishRevisions(env: Env, org: Org, userId: string, documentId: string, caseId: string) {
  const pending = await org.pendingRevisions(userId, documentId);
  if (!pending.length) return;
  const info = await org.info();
  const ledger = await env.CaseLedger.getByName(caseId).view().catch(() => null);
  if (!info || !ledger) return;
  for (const p of pending) {
    const rec = await env.DocumentAgent.getByName(p.runId).status().catch(() => null);
    if (!rec || rec.status !== "collected" || !rec.artifactsAvailable || rec.outcome !== "succeeded") continue;
    const doc = rec.artifacts.find((a) => a.kind === "deliverable" && !NOTES.test(a.name) && /\.docx$/i.test(a.name))
      ?? rec.artifacts.find((a) => a.kind === "deliverable" && !NOTES.test(a.name));
    if (!doc) continue;
    const obj = await env.MIRA_FILES.get(doc.r2Key);
    if (!obj || obj.size !== doc.size) continue;
    const bytes = new Uint8Array(await obj.arrayBuffer());
    if (await sha256Hex(bytes) !== doc.sha256) continue;
    const notesArt = rec.artifacts.find((a) => a.kind === "deliverable" && NOTES.test(a.name));
    const notes = notesArt && notesArt.size <= 64 * 1024 ? await env.MIRA_FILES.get(notesArt.r2Key).then((o) => o?.text() ?? null).catch(() => null) : null;
    const run = ledger.runs.find((r) => r.runId === p.runId);
    const staged = run?.revisionInputs?.sources ?? [];
    const derivedFrom = staged.flatMap((s) => { const f = ledger.files.find((x) => x.name === s.name && x.sha256 === s.sha256); return f?.versionId ? [f.versionId] : []; });
    const name = doc.name.replace(/^previous__/, "");
    const versionId = await versionIdOf(p.runId);
    const key = `org/${info.id}/d/${documentId}/${versionId}/${name}`;
    const meta = { origin: "revision", status: "draft_for_review", runId: p.runId, parentVersionId: p.parentVersionId, request: p.requestJson ? JSON.parse(p.requestJson) as Record<string, unknown> : null,
      judgeRunId: run?.revisionInputs?.judgeRunId || null, appliedChanges: notes ? notes.slice(0, 20000) : null,
      sources: staged, approval: run?.audit?.approval ?? null, simulated: rec.runtime !== "claude",
      notice: "Draft for review. Not approved, issued, released or transmitted." };
    await env.MIRA_FILES.put(key, bytes, { customMetadata: { sha256: doc.sha256 } });
    const r = await org.publishRevision(userId, { runId: p.runId, versionId, name, sha256: doc.sha256, size: doc.size, key, derivedFrom, meta, ...(run?.audit?.approval?.execGen !== undefined ? { execGen: run.audit.approval.execGen } : {}) });
    if (!r.ok) await env.MIRA_FILES.delete(key);
  }
}

/**
 * GET versions/<v>/lifecycle: the working document's version history (publishing finished revisions first), the runs that concern each
 * version with their state, and each Judge review's findings under the final per-generation decision.
 */
export async function lifecycle(env: Env, url: URL, org: Org, engine: Engine, userId: string, versionId: string): Promise<Response> {
  const origin = await org.draftOrigin(userId, versionId);
  if (!origin) return json({ error: "not a working document you can open" }, 404);
  const access = await org.conversationAccess(userId, origin.conversationId, "assistant.use");
  if (!access.ok) return denied(access);
  const caseId = access.conversation.caseId;
  if (origin.ownerUserId === userId) await publishRevisions(env, org, userId, origin.documentId, caseId);
  const life = await org.documentLifecycle(userId, versionId);
  if (!life.ok) return denied(life);
  const ledger = await env.CaseLedger.getByName(caseId).view().catch(() => null);
  // Judge runs of each version: recorded by the Workspace, or (first drafts reviewed before the Workspace) the Writer run's ledger lineage.
  const judgeRuns = new Map<string, string>(life.runs.filter((r) => r.role === "judge").map((r) => [r.runId, r.versionId]));
  for (const v of life.versions) if (v.runId) for (const r of ledger?.runs ?? []) if (r.role === "judge" && r.parentRunId === v.runId && !judgeRuns.has(r.runId)) judgeRuns.set(r.runId, v.id);
  const reviews: { runId: string; versionId: string; execGen?: number; view: Record<string, unknown> }[] = [];
  for (const [runId, vid] of judgeRuns) {
    const entry = ledger?.runs.find((r) => r.runId === runId);
    if (!entry) continue;
    const res = await engine(env, url, caseId, "GET", `/runs/${runId}`);
    reviews.push({ runId, versionId: vid, execGen: entry.audit?.approval?.execGen, view: res.ok ? await res.json() as Record<string, unknown> : { runId, error: `HTTP ${res.status}` } });
  }
  const revisions = [];
  for (const r of life.runs.filter((x) => x.role === "revision")) {
    const entry = ledger?.runs.find((x) => x.runId === r.runId);
    if (!entry) continue;
    const published = life.versions.find((v) => v.runId === r.runId);
    const rec = published ? null : await env.DocumentAgent.getByName(r.runId).status().catch(() => null);
    revisions.push({ runId: r.runId, baseVersionId: r.versionId, request: r.requestJson ? JSON.parse(r.requestJson) as unknown : null, createdAt: r.createdAt, publishedVersionId: published?.id ?? null,
      state: published ? "published" : !entry.settled ? "running" : rec?.outcome ?? (entry.uncertain ? "uncertain" : "ended"),
      ...(rec?.execution?.reason && !published ? { reason: String(rec.execution.reason).slice(0, 300) } : {}) });
  }
  // PF-03 (ADR-66/67): ONE final decision after every other I/O; findings only for reviews admitted under that decision's generation.
  const decision = await org.conversationAccess(userId, origin.conversationId, "assistant.use");
  if (!decision.ok) return denied(decision);
  const { versions, runs: _runs, ...rest } = life;
  return json({ ...rest, versions: versions.map(({ metaJson, ...v }) => ({ ...v, meta: metaJson ? JSON.parse(metaJson) as unknown : null })), owner: origin.ownerUserId === userId, conversationId: origin.conversationId,
    reviews: reviews.map((r) => ({ versionId: r.versionId, ...(r.execGen !== undefined && r.execGen === decision.execGen ? r.view
      : { ...r.view, findings: null, note: "withheld: execution authorization was withdrawn after this review was approved" }) })),
    revisions });
}

/** The case files of a conversation that a review or revision of an uploaded working copy stages (the source it copies, by digest). */
async function uploadedTarget(env: Env, caseId: string, origin: { uploadedFrom: { versionId: string } | null; sha256: string }) {
  const files = (await env.CaseLedger.getByName(caseId).view()).files;
  const target = files.find((f) => f.versionId === origin.uploadedFrom?.versionId && f.sha256 === origin.sha256);
  return { target, others: files.filter((f) => f !== target) };
}

type Sources = { versionId: string; excluded?: boolean; required?: boolean; template?: boolean }[];
/**
 * The user's source controls as case file names, applied to every review and revision started now: excluded sources (and, when the user
 * selected a template, every other template) are not given; required sources and the selected template are. Recorded runs keep their own.
 */
async function sourceControls(env: Env, caseId: string, sources: Sources) {
  const files = (await env.CaseLedger.getByName(caseId).view()).files;
  const nameOf = (s: { versionId: string }) => files.find((f) => f.versionId === s.versionId)?.name;
  const names = (xs: Sources) => xs.flatMap((s) => { const n = nameOf(s); return n ? [n] : []; });
  const template = names(sources.filter((s) => s.template && !s.excluded))[0] ?? null;
  const exclude = [...names(sources.filter((s) => s.excluded)), ...(template ? files.filter((f) => f.role === "template" && f.name !== template).map((f) => f.name) : [])];
  const add = [...names(sources.filter((s) => s.required && !s.excluded)), ...(template ? [template] : [])].filter((n) => !exclude.includes(n));
  return { exclude: [...new Set(exclude)], add: [...new Set(add)], template };
}

/**
 * POST versions/<v>/judge: a Judge review of this exact version (a run's output, or the uploaded document's connected original for an
 * uploaded first version). First call returns the execution contract; the start names its digest. Recorded against the version before dispatch.
 */
export async function judge(req: Request, env: Env, url: URL, org: Org, engine: Engine, userId: string, versionId: string): Promise<Response> {
  const origin = await org.draftOrigin(userId, versionId);
  if (!origin) return json({ error: "not a working document you can open" }, 404);
  const access = await org.conversationAccess(userId, origin.conversationId, "execution.approve");
  if (!access.ok) return denied(access);
  const { caseId, projectId } = access.conversation;
  const x = (await req.json().catch(() => null)) as { confirmPaid?: boolean; scope?: unknown; reviewMode?: unknown; contractSha256?: unknown; sources?: unknown } | null;
  const runId = `judge-${crypto.randomUUID()}`;
  const common = { confirmPaid: x?.confirmPaid === true, productRunId: runId, ...(typeof x?.scope === "string" ? { scope: x.scope } : {}),
    ...(typeof x?.contractSha256 === "string" ? { contractSha256: x.contractSha256 } : {}) };
  const controls = await sourceControls(env, caseId, access.sources);
  let payload: Record<string, unknown>;
  if (origin.runId) payload = { runId: origin.runId, ...(x?.reviewMode !== undefined ? { reviewMode: x.reviewMode } : {}), excludeSources: controls.exclude, addSources: controls.add, ...common };
  else {
    const { target, others } = await uploadedTarget(env, caseId, origin);
    if (!target) return json({ error: "the uploaded original is no longer connected to this conversation with this version's digest" }, 409);
    const chosen = Array.isArray(x?.sources) ? (x!.sources as unknown[]).map(String) : others.map((f) => f.name);
    const picked = [...new Set([...chosen, ...controls.add])].filter((n) => n !== target.name && !controls.exclude.includes(n) && others.some((f) => f.name === n));
    payload = { targets: [target.name], sources: picked, ...common };
  }
  if (typeof x?.contractSha256 === "string") {
    const rec = await org.recordDocumentRun(userId, versionId, runId, "judge", { scope: typeof x?.scope === "string" ? x.scope : "", reviewMode: x?.reviewMode ?? null, sourceControls: controls });
    if (!rec.ok) return denied(rec);
  }
  const res = await engine(env, url, caseId, "POST", "/judge", payload, admissionContext(org, userId, origin.conversationId));
  if (res.status !== 202 && typeof x?.contractSha256 === "string") await org.dropDocumentRun(userId, runId);
  const data = await res.clone().json().catch(() => ({})) as { runId?: string; needsConfirmation?: boolean; error?: string; reason?: string };
  const outcome = res.status === 202 ? "judge.admitted" : data.needsConfirmation ? "judge.confirmation_required" : "judge.refused";
  await org.record(userId, outcome, projectId, origin.conversationId, { versionId, runId: data.runId ?? null, status: res.status,
    ...(outcome === "judge.refused" ? { reason: String(data.reason ?? data.error ?? "").slice(0, 200) } : {}) });
  return fenced(org, userId, origin.conversationId, "execution.approve", res);
}

/**
 * POST versions/<v>/revise: a revision of this exact version: Judge findings the CRA accepted (from a review of this version), the CRA's own
 * instructions, or both, with optional added sources. No cap on cycles: every succeeded revision becomes the next version; per-run limits stay.
 */
export async function revise(req: Request, env: Env, url: URL, org: Org, engine: Engine, userId: string, versionId: string): Promise<Response> {
  const origin = await org.draftOrigin(userId, versionId);
  if (!origin) return json({ error: "not a working document you can open" }, 404);
  const access = await org.conversationAccess(userId, origin.conversationId, "execution.approve");
  if (!access.ok) return denied(access);
  const { caseId, projectId } = access.conversation;
  const x = (await req.json().catch(() => null)) as { judgeRunId?: unknown; findingsSha256?: unknown; decisions?: unknown; instructions?: unknown; addSources?: unknown; confirmPaid?: boolean; contractSha256?: unknown } | null;
  let base: Record<string, unknown>;
  if (origin.runId) {
    const rec = await env.DocumentAgent.getByName(origin.runId).status().catch(() => null);
    const art = rec?.artifacts.find((a) => a.kind === "deliverable" && a.sha256 === origin.sha256);
    if (!art) return json({ error: "this version's saved artifact is not available" }, 409);
    base = { runId: origin.runId, name: art.name, sha256: art.sha256 };
  } else {
    const { target } = await uploadedTarget(env, caseId, origin);
    if (!target) return json({ error: "the uploaded original is no longer connected to this conversation with this version's digest" }, 409);
    base = { file: target.name, sha256: target.sha256 };
  }
  const runId = `rev-${crypto.randomUUID()}`;
  const controls = await sourceControls(env, caseId, access.sources);
  const baseName = String(base.name ?? base.file);
  const asked = Array.isArray(x?.addSources) ? (x!.addSources as unknown[]).map(String) : [];
  const request = { judgeRunId: typeof x?.judgeRunId === "string" ? x.judgeRunId : null, decisions: x?.decisions ?? null,
    instructions: typeof x?.instructions === "string" ? x.instructions.slice(0, 20000) : null,
    addSources: [...new Set([...asked, ...controls.add])].filter((n) => n !== baseName && !controls.exclude.includes(n)), sourceControls: controls };
  if (typeof x?.contractSha256 === "string") {
    const rec = await org.recordDocumentRun(userId, versionId, runId, "revision", request);
    if (!rec.ok) return denied(rec);
  }
  const res = await engine(env, url, caseId, "POST", "/product-revise", { runId, base, ...(request.judgeRunId ? { judgeRunId: request.judgeRunId, findingsSha256: x?.findingsSha256 } : {}),
    ...(x?.decisions !== undefined ? { decisions: x.decisions } : {}), ...(request.instructions ? { instructions: request.instructions } : {}), addSources: request.addSources, excludeSources: controls.exclude,
    ...(controls.template ? { template: controls.template } : {}), confirmPaid: x?.confirmPaid === true, ...(typeof x?.contractSha256 === "string" ? { contractSha256: x.contractSha256 } : {}) }, admissionContext(org, userId, origin.conversationId));
  if (res.status !== 202 && typeof x?.contractSha256 === "string") await org.dropDocumentRun(userId, runId);
  const data = await res.clone().json().catch(() => ({})) as { runId?: string; needsConfirmation?: boolean; error?: string; reason?: string };
  const outcome = res.status === 202 ? "revision.admitted" : data.needsConfirmation ? "revision.confirmation_required" : "revision.refused";
  await org.record(userId, outcome, projectId, origin.conversationId, { versionId, runId: data.runId ?? null, status: res.status,
    ...(outcome === "revision.refused" ? { reason: String(data.reason ?? data.error ?? "").slice(0, 200) } : {}) });
  return fenced(org, userId, origin.conversationId, "execution.approve", res);
}

/** POST conversations/<c>/sources: the CRA connects a readable project or Company Knowledge version (registered for the case too). */
export async function connectSource(env: Env, org: Org, userId: string, conversationId: string, caseId: string, versionId: string): Promise<Response> {
  const r = await org.connectSource(userId, conversationId, versionId);
  if (!r.ok) return denied(r as { status: number; error: string });
  const s = r.source;
  const added = await env.CaseLedger.getByName(caseId).addProductFile({ name: s.name, key: s.key, size: s.size, sha256: s.sha256, role: s.role, versionId: s.versionId, origin: "user",
    ...(s.knowledge ? { knowledge: s.knowledge } : {}) });
  if (!added.ok) return json({ error: "the document is connected but could not be prepared for this conversation", reason: added.reason }, 409);
  return json({ ok: true, source: { versionId: s.versionId, name: s.name, role: s.role } });
}

/**
 * POST conversations/<c>/documents: an uploaded (registered) document enters the workspace lifecycle. It is connected to the conversation
 * (so reviews and revisions stage the registered original by digest) and gets a working document whose first version is a byte copy.
 */
export async function startFromUpload(env: Env, org: Org, userId: string, conversationId: string, caseId: string, sourceVersionId: string): Promise<Response> {
  const connected = await connectSource(env, org, userId, conversationId, caseId, sourceVersionId);
  if (!connected.ok) return connected;
  const src = await org.readVersion(userId, sourceVersionId, "view");
  if (!src.ok) return denied(src);
  const info = await org.info();
  if (!info) return json({ error: "organization unavailable" }, 409);
  const h = await sha256Hex(new TextEncoder().encode(`mira-upload-working-copy:${conversationId}:${sourceVersionId}`));
  const u = (p: string) => `${p}-${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
  const documentId = u("d"), versionId = u("v");
  const key = `org/${info.id}/d/${documentId}/${versionId}/${src.name}`;
  const obj = await env.MIRA_FILES.get(src.key);
  const bytes = obj ? new Uint8Array(await obj.arrayBuffer()) : null;
  if (!bytes || await sha256Hex(bytes) !== src.sha256) return json({ error: "the uploaded document's bytes do not match its registered version" }, 410);
  await env.MIRA_FILES.put(key, bytes, { customMetadata: { sha256: src.sha256 } });
  const r = await org.startUploadedDocument(userId, conversationId, { sourceVersionId, documentId, versionId, key, title: `Working copy: ${src.name}` });
  if (!r.ok) { await env.MIRA_FILES.delete(key); return denied(r as { status: number; error: string }); }
  return json({ ok: true, documentId: r.documentId, versionId: r.versionId }, r.existing ? 200 : 201);
}
