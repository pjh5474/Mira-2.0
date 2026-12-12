// Project Workbook downloads (deterministic exports from the server: only what the user may read; no model). One button per list page
// (that page's sheet as CSV) and the whole workbook (XLSX) from the project overview.
// The file is fetched first and saved only when the server returned it: an error is shown, never saved as a spreadsheet. A list page passes
// its applied site and date filters; "범위" narrows any export by site and period, and an export over the limits (413) offers it directly.
import { useState } from "react";
import { Download, Loader2, SlidersHorizontal } from "lucide-react";
import { orgPath } from "@/lib/api";
import { useOrg } from "@/app/org";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useProjectOverview } from "@/features/documents/data";

export type WorkbookSheet = "contacts" | "issues" | "actions" | "decisions" | "visits" | "milestones" | "qa";
export type ExportScope = { siteIds?: string[]; from?: string | null; to?: string | null };
export const workbookHref = (orgId: string, projectId: string, sheet?: WorkbookSheet, scope: ExportScope = {}) => {
  const q = new URLSearchParams();
  if (sheet) { q.set("format", "csv"); q.set("sheet", sheet); }
  for (const s of scope.siteIds ?? []) q.append("site", s);
  if (scope.from) q.set("from", scope.from);
  if (scope.to) q.set("to", scope.to);
  const qs = q.toString();
  return "/api/app/" + orgPath(orgId, `projects/${encodeURIComponent(projectId)}/workbook${qs ? `?${qs}` : ""}`);
};

const fileName = (disposition: string | null, fallback: string) => {
  const m = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? "");
  try { return m ? decodeURIComponent(m[1]!) : fallback; } catch { return fallback; }
};
const scoped = (s: ExportScope) => !!(s.siteIds?.length || s.from || s.to);
const DATE_BASIS = "연락일·이슈 인지일·조치 기한·결정일·마일스톤 날짜·방문일·질문일";

export function ExportButton({ projectId, sheet, label, scope }: { projectId: string; sheet?: WorkbookSheet; label?: string; scope?: ExportScope }) {
  const { orgId } = useOrg();
  const sites = useProjectOverview(projectId).data?.sites ?? [];
  const pageScope: ExportScope = scope ?? {};
  const [busy, setBusy] = useState(false), [error, setError] = useState<{ text: string; tooLarge: boolean } | null>(null);
  const [open, setOpen] = useState(false), [draft, setDraft] = useState<ExportScope>(pageScope);
  const href = workbookHref(orgId, projectId, sheet, pageScope);
  const download = async (s: ExportScope) => {
    setBusy(true); setError(null);
    try {
      const r = await fetch(workbookHref(orgId, projectId, sheet, s), { credentials: "same-origin", cache: "no-store", headers: { "x-mira-app": "1" } });
      if (!r.ok) {
        const body = (await r.json().catch(() => ({}))) as { error?: string };
        setError({ tooLarge: r.status === 413, text: r.status === 413 && body.error ? body.error : r.status === 404 ? "내보낼 수 없습니다 (권한 또는 프로젝트를 확인하세요)." : `내보내기에 실패했습니다 (${r.status}). 다시 시도하세요.` });
        return false;
      }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = fileName(r.headers.get("content-disposition"), sheet ? `${sheet}.csv` : "workbook.xlsx");
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return true;
    } catch {
      setError({ tooLarge: false, text: "내보내기에 실패했습니다. 네트워크를 확인하고 다시 시도하세요." });
      return false;
    } finally { setBusy(false); }
  };
  const openScope = () => { setDraft(pageScope); setOpen(true); };
  const what = sheet ? "이 목록(CSV)" : "프로젝트 워크북(XLSX)";
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <span className="inline-flex gap-1">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void download(pageScope)} data-export-href={href}
          title={sheet ? `이 목록을 CSV로 내려받습니다 (내가 볼 수 있는 승인된 항목${scoped(pageScope) ? ", 화면의 기관·기간 필터 적용" : " 전체"}).` : "연락 기록·이슈·조치·결정·방문·마일스톤·Q&A를 한 파일(XLSX)로 내려받습니다."}>
          {busy ? <Loader2 className="animate-spin" /> : <Download />}{label ?? (sheet ? "CSV" : "프로젝트 워크북")}{scoped(pageScope) ? " (필터 적용)" : ""}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={openScope} aria-label={`${what} 범위 지정`} title="기관과 기간을 정해 내려받습니다."><SlidersHorizontal />범위</Button>
      </span>
      {error && !open ? (
        <span role="alert" className="flex max-w-80 flex-col items-end gap-1 text-right text-xs text-status-danger">
          {error.text}
          {error.tooLarge ? <Button size="xs" variant="outline" onClick={openScope}>범위 좁혀 다시 받기</Button> : null}
        </span>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{what} 범위</DialogTitle>
            <DialogDescription>기관과 기간으로 좁혀 내려받습니다. 비우면 내가 볼 수 있는 전체입니다. 기간은 각 항목의 기준일({DATE_BASIS})에 적용되며, 기준일이 없는 항목은 기간을 정하면 빠집니다.</DialogDescription></DialogHeader>
          <div className="space-y-3 text-sm">
            {sites.length ? (
              <fieldset className="space-y-1"><legend className="font-medium">기관 <span className="font-normal text-muted-foreground">(프로젝트 공통 기록은 함께 포함)</span></legend>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">{sites.map((s) => (
                  <label key={s.id} className="flex items-center gap-1"><input type="checkbox" checked={draft.siteIds?.includes(s.id) ?? false}
                    onChange={(e) => setDraft((d) => ({ ...d, siteIds: e.target.checked ? [...(d.siteIds ?? []), s.id] : (d.siteIds ?? []).filter((x) => x !== s.id) }))} />{s.site_number} {s.institution_name}</label>
                ))}</div></fieldset>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-xs">시작 <Input type="date" aria-label="시작일" className="h-8 w-40" value={draft.from ?? ""} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value || null }))} /></label>
              <label className="flex items-center gap-1 text-xs">끝 <Input type="date" aria-label="종료일" className="h-8 w-40" value={draft.to ?? ""} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value || null }))} /></label>
            </div>
            {error && open ? <p role="alert" className="text-xs text-status-danger">{error.text}</p> : null}
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
            <Button disabled={busy || (!!draft.from && !!draft.to && draft.from > draft.to)} onClick={() => void download(draft).then((ok) => { if (ok) setOpen(false); })}>
              {busy ? <Loader2 className="animate-spin" /> : <Download />}내려받기</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </span>
  );
}
