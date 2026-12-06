// 전체 프로젝트 (Stage B D1): the projects the user is a member of, from the workspace response. Owner and Admin without project membership
// see none: organization administration does not grant clinical access.
import { Link } from "react-router";
import { useOrg } from "@/app/org";
import { PageHeader, legacyHref } from "@/components/page";
import { EmptyState, Loading, StatusBadge } from "@/components/status";
import { ROLE, TERMS } from "@/lib/presentation";

export function ProjectsPage() {
  const { workspace, orgCan } = useOrg();
  const projects = workspace?.projects ?? [];
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="전체 프로젝트" meta={<span>내가 구성원으로 참여하는 프로젝트입니다.</span>} />
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {!workspace ? <Loading /> : !projects.length ? (
          <EmptyState title="참여 중인 프로젝트가 없습니다.">
            {orgCan("org.members") ? "조직 관리 권한은 프로젝트의 임상 정보 접근 권한을 포함하지 않습니다. 프로젝트 구성원으로 추가되면 이곳에 표시됩니다." : "프로젝트 구성원으로 추가되면 이곳에 표시됩니다."}
          </EmptyState>
        ) : (
          <table className="w-full max-w-5xl text-left">
            <thead className="text-xs text-muted-foreground"><tr className="border-b">
              <th className="h-row pr-3 font-normal">프로젝트</th><th className="h-row pr-3 font-normal">Protocol</th><th className="h-row pr-3 font-normal">내 역할</th><th className="h-row pr-3 font-normal">접근 조건</th><th className="h-row font-normal"><span className="sr-only">이동</span></th>
            </tr></thead>
            <tbody>{projects.map((p) => (
              <tr key={p.id} className="border-b hover:bg-accent/60">
                <td className="h-row py-1.5 pr-3 font-medium"><a className="hover:underline" href={legacyHref(`/p/${p.id}/overview`)}>{p.name}</a></td>
                <td className="h-row py-1.5 pr-3 text-muted-foreground">{p.protocol ?? "—"}</td>
                <td className="h-row py-1.5 pr-3">{ROLE[p.role] ?? p.role}</td>
                <td className="h-row py-1.5 pr-3"><span className="flex flex-wrap gap-1">
                  {p.blinded ? <StatusBadge value={{ label: `${TERMS.blinded} 프로젝트`, tone: "neutral" }} /> : null}
                  {p.restrict_by_site ? <StatusBadge value={{ label: "기관별 접근 제한", tone: "neutral" }} /> : null}
                  {!p.blinded && !p.restrict_by_site ? <span className="text-muted-foreground">—</span> : null}
                </span></td>
                <td className="h-row py-1.5 text-right whitespace-nowrap">
                  {p.actions?.includes("assistant.use") ? <Link className="text-primary hover:underline" to={`/p/${p.id}/conversations`}>대화</Link> : null}
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
