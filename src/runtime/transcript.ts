// Prerecorded audio as a communication source (ADR-86): a registered audio version is transcribed once by a batch STT model into a
// DERIVED text version (one timestamped segment per line), which then flows through the existing text path unchanged: citeText, ev-
// references, Contact Log and operational record proposals, CRA approval. The transcript is a representation of the audio, not proof of
// what was said; speaker labels are diarization hints, never identities. A CRA correction is a new version of the transcript document;
// the audio and every earlier transcript version stay as registered. Pure: no I/O.

export const AUDIO_NAME = /\.(mp3|m4a|wav|ogg|webm|flac)$/i;
export const AUDIO_TYPES: Record<string, string> = {
  mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", webm: "audio/webm", flac: "audio/flac"
};
export const TRANSCRIPT_NAME = /\.transcript\.txt$/i;
/** The reader id recorded on a transcript citation: line ranges of the transcript version, located in time by their own line prefixes. */
export const TRANSCRIPT_READER_ID = "mira-transcript-lines-v1";
/** The STT input limit through the binding (a base64 data URI, at most 25 MB of audio). */
export const STT_MAX_BYTES = 25 * 1024 * 1024;
/** Admitted maximum audio duration, which bounds the reservation (owner: velocity, but meaningful runaway protection). */
export const STT_MAX_MINUTES = 180;

export interface SttModel { usdPerMinute: number; diarization: boolean; keyterms: boolean }
/** Batch STT models priced per audio minute (Cloudflare model pages, 2026-12-11). Only these may run. */
export const STT_MODELS: Readonly<Record<string, SttModel>> = Object.freeze({
  "xai/grok-stt": { usdPerMinute: 0.001667, diarization: true, keyterms: true },
  "@cf/openai/whisper-large-v3-turbo": { usdPerMinute: 0.0005, diarization: false, keyterms: false }
});
export const DEFAULT_STT_MODEL = "xai/grok-stt";
export const sttReserveUsd = (model: string) => Math.ceil(STT_MODELS[model]!.usdPerMinute * STT_MAX_MINUTES * 100) / 100;
export const sttCostUsd = (model: string, seconds: number) => Math.round(STT_MODELS[model]!.usdPerMinute * (seconds / 60) * 1e6) / 1e6;

export interface Segment { start: number; end: number; speaker: number | null; text: string }

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
/**
 * Segments from a model's result. Word-level results (Grok STT) are grouped by speaker, at pauses and at sentence ends after a while;
 * segment-level results (Whisper) are kept as they are. Unknown shapes give no segments (the caller refuses rather than guess).
 */
export function segmentsFrom(result: unknown): { segments: Segment[]; duration: number | null; language: string | null } {
  const r = (result && typeof result === "object" && "result" in (result as object) ? (result as { result: unknown }).result : result) as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return { segments: [], duration: null, language: null };
  const language = typeof r.language === "string" ? r.language : null;
  let duration = num(r.duration);
  const out: Segment[] = [];
  if (Array.isArray(r.words) && r.words.length) {
    let cur: Segment | null = null;
    for (const w of r.words as Record<string, unknown>[]) {
      const text = typeof w.text === "string" ? w.text.trim() : "", start = num(w.start), end = num(w.end);
      if (!text || start === null || end === null) continue;
      const speaker = typeof w.speaker === "number" ? w.speaker : null;
      const sentenceEnd = !!cur && /[.?!。？！]$/.test(cur.text);
      if (!cur || speaker !== cur.speaker || start - cur.end > 1.0 || cur.end - cur.start > 30 || (sentenceEnd && cur.end - cur.start > 12)) {
        if (cur) out.push(cur);
        cur = { start, end, speaker, text };
      } else { cur.end = end; cur.text += ` ${text}`; }
    }
    if (cur) out.push(cur);
  } else if (Array.isArray(r.segments)) {
    for (const s of r.segments as Record<string, unknown>[]) {
      const text = typeof s.text === "string" ? s.text.trim() : "", start = num(s.start), end = num(s.end);
      if (text && start !== null && end !== null) out.push({ start, end, speaker: null, text });
    }
    const info = r.transcription_info as Record<string, unknown> | undefined;
    duration ??= num(info?.duration);
  }
  return { segments: out, duration, language };
}

