// Product Foundation slice 1: one SQLite-backed Durable Object per organization is the system of record for that organization's domain
// records: memberships, projects, study sites, site assignments, the document registry, conversations (ownership and lifecycle, not their
// content), audit and usage metadata. Authorization decisions for organization content are made HERE, at the organization boundary, from
// these records; the Worker only authenticates and asks. Deny by default. This store is a logical tenant boundary inside shared platform
// infrastructure, not dedicated infrastructure, and not by itself complete tenant security: the Worker routes, R2 key checks, agent-tool
// scoping and Studio/operator guards are the other layers.
import { AUDIO_NAME, TRANSCRIPT_NAME } from "../runtime/transcript";
import { VISIT_EVENTS, rulesProblem, visitDeadlines, type CalendarYear, type DeadlineContext, type MonitoringRules } from "./monitoring";
import { DurableObject } from "cloudflare:workers";
import { orgAllows, projectAllows, promotionScope, scopeReadable, ORG_ROLES, PROJECT_ROLES, SITE_LIMITED,
  type DocScope, type MemberView, type OrgAction, type OrgRole, type ProjectAction, type ProjectRole } from "./permissions";
import type { KnowledgeCandidate } from "./knowledge-search";
import { isoDate, type RecordEvidence } from "./communication-record";
import { INACTIVE_STATES, TRACKABLE_ITEMS, futureActualDates, itemDigest, linkedIssue, mapRefs, ownable, parseRecord, recordColumns, recordDates, recordRefs, recordTitle, trackedItems, verifiedProblem,
  type AnyContent, type MilestoneContent, type OperationalContent } from "./operational-records";
import type { ContactLogContent } from "./communication-record";
import { CONVERSATION_SOURCES, DENIED, KNOWLEDGE_KINDS, NOT_FOUND, fail, id, seoulDate, type Fail, type KnowledgeKind, type Row } from "./org/common";
import { storeContext } from "./org/context";
import * as Activity from "./org/activity";
import * as Conversations from "./org/conversations";
import * as Documents from "./org/documents";
import type { VersionPurpose } from "./org/documents";
import * as Drafts from "./org/drafts";
import * as Timeline from "./org/timeline";
import type { ExportDataset } from "./org/timeline";
export { EXPORT_QA_LIMIT, EXPORT_RECORD_LIMIT, type ExportDataset } from "./org/timeline";
import * as Monitoring from "./org/monitoring";
import * as Recordings from "./org/recordings";
import * as Enrichment from "./org/enrichment";
import { RECOVERY_RETRY_MS, STALE_ENRICHMENT_MS, STALE_TRANSCRIPTION_MS } from "./org/enrichment";
import * as Qa from "./org/qa";
import * as Records from "./org/records";
import type { RecordSource, StoredEvidence } from "./org/records";
import * as Notes from "./org/notes";
export { noteSnapshotText } from "./org/notes";

export { CONVERSATION_SOURCES, KNOWLEDGE_KINDS, seoulDate, type Fail, type KnowledgeKind };

