// Audio and transcripts (ADR-86). A registered recording is transcribed once into a DERIVED transcript document (same access as the
// recording); the CRA reviews it against the recording and saves corrections as new versions (time stamps fixed; text and speaker labels
// editable). Speaker labels are automatic separation, never identities. A Contact Log is made by starting a conversation with the
// transcript: Think cites its lines, and each citation keeps the time span so the recording can be played at the cited place.
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AudioLines, MessageSquarePlus, Pencil, Play } from "lucide-react";
import type { ProjectDocument, TranscriptMeta } from "@/lib/contracts";
import { api, orgPath, ApiError } from "@/lib/api";
import { dateTime, fileSize } from "@/lib/presentation";
import { useOrg } from "@/app/org";
import { PageHeader } from "@/components/page";
import { ErrorMessage, Loading, Notice, StatusBadge } from "@/components/status";
import { AudioPlayer, clock } from "@/components/audio-clip";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const enc = encodeURIComponent;
interface Segment { start: number; end: number; speaker: string | null; text: string }
interface TranscriptView {
  documentId: string; projectId: string; title: string; versionId: string; seq: number; latest: boolean; name: string; sha256: string; size: number;
  audioReadable: boolean; transcript: TranscriptMeta; recording: { versionId: string; title: string; titleSource: string; contactDate: string | null; sites: { id: string; label: string | null }[] } | null; history: { versionId: string; seq: number; at: number; by: string | null; note: string | null }[]; segments: Segment[];
}

