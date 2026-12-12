// Project Q&A: questions to members (no AI needed), answers recorded from calls, mails and meetings, Mira answers sent for human review, and
// a short thread per question. Only participants see a thread until a confirmed answer is explicitly published to the project or one site.
// Confirmation keeps who confirmed what: the answerer (direct), the person recording it (recorded) or a reviewer of Mira's answer (reviewed).
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { MessageCircleQuestion, NotebookPen, Search, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { dateTime } from "@/lib/presentation";
import { PageHeader } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge } from "@/components/status";
import { useOrg } from "@/app/org";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useProjectOverview } from "@/features/documents/data";
import { MarkdownText } from "@/components/markdown-text";
import { ExportButton } from "@/components/workbook-download";
import { CATEGORY_LABEL, QA_STATUS, useCollab, useQaList, useQaThread, type QaPost, type QaSummary } from "./data";

type Member = { user_id: string; name: string | null; email: string; role: string };
type Site = { id: string; site_number: string; institution_name: string };
const KIND: Record<string, string> = { question: "질문", ai_answer: "Mira 답변(공유된 사본)", answer: "답변", recorded_answer: "기록된 답변", comment: "의견", clarification: "추가 질문",
  review_request: "검토 요청", confirmation: "확정" };
const CONFIRMATION: Record<string, string> = { direct: "답변자 본인 확인", recorded: "기록자 확인(답변자 미확인)", reviewed: "Mira 답변 검토·채택" };

export function QaPage() {
  const { projectId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const open = params.get("thread");
  const ov = useProjectOverview(projectId);
  const team = (ov.data?.team ?? []) as Member[];
  const sites = (ov.data?.sites ?? []) as Site[];
  const [view, setView] = useState<"inbox" | "mine" | "published" | "all">("all");
  const [query, setQuery] = useState(""), [q, setQ] = useState("");
  const list = useQaList({ project: projectId, view, q });
  const threads = list.data?.pages.flatMap((p) => p.threads) ?? [];
  const select = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set("thread", id); else n.delete("thread"); setParams(n); };
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: ov.data?.project.name ?? "프로젝트", to: `/p/${projectId}/overview` }, { label: "Q&A" }]} title="Q&A"
        meta={<span>질문과 답변 · 확정된 답변만 프로젝트 지식으로 게시됩니다</span>}
        actions={<div className="flex gap-2"><ExportButton projectId={projectId} sheet="qa" /><AskDialog projectId={projectId} team={team} sites={sites} onDone={select} /><RecordDialog projectId={projectId} team={team} sites={sites} onDone={select} /></div>} />
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[minmax(0,22rem)_1fr]">
        <aside className="min-h-0 space-y-2 overflow-y-auto border-r p-3">
          <div className="flex flex-wrap gap-1" role="tablist">
            {([["all", "전체"], ["inbox", "내 차례·새 글"], ["mine", "내 참여"], ["published", "게시됨"]] as const).map(([k, l]) => (
              <Button key={k} role="tab" size="xs" aria-selected={view === k} variant={view === k ? "secondary" : "ghost"} onClick={() => setView(k)}>{l}</Button>
            ))}
          </div>
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); setQ(query); }}>
            <Input className="h-8" placeholder="질문, 답변 내용" value={query} onChange={(e) => setQuery(e.target.value)} /><Button size="sm" variant="outline" type="submit"><Search /></Button>
          </form>
          {list.isError ? <ErrorMessage error={list.error} /> : !list.data ? <Loading /> : !threads.length ? <EmptyState title="Q&A가 없습니다.">질문하기 또는 Q&A 기록으로 시작하세요.</EmptyState> : (
            <ul className="space-y-1">{threads.map((t) => <ThreadRow key={t.id} t={t} active={t.id === open} onClick={() => select(t.id)} />)}</ul>
          )}
          {list.hasNextPage ? <Button size="xs" variant="outline" onClick={() => list.fetchNextPage()}>더 보기</Button> : null}
        </aside>
        <section className="min-h-0 overflow-y-auto p-4">{open ? <Thread id={open} projectId={projectId} team={team} sites={sites} /> : <p className="text-sm text-muted-foreground">왼쪽에서 Q&A를 고르세요.</p>}</section>
      </div>
    </div>
  );
}

