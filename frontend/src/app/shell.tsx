// Application shell (Stage B D1): one left sidebar for global and project navigation, collapsible to icons on desktop and a drawer below
// 768 px. Global: 새 대화, 내 업무 (home), 내 대화, 검토 요청, 회사 지식, 전체 프로젝트; then one collapsible group per project with its sections
// (개요, 대화, 문서, 검토, 팀·기관); then administration when the server grants it. Visibility follows server permission flags only; the
// server still decides every action. Every entry is a React screen (Increment 7); nothing unimplemented is listed.
import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate } from "react-router";
import {
  BookOpen, Building2, Check, ChevronRight, FolderTree, X, ClipboardCheck, FileText, FolderKanban, Home, Info, Menu, MessageSquare, MessagesSquare,
  PanelLeftClose, PanelLeftOpen, Plus, ScrollText, Settings, Users, Wallet, Phone, CalendarClock, ListChecks, MessageCircleQuestion, NotebookPen, Stethoscope } from "lucide-react";
import { ROLE } from "@/lib/presentation";
import { cn } from "@/lib/utils";
import { useOrg } from "@/app/org";
import { toDecide, useMyReviews } from "@/features/reviews/data";
import { useMyWork } from "@/features/records/data";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const itemClass = (active: boolean, collapsed: boolean) => cn(
  "flex h-8 items-center gap-2 rounded-md px-2 text-sidebar-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring",
  active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground hover:bg-sidebar-accent",
  collapsed && "justify-center px-0"
);

function Item({ to, icon: Icon, label, collapsed, badge, end, badgeTo, badgeTitle }: {
  to: string; icon: typeof Home; label: string; collapsed: boolean; badge?: ReactNode; end?: boolean; badgeTo?: { pathname: string; search: string }; badgeTitle?: string
}) {
  const body = (active: boolean) => (
    <>
      <Icon aria-hidden className="size-4 shrink-0" />
      {collapsed ? <span className="sr-only">{label}</span> : <span className="truncate">{label}</span>}
      {!collapsed && badge && !badgeTo ? <span className="ml-auto">{badge}</span> : null}
      {active ? <span className="sr-only">(현재 화면)</span> : null}
    </>
  );
  const link = <NavLink to={to} end={end} className={({ isActive }) => itemClass(isActive, collapsed)}>{({ isActive }) => body(isActive)}</NavLink>;
  // A badge with its own destination is a sibling link over the row (a link inside a link is not valid).
  if (!collapsed) return badgeTo && badge ? (
    <div className="relative">{link}<Link to={badgeTo} title={badgeTitle} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">{badge}</Link></div>
  ) : link;
  return (
    <Tooltip>
      <TooltipTrigger render={link} />
      <TooltipContent side="right">{label}{badge ? <> · {badge}</> : null}</TooltipContent>
    </Tooltip>
  );
}

const Group = ({ label, collapsed, children }: { label: string; collapsed: boolean; children: ReactNode }) => (
  <div className="space-y-0.5">
    {collapsed ? <div className="mx-2 my-2 border-t border-sidebar-border" /> : <p className="px-2 pt-4 pb-1 text-xs font-medium text-muted-foreground">{label}</p>}
    {children}
  </div>
);

type NavProject = { id: string; name: string; role: string; actions?: string[] };

/** Collapsed sidebar: one entry that opens a compact list of the user's projects, instead of a row of identical project icons. The active
 * project and section stay identifiable in the page header and breadcrumbs. A project opens its conversations where the user may use
 * Mira, otherwise its overview. */
