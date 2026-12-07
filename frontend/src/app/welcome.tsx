// Welcome gate (Increment 7): the full-page screen for a signed-in identity without an organization workspace, the React counterpart of the
// existing /app gate (src/product/app.js.txt gate / invitationsView, unchanged). No application shell. It shows the signed-in account, one
// card per open invitation (organization, organization role and what it does, validity) with acceptance (in progress, accepted, refused with
// retry), the no-invitation state with a refresh, sign-in and workspace errors with retry, and the Access logout link to change account.
// Only the existing routes: GET me and POST invitations/<org>/<invitation>/accept; the server decides email binding, single use, revocation
// and expiry. After acceptance the accepted organization is remembered and its workspace opens at the start page.
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Mail, RotateCw, ShieldCheck } from "lucide-react";
import type { Me } from "@/lib/contracts";
import { api, ApiError } from "@/lib/api";
import { ORG_ROLE } from "@/lib/presentation";
import { cn } from "@/lib/utils";
import { ErrorMessage } from "@/components/status";
import { Button } from "@/components/ui/button";

type Invitation = Me["invitations"][number];

/** What each organization role does, stated as the server's permissions grant it; never project access. */
const ROLE_NOTE: Record<string, string> = {
  owner: "구성원·초대, 프로젝트 생성, 사용량·감사 기록, 회사 지식을 관리하고 눈가림 프로젝트의 비눈가림 권한자를 지정합니다. 프로젝트 문서와 대화는 프로젝트 구성원으로 추가되어야 볼 수 있습니다.",
  admin: "구성원·초대, 프로젝트 생성, 사용량·감사 기록, 회사 지식을 관리합니다. 프로젝트 문서와 대화는 프로젝트 구성원으로 추가되어야 볼 수 있습니다.",
  member: "조직 관리 권한은 없습니다. 프로젝트 구성원으로 추가되면 그 프로젝트에서 받은 역할에 따라 일합니다."
};
const initial = (s?: string | null) => (String(s ?? "?").trim()[0] ?? "?").toUpperCase();
const validUntil = (t?: number | null) => t ? new Date(t).toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric" }) + "까지 유효" : null;

function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-svh items-start justify-center bg-muted/40 px-4 py-10 sm:items-center">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <span aria-hidden className="flex size-8 items-center justify-center rounded-md bg-primary text-sm text-primary-foreground">M</span>Mira
        </div>
        <div className="space-y-5 rounded-lg border bg-background p-6 shadow-sm">{children}</div>
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck aria-hidden className="size-4" />Cloudflare Access로 확인된 계정입니다 ·
          <a href="/cdn-cgi/access/logout" className="font-medium text-foreground underline-offset-2 hover:underline">다른 계정으로 로그인</a>
        </p>
      </div>
    </main>
  );
}

function Account({ email }: { email?: string | null }) {
  return (
    <div className="flex items-center gap-3 rounded-md border bg-muted/40 px-3 py-2">
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-medium">{initial(email)}</span>
      <div className="min-w-0"><p className="text-xs text-muted-foreground">로그인 계정</p><p className="truncate font-medium" data-account>{email ?? "이메일 정보 없음"}</p></div>
    </div>
  );
}

/** Accept refusals in the server's own terms: 404 = no longer open for this sign-in (expired, revoked, used or another email). */
function acceptProblem(e: unknown) {
  if (e instanceof ApiError && e.status === 404) return "이 초대는 더 이상 수락할 수 없습니다. 만료되었거나 취소되었거나 이미 사용되었을 수 있습니다. 새로 고쳐 현재 초대를 확인하세요.";
  if (e instanceof ApiError && /already a member/i.test(e.serverMessage)) return "이미 이 조직의 구성원입니다. 새로 고치면 업무 공간이 열립니다.";
  return null;
}