export function ThreadRow({ t, active, onClick, project }: { t: QaSummary; active?: boolean; onClick: () => void; project?: boolean }) {
  return (
    <li>
      <button type="button" onClick={onClick} className={cn("w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/60", active && "bg-accent")}>
        <span className="flex flex-wrap items-center gap-1.5">
          <StatusBadge value={QA_STATUS[t.status] ?? { label: t.status, tone: "neutral" }} />
          {t.me?.pending ? <StatusBadge value={{ label: "내 차례", tone: "danger" }} /> : t.me && t.me.unread > 0 ? <StatusBadge value={{ label: `새 글 ${t.me.unread}`, tone: "info" }} /> : null}
          <span className="min-w-0 font-medium break-words">{t.title}</span>
        </span>
        <span className="block text-xs text-muted-foreground">{t.category ? `${CATEGORY_LABEL[t.category] ?? t.category} · ` : ""}{t.sites.map((s) => s.label).join(", ") || "과제 전체"} · {dateTime(t.updatedAt)}{project && t.project?.name ? ` · ${t.project.name}` : ""}</span>
      </button>
    </li>
  );
}

/** Recipients to choose from: the project team without the asker (asking oneself is not a question; the server drops it too). */
function MemberPicker({ team, picked, setPicked, label }: { team: Member[]; picked: string[]; setPicked: (p: string[]) => void; label: string }) {
  const me = useOrg().me.user?.id;
  team = team.filter((m) => m.user_id !== me);
  return (
    <div className="space-y-1"><span className="text-sm font-medium">{label}</span>
      <div className="flex max-h-32 flex-wrap gap-x-3 gap-y-1 overflow-auto text-xs">
        {team.map((m) => <label key={m.user_id} className="flex items-center gap-1"><input type="checkbox" checked={picked.includes(m.user_id)} onChange={(e) => setPicked(e.target.checked ? [...picked, m.user_id] : picked.filter((x) => x !== m.user_id))} />{m.name ?? m.email} <span className="text-muted-foreground">{m.role}</span></label>)}
      </div></div>
  );
}
function SitePicker({ sites, picked, setPicked }: { sites: Site[]; picked: string[]; setPicked: (p: string[]) => void }) {
  return sites.length ? (
    <div className="space-y-1"><span className="text-sm font-medium">관련 기관 <span className="font-normal text-muted-foreground">(선택, 비우면 Mira가 제안)</span></span>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">{sites.map((s) => <label key={s.id} className="flex items-center gap-1"><input type="checkbox" checked={picked.includes(s.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))} />{s.site_number} {s.institution_name}</label>)}</div></div>
  ) : null;
}