/** 전사 (one STT run, booked per audio minute). Offered on a registered recording to members who may register documents there. */
export function TranscribeButton({ doc, projectId }: { doc: ProjectDocument; projectId: string }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<"ko" | "auto">("ko");
  const [terms, setTerms] = useState("");
  const [diarize, setDiarize] = useState(true);
  const run = useMutation({
    mutationFn: () => api<{ versionId: string; segments: number; durationSec: number | null; costUsd: number | null }>(orgPath(orgId, `versions/${enc(doc.version.id)}/transcribe`), {
      method: "POST", json: { language, diarize, keyterms: terms.split(/[\n,]/).map((t) => t.trim()).filter(Boolean) } }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ["org", orgId] }).catch(() => undefined);
      setOpen(false);
      navigate(`/p/${projectId}/transcripts/${r.versionId}`);
    }
  });
  const tooBig = (doc.version.size ?? 0) > 25 * 1024 * 1024;
  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) run.reset(); }}>
      <DialogTrigger render={<Button size="sm" variant="outline" disabled={tooBig} title={tooBig ? "25 MB 이하 녹음만 전사할 수 있습니다." : undefined} />}><AudioLines />전사</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>녹음 전사</DialogTitle>
          <DialogDescription>{doc.title} · {doc.version.name}. 전사본은 이 녹음과 같은 공유 범위의 새 문서로 등록되고, 녹음 파일은 그대로 남습니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="flex gap-2" role="group" aria-label="언어">
            <Button size="sm" variant={language === "ko" ? "secondary" : "ghost"} aria-pressed={language === "ko"} onClick={() => setLanguage("ko")}>한국어 (영어 혼용 포함)</Button>
            <Button size="sm" variant={language === "auto" ? "secondary" : "ghost"} aria-pressed={language === "auto"} onClick={() => setLanguage("auto")}>자동 감지</Button>
          </div>
          <div className="space-y-1">
            <label htmlFor="stt-terms" className="font-medium">용어 <span className="font-normal text-muted-foreground">(선택, 쉼표나 줄바꿈으로 구분, 최대 100개)</span></label>
            <Textarea id="stt-terms" rows={3} value={terms} onChange={(e) => setTerms(e.target.value)} placeholder="KST-204, SIV, eCRF, SAE, calibration certificate" />
            <p className="text-xs text-muted-foreground">임상시험 약어, 기관명, 약품명처럼 잘못 들리기 쉬운 말을 적으면 인식에 반영됩니다.</p>
          </div>
          <label className="flex items-start gap-2">
            <Checkbox className="mt-0.5" checked={diarize} onCheckedChange={(v) => setDiarize(!!v)} />
            <span>화자 구분 <span className="text-muted-foreground">— 화자 1, 화자 2처럼 번호로만 표시합니다. 누구인지는 검토할 때 CRA가 정합니다.</span></span>
          </label>
          <Notice tone="warning">합성(가상) 녹음만 사용하세요. 실제 통화·회의 녹음은 녹음·처리·보관 승인이 있어야 합니다. 외부 음성 인식 모델(xAI Grok STT, Cloudflare 경유)이 처리하며 녹음 1분당 약 $0.0017이 파일럿 예산에서 차감됩니다.</Notice>
          {run.isError ? <ErrorMessage error={run.error} /> : null}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button onClick={() => run.mutate()} disabled={run.isPending}>{run.isPending ? "전사 중… (녹음 길이에 따라 수십 초)" : "전사"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TranscriptPage() {
  const { projectId = "", versionId = "" } = useParams();
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["org", orgId, "transcript", versionId], queryFn: () => api<TranscriptView>(orgPath(orgId, `versions/${enc(versionId)}/transcript`)) });
  const [seek, setSeek] = useState<{ at: number; n: number } | null>(null);
  const [until, setUntil] = useState<number | null>(null);
  const [edit, setEdit] = useState<Segment[] | null>(null);
  const [note, setNote] = useState("");
  const save = useMutation({
    mutationFn: () => api<{ versionId: string }>(orgPath(orgId, `versions/${enc(versionId)}/transcript`), { method: "POST", json: { segments: edit, note } }),
    onSuccess: (r) => { setEdit(null); setNote(""); void qc.invalidateQueries({ queryKey: ["org", orgId] }); navigate(`/p/${projectId}/transcripts/${r.versionId}`); }
  });
  const start = useMutation({
    mutationFn: () => api<{ conversationId: string }>(orgPath(orgId, `projects/${enc(projectId)}/conversations`), { method: "POST", json: { title: `${q.data?.title ?? "통화"} 연락 기록`, versionIds: [versionId] } }),
    onSuccess: (r) => navigate(`/p/${projectId}/conversations/${r.conversationId}`)
  });
  const t = q.data;
  const speakers = useMemo(() => [...new Set((edit ?? t?.segments ?? []).map((s) => s.speaker).filter((s): s is string => !!s))], [edit, t]);
  const play = (s: Segment) => { setSeek({ at: s.start, n: (seek?.n ?? 0) + 1 }); setUntil(s.end); };
  const rename = (from: string, to: string) => setEdit((e) => e?.map((s) => (s.speaker === from ? { ...s, speaker: to } : s)) ?? null);
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: "커뮤니케이션", to: `/p/${projectId}/communications?tab=recordings` }, { label: "전사본" }]} title={t?.recording?.title ?? t?.title ?? "전사본"}
        meta={t ? <>
          <span>v{t.seq}{t.latest ? "" : " (최신 아님)"}</span>
          <StatusBadge value={t.transcript.reviewed ? { label: "CRA 검토·수정됨", tone: "success" } : { label: "자동 전사 (검토 전)", tone: "warning" }} />
        </> : null}
        actions={t ? <div className="flex gap-2">
          {t.latest && !edit ? <Button size="sm" variant="outline" onClick={() => setEdit(t.segments.map((s) => ({ ...s })))}><Pencil />검토·수정</Button> : null}
          {!edit ? <Button size="sm" onClick={() => start.mutate()} disabled={start.isPending}><MessageSquarePlus />이 전사본으로 연락 기록 만들기</Button> : null}
        </div> : null} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-4 md:px-6">
          {q.isError ? <ErrorMessage error={q.error} /> : !t ? <Loading what="전사본을 불러오는 중" /> : (
            <>
              {start.isError ? <ErrorMessage error={start.error} /> : null}
              <Notice tone="info">
                자동 전사는 녹음을 옮겨 적은 것이며 사실의 증명이 아닙니다. 인식 오류(용어, 숫자, 부정 표현)가 있을 수 있으니 녹음과 대조해 고치세요.
                화자 번호는 목소리 구분 결과일 뿐 신원이 아닙니다. 누구인지 확인한 경우에만 이름이나 역할로 바꾸세요.
              </Notice>
              {t.recording ? <RecordingTitle projectId={projectId} rec={t.recording} /> : null}
              <section className="space-y-2 rounded-md border p-3 text-xs">
                {t.audioReadable ? <AudioPlayer versionId={t.transcript.audio.versionId} seek={seek} until={until} /> : <p className="text-status-warning">원본 녹음을 볼 권한이 없습니다.</p>}
                <dl className="grid gap-x-4 gap-y-1 text-muted-foreground sm:grid-cols-2">
                  <div><dt className="inline">녹음 </dt><dd className="inline text-foreground">{t.transcript.audio.name} · <span className="font-mono">{t.transcript.audio.sha256.slice(0, 12)}</span></dd></div>
                  <div><dt className="inline">길이 </dt><dd className="inline text-foreground">{t.transcript.durationSec != null ? clock(t.transcript.durationSec) : "미확인"} · 구간 {t.segments.length} · 화자 {t.transcript.speakers || "구분 안 함"}</dd></div>
                  <div><dt className="inline">모델 </dt><dd className="inline text-foreground">{t.transcript.model} · {t.transcript.params.language === "auto" ? "자동 감지" : t.transcript.params.language}{t.transcript.params.keyterms.length ? ` · 용어 ${t.transcript.params.keyterms.length}개` : ""}</dd></div>
                  <div><dt className="inline">전사본 파일 </dt><dd className="inline text-foreground">{t.name} · {fileSize(t.size)} · <span className="font-mono">{t.sha256.slice(0, 12)}</span></dd></div>
                </dl>
                <ol className="space-y-0.5">
                  {t.history.map((h) => (
                    <li key={h.versionId}>
                      {h.versionId === t.versionId ? <span className="font-medium">v{h.seq}</span> : <Link className="text-primary hover:underline" to={`/p/${projectId}/transcripts/${h.versionId}`}>v{h.seq}</Link>}
                      {" · "}{dateTime(h.at)} · {h.by ?? "구성원"} · {h.seq === 1 ? "자동 전사" : `수정${h.note ? `: ${h.note}` : ""}`}
                    </li>
                  ))}
                </ol>
              </section>
              {edit && speakers.length ? (
                <section className="space-y-2 rounded-md border p-3 text-sm">
                  <h2 className="font-medium">화자 이름 바꾸기 <span className="text-xs font-normal text-muted-foreground">(확인한 경우에만. 예: "CRC (CRA 확인)". 화자가 잘못 나뉜 구간은 아래 구간별 화자 칸에서 고치세요.)</span></h2>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {speakers.map((sp) => <SpeakerRename key={sp} label={sp} onRename={(v) => rename(sp, v)} />)}
                  </div>
                </section>
              ) : null}
              {edit ? <datalist id="transcript-speakers">{speakers.map((sp) => <option key={sp} value={sp} />)}</datalist> : null}
              <ol className="space-y-1">
                {(edit ?? t.segments).map((s, i) => (
                  <li key={i} className="grid grid-cols-[auto_1fr] gap-2 rounded-md px-1 py-1 hover:bg-accent/50">
                    <button type="button" onClick={() => play(s)} className="flex items-start gap-1 pt-0.5 font-mono text-xs text-primary hover:underline" aria-label={`${clock(s.start)}부터 듣기`}>
                      <Play className="mt-0.5 size-3" />{clock(s.start)}
                    </button>
                    <div className="min-w-0 text-sm">
                      {edit ? (
                        <Input list="transcript-speakers" value={s.speaker ?? ""} maxLength={60} aria-label={`${clock(s.start)} 구간 화자`} placeholder="화자"
                          className="mb-1 h-7 w-64 text-xs" onChange={(e) => { const v = e.target.value.replace(/[:[\]\n]/g, ""); setEdit((x) => x?.map((y, j) => (j === i ? { ...y, speaker: v || null } : y)) ?? null); }} />
                      ) : s.speaker ? <span className="mr-1 text-xs font-medium text-muted-foreground">{s.speaker}</span> : null}
                      {edit ? (
                        <Textarea rows={Math.min(4, Math.ceil(s.text.length / 80) || 1)} value={s.text} aria-label={`${clock(s.start)} 구간 내용`}
                          onChange={(e) => setEdit((x) => x?.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)) ?? null)} />
                      ) : <span className="whitespace-pre-wrap">{s.text}</span>}
                    </div>
                  </li>
                ))}
              </ol>
              {edit ? (
                <section className="sticky bottom-0 space-y-2 border-t bg-background py-3">
                  <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="수정 내용 메모 (예: 화자 1 = CRC 확인, 'MV1' 오인식 수정)" aria-label="수정 메모" />
                  {save.isError ? <ErrorMessage error={save.error} /> : null}
                  <div className="flex gap-2">
                    <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "저장 중…" : `새 버전 v${t.seq + 1}로 저장`}</Button>
                    <Button variant="outline" onClick={() => { setEdit(null); save.reset(); }}>취소</Button>
                  </div>
                  <p className="text-xs text-muted-foreground">시각 표시는 고정됩니다. 이전 버전과 녹음은 그대로 남고, 이미 승인된 기록의 근거는 인용한 버전을 계속 가리킵니다.</p>
                </section>
              ) : null}
            </>
          )}
          {q.isError && q.error instanceof ApiError && q.error.status === 404 ? <p className="text-sm text-muted-foreground">이 전사본이 없거나 볼 권한이 없습니다.</p> : null}
        </div>
      </div>
    </div>
  );
}

