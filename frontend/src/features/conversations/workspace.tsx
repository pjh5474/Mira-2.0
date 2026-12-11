// The Conversation Workspace (Stage B D2): global navigation, a collapsible list of the project's conversations, the conversation itself
// (primary), and a collapsible context panel. Conversations are project-scoped: inside a project the project is inherited; from the global
// entries the user chooses one. Starting means describing the task; documents are optional.
import { ConversationRecords } from "@/features/records/records";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Navigate, Outlet, useNavigate, useParams } from "react-router";
import { List, Lock, MoreHorizontal, PanelRight, PanelRightClose, Plus } from "lucide-react";
import type { ConversationSummary } from "@/lib/contracts";
import { ApiError } from "@/lib/api";
import { LOCK_EXPLANATION, TERMS, presentError, productionState, shortDate, dateTime } from "@/lib/presentation";
import { cn } from "@/lib/utils";
import { MEDIUM, ROOMY, SMALL, WIDE, useMedia } from "@/lib/use-media";
import { useOrg } from "@/app/org";
import { useCurrentData } from "@/app/query-client";
import { PageHeader } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge, TechnicalDetail } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Composer } from "./composer";
import { StartingDocuments, type Picked } from "./attachments";
import { ContextPanel, Thread } from "./thread";
import {
  isPending, clearHandoff, peekHandoff, useAllConversations, useAsk, useConversation, useDeleteConversation, useProjectConversations, useStartConversation, useSubmission
} from "./data";

const useProject = (projectId?: string) => {
  const { workspace } = useOrg();
  return workspace?.projects.find((p) => p.id === projectId);
};
const useAssistantProjects = () => {
  const { workspace } = useOrg();
  return (workspace?.projects ?? []).filter((p) => p.actions?.includes("assistant.use"));
};

// ---- conversation list --------------------------------------------------------------------------------------------------------------
function ListItem({ c, to }: { c: ConversationSummary; to: string }) {
  return (
    <NavLink to={to} className={({ isActive }) => cn("block rounded-md px-2.5 py-1.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
      isActive && "bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent")}>
      <span className="flex items-center gap-1.5">
        {c.status === "locked" ? <Lock aria-label={TERMS.locked} className="size-3.5 shrink-0 text-status-danger" /> : null}
        <span className="min-w-0 flex-1 truncate">{c.title}</span>
      </span>
      <span className="block text-xs text-muted-foreground">{c.status === "locked" ? `${TERMS.locked} · ` : ""}{shortDate(c.updated_at)}</span>
    </NavLink>
  );
}

function ConversationList({ projectId }: { projectId: string }) {
  const q = useProjectConversations(projectId);
  const project = useProject(projectId);
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium" title={project?.name}>대화</h2>
        <Button size="sm" variant="outline" nativeButton={false} render={<Link to={`/p/${projectId}/conversations`} />}><Plus />새 대화</Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {q.isError ? <ErrorMessage error={q.error} /> : !q.data ? <Loading /> : q.data.length
          ? <div className="space-y-0.5">{q.data.map((c) => <ListItem key={c.id} c={c} to={`/p/${projectId}/conversations/${c.id}`} />)}</div>
          : <EmptyState title="아직 대화가 없습니다.">방문 서한, 후속 조치 서한 같은 문서 작성도 대화에서 시작합니다.</EmptyState>}
      </div>
    </div>
  );
}

