// 구성원 (organization administration, org.members): members with their organization role and status, removal and restoration, open
// invitations with revocation, new invitations, and project creation with its initial PM (project.create). The server keeps its rules:
// an Admin cannot change an Owner or revoke an Owner invitation, nobody changes their own status, the last active Owner and a project's
// only PM cannot be removed, and restoration restores organization membership only.
import { useState } from "react";
import { FolderPlus, Search, UserPlus } from "lucide-react";
import type { OrgMembers, OrgRole } from "@/lib/contracts";
import { ApiError } from "@/lib/api";
import { ORG_ROLE, dateTime, shortDate } from "@/lib/presentation";
import { useOrg } from "@/app/org";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge } from "@/components/status";
import { ChangeSummary, Confirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AdminPage, SeparationNote } from "./common";
import { useCreateProject, useInvite, useOrgMembers, useRevokeInvitation, useSetMemberStatus } from "./data";

type Member = OrgMembers["members"][number];
type StatusFilter = "active" | "removed" | "all";

export function MembersPage() {
  const { orgCan } = useOrg();
  const q = useOrgMembers(orgCan("org.members"));
  const [done, setDone] = useState<string | null>(null);
  return (
    <AdminPage title="구성원" permission="org.members" meta={<span>조직 구성원, 초대, 프로젝트 만들기</span>}
      actions={<>{orgCan("project.create") && q.data ? <CreateProject members={q.data.members} onDone={setDone} /> : null}<Invite onDone={setDone} /></>}>
      <SeparationNote />
      {done ? <Notice tone="success">{done}</Notice> : null}
      {q.isError ? <ErrorMessage error={q.error} /> : !q.data ? <Loading what="구성원을 불러오는 중" /> : (
        <>
          <MemberList members={q.data.members} />
          <Invitations invitations={q.data.invitations} />
        </>
      )}
    </AdminPage>
  );
}

