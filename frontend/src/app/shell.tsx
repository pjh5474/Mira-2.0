// Stage A application shell: a minimal, provisional layout to verify routing, organization context and navigation. NOT the redesigned
// information architecture (Stage B decides that with the owner). Every link into the product goes to the existing /app page for now.
import { NavLink, Outlet } from "react-router";
import { useOrg } from "./org";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const nav = ({ isActive }: { isActive: boolean }) => cn("block rounded-md px-2 py-1.5 text-sm", isActive ? "bg-sidebar-accent font-medium" : "hover:bg-sidebar-accent/60");

export function Shell() {
  const { me, orgId, workspace, switchOrg } = useOrg();
  const orgs = me.organizations;
  return (
    <div className="grid min-h-svh grid-cols-1 md:grid-cols-[15rem_1fr]">
      <aside className="border-b border-sidebar-border bg-sidebar p-3 md:border-r md:border-b-0">
        <div className="px-2 text-lg font-semibold">Mira</div>
        <div className="px-2 pb-2 text-xs text-muted-foreground break-all">{me.user?.email}</div>
        {orgs.length > 1 ? (
          <Select value={orgId} onValueChange={(v) => v && switchOrg(String(v))} items={orgs.map((o) => ({ value: o.id, label: o.name }))}>
            <SelectTrigger aria-label="조직" className="mb-2 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{orgs.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
          </Select>
        ) : <div className="px-2 pb-2 text-xs text-muted-foreground">{workspace?.org?.name}</div>}
        <nav aria-label="기반 점검" className="space-y-0.5">
          <NavLink to="/" end className={nav}>업무 공간 (읽기 전용)</NavLink>
          <NavLink to="/foundation" className={nav}>구성 요소·CSP 점검</NavLink>
          <a href="/app" className="block rounded-md px-2 py-1.5 text-sm hover:bg-sidebar-accent/60">기존 화면 (/app)</a>
        </nav>
      </aside>
      <main className="min-w-0 p-4 md:p-6">
        <p className="mb-4 rounded-md border border-status-warn/50 px-3 py-2 text-xs text-status-warn">
          새 프런트엔드 기반 점검 (Stage A). 재설계 화면이 아니며, 실제 업무는 기존 화면(/app)에서 합니다.
        </p>
        <Outlet />
      </main>
    </div>
  );
}