export const SCHEMA_VERSION = 18;
/** Invitations expire after this long (PF-05). Rows written before schema v3 have no expiry recorded and expire this long after creation. */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MIGRATIONS: string[][] = [[
  "CREATE TABLE org (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE TABLE members (user_id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT, org_role TEXT NOT NULL, status TEXT NOT NULL, joined_at INTEGER NOT NULL)",
  "CREATE TABLE invitations (id TEXT PRIMARY KEY, email TEXT NOT NULL, org_role TEXT NOT NULL, invited_by TEXT NOT NULL, created_at INTEGER NOT NULL, accepted_by TEXT, accepted_at INTEGER, revoked INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, protocol TEXT, blinded INTEGER NOT NULL, restrict_by_site INTEGER NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE TABLE project_members (project_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, unblinded INTEGER NOT NULL DEFAULT 0, unblinding_authority INTEGER NOT NULL DEFAULT 0, added_by TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (project_id, user_id))",
  "CREATE TABLE sites (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, institution_id TEXT NOT NULL, institution_name TEXT NOT NULL, site_number TEXT NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE TABLE site_assignments (site_id TEXT NOT NULL, user_id TEXT NOT NULL, assigned_by TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (site_id, user_id))",
  "CREATE TABLE documents (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, scope TEXT NOT NULL, site_id TEXT, owner_user_id TEXT, domain TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, blinded INTEGER NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, shared_at INTEGER)",
  "CREATE TABLE versions (id TEXT PRIMARY KEY, document_id TEXT NOT NULL, seq INTEGER NOT NULL, name TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL, r2_key TEXT NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, derived_from TEXT NOT NULL DEFAULT '[]', run_id TEXT UNIQUE, conversation_id TEXT, meta TEXT)",
  "CREATE TABLE conversations (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, user_id TEXT NOT NULL, case_id TEXT NOT NULL UNIQUE, title TEXT NOT NULL, status TEXT NOT NULL, status_reason TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE TABLE conversation_sources (conversation_id TEXT NOT NULL, version_id TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY (conversation_id, version_id))",
  "CREATE TABLE reviews (version_id TEXT NOT NULL, user_id TEXT NOT NULL, at INTEGER NOT NULL, note TEXT)",
  "CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, project_id TEXT, target TEXT, detail TEXT)",
  "CREATE TABLE usage (run_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, user_id TEXT NOT NULL, conversation_id TEXT NOT NULL, role TEXT NOT NULL, cost_usd REAL, settled INTEGER NOT NULL, uncertain INTEGER NOT NULL, at INTEGER NOT NULL)"
], [
  // v2 (additive): the Worker version that first recorded a usage row. Admission identity stays on the run itself (run_id → the Writer's
  // RunRecord.deployment or the Think request's config.deployment); rows recorded before v2 keep NULL.
  "ALTER TABLE usage ADD COLUMN recorded_version TEXT"
], [
  // v3 (additive, PF-05): an explicit expiry per invitation. NULL (written before v3) means created_at + INVITATION_TTL_MS.
  // The v1 `usage` table is no longer written (PF-07): organization usage is derived from the case ledgers, the authoritative settlement
  // records; rows written before v3 are kept as they are and are no longer read.
  "ALTER TABLE invitations ADD COLUMN expires_at INTEGER"
], [
  // v4 (data repair, PF-05): members removed before v3 kept their project roles and site assignments, which a reactivation would have made
  // effective again. Removal ends them; this clears the ones left behind by the earlier implementation, in the migration transaction.
  "DELETE FROM project_members WHERE user_id IN (SELECT user_id FROM members WHERE status = 'removed')",
  "DELETE FROM site_assignments WHERE user_id IN (SELECT user_id FROM members WHERE status = 'removed')"
], [
  // v5 (additive, PF-03): the conversation's execution-authorization generation. It increases, in the same transaction, whenever its
  // owner loses execution.approve in its project; a Writer admitted under an earlier generation can never continue (revoke-then-restore
  // included), while a NEW approval after restoration gets the new generation.
  "ALTER TABLE conversations ADD COLUMN exec_gen INTEGER NOT NULL DEFAULT 0"
], [
  // v6 (additive, slice 2 Company Knowledge): organization-scoped documents (scope 'organization', domain 'company', project_id '') with
  // a free-text applicability statement and a retirement time; each version records when it takes effect and what changed. Older code
  // never lists them (project-filtered queries) and can still read every row.
  "ALTER TABLE documents ADD COLUMN applicability TEXT",
  "ALTER TABLE documents ADD COLUMN retired_at INTEGER",
  "ALTER TABLE versions ADD COLUMN effective_from TEXT",
  "ALTER TABLE versions ADD COLUMN change_note TEXT",
  // Slice 2 review workflow (same unreleased v6 step): a formal review request on one exact shared draft version, decided once by a
  // Reviewer/QA (approved or changes requested) or withdrawn by its requester.
  "CREATE TABLE review_requests (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, version_id TEXT NOT NULL, sha256 TEXT NOT NULL, requested_by TEXT NOT NULL, scope TEXT, status TEXT NOT NULL, created_at INTEGER NOT NULL, decided_by TEXT, decided_at INTEGER, decision_note TEXT)"
], [
  // v7 (additive, slice 2 knowledge discovery, ADR-70): who connected each conversation source and when. 'user': selected when the
  // conversation was started; 'agent': opened by Mira during a turn. NULL (rows written before v7) means selected by the user.
  "ALTER TABLE conversation_sources ADD COLUMN origin TEXT",
  "ALTER TABLE conversation_sources ADD COLUMN added_at INTEGER"
], [
  // v8 (additive, Document Workspace): a working document's versions form a lineage (parent version) and the CRA designates one as final
  // (a selection, never a lock). document_runs records, BEFORE dispatch, which document version a Judge or revision run concerns, so a
  // review stays bound to the exact version it read and a revision is published as the next version with its actual parent.
  "ALTER TABLE versions ADD COLUMN parent_version_id TEXT",
  "ALTER TABLE documents ADD COLUMN final_version_id TEXT",
  "CREATE TABLE document_runs (run_id TEXT PRIMARY KEY, document_id TEXT NOT NULL, version_id TEXT NOT NULL, conversation_id TEXT NOT NULL, role TEXT NOT NULL, request TEXT, created_by TEXT NOT NULL, created_at INTEGER NOT NULL)"
], [
  // v9 (additive, user-controlled sources): per conversation source, the user's exclusion (never staged, opened or reattached for this
  // conversation's tasks), required reading (staged for every production and revision; Think must inspect it before proposing) and the
  // user's template selection (task_role 'template': at most one per conversation; replaces Think's choice of template).
  "ALTER TABLE conversation_sources ADD COLUMN excluded INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE conversation_sources ADD COLUMN required INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE conversation_sources ADD COLUMN task_role TEXT"
], [
  // v10 (additive, Operational Records, first kind: Contact Log). A record is proposed by Think in its owner's private conversation and
  // becomes shared project knowledge only by its owner's explicit approval (record.approve), with the scope (project or one site) and
  // blinding taken from its sources. `content` is the current (possibly CRA-edited) content, `proposed_content` what Think proposed;
  // `evidence` copies the cited evidence records (registry version, digest, selection) so they resolve outside the conversation.
  // Filter columns (method, contact_date as YYYY-MM-DD or NULL, recorded_date, search_text) serve indexed, authorization-aware queries.
  // Access is the record's own scope (project or ONE site, the document scope model) plus blinding; the sites a contact CONCERNS are a
  // separate association (record_sites), so a multi-site contact is one record and linking a site never widens who can read it.
  "CREATE TABLE records (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, scope TEXT, site_id TEXT, blinded INTEGER NOT NULL DEFAULT 0, conversation_id TEXT NOT NULL, proposed_by TEXT NOT NULL, proposed_at INTEGER NOT NULL, run_id TEXT, method TEXT, contact_date TEXT, recorded_date TEXT, search_text TEXT NOT NULL DEFAULT '', content TEXT NOT NULL, proposed_content TEXT NOT NULL, evidence TEXT NOT NULL, decided_by TEXT, decided_at INTEGER, decision_note TEXT, updated_at INTEGER NOT NULL)",
  "CREATE INDEX records_project_date ON records(project_id, status, contact_date)",
  "CREATE INDEX records_conversation ON records(conversation_id)",
  "CREATE INDEX records_proposer ON records(proposed_by, status)",
  "CREATE TABLE record_sites (record_id TEXT NOT NULL, site_id TEXT NOT NULL, PRIMARY KEY (record_id, site_id))",
  "CREATE INDEX record_sites_site ON record_sites(site_id, record_id)"
], [
  // v11 (additive, Issues, Actions and Decisions in the same records table). `state` and `due_date` serve the operational queries (open
  // actions at a site due before a date); contact_date stays the list's sort date per kind (see operational-records.ts). An UPDATE
  // proposal is a row with target_id (the record it changes) and base_revision (the revision it was proposed against); approving it
  // rewrites the target, increments its revision and marks the proposal 'applied'. record_revisions keeps every approved content.
  // record_links: action/decision -> its issue ('issue'), record -> the approved records it borrows evidence from ('source').
  "ALTER TABLE records ADD COLUMN state TEXT",
  "ALTER TABLE records ADD COLUMN due_date TEXT",
  "ALTER TABLE records ADD COLUMN target_id TEXT",
  "ALTER TABLE records ADD COLUMN base_revision INTEGER",
  "ALTER TABLE records ADD COLUMN change_note TEXT",
  "ALTER TABLE records ADD COLUMN revision INTEGER NOT NULL DEFAULT 1",
  "CREATE INDEX records_project_kind ON records(project_id, kind, status, state, due_date)",
  "CREATE INDEX records_target ON records(target_id)",
  "CREATE TABLE record_revisions (record_id TEXT NOT NULL, revision INTEGER NOT NULL, content TEXT NOT NULL, evidence TEXT NOT NULL, decided_by TEXT NOT NULL, decided_at INTEGER NOT NULL, change_note TEXT, proposal_id TEXT, PRIMARY KEY (record_id, revision))",
  "CREATE TABLE record_links (record_id TEXT NOT NULL, linked_id TEXT NOT NULL, relation TEXT NOT NULL, PRIMARY KEY (record_id, linked_id, relation))",
  "CREATE INDEX record_links_linked ON record_links(linked_id, relation)",
  // Approved Contact Logs from v10 get their first revision, so every approved record has a history.
  "INSERT INTO record_revisions (record_id, revision, content, evidence, decided_by, decided_at, change_note, proposal_id) SELECT id, 1, content, evidence, decided_by, decided_at, NULL, id FROM records WHERE status = 'approved'"
], [
  // v12 (additive, ownership, Contact Log item links, milestones and the Timeline). owner_member: the project member the CRA linked as
  // owner (content.ownerMember, null when external, stated but unlinked, or unassigned). record_items: an operational record -> the
  // Contact Log items it follows up (log id + item index; the approved log itself is never rewritten). record_dates: every dated facet of
  // an approved record kept distinct (planned, revised, actual, due, completed, identified, resolved, contact...), the Timeline's index,
  // rebuilt with each approval or revision. The backfill below indexes the existing approved records only; it rewrites no record.
  "ALTER TABLE records ADD COLUMN owner_member TEXT",
  "CREATE INDEX records_owner ON records(project_id, owner_member)",
  "CREATE TABLE record_items (record_id TEXT NOT NULL, log_id TEXT NOT NULL, item INTEGER NOT NULL, PRIMARY KEY (record_id, log_id, item))",
  "CREATE INDEX record_items_log ON record_items(log_id, item)",
  "CREATE TABLE record_dates (record_id TEXT NOT NULL, date_kind TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY (record_id, date_kind))",
  "CREATE INDEX record_dates_date ON record_dates(date, record_id)",
  // One statement per date (Durable Object SQLite limits compound SELECTs).
  "INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) SELECT id, 'contact', substr(trim(json_extract(content, '$.contactDate')), 1, 10) FROM records WHERE status = 'approved' AND target_id IS NULL AND kind = 'contact_log' AND trim(json_extract(content, '$.contactDate')) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'",
  "INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) SELECT id, 'recorded', substr(trim(json_extract(content, '$.recordedDate')), 1, 10) FROM records WHERE status = 'approved' AND target_id IS NULL AND kind = 'contact_log' AND trim(json_extract(content, '$.recordedDate')) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'",
  "INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) SELECT id, 'occurred', substr(trim(json_extract(content, '$.occurredDate')), 1, 10) FROM records WHERE status = 'approved' AND target_id IS NULL AND kind = 'issue' AND trim(json_extract(content, '$.occurredDate')) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'",
  "INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) SELECT id, 'identified', substr(trim(json_extract(content, '$.identifiedDate')), 1, 10) FROM records WHERE status = 'approved' AND target_id IS NULL AND kind = 'issue' AND trim(json_extract(content, '$.identifiedDate')) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'",
  "INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) SELECT id, 'resolved', substr(trim(json_extract(content, '$.resolvedDate')), 1, 10) FROM records WHERE status = 'approved' AND target_id IS NULL AND kind = 'issue' AND trim(json_extract(content, '$.resolvedDate')) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'",
  "INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) SELECT id, 'completed', substr(trim(json_extract(content, '$.completedDate')), 1, 10) FROM records WHERE status = 'approved' AND target_id IS NULL AND kind = 'action' AND trim(json_extract(content, '$.completedDate')) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'",
  "INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) SELECT id, 'decided', substr(trim(json_extract(content, '$.decidedDate')), 1, 10) FROM records WHERE status = 'approved' AND target_id IS NULL AND kind = 'decision' AND trim(json_extract(content, '$.decidedDate')) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'",
  "INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) SELECT id, 'planned', substr(trim(json_extract(content, '$.plannedDate')), 1, 10) FROM records WHERE status = 'approved' AND target_id IS NULL AND kind = 'milestone' AND trim(json_extract(content, '$.plannedDate')) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'",
  "INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) SELECT id, 'revised', substr(trim(json_extract(content, '$.revisedPlannedDate')), 1, 10) FROM records WHERE status = 'approved' AND target_id IS NULL AND kind = 'milestone' AND trim(json_extract(content, '$.revisedPlannedDate')) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'",
  "INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) SELECT id, 'actual', substr(trim(json_extract(content, '$.actualDate')), 1, 10) FROM records WHERE status = 'approved' AND target_id IS NULL AND kind = 'milestone' AND trim(json_extract(content, '$.actualDate')) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'",
  "INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) SELECT id, 'due', v FROM (SELECT id, COALESCE(substr(trim(json_extract(content, '$.dueDate')), 1, 10), CASE WHEN trim(json_extract(content, '$.due')) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' THEN trim(json_extract(content, '$.due')) END) AS v FROM records WHERE status = 'approved' AND target_id IS NULL AND kind = 'action') WHERE v GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'"
], [
  // v13 (additive, recordings: ADR-86 direct Communications workflow). One row per registered audio version: the display title (separate
  // from the file name and the immutable recording), the stated contact date, the relevant sites the user chose (site association, not
  // access) and Mira's suggestions, the processing state (queued, transcribing, transcribed, analyzing, failed, duplicate; 'uploaded' =
  // registered without automatic processing), and links to its transcript and to the conversation that prepares its proposals. The
  // backfill registers existing project and site recordings (and their transcripts) without changing them.
  "CREATE TABLE recordings (version_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL, title_source TEXT NOT NULL, contact_date TEXT, site_mode TEXT NOT NULL, site_ids TEXT NOT NULL DEFAULT '[]', suggested TEXT, analyze INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, error TEXT, attempts INTEGER NOT NULL DEFAULT 0, transcript_version_id TEXT, conversation_id TEXT, origin_conversation_id TEXT, options TEXT, duplicate_of TEXT, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX recordings_project ON recordings(project_id, created_at)",
  "CREATE INDEX recordings_status ON recordings(status, updated_at)",
  "INSERT OR IGNORE INTO recordings (version_id, project_id, title, title_source, site_mode, site_ids, status, transcript_version_id, created_by, created_at, updated_at) SELECT a.id, d.project_id, d.title, 'user', CASE WHEN d.scope = 'site' THEN 'sites' ELSE 'study' END, CASE WHEN d.scope = 'site' THEN json_array(d.site_id) ELSE '[]' END, CASE WHEN EXISTS (SELECT 1 FROM versions t WHERE json_extract(t.meta, '$.transcript.audio.versionId') = a.id) THEN 'transcribed' ELSE 'uploaded' END, (SELECT t.id FROM versions t WHERE json_extract(t.meta, '$.transcript.audio.versionId') = a.id ORDER BY t.seq DESC LIMIT 1), a.created_by, a.created_at, a.created_at FROM versions a JOIN documents d ON d.id = a.document_id WHERE d.scope IN ('project', 'site') AND (lower(a.name) LIKE '%.mp3' OR lower(a.name) LIKE '%.m4a' OR lower(a.name) LIKE '%.wav' OR lower(a.name) LIKE '%.ogg' OR lower(a.name) LIKE '%.webm' OR lower(a.name) LIKE '%.flac')"
], [
  // v14 (additive, Notes and Project Q&A). Notes: personal, project or site; saved as written, organized afterwards (title, summary,
  // categories, tags, info type, suggested sites) without changing visibility; every text change is a revision. Q&A: threads shared by
  // their participants until a confirmed answer is published; posts keep author, on-whose-behalf, channel and date; AI answers are
  // snapshots with pinned evidence; participants carry what waits on whom (pending) and what they have read.
  "CREATE TABLE notes (id TEXT PRIMARY KEY, project_id TEXT, scope TEXT NOT NULL, site_id TEXT, owner_id TEXT NOT NULL, title TEXT NOT NULL, title_source TEXT NOT NULL, body TEXT NOT NULL, summary TEXT, categories TEXT NOT NULL DEFAULT '[]', tags TEXT NOT NULL DEFAULT '[]', info_type TEXT, suggested_sites TEXT, retrieval TEXT NOT NULL DEFAULT 'auto', pinned INTEGER NOT NULL DEFAULT 0, related TEXT NOT NULL DEFAULT '[]', revision INTEGER NOT NULL DEFAULT 1, user_fields TEXT NOT NULL DEFAULT '[]', enrich_status TEXT NOT NULL DEFAULT 'pending', enrich_meta TEXT, deleted INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX notes_project ON notes(project_id, updated_at)",
  "CREATE INDEX notes_owner ON notes(owner_id, updated_at)",
  "CREATE INDEX notes_enrich ON notes(enrich_status)",
  "CREATE TABLE note_revisions (note_id TEXT NOT NULL, revision INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (note_id, revision))",
  "CREATE TABLE qa_threads (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL, title_source TEXT NOT NULL, question TEXT NOT NULL, status TEXT NOT NULL, visibility TEXT NOT NULL, site_id TEXT, sites TEXT NOT NULL DEFAULT '[]', category TEXT, tags TEXT NOT NULL DEFAULT '[]', origin TEXT NOT NULL, questioner TEXT, question_date TEXT, question_channel TEXT, source_conversation_id TEXT, confirmed_post_id TEXT, confirmed_by TEXT, confirmed_at INTEGER, confirmation TEXT, authority TEXT, applicability TEXT, superseded_by TEXT, published_by TEXT, published_at INTEGER, user_fields TEXT NOT NULL DEFAULT '[]', enrich_status TEXT NOT NULL DEFAULT 'pending', created_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, last_seq INTEGER NOT NULL DEFAULT 0)",
  "CREATE INDEX qa_project ON qa_threads(project_id, updated_at)",
  "CREATE INDEX qa_enrich ON qa_threads(enrich_status)",
  "CREATE TABLE qa_posts (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, seq INTEGER NOT NULL, kind TEXT NOT NULL, author_id TEXT NOT NULL, on_behalf TEXT, channel TEXT, said_date TEXT, body TEXT NOT NULL, evidence TEXT NOT NULL DEFAULT '[]', source_conversation_id TEXT, source_run_id TEXT, client_id TEXT, created_at INTEGER NOT NULL, UNIQUE (thread_id, seq))",
  "CREATE UNIQUE INDEX qa_posts_client ON qa_posts(client_id) WHERE client_id IS NOT NULL",
  "CREATE TABLE qa_participants (thread_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, pending INTEGER NOT NULL DEFAULT 0, last_read_seq INTEGER NOT NULL DEFAULT 0, added_by TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (thread_id, user_id))",
  "CREATE INDEX qa_participants_user ON qa_participants(user_id, pending)"
], [
  // v15 (additive, Monitoring Intelligence): the project's report deadline rules (set by a member, citing the governing document), the
  // conversations started for a visit (preparation, post-visit, report), and the dated steps the CRA records (report submitted, approved,
  // follow-up letter sent).
  "CREATE TABLE monitoring_rules (project_id TEXT PRIMARY KEY, rules TEXT NOT NULL, set_by TEXT NOT NULL, set_at INTEGER NOT NULL)",
  "CREATE TABLE visit_links (milestone_id TEXT NOT NULL, conversation_id TEXT NOT NULL, purpose TEXT NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (milestone_id, conversation_id))",
  "CREATE TABLE visit_events (milestone_id TEXT NOT NULL, kind TEXT NOT NULL, date TEXT NOT NULL, note TEXT, by TEXT NOT NULL, at INTEGER NOT NULL)",
  "CREATE INDEX visit_events_milestone ON visit_events(milestone_id, date)"
], [
  // v16 (additive, working-day calendars): the organization's shared country-year public holiday calendars (with their source and
  // retrieval time), every version of a project's monitoring rules, and the deadline and calendar basis in force when a visit step was recorded.
  "CREATE TABLE holiday_calendars (country TEXT NOT NULL, year INTEGER NOT NULL, dates TEXT NOT NULL, source TEXT NOT NULL, retrieved_at INTEGER NOT NULL, loaded_by TEXT NOT NULL, PRIMARY KEY (country, year))",
  "CREATE TABLE monitoring_rules_history (project_id TEXT NOT NULL, rules TEXT NOT NULL, set_by TEXT NOT NULL, set_at INTEGER NOT NULL)",
  "ALTER TABLE visit_events ADD COLUMN basis TEXT"
], [
  // v17 (additive, closure F4): a durable claim for each enrichment of a note revision or Q&A thread, written before any paid dispatch, with
  // the run ids of its utility calls. A claim left running is marked interrupted (cost unknown), never dispatched again automatically.
  "CREATE TABLE enrich_claims (kind TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, run_ids TEXT NOT NULL, claimed_at INTEGER NOT NULL, state TEXT NOT NULL, PRIMARY KEY (kind, id, revision))"
], [
  // v18 (additive, review 2026-12-12 L5): the request identity of an action that starts a conversation from an operational page (e.g. a
  // Protocol Deviation Report from an issue). A repeated submission with the same key returns the conversation it started; a new key is a
  // new, intentional request. Generic over scope, so other operational-page actions reuse it.
  "CREATE TABLE start_requests (user_id TEXT NOT NULL, request_key TEXT NOT NULL, scope TEXT NOT NULL, conversation_id TEXT, state TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, request_key))"
]];


