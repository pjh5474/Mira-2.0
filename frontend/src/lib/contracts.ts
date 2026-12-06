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
  projects: { id: string; name: string; protocol: string | null; role: ProjectRole; blinded?: number; restrict_by_site?: number; actions?: string[] }[];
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

/** Project conversations (GET projects/<id>/conversations): the caller's own conversations, newest first. */
export interface ConversationSummary { id: string; title: string; status: "open" | "locked"; status_reason?: string | null; updated_at: number; project_id?: string }

/** Think turn states (ProjectAgent #outcome). in_progress is the only pending one. */
export type TurnState = "in_progress" | "refused" | "uncertain_usage" | "pending_approval" | "failed" | "empty" | "answered";
export interface ConversationTurn {
  runId: string; key?: string; createdAt: number; state: TurnState | string; request?: string; reply?: string; replyTruncated?: boolean; notice?: string;
  /** Tool calls; openDocument with ok=true is an opened document (detail = its name). */
  activity?: { tool: string; ok: boolean; detail: string | null }[];
  /** The turn's catalog; consulted=true is a document Mira actually read in this turn. */
  sources?: { name: string; consulted: boolean }[];
}
export interface ConversationSource { name: string; title?: string; version: number; versionId: string; domain: "project" | "company"; origin: "user" | "agent" }

/** The execution contract (PF-08, mira.execution-contract/1) a start must name by digest. Every field is shown before approval. */
export interface ExecutionContract {
  schema?: string; proposalId?: string; proposalSha256?: string; output?: string; retryFrom: string | null;
  inputs: { name: string; sha256: string | null; role?: string; origin?: string | null }[];
  template: { name: string; sha256?: string | null } | null;
  requiredContent: { item: string; basis: string; value?: string; reason?: string; sources?: string[] }[] | null; requiredContentRationale: string | null;
  instructions: { version: string; sha256: string };
  runtime: string; simulated: boolean; model: string | null; paidExecution?: boolean; executionPolicy: string;
  maxTurns?: number; toolProfile?: string; disallowedTools?: string[]; agentImages?: unknown; image?: string | null;
  limits: { perRunUsd: number; perCaseUsd: number }; reservationUsd?: number | null; runDeadlineMs?: number;
}
export type Execution = { contract: ExecutionContract; sha256: string } | { unavailable: string };

/** Proposal engine states (ledger productionAttemptState) and the draft state derived from the run (api.ts conversation view). */
export type ProposalState = "pending" | "uncertain" | "running" | "not_started" | "completed" | string;
export type DraftState = "draft" | "blocked" | "unavailable" | "pending" | "running" | "uncertain" | "not_started" | string;
export interface Proposal {
  proposalId?: string; runId: string; sha256: string; output: string; instructions: string; state: ProposalState; retryable?: boolean;
  productionRunId: string | null; cancellable: boolean; files?: { name: string }[];
  requiredContent?: { item: string; basis: string; value?: string; sources?: string[] }[];
  draft: { state: DraftState; versionId?: string; documentId?: string; blockingConflicts?: { text: string | null; note?: string } } | null;
  execution: Execution | null;
}
export interface ConversationView {
  conversation: { id: string; title: string; projectId: string };
  sources: ConversationSource[]; turns: ConversationTurn[]; proposals: Proposal[];
  usage: { think: Usage; writer: Usage; note: string }; notice: string;
}

/** Documents offered as optional starting context when a conversation is created (the same lists the existing page offers). */
export interface ProjectDocument { id: string; title: string; kind: string; version: { id: string; seq?: number } }
export interface KnowledgeDocument { id: string; title: string; kind: string; retired?: boolean | number | null; versions: { id: string; seq: number; effectiveFrom?: string | null }[] }
