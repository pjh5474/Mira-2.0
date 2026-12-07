// 팀·기관 (project section; D9 step 6): the project's team and its sites as the project overview returns them to a member, with the
// existing management actions where the server grants them: team changes (project.members), new sites (site.manage), site assignments
// (site.assign) and unblinded access (the caller's delegated unblinding authority, blinded projects, never oneself). Kept apart, never
// merged: organization role (not shown here: it grants no project access), project role, assigned sites, unblinded access, unblinding
// authority, and the actions the server derives from the caller's role. The server re-checks every change and keeps its rules.
import { useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { Building2, KeyRound, ShieldCheck, UserPlus, X } from "lucide-react";
import type { ProjectOverview, ProjectRole } from "@/lib/contracts";
import { PROJECT_ACTION, ROLE, TERMS } from "@/lib/presentation";
import { useOrg } from "@/app/org";
import { PageHeader, type Crumb } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge } from "@/components/status";
import { ChangeSummary, Confirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useProjectOverview } from "@/features/documents/data";
import { useInstitutions, useOrgMembers } from "@/features/admin/data";
import { useAssignSite, useCreateSite, useSetProjectMember, useSetUnblinded } from "./data";

type Member = NonNullable<ProjectOverview["team"]>[number];
type Site = ProjectOverview["sites"][number];
const ROLES = Object.keys(ROLE) as ProjectRole[];
const siteName = (s: Site) => `${s.site_number} ${s.institution_name}`;

/** A role chooser with no preselected value: the user always picks the role explicitly. */
function RoleSelect({ id, value, onChange, exclude }: { id: string; value: ProjectRole | null; onChange: (r: ProjectRole) => void; exclude?: ProjectRole }) {
  return (
    <Select value={value ?? ""} onValueChange={(v) => v && onChange(v as ProjectRole)}>
      <SelectTrigger className="w-full" aria-labelledby={id}><SelectValue>{(v: string) => ROLE[v] ?? "역할을 선택하세요"}</SelectValue></SelectTrigger>
      <SelectContent>{ROLES.filter((r) => r !== exclude).map((r) => <SelectItem key={r} value={r}>{ROLE[r]}</SelectItem>)}</SelectContent>
    </Select>
  );
}

