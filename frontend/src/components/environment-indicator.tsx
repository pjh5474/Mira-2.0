// TEST environment indicator (deployment checklist §D). The label comes from the server's trusted deployment configuration through
// /api/app/me (the same query OrgProvider uses, so no extra request); the stable company Product reports none and shows nothing. A small
// fixed badge, so it is visible on every screen, including the welcome gate, without changing the layout or theme.
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Me } from "@/lib/contracts";

export function EnvironmentIndicator() {
  const { data } = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("me") });
  if (data?.environment !== "TEST") return null;
  return (
    <div role="note" aria-label="테스트 환경" data-environment="TEST"
      className="pointer-events-none fixed top-0 left-1/2 z-[100] -translate-x-1/2 rounded-b-md bg-amber-400 px-3 py-0.5 text-xs font-semibold text-amber-950 shadow-sm">
      TEST · 테스트 환경 (합성 데이터 전용)
    </div>
  );
}