function AskDialog({ projectId, team, sites, onDone }: { projectId: string; team: Member[]; sites: Site[]; onDone: (id: string) => void }) {
  const [open, setOpen] = useState(false), [question, setQuestion] = useState(""), [to, setTo] = useState<string[]>([]), [siteIds, setSiteIds] = useState<string[]>([]);
  const m = useCollab<{ threadId: string }>();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}><MessageCircleQuestion />질문하기</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>구성원에게 질문</DialogTitle><DialogDescription>받는 사람과 나만 볼 수 있습니다. Mira에게 묻고 싶으면 대화에서 물은 뒤 답변을 검토 요청하세요.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <Textarea rows={4} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="질문" aria-label="질문" />
          <MemberPicker team={team} picked={to} setPicked={setTo} label="받는 사람" />
          <SitePicker sites={sites} picked={siteIds} setPicked={setSiteIds} />
          {m.isError ? <ErrorMessage error={m.error} /> : null}
        </div>
        <DialogFooter><DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button disabled={!question.trim() || !to.length || m.isPending} onClick={() => m.mutate({ path: `projects/${projectId}/qa`, json: { question, recipients: to, siteIds, clientId: crypto.randomUUID() } },
            { onSuccess: (r) => { setOpen(false); setQuestion(""); setTo([]); onDone(r.threadId); } })}>보내기</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RecordDialog({ projectId, team, sites, onDone }: { projectId: string; team: Member[]; sites: Site[]; onDone: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ question: "", answer: "", questioner: "", respondent: "", questionDate: "", answerDate: "", channel: "", confirmer: "" });
  const [siteIds, setSiteIds] = useState<string[]>([]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const m = useCollab<{ threadId: string }>();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline" />}><NotebookPen />Q&A 기록</DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader><DialogTitle>다른 경로의 Q&A 기록</DialogTitle><DialogDescription>전화·회의·이메일·Teams 등에서 오간 질문과 답을 남깁니다. 질문만 적어도 저장됩니다. 남이 한 답변은 '기록된 답변'으로 표시됩니다.</DialogDescription></DialogHeader>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <Textarea className="sm:col-span-2" rows={3} value={f.question} onChange={set("question")} placeholder="질문" aria-label="질문" />
          <Textarea className="sm:col-span-2" rows={3} value={f.answer} onChange={set("answer")} placeholder="답변 (선택)" aria-label="답변" />
          <Input value={f.questioner} onChange={set("questioner")} placeholder="질문한 사람 (선택)" />
          <Input value={f.respondent} onChange={set("respondent")} placeholder="답한 사람 (예: Sponsor MM)" />
          <label className="flex items-center gap-1 text-xs">질문일<Input type="date" value={f.questionDate} onChange={set("questionDate")} /></label>
          <label className="flex items-center gap-1 text-xs">답변일<Input type="date" value={f.answerDate} onChange={set("answerDate")} /></label>
          <select className="h-8 rounded-md border bg-background px-2 text-xs" value={f.channel} onChange={set("channel")} aria-label="경로">
            <option value="">경로 (선택)</option>{["phone", "email", "meeting", "teams", "verbal", "other"].map((c) => <option key={c} value={c}>{({ phone: "전화", email: "이메일", meeting: "회의", teams: "Teams", verbal: "구두", other: "기타" } as Record<string, string>)[c]}</option>)}
          </select>
          <select className="h-8 rounded-md border bg-background px-2 text-xs" value={f.confirmer} onChange={set("confirmer")} aria-label="확인 요청">
            <option value="">답변자에게 확인 요청 안 함</option>{team.map((t) => <option key={t.user_id} value={t.user_id}>{t.name ?? t.email}에게 확인 요청</option>)}
          </select>
          <div className="sm:col-span-2"><SitePicker sites={sites} picked={siteIds} setPicked={setSiteIds} /></div>
          {m.isError ? <div className="sm:col-span-2"><ErrorMessage error={m.error} /></div> : null}
        </div>
        <DialogFooter><DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button disabled={!f.question.trim() || m.isPending} onClick={() => m.mutate({ path: `projects/${projectId}/qa`, json: { origin: "manual", ...f, confirmer: f.confirmer || null, siteIds, clientId: crypto.randomUUID() } },
            { onSuccess: (r) => { setOpen(false); setF({ question: "", answer: "", questioner: "", respondent: "", questionDate: "", answerDate: "", channel: "", confirmer: "" }); onDone(r.threadId); } })}>저장</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Thread({ id, projectId, team, sites }: { id: string; projectId: string; team: Member[]; sites: Site[] }) {
  const navigate = useNavigate();
  const q = useQaThread(id);
  const m = useCollab<{ conversationId?: string }>();
  const [kind, setKind] = useState("answer"), [body, setBody] = useState(""), [to, setTo] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null), [authority, setAuthority] = useState("");
  const [pub, setPub] = useState({ scope: "project", siteId: "", applicability: "" });
  if (q.isError) return <ErrorMessage error={q.error} />;
  if (!q.data) return <Loading />;
  const { thread: t, posts, participants } = q.data;
  const send = () => m.mutate({ path: `qa/${id}/posts`, json: { kind, body, recipients: to, clientId: crypto.randomUUID() } }, { onSuccess: () => { setBody(""); setTo([]); } });
  // The answerer's own answer can be sent and confirmed in one step (the server records it as confirmed by the answerer).
  const sendAndConfirm = async () => {
    const r = await m.mutateAsync({ path: `qa/${id}/posts`, json: { kind: "answer", body, clientId: crypto.randomUUID() } }) as { postId?: string };
    setBody("");
    if (r.postId) await m.mutateAsync({ path: `qa/${id}/confirm`, json: { postId: r.postId, authority: "" } });
  };
  // A member without a display name is shown by email (the project's team list), never as an anonymous "member".
  const who = (userId: string | null | undefined, name: string | null) => name ?? team.find((x) => x.user_id === userId)?.email ?? "구성원";
  const visibilityNow = t.visibility === "participants" ? `지금은 참여자(${participants.map((p) => who(p.userId, p.name)).join(", ")})만 봅니다`
    : t.visibility === "site" ? `지금은 기관 ${t.site?.label ?? ""}에 게시되어 있습니다` : "지금은 프로젝트 전체에 게시되어 있습니다";
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">{t.title}</h2>{t.titleSource === "ai" ? <Sparkles aria-label="Mira가 붙인 제목" className="size-3.5 text-muted-foreground" /> : null}
          <StatusBadge value={QA_STATUS[t.status] ?? { label: t.status, tone: "neutral" }} />
          {t.category ? <span className="rounded bg-muted px-1.5 text-xs">{CATEGORY_LABEL[t.category] ?? t.category}</span> : null}
        </div>
        <p className="text-xs text-muted-foreground">
          {t.visibility === "participants" ? "공개 범위: 참여자만" : t.visibility === "site" ? `공개 범위: 기관 ${t.site?.label ?? ""} 게시` : "공개 범위: 프로젝트 전체 게시"} · 참여: {participants.map((p) => `${who(p.userId, p.name)}${p.pending ? "(차례)" : ""}`).join(", ")}
          {t.sites.length ? ` · 관련 기관 ${t.sites.map((s) => s.label).join(", ")}` : ""}
        </p>
        {t.confirmation ? <Notice tone="success">확정: {CONFIRMATION[t.confirmation] ?? t.confirmation}{t.authority ? ` · 권한 ${t.authority}` : ""} · {t.confirmedBy ?? ""} {t.confirmedAt ? dateTime(t.confirmedAt) : ""}{t.applicability ? ` · 적용: ${t.applicability}` : ""}
          {t.authority && /^pm$/i.test(t.authority) ? <span className="block text-xs">PM 답변은 의학적·임상적 결정이 아닙니다. 필요하면 Medical Monitor나 Sponsor 확인을 요청하세요.</span> : null}</Notice> : null}
        {t.status === "superseded" ? <Notice tone="warning">더 새로운 답변으로 대체되었습니다.</Notice> : null}
      </div>
      <ol className="space-y-2">{posts.map((p) => <PostItem key={p.id} p={p} author={who(p.authorId, p.author)} confirmed={p.id === t.confirmedPostId} onConfirm={() => { setConfirming(p.id); setAuthority(""); }} canConfirm={["answer", "recorded_answer", "ai_answer"].includes(p.kind) && t.status !== "superseded"} />)}</ol>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
          <span>이 답변을 확정합니다.</span>
          <Input className="h-8 w-56" value={authority} onChange={(e) => setAuthority(e.target.value)} placeholder="답변 권한 (예: PM, Medical Monitor, Sponsor)" />
          <Button size="xs" onClick={() => m.mutate({ path: `qa/${id}/confirm`, json: { postId: confirming, authority } }, { onSuccess: () => setConfirming(null) })}>확정</Button>
          <Button size="xs" variant="ghost" onClick={() => setConfirming(null)}>취소</Button>
          <span className="basis-full text-xs text-muted-foreground">{visibilityNow}. 확정해도 보는 사람은 바뀌지 않습니다. 다른 구성원과 Mira가 찾아 쓰게 하려면 확정 후 게시하세요.</span>
        </div>
      ) : null}
      {t.status !== "superseded" && t.status !== "published" ? (
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex flex-wrap gap-1 text-xs" role="group" aria-label="글 종류">
            {([["answer", "답변"], ["comment", "의견"], ["clarification", "추가 질문"], ["review_request", "검토 요청"], ["recorded_answer", "기록된 답변"]] as const).map(([k, l]) => (
              <Button key={k} size="xs" variant={kind === k ? "secondary" : "ghost"} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</Button>
            ))}
          </div>
          <Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} aria-label="글" placeholder={kind === "review_request" ? "무엇을 검토해 달라는지 (받는 사람을 고르세요)" : "내용"} />
          {kind === "review_request" || kind === "clarification" ? <MemberPicker team={team} picked={to} setPicked={setTo} label="받는 사람" /> : null}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!body.trim() || m.isPending || (kind === "review_request" && !to.length)} onClick={send}>보내기</Button>
            {kind === "answer" && !t.confirmedPostId ? <Button size="sm" variant="outline" disabled={!body.trim() || m.isPending} onClick={() => void sendAndConfirm().catch(() => undefined)}
              title="내 답변을 보내고 바로 확정합니다. 확정된 답변은 게시해야 다른 사람과 Mira가 찾아 씁니다.">보내고 확정</Button> : null}
            <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => m.mutate({ path: `qa/${id}/ask-mira`, json: {} }, { onSuccess: (r) => r.conversationId && navigate(`/p/${projectId}/conversations/${r.conversationId}`) })}><Sparkles />Mira에게 조사 요청</Button>
          </div>
        </div>
      ) : null}
      {t.confirmedPostId && t.status !== "published" && t.status !== "superseded" ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-xs">
          <span className="font-medium">프로젝트 지식으로 게시</span>
          <select className="h-7 rounded-md border bg-background px-1.5" value={pub.scope === "site" ? pub.siteId : ""} onChange={(e) => setPub((x) => ({ ...x, scope: e.target.value ? "site" : "project", siteId: e.target.value }))} aria-label="게시 범위">
            <option value="">프로젝트 전체</option>{sites.map((s) => <option key={s.id} value={s.id}>기관 {s.site_number} {s.institution_name}</option>)}
          </select>
          <Input className="h-7 w-64 text-xs" value={pub.applicability} onChange={(e) => setPub((x) => ({ ...x, applicability: e.target.value }))} placeholder="적용 범위 (예: Protocol v2.0 기준)" />
          <Button size="xs" variant="outline" disabled={m.isPending} onClick={() => m.mutate({ path: `qa/${id}/publish`, json: pub })}>게시</Button>
          <span className="basis-full text-muted-foreground">
            {pub.scope === "site" ? `게시하면 기관 ${(() => { const x = sites.find((s) => s.id === pub.siteId); return x ? `${x.site_number} ${x.institution_name}` : ""; })()}을 볼 수 있는 구성원(기관별 제한 프로젝트에서는 그 기관에 배정된 구성원과 PM)과, 그들의 대화에서 Mira가 봅니다.`
              : "게시하면 이 프로젝트의 모든 구성원과, 그들의 대화에서 Mira가 봅니다."} 참여자는 계속 봅니다. 게시 범위와 적용 범위는 게시 후 바꿀 수 없고, 바꾸려면 새 Q&A로 대체합니다.
            {t.sites.length ? ` 이 질문의 관련 기관: ${t.sites.map((s) => s.label).join(", ")}.` : ""} Mira는 쓸 때마다 현재 적용 여부를 확인합니다.
          </span>
        </div>
      ) : null}
      {m.isError ? <ErrorMessage error={m.error} /> : null}
    </div>
  );
}

