// Claim-level citations in a Mira reply (evidence traceability G3). The reply cites selections it read as [ev-0007]; the server resolves each
// reference against the conversation's own Reader records (document, exact version, location) and the interface never builds a link from
// a raw identifier. A chip in the text jumps to its entry below the reply; the entry shows the document, version and location and, on
// request, the excerpt re-read from that exact original version. References that do not resolve stay visibly different.
import { AudioClip } from "@/components/audio-clip";
import { MarkdownText } from "@/components/markdown-text";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Download, FileText } from "lucide-react";
import { api, ApiError, contentHref, orgPath } from "@/lib/api";
import type { Citation, ConversationSource, EvidenceExcerpt } from "@/lib/contracts";
import { useOrg } from "@/app/org";
import { Notice, TechnicalDetail, TONE_CLASS } from "@/components/status";
import { cn } from "@/lib/utils";

const IN_TEXT = /\[?(\bev-\d{4,6}\b|\bsource-\d{2}-part-\d{2}\.txt\b)\]?/g;
const anchor = (turn: string, ref: string) => `cite-${turn.slice(-12)}-${ref.replace(/[^a-z0-9-]/gi, "")}`;

const UNAVAILABLE: Record<string, string> = {
  not_found: "이 대화의 읽기 기록에 없는 근거 표시입니다. Mira가 잘못 적었을 수 있으므로 이 문장은 근거가 확인되지 않은 것으로 보세요.",
  turn_local: "이전 방식의 근거 표시입니다. 어느 문서를 가리키는지 확정할 수 없어 연결하지 않습니다."
};
const ORIGIN = { turn: "Mira가 읽음", specialist: "절차 전문가가 읽음" } as const;

function versionLabel(c: Extract<Citation, { status: "resolved" }>, versions: ConversationSource[]) {
  const v = versions.find((s) => s.versionId === c.versionId);
  return v ? `v${v.version}` : c.versionId ? "등록된 버전" : "버전 정보 없음";
}

/** The reply text with each reference replaced by its numbered chip. */
export function CitedReply({ text, citations, turnId, onOpen }: { text: string; citations: Citation[]; turnId: string; onOpen: (ref: string) => void }) {
  // Citations become interactive buttons inside the Markdown view's plain text runs; each keeps its exact reference.
  const cite = (run: string, key: string): ReactNode[] => {
    const parts: ReactNode[] = [];
    let at = 0;
    for (const m of run.matchAll(IN_TEXT)) {
      const ref = m[1]!;
      const i = citations.findIndex((c) => c.reference === ref);
      if (i < 0) continue;
      parts.push(run.slice(at, m.index));
      const c = citations[i]!;
      const ok = c.status === "resolved";
      parts.push(
        <button key={`${key}-${m.index}`} type="button" onClick={() => onOpen(ref)} aria-describedby={anchor(turnId, ref)}
          title={ok ? `${c.documentName} · ${c.location}` : "확인할 수 없는 근거"}
          className={cn("mx-0.5 inline-flex h-5 min-w-5 -translate-y-px items-center justify-center rounded-sm border px-1 align-middle text-[11px] font-semibold leading-none",
            ok ? "border-primary/30 bg-primary/10 text-primary hover:bg-primary/20" : cn("border-dashed", TONE_CLASS.warning))}>
          {ok ? i + 1 : `${i + 1}?`}
        </button>
      );
      at = m.index! + m[0].length;
    }
    parts.push(run.slice(at));
    return parts;
  };
  return <MarkdownText text={text} inlineText={cite} className="space-y-2 text-(length:--text-document) leading-relaxed" />;
}

