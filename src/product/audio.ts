// Audio transcription (ADR-86) for a registered audio version: one batch STT call through the Workers AI binding with the AI Gateway
// (no cache, no payload log), booked on the pilot envelope like Think (per audio minute, reserved for the admitted maximum duration and
// settled from the provider-reported duration; an unknown outcome counts the whole reservation and stays unreconciled, never zero).
// The transcript is registered as a new source document DERIVED from the audio (same project, site and blinding), so access to it
// follows the audio. Speaker labels are numbered diarization hints. Synthetic audio only until recording, processing and retention of
// real recordings are authorized.

import { unknownSpendAdmits } from "../studio/limits";
import type { OrganizationStore } from "./organization";
import { parseBudget } from "../runtime/budget-config";
import { pilotEnvelope, recordsEnabled } from "../runtime/think-accounting";
import { sha256Hex } from "../runtime/workspace";
import { handleStudio } from "../studio/api";
import { connectSource } from "./workspace";
import { AUDIO_TYPES, DEFAULT_STT_MODEL, STT_MAX_BYTES, STT_MAX_MINUTES, STT_MODELS, STT_UNVERIFIED_MAX_BYTES, audioDurationSec, correctTranscript, parseTranscript, segmentsFrom, speakerLabel,
  sttCostUsd, sttReserveUsd, transcriptText } from "../runtime/transcript";

type Org = DurableObjectStub<OrganizationStore>;
type Transcript = Extract<Awaited<ReturnType<OrganizationStore["transcriptOf"]>>, { key: string }>;
const H = { "cache-control": "no-store", "x-content-type-options": "nosniff", "content-type": "application/json" };
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: H });
const refuse = (r: { status: number; error: string }) => json({ error: r.error }, r.status);
type E = Env & { MIRA_STT_MODEL?: string; MIRA_THINK_EXPERIMENT_ID?: string; MIRA_THINK_EXPERIMENT_CAP_USD?: string; MIRA_PAID_EXECUTION?: string; AI_GATEWAY_ID?: string };

export const sttModel = (env: E) => (env.MIRA_STT_MODEL && Object.hasOwn(STT_MODELS, env.MIRA_STT_MODEL) ? env.MIRA_STT_MODEL : DEFAULT_STT_MODEL);
/** Audio transcription runs where Operational Records run (company-test), with paid execution and a pilot envelope to book on. */
export const audioProblem = (env: E) => !recordsEnabled(env) ? "audio transcription is not enabled in this environment"
  : env.MIRA_PAID_EXECUTION !== "true" || !pilotEnvelope(env) ? "audio transcription needs paid execution and the pilot envelope" : !env.AI_GATEWAY_ID ? "the AI Gateway is not configured" : null;

function base64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const KEYTERM = /^[^\n]{1,50}$/;