/** `knowledge`: for a Company Knowledge source, the label the agents see (kind, title, version, effective date, applicability). */
export interface SourceFile { versionId: string; documentId: string; name: string; key: string; size: number; sha256: string; role: "template" | "reference"; knowledge?: string; origin?: "user" | "agent" }
export interface KnowledgeMeta { title: string; kind: KnowledgeKind; applicability: string; effectiveFrom: string | null; note: string }
export interface DocumentMeta { title: string; kind: "source" | "template"; scope: "project" | "site"; siteId?: string | null; blinded: boolean; domain?: "project" }

/** Filters of the record query (all optional; applied in SQL after the reader's authorization). Dates are YYYY-MM-DD on contact_date. */
export type RecordFilter = { status?: "approved" | "proposed" | "rejected"; siteIds?: string[]; from?: string; to?: string; methods?: string[]; by?: string; query?: string;
  kinds?: string[]; states?: string[]; open?: boolean; dueBefore?: string; owner?: string; includeStudy?: boolean; categories?: string[]; cursor?: { date: string; id: string }; limit?: number };
export type TimelineFilter = { siteIds?: string[]; includeStudy?: boolean; from?: string; to?: string; types?: string[]; states?: string[]; owner?: string;
  order?: "asc" | "desc"; cursor?: { date: string; key: string }; limit?: number };
/** Owner link set by the CRA: a project member, a confirmed external person, or neither (stated but unlinked, or unassigned). */
export type OwnerChoice = { member: string | null; external: boolean };
/** A shared AI answer's evidence: the exact registered version and location the conversation cited (never the private conversation). */
export type QaPin = { versionId: string; sha256: string; documentName: string; location: string; reference: string };
/** F1: an uncited source of a Mira snapshot (connected to its conversation) and the author's coverage; stored with the pins, never shown. */
export type QaDependency = { versionId: string; documentName: string; dependency: true };
export type QaCoverage = { coverage: { sites?: string[]; unblinded?: boolean } };
export type EnrichResult = { kind: "note" | "qa"; id: string; revision: number; ok: boolean; title?: string | null; summary?: string | null; categories?: string[]; tags?: string[];
  infoType?: string | null; sites?: string[]; meta?: unknown };


export class OrganizationStore extends DurableObject<Env> {
  #ready = false;
  /** Shared helpers for the feature modules (never returned from a public method: RPC callers cannot reach it). */
  readonly #s = storeContext(this.ctx.storage, this.env, <T extends Row = Row>(query: string, ...args: SqlStorageValue[]) => this.#sql<T>(query, ...args), this);

  #sql<T extends Row = Row>(query: string, ...args: SqlStorageValue[]): T[] {
    if (!this.#ready) this.#migrate();
    return this.ctx.storage.sql.exec<T>(query, ...args).toArray();
  }
  #one<T extends Row = Row>(query: string, ...args: SqlStorageValue[]): T | undefined { return this.#sql<T>(query, ...args)[0]; }

