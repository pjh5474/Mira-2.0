// Audio transcription (ADR-86) for a registered audio version: one batch STT call through the Workers AI binding with the AI Gateway
// (no cache, no payload log), booked on the pilot envelope like Think (per audio minute, reserved for the admitted maximum duration and
// settled from the provider-reported duration; an unknown outcome counts the whole reservation and stays unreconciled, never zero).
// The transcript is registered as a new source document DERIVED from the audio (same project, site and blinding), so access to it
// follows the audio. Speaker labels are numbered diarization hints. Synthetic audio only until recording, processing and retention of
// real recordings are authorized.

import type { OrganizationStore } from "./organization";
import { parseBudget } from "../runtime/budget-config";
import { pilotEnvelope, recordsEnabled } from "../runtime/think-accounting";
import { sha256Hex } from "../runtime/workspace";
import { AUDIO_TYPES, DEFAULT_STT_MODEL, STT_MAX_BYTES, STT_MAX_MINUTES, STT_MODELS, correctTranscript, parseTranscript, segmentsFrom, speakerLabel,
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

export async function transcribe(env: E, org: Org, orgId: string, userId: string, versionId: string, body: { language?: unknown; keyterms?: unknown; diarize?: unknown }) {
  const problem = audioProblem(env);
  if (problem) return json({ error: problem }, 409);
  const language = body.language === "auto" ? null : typeof body.language === "string" && /^[a-z]{2}$/.test(body.language) ? body.language : "ko";
  const keyterms = Array.isArray(body.keyterms) ? [...new Set(body.keyterms.filter((k): k is string => typeof k === "string").map((k) => k.trim()).filter((k) => KEYTERM.test(k)))].slice(0, 100) : [];
  const a = await org.audioForTranscription(userId, versionId);
  if (!a.ok) return refuse(a);
  if (a.size > STT_MAX_BYTES) return json({ error: `audio files up to ${STT_MAX_BYTES / 1024 / 1024} MB can be transcribed` }, 413);
  const object = await env.MIRA_FILES.get(a.key);
  const bytes = object && object.size === a.size ? new Uint8Array(await object.arrayBuffer()) : null;
  if (!bytes || await sha256Hex(bytes) !== a.sha256) return json({ error: "the audio is unavailable or failed its integrity check" }, 410);
  const model = sttModel(env), spec = STT_MODELS[model]!;
  const diarize = spec.diarization && body.diarize !== false;
  const runId = `stt-${crypto.randomUUID()}`, label = `transcription:${versionId}`;
  const reserve = sttReserveUsd(model);
  const ledgerName = `experiment-${env.MIRA_THINK_EXPERIMENT_ID}`;
  const X = env.CaseLedger.getByName(ledgerName);
  await X.create(ledgerName, `Think experiment ${env.MIRA_THINK_EXPERIMENT_ID}`, { ifMissing: true });
  const booked = await X.reserve({ runId, role: "utility", label, fixedLimitUsd: reserve }, { perRunUsd: reserve, perCaseUsd: parseBudget(env.MIRA_THINK_EXPERIMENT_CAP_USD, 0), minStartUsd: reserve });
  if (!booked.ok) return json({ error: `pilot budget: ${booked.reason}` }, 409);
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
    return json({ error: "transcription failed; its cost is counted as unknown until reconciled", detail: String((e as Error).message).slice(0, 180) }, 502);
  }
  const { segments, duration, language: detected } = segmentsFrom(result);
  const costUsd = duration === null ? null : sttCostUsd(model, duration);
  await X.settle(runId, { costUsd, started: true, outcome: segments.length ? "answered" : "empty", ...(costUsd === null ? { note: "no provider-reported duration" } : {}) });
  if (!segments.length) return json({ error: "the model returned no transcript for this audio", durationSec: duration, costUsd }, 502);
  if (duration !== null && duration / 60 > STT_MAX_MINUTES) return json({ error: `audio longer than ${STT_MAX_MINUTES} minutes is not admitted`, costUsd }, 413);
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
  if (!reg.ok) { await env.MIRA_FILES.delete(key); return refuse(reg); }
  return json({ ...reg, name, segments: segments.length, durationSec: duration, costUsd, model, diarize }, 201);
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