type Outcome = { ok: true; data: Record<string, unknown> & { versionId: string } } | { ok: false; status: number; data: Record<string, unknown> & { error: string } };
const bad = (status: number, data: Record<string, unknown> & { error: string }): Outcome => ({ ok: false, status, data });
/** One transcription of a claimed recording: verify, book, call the model once, register the transcript (derived from the audio). */
async function runTranscription(env: E, org: Org, orgId: string, userId: string, versionId: string, body: { language?: unknown; keyterms?: unknown; diarize?: unknown }): Promise<Outcome> {
  const problem = audioProblem(env);
  if (problem) return bad(409, { error: problem });
  const language = body.language === "auto" ? null : typeof body.language === "string" && /^[a-z]{2}$/.test(body.language) ? body.language : "ko";
  const keyterms = Array.isArray(body.keyterms) ? [...new Set(body.keyterms.filter((k): k is string => typeof k === "string").map((k) => k.trim()).filter((k) => KEYTERM.test(k)))].slice(0, 100) : [];
  const a = await org.audioForTranscription(userId, versionId);
  if (!a.ok) return bad((a as { status: number }).status, { error: (a as { error: string }).error });
  if (a.size > STT_MAX_BYTES) return bad(413, { error: `audio files up to ${STT_MAX_BYTES / 1024 / 1024} MB can be transcribed` });
  const object = await env.MIRA_FILES.get(a.key);
  const bytes = object && object.size === a.size ? new Uint8Array(await object.arrayBuffer()) : null;
  if (!bytes || await sha256Hex(bytes) !== a.sha256) return bad(410, { error: "the audio is unavailable or failed its integrity check" });
  // Admission before any booking or dispatch: the duration comes from the file's own headers. A file that states none is admitted only
  // when it is too small to exceed the limit at the lowest practical speech bitrate.
  const ext0 = a.name.split(".").pop()!.toLowerCase(), stated = audioDurationSec(bytes, ext0);
  if (stated !== null && stated / 60 > STT_MAX_MINUTES) return bad(413, { error: `audio longer than ${STT_MAX_MINUTES} minutes is not admitted`, durationSec: Math.round(stated) });
  if (stated === null && bytes.byteLength > STT_UNVERIFIED_MAX_BYTES)
    return bad(422, { error: `the recording's length could not be read from the file; convert it to MP3, M4A, WAV or FLAC, or split it (files over ${Math.floor(STT_UNVERIFIED_MAX_BYTES / 1024 / 1024)} MB need a readable length)` });
  const model = sttModel(env), spec = STT_MODELS[model]!;
  const diarize = spec.diarization && body.diarize !== false;
  const runId = `stt-${crypto.randomUUID()}`, label = `transcription:${versionId}`;
  const reserve = sttReserveUsd(model);
  const ledgerName = `experiment-${env.MIRA_THINK_EXPERIMENT_ID}`;
  const X = env.CaseLedger.getByName(ledgerName);
  await X.create(ledgerName, `Think experiment ${env.MIRA_THINK_EXPERIMENT_ID}`, { ifMissing: true });
  const booked = await X.reserve({ runId, role: "utility", label, fixedLimitUsd: reserve }, { perRunUsd: reserve, perCaseUsd: parseBudget(env.MIRA_THINK_EXPERIMENT_CAP_USD, 0), minStartUsd: reserve, unknownSpendAdmits: unknownSpendAdmits(env) });
  if (!booked.ok) return bad(409, { error: `pilot budget: ${booked.reason}` });
  const ext = a.name.split(".").pop()!.toLowerCase();
  const input = model === "xai/grok-stt"
    ? { file: `data:${AUDIO_TYPES[ext]};base64,${base64(bytes)}`, ...(language ? { language } : {}), diarize, format: true, ...(keyterms.length ? { keyterm: keyterms } : {}) }
    : { audio: base64(bytes), task: "transcribe", vad_filter: true, ...(language ? { language } : {}), ...(keyterms.length ? { initial_prompt: keyterms.join(", ") } : {}) };
  let result: unknown;
  const started = Date.now();
  try {
    result = await (env.AI as unknown as { run(m: string, i: unknown, o: unknown): Promise<unknown> }).run(model, input,
      { gateway: { id: env.AI_GATEWAY_ID!, skipCache: true, collectLog: false, metadata: { agent_role: "stt", run_id: runId } } });
  } catch (e) {
    // The provider may or may not have processed (and billed) the audio: the whole reservation counts until an operator reconciles it.
    await X.settle(runId, { costUsd: null, started: true, outcome: "failed", note: String((e as Error).message).slice(0, 180), uncertain: true });
    return bad(502, { error: "transcription failed; its cost is counted as unknown until reconciled", detail: String((e as Error).message).slice(0, 180) });
  }
  const { segments, duration, language: detected } = segmentsFrom(result);
  const costUsd = duration === null ? null : sttCostUsd(model, duration);
  await X.settle(runId, { costUsd, started: true, outcome: segments.length ? "answered" : "empty", ...(costUsd === null ? { note: "no provider-reported duration" } : {}) });
  if (!segments.length) return bad(502, { error: "the model returned no transcript for this audio", durationSec: duration, costUsd });
  if (duration !== null && duration / 60 > STT_MAX_MINUTES) return bad(413, { error: `audio longer than ${STT_MAX_MINUTES} minutes is not admitted`, costUsd });
  const text = transcriptText(segments.map((s) => ({ ...s, speaker: speakerLabel(s.speaker) })));
  const stem = a.name.slice(0, a.name.lastIndexOf("."));
  const name = `${stem}.transcript.txt`.slice(-180);
  const documentId = `d-${crypto.randomUUID()}`, newVersion = `v-${crypto.randomUUID()}`;
  const key = `org/${orgId}/d/${documentId}/${newVersion}/${name}`;
  const data = new TextEncoder().encode(text);
  await env.MIRA_FILES.put(key, data);
  const reg = await org.registerTranscript(userId, versionId, documentId, newVersion, { name, sha256: await sha256Hex(data), size: data.byteLength, key }, {
    model, params: { language: language ?? "auto", diarize, keyterms }, runId, durationSec: duration, detectedLanguage: detected, costUsd, segments: segments.length,
    speakers: new Set(segments.map((s) => s.speaker).filter((s) => s !== null)).size, createdAt: Date.now(), processingMs: Date.now() - started });
  if (!reg.ok) { await env.MIRA_FILES.delete(key); return bad((reg as { status: number }).status, { error: (reg as { error: string }).error }); }
  return { ok: true, data: { ...(reg as { versionId: string; documentId: string }), name, segments: segments.length, durationSec: duration, costUsd, model, diarize } };
}

