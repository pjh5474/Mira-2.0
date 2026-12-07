// 감사 기록 (org.audit): the organization's 200 newest audit events as the server shows them to an administrator: metadata only (time,
// actor, action, project, target), the target withheld (null) when the administrator may not see the referenced record. Wording comes from
// presentation.ts; the recorded action code and identifiers stay visible. Nothing is inferred: no actor, record or outcome is added.
import { useState } from "react";
import { Search } from "lucide-react";
import { auditAction, auditArea, dateTime } from "@/lib/presentation";
import { EmptyState, ErrorMessage, Loading } from "@/components/status";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminPage, useNames } from "./common";
import { useAudit } from "./data";

/** A target identifier with a readable name where the caller already has one (a member or one of their projects). */
function Target({ id, names }: { id: string | null; names: ReturnType<typeof useNames> }) {
  if (!id) return <span className="text-muted-foreground" title="대상이 없는 기록이거나, 대상 기록을 볼 권한이 없습니다.">—</span>;
  const label = id.startsWith("p-") ? names.project(id) : names.knownUser(id) ? names.user(id) : undefined;
  return <span className="break-all">{label ? <>{label} <span className="font-mono text-xs text-muted-foreground">{id}</span></> : <span className="font-mono text-xs">{id}</span>}</span>;
}

export function AuditPage() {
  const q = useAudit();
  const names = useNames();
  const [area, setArea] = useState("all");
  const [query, setQuery] = useState("");
  const events = q.isError ? undefined : q.data;
  const areas = [...new Set((events ?? []).map((e) => auditArea(e.action)))];
  const shown = (events ?? []).filter((e) => (area === "all" || auditArea(e.action) === area) && (!query.trim() ||
    [e.action, auditAction(e.action), names.user(e.actor), e.target ?? "", e.project_id ?? "", names.project(e.project_id) ?? ""].join(" ").toLowerCase().includes(query.trim().toLowerCase())));
  return (
    <AdminPage title="감사 기록" permission="org.audit" meta={<span>조직의 최근 감사 기록 (최대 200건) · 내용이 아닌 기록 정보만</span>}>
      <p className="text-xs text-muted-foreground">
        누가 언제 무엇을 했는지의 기록입니다. 조직 관리자는 문서 내용이나 다른 구성원의 대화를 볼 수 없으므로, 볼 수 없는 기록을 가리키는 대상은 표시되지 않습니다(—). 기록은 수정하거나 삭제할 수 없습니다.
      </p>
      {q.isError ? <ErrorMessage error={q.error} /> : !events ? <Loading what="감사 기록을 불러오는 중" /> : !events.length ? <EmptyState title="감사 기록이 없습니다." /> : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={area} onValueChange={(v) => setArea(String(v ?? "all"))}>
              <SelectTrigger size="sm" className="w-auto min-w-36" aria-label="분류"><SelectValue>{(v: string) => v === "all" ? "모든 분류" : v}</SelectValue></SelectTrigger>
              <SelectContent><SelectItem value="all">모든 분류</SelectItem>{areas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
            </Select>
            <div className="relative ml-auto w-full sm:w-64">
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="동작, 행위자, 대상" aria-label="감사 기록 검색" className="h-8 pl-8" />
            </div>
          </div>
          {!shown.length ? <EmptyState title="조건에 맞는 기록이 없습니다." /> : (
            <table className="w-full table-fixed text-left text-sm">
              <caption className="sr-only">감사 기록</caption>
              <thead className="hidden text-xs text-muted-foreground md:table-header-group"><tr className="border-b">
                <th className="h-row w-40 pr-3 font-normal">시각</th><th className="h-row w-52 pr-3 font-normal">동작</th><th className="h-row w-52 pr-3 font-normal">행위자</th>
                <th className="h-row pr-3 font-normal">프로젝트 · 대상</th>
              </tr></thead>
              <tbody>{shown.map((e, i) => (
                <tr key={i} className="border-b align-top" data-audit={e.action}>
                  <td className="hidden py-1.5 pr-3 whitespace-nowrap text-muted-foreground md:table-cell">{dateTime(e.at)}</td>
                  <td className="py-1.5 pr-3">
                    <p className="font-medium">{auditAction(e.action)}</p>
                    <p className="font-mono text-xs text-muted-foreground">{e.action}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground md:hidden">{dateTime(e.at)} · {names.user(e.actor)}</p>
                  </td>
                  <td className="hidden py-1.5 pr-3 break-words md:table-cell">{names.user(e.actor)}</td>
                  <td className="hidden py-1.5 pr-3 md:table-cell">
                    {e.project_id ? <p className="text-xs"><span className="text-muted-foreground">프로젝트 </span>{names.project(e.project_id) ?? <span className="font-mono">{e.project_id}</span>}</p> : null}
                    <p className="text-xs"><span className="text-muted-foreground">대상 </span><Target id={e.target} names={names} /></p>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </>
      )}
    </AdminPage>
  );
}
