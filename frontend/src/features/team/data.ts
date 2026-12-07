// Project team and sites: the existing routes only (GET projects/<id> for the team and sites; POST projects/<id>/members,
// projects/<id>/unblinded, projects/<id>/sites, sites/<id>/assignments). Permissions come from the project overview (project.members,
// site.manage, site.assign) and the caller's delegated unblinding authority; the server re-checks every change and keeps its own rules
// (one PM at least, no self-granted unblinded access, role changes clear unblinded access).
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, orgPath } from "@/lib/api";
import type { ProjectRole } from "@/lib/contracts";
import { orgKey } from "@/app/query-client";
import { useOrg } from "@/app/org";

const enc = encodeURIComponent;

function useTeamMutation<V>(projectId: string, run: (orgId: string, v: V) => Promise<unknown>) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => run(orgId, v),
    // Team and site changes can change what the caller and others may read: refresh the project, its documents and the workspace.
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: orgKey(orgId, "project", projectId) }), qc.invalidateQueries({ queryKey: orgKey(orgId, "workspace") })])
  });
}

/** Adds a member or changes the role (role) or removes them from the project (null). */
export const useSetProjectMember = (projectId: string) => useTeamMutation<{ userId: string; role: ProjectRole | null }>(projectId, (orgId, v) =>
  api(orgPath(orgId, `projects/${enc(projectId)}/members`), { method: "POST", json: v }));
export const useSetUnblinded = (projectId: string) => useTeamMutation<{ userId: string; on: boolean }>(projectId, (orgId, v) =>
  api(orgPath(orgId, `projects/${enc(projectId)}/unblinded`), { method: "POST", json: v }));
export const useCreateSite = (projectId: string) => useTeamMutation<{ institutionId: string; siteNumber: string }>(projectId, (orgId, v) =>
  api(orgPath(orgId, `projects/${enc(projectId)}/sites`), { method: "POST", json: v }));
export const useAssignSite = (projectId: string) => useTeamMutation<{ siteId: string; userId: string; on: boolean }>(projectId, (orgId, v) =>
  api(orgPath(orgId, `sites/${enc(v.siteId)}/assignments`), { method: "POST", json: { userId: v.userId, on: v.on } }));