export function TeamPage() {
  const { projectId = "" } = useParams();
  const { me } = useOrg();
  const q = useProjectOverview(projectId);
  const o = q.isError ? undefined : q.data;
  const actions = o?.me.actions ?? [];
  const can = (a: string) => actions.includes(a);
  const crumbs: Crumb[] = [{ label: o?.project.name ?? "프로젝트", to: o && can("assistant.use") ? `/p/${projectId}/conversations` : undefined }, { label: "팀·기관" }];
  const myId = me.user?.id;
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={crumbs} title="팀·기관"
        meta={o ? <>
          {o.project.protocol ? <span>{o.project.protocol}</span> : null}
          <span>내 프로젝트 역할 {ROLE[o.me.role] ?? o.me.role}</span>
          {o.project.blinded ? <StatusBadge value={{ label: `${TERMS.blinded} 프로젝트`, tone: "neutral" }} /> : null}
          {o.project.restrictBySite ? <StatusBadge value={{ label: "기관별 접근 제한", tone: "neutral" }} /> : null}
        </> : null}
        actions={o && can("project.members") ? <AddMember o={o} /> : null} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-4 md:px-6">
          {q.isError ? <ErrorMessage error={q.error} /> : !o ? <Loading what="팀을 불러오는 중" /> : (
            <>
              <p className="text-xs text-muted-foreground">
                프로젝트 역할이 이 프로젝트에서 할 수 있는 일을 정합니다. 기관 배정, {TERMS.unblinded} 접근, {TERMS.unblinded} 권한자는 역할과 별도로 개별 부여됩니다. 조직 역할(Owner, Admin)은 프로젝트 권한을 주지 않습니다.
              </p>
              <TeamTable o={o} myId={myId} />
              <Sites o={o} />
              <MyAccess o={o} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function TeamTable({ o, myId }: { o: ProjectOverview; myId?: string }) {
  const team = o.team ?? [];
  const can = (a: string) => o.me.actions.includes(a);
  const authority = !!o.me.unblindingAuthority && o.project.blinded;
  const set = useSetProjectMember(o.project.id);
  const unblind = useSetUnblinded(o.project.id);
  const pms = team.filter((t) => t.role === "pm").length;
  return (
    <section aria-labelledby="team-heading" className="space-y-2">
      <h2 id="team-heading" className="text-sm font-semibold">팀 <span className="font-normal text-muted-foreground">{team.length}명</span></h2>
      {set.isError ? <ErrorMessage error={set.error} /> : null}
      {unblind.isError ? <ErrorMessage error={unblind.error} /> : null}
      {!team.length ? <EmptyState title="팀 구성원이 없습니다." /> : (
        <table className="w-full table-fixed text-left">
          <caption className="sr-only">프로젝트 팀</caption>
          <thead className="hidden text-xs text-muted-foreground md:table-header-group"><tr className="border-b">
            <th className="h-row pr-3 font-normal">구성원</th><th className="h-row w-32 pr-3 font-normal">프로젝트 역할</th><th className="h-row w-40 pr-3 font-normal">배정 기관</th>
            {o.project.blinded ? <th className="h-row w-48 pr-3 font-normal">{TERMS.unblinded}</th> : null}<th className="h-row w-64 font-normal"><span className="sr-only">동작</span></th>
          </tr></thead>
          <tbody>{team.map((t) => {
            const self = t.user_id === myId;
            const sites = o.sites.filter((s) => s.assigned?.includes(t.user_id)).map((s) => s.site_number);
            const flags = <Flags t={t} blinded={o.project.blinded} />;
            return (
              <tr key={t.user_id} className="border-b align-top hover:bg-accent/60" data-team={t.email}>
                <td className="py-2 pr-3">
                  <p className="font-medium break-words">{t.email}{self ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(나)</span> : null}</p>
                  {t.name ? <p className="text-xs text-muted-foreground">{t.name}</p> : null}
                  <div className="mt-1 space-y-1 text-xs md:hidden"><p>{ROLE[t.role] ?? t.role} · 배정 기관 {sites.join(", ") || "없음"}</p>{o.project.blinded ? flags : null}</div>
                </td>
                <td className="hidden py-2 pr-3 md:table-cell">{ROLE[t.role] ?? t.role}</td>
                <td className="hidden py-2 pr-3 md:table-cell">{sites.length ? sites.join(", ") : <span className="text-muted-foreground">없음</span>}</td>
                {o.project.blinded ? <td className="hidden py-2 pr-3 md:table-cell">{flags}</td> : null}
                <td className="py-1.5">
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {can("project.members") ? <ChangeRole o={o} t={t} onlyPm={t.role === "pm" && pms === 1} pending={set.isPending}
                      onChange={(role) => set.mutate({ userId: t.user_id, role })} /> : null}
                    {can("project.members") ? (
                      <Confirm trigger="제외" destructive label={`${t.email} 프로젝트에서 제외`} disabled={set.isPending} title="프로젝트에서 제외할까요?" confirm="제외"
                        description="이 프로젝트의 역할과 기관 배정만 끝납니다. 조직 구성원 자격은 그대로입니다."
                        details={<>
                          <ChangeSummary rows={[["구성원", t.email], ["프로젝트", o.project.name], ["변경", `${ROLE[t.role] ?? t.role} → 프로젝트에서 제외`]]} />
                          <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
                            <li>더 이상 볼 수 없게 되는 자료가 연결된 이 구성원의 대화는 잠깁니다.</li>
                            {t.role === "pm" && pms === 1 ? <li>유일한 PM은 제외할 수 없습니다. 서버가 거부합니다.</li> : null}
                          </ul>
                        </>}
                        onConfirm={() => set.mutate({ userId: t.user_id, role: null })} />
                    ) : null}
                    {authority && !self ? (
                      t.unblinded ? (
                        <Confirm trigger={`${TERMS.unblinded} 해제`} destructive label={`${t.email} ${TERMS.unblinded} 접근 해제`} disabled={unblind.isPending}
                          title={`${TERMS.unblinded} 접근을 해제할까요?`} confirm="해제"
                          description={`${TERMS.unblinded} 전용 자료를 더 이상 볼 수 없게 됩니다. 그 자료가 연결된 이 구성원의 대화는 잠기며, 접근을 다시 부여해도 열리지 않습니다.`}
                          details={<ChangeSummary rows={[["구성원", t.email], ["프로젝트", o.project.name], ["변경", `${TERMS.unblinded} 접근 있음 → 없음`]]} />}
                          onConfirm={() => unblind.mutate({ userId: t.user_id, on: false })} />
                      ) : (
                        <Confirm trigger={`${TERMS.unblinded} 부여`} variant="outline" label={`${t.email} ${TERMS.unblinded} 접근 부여`} disabled={unblind.isPending}
                          title={`${TERMS.unblinded} 접근을 부여할까요?`} confirm="부여"
                          description={`이 구성원이 이 프로젝트의 ${TERMS.unblinded} 전용 자료를 볼 수 있게 됩니다(기관별 접근 제한은 역할과 기관 배정에 따라 그대로 적용). 위임된 ${TERMS.unblinded} 권한자로서 기록에 남습니다.`}
                          details={<ChangeSummary rows={[["구성원", t.email], ["프로젝트", o.project.name], ["변경", `${TERMS.unblinded} 접근 없음 → 있음`]]} />}
                          onConfirm={() => unblind.mutate({ userId: t.user_id, on: true })} />
                      )
                    ) : null}
                  </div>
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
      {authority ? <p className="text-xs text-muted-foreground">나는 이 프로젝트의 {TERMS.unblinded} 권한자입니다. 다른 구성원에게만 {TERMS.unblinded} 접근을 부여하거나 해제할 수 있습니다.</p> : null}
    </section>
  );
}

function Flags({ t, blinded }: { t: Member; blinded: boolean }) {
  const items: ReactNode[] = [];
  if (t.unblinded) items.push(<StatusBadge key="u" icon="lock" value={{ label: `${TERMS.unblinded} 접근`, tone: "warning", detail: "unblinded" }} />);
  if (t.unblinding_authority) items.push(<StatusBadge key="a" value={{ label: `${TERMS.unblinded} 권한자`, tone: "info", detail: "unblinding_authority (delegated by the organization owner)" }} />);
  if (!items.length) return <span className="text-muted-foreground">{blinded ? "없음" : "해당 없음 (눈가림 프로젝트 아님)"}</span>;
  return <span className="flex flex-wrap gap-1">{items}</span>;
}

function ChangeRole({ o, t, onlyPm, pending, onChange }: { o: ProjectOverview; t: Member; onlyPm: boolean; pending: boolean; onChange: (r: ProjectRole) => void }) {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<ProjectRole | null>(null);
  const id = `role-${t.user_id}`;
  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setRole(null); }}>
      <DialogTrigger render={<Button size="sm" variant="outline" disabled={pending} aria-label={`${t.email} 역할 변경`} />}>역할 변경</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>프로젝트 역할 변경</DialogTitle>
          <DialogDescription>역할은 이 프로젝트에서만 적용됩니다. 기관 배정은 그대로 유지됩니다.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><span id={id} className="text-sm font-medium">새 역할</span><RoleSelect id={id} value={role} onChange={setRole} exclude={t.role} /></div>
          {role ? <ChangeSummary rows={[["구성원", t.email], ["프로젝트", o.project.name], ["변경", `${ROLE[t.role] ?? t.role} → ${ROLE[role]}`]]} /> : null}
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
            {t.unblinded ? <li className="text-foreground">역할을 바꾸면 이 구성원의 {TERMS.unblinded} 접근이 해제됩니다. 필요하면 {TERMS.unblinded} 권한자가 다시 부여해야 합니다.</li> : null}
            <li>새 역할에 문서 작성 실행 승인 권한이 없으면, 이 구성원이 이 프로젝트 대화에서 승인해 둔 작성 실행은 무효가 됩니다.</li>
            <li>더 이상 볼 수 없게 되는 자료가 연결된 이 구성원의 대화는 잠깁니다.</li>
            {onlyPm ? <li className="text-foreground">이 구성원은 유일한 PM입니다. 다른 PM을 먼저 지정해야 역할을 바꿀 수 있습니다(서버가 거부).</li> : null}
          </ul>
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button disabled={!role} onClick={() => { onChange(role!); setOpen(false); setRole(null); }}>역할 변경</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** 구성원 추가: an organization member not yet in the team, with an explicitly chosen role. */
function AddMember({ o }: { o: ProjectOverview }) {
  const members = useOrgMembers();
  const set = useSetProjectMember(o.project.id);
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<string | null>(null);
  const [role, setRole] = useState<ProjectRole | null>(null);
  const inTeam = new Set((o.team ?? []).map((t) => t.user_id));
  const candidates = (members.data?.members ?? []).filter((m) => !inTeam.has(m.user_id) && m.status !== "removed");
  const email = candidates.find((m) => m.user_id === user)?.email;
  const reset = () => { setUser(null); setRole(null); set.reset(); };
  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger render={<Button size="sm" />}><UserPlus />구성원 추가</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>프로젝트 구성원 추가</DialogTitle>
          <DialogDescription>조직 구성원을 이 프로젝트에 추가합니다. 기관 배정과 {TERMS.unblinded} 접근은 추가한 뒤 따로 부여합니다.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          {members.isError ? <ErrorMessage error={members.error} /> : null}
          <div className="space-y-1"><span id="add-user" className="text-sm font-medium">조직 구성원</span>
            <Select value={user ?? ""} onValueChange={(v) => setUser(v ? String(v) : null)}>
              <SelectTrigger className="w-full" aria-labelledby="add-user"><SelectValue>{(v: string) => candidates.find((m) => m.user_id === v)?.email ?? (candidates.length ? "구성원을 선택하세요" : "추가할 수 있는 구성원이 없습니다")}</SelectValue></SelectTrigger>
              <SelectContent>{candidates.map((m) => <SelectItem key={m.user_id} value={m.user_id}>{m.email}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="space-y-1"><span id="add-role" className="text-sm font-medium">프로젝트 역할</span><RoleSelect id="add-role" value={role} onChange={setRole} /></div>
          {user && role ? <ChangeSummary rows={[["구성원", email], ["프로젝트", o.project.name], ["역할", ROLE[role]]]} /> : null}
          {set.isError ? <ErrorMessage error={set.error} /> : null}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button disabled={!user || !role || set.isPending} onClick={() => set.mutate({ userId: user!, role: role! }, { onSuccess: () => { setOpen(false); reset(); } })}>
            {set.isPending ? "추가 중…" : "추가"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Sites({ o }: { o: ProjectOverview }) {
  const can = (a: string) => o.me.actions.includes(a);
  return (
    <section aria-labelledby="sites-heading" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="sites-heading" className="mr-auto text-sm font-semibold">기관 (Study Site) <span className="font-normal text-muted-foreground">{o.sites.length}곳</span></h2>
        {can("site.manage") ? <AddSite o={o} /> : null}
      </div>
      {o.project.restrictBySite ? <p className="text-xs text-muted-foreground">기관별 접근 제한 프로젝트입니다. CRA, Contributor, Viewer는 배정된 기관의 기관 자료만 봅니다(PM, Lead CRA, Reviewer/QA는 배정과 관계없이 봅니다).</p> : null}
      {!o.sites.length ? <EmptyState title="등록된 기관이 없습니다.">{can("site.manage") ? "기관 추가로 기관 목록의 기관을 이 프로젝트의 Study Site로 등록하세요." : null}</EmptyState> : (
        <table className="w-full table-fixed text-left">
          <caption className="sr-only">프로젝트 기관</caption>
          <thead className="hidden text-xs text-muted-foreground md:table-header-group"><tr className="border-b">
            <th className="h-row w-20 pr-3 font-normal">번호</th><th className="h-row w-64 pr-3 font-normal">기관</th><th className="h-row pr-3 font-normal">배정된 구성원</th>
            <th className="h-row w-32 font-normal"><span className="sr-only">동작</span></th>
          </tr></thead>
          <tbody>{o.sites.map((s) => {
            const list = <AssignedList o={o} s={s} />;
            return (
              <tr key={s.id} className="border-b align-top" data-site={s.site_number}>
                <td className="hidden py-2 pr-3 font-medium md:table-cell">{s.site_number}</td>
                <td className="py-2 pr-3"><p className="font-medium md:font-normal"><span className="md:hidden">{s.site_number} </span>{s.institution_name}</p>
                  <div className="mt-1 md:hidden">{list}</div></td>
                <td className="hidden py-2 pr-3 md:table-cell">{list}</td>
                <td className="py-1.5 text-right">{can("site.assign") ? <AssignSite o={o} s={s} /> : null}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
    </section>
  );
}

function AssignedList({ o, s }: { o: ProjectOverview; s: Site }) {
  const can = (a: string) => o.me.actions.includes(a);
  const assign = useAssignSite(o.project.id);
  const email = (id: string) => (o.team ?? []).find((t) => t.user_id === id)?.email ?? id;
  const assigned = s.assigned ?? [];
  return (
    <>
                  {assign.isError ? <ErrorMessage error={assign.error} /> : null}
                  {assigned.length ? (
                    <ul className="flex flex-wrap gap-1.5">{assigned.map((u) => (
                      <li key={u} className="inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs">
                        {email(u)}
                        {can("site.assign") ? (
                          <Confirm trigger={<X className="size-3" />} variant="ghost" destructive label={`${email(u)} 기관 ${s.site_number} 배정 해제`} disabled={assign.isPending}
                            title="기관 배정을 해제할까요?" confirm="해제"
                            description="이 기관 배정만 해제됩니다. 볼 수 없게 되는 자료가 있으면 그 자료가 연결된 이 구성원의 대화는 잠깁니다."
                            details={<ChangeSummary rows={[["구성원", email(u)], ["기관", siteName(s)], ["변경", "배정 → 해제"]]} />}
                            onConfirm={() => assign.mutate({ siteId: s.id, userId: u, on: false })} />
                        ) : null}
                      </li>
                    ))}</ul>
                  ) : <span className="text-xs text-muted-foreground">배정된 구성원 없음</span>}
    </>
  );
}

function AssignSite({ o, s }: { o: ProjectOverview; s: Site }) {
  const assign = useAssignSite(o.project.id);
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<string | null>(null);
  const candidates = (o.team ?? []).filter((t) => !s.assigned?.includes(t.user_id));
  const email = candidates.find((t) => t.user_id === user)?.email;
  const reset = () => { setUser(null); assign.reset(); };
  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger render={<Button size="sm" variant="outline" disabled={!candidates.length} aria-label={`기관 ${s.site_number}에 구성원 배정`} />}>구성원 배정</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>기관 배정</DialogTitle><DialogDescription>프로젝트 팀 구성원을 이 기관에 배정합니다.{o.project.restrictBySite ? " 기관별 접근 제한 프로젝트이므로 CRA, Contributor, Viewer는 배정된 기관의 자료만 봅니다." : ""}</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><span id={`as-${s.id}`} className="text-sm font-medium">팀 구성원</span>
            <Select value={user ?? ""} onValueChange={(v) => setUser(v ? String(v) : null)}>
              <SelectTrigger className="w-full" aria-labelledby={`as-${s.id}`}><SelectValue>{(v: string) => candidates.find((t) => t.user_id === v)?.email ?? "구성원을 선택하세요"}</SelectValue></SelectTrigger>
              <SelectContent>{candidates.map((t) => <SelectItem key={t.user_id} value={t.user_id}>{t.email} · {ROLE[t.role] ?? t.role}</SelectItem>)}</SelectContent>
            </Select></div>
          {user ? <ChangeSummary rows={[["구성원", email], ["기관", siteName(s)], ["프로젝트", o.project.name]]} /> : null}
          {assign.isError ? <ErrorMessage error={assign.error} /> : null}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button disabled={!user || assign.isPending} onClick={() => assign.mutate({ siteId: s.id, userId: user!, on: true }, { onSuccess: () => { setOpen(false); reset(); } })}>배정</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddSite({ o }: { o: ProjectOverview }) {
  const institutions = useInstitutions();
  const create = useCreateSite(o.project.id);
  const [open, setOpen] = useState(false);
  const [inst, setInst] = useState<string | null>(null);
  const [num, setNum] = useState("");
  const list = institutions.data ?? [];
  const name = list.find((i) => i.id === inst)?.name;
  const taken = o.sites.some((s) => s.site_number === num.trim());
  const reset = () => { setInst(null); setNum(""); create.reset(); };
  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger render={<Button size="sm" variant="outline" />}><Building2 />기관 추가</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>기관 추가</DialogTitle><DialogDescription>공개 기관 목록의 기관을 이 프로젝트의 Study Site로 등록합니다.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          {institutions.isError ? <ErrorMessage error={institutions.error} /> : null}
          <div className="space-y-1"><span id="site-inst" className="text-sm font-medium">기관</span>
            <Select value={inst ?? ""} onValueChange={(v) => setInst(v ? String(v) : null)}>
              <SelectTrigger className="w-full" aria-labelledby="site-inst"><SelectValue>{(v: string) => list.find((i) => i.id === v)?.name ?? "기관을 선택하세요"}</SelectValue></SelectTrigger>
              <SelectContent>{list.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}{i.country ? ` · ${i.country}` : ""}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="space-y-1"><label htmlFor="site-num" className="text-sm font-medium">기관 번호</label>
            <Input id="site-num" value={num} maxLength={40} onChange={(e) => setNum(e.target.value)} placeholder="예: 03" />
            {taken ? <p className="text-xs text-status-warning">이 프로젝트에 같은 번호의 기관이 이미 있습니다.</p> : null}</div>
          {inst && num.trim() ? <ChangeSummary rows={[["프로젝트", o.project.name], ["기관", `${num.trim()} ${name}`]]} /> : null}
          {create.isError ? <ErrorMessage error={create.error} /> : null}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button disabled={!inst || !num.trim() || create.isPending} onClick={() => create.mutate({ institutionId: inst!, siteNumber: num.trim() }, { onSuccess: () => { setOpen(false); reset(); } })}>추가</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The caller's own access in this project, in the separate kinds the server records. */
function MyAccess({ o }: { o: ProjectOverview }) {
  const { me } = useOrg();
  const mine = (o.team ?? []).find((t) => t.user_id === me.user?.id);
  const sites = o.sites.filter((s) => s.assigned?.includes(me.user?.id ?? "")).map(siteName);
  return (
    <section aria-labelledby="my-access" className="space-y-2 rounded-md border px-4 py-3">
      <h2 id="my-access" className="flex items-center gap-1.5 text-sm font-semibold"><KeyRound aria-hidden className="size-4" />이 프로젝트에서 내 권한</h2>
      <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
        <dt className="text-muted-foreground">프로젝트 역할</dt><dd>{ROLE[o.me.role] ?? o.me.role}</dd>
        <dt className="text-muted-foreground">역할에 따른 권한</dt>
        <dd className="flex flex-wrap gap-1">{o.me.actions.map((a) => <span key={a} className="rounded-sm border px-1.5 py-px text-xs" title={a}>{PROJECT_ACTION[a] ?? a}</span>)}</dd>
        <dt className="text-muted-foreground">배정 기관</dt><dd>{sites.length ? sites.join(", ") : "없음"}</dd>
        {o.project.blinded ? <>
          <dt className="text-muted-foreground">{TERMS.unblinded} 접근</dt><dd>{o.me.unblinded ? "있음 (권한자가 부여)" : "없음"}</dd>
          <dt className="text-muted-foreground">{TERMS.unblinded} 권한자</dt><dd className="flex items-center gap-1">{o.me.unblindingAuthority ? <><ShieldCheck aria-hidden className="size-4" />예 (조직 Owner가 위임)</> : "아니요"}</dd>
        </> : null}
      </dl>
      {mine ? null : <Notice tone="warning">팀 목록에서 내 항목을 찾을 수 없습니다. 새로 고친 뒤 다시 확인하세요.</Notice>}
    </section>
  );
}