/** /p/:projectId/conversations/* : the list column beside the conversation (a drawer below 1024 px). */
export function ProjectConversationsLayout() {
  const { projectId = "" } = useParams();
  const medium = useMedia(MEDIUM);
  // Around 1024 px the list starts closed so the conversation keeps the working area; it opens beside it on request.
  const [listOpen, setListOpen] = useState(() => window.matchMedia(WIDE).matches);
  const [drawer, setDrawer] = useState(false);
  const project = useProject(projectId);
  if (project && !project.actions?.includes("assistant.use")) {
    return <div className="p-6"><Notice tone="info">이 프로젝트의 역할로는 Mira 대화를 사용할 수 없습니다.</Notice></div>;
  }
  return (
    <ListControl.Provider value={{ open: medium ? listOpen : drawer, toggle: () => (medium ? setListOpen((o) => !o) : setDrawer(true)) }}>
      <div className="flex h-full">
        {medium && listOpen ? <aside aria-label="대화 목록" className="w-(--conversation-list-width) shrink-0 border-r bg-background"><ConversationList projectId={projectId} /></aside> : null}
        {!medium ? (
          <Sheet open={drawer} onOpenChange={setDrawer}>
            <SheetContent side="left" className="w-(--conversation-list-width) p-0" showCloseButton={false}>
              <SheetTitle className="sr-only">대화 목록</SheetTitle>
              <div onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setDrawer(false); }} className="h-full"><ConversationList projectId={projectId} /></div>
            </SheetContent>
          </Sheet>
        ) : null}
        <div className="min-w-0 flex-1"><Outlet /></div>
      </div>
    </ListControl.Provider>
  );
}
const ListControl = createContext<{ open: boolean; toggle: () => void } | null>(null);
function ListToggle() {
  const c = useContext(ListControl);
  if (!c) return null;
  return <Button variant="ghost" size="icon-sm" onClick={c.toggle} aria-label={c.open ? "대화 목록 접기" : "대화 목록 열기"} aria-pressed={c.open}><List /></Button>;
}

// ---- conversation ---------------------------------------------------------------------------------------------------------------------
export function ConversationRoute() {
  const { conversationId = "" } = useParams();
  return <ConversationPage key={conversationId} id={conversationId} />;
}