/** The display title and contact date of the recording (separate from the file name; changing them calls no model). */
function RecordingTitle({ projectId, rec }: { projectId: string; rec: NonNullable<TranscriptView["recording"]> }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const [title, setTitle] = useState(rec.title), [date, setDate] = useState(rec.contactDate ?? "");
  const save = useMutation({ mutationFn: () => api(orgPath(orgId, `recordings/${enc(rec.versionId)}`), { method: "POST", json: { title, contactDate: date || null } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["org", orgId] }) });
  const changed = title.trim() !== rec.title || (date || null) !== rec.contactDate;
  return (
    <section className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted-foreground">녹음 제목{rec.titleSource === "ai" ? " (Mira 제안)" : ""}</span>
      <Input className="h-8 w-80" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} aria-label="녹음 제목" />
      <label className="flex items-center gap-1 text-muted-foreground">연락일<Input type="date" className="h-8 w-36" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <Button size="xs" variant="outline" disabled={!changed || !title.trim() || save.isPending} onClick={() => save.mutate()}>저장</Button>
      <span className="text-muted-foreground">관련 기관 {rec.sites.map((s) => s.label).join(", ") || "미정"} · <Link className="text-primary hover:underline" to={`/p/${projectId}/communications?tab=recordings`}>녹음 목록에서 수정</Link></span>
      {save.isError ? <ErrorMessage error={save.error} /> : null}
    </section>
  );
}

function SpeakerRename({ label, onRename }: { label: string; onRename: (v: string) => void }) {
  const [v, setV] = useState(label);
  return (
    <div className="flex items-center gap-2">
      <Input value={v} maxLength={60} onChange={(e) => setV(e.target.value.replace(/[:[\]\n]/g, ""))} aria-label={`${label} 이름`} className="h-8" />
      <Button size="sm" variant="outline" disabled={!v.trim() || v === label} onClick={() => onRename(v.trim())}>적용</Button>
    </div>
  );
}
