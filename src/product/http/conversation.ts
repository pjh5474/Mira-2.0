// One conversation's routes: messages to the engine (Think, Writer, Judge, Revision), evidence and record excerpts, conflicts, cancellation
// and publication of a Writer draft into the registry.
import { OREF } from "../operational-records";
import { docxParts } from "../docx-text";
import { handleStudio, type ProductCaseContext } from "../../studio/api";
import { productionResult, proposalIdOf } from "../../studio/document-production";
import { assessRequiredContent } from "../../studio/required-content";
import { type CaseRun } from "../../studio/ledger-core";
import { sha256Hex } from "../../runtime/workspace";
import { EVIDENCE_REFERENCE, textDigest } from "../../agents/evidence-reference";
import { readLines } from "../../runtime/text-lines";
import type { RecordEvidence } from "../communication-record";
import { AUDIO_NAME, TRANSCRIPT_NAME, transcriptLocation } from "../../runtime/transcript";
import { json, out, ID, DRAFT_NOTICE, verifiedText } from "./shared";
import { emptyUsage, addRun, usage } from "./usage";
import { store, uploadRecording, upload } from "./uploads";
import * as ws from "../workspace";

/** The case engine, reached only through its internal product-case path, after the organization store has authorized the operation. */
export function engine(env: Env, url: URL, caseId: string, method: string, path: string, payload?: unknown, ctx: Omit<ProductCaseContext, "productCase"> = {}) {
  const target = new URL(`/api/studio/cases/${caseId}${path}`, url.origin);
  return handleStudio(new Request(target, { method, headers: { "content-type": "application/json" }, body: payload === undefined ? undefined : JSON.stringify(payload) }),
    env, target, { productCase: caseId, ...ctx });
}