/** The Documents action (and any direct request): claim the recording (one paid run per recording), transcribe, record a failure. */
export async function transcribe(env: E, org: Org, orgId: string, userId: string, versionId: string, body: { language?: unknown; keyterms?: unknown; diarize?: unknown }) {
  const problem = audioProblem(env);
  if (problem) return json({ error: problem }, 409);
  const claim = await org.claimTranscription(userId, versionId);
  if (!claim.ok) return refuse(claim as unknown as { status: number; error: string });
  const r = await runTranscription(env, org, orgId, userId, versionId, body);
  if (!r.ok) { await org.failRecording(versionId, r.data.error); return json(r.data, r.status); }
  return json(r.data, 201);
}

/**
 * The background step of one queued recording (the organization store's alarm): transcribe it once (unless a transcript exists),
 * connect the transcript to the conversation it was attached in, and, when asked, start a conversation whose Think turn proposes the
 * Contact Log and related records and describes the recording (title, sites). The user need not be present; nothing is approved.
 */
export async function processRecording(env: E, org: Org, orgId: string, versionId: string) {
  const job = await org.recordingJob(versionId);
  if (!job || job.status !== "queued") return;
  let transcript = job.transcriptVersionId;
  if (!transcript) {
    const problem = audioProblem(env);
    if (problem) { await org.failRecording(versionId, problem); return; }
    const claim = await org.claimTranscription(job.userId, versionId);
    // Another run holds it (a foreground claim): leave it to that run; failing it here would close a live execution.
    if (!claim.ok) { const err = (claim as unknown as { error: string }).error; if (!/being transcribed/.test(err)) await org.failRecording(versionId, err); return; }
    const r = await runTranscription(env, org, orgId, job.userId, versionId, { language: "ko", keyterms: job.keyterms });
    if (!r.ok) { await org.failRecording(versionId, r.data.error); return; }
    transcript = r.data.versionId;
    if (job.originConversation) {
      const c = await connectSource(env, org as never, job.userId, job.originConversation.id, job.originConversation.caseId, transcript);
      if (!c.ok) await org.failRecording(versionId, "transcribed, but the transcript could not be connected to its conversation; add it from Communications");
    }
  }
  if (!job.analyze) { await org.recordingTranscribed(versionId); return; }
  const sites = job.siteMode === "study" ? "과제(스터디) 수준의 연락이며 특정 기관에 대한 것이 아니야." : job.siteMode === "auto" || !job.sites.length
    ? "관련 기관은 전사본과 프로젝트 기관 정보로 판단해 줘. 핵심 기관과 언급만 된 기관을 구분하고, 불확실하면 정하지 마."
    : `관련 기관: ${job.sites.join(", ")}.`;
  const text = `녹음 "${job.title}"의 전사본으로 연락 기록을 제안해 줘. 연락일: ${job.contactDate ?? "확인되지 않음(원문에 없으면 비워 둬)"}. ${sites} `
    + `프로젝트 기관(번호 기관명): ${job.projectSites.join(", ") || "없음"}. 기관을 확인하려고 다른 기관의 문서를 열거나 인용하지 마(인용한 근거가 기록의 열람 범위를 정해). `
    + "후속 조치가 필요한 내용은 이슈·조치·결정으로 제안해 줘. 먼저 describeRecording으로 이 녹음의 짧은 제목과 관련 기관(핵심·언급 구분)을 기록해 줘.";
  // The analysis conversation is recorded on the recording BEFORE its turn is submitted (and the turn's request key derives from it), so
  // replay after an interruption starts no second conversation or paid turn automatically (the recording is no longer queued). An explicit
  // analyze-retry by the user starts a new conversation; an unsent one is not resumed (accepted pilot.4 limitation).
  const started = await startConversation(env, org, orgId, job.userId, job.projectId, `${job.title} 연락 기록`.slice(0, 160), [transcript], text,
    { beforeAsk: (conversationId) => org.recordingAnalyzing(versionId, conversationId), key: (conversationId) => `rec-${conversationId}` });
  if (!started.ok) { await org.failRecording(versionId, `transcribed; proposals could not be started: ${started.error}`); return; }
}

