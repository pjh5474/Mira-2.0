// The signed-in user and the current organization. Switching organization removes every cached query of the previous one, so nothing from
// it can be shown afterwards. The remembered organization ID ("mira.org", shared with the existing /app page) is an identifier only; no
// content is stored in the browser.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, orgPath } from "@/lib/api";
import type { Me, Workspace } from "@/lib/contracts";
import { orgKey, useCurrentData, useServerData } from "./query-client";

interface OrgState { me: Me; orgId: string; workspace: Workspace | undefined; workspaceError: unknown; switchOrg: (id: string) => void; orgCan: (action: string) => boolean }
const Ctx = createContext<OrgState | null>(null);

export function useOrg(): OrgState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useOrg outside OrgProvider");
  return v;
}

/** SD-01: the workspace (recent drafts, conversations, sites) as confirmed since the calling page opened; undefined until then. */
export function useCurrentWorkspace(): Workspace | undefined {
  const { orgId } = useOrg();
  return useCurrentData(useQuery({ queryKey: orgKey(orgId, "workspace"), queryFn: () => api<Workspace>(orgPath(orgId, "workspace")) }));
}

export function OrgProvider({ children, fallback }: { children: ReactNode; fallback: (s: { loading: boolean; error?: unknown; me?: Me; workspaceError?: unknown }) => ReactNode }) {
  const qc = useQueryClient();
  const meQ = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("me") });
  const me = useServerData(meQ);
  const orgs = me?.organizations ?? [];
  const [chosen, setChosen] = useState<string | null>(() => localStorage.getItem("mira.org"));
  const orgId = orgs.some((o) => o.id === chosen) ? chosen! : orgs[0]?.id;
  const wsQ = useQuery({ queryKey: orgKey(orgId ?? "-", "workspace"), queryFn: () => api<Workspace>(orgPath(orgId!, "workspace")), enabled: !!orgId });

  // Cache isolation: drop every query that belongs to another organization.
  useEffect(() => {
    if (orgId) qc.removeQueries({ predicate: (q) => q.queryKey[0] === "org" && q.queryKey[1] !== orgId });
  }, [orgId, qc]);

  if (!me || !me.user || !orgId) return <>{fallback({ loading: meQ.isPending, error: meQ.error ?? undefined, me })}</>;
  // As in /app: when the workspace cannot be opened and invitations are waiting, the welcome gate offers them.
  if (wsQ.isError && me.invitations?.length) return <>{fallback({ loading: false, me, workspaceError: wsQ.error })}</>;
  const workspace = (wsQ.isError ? undefined : wsQ.data);
  const value: OrgState = {
    me, orgId, workspace, workspaceError: wsQ.isError ? wsQ.error : undefined,
    switchOrg: (id) => { localStorage.setItem("mira.org", id); setChosen(id); },
    orgCan: (a) => !!workspace?.orgActions?.includes(a)
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
