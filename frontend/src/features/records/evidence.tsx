// Evidence chips of a record: each cited reference (ev-NNNN, or rec-<id>:ev-NNNN borrowed from an approved record) opens the passage,
// re-read by the server from the registered bytes for a reader who may see the record and open the source now.
import { useState } from "react";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AudioClip } from "@/components/audio-clip";
import { useRecordExcerpt, type OperationalRecord } from "./data";

export function Evidence({ record, refs }: { record: OperationalRecord; refs: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!refs.length) return null;
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {refs.map((ref) => {
        const e = record.evidence.find((x) => x.reference === ref);
        return (
          <span key={ref} className="inline-flex flex-col">
            <button type="button" onClick={() => setOpen(open === ref ? null : ref)} title={e ? `${e.documentName} · ${e.location}` : ref}
              className={cn("rounded-sm border px-1 text-[11px] leading-4", e?.available ? "border-primary/30 bg-primary/10 text-primary" : "border-dashed text-muted-foreground")}>
              {e ? e.location : ref}
            </button>
          </span>
        );
      })}
      {open ? <ExcerptBox recordId={record.id} reference={open} audioTitle={record.evidence.find((x) => x.reference === open)?.audio?.title ?? null} /> : null}
    </span>
  );
}

function ExcerptBox({ recordId, reference, audioTitle }: { recordId: string; reference: string; audioTitle: string | null }) {
  const q = useRecordExcerpt(recordId, reference, true);
  if (q.isPending) return <span className="block w-full text-xs text-muted-foreground">원문을 다시 읽는 중…</span>;
  if (q.isError) return <span className="block w-full text-xs text-status-warning">{q.error instanceof ApiError && q.error.reason === "inaccessible" ? "이 근거 문서를 볼 권한이 없습니다." : "원문을 가져오지 못했습니다."}</span>;
  const x = q.data;
  return (
    <span className="block w-full space-y-1">
      <span className="block text-xs text-muted-foreground">{x.documentName} · {x.location}</span>
      {x.excerpt ? <blockquote className="max-h-48 overflow-auto rounded-md border-l-2 border-primary/40 bg-muted/50 px-2 py-1 text-xs whitespace-pre-wrap">{x.excerpt}</blockquote>
        : <span className="block text-xs text-muted-foreground">{x.note}</span>}
      {x.audio ? <AudioClip audio={{ ...x.audio, title: audioTitle }} /> : null}
      {x.excerpt && x.matchesCitation === false ? <span className="block text-xs text-status-warning">다시 읽은 내용이 인용 당시와 다릅니다. 원본을 직접 확인하세요.</span> : null}
    </span>
  );
}
