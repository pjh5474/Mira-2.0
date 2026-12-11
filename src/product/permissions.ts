// Product Foundation slice 1: the fixed role and permission table (plan §5). Pure; tested under Node.
// Four independent axes: platform operator (no customer content, not modelled here), organization role, project role, site assignment.
// Deny by default: an action is allowed only when the membership, the scope and the action permission are all established.

export type OrgRole = "owner" | "admin" | "member";
export type ProjectRole = "pm" | "lead_cra" | "cra" | "reviewer" | "contributor" | "viewer";
export const ORG_ROLES: readonly OrgRole[] = ["owner", "admin", "member"];
export const PROJECT_ROLES: readonly ProjectRole[] = ["pm", "lead_cra", "cra", "reviewer", "contributor", "viewer"];

/** Organization actions. None of them grants access to project content, private conversations or blinded information. */
/** knowledge.manage (slice 2): register, version and retire Company Knowledge (SOPs, working files, templates). Reading it needs only membership. */
export type OrgAction = "org.members" | "org.audit" | "org.usage" | "project.create" | "unblinding.delegate" | "knowledge.manage";
const ORG_TABLE: Record<OrgRole, readonly OrgAction[]> = {
  owner: ["org.members", "org.audit", "org.usage", "project.create", "unblinding.delegate", "knowledge.manage"],
  admin: ["org.members", "org.audit", "org.usage", "project.create", "knowledge.manage"],
  member: []
};
export const orgAllows = (role: OrgRole | null | undefined, action: OrgAction) => !!role && ORG_TABLE[role].includes(action);

/**
 * Project actions. Separate permissions, never implied by one another:
 * - assistant.use: a Think turn (metered Workers AI usage) in the user's own private conversation;
 * - execution.approve: approving a Writer run and, in paid mode, confirming its cost (Think can never supply this);
 * - draft.review: recording a content review of a draft (not formal approval);
 * - draft.export: an audited export of a draft for review (not release, issuance or transmission);
 * - draft.share: promoting one's own draft into the shared project scope.
 * Formal approval, issue closure and external release are not in slice 1 (slice 2, with the applicable procedure and explicit authority).
 */
/**
 * Slice 2 review workflow: draft.share holders request a formal review of a shared draft; draft.approve (Reviewer/QA) formally approves
 * the exact version or requests changes. Approval is not release, issuance or transmission.
 */
export type ProjectAction = "doc.read" | "doc.register" | "assistant.use" | "execution.approve" | "draft.review" | "draft.export" | "draft.share" |
  "draft.approve" | "project.members" | "site.manage" | "site.assign" | "audit.read" | "usage.read" |
  /** Slice 3: approving a proposed Operational Record (Contact Log) into shared project knowledge, by the conversation's owner. */
  "record.approve";
const PROJECT_TABLE: Record<ProjectRole, readonly ProjectAction[]> = {
  pm: ["doc.read", "doc.register", "assistant.use", "execution.approve", "draft.review", "draft.export", "draft.share", "project.members", "site.manage", "site.assign", "audit.read", "usage.read", "record.approve"],
  lead_cra: ["doc.read", "doc.register", "assistant.use", "execution.approve", "draft.review", "draft.export", "draft.share", "site.assign", "record.approve"],
  cra: ["doc.read", "doc.register", "assistant.use", "execution.approve", "draft.review", "draft.export", "draft.share", "record.approve"],
  reviewer: ["doc.read", "assistant.use", "draft.review", "draft.approve", "audit.read"],
  contributor: ["doc.read", "doc.register", "assistant.use"],
  viewer: ["doc.read"] // read-only; no Think usage and no execution unless the table is changed explicitly
};
export const projectAllows = (role: ProjectRole | null | undefined, action: ProjectAction) => !!role && PROJECT_TABLE[role].includes(action);

/** Roles whose access to site-scoped content follows their site assignments when the project restricts by site. */
export const SITE_LIMITED: readonly ProjectRole[] = ["cra", "contributor", "viewer"];

export interface MemberView { role: ProjectRole; unblinded: boolean; sites: string[] }
export interface ProjectView { restrictBySite: boolean }
export type DocScope = { kind: "project" } | { kind: "site"; siteId: string } | { kind: "user"; userId: string; siteId?: string | null };

/** Whether a member may read a document with this scope and blinding, ignoring its derivation (checked separately). */
export function scopeReadable(m: MemberView | null, p: ProjectView, userId: string, scope: DocScope, blinded: boolean): boolean {
  if (!m || !projectAllows(m.role, "doc.read")) return false;
  if (blinded && !m.unblinded) return false;
  if (scope.kind === "user") {
    if (scope.userId !== userId) return false; // personal drafts are visible to their owner only, whatever the role
    return !scope.siteId || siteReadable(m, p, scope.siteId);
  }
  if (scope.kind === "site") return siteReadable(m, p, scope.siteId);
  return true;
}
const siteReadable = (m: MemberView, p: ProjectView, siteId: string) => !(p.restrictBySite && SITE_LIMITED.includes(m.role)) || m.sites.includes(siteId);

/**
 * The narrowest shared scope a derived document may be promoted to, from its sources' scopes: all project-scoped -> project; project plus
 * one site -> that site; sources from two different sites or a personal source -> none (it stays personal).
 */
export function promotionScope(sources: DocScope[]): DocScope | null {
  let site: string | null = null;
  for (const s of sources) {
    if (s.kind === "user") return null;
    if (s.kind === "site") { if (site && site !== s.siteId) return null; site = s.siteId; }
  }
  return site ? { kind: "site", siteId: site } : { kind: "project" };
}