export async function conversation(req: Request, env: Env, url: URL, org: DurableObjectStub<import("../organization").OrganizationStore>, orgId: string, userId: string,
  conversationId: string, sub: string | undefined, subId: string | undefined, length: number): Promise<Response> {
  const m = req.method;
  if (m === "DELETE" && length === 4) {
    const r = await org.deleteConversation(userId, conversationId);
    if (!r.ok) return out(r);
    // PF-08: deletion cancels the conversation's active Writer runs through their own abort path (settlement preserved); a Think turn has no
    // cancellation entry point: it settles normally, its staging and reads are refused from now on, and nothing is delivered.
    const work = await cancelActiveWork(env, r.caseId);
    await org.record(userId, "conversation.delete_work", r.projectId, conversationId, work);
    return json({ ok: true, activeWork: work });
  }
  const startsExecution = m === "POST" && sub === "production";
  const controlsExecution = m === "POST" && sub === "runs";
  const action = startsExecution || controlsExecution ? "execution.approve" : "assistant.use";
  const access = await org.conversationAccess(userId, conversationId, action);
  if (!access.ok) return out(access);
  const { caseId, projectId } = access.conversation;
  // PF-03: the delivery fence. Access is checked again after the operation's work and immediately before ANY response leaves the Worker,
  // error responses included (a confirmation conflict carries the execution contract, with its sources and required values). A revocation
  // that committed in between (it locks the conversation durably) replaces the response with the lock; only non-content facts about the
  // operation's own run (its id and cancellation state) are kept.
  const deliver = async (res: Response) => {
    const again = await org.conversationAccess(userId, conversationId, action);
    if (again.ok) return res;
    const data = await res.clone().json().catch(() => ({})) as { runId?: unknown; cancellation?: unknown };
    return json({ error: again.error, ...("reason" in again && again.reason ? { reason: again.reason } : {}),
      ...(typeof data.runId === "string" ? { runId: data.runId } : {}), ...(typeof data.cancellation === "string" ? { cancellation: data.cancellation } : {}) }, again.status);
  };

  if (m === "POST" && sub === "ask" && length === 5) {
    const x = (await req.json().catch(() => null)) as { text?: string; key?: string } | null;
    // ADR-70: the user's selection is starting context, not a mandatory Writer input: no designation is sent; Mira chooses each task's files.
    const res = await engine(env, url, caseId, "POST", "/ask", { text: String(x?.text ?? ""), key: String(x?.key ?? crypto.randomUUID()).slice(0, 80),
      task: "workspace" });
    await org.touchConversation(conversationId);
    // An admitted turn whose conversation was locked meanwhile is refused at its own staging boundary (agentAccess "think.stage").
    return deliver(res);
  }
  if (m === "GET" && sub === "ask-status" && length === 5) {
    const key = url.searchParams.get("key") ?? "";
    return deliver(await engine(env, url, caseId, "GET", `/ask/request-status?key=${encodeURIComponent(key)}`));
  }
  // kr-sol-1 evaluation trace of the user's own conversation: tool calls with their exact inputs and each findDocuments result as identities
  // (contentSearch, returned versions). Served only by the synthetic company-test environment while a Think experiment is deployed; Echo,
  // company-dev and Production answer 404.
  // The same gate serves a settled turn's full reply (trace/<think run id>) for blind scoring past the 4,000-character preview.
  if (m === "GET" && sub === "trace" && (length === 5 || length === 6)) {
    if (env.MIRA_ENV !== "company-test" || env.MIRA_ENV_INDICATOR !== "TEST" || !env.MIRA_THINK_EXPERIMENT_ID) return json({ error: "not found" }, 404);
    if (length === 5) return deliver(await engine(env, url, caseId, "GET", "/ask/transcript?last=30"));
    if (!/^think-[0-9a-f-]{36}$/.test(subId ?? "")) return json({ error: "not found" }, 404);
    return deliver(await engine(env, url, caseId, "GET", `/ask/${subId}/reply`));
  }
  if (startsExecution && subId && ID.proposal.test(subId) && length === 6) {
    // Execution approval is the user's own explicit act on one exact proposal (id and digest) AND the execution contract they were shown
    // (PF-08): template, inputs, required content, effective instructions, model, runtime and limits, by digest. A Think turn can never
    // supply it. Authorization is re-checked immediately before the reservation and after dispatch (PF-03).
    const x = (await req.json().catch(() => null)) as { sha256?: string; reviewed?: boolean; confirmPaid?: boolean; retryFrom?: string; contractSha256?: string } | null;
    let execGen: number | undefined;
    const ctx: Omit<ProductCaseContext, "productCase"> = { approver: userId, authorize: async (stage) => {
      const r = await org.agentAccess(userId, conversationId, { purpose: stage === "admit" ? "writer.admit" : "delivery", ...(stage === "dispatched" && execGen !== undefined ? { execGen } : {}) });
      if (r.ok && stage === "admit") execGen = r.execGen;
      return r.ok ? null : r.reason;
    }, executionGeneration: () => execGen };
    const res = await engine(env, url, caseId, "POST", `/document-production/${subId}`, { sha256: x?.sha256, reviewed: x?.reviewed === true, confirmPaid: x?.confirmPaid === true,
      ...(typeof x?.retryFrom === "string" ? { retryFrom: x.retryFrom } : {}), ...(typeof x?.contractSha256 === "string" ? { contractSha256: x.contractSha256 } : {}) }, ctx);
    const data = await res.clone().json().catch(() => ({})) as { runId?: string; duplicate?: boolean; needsConfirmation?: boolean; reason?: string; error?: string };
    const outcome = res.status === 202 ? (data.duplicate ? "execution.duplicate" : "execution.admitted") : data.needsConfirmation ? "execution.confirmation_required" : "execution.refused";
    await org.record(userId, outcome, projectId, conversationId, { proposalId: subId, proposalSha256: x?.sha256 ?? null, contractSha256: x?.contractSha256 ?? null,
      runId: data.runId ?? null, status: res.status, ...(outcome === "execution.refused" ? { reason: String(data.reason ?? data.error ?? "").slice(0, 200) } : {}) });
    return deliver(res);
  }
  if (controlsExecution && subId && /^[0-9a-f-]{36}$/.test(subId) && length === 7) {
    // PF-08: the existing Writer cancellation, for this conversation's own runs (the engine refuses a run of another case).
    if (req.url.endsWith("/abort")) {
      const res = await engine(env, url, caseId, "POST", `/runs/${subId}/abort`);
      await org.record(userId, "execution.abort", projectId, conversationId, { runId: subId, status: res.status });
      return deliver(res);
    }
  }
  if (m === "GET" && sub === "evidence" && length === 6) return deliver(await evidenceExcerpt(env, org, orgId, userId, conversationId, caseId, subId ?? ""));
  if (m === "GET" && sub === "records" && length === 5) return deliver(out(await org.conversationRecords(userId, conversationId)));
  // Sources panel: the CRA connects a project or Company Knowledge version; an uploaded document enters the Document Workspace.
  if (m === "POST" && (sub === "sources" || sub === "documents") && length === 5) {
    const x = (await req.json().catch(() => null)) as { versionId?: unknown } | null;
    const v = typeof x?.versionId === "string" && ID.version.test(x.versionId) ? x.versionId : null;
    if (!v) return json({ error: "versionId required" }, 400);
    return deliver(sub === "sources" ? await ws.connectSource(env, org, userId, conversationId, caseId, v) : await ws.startFromUpload(env, org, userId, conversationId, caseId, v));
  }
  // The user's control of one connected source: exclude or include, required reading, template selection.
  if (m === "POST" && sub === "sources" && length === 6 && ID.version.test(subId ?? "")) {
    const x = (await req.json().catch(() => null)) as { excluded?: unknown; required?: unknown; template?: unknown } | null;
    const pick = (v: unknown) => (typeof v === "boolean" ? v : undefined);
    return deliver(out(await org.setSourceControl(userId, conversationId, subId!, { excluded: pick(x?.excluded), required: pick(x?.required), template: pick(x?.template) })));
  }
  // A task-specific upload: connected to this conversation only, not registered in the project or the company knowledge, never indexed.
  if (m === "PUT" && sub === "uploads" && length === 5) {
    // A recording attached here is the uploader's private recording (never published), transcribed in the background; its transcript is
    // then connected to this conversation. It also appears in the uploader's Communications recordings.
    if (AUDIO_NAME.test(url.searchParams.get("name") ?? "")) return deliver(await uploadRecording(req, env, url, org, orgId, userId, projectId, conversationId));
    const documentId = `d-${crypto.randomUUID()}`;
    const kind = url.searchParams.get("kind") === "template" ? "template" as const : "source" as const;
    const res = await store(req, env, url, org, orgId, () => org.canRegisterTask(userId, conversationId), documentId,
      (versionId, v) => org.registerTaskDocument(userId, conversationId, documentId, versionId, kind, v), false, false);
    if (res.status !== 201) return deliver(res);
    const made = await res.json() as { versionId: string };
    const connected = await ws.connectSource(env, org, userId, conversationId, caseId, made.versionId);
    return deliver(connected.ok ? json({ ...made, connected: true }, 201) : connected);
  }
  // Share a selected Mira reply for human review: the Worker builds the snapshot (the reply text and its resolved, version-pinned evidence)
  // from this conversation's own turn; nothing else of the private conversation leaves it. Optionally appended to an existing thread.
  if (m === "POST" && sub === "turns" && length === 7 && /^think-[0-9a-f-]{36}$/.test(subId ?? "") && url.pathname.endsWith("/qa")) {
    const x = (await req.json().catch(() => null)) as { threadId?: string; recipients?: string[]; instructions?: string; title?: string; question?: string; answer?: string } | null;
    const hist = await engine(env, url, caseId, "GET", "/ask/history");
    const turns = hist.ok ? (await hist.json() as { turns: { runId: string; request?: string; reply?: string; replyTruncated?: boolean; citations?: { reference: string; status: string }[] }[] }).turns : [];
    const turn = turns.find((t) => t.runId === subId);
    if (!turn?.reply) return deliver(json({ error: "this reply is not available to share" }, 404));
    let reply = turn.reply;
    if (turn.replyTruncated) { const full = await engine(env, url, caseId, "GET", `/ask/${subId}/reply`); if (full.ok) reply = ((await full.json()) as { reply?: string }).reply ?? reply; }
    const agent = env.ProjectAgent.getByName(caseId);
    const pins = [];
    for (const c of (turn.citations ?? []).filter((c) => c.status === "resolved")) {
      const e = await agent.evidence(c.reference).catch(() => null);
      if (e?.versionId && e.sha256) pins.push({ versionId: e.versionId, sha256: e.sha256, documentName: e.documentName, location: e.location, reference: c.reference });
    }
    const edited = typeof x?.answer === "string" && x.answer.trim() && x.answer.trim() !== reply.trim();
    const ai = { body: edited ? `${x!.answer!.trim()}\n\n(공유한 사람이 Mira 답변을 수정함)` : reply, evidence: pins, conversationId, runId: subId!, instructions: x?.instructions ?? null };
    const recipients = Array.isArray(x?.recipients) ? x!.recipients.filter((u) => ID.user.test(u)) : [];
    if (x?.threadId) {
      if (!/^qa-[0-9a-f-]{36}$/.test(x.threadId)) return deliver(json({ error: "unknown thread" }, 400));
      const r = await org.postQa(userId, x.threadId, { kind: "ai_answer", body: ai.body, ai, recipients });
      if (r.ok && (x.instructions || recipients.length)) await org.postQa(userId, x.threadId, { kind: "review_request", body: x.instructions?.trim() || "Mira의 답변을 검토해 주세요.", recipients });
      return deliver(out(r, 201));
    }
    return deliver(out(await org.createQa(userId, projectId, { origin: "review", question: (x?.question ?? turn.request ?? "").trim() || "Mira 답변 검토", title: x?.title ?? null, recipients, ai }), 201));
  }
  if (m === "GET" && length === 4) {
    const ledger = env.CaseLedger.getByName(caseId);
    const [historyRes, proposalsRes] = await Promise.all([engine(env, url, caseId, "GET", "/ask/history"), engine(env, url, caseId, "GET", "/document-production")]);
    const history = historyRes.ok ? (await historyRes.json() as { turns: unknown[] }).turns : [];
    const proposals = proposalsRes.ok ? (await proposalsRes.json() as { proposals: (Record<string, unknown> & { sha256: string; state: string; retryable?: boolean; productionRunId: string | null })[] }).proposals : [];
    const state = await ledger.view();
    const stored = await ledger.documentProposals();
    const drafts: Record<string, unknown> = {};
    for (const proposal of stored) {
      const id = proposalIdOf(proposal);
      const result = await productionResult(env, state, proposal);
      if (result.state === "blocked") {
        drafts[id] = { state: "blocked", runId: result.runId, blockingConflicts: await conflictsText(env, result.runId, result.blockingConflicts),
          execGen: state.runs.find((r) => r.runId === result.runId)?.audit?.approval?.execGen };
        continue;
      }
      if (result.state !== "succeeded") { drafts[id] = { state: result.state, runId: "runId" in result ? result.runId : null }; continue; }
      // ADR-70 P1: a draft keeps the access restrictions (site, blinding) of every source connected when its brief was saved: the brief and
      // required values can carry information from any of them, even when the Writer received fewer files. The set is part of the approved
      // proposal, so later discovery never changes it. A proposal without it (before ADR-70) or with an entry that no longer maps derives
      // from every current conversation source (conservative).
      const context = (proposal.context ?? []).map((f) => access.sources.find((s) => s.name === f.name)?.versionId);
      const derivedFrom = proposal.context?.length && context.every(Boolean) ? context as string[] : access.sources.map((s) => s.versionId);
      drafts[id] = await publishDraft(env, org, userId, conversationId, derivedFrom, proposal, result, state.runs);
    }
    // PF-08: the execution contract the user would approve, shown before confirmation (pending proposals and retryable attempts).
    const execution: Record<string, unknown> = {};
    for (const pr of proposals) {
      const pid = proposalIdOf(pr as never);
      if (pr.state !== "pending" && !(pr.state === "not_started" && pr.retryable)) continue;
      const q = new URLSearchParams({ sha256: pr.sha256, ...(pr.state === "not_started" && pr.productionRunId ? { retryFrom: pr.productionRunId } : {}) });
      const res = await engine(env, url, caseId, "GET", `/document-production/${pid}?${q}`);
      execution[pid] = res.ok ? ((await res.json()) as { execution: unknown }).execution : { unavailable: ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${res.status}` };
    }
    // The cancellation control follows the run's own authoritative state (executing), not the ledger's "unsettled".
    const cancellable: Record<string, boolean> = {};
    for (const pr of proposals) if (pr.state === "running" && pr.productionRunId) {
      const rec = await env.DocumentAgent.getByName(pr.productionRunId).status().catch(() => undefined);
      cancellable[pr.productionRunId] = !!rec && rec.status === "running" && !rec.outcome;
    }
    const summary = (role: string) => state.runs.filter((r) => r.role === role).reduce((row, r) => (addRun(row, r), row), emptyUsage());
    const body = () => ({ conversation: access.conversation, sources: access.sources, turns: history,
      proposals: proposals.map((pr) => ({ ...pr, cancellable: !!(pr.productionRunId && cancellable[pr.productionRunId]), draft: drafts[proposalIdOf(pr as never)] ?? null, execution: execution[proposalIdOf(pr as never)] ?? null })),
      usage: { think: summary("think"), writer: summary("writer"), note: "estimates from the case ledger; unknownSpendRuns are not zero" }, notice: DRAFT_NOTICE });
    // PF-03 (ADR-66, ADR-67): ONE final organization decision for the whole response (the existing delivery fence), taken after every other
    // I/O. A conversation denial returns only the denial. An allowed conversation keeps its ordinary content, and each Writer report is
    // issued only when its admitted generation equals the generation of that same decision. Serialized once, with no later await.
    const decision = await org.conversationAccess(userId, conversationId, action);
    if (!decision.ok) return out(decision);
    const blocked = (Object.values(drafts) as { state?: string; execGen?: number; blockingConflicts?: { text: string | null; note?: string } }[]).filter((d) => d.state === "blocked");
    for (const d of blocked) {
      const gen = d.execGen;
      delete d.execGen;
      if (d.blockingConflicts?.text && !(gen !== undefined && gen === decision.execGen)) {
        d.blockingConflicts = { ...d.blockingConflicts, text: null, note: "withheld: execution authorization was withdrawn after this run was approved" };
      }
    }
    return json(body());
  }
  return json({ error: "not found" }, 404);
}

/**
 * G3/G4: the excerpt behind one citation of this conversation, re-read on demand from the pinned original (no stored copy). The record comes
 * from the conversation's own agent; the user must be able to view that exact registry version now (site, blinding, revocation). The
 * reading runs in a one-shot reader under the user's authorization (DocumentAgent.readEvidenceExcerpt): no Think turn, read allowance or
 * model call is involved. `matchesCitation` says whether the new extraction equals the text Mira read (by digest); a difference means the
 * parser output changed, never that another version was used. Audited as an excerpt view of the version.
 */
export async function evidenceExcerpt(env: Env, org: DurableObjectStub<import("../organization").OrganizationStore>, orgId: string, userId: string,
  conversationId: string, caseId: string, reference: string): Promise<Response> {
  if (!EVIDENCE_REFERENCE.test(reference)) return json({ error: "not a citation of this conversation", reason: "invalid" }, 404);
  const record = await env.ProjectAgent.getByName(caseId).evidence(reference).catch(() => null);
  if (!record) return json({ error: "this citation has no record in this conversation", reason: "not_found" }, 404);
  // A transcript citation's audio span (the transcript derives from the audio, so a reader of the transcript can read the audio).
  const audio = (record.selection as { audio?: unknown }).audio;
  const base = { reference, documentName: record.documentName, versionId: record.versionId, location: record.location, limitations: record.limitations, origin: record.origin, ...(audio ? { audio } : {}) };
  if (!record.versionId) return json({ ...base, error: "this citation is not linked to a registered document version", reason: "not_registered" }, 404);
  const version = await org.readVersion(userId, record.versionId, "view");
  if (!version.ok) return json({ ...base, error: "you cannot open this document version", reason: "inaccessible" }, version.status === 404 ? 404 : 403);
  if (version.sha256 !== record.sha256) return json({ ...base, error: "the registered version does not match the citation", reason: "mismatch" }, 409);
  if (record.selection.lines) {
    // A line citation of a registered text source: re-read here from the same verified bytes (no container; TEXT_READER_ID).
    const text = await verifiedText(env, version);
    const reading = text === null ? null : readLines(text, String(record.selection.lines));
    if (!reading || "error" in reading) return json({ ...base, error: "the excerpt could not be read from the original now", reason: "reader_unavailable" }, 503);
    const issued = await org.issue(userId, record.versionId, "view", record.sha256, "excerpt");
    if (!issued.ok) return out(issued);
    const location = TRANSCRIPT_NAME.test(version.name) ? transcriptLocation(text!, String(record.selection.lines), reading.location) : reading.location;
    return json({ ...base, name: version.name, sha256: record.sha256, excerpt: reading.text, excerptTruncated: false, extractionLimitations: reading.limitations,
      matchesCitation: location === record.location && await textDigest(reading.text) === record.textSha256, reader: record.reader });
  }
  const started = Date.now();
  let reading;
  try {
    reading = await env.DocumentAgent.getByName(`evidence-${crypto.randomUUID()}`).readEvidenceExcerpt({ orgId, userId, conversationId, caseId,
      versionId: record.versionId, sha256: record.sha256, sourceName: version.name, input: record.selection as never });
  } catch (e) {
    return json({ ...base, error: "the excerpt could not be read from the original now", reason: "reader_unavailable", detail: String((e as Error).message).slice(0, 180) }, 503);
  }
  const matchesCitation = reading.location === record.location && await textDigest(reading.text) === record.textSha256;
  const issued = await org.issue(userId, record.versionId, "view", record.sha256, "excerpt");
  if (!issued.ok) return out(issued);
  const EXCERPT_CHARS = 6000;
  return json({ ...base, name: version.name, sha256: record.sha256, excerpt: reading.text.slice(0, EXCERPT_CHARS), excerptTruncated: reading.text.length > EXCERPT_CHARS,
    extractionLimitations: reading.limitations, matchesCitation, reader: record.reader, readMs: Date.now() - started,
    timing: { initializationMs: reading.initializationMs, stagingMs: reading.stagingMs, processingMs: reading.processingMs } });
}

/**
 * The cited passage behind one evidence reference of an Operational Record, for a reader who may see the record AND open the cited version
 * now (site, blinding, personal task uploads). Line citations are re-read here; other citations return their location and a pointer to
 * the version (their excerpts are read in the citing conversation).
 */
export async function recordExcerpt(env: Env, org: DurableObjectStub<import("../organization").OrganizationStore>, userId: string, recordId: string, reference: string) {
  if (!OREF.test(reference)) return json({ error: "not found" }, 404);
  const r = await org.recordEvidence(userId, recordId, reference);
  if (!r.ok || !("evidence" in r)) return json({ error: "not found" }, 404);
  const e = r.evidence as unknown as RecordEvidence;
  const base = { reference, documentName: e.documentName, versionId: e.versionId, location: e.location, reader: e.reader };
  const version = await org.readVersion(userId, e.versionId, "view");
  if (!version.ok) return json({ ...base, error: "you cannot open this source", reason: "inaccessible" }, version.status === 404 ? 404 : 403);
  if (version.sha256 !== e.sha256) return json({ ...base, error: "the registered version does not match the citation", reason: "mismatch" }, 409);
  if (!e.selection.lines) return json({ ...base, excerpt: null, note: "Open the cited version at this location." });
  const text = await verifiedText(env, version);
  const reading = text === null ? null : readLines(text, String(e.selection.lines));
  if (!reading || "error" in reading) return json({ ...base, error: "the excerpt could not be read now", reason: "reader_unavailable" }, 503);
  const issued = await org.issue(userId, e.versionId, "view", e.sha256, "excerpt");
  if (!issued.ok) return out(issued);
  const location = TRANSCRIPT_NAME.test(version.name) ? transcriptLocation(text!, String(e.selection.lines), reading.location) : reading.location;
  return json({ ...base, name: version.name, excerpt: reading.text, limitations: reading.limitations, matchesCitation: location === e.location && await textDigest(reading.text) === e.textSha256,
    ...((e.selection as { audio?: unknown }).audio ? { audio: (e.selection as { audio?: unknown }).audio } : {}) });
}

/** The text of a Writer's blocking-conflicts report (owner-facing; digest-checked, bounded), or null when it cannot be read. */
export async function conflictsText(env: Env, runId: string, f: { name: string; sha256: string; size: number }) {
  if (f.size > 64 * 1024) return { name: f.name, sha256: f.sha256, text: null, note: "too large to show here" };
  const obj = await env.MIRA_FILES.get(`runs/${runId}/artifacts/${f.name}`);
  const bytes = obj?.size === f.size ? new Uint8Array(await obj.arrayBuffer()) : null;
  const text = bytes && await sha256Hex(bytes) === f.sha256 ? new TextDecoder("utf-8", { fatal: false }).decode(bytes) : null;
  return { name: f.name, sha256: f.sha256, text, ...(text === null ? { note: "unavailable or failed its integrity check" } : {}) };
}

/** Cancels a case's active Writer, Judge and revision runs through their own abort path (each settles itself). Think turns cannot be cancelled here. */
export async function cancelActiveWork(env: Env, caseId: string) {
  const runs = await env.CaseLedger.getByName(caseId).view().then((c) => c.runs).catch(() => null);
  if (!runs) return { writer: [], think: [], ledger: "unavailable" };
  const active = runs.filter((r) => !r.settled);
  const writer = [];
  // Every container run of the conversation (Writer, Judge, revision) is cancelled; the list keeps its name for compatibility.
  for (const r of active.filter((x) => x.role === "writer" || x.role === "judge" || x.role === "revision")) writer.push({ runId: r.runId, role: r.role, aborted: await env.DocumentAgent.getByName(r.runId).abort().catch(() => false) });
  return { writer, think: active.filter((x) => x.role === "think").map((r) => ({ runId: r.runId, cancellation: "not available: settles normally; staging, reads and delivery are refused" })) };
}

export type Succeeded = Extract<Awaited<ReturnType<typeof productionResult>>, { state: "succeeded" }>;

/** Registry identities derived from the run (UUID-shaped), so a retried publication after an interruption reuses the same key (no orphan). */
export async function draftIds(runId: string) {
  const u = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
  return { documentId: `d-${u(await sha256Hex(new TextEncoder().encode(`mira-draft-document:${runId}`)))}`, versionId: `v-${u(await sha256Hex(new TextEncoder().encode(`mira-draft-version:${runId}`)))}` };
}

/**
 * Publishes a succeeded Writer output once, as the conversation owner's personal draft, derived from the conversation's sources.
 * Interruption (matrix C): the registry identity and storage key are derived from the run, so if the registration RPC fails after the object
 * was written, the next view writes the same bytes to the same key and registers it (idempotent by run); the object is deleted only when
 * the store definitively refused it, and never when it is the registered version's own key.
 */
export async function publishDraft(env: Env, org: DurableObjectStub<import("../organization").OrganizationStore>, userId: string, conversationId: string, sources: string[],
  proposal: Awaited<ReturnType<ReturnType<Env["CaseLedger"]["getByName"]>["documentProposals"]>>[number], result: Succeeded, runs: CaseRun[]) {
  const existing = await org.draftForRun(userId, result.runId);
  if (existing) return { state: "draft", ...existing };
  const obj = await env.MIRA_FILES.get(result.outputKey);
  if (!obj || obj.size !== result.file.size) return { state: "unavailable", runId: result.runId };
  const bytes = new Uint8Array(await obj.arrayBuffer());
  const sha = await sha256Hex(bytes);
  if (sha !== result.file.sha256) return { state: "unavailable", runId: result.runId };
  const info = await org.info();
  if (!info) return { state: "unavailable", runId: result.runId };
  const { documentId, versionId } = await draftIds(result.runId);
  const key = `org/${info.id}/d/${documentId}/${versionId}/${result.file.name}`;
  const inspection = result.file.name.toLowerCase().endsWith(".docx") ? await docxParts(bytes) : null;
  const assessment = assessRequiredContent(proposal.requiredContent, result.requiredContentReport, inspection?.parts ?? null,
    { rationale: proposal.requiredContentRationale ?? null, staged: proposal.files.map((f) => f.name), inspection: inspection ? { complete: inspection.complete, skipped: inspection.skipped } : null });
  const run = runs.find((r) => r.runId === result.runId);
  const meta = { status: "draft_for_review", notice: DRAFT_NOTICE, runId: result.runId, proposalId: proposalIdOf(proposal), proposalSha256: proposal.sha256,
    binding: proposal.binding ?? null, writerInstructions: run?.writerInstructions ?? null, approval: run?.audit?.approval ?? null, simulated: result.simulated, writerNotes: result.findings, assessment,
    humanReview: "recorded separately (reviews); the ledger and the document check are not a review" };
  await env.MIRA_FILES.put(key, bytes, { customMetadata: { sha256: sha } });
  const r = await org.publishDraft(userId, conversationId, { runId: result.runId, documentId, versionId, title: `Draft: ${result.file.name}`, name: result.file.name,
    sha256: sha, size: bytes.byteLength, key, derivedFrom: sources, meta, ...(run?.audit?.approval?.execGen !== undefined ? { execGen: run.audit.approval.execGen } : {}) });
  if (!r.ok) { await env.MIRA_FILES.delete(key); return { state: "unavailable", runId: result.runId, reason: r.error }; }
  return { state: "draft", documentId: r.documentId, versionId: r.versionId };
}