function MemberList({ members }: { members: Member[] }) {
  const { me, workspace } = useOrg();
  const myRole = me.organizations.find((o) => o.id === workspace?.org?.id)?.orgRole;
  const [status, setStatus] = useState<StatusFilter>("active");
  const [query, setQuery] = useState("");
  const set = useSetMemberStatus();
  const [target, setTarget] = useState<string | null>(null);
  const removed = members.filter((m) => m.status === "removed").length;
  const shown = members.filter((m) => (status === "all" || (m.status ?? "active") === status)
    && (!query.trim() || `${m.email} ${m.name ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())));
  const projectNames = (reason?: string) => (reason ?? "").split(/,\s*/).filter(Boolean)
    .map((id) => workspace?.projects.find((p) => p.id === id)?.name ?? id).join(", ");
  return (
    <section aria-labelledby="org-members" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="org-members" className="mr-auto text-sm font-semibold">구성원 <span className="font-normal text-muted-foreground">{members.length - removed}명 활성</span></h2>
        <Select value={status} onValueChange={(v) => setStatus((v as StatusFilter) ?? "active")}>
          <SelectTrigger size="sm" className="w-auto min-w-28" aria-label="상태"><SelectValue>{(v: string) => ({ active: "활성", removed: `제외됨 (${removed})`, all: "전체" } as Record<string, string>)[v]}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="active">활성</SelectItem><SelectItem value="removed">제외됨 ({removed})</SelectItem><SelectItem value="all">전체</SelectItem></SelectContent>
        </Select>
        <div className="relative w-full sm:w-56">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="이메일 또는 이름" aria-label="구성원 검색" className="h-8 pl-8" />
        </div>
      </div>
      {set.isError ? (
        <ErrorMessage error={set.error} className="mb-2" />
      ) : null}
      {set.isError && set.error instanceof ApiError && set.error.reason && /^p-/.test(set.error.reason)
        ? <p className="text-xs text-muted-foreground">해당 프로젝트: {projectNames(set.error.reason)}</p> : null}
      {!shown.length ? <EmptyState title={status === "removed" ? "제외된 구성원이 없습니다." : "조건에 맞는 구성원이 없습니다."} /> : (
        <table className="w-full table-fixed text-left">
          <caption className="sr-only">조직 구성원</caption>
          <thead className="hidden text-xs text-muted-foreground md:table-header-group"><tr className="border-b">
            <th className="h-row pr-3 font-normal">구성원</th><th className="h-row w-28 pr-3 font-normal">조직 역할</th><th className="h-row w-24 pr-3 font-normal">상태</th>
            <th className="h-row w-36 font-normal"><span className="sr-only">동작</span></th>
          </tr></thead>
          <tbody>{shown.map((m) => {
            const self = m.user_id === me.user?.id;
            const ownerByAdmin = m.org_role === "owner" && myRole !== "owner";
            const isRemoved = m.status === "removed";
            return (
              <tr key={m.user_id} className="border-b align-top hover:bg-accent/60" data-member={m.email}>
                <td className="py-2 pr-3">
                  <p className="font-medium break-words">{m.email}{self ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(나)</span> : null}</p>
                  {m.name ? <p className="text-xs text-muted-foreground">{m.name}</p> : null}
                  <p className="mt-0.5 text-xs text-muted-foreground md:hidden">{ORG_ROLE[m.org_role ?? ""] ?? m.org_role} · {isRemoved ? "제외됨" : "활성"}</p>
                </td>
                <td className="hidden py-2 pr-3 md:table-cell">{ORG_ROLE[m.org_role ?? ""] ?? m.org_role ?? "—"}</td>
                <td className="hidden py-2 pr-3 md:table-cell"><StatusBadge value={isRemoved ? { label: "제외됨", tone: "neutral" } : { label: "활성", tone: "success" }} /></td>
                <td className="py-1.5 text-right">
                  {self ? <span className="text-xs text-muted-foreground">본인은 변경할 수 없음</span>
                    : ownerByAdmin ? <span className="text-xs text-muted-foreground">Owner만 변경 가능</span>
                    : isRemoved ? (
                      <Confirm trigger="복원" variant="outline" label={`${m.email} 복원`} disabled={set.isPending && target === m.user_id}
                        title="구성원을 조직에 복원할까요?" confirm="복원"
                        description="조직 구성원 자격만 복원됩니다. 이전의 프로젝트 역할, 기관 배정, 비눈가림 접근은 돌아오지 않으며, 각 프로젝트의 권한자가 다시 부여해야 합니다."
                        details={<ChangeSummary rows={[["구성원", m.email], ["조직 역할", ORG_ROLE[m.org_role ?? ""] ?? m.org_role], ["변경", "제외됨 → 활성"]]} />}
                        onConfirm={() => { setTarget(m.user_id); set.mutate({ userId: m.user_id, status: "active" }); }} />
                    ) : (
                      <Confirm trigger="조직에서 제외" destructive label={`${m.email} 조직에서 제외`} disabled={set.isPending && target === m.user_id}
                        title="구성원을 조직에서 제외할까요?" confirm="제외"
                        description="삭제가 아닙니다. 기록은 남고 나중에 복원할 수 있습니다."
                        details={<>
                          <ChangeSummary rows={[["구성원", m.email], ["조직 역할", ORG_ROLE[m.org_role ?? ""] ?? m.org_role], ["변경", "활성 → 제외됨"]]} />
                          <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
                            <li>모든 프로젝트 역할과 기관 배정이 끝나고, 이 구성원의 열린 대화는 잠깁니다.</li>
                            <li>이 구성원이 유일한 PM인 프로젝트가 있거나 마지막 활성 Owner이면 서버가 거부합니다.</li>
                            <li>복원해도 프로젝트 역할, 기관 배정, 비눈가림 접근은 돌아오지 않습니다.</li>
                          </ul>
                        </>}
                        onConfirm={() => { setTarget(m.user_id); set.mutate({ userId: m.user_id, status: "removed" }); }} />
                    )}
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
    </section>
  );
}

function Invitations({ invitations }: { invitations: OrgMembers["invitations"] }) {
  const { me, workspace } = useOrg();
  const myRole = me.organizations.find((o) => o.id === workspace?.org?.id)?.orgRole;
  const revoke = useRevokeInvitation();
  return (
    <section aria-labelledby="org-invitations" className="space-y-2 pt-2">
      <h2 id="org-invitations" className="text-sm font-semibold">대기 중인 초대 <span className="font-normal text-muted-foreground">{invitations.length}건</span></h2>
      <p className="text-xs text-muted-foreground">초대받은 사람이 같은 이메일로 로그인해 수락하면 구성원이 됩니다. 만료되었거나 수락·취소된 초대는 표시되지 않습니다.</p>
      {revoke.isError ? <ErrorMessage error={revoke.error} /> : null}
      {!invitations.length ? <EmptyState title="대기 중인 초대가 없습니다." /> : (
        <table className="w-full table-fixed text-left">
          <caption className="sr-only">대기 중인 초대</caption>
          <thead className="hidden text-xs text-muted-foreground md:table-header-group"><tr className="border-b">
            <th className="h-row pr-3 font-normal">이메일</th><th className="h-row w-28 pr-3 font-normal">조직 역할</th><th className="h-row w-28 pr-3 font-normal">초대일</th>
            <th className="h-row w-28 pr-3 font-normal">만료</th><th className="h-row w-32 font-normal"><span className="sr-only">동작</span></th>
          </tr></thead>
          <tbody>{invitations.map((i) => (
            <tr key={i.id} className="border-b align-top" data-invitation={i.email}>
              <td className="py-2 pr-3"><p className="font-medium break-words">{i.email}</p>
                <p className="mt-0.5 text-xs text-muted-foreground md:hidden">{ORG_ROLE[i.org_role] ?? i.org_role} · 만료 {shortDate(i.expires_at)}</p></td>
              <td className="hidden py-2 pr-3 md:table-cell">{ORG_ROLE[i.org_role] ?? i.org_role}</td>
              <td className="hidden py-2 pr-3 text-muted-foreground md:table-cell" title={dateTime(i.created_at)}>{shortDate(i.created_at)}</td>
              <td className="hidden py-2 pr-3 text-muted-foreground md:table-cell" title={dateTime(i.expires_at)}>{shortDate(i.expires_at)}</td>
              <td className="py-1.5 text-right">
                {i.org_role === "owner" && myRole !== "owner" ? <span className="text-xs text-muted-foreground">Owner만 취소 가능</span> : (
                  <Confirm trigger="초대 취소" destructive label={`${i.email} 초대 취소`} disabled={revoke.isPending} title="초대를 취소할까요?" confirm="초대 취소"
                    description="취소한 초대로는 가입할 수 없습니다. 필요하면 다시 초대할 수 있습니다."
                    details={<ChangeSummary rows={[["이메일", i.email], ["조직 역할", ORG_ROLE[i.org_role] ?? i.org_role]]} />}
                    onConfirm={() => revoke.mutate(i.id)} />
                )}
              </td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </section>
  );
}

/** 구성원 초대: Member or Admin (the roles the existing page offers); Member, the least privilege, is preselected. */
function Invite({ onDone }: { onDone: (s: string) => void }) {
  const invite = useInvite();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("member");
  const reset = () => { setEmail(""); setRole("member"); invite.reset(); };
  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger render={<Button size="sm" />}><UserPlus />구성원 초대</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>구성원 초대</DialogTitle>
          <DialogDescription>이 이메일로 로그인한 사람만 초대를 수락할 수 있습니다. 조직 역할은 조직 관리 권한이며, 프로젝트 접근은 각 프로젝트에서 따로 부여합니다.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><label htmlFor="inv-email" className="text-sm font-medium">이메일</label>
            <Input id="inv-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="off" /></div>
          <div className="space-y-1"><span id="inv-role" className="text-sm font-medium">조직 역할</span>
            <Select value={role} onValueChange={(v) => setRole(v === "admin" ? "admin" : "member")}>
              <SelectTrigger className="w-full" aria-labelledby="inv-role"><SelectValue>{(v: string) => ORG_ROLE[v]}</SelectValue></SelectTrigger>
              <SelectContent><SelectItem value="member">Member — 조직 관리 권한 없음</SelectItem><SelectItem value="admin">Admin — 구성원·사용량·감사 기록·회사 지식 관리</SelectItem></SelectContent>
            </Select></div>
          {invite.isError ? <ErrorMessage error={invite.error} /> : null}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button disabled={!email.trim() || invite.isPending} onClick={() => invite.mutate({ email: email.trim(), orgRole: role }, {
            onSuccess: (r) => { onDone(`${r.email}에게 ${ORG_ROLE[role]} 초대를 보냈습니다 (만료 ${dateTime(r.expiresAt)}).`); setOpen(false); reset(); }
          })}>{invite.isPending ? "초대 중…" : "초대"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** 프로젝트 만들기 (project.create): the PM must be chosen explicitly; nothing is preselected. */
function CreateProject({ members, onDone }: { members: Member[]; onDone: (s: string) => void }) {
  const { me } = useOrg();
  const create = useCreateProject();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [protocol, setProtocol] = useState("");
  const [pm, setPm] = useState<string | null>(null);
  const [blinded, setBlinded] = useState(false);
  const [restrict, setRestrict] = useState(false);
  const active = members.filter((m) => (m.status ?? "active") === "active");
  const pmEmail = active.find((m) => m.user_id === pm)?.email;
  const reset = () => { setName(""); setProtocol(""); setPm(null); setBlinded(false); setRestrict(false); create.reset(); };
  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger render={<Button size="sm" variant="outline" />}><FolderPlus />프로젝트 만들기</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>프로젝트 만들기</DialogTitle>
          <DialogDescription>지정한 PM만 프로젝트 구성원이 됩니다. 만드는 사람은 자신을 PM으로 고르지 않는 한 프로젝트 자료에 접근하지 않습니다. 팀과 기관은 PM이 구성합니다.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
            <div className="space-y-1"><label htmlFor="pj-name" className="text-sm font-medium">프로젝트 이름</label>
              <Input id="pj-name" value={name} maxLength={160} onChange={(e) => setName(e.target.value)} placeholder="예: SYN-303 Phase III (synthetic)" /></div>
            <div className="space-y-1"><label htmlFor="pj-protocol" className="text-sm font-medium">Protocol <span className="font-normal text-muted-foreground">(선택)</span></label>
              <Input id="pj-protocol" value={protocol} maxLength={80} onChange={(e) => setProtocol(e.target.value)} /></div>
          </div>
          <div className="space-y-1"><span id="pj-pm" className="text-sm font-medium">PM</span>
            <Select value={pm ?? ""} onValueChange={(v) => setPm(v ? String(v) : null)}>
              <SelectTrigger className="w-full" aria-labelledby="pj-pm"><SelectValue>{(v: string) => active.find((m) => m.user_id === v)?.email ?? "PM을 선택하세요"}</SelectValue></SelectTrigger>
              <SelectContent>{active.map((m) => <SelectItem key={m.user_id} value={m.user_id}>{m.email}{m.user_id === me.user?.id ? " (나)" : ""}</SelectItem>)}</SelectContent>
            </Select></div>
          <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={blinded} onCheckedChange={(v) => setBlinded(!!v)} />
            <span>눈가림 연구 <span className="text-muted-foreground">— 비눈가림 전용 자료는 위임된 권한자가 접근을 부여한 구성원만 봅니다.</span></span></label>
          <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={restrict} onCheckedChange={(v) => setRestrict(!!v)} />
            <span>기관별 접근 제한 <span className="text-muted-foreground">— CRA, Contributor, Viewer는 배정된 기관의 기관 자료만 봅니다.</span></span></label>
          {name.trim() && pm ? <ChangeSummary rows={[["프로젝트", name.trim()], ["PM", pmEmail], ["조건", [blinded && "눈가림", restrict && "기관별 접근 제한"].filter(Boolean).join(", ") || "없음"]]} /> : null}
          {create.isError ? <ErrorMessage error={create.error} /> : null}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button disabled={!name.trim() || !pm || create.isPending} onClick={() => create.mutate({ name: name.trim(), protocol: protocol.trim(), pmUserId: pm!, blinded, restrictBySite: restrict }, {
            onSuccess: () => { onDone(`프로젝트 "${name.trim()}"을(를) 만들었습니다. PM: ${pmEmail}.${pm === me.user?.id ? "" : " 만든 사람은 이 프로젝트의 구성원이 아닙니다."}`); setOpen(false); reset(); }
          })}>{create.isPending ? "만드는 중…" : "만들기"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

