// Typed views of the Product API responses the frontend reads. Shapes follow src/product/api.ts and src/product/organization.ts as they
// are today; only fields the frontend uses are declared. These types document the existing contract; they do not change it.

export type ProjectRole = "pm" | "lead_cra" | "cra" | "reviewer" | "contributor" | "viewer";
export type OrgRole = "owner" | "admin" | "member";

export interface Me {
  user: { id: string; email: string } | null;
  email?: string;
  organizations: { id: string; name: string; orgRole?: OrgRole }[];
  /** Open invitations for the signed-in email (the server checks binding, single use, revocation and expiry on acceptance). */
  invitations: { orgId: string; orgName: string; invitationId: string; orgRole: OrgRole; createdAt?: number; expiresAt?: number | null }[];
  /** Trusted deployment configuration (MIRA_ENV_INDICATOR): "TEST" in the company test environment, null or absent elsewhere. */
  environment?: "TEST" | null;
}

export interface Workspace {
  org: { id: string; name: string } | null;
  /** Organization permissions the server grants this user (org.members, org.usage, org.audit, project.create, ...). */
  orgActions: string[];
  projects: { id: string; name: string; protocol: string | null; role: ProjectRole; blinded?: number; restrict_by_site?: number; actions?: string[] }[];
  /** Sites assigned to the user (any project). */
  sites: { id: string; project_id: string; site_number: string; institution_name: string }[];
  /** The user's own 20 most recent drafts (readable now); needsAttention from the recorded assessment, null when none was recorded. */
  drafts: { id: string; project_id: string; version_id: string; title: string; scope: string; created_at: number; needsAttention?: boolean | null }[];
  conversations: { id: string; title: string; status: "open" | "locked"; status_reason?: string | null; updated_at: number; project_id?: string }[];
}

export type ReviewStatus = "open" | "approved" | "changes_requested" | "withdrawn";
export interface ReviewRequest {
  id: string; projectId?: string; versionId: string; sha256?: string; name?: string; mine?: boolean; title: string; status: ReviewStatus; scope?: string | null;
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
  /** G3: the references cited in the reply, resolved by the server (never built from raw identifiers here). */
  citations?: Citation[];
}
/** One cited selection: resolved to a document, exact version and location, or visibly unavailable. */
export type Citation =
  | { reference: string; status: "resolved"; documentName: string; versionId: string | null; location: string; limitations: string | null; origin: "turn" | "specialist"; earlierTurn: boolean }
  | { reference: string; status: "unavailable"; reason: "not_found" | "turn_local" };
/** GET conversations/<id>/evidence/<reference>: the excerpt re-read from the pinned original. */
export interface EvidenceExcerpt {
  reference: string; documentName: string; versionId: string; location: string; limitations: string | null; origin: "turn" | "specialist";
  name: string; sha256: string; excerpt: string; excerptTruncated: boolean; extractionLimitations: string; matchesCitation: boolean; reader: string; readMs: number;
  /** A transcript citation: the cited span of the recording (ADR-86). */
  audio?: { versionId: string; start: number; end: number };
}
export interface ConversationSource { name: string; title?: string; version: number; versionId: string; domain: "project" | "company" | "task"; origin: "user" | "agent";
  role?: string; excluded?: boolean; required?: boolean; template?: boolean; latestVersion?: number; warnings?: string[] }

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
export type ProposalState = "pending" | "preparing" | "uncertain" | "running" | "not_started" | "completed" | string;
export type DraftState = "draft" | "blocked" | "unavailable" | "pending" | "running" | "uncertain" | "not_started" | string;
export interface Proposal {
  proposalId?: string; runId: string; sha256: string; output: string; instructions: string; state: ProposalState; retryable?: boolean;
  productionRunId: string | null; cancellable: boolean; files?: { name: string }[];
  requiredContent?: { item: string; basis: string; value?: string; sources?: string[]; evidence?: string[] }[];
  /** G5: each evidence reference of the brief, resolved to its exact version and location when the brief was saved. */
  evidence?: { reference: string; name: string; versionId: string | null; sha256: string; location: string }[];
  draft: { state: DraftState; versionId?: string; documentId?: string; blockingConflicts?: { text: string | null; note?: string } } | null;
  execution: Execution | null;
}
export interface ConversationView {
  conversation: { id: string; title: string; projectId: string };
  sources: ConversationSource[]; turns: ConversationTurn[]; proposals: Proposal[];
  usage: { think: Usage; writer: Usage; note: string }; notice: string;
}

