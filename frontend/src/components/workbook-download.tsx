// Project Workbook downloads (deterministic exports from the server: only what the user may read; no model). One button per list page
// (that page's sheet as CSV) and the whole workbook (XLSX) from the project overview.
import { Download } from "lucide-react";
import { orgPath } from "@/lib/api";
import { useOrg } from "@/app/org";
import { Button } from "@/components/ui/button";

export type WorkbookSheet = "contacts" | "issues" | "actions" | "decisions" | "visits" | "milestones" | "qa";
export const workbookHref = (orgId: string, projectId: string, sheet?: WorkbookSheet) =>
  "/api/app/" + orgPath(orgId, `projects/${encodeURIComponent(projectId)}/workbook${sheet ? `?format=csv&sheet=${sheet}` : ""}`);

export function ExportButton({ projectId, sheet, label }: { projectId: string; sheet?: WorkbookSheet; label?: string }) {
  const { orgId } = useOrg();
  return (
    <Button size="sm" variant="outline" nativeButton={false} render={<a href={workbookHref(orgId, projectId, sheet)} download />}
      title={sheet ? "이 목록을 CSV로 내려받습니다 (내가 볼 수 있는 승인된 항목 전체)." : "연락 기록·이슈·조치·결정·방문·마일스톤·Q&A를 한 파일(XLSX)로 내려받습니다."}>
      <Download />{label ?? (sheet ? "CSV" : "프로젝트 워크북")}
    </Button>
  );
}