  /** Versioned schema: each migration runs once, in order; the version is stored with the data (export and migration stay possible). */
  #migrate() {
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
    const current = Number((sql.exec<{ v: string }>("SELECT v FROM meta WHERE k = 'schema'").toArray()[0]?.v) ?? 0);
    for (let v = current; v < MIGRATIONS.length; v++) {
      this.ctx.storage.transactionSync(() => {
        for (const stmt of MIGRATIONS[v]!) sql.exec(stmt);
        sql.exec("INSERT INTO meta (k, v) VALUES ('schema', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", String(v + 1));
      });
    }
    // Only after every migration committed: a failed one (rolled back) is retried on the next request instead of serving the old schema.
    this.#ready = true;
  }


  // ---- membership and authorization (authoritative here) ------------------------------------------------------------------------------




  // ---- organization lifecycle (platform bootstrap) and invitations ------------------------------------------------------------------

  /** Platform operator bootstrap: creates the organization record and the first owner's invitation. Grants no content access to anyone. */
  async bootstrap(orgId: string, name: string, ownerEmail: string) {
    if (this.#one("SELECT id FROM org")) return fail(409, "organization exists");
    this.#sql("INSERT INTO org (id, name, created_at) VALUES (?, ?, ?)", orgId, name.slice(0, 120), Date.now());
    const inv = id("i");
    this.#sql("INSERT INTO invitations (id, email, org_role, invited_by, created_at, expires_at) VALUES (?, ?, 'owner', 'platform', ?, ?)", inv, ownerEmail.toLowerCase(), Date.now(), Date.now() + INVITATION_TTL_MS);
    this.#s.audit("platform", "org.bootstrap", null, orgId, { ownerInvitation: inv });
    return { ok: true as const, invitationId: inv };
  }
  async info() { const o = this.#one<{ id: string; name: string }>("SELECT id, name FROM org"); return o ? { id: o.id, name: o.name } : null; }
  async indexableVersions() { return Documents.indexableVersions(this.#s); }
  async canRegister(actor: string, projectId: string, meta: DocumentMeta) { return Documents.canRegister(this.#s, actor, projectId, meta); }
  async registerDocument(actor: string, projectId: string, documentId: string, versionId: string, meta: DocumentMeta, v: { name: string; sha256: string; size: number; key: string }) { return Documents.registerDocument(this.#s, actor, projectId, documentId, versionId, meta, v); }
  async listDocuments(actor: string, projectId: string) { return Documents.listDocuments(this.#s, actor, projectId); }
  async readVersion(actor: string, versionId: string, purpose: VersionPurpose) { return Documents.readVersion(this.#s, actor, versionId, purpose); }
  async issue(actor: string, versionId: string, purpose: VersionPurpose, sha256: string, form: "text" | "pdf" | "excerpt" = "text") { return Documents.issue(this.#s, actor, versionId, purpose, sha256, form); }
  async outcome(actor: string, versionId: string, action: "draft.export_failed" | "document.content_failed", detail: unknown) { return Documents.outcome(this.#s, actor, versionId, action, detail); }
  async canManageKnowledge(actor: string) { return Documents.canManageKnowledge(this.#s, actor); }
  async registerKnowledge(actor: string, documentId: string, versionId: string, meta: KnowledgeMeta, v: { name: string; sha256: string; size: number; key: string }) { return Documents.registerKnowledge(this.#s, actor, documentId, versionId, meta, v); }
  async addKnowledgeVersion(actor: string, documentId: string, versionId: string, m: { effectiveFrom: string | null; note: string; applicability?: string },
    v: { name: string; sha256: string; size: number; key: string }) { return Documents.addKnowledgeVersion(this.#s, actor, documentId, versionId, m, v); }
  async retireKnowledge(actor: string, documentId: string, retired: boolean) { return Documents.retireKnowledge(this.#s, actor, documentId, retired); }
  async listKnowledge(actor: string) { return Documents.listKnowledge(this.#s, actor); }

  /** An invitation is open while it is neither accepted, revoked nor expired (PF-05). */
  #openInvitation = (r: { accepted_by: unknown; revoked: unknown; created_at: unknown; expires_at?: unknown }, now = Date.now()) =>
    !r.accepted_by && !r.revoked && now < (r.expires_at == null ? Number(r.created_at) + INVITATION_TTL_MS : Number(r.expires_at));

  async invite(actor: string, email: string, orgRole: OrgRole) {
    if (!this.#s.orgAllows(actor, "org.members")) return DENIED;
    if (!ORG_ROLES.includes(orgRole) || (orgRole === "owner" && this.#s.orgRole(actor) !== "owner")) return fail(400, "invalid role");
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(e) || e.length > 200) return fail(400, "invalid email");
    const inv = id("i");
    const expiresAt = Date.now() + INVITATION_TTL_MS;
    this.#sql("INSERT INTO invitations (id, email, org_role, invited_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)", inv, e, orgRole, actor, Date.now(), expiresAt);
    this.#s.audit(actor, "org.invite", null, inv, { email: e, orgRole, expiresAt });
    return { ok: true as const, invitationId: inv, email: e, expiresAt };
  }
  /** Open invitations addressed to exactly this verified email (an explicit invitation, never a domain match); expired ones are not offered. */
  async pendingInvitations(email: string) {
    const org = await this.info();
    return this.#sql<{ id: string; org_role: string; created_at: number; expires_at: number | null; accepted_by: string | null; revoked: number }>("SELECT * FROM invitations WHERE email = ?", email.toLowerCase())
      .filter((r) => this.#openInvitation(r))
      .map((r) => ({ orgId: org?.id, orgName: org?.name, invitationId: r.id, orgRole: r.org_role, createdAt: r.created_at, expiresAt: r.expires_at ?? r.created_at + INVITATION_TTL_MS }));
  }
  /**
   * Single use, bound to the exact verified email, and checked for revocation and expiry in the same synchronous transaction that consumes
   * it (no await between the check and the write, so a concurrent acceptance or revocation cannot interleave). Accepting again as the same
   * user is answered as already accepted, so the caller can repair a failed Directory link (PF-05).
   */
  async acceptInvitation(invitationId: string, userId: string, verifiedEmail: string, name: string | null) {
    return this.ctx.storage.transactionSync(() => {
      const inv = this.#one<{ email: string; org_role: string; accepted_by: string | null; revoked: number; created_at: number; expires_at: number | null }>("SELECT * FROM invitations WHERE id = ?", invitationId);
      if (!inv || inv.email !== verifiedEmail.toLowerCase()) return NOT_FOUND;
      if (inv.accepted_by === userId && this.#s.stored(userId)) return { ok: true as const, orgRole: inv.org_role, already: true };
      if (!this.#openInvitation(inv)) return NOT_FOUND;
      if (this.#s.stored(userId)) return fail(409, "already a member");
      this.#sql("UPDATE invitations SET accepted_by = ?, accepted_at = ? WHERE id = ?", userId, Date.now(), invitationId);
      this.#sql("INSERT INTO members (user_id, email, name, org_role, status, joined_at) VALUES (?, ?, ?, ?, 'active', ?)", userId, inv.email, name, inv.org_role, Date.now());
      this.#s.audit(userId, "org.join", null, invitationId, { orgRole: inv.org_role });
      return { ok: true as const, orgRole: inv.org_role, already: false };
    });
  }
  /** Revokes an open invitation. Organization admins; an owner invitation only by an owner (the platform operator uses platformRevokeInvitation). */
  async revokeInvitation(actor: string, invitationId: string) {
    if (!this.#s.orgAllows(actor, "org.members")) return DENIED;
    const inv = this.#one<{ org_role: string; accepted_by: string | null; revoked: number; created_at: number; expires_at: number | null }>("SELECT * FROM invitations WHERE id = ?", invitationId);
    if (!inv) return NOT_FOUND;
    if (inv.org_role === "owner" && this.#s.orgRole(actor) !== "owner") return DENIED;
    if (inv.accepted_by || inv.revoked) return fail(409, "the invitation is no longer open");
    this.#sql("UPDATE invitations SET revoked = 1 WHERE id = ?", invitationId);
    this.#s.audit(actor, "org.invitation_revoked", null, invitationId);
    return { ok: true as const };
  }
  /** Platform operator: revoke an open invitation (for example the initial owner invitation). Grants no access. */
  async platformRevokeInvitation(invitationId: string) {
    const inv = this.#one<{ accepted_by: string | null; revoked: number }>("SELECT accepted_by, revoked FROM invitations WHERE id = ?", invitationId);
    if (!inv) return NOT_FOUND;
    if (inv.accepted_by || inv.revoked) return fail(409, "the invitation is no longer open");
    this.#sql("UPDATE invitations SET revoked = 1 WHERE id = ?", invitationId);
    this.#s.audit("platform", "org.invitation_revoked", null, invitationId);
    return { ok: true as const };
  }
  /** Platform operator: a new owner invitation, only while the organization has no active owner (recovery after an expired or revoked one). */
  async platformOwnerInvitation(email: string) {
    if (!this.#one("SELECT id FROM org")) return NOT_FOUND;
    if (this.#one("SELECT user_id FROM members WHERE org_role = 'owner' AND status = 'active'")) return fail(409, "the organization has an active owner");
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(e) || e.length > 200) return fail(400, "invalid email");
    const inv = id("i");
    this.#sql("INSERT INTO invitations (id, email, org_role, invited_by, created_at, expires_at) VALUES (?, ?, 'owner', 'platform', ?, ?)", inv, e, Date.now(), Date.now() + INVITATION_TTL_MS);
    this.#s.audit("platform", "org.owner_invitation", null, inv);
    return { ok: true as const, invitationId: inv, email: e };
  }
  /** Whether this user is an active member (Directory discovery repair; no other information). */
  async isActiveMember(userId: string) { return !!this.#s.orgRole(userId); }

  async members(actor: string) {
    if (!this.#s.orgRole(actor)) return DENIED;
    const admin = this.#s.orgAllows(actor, "org.members");
    return { ok: true as const, members: this.#sql("SELECT user_id, email, name, org_role, status FROM members ORDER BY joined_at")
      .map((m) => admin ? m : { user_id: m.user_id, name: m.name, email: m.email }),
      invitations: admin ? this.#sql<{ id: string; email: string; org_role: string; created_at: number; expires_at: number | null; accepted_by: null; revoked: number }>(
        "SELECT id, email, org_role, created_at, expires_at, accepted_by, revoked FROM invitations WHERE accepted_by IS NULL AND revoked = 0")
        .filter((r) => this.#openInvitation(r)).map(({ accepted_by: _a, revoked: _r, ...r }) => r) : [] };
  }
  /**
   * PF-05. Authorized against the target's STORED role whatever its status (an Admin can neither remove nor reactivate an Owner). Removal
   * ends every project role and site assignment of the member (listed in the audit record) and locks their open conversations; it is
   * refused when it would leave a project without an active PM or the organization without an active owner. Reactivation restores
   * organization membership only: project roles, site assignments and unblinded access are never restored implicitly and must be granted
   * again by whoever holds that authority.
   */
  async setOrgMemberStatus(actor: string, userId: string, status: "active" | "removed") {
    if (!this.#s.orgAllows(actor, "org.members") || actor === userId) return DENIED;
    const target = this.#s.stored(userId);
    if (!target) return NOT_FOUND;
    if (target.org_role === "owner" && this.#s.orgRole(actor) !== "owner") return DENIED;
    if (target.status === status) return { ok: true as const, changed: false };
    if (status === "active") {
      // Reactivation restores organization membership only. Any project role, site assignment, delegation or unblinded access still
      // stored for the member (left behind by the implementation before v3/v4) is cleared in the same transaction, so nothing stale
      // becomes effective again.
      return this.ctx.storage.transactionSync(() => {
        const stale = this.#sql<{ project_id: string; role: string }>("SELECT project_id, role FROM project_members WHERE user_id = ?", userId);
        const staleSites = this.#sql<{ site_id: string }>("SELECT site_id FROM site_assignments WHERE user_id = ?", userId).map((r) => r.site_id);
        this.#sql("DELETE FROM project_members WHERE user_id = ?", userId);
        this.#sql("DELETE FROM site_assignments WHERE user_id = ?", userId);
        this.#sql("UPDATE members SET status = 'active' WHERE user_id = ?", userId);
        this.#s.audit(actor, "org.member_status", null, userId, { status, projectGrantsRestored: false, ...(stale.length || staleSites.length ? { clearedStaleGrants: { projectRoles: stale, siteAssignments: staleSites } } : {}) });
        return { ok: true as const, changed: true, projectGrantsRestored: false };
      });
    }
    if (target.org_role === "owner" && this.#sql("SELECT user_id FROM members WHERE org_role = 'owner' AND status = 'active'").length <= 1) return fail(409, "the organization keeps at least one active owner");
    const roles = this.#sql<{ project_id: string; role: string; unblinded: number; unblinding_authority: number }>("SELECT project_id, role, unblinded, unblinding_authority FROM project_members WHERE user_id = ?", userId);
    const orphaned = roles.filter((r) => r.role === "pm" && this.#s.activePms(r.project_id).every((u) => u === userId)).map((r) => r.project_id);
    if (orphaned.length) return { ok: false as const, status: 409 as const, error: "assign another active PM to these projects first", reason: orphaned.join(", ") };
    const sites = this.#sql<{ site_id: string }>("SELECT site_id FROM site_assignments WHERE user_id = ?", userId).map((r) => r.site_id);
    // PF-03: the access reduction and the invalidation of the conversations it affects commit together.
    this.ctx.storage.transactionSync(() => {
      this.#sql("UPDATE members SET status = 'removed' WHERE user_id = ?", userId);
      this.#sql("DELETE FROM project_members WHERE user_id = ?", userId);
      this.#sql("DELETE FROM site_assignments WHERE user_id = ?", userId);
      this.#s.audit(actor, "org.member_status", null, userId, { status, endedProjectRoles: roles, endedSiteAssignments: sites });
      Conversations.lockRevoked(this.#s, userId);
    });
    return { ok: true as const, changed: true };
  }

  // ---- projects, memberships, sites ------------------------------------------------------------------------------------------------

  async createProject(actor: string, p: { name: string; protocol?: string; blinded?: boolean; restrictBySite?: boolean; pmUserId: string }) {
    if (!this.#s.orgAllows(actor, "project.create")) return DENIED;
    if (!p.name?.trim() || !this.#s.orgRole(p.pmUserId)) return fail(400, "a name and an organization member as PM are required");
    const projectId = id("p");
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO projects (id, name, protocol, blinded, restrict_by_site, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        projectId, p.name.trim().slice(0, 160), p.protocol?.slice(0, 80) ?? null, p.blinded ? 1 : 0, p.restrictBySite ? 1 : 0, actor, Date.now());
      this.#sql("INSERT INTO project_members (project_id, user_id, role, added_by, added_at) VALUES (?, ?, 'pm', ?, ?)", projectId, p.pmUserId, actor, Date.now());
    });
    this.#s.audit(actor, "project.create", projectId, projectId, { pm: p.pmUserId });
    return { ok: true as const, projectId };
  }

  async setProjectMember(actor: string, projectId: string, userId: string, role: ProjectRole | null) {
    const a = this.#s.requireProject(actor, projectId, "project.members");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (role !== null && !PROJECT_ROLES.includes(role)) return fail(400, "invalid role");
    if (!this.#s.orgRole(userId)) return fail(400, "not an organization member");
    // PF-05: only PMs who are active organization members count; a project always keeps one.
    const pms = this.#s.activePms(projectId);
    if (pms.length === 1 && pms[0] === userId && role !== "pm") return fail(409, "a project keeps at least one PM");
    const before = this.#one<{ role: string; unblinded: number }>("SELECT role, unblinded FROM project_members WHERE project_id = ? AND user_id = ?", projectId, userId);
    // CV-01: a role change never carries unblinded access forward (a site-limited unblinded member promoted to a project-wide role would
    // otherwise see blinded material across sites without anyone granting it); the unblinding authority grants it again explicitly.
    const clearsUnblinded = !!before?.unblinded && role !== null && before.role !== role;
    // PF-03: losing execution.approve (role change or removal from the project) durably invalidates every Writer authorization of this
    // user's conversations in this project, even if assistant and source access remain.
    const losesExecution = !!before && projectAllows(before.role as ProjectRole, "execution.approve") && !(role !== null && projectAllows(role, "execution.approve"));
    this.ctx.storage.transactionSync(() => {
      if (losesExecution) this.#sql("UPDATE conversations SET exec_gen = exec_gen + 1 WHERE user_id = ? AND project_id = ?", userId, projectId);
      if (role === null) {
        this.#sql("DELETE FROM project_members WHERE project_id = ? AND user_id = ?", projectId, userId);
        this.#sql("DELETE FROM site_assignments WHERE user_id = ? AND site_id IN (SELECT id FROM sites WHERE project_id = ?)", userId, projectId);
      } else {
        this.#sql(`INSERT INTO project_members (project_id, user_id, role, added_by, added_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(project_id, user_id) DO UPDATE SET role = excluded.role, unblinded = CASE WHEN project_members.role = excluded.role THEN project_members.unblinded ELSE 0 END`,
          projectId, userId, role, actor, Date.now());
      }
      this.#s.audit(actor, "project.member", projectId, userId, { role, ...(clearsUnblinded ? { unblindedCleared: true } : {}), ...(losesExecution ? { executionInvalidated: true } : {}) });
      Conversations.lockRevoked(this.#s, userId);
    });
    return { ok: true as const };
  }

  // CV-01 (owner direction 2026-12-04): there is no organization-level PM recovery in slice 1. Organization Admin or Owner status never
  // authorizes access to an existing project's content, so it cannot designate a PM (itself or anyone) into an existing project. PM
  // transitions are made by the project's own PMs (setProjectMember), which keeps one active PM; recovery of a project whose PMs can no
  // longer act needs an independently authorized, audited procedure that is not built (limitations).

  /** Delegation of unblinding authority: organization owner only, audited. It grants the holder no unblinded access by itself. */
  async setUnblindingAuthority(actor: string, projectId: string, userId: string, on: boolean) {
    if (!this.#s.orgAllows(actor, "unblinding.delegate")) return DENIED;
    if (!this.#s.project(projectId) || !this.#s.member(projectId, userId)) return NOT_FOUND;
    this.ctx.storage.transactionSync(() => {
      this.#sql("UPDATE project_members SET unblinding_authority = ? WHERE project_id = ? AND user_id = ?", on ? 1 : 0, projectId, userId);
      this.#s.audit(actor, "project.unblinding_authority", projectId, userId, { on });
    });
    return { ok: true as const };
  }
  /** Unblinded access: granted only by a delegated unblinding authority of that project, never to oneself; audited. PM status is irrelevant. */
  async setUnblinded(actor: string, projectId: string, userId: string, on: boolean) {
    const me = this.#s.member(projectId, actor);
    if (!me?.authority) return DENIED;
    if (actor === userId && on) return fail(403, "unblinded access cannot be self-granted");
    if (!this.#s.member(projectId, userId)) return NOT_FOUND;
    this.ctx.storage.transactionSync(() => {
      this.#sql("UPDATE project_members SET unblinded = ? WHERE project_id = ? AND user_id = ?", on ? 1 : 0, projectId, userId);
      this.#s.audit(actor, "project.unblinded", projectId, userId, { on });
      if (!on) Conversations.lockRevoked(this.#s, userId);
    });
    return { ok: true as const };
  }

  async createSite(actor: string, projectId: string, s: { institutionId: string; institutionName: string; siteNumber: string }) {
    const a = this.#s.requireProject(actor, projectId, "site.manage");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (!s.institutionId || !s.siteNumber?.trim()) return fail(400, "institution and site number required");
    const siteId = id("s");
    this.#sql("INSERT INTO sites (id, project_id, institution_id, institution_name, site_number, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      siteId, projectId, s.institutionId, s.institutionName.slice(0, 160), s.siteNumber.trim().slice(0, 40), actor, Date.now());
    this.#s.audit(actor, "site.create", projectId, siteId, s);
    return { ok: true as const, siteId };
  }
  async assignSite(actor: string, siteId: string, userId: string, on: boolean) {
    const site = this.#one<{ project_id: string }>("SELECT project_id FROM sites WHERE id = ?", siteId);
    if (!site) return NOT_FOUND;
    const a = this.#s.requireProject(actor, site.project_id, "site.assign");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (!this.#s.member(site.project_id, userId)) return fail(400, "not a project member");
    this.ctx.storage.transactionSync(() => {
      if (on) this.#sql("INSERT OR IGNORE INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, ?, ?)", siteId, userId, actor, Date.now());
      else this.#sql("DELETE FROM site_assignments WHERE site_id = ? AND user_id = ?", siteId, userId);
      this.#s.audit(actor, "site.assign", site.project_id, siteId, { userId, on });
      if (!on) Conversations.lockRevoked(this.#s, userId);
    });
    return { ok: true as const };
  }

  // ---- workspace views (permission-filtered) -----------------------------------------------------------------------------------------

  async workspace(actor: string) {
    const orgRole = this.#s.orgRole(actor);
    if (!orgRole) return DENIED;
    const org = await this.info();
    const projects = this.#sql<{ id: string; name: string; protocol: string | null; role: string; blinded: number; restrict_by_site: number }>(
      "SELECT p.id, p.name, p.protocol, p.blinded, p.restrict_by_site, m.role FROM project_members m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ? ORDER BY p.name", actor);
    const sites = this.#sql("SELECT s.id, s.project_id, s.site_number, s.institution_name FROM site_assignments a JOIN sites s ON s.id = a.site_id WHERE a.user_id = ? ORDER BY s.site_number", actor);
    const conversations = this.#sql("SELECT id, project_id, title, status, status_reason, updated_at FROM conversations WHERE user_id = ? AND status != 'deleted' ORDER BY updated_at DESC LIMIT 20", actor);
    const drafts = this.#sql<{ id: string; project_id: string; title: string; scope: string; version_id: string; meta: string | null; created_at: number }>(
      `SELECT d.id, d.project_id, d.title, d.scope, v.id AS version_id, v.meta, v.created_at FROM documents d JOIN versions v ON v.document_id = d.id
       WHERE d.kind = 'draft' AND d.created_by = ? ORDER BY v.created_at DESC LIMIT 20`, actor)
      .filter((d) => this.#s.canRead(actor, d.version_id))
      .map(({ meta, ...d }) => ({ ...d, needsAttention: meta ? !!(JSON.parse(meta) as { assessment?: { needsAttention?: boolean } }).assessment?.needsAttention : null }));
    return { ok: true as const, org, orgRole, orgActions: (["org.members", "org.audit", "org.usage", "project.create", "unblinding.delegate", "knowledge.manage"] as OrgAction[]).filter((a) => orgAllows(orgRole, a)),
      projects: projects.map((p) => ({ ...p, actions: PROJECT_ACTIONS.filter((a) => projectAllows(p.role as ProjectRole, a)) })), sites, conversations, drafts };
  }

  /**
   * My Workspace / My Actions: across my projects, through the same record query and authorization as every other list (site restriction,
   * blinding, approved records only). `mine`: open actions, issues and milestones the CRA linked to me as owner (never a name match),
   * overdue first. `unlinked`: open actions and issues at my sites (or project-wide) with neither a member link nor an external owner, for
   * members who may link owners. `proposals`: record proposals awaiting my decision in my own conversations. Each list is capped and says so.
   */
  async myWork(actor: string) {
    if (!this.#s.orgRole(actor)) return DENIED;
    const asOf = Records.asOfNow(this.#s), soon = new Date(Date.parse(`${asOf}T00:00:00Z`) + 7 * 86400_000).toISOString().slice(0, 10);
    const CAP = 200;
    const projects = this.#sql<{ id: string; name: string }>("SELECT p.id, p.name FROM project_members m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ? ORDER BY p.name", actor);
    const mine: Record<string, unknown>[] = [], unlinked: Record<string, unknown>[] = [], proposals: Record<string, unknown>[] = [];
    let truncated = false;
    const due = (d: unknown) => (typeof d === "string" ? d : null);
    for (const p of projects) {
      const project = { id: p.id, name: p.name };
      const w = Records.recordWhere(this.#s, actor, p.id, { kinds: ["action", "issue", "milestone"], open: true, owner: actor });
      if (!w) continue;
      const rows = this.#sql(`SELECT r.* FROM records r WHERE ${w.where.join(" AND ")} ORDER BY r.due_date IS NULL, r.due_date, r.id LIMIT ?`, ...w.args, CAP + 1);
      if (rows.length > CAP) truncated = true;
      for (const r of rows.slice(0, CAP)) {
        const d = due(r.due_date);
        mine.push({ project, ...Records.timelineRecord(this.#s, r), date: d, when: !d ? "undated" : d < asOf ? "overdue" : d <= soon ? "soon" : "later" });
      }
      if (projectAllows(w.member.role, "record.approve")) {
        const sites = w.member.sites;
        const u = Records.recordWhere(this.#s, actor, p.id, { kinds: ["action", "issue"], open: true, ...(sites.length ? { siteIds: sites, includeStudy: true } : {}) })!;
        u.where.push("r.owner_member IS NULL", "COALESCE(json_extract(r.content, '$.ownerExternal'), 0) = 0", "COALESCE(json_extract(r.content, '$.assignment'), '') <> 'proposed'");
        const urows = this.#sql(`SELECT r.* FROM records r WHERE ${u.where.join(" AND ")} ORDER BY r.due_date IS NULL, r.due_date, r.id LIMIT ?`, ...u.args, CAP + 1);
        if (urows.length > CAP) truncated = true;
        for (const r of urows.slice(0, CAP)) unlinked.push({ project, ...Records.timelineRecord(this.#s, r), date: due(r.due_date) });
      }
      const pr = Records.recordWhere(this.#s, actor, p.id, { status: "proposed" })!;
      const prow = this.#sql(`SELECT r.* FROM records r WHERE ${pr.where.join(" AND ")} ORDER BY r.proposed_at DESC LIMIT ?`, ...pr.args, CAP + 1);
      if (prow.length > CAP) truncated = true;
      for (const r of prow.slice(0, CAP)) proposals.push({ project, ...Records.timelineRecord(this.#s, r), conversationId: String(r.conversation_id), proposedAt: Number(r.proposed_at) });
    }
    const rank = { overdue: 0, soon: 1, later: 2, undated: 3 } as Record<string, number>;
    mine.sort((a, b) => rank[String(a.when)]! - rank[String(b.when)]! || String(a.date ?? "").localeCompare(String(b.date ?? "")));
    // Q&A waiting on me or with new messages, across my projects (the thread's own state; no Action is created for it).
    const qa = await this.listQa(actor, null, { view: "inbox", limit: 50 });
    return { ok: true as const, asOf, mine, unlinked, proposals, truncated, questions: qa.ok ? qa.threads : [] };
  }

  async projectOverview(actor: string, projectId: string) {
    const project = this.#s.project(projectId);
    const me = project ? this.#s.member(projectId, actor) : null;
    if (!project || !me) return NOT_FOUND;
    const team = this.#sql("SELECT m.user_id, m.role, m.unblinded, m.unblinding_authority, o.name, o.email FROM project_members m JOIN members o ON o.user_id = m.user_id WHERE m.project_id = ? ORDER BY m.role", projectId);
    const sites = this.#sql("SELECT id, institution_id, institution_name, site_number FROM sites WHERE project_id = ? ORDER BY site_number", projectId)
      .map((s) => ({ ...s, assigned: this.#sql("SELECT user_id FROM site_assignments WHERE site_id = ?", s.id as string).map((r) => r.user_id) }));
    return { ok: true as const, project: { id: project.id, name: project.name, protocol: project.protocol, blinded: !!project.blinded, restrictBySite: !!project.restrict_by_site },
      me: { role: me.role, unblinded: me.unblinded, unblindingAuthority: me.authority, sites: me.sites, actions: PROJECT_ACTIONS.filter((a) => projectAllows(me.role, a)) },
      team, sites };
  }

  // ---- document registry ------------------------------------------------------------------------------------------------------------


  // ---- audio and transcripts (ADR-86) ---------------------------------------------------------------------------------------------------

  /**
   * Who may transcribe a registered audio version: a reader of it who may register documents at its access scope (the transcript is
   * registered there, derived from the audio, so it is never readable by anyone who cannot read the audio). Returns what the Worker needs.
   */
  async audioForTranscription(actor: string, versionId: string) { return Recordings.audioForTranscription(this.#s, actor, versionId); }
  async registerTranscript(actor: string, audioVersionId: string, documentId: string, versionId: string, v: { name: string; sha256: string; size: number; key: string }, transcript: Record<string, unknown>) { return Recordings.registerTranscript(this.#s, actor, audioVersionId, documentId, versionId, v, transcript); }
  async transcriptOf(actor: string, versionId: string) { return Recordings.transcriptOf(this.#s, actor, versionId); }
  async addTranscriptVersion(actor: string, baseVersionId: string, versionId: string, v: { name: string; sha256: string; size: number; key: string }, note: string) { return Recordings.addTranscriptVersion(this.#s, actor, baseVersionId, versionId, v, note); }
  async canRecord(actor: string, projectId: string) { return Recordings.canRecord(this.#s, actor, projectId); }
  async registerRecording(actor: string, projectId: string, documentId: string, versionId: string, o: { access: "site" | "project" | "private"; accessSite?: string | null;
    siteMode: "sites" | "study" | "auto"; siteIds: string[]; title?: string | null; contactDate?: string | null; analyze: boolean; keyterms?: string[]; originConversationId?: string | null },
    v: { name: string; sha256: string; size: number; key: string }) { return Recordings.registerRecording(this.#s, actor, projectId, documentId, versionId, o, v); }
  async listRecordings(actor: string, projectId: string, f: { siteIds?: string[]; statuses?: string[]; query?: string; cursor?: { at: number; id: string } | null; limit?: number }) { return Recordings.listRecordings(this.#s, actor, projectId, f); }
  async updateRecording(actor: string, versionId: string, x: { title?: string; contactDate?: string | null; siteMode?: "sites" | "study" | "auto"; siteIds?: string[] }) { return Recordings.updateRecording(this.#s, actor, versionId, x); }
  async confirmRecordingAccess(actor: string, versionId: string, x: { scope: "site" | "project"; siteId?: string | null }) { return Recordings.confirmRecordingAccess(this.#s, actor, versionId, x); }
  async retryRecording(actor: string, versionId: string, mode: "process" | "analyze") { return Recordings.retryRecording(this.#s, actor, versionId, mode); }
  async claimTranscription(actor: string, versionId: string) { return Recordings.claimTranscription(this.#s, actor, versionId); }
  async failRecording(versionId: string, error: string) { return Recordings.failRecording(this.#s, versionId, error); }
  async recordingJob(versionId: string) { return Recordings.recordingJob(this.#s, versionId); }
  async recordingAnalyzing(versionId: string, conversationId: string | null) { return Recordings.recordingAnalyzing(this.#s, versionId, conversationId); }
  async recordingTranscribed(versionId: string) { return Recordings.recordingTranscribed(this.#s, versionId); }
  async describeRecording(actor: string, conversationId: string, d: { title?: string | null; sites: string[]; mentionedSites: string[] }) { return Recordings.describeRecording(this.#s, actor, conversationId, d); }

  // ---- recordings: the direct Communications workflow (ADR-86) -------------------------------------------------------------------------

  async proposeRecord(userId: string, conversationId: string, p: { kind: string; content: unknown; evidence: RecordEvidence[]; runId: string; updates?: string | null; change?: string | null }) { return Records.proposeRecord(this.#s, userId, conversationId, p); }
  async conversationRecords(userId: string, conversationId: string) { return Records.conversationRecords(this.#s, userId, conversationId); }
  async decideRecord(actor: string, recordId: string, d: { action: "approve" | "reject"; content?: unknown; scope?: "project" | "site"; siteId?: string | null;
    siteIds?: string[]; blinded?: boolean; note?: string; acknowledgePrivateSources?: boolean; owner?: OwnerChoice; issue?: string | null; tracks?: { record: string; item: number }[] }) { return Records.decideRecord(this.#s, actor, recordId, d); }
  async assignRecord(actor: string, recordId: string, a: OwnerChoice & { revision: number }) { return Records.assignRecord(this.#s, actor, recordId, a); }
  async listRecords(actor: string, projectId: string, f: RecordFilter = {}) { return Records.listRecords(this.#s, actor, projectId, f); }
  async agentRecords(userId: string, conversationId: string, q: { query?: string; sites?: string[]; from?: string; to?: string; methods?: string[]; kinds?: string[]; states?: string[];
    open?: boolean; dueBefore?: string; limit?: number }) { return Records.agentRecords(this.#s, userId, conversationId, q); }
  async recordHistory(actor: string, recordId: string) { return Records.recordHistory(this.#s, actor, recordId); }
  async getRecord(actor: string, recordId: string) { return Records.getRecord(this.#s, actor, recordId); }
  async recordEvidence(actor: string, recordId: string, reference: string) { return Records.recordEvidence(this.#s, actor, recordId, reference); }

  /**
   * A recording uploaded through Communications or attached in a conversation. Access (who may open it) is chosen separately from the
   * relevant sites (association): one site, project-wide, or private to the uploader until confirmed (the default when Mira is asked to
   * find the sites, and always for a conversation attachment). The row is queued; the store's alarm transcribes it, then optionally starts
   * a conversation that prepares proposals. Nothing is approved automatically.
   */

  /**
   * Claim a recording for transcription (one paid run per recording): queued, uploaded or failed -> transcribing. Refused while another
   * run holds it or once a transcript exists. A transcription left 'transcribing' for 20 minutes is a lost run: recovery records its booking
   * as unknown cost and fails it; a new claim of a recording run before waits only until that recording's own booking is settled.
   */
  /**
   * Think's description of a recording it analyzed (describeRecording): a short title, only when the user gave none, and suggested sites
   * (materially related vs mentioned). Suggestions only: the user confirms sites, and access never changes here.
   */

  /** Background processing of queued recordings (transcription, then optional analysis), one at a time; reschedules itself while work remains. */
  async alarm() {
    const { processRecording } = await import("./audio");
    const org = await this.info();
    if (!org) return;
    // A transcription left running past 20 minutes (a lost invocation) is failed and its entry recorded with UNKNOWN cost (the provider
    // may have billed it). Nothing is repeated automatically: a new transcription needs the user's explicit retry.
    // The recording leaves 'transcribing' only once its booking is recorded as unknown cost in the ledger: a ledger failure leaves it to the
    // next alarm (closure F4/F7: accounting recovery completes before the execution is closed; nothing is dispatched again).
    let recoveryPending = !(await Enrichment.recoverBookings(this.#s));
    // An enrichment claimed but never applied (a lost invocation) is marked interrupted: its provider work may have run, so it is never
    // dispatched again automatically (explicit retry: POST notes/<id>/organize). Its open ledger entries are recorded with unknown cost.
    // Organizational enrichment of notes and Q&A (lightweight models; never blocks or changes access). Failures leave neutral metadata.
    const pending = await this.pendingEnrichment();
    if (pending.length) {
      const { enrich } = await import("./enrich");
      // Claimed synchronously (pending -> running, with run ids) before any dispatch, and a recovery check armed for the claim's expiry.
      const claimed = Enrichment.claimEnrichment(this.#s, pending);
      await this.ctx.storage.setAlarm(Date.now() + STALE_ENRICHMENT_MS + 1000);
      const results = await Promise.all(claimed.map((item) => enrich(this.env, item).catch((e) => ({ kind: item.kind, id: item.id, revision: item.revision, ok: false, meta: { error: String((e as Error).message).slice(0, 160) } }))));
      for (const r of results) await this.applyEnrichment(r as EnrichResult);
      // A failed call may have left its booking open (e.g. a settlement the ledger did not acknowledge): check again shortly.
      if (results.some((r) => !r.ok)) recoveryPending = true;
    }
    for (let i = 0; i < 5; i++) {
      const next = this.#one<{ version_id: string }>("SELECT version_id FROM recordings WHERE status = 'queued' ORDER BY updated_at LIMIT 1");
      if (!next) {
        if ((await this.pendingEnrichment(1)).length) await this.ctx.storage.setAlarm(Date.now() + 1000);
        else {
          // A transcription still running (or lost) is checked again when it would expire, so it can never stay 'transcribing' unseen.
          const t = this.#one<{ at: number }>("SELECT MIN(updated_at) AS at FROM recordings WHERE status = 'transcribing'");
          const e = this.#one<{ at: number }>("SELECT MIN(claimed_at) AS at FROM enrich_claims WHERE state = 'running'");
          const due = [t?.at ? Number(t.at) + STALE_TRANSCRIPTION_MS : null, e?.at ? Number(e.at) + STALE_ENRICHMENT_MS : null].filter((x): x is number => x !== null);
          // Unfinished accounting recovery (a ledger call that failed) is retried in a minute, never in a tight loop.
          if (recoveryPending || this.#one("SELECT 1 FROM enrich_claims WHERE state = 'recovering'")) due.push(Date.now() + RECOVERY_RETRY_MS);
          if (due.length) await this.ctx.storage.setAlarm(Math.max(Math.min(...due) + 1000, Date.now() + 1000));
        }
        return;
      }
      try { await processRecording(this.env, this as never, String(org.id), next.version_id); }
      catch (e) { await this.failRecording(next.version_id, `processing failed: ${String((e as Error).message)}`); recoveryPending = true; }
    }
    await this.ctx.storage.setAlarm(Date.now() + 1000);
  }

  // ---- Notes and Project Q&A (owner direction 2026-12-11; research: docs/research/mira-human-in-the-loop-collaboration-research.md) ------
  // Both live here with the rest of the project's authorization. Organizational metadata (titles, summaries, categories, tags, info type,
  // suggested sites) is applied automatically by the enrichment step and stays editable; a field the user edited is never overwritten.
  // Visibility is chosen by the user and never changed by enrichment. Q&A threads are shared by their participants only until a confirmed
  // answer is explicitly published to the project or one site; shared AI answers are snapshots with version-pinned evidence, never the
  // private conversation, and every reader of a snapshot must be able to read every pinned source.

  async createNote(actor: string, x: { projectId?: string | null; scope: "personal" | "project" | "site"; siteId?: string | null; title?: string | null; body: string; pinned?: boolean; related?: string[] }) { return Notes.createNote(this.#s, actor, x); }
  async updateNote(actor: string, id: string, x: { title?: string; body?: string; categories?: string[]; tags?: string[]; infoType?: string | null; pinned?: boolean; retrieval?: "auto" | "never"; deleted?: boolean }) { return Notes.updateNote(this.#s, actor, id, x); }
  async listNotes(actor: string, f: { projectId?: string | null; scopes?: string[]; siteIds?: string[]; category?: string; query?: string; mine?: boolean; cursor?: { at: number; id: string } | null; limit?: number }) { return Notes.listNotes(this.#s, actor, f); }
  noteViewPublic(actor: string, n: Row) { return Notes.noteViewPublic(this.#s, actor, n); }
  async agentNotes(actor: string, conversationId: string, f: { query?: string; sites?: string[]; personal?: boolean }) { return Notes.agentNotes(this.#s, actor, conversationId, f); }
  async discardNoteSnapshot(actor: string, versionId: string) { return Notes.discardNoteSnapshot(this.#s, actor, versionId); }
  async noteForSnapshot(actor: string, id: string) { return Notes.noteForSnapshot(this.#s, actor, id); }
  async registerNoteSnapshot(actor: string, noteId: string, documentId: string, versionId: string, v: { name: string; sha256: string; size: number; key: string }, expectedRevision: number) { return Notes.registerNoteSnapshot(this.#s, actor, noteId, documentId, versionId, v, expectedRevision); }

  async noteQaAsk(actor: string, threadId: string, conversationId: string) { return Qa.noteQaAsk(this.#s, actor, threadId, conversationId); }
  async createQa(actor: string, projectId: string, x: { origin: "direct" | "manual" | "review"; question: string; title?: string | null; recipients?: string[]; siteIds?: string[];
    questioner?: string | null; questionDate?: string | null; channel?: string | null; answer?: { body: string; onBehalf?: string | null; saidDate?: string | null; channel?: string | null } | null;
    confirmer?: string | null; ai?: { body: string; evidence: QaPin[]; conversationId: string; runId: string; instructions?: string | null } | null; clientId?: string | null }) { return Qa.createQa(this.#s, actor, projectId, x); }
  async postQa(actor: string, threadId: string, x: { kind: "answer" | "recorded_answer" | "comment" | "clarification" | "review_request" | "ai_answer"; body: string; onBehalf?: string | null;
    channel?: string | null; saidDate?: string | null; recipients?: string[]; clientId?: string | null; ai?: { evidence: QaPin[]; conversationId: string; runId: string } | null }) { return Qa.postQa(this.#s, actor, threadId, x); }
  async confirmQa(actor: string, threadId: string, x: { postId: string; authority?: string | null }) { return Qa.confirmQa(this.#s, actor, threadId, x); }
  async publishQa(actor: string, threadId: string, x: { scope: "project" | "site"; siteId?: string | null; applicability?: string | null }) { return Qa.publishQa(this.#s, actor, threadId, x); }
  async supersedeQa(actor: string, threadId: string, by: string) { return Qa.supersedeQa(this.#s, actor, threadId, by); }
  async updateQaMeta(actor: string, threadId: string, x: { title?: string; category?: string | null; tags?: string[]; siteIds?: string[] }) { return Qa.updateQaMeta(this.#s, actor, threadId, x); }
  async getQa(actor: string, threadId: string) { return Qa.getQa(this.#s, actor, threadId); }
  async listQa(actor: string, projectId: string | null, f: { view?: "inbox" | "mine" | "published" | "all"; statuses?: string[]; category?: string; siteIds?: string[]; query?: string; cursor?: { at: number; id: string } | null; limit?: number }) { return Qa.listQa(this.#s, actor, projectId, f); }
  qaSummaryPublic(actor: string, t: Row) { return Qa.qaSummaryPublic(this.#s, actor, t); }
  qaCounts(actor: string, projectId: string) { return Qa.qaCounts(this.#s, actor, projectId); }
  async agentQa(actor: string, conversationId: string, f: { query?: string; sites?: string[] }) { return Qa.agentQa(this.#s, actor, conversationId, f); }

  /**
   * F1 (pilot.4 review): the information scope of a Mira answer shared from a conversation. Besides its resolved citations, Think may have
   * used anything connected to the conversation (cited or not) and the operational records, notes and Q&A its author can read. A snapshot
   * therefore carries (a) every version connected to the conversation as an uncited dependency and (b) its author's coverage where it is
   * narrower than the project (site-restricted projects, unblinded members). Refused when personal notes were given to Think in it.
   */
  /**
   * A new Q&A thread. `direct`: a question to members (no model call). `manual`: a question and answer that happened elsewhere, recorded by
   * the CRA (the answer is a record of what someone said, not their confirmation; a member respondent may be asked to confirm). `review`: a
   * selected Mira answer snapshot (built by the Worker from the conversation turn) sent to reviewers. Only participants can read it.
   */
  /**
   * Confirmation of one answer: 'direct' when the person who gave the answer confirms it (its author, or the member asked to confirm a
   * recorded answer), 'recorded' when someone else records it as the answer, 'reviewed' when a person accepts Mira's answer. The stated
   * authority (PM, Medical Monitor, Sponsor...) is the confirmer's statement; a PM's answer is not by itself a medical decision.
   */
  /**
   * Request identity for actions that start a conversation (review 2026-12-12 L5). claimStart: "new" (the caller starts it, then settles),
   * "done" with the conversation an earlier identical request started, or "pending" while that request is still starting. A key reused for a
   * different action is refused. A claim still pending after two minutes is taken over (its request died before settling).
   */
  claimStart(actor: string, key: string, scope: string) {
    const row = this.#one<{ scope: string; state: string; conversation_id: string | null; created_at: number }>("SELECT scope, state, conversation_id, created_at FROM start_requests WHERE user_id = ? AND request_key = ?", actor, key);
    if (row && row.scope !== scope) return fail(409, "this request key was used for a different action");
    if (row?.state === "done" && row.conversation_id && this.#one("SELECT 1 FROM conversations WHERE id = ? AND user_id = ?", row.conversation_id, actor))
      return { ok: true as const, state: "done" as const, conversationId: row.conversation_id };
    if (row?.state === "pending" && Date.now() - row.created_at < 120_000) return { ok: true as const, state: "pending" as const };
    this.#sql("INSERT OR REPLACE INTO start_requests (user_id, request_key, scope, conversation_id, state, created_at) VALUES (?, ?, ?, NULL, 'pending', ?)", actor, key, scope, Date.now());
    return { ok: true as const, state: "new" as const };
  }
  /** Settles a claim: the conversation it started, or released (null) so that a retry with the same key may start again. */
  settleStart(actor: string, key: string, conversationId: string | null) {
    if (conversationId) this.#sql("UPDATE start_requests SET state = 'done', conversation_id = ? WHERE user_id = ? AND request_key = ?", conversationId, actor, key);
    else this.#sql("DELETE FROM start_requests WHERE user_id = ? AND request_key = ? AND state = 'pending'", actor, key);
    return { ok: true as const };
  }
  /**
   * Q&A counts for the project overview (review 2026-12-12 M3): every thread the reader may read in the project (same readability as listQa's
   * "all" view, checked per row), counted by status, plus the threads waiting on the reader. Not paged, so counts never stop at the first page.
   */

  async pendingEnrichment(limit = 8) { return Enrichment.pendingEnrichment(this.#s, limit); }
  async retryEnrichment(actor: string, kind: "note" | "qa", id: string) { return Enrichment.retryEnrichment(this.#s, actor, kind, id); }
  async applyEnrichment(r: EnrichResult) { return Enrichment.applyEnrichment(this.#s, r); }
  /**
   * Accounting recovery (closure F4/F7), one invariant for transcription and enrichment: a ledger booking whose execution is no longer
   * active (its recording is not transcribing, or is stale; its enrichment claim is no longer running, or is stale) is recorded as unknown
   * cost. A stale execution is closed (recording failed, note or thread interrupted) at once, but its recovery is complete only once the
   * ledger has acknowledged every such booking; until then this returns false and the alarm retries. Repeating it is safe (an entry
   * already settled, e.g. after a lost acknowledgement, is left as it is) and it never dispatches anything.
   */

  // ---- Monitoring Intelligence (owner direction 2026-12-11): visits are approved site-level visit milestones; their workspace gathers what
  // the reader may already see (site records, Q&A, notes, recordings, earlier visits, documents made for the visit) and the report deadlines
  // computed from the project's own monitoring rules. Preparation, post-visit records and report drafting are ordinary conversations
  // linked to the visit; drafts, reviews and approvals stay in the Document Workspace.

  async monitoringRules(actor: string, projectId: string) { return Monitoring.monitoringRules(this.#s, actor, projectId); }
  async holidayCalendars(actor: string, country?: string | null) { return Monitoring.holidayCalendars(this.#s, actor, country); }
  async saveHolidayCalendar(actor: string, c: CalendarYear) { return Monitoring.saveHolidayCalendar(this.#s, actor, c); }
  async setMonitoringRules(actor: string, projectId: string, rules: MonitoringRules) { return Monitoring.setMonitoringRules(this.#s, actor, projectId, rules); }
  async monitoringOverview(actor: string, projectId: string, f: { siteIds?: string[]; from?: string | null; to?: string | null } = {}) { return Monitoring.monitoringOverview(this.#s, actor, projectId, f); }
  async visitWorkspace(actor: string, milestoneId: string) { return Monitoring.visitWorkspace(this.#s, actor, milestoneId); }
  async visitContext(actor: string, milestoneId: string) { return Monitoring.visitContext(this.#s, actor, milestoneId); }
  async linkVisitConversation(actor: string, milestoneId: string, conversationId: string, purpose: string) { return Monitoring.linkVisitConversation(this.#s, actor, milestoneId, conversationId, purpose); }
  async addVisitEvent(actor: string, milestoneId: string, x: { kind: string; date: string; note?: string | null }) { return Monitoring.addVisitEvent(this.#s, actor, milestoneId, x); }
  /**
   * Every delivery of monitoring rules (current rules, overview, visit workspace, audit details) goes through here. The governing source's
   * name, location and quotation are issued only to a reader who can open that source now; a quotation stored without its source document
   * (before the closure F2 check) is unverified content and never issued. Rule values and the user's own note stay.
   */


  /**
   * Access to one version, decided from the current records (a pinned version never overrides current permissions). PF-04: the editable
   * bytes of a DRAFT are served only through the export purpose (draft.export, DRAFT-labelled); a reader without export permission reviews a
   * draft through its metadata and the read-only text view ("review": draft.review or draft.export). "view" serves the bytes of non-draft
   * documents; "meta" the metadata. Pure decision, no audit.
   */
  /**
   * The authorization at the START of a version request (before the Worker reads any byte): the decision, plus the export attempt or denial
   * audit. Nothing is issued here: the Worker reads and verifies the bytes, then asks issue() for the final decision (PF-04).
   */
  /**
   * PF-03/PF-04: the FINAL decision for one content-bearing version response, made after the Worker's I/O (R2 read, digest verification,
   * text extraction) and immediately before the response is returned, with its audit event in the same synchronous step: the issued
   * export (`draft.export`), the review view, a blinded read, or the denial when access changed during the I/O. `sha256` is the digest the
   * Worker verified; it must still be the registered one. This is the linearization point of the response: a revocation committed before it
   * suppresses the response; one committed after it is after issuance (not withdrawn).
   */
  /**
   * PF-01: a version's Writer metadata as this actor may see it. The run and proposal identifiers link a draft to the private conversation it
   * came from; they are kept only for the draft's creator (whose conversation it is), never for other readers of a shared draft.
   */

  // ---- Company Knowledge (slice 2) ---------------------------------------------------------------------------------------------------
  // Organization-scoped registry documents: SOPs, working files and company templates. Owners and admins register, version and retire
  // them; every active member reads them and may select a current one as a conversation source, from where the existing Think, Reader and
  // Writer paths use it like any other registry version (pinned by version and digest). Versions are immutable; a retired document stays
  // readable (conversations that pinned it keep working) but cannot be selected for new work.


  // ---- private conversations --------------------------------------------------------------------------------------------------------

  async createConversation(actor: string, projectId: string, title: string, versionIds: string[], caseId: string) { return Conversations.createConversation(this.#s, actor, projectId, title, versionIds, caseId); }
  async discoverDocuments(actor: string, conversationId: string, opts: { query?: string; includeHistory?: boolean } = {}, candidates: KnowledgeCandidate[] = []) { return Conversations.discoverDocuments(this.#s, actor, conversationId, opts, candidates); }
  async attachSource(actor: string, conversationId: string, versionId: string) { return Conversations.attachSource(this.#s, actor, conversationId, versionId); }
  async conversationAccess(actor: string, conversationId: string, action: "assistant.use" | "execution.approve" = "assistant.use") { return Conversations.conversationAccess(this.#s, actor, conversationId, action); }
  async agentAccess(userId: string, conversationId: string, use: { purpose: "think.stage" | "think.discover" | "think.open" | "think.dispatch" | "reader.read" | "reader.check" | "writer.admit" | "writer.stage" | "writer.continue" | "delivery";
    sources?: { key: string; sha256: string }[]; audit?: boolean; execGen?: number }): Promise<{ ok: true; versionIds: string[]; execGen: number } | { ok: false; reason: string }> { return Conversations.agentAccess(this.#s, userId, conversationId, use); }
  async recordAgentUse(userId: string, conversationId: string, use: { purpose: string; kind: "staged" | "read"; sources: { key: string; sha256: string }[] }) { return Conversations.recordAgentUse(this.#s, userId, conversationId, use); }
  async readerAccess(userId: string, conversationId: string, source?: { key: string; sha256: string }): Promise<{ ok: true; versionId: string | null } | { ok: false; reason: string }> { return Conversations.readerAccess(this.#s, userId, conversationId, source); }
  async touchConversation(conversationId: string) { return Conversations.touchConversation(this.#s, conversationId); }
  async listConversations(actor: string, projectId: string) { return Conversations.listConversations(this.#s, actor, projectId); }
  async deleteConversation(actor: string, conversationId: string) { return Conversations.deleteConversation(this.#s, actor, conversationId); }

  /**
   * A version a conversation of this project may use as a source, decided from the current records: readable by the actor now, a document
   * of this project or the organization's Company Knowledge, and not a Mira-produced draft (ADR-66, ADR-70 decision 2). Null otherwise.
   */

  /**
   * ADR-70: the metadata catalog Mira searches during a turn of this conversation: the project's documents and the organization's Company
   * Knowledge the owner can read now, drafts excluded; the current version of each (with `includeHistory`, every version and retired
   * company documents). Metadata only: returning an entry grants no access to its content and is not evidence; nothing is attached or
   * audited here. `connected` marks the versions already sources of this conversation.
   */

  /**
   * ADR-70: connects one version to this conversation when Mira opens it during a turn (append-only; a version already connected is
   * returned as it is). The same rules as a user selection (#usableSource), checked now; historical versions are allowed. The conversation
   * keeps at most CONVERSATION_SOURCES versions: at the limit nothing is evicted or replaced and the caller is told why. A file name already
   * used by another version gets a version suffix, so every source keeps one citation name. Audited as an attachment, not as a reading.
   */

  /**
   * PF-03: an access change takes effect on the conversation durably at the moment it is made. Every open conversation of the affected
   * user whose access no longer holds is locked now, in the same request as the change, so a later restoration (revoke, then restore,
   * before the user's next operation) can never reopen a context that contained the revoked material.
   */

  /**
   * The gate for every conversation operation: owner only (no role, organization admin or platform operator sees another user's private
   * conversation); open; the owner still a project member allowed to use the assistant (and, for execution, to approve it); and every source
   * still readable by the owner NOW. A conversation whose sources or membership were revoked is locked for good (by the access change
   * itself, and here as a fallback), so its history cannot be used to reach revoked content. Checked before every operation and again
   * after the operation's work and before its result is delivered (PF-03).
   */

  /**
   * The one authorization at every agent-use boundary of a product conversation (PF-03, PF-07): Think staging its sources at turn start,
   * each Reader selection (before the container starts, again before the bytes are staged and again before its result is returned), and
   * Writer admission and staging. The conversation must be open and owned by this user, the user must still hold assistant.use (and
   * execution.approve for the Writer) and read every conversation source now. Every registry storage key given must be a source version of
   * this conversation with that exact digest. A revoked conversation is locked here (durably). With `audit`, the AUTHORIZATION of agent
   * access to blinded source versions is recorded as `blinded.access_authorized` (purpose, conversation, version). It is not a record that
   * the bytes were staged or read: the agent records that separately, after it happened (recordAgentUse; PF-07).
   * "writer.continue" is the running Writer's periodic check (its guard): a refusal cancels the run (PF-03).
   */
  /**
   * PF-07: the record of an agent's ACTUAL use of blinded source versions, made by the agent after it happened: "staged" (the bytes were
   * placed into the agent's environment: Think's workspace or the Writer's container) or "read" (the Reader returned a reading of it).
   * Only blinded versions that are sources of this conversation are recorded. Records a fact; authorizes nothing.
   */
  /**
   * The original-reader boundary (DocumentAgent, before any container or parser work): agentAccess with purpose "reader.read" (audited) for
   * a registry original, or for the delivered draft of one of the conversation's own production runs when no key is given.
   */

  /** An audit event recorded by the Worker for an action it performed after this store authorized it (no content, metadata only). */

  // ---- Operational Records: Contact Log (schema 10) ----------------------------------------------------------------------------------
  // Proposed by Think in its owner's private conversation (proposeRecord, through the agent with the conversation's own authorization);
  // visible only to that owner until the owner approves it (record.approve). Approved records are shared project knowledge: read by any
  // project member whose site assignment and blinding admit the record's ACCESS scope, and found by Think in that member's other
  // conversations (agentRecords). Raw conversation history is never shared: only the approved record and its cited registry versions.
  // Retrieval is a filtered, authorization-aware SQL query with cursor pagination (multicenter projects); nothing loads a whole project.

  /**
   * Whether the CRA changed what Think proposed for the CURRENT revision: compared with the proposal that produced it (the latest applied
   * update, else the record's own proposal). Owner links are the CRA's by design and do not count as an edit of the content.
   */
  /**
   * The widest ACCESS scope the record's sources allow (null: they span sites). A personal source (task upload or private draft) never
   * lifts the constraint: its own site and the scopes of everything it was derived from still count, so acknowledging a private source can
   * narrow the record but never widen it past a restricted source (pre-release review, 2026-12-11).
   */
  /**
   * Site associations suggested for the CRA: `selected` (preselected) are the sites the record is materially about and the sites of the
   * cited sources; `candidates` are sites only mentioned in passing or of uncertain relevance, offered unticked. Neither changes access.
   */
  /**
   * A citation borrowed from an approved record (`rec-<id>:ev-NNNN`): the record (or the applied update proposal that added it, whose
   * record is its target) must be approved and readable by the actor; the cited version must be readable too.
   */
  /**
   * Think's proposal, through the conversation's own authorization. A bare reference must be a citation of this conversation's connected,
   * non-excluded source; `rec-<id>:ev-NNNN` must be evidence of an approved record the user can read. Bare references of operational
   * records are stored qualified with the proposal's id. `updates` proposes a new revision of an existing approved record.
   */
  /**
   * The owner's decision on a proposal: approve (optionally with edited content, a narrower access scope, the sites it concerns, or
   * blinding) or reject. A record citing a personal source (a task upload) is never promoted silently: the CRA must acknowledge that
   * other members cannot open that source and choose the scope. The access scope may never be wider than the sources (and borrowed
   * records) allow; blinding is inherited. Site associations are validated project sites; they do not change access. An update keeps its
   * record's access scope and blinding, applies only to the revision it was proposed against, and keeps every approved content as a revision.
   */
  /**
   * The as-of date for actual-date checks and overdue counts: today (Korea), or MIRA_SYNTHETIC_AS_OF (YYYY-MM-DD) in the trusted
   * company-test environment only, for synthetic scenarios dated ahead of the calendar.
   */
  /**
   * The CRA links, changes or removes a record's owner (a new revision; the stated owner wording is kept). A pending update proposed
   * against the previous revision then no longer applies (409), as for any other change.
   */
  /**
   * The reader's authorization and the shared filters, as SQL over `records r` (approved, current records only). Every list, count and
   * Timeline query goes through it, so a site-limited or blinded reader never counts what they could not open.
   */
  /**
   * The one record query: project, then the reader's authorization IN SQL (record access scope against the reader's site assignments,
   * blinding), then the filters (kinds, states, associated sites, sort-date range, due date, methods, proposer or approver, words), newest
   * first, with a cursor. Approved records are shared; proposed and rejected ones are listed only for their own proposer. Update proposals
   * are never listed as records.
   */
  /**
   * The Project Workbook's data (deterministic export, 2026-12-11; complete-or-refused since the 2026-12-12 review): the approved records,
   * visits and Q&A threads the exporting user may read, through the same readers as the screens (#queryRecords, monitoringOverview, listQa),
   * so site access and blinding apply unchanged. Only the requested datasets are read (one CSV sheet reads only its own); optional site and
   * date filters narrow it. An export is never truncated: when a dataset exceeds its bound (records 5000, Q&A 2000) the request is refused
   * with 413 and how to narrow it. The caller records the export (recordExport) only after the file is built.
   */
  async projectExportData(actor: string, projectId: string, f: { datasets: ExportDataset[]; siteIds?: string[]; from?: string | null; to?: string | null }) { return Timeline.projectExportData(this.#s, actor, projectId, f); }
  async recordExport(actor: string, projectId: string, detail: Record<string, unknown>) { return Timeline.recordExport(this.#s, actor, projectId, detail); }
  async timeline(actor: string, projectId: string, f: TimelineFilter) { return Timeline.timeline(this.#s, actor, projectId, f); }
  async timelineSummary(actor: string, projectId: string, f: { siteIds?: string[] } = {}) { return Timeline.timelineSummary(this.#s, actor, projectId, f); }
  /**
   * Think's discovery of approved records in the user's project, from any conversation (owner decision 2026-12-11: approved records are
   * shared project knowledge). Under the conversation's own authorization; structured filters plus words; only approved records the user
   * may read; at most 10 per call; audited.
   */
  /**
   * The Timeline: dated facets of approved records (record_dates) and shared document events (a version registered; a formal review
   * approved), newest first or oldest first, one page per call with a cursor. Records go through #recordWhere (the reader's site and
   * blinding); document events cover project and site documents only (never personal uploads, unshared drafts or company knowledge) and
   * each is checked with #canRead. System timestamps are placed on the Korean calendar day. Owner and state filters select records only.
   */
  /**
   * The project overview: per site (and study level), the open issues, open actions and overdue actions and milestones the reader may see,
   * plus every milestone (planned, revised and actual dates) for the overview and the site comparison. `today` is the Korean calendar day.
   */

  async record(actor: string, action: string, projectId: string | null, target: string | null, detail?: unknown) { this.#s.audit(actor, action, projectId, target, detail); }


  /**
   * Basic lifecycle: open -> locked (revocation) -> deleted. Deletion removes the conversation from every product view and API at once.
   * The Think session content itself is retained by the platform until session purge exists (limitations: required before genuine
   * multi-user operational use); no product route can reach it.
   */

  // ---- drafts: publication of a Writer output into the registry, review, sharing ----------------------------------------------------

  async publishDraft(actor: string, conversationId: string, d: { runId: string; documentId: string; versionId: string; title: string; name: string; sha256: string; size: number; key: string; derivedFrom: string[]; meta: unknown; execGen?: number }) { return Drafts.publishDraft(this.#s, actor, conversationId, d); }
  async draftOrigin(actor: string, versionId: string) { return Drafts.draftOrigin(this.#s, actor, versionId); }
  async recordDocumentRun(actor: string, versionId: string, runId: string, role: "judge" | "revision", request: Record<string, unknown>) { return Drafts.recordDocumentRun(this.#s, actor, versionId, runId, role, request); }
  async setSourceControl(actor: string, conversationId: string, versionId: string, x: { excluded?: boolean; required?: boolean; template?: boolean }) { return Drafts.setSourceControl(this.#s, actor, conversationId, versionId, x); }
  async sourceControls(actor: string, conversationId: string) { return Drafts.sourceControls(this.#s, actor, conversationId); }
  async canRegisterTask(actor: string, conversationId: string) { return Drafts.canRegisterTask(this.#s, actor, conversationId); }
  async registerTaskDocument(actor: string, conversationId: string, documentId: string, versionId: string, kind: "source" | "template", v: { name: string; sha256: string; size: number; key: string }) { return Drafts.registerTaskDocument(this.#s, actor, conversationId, documentId, versionId, kind, v); }
  async dropDocumentRun(actor: string, runId: string) { return Drafts.dropDocumentRun(this.#s, actor, runId); }
  async documentLifecycle(actor: string, versionId: string) { return Drafts.documentLifecycle(this.#s, actor, versionId); }
  async pendingRevisions(actor: string, documentId: string) { return Drafts.pendingRevisions(this.#s, actor, documentId); }
  async publishRevision(actor: string, d: { runId: string; versionId: string; name: string; sha256: string; size: number; key: string; derivedFrom: string[]; meta: Record<string, unknown>; execGen?: number }) { return Drafts.publishRevision(this.#s, actor, d); }
  async startUploadedDocument(actor: string, conversationId: string, d: { sourceVersionId: string; documentId: string; versionId: string; key: string; title: string }) { return Drafts.startUploadedDocument(this.#s, actor, conversationId, d); }
  async setFinalVersion(actor: string, versionId: string, final: boolean) { return Drafts.setFinalVersion(this.#s, actor, versionId, final); }
  async connectSource(actor: string, conversationId: string, versionId: string) { return Drafts.connectSource(this.#s, actor, conversationId, versionId); }
  async draftForRun(actor: string, runId: string) { return Drafts.draftForRun(this.#s, actor, runId); }
  async reviewDraft(actor: string, versionId: string, note: string) { return Drafts.reviewDraft(this.#s, actor, versionId, note); }
  async reviewsOf(actor: string, versionId: string) { return Drafts.reviewsOf(this.#s, actor, versionId); }
  async requestReview(actor: string, versionId: string, scope: string) { return Drafts.requestReview(this.#s, actor, versionId, scope); }
  async decideReview(actor: string, requestId: string, decision: "approved" | "changes_requested", note: string) { return Drafts.decideReview(this.#s, actor, requestId, decision, note); }
  async withdrawReview(actor: string, requestId: string) { return Drafts.withdrawReview(this.#s, actor, requestId); }
  async reviewRequests(actor: string, filter: { versionId?: string; projectId?: string; mine?: boolean }) { return Drafts.reviewRequests(this.#s, actor, filter); }
  async shareDraft(actor: string, documentId: string) { return Drafts.shareDraft(this.#s, actor, documentId); }
  /**
   * The working document behind a draft version the actor can read: its generating run (null for an uploaded first version), conversation,
   * digest, name and, for an uploaded first version, the conversation source it copies (the case file a Judge or revision stages). Or null.
   */


  /**
   * The user's control of one conversation source: exclude (or include again), required reading, and template selection (at most one per
   * conversation; selecting another replaces it). Excluding clears required and template. Applies to tasks started from now on; earlier
   * versions keep the sources they were made from. No approval step: the conversation owner decides.
   */


  /**
   * A task-specific upload: a document for this conversation's task only (scope 'user', readable by its uploader alone, connected to this
   * conversation). It is not registered in the project or the company knowledge and is never indexed for search.
   */


  /**
   * The Document Workspace view of one working document: every version the actor can read (number, parent, author or generating run,
   * time, request, the runs that concern it) and the final designation. Older versions stay readable; nothing is overwritten.
   */


  /**
   * Publishes a succeeded revision as the NEXT immutable version of the same working document, with its actual parent (idempotent by run).
   * As the first draft: personal, derived from the parent's sources and every source staged for the run (all of the conversation's), and
   * only under the execution authorization the run was admitted with (PF-03).
   */

  /**
   * An uploaded document enters the same lifecycle: its working document's first version is a byte copy (own key) of a source connected to
   * the conversation; the registered original stays unchanged. Personal to the conversation owner, derived from that source.
   */




  // ---- formal review workflow (slice 2) -----------------------------------------------------------------------------------------------
  // A review request pins one shared draft version by id and digest. Only a Reviewer/QA (draft.approve) who can read that version now, and
  // who is neither the requester nor the draft's author, decides it: approved (formal approval of that exact version; not release, issuance
  // or transmission) or changes requested (with a reason). The requester may withdraw an open request. One open request per version.
  // Nothing here needs the user to list reference documents or assign their purposes: a request carries the draft and an optional scope.

  /**
   * Review requests the actor may see: of one version (its full history, newest first), of one project (the PM queue), or the actor's own
   * queue across projects. A queue is a workspace, not a history list: open requests come first, and the display limit is applied only
   * after the read check and queue eligibility, so newer closed or unreadable requests can never hide actionable pending work.
   */


  // ---- usage and audit ---------------------------------------------------------------------------------------------------------------

  /**
   * PF-07. Which conversations' runs the actor may see usage for, with their attribution (organization implicit, project, user,
   * conversation, case). The Worker derives the amounts from those cases' ledgers, the authoritative settlement records, so usage never
   * depends on a conversation being reopened, and deleted or locked conversations stay attributed. Organization usage needs org.usage;
   * project usage needs usage.read; any other project member sees only their own conversations, without user attribution.
   */
  async usageScope(actor: string, projectId?: string) { return Activity.usageScope(this.#s, actor, projectId); }
  async activityCases() { return Activity.activityCases(this.#s); }
  async auditLog(actor: string, projectId?: string) { return Activity.auditLog(this.#s, actor, projectId); }
  async exportRecords(actor: string) { return Activity.exportRecords(this.#s, actor); }
  /**
   * PF-01: one audit event as this actor may see it. Audit permission is permission to see that actions happened, not to inspect what
   * they touched: a referenced record (target or any id in the detail) is shown only when the actor could reach it through the ordinary
   * APIs now: a conversation only its owner, a version only when readable (scope and blinding), a document when one of its versions is.
   * Detail is shown only when every record it references is visible; identifiers that link an event to a private conversation (run, case,
   * conversation, sources) are shown only when that conversation is the actor's own. Organization structure (users, projects, sites,
   * invitations) is visible to whoever may see the event.
   */


  /**
   * PF-01. Portability export for an organization owner, with an explicit boundary: organization ownership grants no access to project
   * content, private conversations or blinded information, so every content-bearing field is authorized record by record against what the
   * exporting owner could reach through the ordinary APIs NOW, with explicit field allowlists:
   * - organization structure: organization, members, invitations, projects, project roles, sites, site assignments;
   * - documents and versions the owner can read (title, file name, digest, storage key, derivation, Writer metadata as #metaFor shows it).
   *   A version's run and conversation linkage is included only when that conversation is the owner's own;
   * - reviews of those versions;
   * - the owner's own conversations, each with only the sources the owner can read now (a locked conversation's revoked sources are not
   *   listed, not even by name);
   * - audit events through #eventView (targets and details only where the referenced records are visible to the owner; details of project
   *   events only where the owner holds audit.read, of organization events only with org.members).
   * No R2 bytes are included. There is no privileged export of other members' material.
   */
  /** The schema version stored with this organization's data (PF-11 compatibility check; metadata only). */
  async storedSchema() { this.#sql("SELECT 1"); return Number(this.#one<{ v: string }>("SELECT v FROM meta WHERE k = 'schema'")?.v ?? 0); }
}


const PROJECT_ACTIONS: ProjectAction[] = ["doc.read", "doc.register", "assistant.use", "execution.approve", "draft.review", "draft.export", "draft.share", "draft.approve", "record.approve", "project.members", "site.manage", "site.assign", "audit.read", "usage.read"];

