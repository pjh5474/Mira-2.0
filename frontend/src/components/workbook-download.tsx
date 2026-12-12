// Project Workbook downloads (deterministic exports from the server: only what the user may read; no model). One button per list page
// (that page's sheet as CSV) and the whole workbook (XLSX) from the project overview.
// The file is fetched first and saved only when the server returned it: an error (e.g. 413 "too large, narrow it") is shown, never saved
// as a spreadsheet.
import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { orgPath } from "@/lib/api";
import { useOrg } from "@/app/org";
import { Button } from "@/components/ui/button";

export type WorkbookSheet = "contacts" | "issues" | "actions" | "decisions" | "visits" | "milestones" | "qa";
export const workbookHref = (orgId: string, projectId: string, sheet?: WorkbookSheet) =>
  "/api/app/" + orgPath(orgId, `projects/${encodeURIComponent(projectId)}/workbook${sheet ? `?format=csv&sheet=${sheet}` : ""}`);

const fileName = (disposition: string | null, fallback: string) => {
  const m = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? "");
  try { return m ? decodeURIComponent(m[1]!) : fallback; } catch { return fallback; }
};

export function ExportButton({ projectId, sheet, label }: { projectId: string; sheet?: WorkbookSheet; label?: string }) {
  const { orgId } = useOrg();
  const href = workbookHref(orgId, projectId, sheet);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const download = async () => {
    setBusy(true); setError(null);
    try {
      const r = await fetch(href, { credentials: "same-origin", cache: "no-store", headers: { "x-mira-app": "1" } });
      if (!r.ok) {
        const body = (await r.json().catch(() => ({}))) as { error?: string };
        setError(r.status === 413 && body.error ? body.error : r.status === 404 ? "내보낼 수 없습니다 (권한 또는 프로젝트를 확인하세요)." : `내보내기에 실패했습니다 (${r.status}). 다시 시도하세요.`);
        return;
      }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = fileName(r.headers.get("content-disposition"), sheet ? `${sheet}.csv` : "workbook.xlsx");
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setError("내보내기에 실패했습니다. 네트워크를 확인하고 다시 시도하세요.");
    } finally { setBusy(false); }
  };
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void download()} data-export-href={href}
        title={sheet ? "이 목록을 CSV로 내려받습니다 (내가 볼 수 있는 승인된 항목 전체)." : "연락 기록·이슈·조치·결정·방문·마일스톤·Q&A를 한 파일(XLSX)로 내려받습니다."}>
        {busy ? <Loader2 className="animate-spin" /> : <Download />}{label ?? (sheet ? "CSV" : "프로젝트 워크북")}
      </Button>
      {error ? <span role="alert" className="max-w-72 text-right text-xs text-status-danger">{error}</span> : null}
    </span>
  );
}