/** A conversation with the given sources and a first request, exactly as the product route creates one (ledger, sources, ask). */
export async function startConversation(env: Env, org: Org, orgId: string, userId: string, projectId: string, title: string, versionIds: string[], text: string,
  opts: { beforeAsk?: (conversationId: string) => Promise<unknown>; key?: (conversationId: string) => string } = {}) {
  const caseId = `case-${crypto.randomUUID()}`;
  const r = await org.createConversation(userId, projectId, title, versionIds, caseId);
  if (!r.ok) { const f = r as unknown as { error: string; status: number }; return { ok: false as const, status: f.status, error: f.error }; }
  const c = r as unknown as { conversationId: string; sources: { name: string; key: string; size: number; sha256: string; role: "template" | "reference"; versionId: string; knowledge?: string }[] };
  try {
    const ledger = env.CaseLedger.getByName(caseId);
    await ledger.create(caseId, title.slice(0, 160), { tenant: { orgId, projectId, userId, conversationId: c.conversationId, inputPrefix: `org/${orgId}/d/` } });
    for (const s of c.sources) {
      const added = await ledger.addProductFile({ name: s.name, key: s.key, size: s.size, sha256: s.sha256, role: s.role, versionId: s.versionId, origin: "user", ...(s.knowledge ? { knowledge: s.knowledge } : {}) });
      if (!added.ok) throw new Error(added.reason);
    }
  } catch (e) {
    await org.deleteConversation(userId, c.conversationId);
    return { ok: false as const, status: 503, error: `the conversation could not be prepared (${(e as Error).message})` };
  }
  if (opts.beforeAsk) await opts.beforeAsk(c.conversationId);
  const target = new URL(`/api/studio/cases/${caseId}/ask`, "https://mira.internal");
  const res = await handleStudio(new Request(target, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, key: (opts.key?.(c.conversationId) ?? `rec-${crypto.randomUUID()}`).slice(0, 80), task: "workspace" }) }), env, target, { productCase: caseId });
  await org.touchConversation(c.conversationId);
  if (!res.ok) return { ok: false as const, status: res.status, error: `the request was not accepted (${res.status})`, conversationId: c.conversationId };
  return { ok: true as const, conversationId: c.conversationId };
}

/** The transcript version, its provenance and its segments (for review and playback). */
export async function readTranscript(env: Env, org: Org, userId: string, versionId: string) {
  const got = await org.transcriptOf(userId, versionId);
  if (!got.ok) return refuse(got as unknown as { status: number; error: string });
  const t = got as unknown as Transcript;
  const object = await env.MIRA_FILES.get(t.key);
  const bytes = object && object.size === t.size ? new Uint8Array(await object.arrayBuffer()) : null;
  if (!bytes || await sha256Hex(bytes) !== t.sha256) return json({ error: "the transcript is unavailable or failed its integrity check" }, 410);
  const segments = parseTranscript(new TextDecoder().decode(bytes));
  if (!segments) return json({ error: "not a Mira transcript" }, 422);
  // The final authorization and its audit after the storage read (access may have been revoked meanwhile); no await after it.
  const issued = await org.issue(userId, versionId, "view", t.sha256);
  if (!issued.ok) return refuse(issued as unknown as { status: number; error: string });
  const { key: _k, ...rest } = t;
  return json({ ...rest, segments });
}

/** A CRA correction: same segments and time stamps, edited text and speaker labels; a new version of the transcript document. */
export async function correct(env: Env, org: Org, orgId: string, userId: string, versionId: string, body: { segments?: unknown; note?: unknown }) {
  const got = await org.transcriptOf(userId, versionId);
  if (!got.ok) return refuse(got as unknown as { status: number; error: string });
  const t = got as unknown as Transcript;
  if (!Array.isArray(body.segments)) return json({ error: "segments are required" }, 400);
  const object = await env.MIRA_FILES.get(t.key);
  const bytes = object && object.size === t.size ? new Uint8Array(await object.arrayBuffer()) : null;
  if (!bytes || await sha256Hex(bytes) !== t.sha256) return json({ error: "the transcript is unavailable or failed its integrity check" }, 410);
  const edits = (body.segments as Record<string, unknown>[]).map((s) => ({ speaker: typeof s?.speaker === "string" ? s.speaker : null, text: typeof s?.text === "string" ? s.text : "" }));
  const next = correctTranscript(new TextDecoder().decode(bytes), edits);
  if ("error" in next) return json({ error: next.error }, 400);
  const newVersion = `v-${crypto.randomUUID()}`, key = `org/${orgId}/d/${t.documentId}/${newVersion}/${t.name}`;
  const data = new TextEncoder().encode(next.text);
  await env.MIRA_FILES.put(key, data);
  const r = await org.addTranscriptVersion(userId, versionId, newVersion, { name: t.name, sha256: await sha256Hex(data), size: data.byteLength, key }, typeof body.note === "string" ? body.note : "");
  if (!r.ok) { await env.MIRA_FILES.delete(key); return refuse(r); }
  return json(r, 201);
}