function PostItem({ p, author, confirmed, onConfirm, canConfirm }: { p: QaPost; author: string; confirmed: boolean; onConfirm: () => void; canConfirm: boolean }) {
  return (
    <li className={cn("space-y-1 rounded-md border p-2.5 text-sm", p.kind === "ai_answer" && "border-primary/30 bg-primary/5", confirmed && "border-status-success")}>
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{KIND[p.kind] ?? p.kind}</span>
        <span>{p.onBehalf ? `${p.onBehalf} (기록: ${author})` : author}</span>
        {p.channel ? <span>{p.channel}</span> : null}{p.saidDate ? <span>{p.saidDate}</span> : null}
        <span>{dateTime(p.at)}</span>{confirmed ? <StatusBadge value={{ label: "확정된 답변", tone: "success" }} /> : null}
        {canConfirm && !confirmed ? <Button size="xs" variant="ghost" className="ml-auto" onClick={onConfirm}>이 답변 확정</Button> : null}
      </div>
      {p.kind === "ai_answer" || p.kind === "answer" || p.kind === "recorded_answer" ? <MarkdownText text={p.body} /> : <p className="whitespace-pre-wrap">{p.body}</p>}
      {p.evidence.length ? <p className="text-xs text-muted-foreground">근거: {p.evidence.map((e) => `${e.documentName} ${e.location}${e.available ? "" : " (열람 불가)"}`).join(" · ")}</p> : null}
    </li>
  );
}
