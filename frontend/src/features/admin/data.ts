// Organization administration server state: the existing routes only (GET/POST members, members/<invitation>/revoke,
// members/<user>/status, POST projects, GET usage, GET audit, GET institutions). The server decides every permission and state
// transition (org.members, org.usage, org.audit, project.create; Owner-only rules for Owner invitations and Owner members); the pages
// show its answers, including refusals.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, orgPath } from "@/lib/api";
import type { AuditEvent, Institution, OrgMembers, OrgRole, UsageReport } from "@/lib/contracts";
import { orgKey } from "@/app/query-client";
import { useOrg } from "@/app/org";

const enc = encodeURIComponent;

export function useOrgMembers(enabled = true) {
  const { orgId } = useOrg();
  return useQuery({ queryKey: orgKey(orgId, "members"), queryFn: () => api<OrgMembers>(orgPath(orgId, "members")), enabled });
}

/** Every membership change refreshes the member list and the workspace (navigation, permissions, projects). */
function useAdminMutation<V, R = unknown>(run: (orgId: string, v: V) => Promise<R>) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => run(orgId, v),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: orgKey(orgId, "members") }), qc.invalidateQueries({ queryKey: orgKey(orgId, "workspace") })])
  });
}

export const useInvite = () => useAdminMutation<{ email: string; orgRole: OrgRole }, { email: string; expiresAt: number }>((orgId, v) =>
  api(orgPath(orgId, "members"), { method: "POST", json: v }));
export const useRevokeInvitation = () => useAdminMutation<string>((orgId, invitationId) =>
  api(orgPath(orgId, `members/${enc(invitationId)}/revoke`), { method: "POST" }));
export const useSetMemberStatus = () => useAdminMutation<{ userId: string; status: "active" | "removed" }, { changed: boolean }>((orgId, v) =>
  api(orgPath(orgId, `members/${enc(v.userId)}/status`), { method: "POST", json: { status: v.status } }));
export const useCreateProject = () => useAdminMutation<{ name: string; protocol: string; pmUserId: string; blinded: boolean; restrictBySite: boolean }, { projectId: string }>((orgId, v) =>
  api(orgPath(orgId, "projects"), { method: "POST", json: v }));

export function useInstitutions() {
  return useQuery({ queryKey: ["institutions"], queryFn: () => api<{ institutions: Institution[] }>("institutions").then((r) => r.institutions) });
}

/** Derived on each request from every conversation's ledger; not refetched on focus (it reads every ledger). */
export function useUsage() {
  const { orgId } = useOrg();
  return useQuery({ queryKey: orgKey(orgId, "usage"), queryFn: () => api<UsageReport>(orgPath(orgId, "usage")), refetchOnWindowFocus: false });
}

export function useAudit() {
  const { orgId } = useOrg();
  return useQuery({ queryKey: orgKey(orgId, "audit"), queryFn: () => api<{ events: AuditEvent[] }>(orgPath(orgId, "audit")).then((r) => r.events) });
}