function ProjectPicker({ projects, activeId }: { projects: NavProject[]; activeId?: string }) {
  const navigate = useNavigate();
  const active = projects.find((p) => p.id === activeId);
  const open = (p: NavProject) => p.actions?.includes("assistant.use")
    ? navigate(`/p/${p.id}/conversations`) : navigate(`/p/${p.id}/overview`);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" className={cn(itemClass(!!active, true), "w-full")}
        aria-label={active ? `프로젝트 선택 (현재: ${active.name})` : "프로젝트 선택"} />}>
        <FolderTree className="size-4 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>프로젝트</DropdownMenuLabel>
          {projects.map((p) => (
            <DropdownMenuItem key={p.id} onClick={() => open(p)} className="items-start gap-2">
              <Check className={cn("mt-0.5 size-4 shrink-0", p.id === activeId ? "opacity-100" : "opacity-0")} aria-hidden />
              <span className="min-w-0 flex-1 break-words">{p.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{ROLE[p.role] ?? p.role}</span>
              {p.id === activeId ? <span className="sr-only">(현재 프로젝트)</span> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ProjectGroup({ project, active }: { project: NavProject; active: boolean }) {
  const [open, setOpen] = useState(active);
  useEffect(() => { if (active) setOpen(true); }, [active]);
  const base = `/p/${project.id}`;
  const canAssist = project.actions?.includes("assistant.use");
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className={cn(itemClass(false, false), "w-full text-left", active && "font-medium text-foreground")}>
        <ChevronRight aria-hidden className={cn("size-4 shrink-0 transition-transform", open && "rotate-90")} />
        <span className="truncate">{project.name}</span>
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{ROLE[project.role] ?? project.role}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="ml-4 space-y-0.5 border-l border-sidebar-border pl-2">
        <Item to={`${base}/overview`} end icon={Info} label="개요" collapsed={false} />
        {canAssist ? <Item to={`${base}/conversations`} icon={MessageSquare} label="대화" collapsed={false} /> : null}
        <Item to={`${base}/documents`} end icon={FileText} label="문서" collapsed={false} />
        <Item to={`${base}/reviews`} end icon={ClipboardCheck} label="검토" collapsed={false} />
        <Item to={`${base}/communications`} end icon={Phone} label="커뮤니케이션" collapsed={false} />
        <Item to={`${base}/issues`} end icon={ListChecks} label="이슈·조치" collapsed={false} />
        <Item to={`${base}/monitoring`} end icon={Stethoscope} label="모니터링" collapsed={false} />
        <Item to={`${base}/qa`} end icon={MessageCircleQuestion} label="Q&A" collapsed={false} />
        <Item to={`${base}/notes`} end icon={NotebookPen} label="노트" collapsed={false} />
        <Item to={`${base}/timeline`} end icon={CalendarClock} label="타임라인" collapsed={false} />
        <Item to={`${base}/team`} end icon={Users} label="팀·기관" collapsed={false} />
      </CollapsibleContent>
    </Collapsible>
  );
}

function SidebarBody({ collapsed, onToggle, onClose }: { collapsed: boolean; onToggle?: () => void; onClose?: () => void }) {
  const { me, orgId, workspace, switchOrg, orgCan } = useOrg();
  const projectMatch = useMatch("/p/:projectId/*");
  const reviews = useMyReviews();
  const decideCount = reviews.data ? toDecide(reviews.data).length : 0;
  const projects = workspace?.projects ?? [];
  // 내 업무 badge: questions waiting for my answer, new answers to my own questions and my overdue items (the my-work query refreshes every minute).
  const work = useMyWork(projects.length > 0);
  const workCount = work.data ? (work.data.questions ?? []).filter((t) => t.me?.pending || (t.me?.role === "asker" && (t.me?.unread ?? 0) > 0)).length + work.data.mine.filter((r) => r.when === "overdue").length : 0;
  const canStart = projects.some((p) => (p as { actions?: string[] }).actions?.includes("assistant.use"));
  const orgs = me.organizations;
  const admin = orgCan("org.members") || orgCan("org.usage") || orgCan("org.audit");
  return (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-12 shrink-0 items-center gap-2 px-3", collapsed && "justify-center px-0")}>
        {collapsed ? null : <Link to="/" className="text-base font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">Mira</Link>}
        {onToggle ? (
          <Button variant="ghost" size="icon-sm" className={cn(!collapsed && "ml-auto")} onClick={onToggle} aria-label={collapsed ? "탐색 펼치기" : "탐색 접기"}>
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
        ) : null}
        {onClose ? <Button variant="ghost" size="icon-sm" className="ml-auto" onClick={onClose} aria-label="탐색 닫기"><X /></Button> : null}
      </div>
      {!collapsed ? (
        <div className="px-3 pb-2">
          {orgs.length > 1 ? (
            <Select value={orgId} onValueChange={(v) => v && switchOrg(String(v))}>
              <SelectTrigger size="sm" className="w-full" aria-label="조직">{<SelectValue>{(v: string) => orgs.find((o) => o.id === v)?.name ?? v}</SelectValue>}</SelectTrigger>
              <SelectContent>{orgs.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
            </Select>
          ) : <p className="truncate text-xs text-muted-foreground">{workspace?.org?.name ?? orgs[0]?.name}</p>}
        </div>
      ) : null}
      {canStart ? (
        <div className={cn("px-3 pb-2", collapsed && "px-2")}>
          {collapsed ? (
            <Tooltip><TooltipTrigger render={<Button size="icon" className="w-full" nativeButton={false} render={<Link to="/conversations/new" aria-label="새 대화" />}><Plus /></Button>} />
              <TooltipContent side="right">새 대화</TooltipContent></Tooltip>
          ) : <Button className="w-full justify-start" nativeButton={false} render={<Link to="/conversations/new" />}><Plus />새 대화</Button>}
        </div>
      ) : null}
      <nav aria-label="주 탐색" className={cn("min-h-0 flex-1 overflow-y-auto px-2 pb-3", collapsed && "px-1.5")}>
        <div className="space-y-0.5">
          <Item to="/" end icon={Home} label="내 업무" collapsed={collapsed}
            badgeTo={work.data?.questions?.some((t) => t.me?.pending || (t.me?.role === "asker" && (t.me?.unread ?? 0) > 0)) ? { pathname: "/", search: "?focus=questions" } : undefined} badgeTitle="답변할 질문과 새 답변 보기"
            badge={workCount ? <span className="rounded-sm bg-status-danger px-1.5 text-xs font-medium text-white" aria-label={`내 차례·새 답변·기한 지남 ${workCount}건`}>{workCount}</span> : undefined} />
          <Item to="/conversations" end icon={MessagesSquare} label="내 대화" collapsed={collapsed} />
          <Item to="/reviews" end icon={ClipboardCheck} label="검토 요청" collapsed={collapsed}
            badge={decideCount ? <span className="rounded-sm bg-primary px-1.5 text-xs font-medium text-primary-foreground" aria-label={`결정 필요 ${decideCount}건`}>{decideCount}</span> : undefined} />
          <Item to="/knowledge" end icon={BookOpen} label="회사 지식" collapsed={collapsed} />
          <Item to="/projects" end icon={FolderKanban} label="전체 프로젝트" collapsed={collapsed} />
        </div>
        {projects.length ? (
          <Group label="프로젝트" collapsed={collapsed}>
            {collapsed
              ? <ProjectPicker projects={projects as NavProject[]} activeId={projectMatch?.params.projectId} />
              : projects.map((p) => <ProjectGroup key={p.id} project={p as NavProject} active={projectMatch?.params.projectId === p.id} />)}
          </Group>
        ) : null}
        <Group label={admin ? "관리" : "자료"} collapsed={collapsed}>
          {orgCan("org.members") ? <Item to="/admin/members" end icon={Settings} label="구성원" collapsed={collapsed} /> : null}
          {orgCan("org.usage") ? <Item to="/admin/usage" end icon={Wallet} label="사용량" collapsed={collapsed} /> : null}
          {orgCan("org.audit") ? <Item to="/admin/audit" end icon={ScrollText} label="감사 기록" collapsed={collapsed} /> : null}
          <Item to="/institutions" end icon={Building2} label="기관 목록" collapsed={collapsed} />
        </Group>
      </nav>
      {!collapsed ? (
        <div className="shrink-0 border-t border-sidebar-border px-3 py-2 text-xs text-muted-foreground">
          <p className="truncate" title={me.user?.email}>{me.user?.email}</p>
        </div>
      ) : null}
    </div>
  );
}

export function Shell() {
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const location = useLocation();
  useEffect(() => setDrawer(false), [location.pathname]);
  return (
    <div className="relative flex h-dvh overflow-clip bg-background">
      <aside aria-label="탐색" className={cn("hidden shrink-0 border-r border-sidebar-border bg-sidebar md:block transition-[width]",
        collapsed ? "w-(--sidebar-width-collapsed)" : "w-(--sidebar-width)")}>
        <SidebarBody collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      </aside>
      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" className="w-(--sidebar-width) bg-sidebar p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">탐색</SheetTitle>
          <SidebarBody collapsed={false} onClose={() => setDrawer(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center gap-2 border-b px-3 md:hidden">
          <Button variant="ghost" size="icon-sm" onClick={() => setDrawer(true)} aria-label="탐색 열기"><Menu /></Button>
          <span className="font-semibold">Mira</span>
        </div>
        <main className="min-h-0 flex-1 overflow-clip"><Outlet /></main>
      </div>
    </div>
  );
}
