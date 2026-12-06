// Typed views of the Product API responses the frontend reads. Shapes follow src/product/api.ts and src/product/organization.ts as they
// are today; only fields the frontend uses are declared. These types document the existing contract; they do not change it.

export type ProjectRole = "pm" | "lead_cra" | "cra" | "reviewer" | "contributor" | "viewer";
export type OrgRole = "owner" | "admin" | "member";

export interface Me {
  user: { id: string; email: string } | null;
  email?: string;
  organizations: { id: string; name: string; orgRole?: OrgRole }[];
  invitations: { orgId: string; orgName: string; invitationId: string; orgRole: OrgRole }[];
}

export interface Workspace {
  org: { id: string; name: string } | null;
  /** Organization permissions the server grants this user (org.members, org.usage, org.audit, project.create, ...). */
  orgActions: string[];
  projects: { id: string; name: string; protocol: string | null; role: ProjectRole; blinded?: number; restrict_by_site?: number }[];
  sites: { id: string; site_number: string; institution_name: string }[];
  drafts: { id: string; version_id: string; title: string; scope: string; created_at: number; needsAttention?: boolean }[];
  conversations: { id: string; title: string; status: "open" | "locked"; status_reason?: string | null; updated_at: number; project_id?: string }[];
}

export type ReviewStatus = "open" | "approved" | "changes_requested" | "withdrawn";
export interface ReviewRequest {
  id: string; versionId: string; title: string; status: ReviewStatus; scope?: string | null;
  requestedBy?: string; createdAt: number; decidedBy?: string | null; decidedAt?: number | null; decisionNote?: string | null;
  canDecide?: boolean; canWithdraw?: boolean;
}

export interface Usage { runs: number; settledUsd: number; active: number; reservedUsd: number; unknownSpendRuns: number }

export interface ConversationTurn {
  runId: string; createdAt: number; state: string; request?: string; reply?: string; notice?: string;
  activity?: { tool: string; ok: boolean; detail: string }[]; sources?: { name: string; consulted: boolean }[];
}
export interface ConversationSource { name: string; title?: string; version: number; versionId: string; domain: "project" | "company"; origin: "user" | "agent" }
export interface ExecutionContract {
  simulated: boolean; model: string | null; runtime: string; executionPolicy: string; retryFrom: string | null;
  limits: { perRunUsd: number; perCaseUsd: number }; template: { name: string } | null; inputs: { name: string; sha256: string | null }[];
  requiredContent: { item: string; basis: string; value?: string; sources?: string[] }[] | null; requiredContentRationale: string | null;
  instructions: { version: string; sha256: string };
}
export interface Proposal {
  proposalId?: string; runId: string; sha256: string; output: string; instructions: string; state: string; retryable?: boolean;
  productionRunId: string | null; cancellable: boolean; files?: { name: string }[];
  requiredContent?: { item: string; basis: string; sources?: string[] }[];
  draft: { state: string; versionId?: string; blockingConflicts?: { text: string | null; note?: string } } | null;
  execution: { contract: ExecutionContract; sha256: string } | { unavailable: string } | null;
}
export interface ConversationView {
  conversation: { id: string; title: string; status: string; projectId?: string; project_id?: string };
  sources: ConversationSource[]; turns: ConversationTurn[]; proposals: Proposal[];
  usage: { think: Usage; writer: Usage; note: string }; notice: string;
}