export const clock = (sec: number) => {
  const t = Math.max(0, sec), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
};
const unclock = (v: string) => { const [h, m, s] = v.split(":"); return Number(h) * 3600 + Number(m) * 60 + Number(s); };
/** Speaker labels as the model separated them: numbered hints ("화자 1"), never names. */
export const speakerLabel = (n: number | null) => (n === null ? null : `화자 ${n + 1}`);

const LINE = /^\[(\d{2}:\d{2}:\d{2}\.\d)-(\d{2}:\d{2}:\d{2}\.\d)\] (?:([^:\n]{1,60}): )?(.*)$/;
export function transcriptText(segments: { start: number; end: number; speaker: string | null; text: string }[]) {
  return segments.map((s) => `[${clock(s.start)}-${clock(s.end)}] ${s.speaker ? `${s.speaker}: ` : ""}${s.text.replace(/\s*\n\s*/g, " ").trim()}`).join("\n") + "\n";
}
export interface TranscriptLine { start: number; end: number; speaker: string | null; text: string }
export function parseTranscript(text: string): TranscriptLine[] | null {
  const out: TranscriptLine[] = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.trim()) continue;
    const m = LINE.exec(line);
    if (!m) return null;
    out.push({ start: unclock(m[1]!), end: unclock(m[2]!), speaker: m[3] ?? null, text: m[4]! });
  }
  return out;
}

/** Where a cited line range sits in the recording: its time span and the speaker labels on those lines. */
export function transcriptSpan(text: string, lines: string): { start: number; end: number; speakers: string[] } | null {
  const m = /^(\d+)(?:-(\d+))?$/.exec(lines.trim());
  if (!m) return null;
  const all = text.replace(/\r\n?/g, "\n").split("\n");
  const from = Number(m[1]), to = Number(m[2] ?? m[1]);
  const picked = all.slice(from - 1, to).map((l) => LINE.exec(l)).filter((x): x is RegExpExecArray => !!x);
  if (!picked.length) return null;
  return { start: unclock(picked[0]![1]!), end: unclock(picked.at(-1)![2]!), speakers: [...new Set(picked.map((p) => p[3]).filter((s): s is string => !!s))] };
}
/** The citation location of a transcript line range: time span, speaker labels (hints) and the lines. */
export function transcriptLocation(text: string, lines: string, lineLocation: string) {
  const span = transcriptSpan(text, lines);
  return span ? `${clock(span.start)}-${clock(span.end)}${span.speakers.length ? ` · ${span.speakers.join(", ")}` : ""} · ${lineLocation}` : lineLocation;
}

/**
 * A CRA correction of a transcript version: the same segments in the same order with the same time stamps; text and speaker labels may
 * change (a label may become a role or name the CRA establishes, e.g. "CRC (CRA 확인)"). Returns the new text or the problem.
 */
export function correctTranscript(base: string, edits: { speaker: string | null; text: string }[]): { text: string } | { error: string } {
  const lines = parseTranscript(base);
  if (!lines) return { error: "the base version is not a Mira transcript" };
  if (edits.length !== lines.length) return { error: "a correction keeps every segment and its time stamps (edit the text; leave a segment empty to mark it inaudible)" };
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const e = edits[i]!;
    const speaker = e.speaker?.trim() || null, text = e.text.replace(/\s*\n\s*/g, " ").trim() || "(알아들을 수 없음)";
    if (speaker && (speaker.length > 60 || /[:\[\]\n]/.test(speaker))) return { error: `segment ${i + 1}: a speaker label is at most 60 characters without ':' or brackets` };
    if (text.length > 4000) return { error: `segment ${i + 1} is too long` };
    out.push({ start: lines[i]!.start, end: lines[i]!.end, speaker, text });
  }
  const text = transcriptText(out);
  return text === base.replace(/\r\n?/g, "\n") ? { error: "nothing changed" } : { text };
}