function ConversationPage({ id }: { id: string }) {
  const { projectId = "" } = useParams();
  const project = useProject(projectId);
  const q = useConversation(id);
  // SD-01: a conversation cached from an earlier visit is not shown until the server has answered for it again since this page opened.
  const v = useCurrentData(q);
  const wide = useMedia(WIDE);
  const roomyForComposer = useMedia(SMALL);
  // The conversation comes first (D2): the context panel starts open only where it leaves the thread a comfortable width.
  const [panel, setPanel] = useState(() => window.matchMedia(ROOMY).matches);
  const [panelDrawer, setPanelDrawer] = useState(false);
  const [handoff] = useState(() => peekHandoff(id));
  useEffect(() => { clearHandoff(id); }, [id]);
  const [text, setText] = useState(handoff?.text ?? "");
  // A request handed over after creation keeps its idempotency key, so sending the same text again cannot run it twice.
  const submission = useSubmission(handoff ? { text: handoff.text, key: handoff.key } : null);
  const ask = useAsk(id);
  const [firstError, setFirstError] = useState<unknown>(handoff?.error);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    setFirstError(undefined);
    stick.current = true;
    ask.mutate(submission.next(t), { onSuccess: () => { submission.clear(); setText(""); } });
  };

  // Scroll: follow new content only while the reader is at the bottom; polling never moves the reader.
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [v]);

  const crumbs = [{ label: project?.name ?? "프로젝트", to: `/p/${projectId}/overview` }, { label: "대화", to: `/p/${projectId}/conversations` }];
  if (q.isError) {
    const locked = q.error instanceof ApiError && q.error.status === 409;
    return (
      <div className="flex h-full flex-col">
        <PageHeader crumbs={crumbs} title={locked ? TERMS.locked : "대화"} actions={<ListToggle />} />
        <div className="mx-auto w-full max-w-(--content-max-width) space-y-3 p-6">
          {locked ? (
            <Notice tone="danger" title="이 대화는 잠겼습니다.">
              <p>{LOCK_EXPLANATION}</p>
              <Button className="mt-1" nativeButton={false} render={<Link to={`/p/${projectId}/conversations`} />}><Plus />새 대화 시작</Button>
              <TechnicalDetail summary="기술 정보">{presentError(q.error).detail}</TechnicalDetail>
            </Notice>
          ) : <ErrorMessage error={q.error} />}
        </div>
      </div>
    );
  }
  if (!v) return <div className="p-6"><Loading /></div>;
  // SD-03: the project in the address is only a hint. The conversation's own project (from the server) decides the study context; under any
  // other project nothing of the conversation is rendered (no thread, sources, proposals, breadcrumb or actions): the canonical address of
  // the same conversation replaces this one, as /c/:conversationId does.
  if (v.conversation.projectId !== projectId) return <Navigate replace to={`/p/${encodeURIComponent(v.conversation.projectId)}/conversations/${encodeURIComponent(id)}`} />;
  const pending = isPending(v);
  const showPanel = wide && panel;
  // On a small screen an execution approval needs the room: the composer stays one line until it is used (its text is kept).
  const awaitingApproval = v.proposals.some((p) => productionState(p).awaitingApproval);
  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader crumbs={crumbs} title={v.conversation.title}
          meta={<><StatusBadge value={{ label: TERMS.privateConversation, tone: "neutral" }} icon="lock" />
            {pending ? <StatusBadge value={{ label: "진행 중 · 자동 갱신", tone: "info" }} icon="spinner" /> : null}</>}
          actions={<>
            <ListToggle />
            <ConversationMenu id={id} projectId={projectId} />
            <Button variant="ghost" size="icon-sm" aria-label={wide ? (panel ? "맥락 패널 닫기" : "맥락 패널 열기") : "맥락 패널 열기"} aria-pressed={wide ? panel : panelDrawer}
              onClick={() => (wide ? setPanel((o) => !o) : setPanelDrawer(true))}>{showPanel ? <PanelRightClose /> : <PanelRight />}</Button>
          </>} />
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto"
          onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
          <div className="mx-auto w-full max-w-(--content-max-width) px-6 py-6">
            {v.turns.length || v.proposals.length ? <Thread v={v} />
              : <EmptyState title="아직 요청이 없습니다.">아래에 하려는 일을 적어 주세요. Mira가 필요한 자료를 찾아 엽니다.</EmptyState>}
            <ConversationRecords conversationId={id} projectId={projectId} pending={pending} />
          </div>
        </div>
        <div className="shrink-0 border-t bg-background">
          <div className="mx-auto w-full max-w-(--content-max-width) space-y-2 px-6 py-3">
            {firstError ? <ErrorMessage error={firstError} /> : null}
            {ask.isError ? <ErrorMessage error={ask.error} /> : null}
            <Composer value={text} onChange={setText} onSend={send} busy={ask.isPending} compact={!roomyForComposer && awaitingApproval} />
          </div>
        </div>
      </div>
      {showPanel ? <aside aria-label="대화 맥락" className="w-(--context-panel-width) shrink-0 overflow-y-auto border-l bg-background"><ContextPanel v={v} projectName={project?.name} /></aside> : null}
      {!wide ? (
        <Sheet open={panelDrawer} onOpenChange={setPanelDrawer}>
          <SheetContent side="right" className="w-(--context-panel-width) overflow-y-auto p-0">
            <SheetTitle className="px-4 pt-4">대화 맥락</SheetTitle>
            <ContextPanel v={v} projectName={project?.name} />
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}

function ConversationMenu({ id, projectId }: { id: string; projectId: string }) {
  const [confirm, setConfirm] = useState(false);
  const del = useDeleteConversation(id, projectId);
  const navigate = useNavigate();
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="대화 메뉴" />}><MoreHorizontal /></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}>대화 삭제</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>이 대화를 삭제할까요?</DialogTitle>
            <DialogDescription>삭제한 대화는 Mira에서 다시 열 수 없습니다. 진행 중인 문서 작성은 중단됩니다.</DialogDescription>
          </DialogHeader>
          {del.isError ? <ErrorMessage error={del.error} /> : null}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
            <Button variant="destructive" disabled={del.isPending} onClick={() => del.mutate(undefined, { onSuccess: () => { setConfirm(false); navigate(`/p/${projectId}/conversations`); } })}>삭제</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ---- starting a conversation ----------------------------------------------------------------------------------------------------------
