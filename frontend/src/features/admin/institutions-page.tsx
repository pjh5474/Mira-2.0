// 기관 목록: the public institution directory (GET institutions), readable by every signed-in user. Project sites are created from it on the
// project's 팀·기관 page; organization-private notes and project records are not part of it.
import { useState } from "react";
import { Search } from "lucide-react";
import { EmptyState, ErrorMessage, Loading } from "@/components/status";
import { Input } from "@/components/ui/input";
import { AdminPage } from "./common";
import { useInstitutions } from "./data";

export function InstitutionsPage() {
  const q = useInstitutions();
  const [query, setQuery] = useState("");
  const list = (q.isError ? undefined : q.data) ?? [];
  const shown = list.filter((i) => !query.trim() || `${i.name} ${i.country ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <AdminPage title="기관 목록" meta={<span>공개 기관 정보 · 조직 내부 메모나 프로젝트 기록은 포함되지 않습니다</span>}>
      {q.isError ? <ErrorMessage error={q.error} /> : !q.data ? <Loading what="기관 목록을 불러오는 중" /> : !list.length ? <EmptyState title="등록된 기관이 없습니다." /> : (
        <>
          <div className="relative w-full sm:w-64">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="기관 이름 또는 국가" aria-label="기관 검색" className="h-8 pl-8" />
          </div>
          {!shown.length ? <EmptyState title="조건에 맞는 기관이 없습니다." /> : (
            <table className="w-full max-w-3xl text-left">
              <caption className="sr-only">기관 목록</caption>
              <thead className="text-xs text-muted-foreground"><tr className="border-b"><th className="h-row pr-3 font-normal">기관</th><th className="h-row w-24 font-normal">국가</th></tr></thead>
              <tbody>{shown.map((i) => (
                <tr key={i.id} className="border-b"><td className="h-row py-1.5 pr-3 font-medium">{i.name}</td><td className="h-row py-1.5 text-muted-foreground">{i.country || "—"}</td></tr>
              ))}</tbody>
            </table>
          )}
          <p className="text-xs text-muted-foreground">프로젝트의 기관(Study Site)은 각 프로젝트의 팀·기관 화면에서 이 목록의 기관으로 추가합니다.</p>
        </>
      )}
    </AdminPage>
  );
}
