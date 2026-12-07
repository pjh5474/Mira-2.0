// Shared pieces of the administration screens: the permission gate (navigation already hides what the server does not grant; a direct
// address still gets an explanation, and the server refuses anyway), the separation notice, and name lookups that never invent a name.
import type { ReactNode } from "react";
import { useOrg } from "@/app/org";
import { PageHeader } from "@/components/page";
import { Notice } from "@/components/status";
import { useOrgMembers } from "./data";

export function AdminPage({ title, meta, actions, permission, children }: { title: string; meta?: ReactNode; actions?: ReactNode; permission?: string; children: ReactNode }) {
  const { orgCan, workspace } = useOrg();
  const allowed = !permission || orgCan(permission);
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: permission ? "관리" : "자료" }, { label: title }]} title={title} meta={meta} actions={allowed ? actions : undefined} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-4 md:px-6">
          {!workspace ? null : allowed ? children : (
            <Notice tone="info" title="이 화면을 볼 권한이 없습니다.">조직 관리 화면은 서버가 해당 권한(Owner 또는 Admin)을 부여한 경우에만 열립니다.</Notice>
          )}
        </div>
      </div>
    </div>
  );
}

/** Organization administration is not clinical access (CV-01, PF-01). */
export const SeparationNote = () => (
  <p className="text-xs text-muted-foreground">
    조직 관리 권한(Owner, Admin)은 프로젝트 문서, 다른 구성원의 대화, 비눈가림 자료에 접근하는 권한이 아닙니다. 프로젝트 자료는 프로젝트 구성원으로 추가된 경우에만 볼 수 있습니다.
  </p>
);

/**
 * Names for user and project identifiers, from records the caller can already read: the organization member list and the caller's own
 * projects. An identifier without a readable name is shown as the identifier.
 */
export function useNames() {
  const { workspace, me } = useOrg();
  const members = useOrgMembers();
  const users = new Map((members.data?.members ?? []).map((m) => [m.user_id, m.email]));
  const projects = new Map((workspace?.projects ?? []).map((p) => [p.id, p.name]));
  return {
    user: (id?: string | null) => !id ? "—" : id === "platform" ? "플랫폼 운영자" : id === me.user?.id ? `${users.get(id) ?? id} (나)` : users.get(id) ?? id,
    project: (id?: string | null) => (id ? projects.get(id) : undefined),
    knownUser: (id: string) => users.has(id),
    loading: members.isPending
  };
}
