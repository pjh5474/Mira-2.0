// The file chooser of the registry forms (project documents, Company Knowledge registration and versions). It checks, before upload, the
// same rules the server applies (supported extension, a usable file name, 1 byte to 50 MiB), so the user learns of a wrong file at once; the
// server still validates every upload.
import { Input } from "@/components/ui/input";

export const SUPPORTED = ["docx", "xlsx", "pdf", "md", "txt", "csv", "pptx"] as const;
/** Recordings (project documents only): used through their transcript. */
export const AUDIO = ["mp3", "m4a", "wav", "ogg", "webm", "flac"] as const;
const MAX_BYTES = 50 * 1024 * 1024;
const types = (audio: boolean): readonly string[] => (audio ? [...SUPPORTED, ...AUDIO] : SUPPORTED);
const nameRule = (audio: boolean) => new RegExp(`^[^\\/\u0000-\u001f]{1,180}\.(${types(audio).join("|")})$`, "i");

/** Why a file cannot be registered, or null. */
export function fileProblem(f: File | null, audio = false): string | null {
  if (!f) return "파일을 고르세요.";
  if (!nameRule(audio).test(f.name) || f.name.startsWith("-") || f.name.startsWith(".")) return `지원하지 않는 파일입니다. ${types(audio).map((x) => x.toUpperCase()).join(", ")} 형식만 등록할 수 있습니다.`;
  if (f.size <= 0) return "빈 파일은 등록할 수 없습니다.";
  if (f.size > MAX_BYTES) return "파일은 50 MB 이하여야 합니다.";
  return null;
}

export function FileField({ id, file, onChange, showProblem, audio = false }: { id: string; file: File | null; onChange: (f: File | null) => void; showProblem: boolean; audio?: boolean }) {
  const problem = file ? fileProblem(file, audio) : showProblem ? fileProblem(null) : null;
  return (
    <div className="space-y-1">
      <Input id={id} type="file" accept={types(audio).map((x) => "." + x).join(",")} aria-invalid={!!problem || undefined}
        aria-describedby={`${id}-help`} onChange={(e) => onChange(e.target.files?.[0] ?? null)} />
      <p id={`${id}-help`} className={problem ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
        {problem ?? `${types(audio).map((x) => x.toUpperCase()).join(", ")} · 최대 50 MB${audio ? " (녹음 전사는 25 MB까지)" : ""} · 합성(가상) 자료만 사용하세요.`}
      </p>
    </div>
  );
}