function Excerpt({ conversationId, reference, recorded }: { conversationId: string; reference: string; recorded: string | null }) {
  const { orgId } = useOrg();
  const q = useQuery({
    queryKey: ["evidence", orgId, conversationId, reference],
    queryFn: () => api<EvidenceExcerpt>(orgPath(orgId, `conversations/${encodeURIComponent(conversationId)}/evidence/${encodeURIComponent(reference)}`)),
    staleTime: Infinity, retry: false
  });
  if (q.isPending) return <p className="text-xs text-muted-foreground">원본의 해당 위치를 다시 읽는 중입니다. 몇 초 걸릴 수 있습니다.</p>;
  if (q.isError) {
    const reason = q.error instanceof ApiError ? q.error.reason : undefined;
    const text = reason === "inaccessible" ? "지금 이 문서 버전을 볼 권한이 없습니다. 근거 내용은 표시하지 않습니다."
      : reason === "reader_unavailable" ? "지금은 원본을 다시 읽을 수 없습니다. 아래 원본 열기로 직접 확인하세요."
      : reason === "mismatch" ? "등록된 문서가 인용 당시 버전과 일치하지 않습니다. 이 근거는 확인되지 않은 것으로 보세요."
      : "이 근거의 원문을 가져오지 못했습니다.";
    return <Notice tone="warning">{text}{q.error instanceof ApiError ? <TechnicalDetail>{q.error.serverMessage}</TechnicalDetail> : null}</Notice>;
  }
  const x = q.data;
  return (
    <div className="space-y-1.5">
      <blockquote className="max-h-72 overflow-auto rounded-md border-l-2 border-primary/40 bg-muted/50 px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap">{x.excerpt}</blockquote>
      {x.audio ? <AudioClip audio={x.audio} /> : null}
      {x.excerptTruncated ? <p className="text-xs text-muted-foreground">발췌가 길어 앞부분만 표시합니다.</p> : null}
      {x.matchesCitation
        ? <p className="text-xs text-status-success">같은 버전에서 다시 읽은 내용이 Mira가 인용할 때 읽은 내용과 일치합니다.</p>
        : <Notice tone="warning">같은 버전을 다시 읽었지만 추출 결과가 인용 당시와 다릅니다(판독기 변경 가능). 원본에서 직접 확인하세요.</Notice>}
      {x.extractionLimitations && x.extractionLimitations !== recorded ? <p className="text-xs text-muted-foreground">이번 추출의 한계: {x.extractionLimitations}</p> : null}
    </div>
  );
}

/** The numbered sources of one reply. `open` is controlled so a chip in the text can expand its entry. */
export function CitationList({ citations, turnId, conversationId, versions, open, setOpen }: { citations: Citation[]; turnId: string; conversationId: string;
  versions: ConversationSource[]; open: string | null; setOpen: (ref: string | null) => void }) {
  const { orgId } = useOrg();
  if (!citations.length) return null;
  const unresolved = citations.filter((c) => c.status !== "resolved").length;
  return (
    <section aria-label="이 답변의 근거" className="rounded-md border bg-card text-xs">
      <h4 className="border-b px-3 py-1.5 font-medium text-muted-foreground">
        근거 {citations.length - unresolved}개{unresolved ? <span className="text-status-warning"> · 확인할 수 없는 표시 {unresolved}개</span> : null}
      </h4>
      <ol className="divide-y">
        {citations.map((c, i) => {
          const expanded = open === c.reference;
          return (
            <li key={c.reference} id={anchor(turnId, c.reference)} className={cn("px-3 py-2", expanded && "bg-muted/30")}>
              {c.status === "resolved" ? (
                <>
                  <button type="button" className="flex w-full items-start gap-2 text-left" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : c.reference)}>
                    <span className="mt-px inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-primary/30 bg-primary/10 px-1 text-[11px] font-semibold text-primary">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-medium text-foreground"><FileText aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{c.documentName}</span></span>
                      <span className="block text-muted-foreground">{versionLabel(c, versions)} · {c.location} · {ORIGIN[c.origin]}{c.earlierTurn ? " · 이전 답변에서 읽음" : ""}</span>
                    </span>
                    <ChevronRight aria-hidden className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")} />
                  </button>
                  {expanded ? (
                    <div className="mt-2 space-y-2 pl-7">
                      <Excerpt conversationId={conversationId} reference={c.reference} recorded={c.limitations} />
                      {c.limitations ? <p className="text-muted-foreground">읽을 때의 제한: {c.limitations}</p> : null}
                      {c.versionId ? (
                        <a className="inline-flex items-center gap-1 text-primary hover:underline" href={contentHref(orgId, c.versionId)}>
                          <Download aria-hidden className="size-3.5" />원본 열기 ({versionLabel(c, versions)})
                        </a>
                      ) : null}
                      <p className="text-muted-foreground">원본 파일은 해당 위치로 바로 이동하지 않습니다. 위치({c.location})를 찾아 확인하세요.</p>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="flex items-start gap-2">
                  <span className={cn("mt-px inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-dashed px-1 text-[11px] font-semibold", TONE_CLASS.warning)}>{i + 1}?</span>
                  <span className="text-muted-foreground"><span className="font-medium text-status-warning">확인할 수 없는 근거 </span>{UNAVAILABLE[c.reason]}</span>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Reply plus its citations, with one shared expanded entry. */
export function CitedAnswer({ text, citations, turnId, conversationId, versions }: { text: string; citations: Citation[]; turnId: string; conversationId: string; versions: ConversationSource[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const jump = (ref: string) => {
    setOpen(ref);
    requestAnimationFrame(() => document.getElementById(anchor(turnId, ref))?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  return (
    <>
      <CitedReply text={text} citations={citations} turnId={turnId} onOpen={jump} />
      <CitationList citations={citations} turnId={turnId} conversationId={conversationId} versions={versions} open={open} setOpen={setOpen} />
    </>
  );
}
