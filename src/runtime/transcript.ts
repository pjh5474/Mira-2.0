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

/**
 * The recording's duration in seconds read from its own container headers (never from client metadata): WAV (data size / byte rate),
 * FLAC (STREAMINFO), MP4/M4A (mvhd), MP3 (Xing/Info or VBRI frame count, else the first frame's constant bitrate), Ogg (last granule
 * position at the Opus or Vorbis rate) and WebM (Segment Info Duration). Null when the container does not state it.
 */
export function audioDurationSec(b: Uint8Array, ext: string): number | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const str = (o: number, n: number) => (o + n <= b.length ? String.fromCharCode(...b.subarray(o, o + n)) : "");
  const ok = (s: number | null) => (s !== null && Number.isFinite(s) && s > 0 ? s : null);
  try {
    if (ext === "wav") {
      if (str(0, 4) !== "RIFF" || str(8, 4) !== "WAVE") return null;
      let o = 12, rate = 0;
      while (o + 8 <= b.length) {
        const id = str(o, 4), size = dv.getUint32(o + 4, true);
        if (id === "fmt ") rate = dv.getUint32(o + 16, true);
        if (id === "data") return rate ? ok(Math.min(size, b.length - o - 8) / rate) : null;
        o += 8 + size + (size % 2);
      }
      return null;
    }
    if (ext === "flac") {
      if (str(0, 4) !== "fLaC" || (b[4]! & 0x7f) !== 0) return null;
      const s = 8 + 10, sr = (b[s]! << 12) | (b[s + 1]! << 4) | (b[s + 2]! >> 4);
      const total = (b[s + 3]! & 0x0f) * 2 ** 32 + dv.getUint32(s + 4);
      return sr && total ? ok(total / sr) : null;
    }
    if (ext === "m4a") {
      const box = (from: number, to: number, want: string): [number, number] | null => {
        let o = from;
        while (o + 8 <= to) {
          let size = dv.getUint32(o), head = 8;
          if (size === 1) { size = Number(dv.getBigUint64(o + 8)); head = 16; } else if (size === 0) size = to - o;
          if (size < head) return null;
          if (str(o + 4, 4) === want) return [o + head, Math.min(o + size, to)];
          o += size;
        }
        return null;
      };
      const moov = box(0, b.length, "moov"), mvhd = moov && box(moov[0], moov[1], "mvhd");
      if (!mvhd) return null;
      const v = b[mvhd[0]]!, p = mvhd[0] + 4;
      const scale = dv.getUint32(p + (v === 1 ? 16 : 8)), dur = v === 1 ? Number(dv.getBigUint64(p + 20)) : dv.getUint32(p + 12);
      return scale ? ok(dur / scale) : null;
    }
    if (ext === "mp3") {
      let o = 0;
      if (str(0, 3) === "ID3") o = 10 + ((b[6]! & 0x7f) << 21 | (b[7]! & 0x7f) << 14 | (b[8]! & 0x7f) << 7 | (b[9]! & 0x7f)) + (b[5]! & 0x10 ? 10 : 0);
      while (o + 4 <= b.length && !(b[o] === 0xff && (b[o + 1]! & 0xe0) === 0xe0)) o++;
      if (o + 4 > b.length) return null;
      const ver = (b[o + 1]! >> 3) & 3, layer = (b[o + 1]! >> 1) & 3, bi = b[o + 2]! >> 4, si = (b[o + 2]! >> 2) & 3, mono = (b[o + 3]! >> 6) === 3;
      if (ver === 1 || layer !== 1 || bi === 0 || bi === 15 || si === 3) return null; // Layer III only
      const mpeg1 = ver === 3;
      const sr = [[11025, 12000, 8000], [0, 0, 0], [22050, 24000, 16000], [44100, 48000, 32000]][ver]![si]!;
      const kbps = (mpeg1 ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160])[bi]!;
      const spf = mpeg1 ? 1152 : 576, x = o + 4 + (mpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17));
      if (str(x, 4) === "Xing" || str(x, 4) === "Info") return dv.getUint32(x + 4) & 1 ? ok(dv.getUint32(x + 8) * spf / sr) : null;
      if (str(o + 36, 4) === "VBRI") return ok(dv.getUint32(o + 36 + 14) * spf / sr);
      return ok(((b.length - o) * 8) / (kbps * 1000));
    }
    if (ext === "ogg") {
      const opus = str(28, 8) === "OpusHead", vorbis = str(29, 6) === "vorbis";
      const rate = opus ? 48000 : vorbis ? dv.getUint32(40, true) : 0;
      if (!rate) return null;
      for (let o = b.length - 27; o >= 0; o--) {
        if (b[o] !== 0x4f || str(o, 4) !== "OggS") continue;
        const g = Number(dv.getBigInt64(o + 6, true));
        return g > 0 ? ok((g - (opus ? dv.getUint16(36, true) : 0)) / rate) : null;
      }
      return null;
    }
    if (ext === "webm") {
      // Segment Info (0x1549A966): TimecodeScale (0x2AD7B1, default 1 ms) and Duration (0x4489, a float in timecode units).
      const find = (id: number[], from: number, to: number) => { for (let o = from; o + id.length <= to; o++) if (id.every((v, k) => b[o + k] === v)) return o; return -1; };
      const info = find([0x15, 0x49, 0xa9, 0x66], 0, Math.min(b.length, 1 << 20));
      if (info < 0) return null;
      const end = Math.min(b.length, info + 4096);
      const d = find([0x44, 0x89], info, end);
      if (d < 0) return null;
      const len = b[d + 2] === 0x84 ? 4 : b[d + 2] === 0x88 ? 8 : 0;
      if (!len) return null;
      const units = len === 4 ? dv.getFloat32(d + 3) : dv.getFloat64(d + 3);
      const ts = find([0x2a, 0xd7, 0xb1], info, end);
      let scale = 1e6;
      if (ts >= 0) { const n = b[ts + 3]! & 0x0f; if ((b[ts + 3]! & 0xf0) === 0x80 && n >= 1 && n <= 8) { scale = 0; for (let k = 0; k < n; k++) scale = scale * 256 + b[ts + 4 + k]!; } }
      return ok((units * scale) / 1e9);
    }
  } catch { return null; }
  return null;
}
/** The largest file that cannot exceed the duration limit even at the lowest practical speech bitrate (6 kbps): admissible without a stated duration. */
export const STT_UNVERIFIED_MAX_BYTES = Math.floor((STT_MAX_MINUTES * 60 * 6000) / 8);