/** Documents offered as optional starting context when a conversation is created (the same lists the existing page offers). */
export interface ProjectDocument {
  id: string; title: string; kind: string; scope?: string; site_id?: string | null; blinded?: boolean; created_at?: number; shared_at?: number | null;
  version: { id: string; seq?: number; name?: string; sha256?: string; size?: number };
  /** The recorded required-content assessment of the latest version (drafts), from the list itself; null when none was recorded. */
  assessment?: Assessment | null;
  /** An audio recording (used through its transcript), and a transcript's provenance (ADR-86). */
  audio?: boolean;
  transcript?: TranscriptMeta | null;
}
export interface TranscriptMeta {
  model: string; params: { language: string; diarize: boolean; keyterms: string[] }; durationSec: number | null; costUsd: number | null; segments: number; speakers: number;
  audio: { versionId: string; name: string; sha256: string }; reviewed: boolean; correctedFrom?: string; correctedAt?: number; createdAt: number; detectedLanguage?: string | null;
}

/** GET projects/<id>: the project, the caller's membership and permissions, the team and its sites (with assigned user ids). */
export interface ProjectOverview {
  project: { id: string; name: string; protocol: string | null; blinded: boolean; restrictBySite: boolean };
  me: { role: ProjectRole; unblinded?: boolean | number; unblindingAuthority?: boolean | number; actions: string[] };
  team?: { user_id: string; role: ProjectRole; unblinded: number | boolean; unblinding_authority: number | boolean; name: string | null; email: string }[];
  sites: { id: string; institution_id?: string; institution_name: string; site_number: string; assigned?: string[] }[];
}

/** GET members: every member; with org.members also organization role, status and the open invitations (otherwise id, name, email only). */
export interface OrgMembers {
  members: { user_id: string; email: string; name: string | null; org_role?: OrgRole; status?: "active" | "removed" }[];
  invitations: { id: string; email: string; org_role: OrgRole; created_at: number; expires_at: number | null }[];
}
/** GET institutions: the public reference directory. */
export interface Institution { id: string; name: string; country?: string | null }
/** GET usage (org.usage): per project, user and run role, derived from the case ledgers. Estimates, not provider billing. */
export interface UsageReport {
  rows: { project_id: string; user_id?: string; role: string; runs: number; executed: number; active: number; reservedUsd: number; settledUsd: number; unknownSpendRuns: number; reconciledRuns: number }[];
  complete: boolean; unavailableConversations: string[]; note: string;
}
/** GET audit (org.audit): the 200 newest events, metadata only; target null when the viewer may not see the referenced record. */
export interface AuditEvent { at: number; actor: string; action: string; project_id: string | null; target: string | null }

/** Required-content assessment of a draft (src/studio/required-content.ts, schema 3; older drafts carry older shapes, read defensively). */
export interface AssessedItem {
  item: string; basis: string; approvedValue?: string; ledgerEntries?: number;
  writer: { status: string; value?: string; location?: string; verifiedInSources?: boolean; sources?: { file: string; location?: string }[]; reason?: string };
  documentCheck: unknown; attention: string | null; issues?: string[]; notes?: string[];
}
export interface Assessment {
  schema?: string;
  contract?: { status: string; rationale: string | null; issues: string[] } | null;
  reportStatus?: string; partsRead?: string[] | null;
  inspection?: { complete: boolean; skipped: { name: string; reason: string }[] } | null;
  items: AssessedItem[]; needsAttention?: boolean; limitations?: string[];
}

/** GET versions/<id>/meta. `meta` is the Writer publication record (runId and proposalId only for the author in their own conversation). */
export interface VersionMeta {
  name: string; size: number; sha256: string; kind: string;
  meta: { status?: string; notice?: string; simulated?: boolean; writerNotes?: string; assessment?: Assessment; runId?: string;
    writerInstructions?: { version: string; sha256: string }; approval?: { contractSha256?: string } } | null;
  derivedFrom: { versionId: string; name: string | null; sha256: string | null }[];
  reviews: { user_id: string; at: number; note: string | null; email: string | null }[];
  notice: string | null;
}

/** GET versions/<id>/review-text: the verified visible text per DOCX story part; null parts for other formats. Audited as a review view. */
export interface ReviewText {
  name: string; sha256: string; notice: string | null; note: string;
  parts: { part: string; name: string; text: string }[] | null; skipped: { name: string; reason: string }[] | null;
}
/** GET knowledge (OrganizationStore.listKnowledge): every company document with its versions, newest first. The current version is the
 * latest registered one (versions[0]); there is no other designation. `manage` is the caller's knowledge.manage permission. */
export interface KnowledgeVersion { id: string; seq: number; name?: string; size?: number; sha256?: string; effectiveFrom?: string | null; note?: string; createdAt?: number }
export interface KnowledgeDocument {
  id: string; title: string; kind: string; applicability?: string; retired?: boolean | number | null; createdAt?: number; versions: KnowledgeVersion[]
}
export interface KnowledgeLibrary { manage: boolean; documents: KnowledgeDocument[] }