/** Starting a conversation: the request, an optional project picker and optional starting documents. compact (home): no heading, and
 * the request is only sent once an authorized project is chosen; the conversation then opens with the request in it. */
export function Starter({ projectId, projectPicker, compact }: { projectId: string | undefined; projectPicker?: ReactNode; compact?: boolean }) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Picked[]>([]);
  // SD-05 (closure): starting documents belong to the project they were chosen in; when the effective project changes (an explicit choice,
  // or access removed so Home falls back to another project) they are dropped while rendering, before anything can be sent.
  const [pickedFor, setPickedFor] = useState(projectId);
  if (pickedFor !== projectId) { setPickedFor(projectId); setPicked([]); }
  const submission = useSubmission();
  const start = useStartConversation();
  const navigate = useNavigate();
  const send = () => {
    const t = text.trim();
    if (!t || !projectId) return;
    const s = submission.next(t);
    start.mutate({ projectId, text: s.text, key: s.key, versionIds: picked.map((p) => p.versionId) },
      { onSuccess: (cid) => navigate(`/p/${projectId}/conversations/${cid}`) });
  };
  if (compact) return (
    <div className="space-y-2">
      {projectPicker}
      {start.isError ? <ErrorMessage error={start.error} /> : null}
      <Composer value={text} onChange={setText} onSend={send} busy={start.isPending} sendBlocked={!projectId} sendHint="보내려면 프로젝트를 선택하세요"
        placeholder="Mira에게 요청 (예: 2차 방문 후속 서한 초안을 준비해 주세요)"
        footer={<StartingDocuments key={projectId} projectId={projectId} picked={picked} onChange={setPicked} />} />
    </div>
  );
  return (
    <div className="mx-auto w-full max-w-(--content-max-width) space-y-4 px-6 py-10">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">무엇을 도와드릴까요?</h2>
        <p className="text-muted-foreground">하려는 일을 설명해 주세요. Mira가 이 프로젝트의 문서와 회사 지식에서 필요한 자료를 찾아 읽습니다. 대화는 나만 볼 수 있습니다.</p>
      </div>
      {projectPicker}
      {start.isError ? <ErrorMessage error={start.error} /> : null}
      <Composer value={text} onChange={setText} onSend={send} busy={start.isPending} sendBlocked={!projectId} sendHint="보내려면 프로젝트를 선택하세요" autoFocus
        footer={<StartingDocuments key={projectId} projectId={projectId} picked={picked} onChange={setPicked} />} />
      <p className="text-xs text-muted-foreground">대화 제목은 요청의 첫 줄로 정해집니다. 문서 작성은 제안과 실행 조건을 확인하고 승인한 뒤에만 실행됩니다.</p>
    </div>
  );
}

/** /p/:projectId/conversations : a new conversation in this project (the project is inherited). */
export function NewInProject() {
  const { projectId = "" } = useParams();
  const project = useProject(projectId);
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: project?.name ?? "프로젝트", to: `/p/${projectId}/overview` }, { label: "대화" }]} title="새 대화" actions={<ListToggle />} />
      <div className="min-h-0 flex-1 overflow-y-auto"><Starter projectId={projectId} /></div>
    </div>
  );
}

/** /conversations/new : the global entry; the user chooses the project first (no project-independent conversations). */
/** The projects where the user may use Mira (server permission flags); one chosen project scopes the new conversation. */
export function useProjectChoice() {
  const projects = useAssistantProjects();
  const [chosen, setProjectId] = useState<string | undefined>(undefined);
  // SD-05: derived on every render from the projects eligible now (the workspace may arrive after the first render, and access can change):
  // a valid explicit choice is kept; with exactly one eligible project that project is used; a choice that is no longer eligible is dropped.
  const projectId = chosen && projects.some((p) => p.id === chosen) ? chosen : projects.length === 1 ? projects[0]!.id : undefined;
  const picker = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-muted-foreground" id="project-label">프로젝트</span>
      <Select value={projectId ?? null} onValueChange={(v) => setProjectId(v ? String(v) : undefined)}>
        <SelectTrigger className="max-w-full min-w-64" aria-labelledby="project-label"><SelectValue>
          {(v: string | null) => (v ? projects.find((p) => p.id === v)?.name ?? v : <span className="text-muted-foreground">프로젝트를 선택하세요</span>)}</SelectValue></SelectTrigger>
        <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
  return { projects, projectId, picker };
}