function InvitationCard({ i }: { i: Invitation }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const [error, setError] = useState<unknown>(null);
  const accept = async () => {
    setState("busy"); setError(null);
    try {
      await api(`invitations/${encodeURIComponent(i.orgId)}/${encodeURIComponent(i.invitationId)}/accept`, { method: "POST" });
      setState("done");
      // Open the accepted organization's workspace at the start page (a fresh load, as /app's boot(), so the remembered organization and
      // every query start from the new membership).
      localStorage.setItem("mira.org", i.orgId);
      setTimeout(() => window.location.assign(import.meta.env.BASE_URL), 650);
    } catch (e) { setError(e); setState("failed"); }
  };
  const problem = error ? acceptProblem(error) : null;
  return (
    <article className="space-y-3 rounded-md border p-4" data-invitation-card={i.orgName}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-sm font-semibold">{initial(i.orgName)}</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold break-words">{i.orgName ?? "조직"}</p>
          <p className="text-xs text-muted-foreground">조직 역할 <span className="font-medium text-foreground">{ORG_ROLE[i.orgRole] ?? i.orgRole}</span></p>
        </div>
      </div>
      {ROLE_NOTE[i.orgRole] ? <p className="text-sm text-muted-foreground">{ROLE_NOTE[i.orgRole]}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{validUntil(i.expiresAt) ?? ""}</span>
        <Button onClick={accept} disabled={state === "busy" || state === "done"} aria-label={`${i.orgName ?? "조직"} 초대 수락`}
          className={cn(state === "done" && "disabled:opacity-100")}>
          {state === "busy" ? <><Loader2 aria-hidden className="animate-spin" />수락하는 중…</>
            : state === "done" ? <><Check aria-hidden />수락 완료</>
            : state === "failed" ? <><RotateCw aria-hidden />다시 시도</> : "초대 수락"}
        </Button>
      </div>
      <div role="status" aria-live="polite">
        {state === "done" ? <p className="text-sm">초대를 수락했습니다. 업무 공간을 여는 중…</p>
          : problem ? <p className="rounded-md border border-status-danger-border bg-status-danger-subtle px-3 py-2 text-sm" data-accept-error>{problem}</p>
          : error ? <ErrorMessage error={error} /> : null}
      </div>
    </article>
  );
}

/** The gate. `error` is a sign-in (GET me) failure, `workspaceError` a failure to open the remembered organization's workspace. */
export function Welcome({ me, loading, error, workspaceError }: { me?: Me; loading?: boolean; error?: unknown; workspaceError?: unknown }) {
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => { setRefreshing(true); await qc.invalidateQueries({ queryKey: ["me"] }); await qc.invalidateQueries({ queryKey: ["org"] }); setRefreshing(false); };
  const retry = <Button variant="outline" onClick={refresh} disabled={refreshing}><RotateCw aria-hidden className={cn(refreshing && "animate-spin")} />{refreshing ? "확인하는 중…" : "다시 시도"}</Button>;
  if (loading) return <Frame><p className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 aria-hidden className="size-4 animate-spin" />로그인 정보를 확인하는 중…</p></Frame>;
  if (error || !me) return (
    <Frame>
      <h1 className="text-xl font-semibold">로그인 정보를 확인할 수 없습니다</h1>
      {error ? <ErrorMessage error={error} /> : null}
      <div>{retry}</div>
    </Frame>
  );
  const invitations = me.invitations ?? [];
  const email = me.email ?? me.user?.email;
  if (invitations.length) return (
    <Frame>
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">초대가 도착했습니다</h1>
        <p className="text-sm text-muted-foreground">{invitations.length === 1 ? "아래 조직에 참여하면 그 조직의 업무 공간이 열립니다." : "참여할 조직의 초대를 수락하세요."}</p>
      </div>
      <Account email={email} />
      {workspaceError ? <ErrorMessage error={workspaceError} /> : null}
      <div className="space-y-3">{invitations.map((i) => <InvitationCard key={i.invitationId} i={i} />)}</div>
      <p className="text-xs text-muted-foreground">조직에 참여해도 프로젝트 문서나 대화에 바로 접근하지는 않습니다. 프로젝트 자료는 프로젝트 구성원으로 추가된 뒤에 볼 수 있습니다.</p>
    </Frame>
  );
  if (workspaceError) return (
    <Frame>
      <h1 className="text-xl font-semibold">업무 공간을 열 수 없습니다</h1>
      <Account email={email} />
      <ErrorMessage error={workspaceError} />
      <div>{retry}</div>
    </Frame>
  );
  return (
    <Frame>
      <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-accent"><Mail className="size-5" /></span>
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">아직 받은 초대가 없습니다</h1>
        <p className="text-sm text-muted-foreground">Mira는 초대를 받은 조직에만 참여할 수 있습니다. 조직 관리자에게 아래 이메일로 초대를 요청하세요.</p>
      </div>
      <Account email={email} />
      <ol className="space-y-2 text-sm">
        {["관리자가 이 이메일로 초대를 보냅니다", "새로 고침을 누르면 초대가 표시됩니다", "초대를 수락하면 업무 공간이 열립니다"].map((t, n) => (
          <li key={t} className="flex items-center gap-2"><span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full border text-xs">{n + 1}</span>{t}</li>
        ))}
      </ol>
      <div><Button variant="outline" onClick={refresh} disabled={refreshing}><RotateCw aria-hidden className={cn(refreshing && "animate-spin")} />{refreshing ? "확인하는 중…" : "새로 고침"}</Button></div>
    </Frame>
  );
}
