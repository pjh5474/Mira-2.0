// The file chooser of the registry forms (project documents, Company Knowledge registration and versions). It checks, before upload, the
// same rules the server applies (supported extension, a usable file name, 1 byte to 50 MiB), so the user learns of a wrong file at once; the
// server still validates every upload.
import { Input } from "@/components/ui/input";

export const SUPPORTED = ["docx", "xlsx", "pdf", "md", "txt", "csv", "pptx"] as const;
const MAX_BYTES = 50 * 1024 * 1024;
const NAME = new RegExp(`^[^\\/\u0000-\u001f]{1,180}\.(${SUPPORTED.join("|")})$`, "i");

/** Why a file cannot be registered, or null. */
export function fileProblem(f: File | null): string | null {
  if (!f) return "파일을 고르세요.";
  if (!NAME.test(f.name) || f.name.startsWith("-") || f.name.startsWith(".")) return `지원하지 않는 파일입니다. ${SUPPORTED.map((x) => x.toUpperCase()).join(", ")} 형식만 등록할 수 있습니다.`;
  if (f.size <= 0) return "빈 파일은 등록할 수 없습니다.";
  if (f.size > MAX_BYTES) return "파일은 50 MB 이하여야 합니다.";
  return null;
}

export function FileField({ id, file, onChange, showProblem }: { id: string; file: File | null; onChange: (f: File | null) => void; showProblem: boolean }) {
  const problem = file ? fileProblem(file) : showProblem ? fileProblem(null) : null;
  return (
    <div className="space-y-1">
      <Input id={id} type="file" accept={SUPPORTED.map((x) => "." + x).join(",")} aria-invalid={!!problem || undefined}
        aria-describedby={`${id}-help`} onChange={(e) => onChange(e.target.files?.[0] ?? null)} />
      <p id={`${id}-help`} className={problem ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
        {problem ?? `${SUPPORTED.map((x) => x.toUpperCase()).join(", ")} · 최대 50 MB · 합성(가상) 자료만 사용하세요.`}
      </p>
    </div>
  );
}