export function GlobalNew() {
  const { projects, projectId, picker } = useProjectChoice();
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: "내 대화", to: "/conversations" }]} title="새 대화" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {projects.length ? <Starter projectId={projectId} projectPicker={picker} />
          : <div className="p-6"><Notice tone="info">Mira 대화를 사용할 수 있는 프로젝트가 없습니다.</Notice></div>}
      </div>
    </div>
  );
}

/** /conversations : 내 대화 across the user's projects (complete per-project lists; no conversation details are fetched). */
export function MyConversations() {
  const { workspace } = useOrg();
  const projects = workspace?.projects ?? [];
  const lists = useAllConversations(projects.map((p) => p.id));
  const failed = lists.find((l) => l.isError);
  const loading = lists.some((l) => l.isPending);
  const rows = lists.flatMap((l, i) => (l.data ?? []).map((c) => ({ c, project: projects[i]! }))).sort((a, b) => b.c.updated_at - a.c.updated_at);
  const canStart = projects.some((p) => p.actions?.includes("assistant.use"));
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="내 대화" meta={<span>모든 프로젝트에서 내가 시작한 대화입니다. 대화는 나만 볼 수 있습니다.</span>}
        actions={canStart ? <Button nativeButton={false} render={<Link to="/conversations/new" />}><Plus />새 대화</Button> : null} />
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {failed ? <ErrorMessage error={failed.error} className="mb-3" /> : null}
        {!workspace ? <Loading /> : !projects.length ? <EmptyState title="참여 중인 프로젝트가 없습니다." />
          : loading && !rows.length ? <Loading /> : !rows.length ? <EmptyState title="아직 대화가 없습니다." /> : (
            <table className="w-full max-w-5xl text-left">
              <thead className="text-xs text-muted-foreground"><tr className="border-b">
                <th className="h-row pr-3 font-normal">대화</th><th className="h-row pr-3 font-normal">프로젝트</th><th className="h-row pr-3 font-normal">상태</th><th className="h-row font-normal">최근 활동</th>
              </tr></thead>
              <tbody>{rows.map(({ c, project }) => (
                <tr key={c.id} className="border-b hover:bg-accent/60">
                  <td className="h-row py-1.5 pr-3"><Link className="font-medium hover:underline" to={`/p/${project.id}/conversations/${c.id}`}>{c.title}</Link></td>
                  <td className="h-row py-1.5 pr-3 text-muted-foreground">{project.name}</td>
                  <td className="h-row py-1.5 pr-3">{c.status === "locked" ? <StatusBadge value={{ label: TERMS.locked, tone: "danger", detail: c.status_reason ?? undefined }} icon="lock" /> : <span className="text-muted-foreground">열림</span>}</td>
                  <td className="h-row py-1.5 whitespace-nowrap text-muted-foreground">{dateTime(c.updated_at)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
      </div>
    </div>
  );
}

/** /c/:conversationId : older links without the project; resolved from the conversation, then redirected to its project path. */
export function ConversationRedirect() {
  const { conversationId = "" } = useParams();
  const q = useConversation(conversationId);
  const navigate = useNavigate();
  useEffect(() => { if (q.data && !q.isError) navigate(`/p/${q.data.conversation.projectId}/conversations/${conversationId}`, { replace: true }); }, [q.data, q.isError]);
  if (q.isError) {
    const locked = q.error instanceof ApiError && q.error.status === 409;
    return <div className="mx-auto max-w-(--content-max-width) p-6">{locked
      ? <Notice tone="danger" title="이 대화는 잠겼습니다."><p>{LOCK_EXPLANATION}</p></Notice> : <ErrorMessage error={q.error} />}</div>;
  }
  return <div className="p-6"><Loading /></div>;
}
