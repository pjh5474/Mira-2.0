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

export type Fail = { ok: false; status: 400 | 403 | 404 | 409; error: string };
/** Project Workbook datasets (record kinds plus visits and Q&A) and their bounds: beyond a bound an export is refused, never truncated. */
export type ExportDataset = "contact_log" | "issue" | "action" | "decision" | "milestone" | "visits" | "qa";
export const EXPORT_RECORD_LIMIT = 5000, EXPORT_QA_LIMIT = 2000;
const inRange = (d: string, from?: string | null, to?: string | null) => (!from || d >= from) && (!to || d <= to);
const fail = (status: Fail["status"], error: string): Fail => ({ ok: false, status, error });
const DENIED = fail(403, "not permitted");
const NOT_FOUND = fail(404, "not found");
const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
type Row = Record<string, SqlStorageValue>;

/** `knowledge`: for a Company Knowledge source, the label the agents see (kind, title, version, effective date, applicability). */
export interface SourceFile { versionId: string; documentId: string; name: string; key: string; size: number; sha256: string; role: "template" | "reference"; knowledge?: string; origin?: "user" | "agent" }
/** ADR-70: the most distinct document versions one conversation can use (selected by the user and opened by Mira together). */
export const CONVERSATION_SOURCES = 60;
/** At most this many catalog entries are returned per search; the agent narrows the query for more. */
const DISCOVERY_RESULTS = 40;
type VersionPurpose = "view" | "meta" | "export" | "review";
/** Company Knowledge kinds: a procedure (SOP), a working file (guidance, checklist, work instruction) or a blank company template. */
export type KnowledgeKind = "sop" | "working_file" | "template";
export const KNOWLEDGE_KINDS: readonly KnowledgeKind[] = ["sop", "working_file", "template"];
export interface KnowledgeMeta { title: string; kind: KnowledgeKind; applicability: string; effectiveFrom: string | null; note: string }
export interface DocumentMeta { title: string; kind: "source" | "template"; scope: "project" | "site"; siteId?: string | null; blinded: boolean; domain?: "project" }

/** Filters of the record query (all optional; applied in SQL after the reader's authorization). Dates are YYYY-MM-DD on contact_date. */
export type RecordFilter = { status?: "approved" | "proposed" | "rejected"; siteIds?: string[]; from?: string; to?: string; methods?: string[]; by?: string; query?: string;
  kinds?: string[]; states?: string[]; open?: boolean; dueBefore?: string; owner?: string; includeStudy?: boolean; categories?: string[]; cursor?: { date: string; id: string }; limit?: number };
export type TimelineFilter = { siteIds?: string[]; includeStudy?: boolean; from?: string; to?: string; types?: string[]; states?: string[]; owner?: string;
  order?: "asc" | "desc"; cursor?: { date: string; key: string }; limit?: number };
/** Owner link set by the CRA: a project member, a confirmed external person, or neither (stated but unlinked, or unassigned). */
export type OwnerChoice = { member: string | null; external: boolean };
/** The product's calendar day for system timestamps and overdue checks (Korea). */
export const seoulDate = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
/** A record's copy of a cited evidence record; `record` when it was borrowed from an approved record (rec-<id>:ev-NNNN). */
type StoredEvidence = RecordEvidence & { record?: string };
/** A shared AI answer's evidence: the exact registered version and location the conversation cited (never the private conversation). */
export type QaPin = { versionId: string; sha256: string; documentName: string; location: string; reference: string };
/** F1: an uncited source of a Mira snapshot (connected to its conversation) and the author's coverage; stored with the pins, never shown. */
export type QaDependency = { versionId: string; documentName: string; dependency: true };
export type QaCoverage = { coverage: { sites?: string[]; unblinded?: boolean } };
type QaEvidence = QaPin | QaDependency | QaCoverage;
export type EnrichResult = { kind: "note" | "qa"; id: string; revision: number; ok: boolean; title?: string | null; summary?: string | null; categories?: string[]; tags?: string[];
  infoType?: string | null; sites?: string[]; meta?: unknown };
type RecordSource = { versionId: string; recordId?: string; name: string; visibility: "personal" | "project" | "site" | "company"; siteId: string | null; site: string | null; blinded: boolean; taskUpload: boolean };

/** The text of a note snapshot document (the same in preparation and registration). */
export const noteSnapshotText = (title: string, body: string) => `# ${title}\n\n${body}\n`;
/** A transcription still marked running after this long belonged to a lost invocation. */
const STALE_TRANSCRIPTION_MS = 20 * 60_000;
/** An enrichment claim not applied within 10 minutes is a lost invocation (its utility calls take seconds). */
const STALE_ENRICHMENT_MS = 10 * 60_000;
/** A failed ledger call during recovery is retried after a minute. */
const RECOVERY_RETRY_MS = 60_000;
/** The ledger label of an enrichment call (claimed run ids, closure F4). */
/** Organization that can never run here (utility models not enabled in this environment) ends as "off", with no retry offered; a transient
 *  reason (paid execution switched off for a while, the Gateway not configured) stays "failed", so the note can be organized again later. */
const enrichOff = (r: { meta?: unknown }) => (r.meta as { skipped?: string } | undefined)?.skipped === "not enabled in this environment";
const ENRICH_LABEL = /^(organize|title):(note|qa)-[0-9a-f-]{36}:r\d+$/;

export class OrganizationStore extends DurableObject<Env> {
  #ready = false;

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

  #audit(actor: string, action: string, projectId: string | null, target: string | null, detail?: unknown) {
    this.#sql("INSERT INTO audit (at, actor, action, project_id, target, detail) VALUES (?, ?, ?, ?, ?, ?)",
      Date.now(), actor, action, projectId, target, detail === undefined ? null : JSON.stringify(detail));
  }

  // ---- membership and authorization (authoritative here) ------------------------------------------------------------------------------

  #orgRole(userId: string): OrgRole | null {
    const m = this.#one<{ org_role: string; status: string }>("SELECT org_role, status FROM members WHERE user_id = ?", userId);
    return m?.status === "active" && (ORG_ROLES as readonly string[]).includes(m.org_role) ? m.org_role as OrgRole : null;
  }
  #orgAllows(userId: string, action: OrgAction) { return orgAllows(this.#orgRole(userId), action); }
  /** The member's stored organization role and status, whatever the status (PF-05: privilege checks use the stored role). */
  #stored(userId: string) { return this.#one<{ org_role: string; status: string }>("SELECT org_role, status FROM members WHERE user_id = ?", userId) ?? null; }
  /** Project managers of a project who are active organization members (PF-05: a removed member is not a PM in practice). */
  #activePms(projectId: string) {
    return this.#sql<{ user_id: string }>("SELECT p.user_id FROM project_members p JOIN members m ON m.user_id = p.user_id WHERE p.project_id = ? AND p.role = 'pm' AND m.status = 'active'", projectId).map((r) => r.user_id);
  }

  #project(projectId: string) {
    return this.#one<{ id: string; name: string; protocol: string | null; blinded: number; restrict_by_site: number }>("SELECT * FROM projects WHERE id = ?", projectId);
  }
  /** The caller's project membership, or null. An organization role never substitutes for it. */
  #member(projectId: string, userId: string): (MemberView & { authority: boolean }) | null {
    if (!this.#orgRole(userId)) return null; // removed from the organization: no project access either
    const m = this.#one<{ role: string; unblinded: number; unblinding_authority: number }>("SELECT role, unblinded, unblinding_authority FROM project_members WHERE project_id = ? AND user_id = ?", projectId, userId);
    if (!m || !(PROJECT_ROLES as readonly string[]).includes(m.role)) return null;
    const sites = this.#sql<{ site_id: string }>("SELECT a.site_id FROM site_assignments a JOIN sites s ON s.id = a.site_id WHERE s.project_id = ? AND a.user_id = ?", projectId, userId).map((r) => r.site_id);
    return { role: m.role as ProjectRole, unblinded: !!m.unblinded, authority: !!m.unblinding_authority, sites };
  }
  #requireProject(userId: string, projectId: string, action: ProjectAction) {
    const project = this.#project(projectId);
    const member = project ? this.#member(projectId, userId) : null;
    if (!project || !member) return null;
    return projectAllows(member.role, action) ? { project, member } : "denied" as const;
  }

  #scopeOf(d: { scope: string; site_id: string | null; owner_user_id: string | null }): DocScope {
    return d.scope === "user" ? { kind: "user", userId: d.owner_user_id ?? "", siteId: d.site_id } : d.scope === "site" ? { kind: "site", siteId: d.site_id ?? "" } : { kind: "project" };
  }
  /** A version is readable when its document's scope and blinding allow it AND every version it was derived from is readable (no laundering). */
  #canRead(userId: string, versionId: string, depth = 0): { doc: Row; version: Row } | null {
    if (depth > 8) return null;
    const version = this.#one("SELECT * FROM versions WHERE id = ?", versionId);
    const doc = version ? this.#one("SELECT * FROM documents WHERE id = ?", version.document_id as string) : undefined;
    if (!version || !doc) return null;
    // Company Knowledge (slice 2): readable by every active member of this organization; never blinded, never derived.
    if (doc.scope === "organization") return this.#orgRole(userId) ? { doc, version } : null;
    const project = this.#project(doc.project_id as string);
    const member = project ? this.#member(project.id, userId) : null;
    if (!project || !scopeReadable(member, { restrictBySite: !!project.restrict_by_site }, userId, this.#scopeOf(doc as never), !!doc.blinded)) return null;
    for (const parent of JSON.parse(String(version.derived_from)) as string[]) if (!this.#canRead(userId, parent, depth + 1)) return null;
    return { doc, version };
  }

  // ---- organization lifecycle (platform bootstrap) and invitations ------------------------------------------------------------------

  /** Platform operator bootstrap: creates the organization record and the first owner's invitation. Grants no content access to anyone. */
  async bootstrap(orgId: string, name: string, ownerEmail: string) {
    if (this.#one("SELECT id FROM org")) return fail(409, "organization exists");
    this.#sql("INSERT INTO org (id, name, created_at) VALUES (?, ?, ?)", orgId, name.slice(0, 120), Date.now());
    const inv = id("i");
    this.#sql("INSERT INTO invitations (id, email, org_role, invited_by, created_at, expires_at) VALUES (?, ?, 'owner', 'platform', ?, ?)", inv, ownerEmail.toLowerCase(), Date.now(), Date.now() + INVITATION_TTL_MS);
    this.#audit("platform", "org.bootstrap", null, orgId, { ownerInvitation: inv });
    return { ok: true as const, invitationId: inv };
  }
  async info() { const o = this.#one<{ id: string; name: string }>("SELECT id, name FROM org"); return o ? { id: o.id, name: o.name } : null; }
  /** ADR-88 backfill: every registered version of shared, unblinded, non-draft documents (identities and storage keys only). */
  async indexableVersions() {
    return this.#sql<{ versionId: string; sha256: string; name: string; key: string }>(
      "SELECT v.id AS versionId, v.sha256 AS sha256, v.name AS name, v.r2_key AS key FROM versions v JOIN documents d ON d.id = v.document_id WHERE d.kind <> 'draft' AND d.blinded = 0 AND d.owner_user_id IS NULL");
  }

  /** An invitation is open while it is neither accepted, revoked nor expired (PF-05). */
  #openInvitation = (r: { accepted_by: unknown; revoked: unknown; created_at: unknown; expires_at?: unknown }, now = Date.now()) =>
    !r.accepted_by && !r.revoked && now < (r.expires_at == null ? Number(r.created_at) + INVITATION_TTL_MS : Number(r.expires_at));

  async invite(actor: string, email: string, orgRole: OrgRole) {
    if (!this.#orgAllows(actor, "org.members")) return DENIED;
    if (!ORG_ROLES.includes(orgRole) || (orgRole === "owner" && this.#orgRole(actor) !== "owner")) return fail(400, "invalid role");
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(e) || e.length > 200) return fail(400, "invalid email");
    const inv = id("i");
    const expiresAt = Date.now() + INVITATION_TTL_MS;
    this.#sql("INSERT INTO invitations (id, email, org_role, invited_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)", inv, e, orgRole, actor, Date.now(), expiresAt);
    this.#audit(actor, "org.invite", null, inv, { email: e, orgRole, expiresAt });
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
      if (inv.accepted_by === userId && this.#stored(userId)) return { ok: true as const, orgRole: inv.org_role, already: true };
      if (!this.#openInvitation(inv)) return NOT_FOUND;
      if (this.#stored(userId)) return fail(409, "already a member");
      this.#sql("UPDATE invitations SET accepted_by = ?, accepted_at = ? WHERE id = ?", userId, Date.now(), invitationId);
      this.#sql("INSERT INTO members (user_id, email, name, org_role, status, joined_at) VALUES (?, ?, ?, ?, 'active', ?)", userId, inv.email, name, inv.org_role, Date.now());
      this.#audit(userId, "org.join", null, invitationId, { orgRole: inv.org_role });
      return { ok: true as const, orgRole: inv.org_role, already: false };
    });
  }
  /** Revokes an open invitation. Organization admins; an owner invitation only by an owner (the platform operator uses platformRevokeInvitation). */
  async revokeInvitation(actor: string, invitationId: string) {
    if (!this.#orgAllows(actor, "org.members")) return DENIED;
    const inv = this.#one<{ org_role: string; accepted_by: string | null; revoked: number; created_at: number; expires_at: number | null }>("SELECT * FROM invitations WHERE id = ?", invitationId);
    if (!inv) return NOT_FOUND;
    if (inv.org_role === "owner" && this.#orgRole(actor) !== "owner") return DENIED;
    if (inv.accepted_by || inv.revoked) return fail(409, "the invitation is no longer open");
    this.#sql("UPDATE invitations SET revoked = 1 WHERE id = ?", invitationId);
    this.#audit(actor, "org.invitation_revoked", null, invitationId);
    return { ok: true as const };
  }
  /** Platform operator: revoke an open invitation (for example the initial owner invitation). Grants no access. */
  async platformRevokeInvitation(invitationId: string) {
    const inv = this.#one<{ accepted_by: string | null; revoked: number }>("SELECT accepted_by, revoked FROM invitations WHERE id = ?", invitationId);
    if (!inv) return NOT_FOUND;
    if (inv.accepted_by || inv.revoked) return fail(409, "the invitation is no longer open");
    this.#sql("UPDATE invitations SET revoked = 1 WHERE id = ?", invitationId);
    this.#audit("platform", "org.invitation_revoked", null, invitationId);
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
    this.#audit("platform", "org.owner_invitation", null, inv);
    return { ok: true as const, invitationId: inv, email: e };
  }
  /** Whether this user is an active member (Directory discovery repair; no other information). */
  async isActiveMember(userId: string) { return !!this.#orgRole(userId); }

  async members(actor: string) {
    if (!this.#orgRole(actor)) return DENIED;
    const admin = this.#orgAllows(actor, "org.members");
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
    if (!this.#orgAllows(actor, "org.members") || actor === userId) return DENIED;
    const target = this.#stored(userId);
    if (!target) return NOT_FOUND;
    if (target.org_role === "owner" && this.#orgRole(actor) !== "owner") return DENIED;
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
        this.#audit(actor, "org.member_status", null, userId, { status, projectGrantsRestored: false, ...(stale.length || staleSites.length ? { clearedStaleGrants: { projectRoles: stale, siteAssignments: staleSites } } : {}) });
        return { ok: true as const, changed: true, projectGrantsRestored: false };
      });
    }
    if (target.org_role === "owner" && this.#sql("SELECT user_id FROM members WHERE org_role = 'owner' AND status = 'active'").length <= 1) return fail(409, "the organization keeps at least one active owner");
    const roles = this.#sql<{ project_id: string; role: string; unblinded: number; unblinding_authority: number }>("SELECT project_id, role, unblinded, unblinding_authority FROM project_members WHERE user_id = ?", userId);
    const orphaned = roles.filter((r) => r.role === "pm" && this.#activePms(r.project_id).every((u) => u === userId)).map((r) => r.project_id);
    if (orphaned.length) return { ok: false as const, status: 409 as const, error: "assign another active PM to these projects first", reason: orphaned.join(", ") };
    const sites = this.#sql<{ site_id: string }>("SELECT site_id FROM site_assignments WHERE user_id = ?", userId).map((r) => r.site_id);
    // PF-03: the access reduction and the invalidation of the conversations it affects commit together.
    this.ctx.storage.transactionSync(() => {
      this.#sql("UPDATE members SET status = 'removed' WHERE user_id = ?", userId);
      this.#sql("DELETE FROM project_members WHERE user_id = ?", userId);
      this.#sql("DELETE FROM site_assignments WHERE user_id = ?", userId);
      this.#audit(actor, "org.member_status", null, userId, { status, endedProjectRoles: roles, endedSiteAssignments: sites });
      this.#lockRevoked(userId);
    });
    return { ok: true as const, changed: true };
  }

  // ---- projects, memberships, sites ------------------------------------------------------------------------------------------------

  async createProject(actor: string, p: { name: string; protocol?: string; blinded?: boolean; restrictBySite?: boolean; pmUserId: string }) {
    if (!this.#orgAllows(actor, "project.create")) return DENIED;
    if (!p.name?.trim() || !this.#orgRole(p.pmUserId)) return fail(400, "a name and an organization member as PM are required");
    const projectId = id("p");
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO projects (id, name, protocol, blinded, restrict_by_site, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        projectId, p.name.trim().slice(0, 160), p.protocol?.slice(0, 80) ?? null, p.blinded ? 1 : 0, p.restrictBySite ? 1 : 0, actor, Date.now());
      this.#sql("INSERT INTO project_members (project_id, user_id, role, added_by, added_at) VALUES (?, ?, 'pm', ?, ?)", projectId, p.pmUserId, actor, Date.now());
    });
    this.#audit(actor, "project.create", projectId, projectId, { pm: p.pmUserId });
    return { ok: true as const, projectId };
  }

  async setProjectMember(actor: string, projectId: string, userId: string, role: ProjectRole | null) {
    const a = this.#requireProject(actor, projectId, "project.members");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (role !== null && !PROJECT_ROLES.includes(role)) return fail(400, "invalid role");
    if (!this.#orgRole(userId)) return fail(400, "not an organization member");
    // PF-05: only PMs who are active organization members count; a project always keeps one.
    const pms = this.#activePms(projectId);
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
      this.#audit(actor, "project.member", projectId, userId, { role, ...(clearsUnblinded ? { unblindedCleared: true } : {}), ...(losesExecution ? { executionInvalidated: true } : {}) });
      this.#lockRevoked(userId);
    });
    return { ok: true as const };
  }

  // CV-01 (owner direction 2026-12-04): there is no organization-level PM recovery in slice 1. Organization Admin or Owner status never
  // authorizes access to an existing project's content, so it cannot designate a PM (itself or anyone) into an existing project. PM
  // transitions are made by the project's own PMs (setProjectMember), which keeps one active PM; recovery of a project whose PMs can no
  // longer act needs an independently authorized, audited procedure that is not built (limitations).

  /** Delegation of unblinding authority: organization owner only, audited. It grants the holder no unblinded access by itself. */
  async setUnblindingAuthority(actor: string, projectId: string, userId: string, on: boolean) {
    if (!this.#orgAllows(actor, "unblinding.delegate")) return DENIED;
    if (!this.#project(projectId) || !this.#member(projectId, userId)) return NOT_FOUND;
    this.ctx.storage.transactionSync(() => {
      this.#sql("UPDATE project_members SET unblinding_authority = ? WHERE project_id = ? AND user_id = ?", on ? 1 : 0, projectId, userId);
      this.#audit(actor, "project.unblinding_authority", projectId, userId, { on });
    });
    return { ok: true as const };
  }
  /** Unblinded access: granted only by a delegated unblinding authority of that project, never to oneself; audited. PM status is irrelevant. */
  async setUnblinded(actor: string, projectId: string, userId: string, on: boolean) {
    const me = this.#member(projectId, actor);
    if (!me?.authority) return DENIED;
    if (actor === userId && on) return fail(403, "unblinded access cannot be self-granted");
    if (!this.#member(projectId, userId)) return NOT_FOUND;
    this.ctx.storage.transactionSync(() => {
      this.#sql("UPDATE project_members SET unblinded = ? WHERE project_id = ? AND user_id = ?", on ? 1 : 0, projectId, userId);
      this.#audit(actor, "project.unblinded", projectId, userId, { on });
      if (!on) this.#lockRevoked(userId);
    });
    return { ok: true as const };
  }

  async createSite(actor: string, projectId: string, s: { institutionId: string; institutionName: string; siteNumber: string }) {
    const a = this.#requireProject(actor, projectId, "site.manage");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (!s.institutionId || !s.siteNumber?.trim()) return fail(400, "institution and site number required");
    const siteId = id("s");
    this.#sql("INSERT INTO sites (id, project_id, institution_id, institution_name, site_number, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      siteId, projectId, s.institutionId, s.institutionName.slice(0, 160), s.siteNumber.trim().slice(0, 40), actor, Date.now());
    this.#audit(actor, "site.create", projectId, siteId, s);
    return { ok: true as const, siteId };
  }
  async assignSite(actor: string, siteId: string, userId: string, on: boolean) {
    const site = this.#one<{ project_id: string }>("SELECT project_id FROM sites WHERE id = ?", siteId);
    if (!site) return NOT_FOUND;
    const a = this.#requireProject(actor, site.project_id, "site.assign");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (!this.#member(site.project_id, userId)) return fail(400, "not a project member");
    this.ctx.storage.transactionSync(() => {
      if (on) this.#sql("INSERT OR IGNORE INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, ?, ?)", siteId, userId, actor, Date.now());
      else this.#sql("DELETE FROM site_assignments WHERE site_id = ? AND user_id = ?", siteId, userId);
      this.#audit(actor, "site.assign", site.project_id, siteId, { userId, on });
      if (!on) this.#lockRevoked(userId);
    });
    return { ok: true as const };
  }

  // ---- workspace views (permission-filtered) -----------------------------------------------------------------------------------------

  async workspace(actor: string) {
    const orgRole = this.#orgRole(actor);
    if (!orgRole) return DENIED;
    const org = await this.info();
    const projects = this.#sql<{ id: string; name: string; protocol: string | null; role: string; blinded: number; restrict_by_site: number }>(
      "SELECT p.id, p.name, p.protocol, p.blinded, p.restrict_by_site, m.role FROM project_members m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ? ORDER BY p.name", actor);
    const sites = this.#sql("SELECT s.id, s.project_id, s.site_number, s.institution_name FROM site_assignments a JOIN sites s ON s.id = a.site_id WHERE a.user_id = ? ORDER BY s.site_number", actor);
    const conversations = this.#sql("SELECT id, project_id, title, status, status_reason, updated_at FROM conversations WHERE user_id = ? AND status != 'deleted' ORDER BY updated_at DESC LIMIT 20", actor);
    const drafts = this.#sql<{ id: string; project_id: string; title: string; scope: string; version_id: string; meta: string | null; created_at: number }>(
      `SELECT d.id, d.project_id, d.title, d.scope, v.id AS version_id, v.meta, v.created_at FROM documents d JOIN versions v ON v.document_id = d.id
       WHERE d.kind = 'draft' AND d.created_by = ? ORDER BY v.created_at DESC LIMIT 20`, actor)
      .filter((d) => this.#canRead(actor, d.version_id))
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
    if (!this.#orgRole(actor)) return DENIED;
    const asOf = this.#asOf(), soon = new Date(Date.parse(`${asOf}T00:00:00Z`) + 7 * 86400_000).toISOString().slice(0, 10);
    const CAP = 200;
    const projects = this.#sql<{ id: string; name: string }>("SELECT p.id, p.name FROM project_members m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ? ORDER BY p.name", actor);
    const mine: Record<string, unknown>[] = [], unlinked: Record<string, unknown>[] = [], proposals: Record<string, unknown>[] = [];
    let truncated = false;
    const due = (d: unknown) => (typeof d === "string" ? d : null);
    for (const p of projects) {
      const project = { id: p.id, name: p.name };
      const w = this.#recordWhere(actor, p.id, { kinds: ["action", "issue", "milestone"], open: true, owner: actor });
      if (!w) continue;
      const rows = this.#sql(`SELECT r.* FROM records r WHERE ${w.where.join(" AND ")} ORDER BY r.due_date IS NULL, r.due_date, r.id LIMIT ?`, ...w.args, CAP + 1);
      if (rows.length > CAP) truncated = true;
      for (const r of rows.slice(0, CAP)) {
        const d = due(r.due_date);
        mine.push({ project, ...this.#timelineRecord(r), date: d, when: !d ? "undated" : d < asOf ? "overdue" : d <= soon ? "soon" : "later" });
      }
      if (projectAllows(w.member.role, "record.approve")) {
        const sites = w.member.sites;
        const u = this.#recordWhere(actor, p.id, { kinds: ["action", "issue"], open: true, ...(sites.length ? { siteIds: sites, includeStudy: true } : {}) })!;
        u.where.push("r.owner_member IS NULL", "COALESCE(json_extract(r.content, '$.ownerExternal'), 0) = 0", "COALESCE(json_extract(r.content, '$.assignment'), '') <> 'proposed'");
        const urows = this.#sql(`SELECT r.* FROM records r WHERE ${u.where.join(" AND ")} ORDER BY r.due_date IS NULL, r.due_date, r.id LIMIT ?`, ...u.args, CAP + 1);
        if (urows.length > CAP) truncated = true;
        for (const r of urows.slice(0, CAP)) unlinked.push({ project, ...this.#timelineRecord(r), date: due(r.due_date) });
      }
      const pr = this.#recordWhere(actor, p.id, { status: "proposed" })!;
      const prow = this.#sql(`SELECT r.* FROM records r WHERE ${pr.where.join(" AND ")} ORDER BY r.proposed_at DESC LIMIT ?`, ...pr.args, CAP + 1);
      if (prow.length > CAP) truncated = true;
      for (const r of prow.slice(0, CAP)) proposals.push({ project, ...this.#timelineRecord(r), conversationId: String(r.conversation_id), proposedAt: Number(r.proposed_at) });
    }
    const rank = { overdue: 0, soon: 1, later: 2, undated: 3 } as Record<string, number>;
    mine.sort((a, b) => rank[String(a.when)]! - rank[String(b.when)]! || String(a.date ?? "").localeCompare(String(b.date ?? "")));
    // Q&A waiting on me or with new messages, across my projects (the thread's own state; no Action is created for it).
    const qa = await this.listQa(actor, null, { view: "inbox", limit: 50 });
    return { ok: true as const, asOf, mine, unlinked, proposals, truncated, questions: qa.ok ? qa.threads : [] };
  }

  async projectOverview(actor: string, projectId: string) {
    const project = this.#project(projectId);
    const me = project ? this.#member(projectId, actor) : null;
    if (!project || !me) return NOT_FOUND;
    const team = this.#sql("SELECT m.user_id, m.role, m.unblinded, m.unblinding_authority, o.name, o.email FROM project_members m JOIN members o ON o.user_id = m.user_id WHERE m.project_id = ? ORDER BY m.role", projectId);
    const sites = this.#sql("SELECT id, institution_id, institution_name, site_number FROM sites WHERE project_id = ? ORDER BY site_number", projectId)
      .map((s) => ({ ...s, assigned: this.#sql("SELECT user_id FROM site_assignments WHERE site_id = ?", s.id as string).map((r) => r.user_id) }));
    return { ok: true as const, project: { id: project.id, name: project.name, protocol: project.protocol, blinded: !!project.blinded, restrictBySite: !!project.restrict_by_site },
      me: { role: me.role, unblinded: me.unblinded, unblindingAuthority: me.authority, sites: me.sites, actions: PROJECT_ACTIONS.filter((a) => projectAllows(me.role, a)) },
      team, sites };
  }

  // ---- document registry ------------------------------------------------------------------------------------------------------------

  /** Authorization for a new document before its bytes are written (the Worker writes them, then calls registerDocument, which re-checks). */
  async canRegister(actor: string, projectId: string, meta: DocumentMeta) {
    const a = this.#requireProject(actor, projectId, "doc.register");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (meta.scope === "site" && !this.#one("SELECT id FROM sites WHERE id = ? AND project_id = ?", meta.siteId ?? "", projectId)) return fail(400, "unknown site");
    const scope: DocScope = meta.scope === "site" ? { kind: "site", siteId: meta.siteId! } : { kind: "project" };
    // One cannot place a document where one could not read it.
    if (!scopeReadable(a.member, { restrictBySite: !!a.project.restrict_by_site }, actor, scope, !!meta.blinded)) return DENIED;
    return { ok: true as const };
  }
  async registerDocument(actor: string, projectId: string, documentId: string, versionId: string, meta: DocumentMeta, v: { name: string; sha256: string; size: number; key: string }) {
    const allowed = await this.canRegister(actor, projectId, meta);
    if (!allowed.ok) return allowed;
    const org = await this.info();
    if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, ?, ?, NULL, 'project', ?, ?, ?, ?, ?)",
        documentId, projectId, meta.scope, meta.scope === "site" ? meta.siteId! : null, meta.kind, meta.title.slice(0, 200), meta.blinded ? 1 : 0, actor, Date.now());
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)",
        versionId, documentId, v.name, v.sha256, v.size, v.key, actor, Date.now());
    });
    this.#audit(actor, "document.register", projectId, documentId, { versionId, scope: meta.scope, siteId: meta.siteId ?? null, blinded: meta.blinded, sha256: v.sha256 });
    return { ok: true as const, documentId, versionId };
  }

  // ---- audio and transcripts (ADR-86) ---------------------------------------------------------------------------------------------------

  /**
   * Who may transcribe a registered audio version: a reader of it who may register documents at its access scope (the transcript is
   * registered there, derived from the audio, so it is never readable by anyone who cannot read the audio). Returns what the Worker needs.
   */
  async audioForTranscription(actor: string, versionId: string) {
    const r = this.#canRead(actor, versionId);
    if (!r || !AUDIO_NAME.test(String(r.version.name))) return NOT_FOUND;
    const projectId = String(r.doc.project_id);
    const scope = String(r.doc.scope);
    if (scope !== "project" && scope !== "site" && !(scope === "user" && r.doc.owner_user_id === actor && r.doc.kind === "source")) return fail(400, "only project, site or your own private recordings can be transcribed");
    const meta = { title: String(r.doc.title), kind: "source" as const, scope: scope as "project" | "site" | "user", siteId: (r.doc.site_id as string | null) ?? null, blinded: !!r.doc.blinded };
    if (scope === "user") {
      const a = this.#requireProject(actor, projectId, "doc.register");
      if (!a) return NOT_FOUND;
      if (a === "denied") return DENIED;
    } else {
      const allowed = await this.canRegister(actor, projectId, meta as DocumentMeta);
      if (!allowed.ok) return allowed;
    }
    return { ok: true as const, projectId, meta, documentId: String(r.doc.id), name: String(r.version.name), sha256: String(r.version.sha256), size: Number(r.version.size), key: String(r.version.r2_key) };
  }
  /** Registers a transcript as a new source document derived from the audio version (same scope, site and blinding). */
  async registerTranscript(actor: string, audioVersionId: string, documentId: string, versionId: string, v: { name: string; sha256: string; size: number; key: string }, transcript: Record<string, unknown>) {
    const a = await this.audioForTranscription(actor, audioVersionId);
    if (!a.ok) return a;
    const org = await this.info();
    if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}` || !TRANSCRIPT_NAME.test(v.name)) return fail(400, "storage key does not match the registry identity");
    if (this.#one("SELECT transcript_version_id FROM recordings WHERE version_id = ? AND transcript_version_id IS NOT NULL", audioVersionId)) return fail(409, "this recording is already transcribed");
    const title = `${a.meta.title} (전사)`.slice(0, 200), now = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'project', 'source', ?, ?, ?, ?)",
        documentId, a.projectId, a.meta.scope, a.meta.siteId ?? null, a.meta.scope === "user" ? actor : null, title, a.meta.blinded ? 1 : 0, actor, now);
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, derived_from, meta) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)",
        versionId, documentId, v.name, v.sha256, v.size, v.key, actor, now, JSON.stringify([audioVersionId]),
        JSON.stringify({ transcript: { ...transcript, audio: { versionId: audioVersionId, name: a.name, sha256: a.sha256 }, reviewed: false } }));
      this.#ensureRecording(actor, audioVersionId, "uploaded");
      this.#sql("UPDATE recordings SET transcript_version_id = ?, status = CASE WHEN status = 'transcribing' THEN 'transcribed' ELSE status END, error = NULL, updated_at = ? WHERE version_id = ?", versionId, now, audioVersionId);
    });
    this.#audit(actor, "transcript.created", a.projectId, documentId, { versionId, audioVersionId, audioSha256: a.sha256, sha256: v.sha256, model: transcript.model });
    return { ok: true as const, documentId, versionId, title };
  }
  /** A transcript version the actor can read, with its provenance (audio version, model, corrections). */
  async transcriptOf(actor: string, versionId: string) {
    const r = this.#canRead(actor, versionId);
    const meta = r?.version.meta ? (JSON.parse(String(r.version.meta)) as { transcript?: Record<string, unknown> & { audio: { versionId: string } } }).transcript : undefined;
    if (!r || !meta) return NOT_FOUND;
    const latest = this.#one<{ id: string; seq: number }>("SELECT id, seq FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", String(r.doc.id))!;
    const history = this.#sql<{ id: string; seq: number; created_at: number; created_by: string; change_note: string | null }>(
      "SELECT id, seq, created_at, created_by, change_note FROM versions WHERE document_id = ? ORDER BY seq", String(r.doc.id))
      .map((h) => ({ versionId: h.id, seq: h.seq, at: h.created_at, by: this.#one<{ name: string }>("SELECT name FROM members WHERE user_id = ?", h.created_by)?.name ?? null, note: h.change_note }));
    return { ok: true as const, documentId: String(r.doc.id), projectId: String(r.doc.project_id), title: String(r.doc.title), versionId, seq: Number(r.version.seq), latest: latest.id === versionId,
      name: String(r.version.name), sha256: String(r.version.sha256), size: Number(r.version.size), key: String(r.version.r2_key),
      audioReadable: !!this.#canRead(actor, meta.audio.versionId), transcript: meta, history,
      recording: this.#recordingBrief(String(meta.audio.versionId)) };
  }
  /** A CRA correction: a new version of the transcript document (the previous versions and the audio stay as registered). */
  async addTranscriptVersion(actor: string, baseVersionId: string, versionId: string, v: { name: string; sha256: string; size: number; key: string }, note: string) {
    const base = await this.transcriptOf(actor, baseVersionId);
    if (!base.ok) return base;
    if (!base.latest) return fail(409, "a newer version of this transcript exists: open it and correct that one");
    const a = await this.audioForTranscription(actor, String(base.transcript.audio.versionId));
    if (!a.ok) return a;
    const org = await this.info();
    if (!org || v.key !== `org/${org.id}/d/${base.documentId}/${versionId}/${v.name}` || v.name !== base.name) return fail(400, "storage key does not match the registry identity");
    const now = Date.now();
    const meta = { transcript: { ...base.transcript, reviewed: true, correctedFrom: baseVersionId, correctedBy: actor, correctedAt: now } };
    const ok = this.ctx.storage.transactionSync(() => {
      if (this.#one<{ id: string }>("SELECT id FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", base.documentId)!.id !== baseVersionId) return false;
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, derived_from, meta, change_note, parent_version_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        versionId, base.documentId, base.seq + 1, v.name, v.sha256, v.size, v.key, actor, now, JSON.stringify([base.transcript.audio.versionId]), JSON.stringify(meta), note.slice(0, 500) || null, baseVersionId);
      return true;
    });
    if (!ok) return fail(409, "a newer version of this transcript exists: open it and correct that one");
    this.#sql("UPDATE recordings SET transcript_version_id = ?, updated_at = ? WHERE version_id = ?", versionId, now, String(base.transcript.audio.versionId));
    this.#audit(actor, "transcript.corrected", base.projectId, base.documentId, { versionId, from: baseVersionId, sha256: v.sha256 });
    return { ok: true as const, documentId: base.documentId, versionId, seq: base.seq + 1 };
  }

  // ---- recordings: the direct Communications workflow (ADR-86) -------------------------------------------------------------------------

  /** The recording row of a registered audio version, created on first use (Documents uploads made before the row existed). */
  #ensureRecording(actor: string, versionId: string, status: string) {
    if (this.#one("SELECT 1 FROM recordings WHERE version_id = ?", versionId)) return;
    const r = this.#one<{ project_id: string; title: string; scope: string; site_id: string | null; created_at: number }>(
      "SELECT d.project_id, d.title, d.scope, d.site_id, v.created_at FROM versions v JOIN documents d ON d.id = v.document_id WHERE v.id = ?", versionId);
    if (!r) return;
    this.#sql("INSERT INTO recordings (version_id, project_id, title, title_source, site_mode, site_ids, status, created_by, created_at, updated_at) VALUES (?, ?, ?, 'user', ?, ?, ?, ?, ?, ?)",
      versionId, r.project_id, r.title, r.scope === "site" ? "sites" : "study", JSON.stringify(r.site_id ? [r.site_id] : []), status, actor, r.created_at, Date.now());
  }
  #recordingBrief(versionId: string) {
    const r = this.#one("SELECT title, title_source, contact_date, site_mode, site_ids, suggested FROM recordings WHERE version_id = ?", versionId);
    if (!r) return null;
    const sites = (JSON.parse(String(r.site_ids)) as string[]).map((id) => ({ id, label: this.#siteLabel(id) }));
    return { versionId, title: String(r.title), titleSource: String(r.title_source), contactDate: (r.contact_date as string | null) ?? null, siteMode: String(r.site_mode), sites,
      suggested: r.suggested ? JSON.parse(String(r.suggested)) as unknown : null };
  }
  async canRecord(actor: string, projectId: string) {
    const a = this.#requireProject(actor, projectId, "doc.register");
    return !a ? NOT_FOUND : a === "denied" ? DENIED : { ok: true as const };
  }
  /** The recording titles behind audio versions (display only; access is decided by the caller). */
  #recordingTitle(versionId: string) { return this.#one<{ title: string }>("SELECT title FROM recordings WHERE version_id = ?", versionId)?.title ?? null; }

  /**
   * A recording uploaded through Communications or attached in a conversation. Access (who may open it) is chosen separately from the
   * relevant sites (association): one site, project-wide, or private to the uploader until confirmed (the default when Mira is asked to
   * find the sites, and always for a conversation attachment). The row is queued; the store's alarm transcribes it, then optionally starts
   * a conversation that prepares proposals. Nothing is approved automatically.
   */
  async registerRecording(actor: string, projectId: string, documentId: string, versionId: string, o: { access: "site" | "project" | "private"; accessSite?: string | null;
    siteMode: "sites" | "study" | "auto"; siteIds: string[]; title?: string | null; contactDate?: string | null; analyze: boolean; keyterms?: string[]; originConversationId?: string | null },
    v: { name: string; sha256: string; size: number; key: string }) {
    const a = this.#requireProject(actor, projectId, "doc.register");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (!AUDIO_NAME.test(v.name)) return fail(400, "not a recording");
    const known = new Set(this.#sql<{ id: string }>("SELECT id FROM sites WHERE project_id = ?", projectId).map((x) => x.id));
    if (o.siteIds.some((s) => !known.has(s)) || (o.accessSite && !known.has(o.accessSite))) return fail(400, "unknown site");
    if (o.access !== "private") {
      const allowed = await this.canRegister(actor, projectId, { title: "", kind: "source", scope: o.access === "site" ? "site" : "project", siteId: o.accessSite ?? null, blinded: false });
      if (!allowed.ok) return allowed;
    }
    if (o.originConversationId) {
      const c = this.#one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ? AND status != 'deleted'", o.originConversationId);
      if (!c || c.user_id !== actor || c.project_id !== projectId) return NOT_FOUND;
    }
    const org = await this.info();
    if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
    const now = Date.now(), title = (o.title ?? "").trim().slice(0, 120);
    const scope = o.access === "private" ? "user" : o.access;
    const dup = this.#sql<{ version_id: string }>("SELECT r.version_id FROM recordings r JOIN versions v ON v.id = r.version_id WHERE r.project_id = ? AND v.sha256 = ? AND r.status <> 'failed'", projectId, v.sha256)
      .find((x) => this.#canRead(actor, x.version_id));
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'project', 'source', ?, 0, ?, ?)",
        documentId, projectId, scope, scope === "site" ? o.accessSite! : o.siteIds.length === 1 ? o.siteIds[0]! : null, scope === "user" ? actor : null, title || v.name, actor, now);
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)", versionId, documentId, v.name, v.sha256, v.size, v.key, actor, now);
      this.#sql(`INSERT INTO recordings (version_id, project_id, title, title_source, contact_date, site_mode, site_ids, analyze, status, origin_conversation_id, options, duplicate_of, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, versionId, projectId, title || v.name.replace(/\.[^.]+$/, ""), title ? "user" : "file", o.contactDate ?? null, o.siteMode,
        JSON.stringify(o.siteIds), o.analyze ? 1 : 0, dup ? "duplicate" : "queued", o.originConversationId ?? null, JSON.stringify({ keyterms: o.keyterms ?? [] }), dup?.version_id ?? null, actor, now, now);
    });
    this.#audit(actor, "recording.register", projectId, documentId, { versionId, access: o.access, siteMode: o.siteMode, sites: o.siteIds, sha256: v.sha256, duplicateOf: dup?.version_id ?? null });
    if (!dup) await this.ctx.storage.setAlarm(Date.now());
    return { ok: true as const, documentId, versionId, status: dup ? "duplicate" : "queued", duplicateOf: dup?.version_id ?? null };
  }

  /** The recordings the reader can open (their audio version), newest first, filtered and paged in SQL then checked per row. */
  async listRecordings(actor: string, projectId: string, f: { siteIds?: string[]; statuses?: string[]; query?: string; cursor?: { at: number; id: string } | null; limit?: number }) {
    if (!this.#project(projectId) || !this.#member(projectId, actor)) return NOT_FOUND;
    const limit = Math.max(1, Math.min(f.limit ?? 30, 100));
    const where = ["r.project_id = ?"], args: SqlStorageValue[] = [projectId];
    if (f.statuses?.length) { where.push(`r.status IN (${f.statuses.map(() => "?").join(",")})`); args.push(...f.statuses); }
    if (f.siteIds?.length) { where.push(`EXISTS (SELECT 1 FROM json_each(r.site_ids) j WHERE j.value IN (${f.siteIds.map(() => "?").join(",")}))`); args.push(...f.siteIds); }
    for (const t of (f.query ?? "").toLowerCase().split(/\s+/).filter((x) => x.length > 1).slice(0, 6)) { where.push("instr(lower(r.title || ' ' || v.name), ?) > 0"); args.push(t); }
    const out: Record<string, unknown>[] = [];
    let cursor = f.cursor ?? null, more = false;
    for (let round = 0; round < 10 && out.length < limit; round++) {
      const w = [...where], a = [...args];
      if (cursor) { w.push("(r.created_at, r.version_id) < (?, ?)"); a.push(cursor.at, cursor.id); }
      const rows = this.#sql(`SELECT r.*, v.name, v.size, v.sha256, d.scope, d.site_id AS access_site FROM recordings r JOIN versions v ON v.id = r.version_id JOIN documents d ON d.id = v.document_id
        WHERE ${w.join(" AND ")} ORDER BY r.created_at DESC, r.version_id DESC LIMIT ?`, ...a, limit + 1);
      more = rows.length > limit;
      for (const r of rows.slice(0, limit)) {
        cursor = { at: Number(r.created_at), id: String(r.version_id) };
        if (!this.#canRead(actor, String(r.version_id))) continue;
        out.push(this.#recordingView(actor, r));
        if (out.length >= limit) break;
      }
      if (!more) break;
    }
    return { ok: true as const, recordings: out, next: more || out.length >= limit ? cursor : null };
  }
  #recordingView(actor: string, r: Row) {
    const tv = r.transcript_version_id ? this.#one<{ meta: string | null; seq: number }>("SELECT meta, seq FROM versions WHERE id = ?", String(r.transcript_version_id)) : undefined;
    const tm = tv?.meta ? (JSON.parse(tv.meta) as { transcript?: { reviewed?: boolean; durationSec?: number | null; costUsd?: number | null; speakers?: number } }).transcript : undefined;
    const conv = r.conversation_id ? this.#one<{ user_id: string }>("SELECT user_id FROM conversations WHERE id = ? AND status != 'deleted'", String(r.conversation_id)) : undefined;
    const pending = r.conversation_id && conv?.user_id === actor ? Number(this.#one<{ n: number }>("SELECT COUNT(*) AS n FROM records WHERE conversation_id = ? AND status = 'proposed'", String(r.conversation_id))?.n ?? 0) : null;
    const name = (u: unknown) => (u ? this.#one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(u))?.name ?? null : null);
    return { versionId: String(r.version_id), name: String(r.name), size: Number(r.size), sha256: String(r.sha256), title: String(r.title), titleSource: String(r.title_source),
      contactDate: (r.contact_date as string | null) ?? null, siteMode: String(r.site_mode),
      sites: (JSON.parse(String(r.site_ids)) as string[]).map((id) => ({ id, label: this.#siteLabel(id) })), suggested: r.suggested ? JSON.parse(String(r.suggested)) as unknown : null,
      access: r.scope === "user" ? "private" : String(r.scope), accessSite: r.access_site && r.scope === "site" ? { id: String(r.access_site), label: this.#siteLabel(String(r.access_site)) } : null,
      status: String(r.status), error: (r.error as string | null) ?? null, analyze: !!r.analyze, duplicateOf: (r.duplicate_of as string | null) ?? null,
      transcript: r.transcript_version_id ? { versionId: String(r.transcript_version_id), seq: tv?.seq ?? 1, reviewed: !!tm?.reviewed, durationSec: tm?.durationSec ?? null, speakers: tm?.speakers ?? null } : null,
      conversationId: conv?.user_id === actor ? String(r.conversation_id) : null, pendingProposals: pending,
      originConversationId: r.created_by === actor ? (r.origin_conversation_id as string | null) ?? null : null,
      mine: r.created_by === actor, createdBy: name(r.created_by), createdAt: Number(r.created_at), updatedAt: Number(r.updated_at) };
  }
  /** Title, contact date and relevant sites (association only; never access). By the uploader or a member who may register documents there. */
  async updateRecording(actor: string, versionId: string, x: { title?: string; contactDate?: string | null; siteMode?: "sites" | "study" | "auto"; siteIds?: string[] }) {
    const r = this.#one("SELECT * FROM recordings WHERE version_id = ?", versionId);
    if (!r || !this.#canRead(actor, versionId)) return NOT_FOUND;
    const a = this.#requireProject(actor, String(r.project_id), "doc.register");
    if (!a || a === "denied") return DENIED;
    const known = new Set(this.#sql<{ id: string }>("SELECT id FROM sites WHERE project_id = ?", String(r.project_id)).map((s) => s.id));
    if (x.siteIds?.some((s) => !known.has(s))) return fail(400, "unknown site");
    const title = x.title === undefined ? undefined : x.title.trim().slice(0, 120);
    if (title === "") return fail(400, "a title cannot be empty");
    this.#sql(`UPDATE recordings SET title = COALESCE(?, title), title_source = CASE WHEN ? IS NULL THEN title_source ELSE 'user' END, contact_date = CASE WHEN ? THEN ? ELSE contact_date END,
      site_mode = COALESCE(?, site_mode), site_ids = COALESCE(?, site_ids), updated_at = ? WHERE version_id = ?`, title ?? null, title ?? null, x.contactDate !== undefined ? 1 : 0, x.contactDate ?? null,
      x.siteMode ?? null, x.siteIds ? JSON.stringify(x.siteIds) : null, Date.now(), versionId);
    this.#audit(actor, "recording.update", String(r.project_id), versionId, { title: title ?? undefined, contactDate: x.contactDate, siteMode: x.siteMode, sites: x.siteIds });
    return { ok: true as const };
  }
  /** Who may open a private recording (and its transcript) from now on: one site or project-wide. Only the uploader; never narrowed back. */
  async confirmRecordingAccess(actor: string, versionId: string, x: { scope: "site" | "project"; siteId?: string | null }) {
    const r = this.#one("SELECT r.project_id, d.id AS doc_id, d.scope, d.owner_user_id, d.blinded FROM recordings r JOIN versions v ON v.id = r.version_id JOIN documents d ON d.id = v.document_id WHERE r.version_id = ?", versionId);
    if (!r || r.owner_user_id !== actor || r.scope !== "user") return NOT_FOUND;
    const allowed = await this.canRegister(actor, String(r.project_id), { title: "", kind: "source", scope: x.scope, siteId: x.siteId ?? null, blinded: !!r.blinded });
    if (!allowed.ok) return allowed;
    const docs = [String(r.doc_id), ...this.#sql<{ document_id: string }>("SELECT DISTINCT document_id FROM versions WHERE json_extract(meta, '$.transcript.audio.versionId') = ?", versionId).map((d) => d.document_id)];
    this.ctx.storage.transactionSync(() => {
      for (const d of docs) this.#sql("UPDATE documents SET scope = ?, site_id = ?, owner_user_id = NULL WHERE id = ? AND scope = 'user'", x.scope, x.scope === "site" ? x.siteId! : null, d);
      this.#sql("UPDATE recordings SET updated_at = ? WHERE version_id = ?", Date.now(), versionId);
    });
    this.#audit(actor, "recording.access_confirmed", String(r.project_id), versionId, { scope: x.scope, siteId: x.siteId ?? null, documents: docs });
    return { ok: true as const };
  }
  /** Retry a failed step, or prepare proposals again from the existing transcript (a new conversation; never a new transcription). */
  async retryRecording(actor: string, versionId: string, mode: "process" | "analyze") {
    const r = this.#one("SELECT * FROM recordings WHERE version_id = ?", versionId);
    if (!r || !this.#canRead(actor, versionId)) return NOT_FOUND;
    if (r.created_by !== actor) return fail(403, "only the uploader can restart processing");
    if (mode === "process" && !["failed", "uploaded"].includes(String(r.status))) return fail(409, `the recording is ${r.status}`);
    if (mode === "analyze" && !r.transcript_version_id) return fail(409, "transcribe the recording first");
    if (mode === "analyze" && r.status === "queued") return fail(409, "already queued");
    this.#sql("UPDATE recordings SET status = 'queued', analyze = CASE WHEN ? THEN 1 ELSE analyze END, conversation_id = CASE WHEN ? THEN NULL ELSE conversation_id END, error = NULL, updated_at = ? WHERE version_id = ?",
      mode === "analyze" ? 1 : 0, mode === "analyze" ? 1 : 0, Date.now(), versionId);
    await this.ctx.storage.setAlarm(Date.now());
    return { ok: true as const };
  }
  /**
   * Claim a recording for transcription (one paid run per recording): queued, uploaded or failed -> transcribing. Refused while another
   * run holds it or once a transcript exists. A transcription left 'transcribing' for 20 minutes is a lost run: recovery records its booking
   * as unknown cost and fails it; a new claim of a recording run before waits only until that recording's own booking is settled.
   */
  async claimTranscription(actor: string, versionId: string) {
    if (!this.#canRead(actor, versionId)) return NOT_FOUND;
    this.#ensureRecording(actor, versionId, "uploaded");
    const r = this.#one("SELECT status, transcript_version_id, updated_at FROM recordings WHERE version_id = ?", versionId)!;
    if (r.transcript_version_id) return fail(409, "this recording is already transcribed");
    if (r.status === "transcribing" && Number(r.updated_at) > Date.now() - STALE_TRANSCRIPTION_MS) return fail(409, "this recording is being transcribed");
    // A stale run (lost invocation) is first recorded as unknown cost; until the ledger acknowledges it no new run starts.
    // A recording run before (attempts > 0) may have a booking left open: recovery runs (best effort), and the claim waits only for this
    // recording's own booking. A recording never run starts at once, whatever else is being recovered.
    if (Number(this.#one("SELECT attempts FROM recordings WHERE version_id = ?", versionId)?.attempts ?? 0) > 0) {
      await this.#recoverBookings();
      if (await this.#bookingOpen((l) => l === `transcription:${versionId}`)) {
        await this.ctx.storage.setAlarm(Date.now() + RECOVERY_RETRY_MS);
        return fail(409, "the interrupted transcription's cost is still being recorded; try again in a minute");
      }
    }
    // Another request may have claimed it while the ledger was being called: decide again on the current state.
    const now0 = this.#one("SELECT status, transcript_version_id, updated_at FROM recordings WHERE version_id = ?", versionId)!;
    if (now0.transcript_version_id || (now0.status === "transcribing" && Number(now0.updated_at) > Date.now() - STALE_TRANSCRIPTION_MS)) return fail(409, "this recording is being transcribed");
    const now = Date.now();
    this.#sql("UPDATE recordings SET status = 'transcribing', attempts = attempts + 1, error = NULL, updated_at = ? WHERE version_id = ?", now, versionId);
    // Closure F7: every claim (foreground or background) arms its own recovery check for when it would expire, unless an earlier alarm
    // is already set (each alarm run re-arms for the oldest running transcription).
    const due = now + STALE_TRANSCRIPTION_MS + 1000, armed = await this.ctx.storage.getAlarm();
    if (armed === null || armed > due) await this.ctx.storage.setAlarm(due);
    return { ok: true as const };
  }
  async failRecording(versionId: string, error: string) {
    this.#sql("UPDATE recordings SET status = 'failed', error = ?, updated_at = ? WHERE version_id = ?", error.slice(0, 300), Date.now(), versionId);
  }
  /** Internal (the alarm): the job of one queued recording, with what the pipeline needs. */
  async recordingJob(versionId: string) {
    const r = this.#one("SELECT * FROM recordings WHERE version_id = ?", versionId);
    if (!r) return null;
    const c = r.origin_conversation_id ? this.#one<{ case_id: string }>("SELECT case_id FROM conversations WHERE id = ? AND status != 'deleted'", String(r.origin_conversation_id)) : undefined;
    return { versionId, projectId: String(r.project_id), userId: String(r.created_by), status: String(r.status), title: String(r.title), titleSource: String(r.title_source),
      contactDate: (r.contact_date as string | null) ?? null, siteMode: String(r.site_mode), sites: (JSON.parse(String(r.site_ids)) as string[]).map((id) => this.#siteLabel(id) ?? id),
      analyze: !!r.analyze, transcriptVersionId: (r.transcript_version_id as string | null) ?? null, originConversation: c ? { id: String(r.origin_conversation_id), caseId: c.case_id } : null,
      keyterms: (JSON.parse(String(r.options ?? "{}")) as { keyterms?: string[] }).keyterms ?? [],
      projectSites: this.#sql<{ site_number: string; institution_name: string }>("SELECT site_number, institution_name FROM sites WHERE project_id = ? ORDER BY site_number", String(r.project_id))
        .map((x) => `${x.site_number} ${x.institution_name}`) };
  }
  async recordingAnalyzing(versionId: string, conversationId: string | null) {
    this.#sql("UPDATE recordings SET status = 'analyzing', conversation_id = COALESCE(?, conversation_id), updated_at = ? WHERE version_id = ?", conversationId, Date.now(), versionId);
  }
  async recordingTranscribed(versionId: string) {
    this.#sql("UPDATE recordings SET status = 'transcribed', updated_at = ? WHERE version_id = ? AND status IN ('queued', 'transcribing')", Date.now(), versionId);
  }
  /**
   * Think's description of a recording it analyzed (describeRecording): a short title, only when the user gave none, and suggested sites
   * (materially related vs mentioned). Suggestions only: the user confirms sites, and access never changes here.
   */
  async describeRecording(actor: string, conversationId: string, d: { title?: string | null; sites: string[]; mentionedSites: string[] }) {
    const c = this.#one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== actor) return NOT_FOUND;
    const sources = this.#sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ? AND excluded = 0", conversationId).map((x) => x.version_id);
    const rec = this.#sql<{ version_id: string; title_source: string }>(`SELECT version_id, title_source FROM recordings WHERE transcript_version_id IN (${sources.map(() => "?").join(",") || "NULL"})
      OR version_id IN (SELECT json_extract(meta, '$.transcript.audio.versionId') FROM versions WHERE id IN (${sources.map(() => "?").join(",") || "NULL"}))`, ...sources, ...sources);
    if (rec.length !== 1) return fail(400, rec.length ? "this conversation has several recordings: describe them in your reply" : "this conversation has no recording transcript");
    const s = this.#suggestedSites(c.project_id, { sites: d.sites, mentionedSites: d.mentionedSites } as unknown as AnyContent, []);
    const title = (d.title ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const applyTitle = !!title && rec[0]!.title_source !== "user";
    this.#sql("UPDATE recordings SET suggested = ?, title = CASE WHEN ? THEN ? ELSE title END, title_source = CASE WHEN ? THEN 'ai' ELSE title_source END, updated_at = ? WHERE version_id = ?",
      JSON.stringify({ selected: s.selected, candidates: s.candidates }), applyTitle ? 1 : 0, title, applyTitle ? 1 : 0, Date.now(), rec[0]!.version_id);
    return { ok: true as const, titleApplied: applyTitle, suggested: s };
  }

  /** Background processing of queued recordings (transcription, then optional analysis), one at a time; reschedules itself while work remains. */
  async alarm() {
    const { processRecording } = await import("./audio");
    const org = await this.info();
    if (!org) return;
    // A transcription left running past 20 minutes (a lost invocation) is failed and its entry recorded with UNKNOWN cost (the provider
    // may have billed it). Nothing is repeated automatically: a new transcription needs the user's explicit retry.
    // The recording leaves 'transcribing' only once its booking is recorded as unknown cost in the ledger: a ledger failure leaves it to the
    // next alarm (closure F4/F7: accounting recovery completes before the execution is closed; nothing is dispatched again).
    let recoveryPending = !(await this.#recoverBookings());
    // An enrichment claimed but never applied (a lost invocation) is marked interrupted: its provider work may have run, so it is never
    // dispatched again automatically (explicit retry: POST notes/<id>/organize). Its open ledger entries are recorded with unknown cost.
    // Organizational enrichment of notes and Q&A (lightweight models; never blocks or changes access). Failures leave neutral metadata.
    const pending = await this.pendingEnrichment();
    if (pending.length) {
      const { enrich } = await import("./enrich");
      // Claimed synchronously (pending -> running, with run ids) before any dispatch, and a recovery check armed for the claim's expiry.
      const claimed = this.#claimEnrichment(pending);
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

  #noteReadable(actor: string, n: Row) {
    if (n.deleted) return false;
    if (n.scope === "personal") return n.owner_id === actor;
    const project = this.#project(String(n.project_id)), m = project ? this.#member(String(n.project_id), actor) : null;
    return !!project && scopeReadable(m, { restrictBySite: !!project.restrict_by_site }, actor, n.scope === "site" ? { kind: "site", siteId: String(n.site_id) } : { kind: "project" }, false);
  }
  #noteView(actor: string, n: Row) {
    const owner = this.#one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(n.owner_id))?.name ?? null;
    return { id: String(n.id), projectId: (n.project_id as string | null) ?? null, scope: String(n.scope), site: n.site_id ? { id: String(n.site_id), label: this.#siteLabel(String(n.site_id)) } : null,
      title: String(n.title), titleSource: String(n.title_source), body: String(n.body), summary: (n.summary as string | null) ?? null,
      categories: JSON.parse(String(n.categories)) as string[], tags: JSON.parse(String(n.tags)) as string[], infoType: (n.info_type as string | null) ?? null,
      suggestedSites: (JSON.parse(String(n.suggested_sites ?? "[]")) as string[]).map((id) => ({ id, label: this.#siteLabel(id) })), retrieval: String(n.retrieval), pinned: !!n.pinned,
      related: JSON.parse(String(n.related)) as string[], revision: Number(n.revision), userFields: JSON.parse(String(n.user_fields)) as string[], enrichStatus: String(n.enrich_status),
      mine: n.owner_id === actor, owner, createdAt: Number(n.created_at), updatedAt: Number(n.updated_at) };
  }
  /** A note is saved at once (title from the user or the first line); enrichment follows in the background and never blocks it. */
  async createNote(actor: string, x: { projectId?: string | null; scope: "personal" | "project" | "site"; siteId?: string | null; title?: string | null; body: string; pinned?: boolean; related?: string[] }) {
    if (!this.#orgRole(actor)) return DENIED;
    const body = x.body.trim();
    if (!body || body.length > 20000) return fail(400, "a note needs text (at most 20,000 characters)");
    if (x.projectId) {
      const a = this.#requireProject(actor, x.projectId, x.scope === "personal" ? "doc.read" : "assistant.use");
      if (!a) return NOT_FOUND;
      if (a === "denied") return DENIED;
      if (x.siteId && !this.#one("SELECT 1 FROM sites WHERE id = ? AND project_id = ?", x.siteId, x.projectId)) return fail(400, "unknown site");
      if (x.scope === "site" && (!x.siteId || !scopeReadable(a.member, { restrictBySite: !!a.project.restrict_by_site }, actor, { kind: "site", siteId: x.siteId }, false))) return DENIED;
    } else if (x.scope !== "personal") return fail(400, "a project or site note needs its project");
    const id = `note-${crypto.randomUUID()}`, now = Date.now();
    const userTitle = (x.title ?? "").trim().slice(0, 120);
    const title = userTitle || body.split("\n").find((l) => l.trim())!.trim().slice(0, 60);
    this.ctx.storage.transactionSync(() => {
      this.#sql(`INSERT INTO notes (id, project_id, scope, site_id, owner_id, title, title_source, body, pinned, related, user_fields, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, x.projectId ?? null, x.scope, x.scope === "project" ? null : (x.siteId ?? null), actor, title,
        userTitle ? "user" : "auto", body, x.pinned ? 1 : 0, JSON.stringify((x.related ?? []).slice(0, 20)), JSON.stringify(userTitle ? ["title"] : []), now, now);
      this.#sql("INSERT INTO note_revisions (note_id, revision, title, body, by, at) VALUES (?, 1, ?, ?, ?, ?)", id, title, body, actor, now);
    });
    await this.ctx.storage.setAlarm(Date.now());
    return { ok: true as const, note: this.#noteView(actor, this.#one("SELECT * FROM notes WHERE id = ?", id)!) };
  }
  /** Edits: text changes make a new revision (earlier revisions stay; evidence cites a snapshot); edited metadata becomes the user's. */
  async updateNote(actor: string, id: string, x: { title?: string; body?: string; categories?: string[]; tags?: string[]; infoType?: string | null; pinned?: boolean; retrieval?: "auto" | "never"; deleted?: boolean }) {
    const n = this.#one("SELECT * FROM notes WHERE id = ?", id);
    if (!n || !this.#noteReadable(actor, n)) return NOT_FOUND;
    const own = n.owner_id === actor;
    if (!own && (x.deleted !== undefined || x.retrieval !== undefined)) return fail(403, "only the note's author can delete it or change how Mira uses it");
    if (!own && n.project_id && !projectAllows(this.#member(String(n.project_id), actor)?.role, "assistant.use")) return DENIED;
    const fields = new Set(JSON.parse(String(n.user_fields)) as string[]);
    const body = x.body?.trim(), title = x.title?.trim().slice(0, 120);
    if (body === "" || title === "") return fail(400, "a note needs a title and text");
    for (const [k, v] of [["title", title], ["categories", x.categories], ["tags", x.tags], ["infoType", x.infoType]] as const) if (v !== undefined) fields.add(k);
    const textChanged = (body !== undefined && body !== n.body) || (title !== undefined && title !== n.title);
    const bodyChanged = body !== undefined && body !== n.body;
    const now = Date.now(), revision = Number(n.revision) + (textChanged ? 1 : 0);
    this.ctx.storage.transactionSync(() => {
      this.#sql(`UPDATE notes SET title = COALESCE(?, title), title_source = CASE WHEN ? IS NULL THEN title_source ELSE 'user' END, body = COALESCE(?, body), categories = COALESCE(?, categories),
        tags = COALESCE(?, tags), info_type = CASE WHEN ? THEN ? ELSE info_type END, pinned = COALESCE(?, pinned), retrieval = COALESCE(?, retrieval), deleted = COALESCE(?, deleted),
        user_fields = ?, revision = ?, enrich_status = CASE WHEN ? THEN 'pending' ELSE enrich_status END, updated_at = ? WHERE id = ?`,
        title ?? null, title ?? null, body ?? null, x.categories ? JSON.stringify(x.categories.slice(0, 6)) : null, x.tags ? JSON.stringify(x.tags.map((t) => t.slice(0, 30)).slice(0, 10)) : null,
        x.infoType !== undefined ? 1 : 0, x.infoType ?? null, x.pinned === undefined ? null : x.pinned ? 1 : 0, x.retrieval ?? null, x.deleted === undefined ? null : x.deleted ? 1 : 0,
        JSON.stringify([...fields]), revision, bodyChanged ? 1 : 0, now, id);
      if (textChanged) this.#sql("INSERT INTO note_revisions (note_id, revision, title, body, by, at) VALUES (?, ?, ?, ?, ?, ?)", id, revision, title ?? String(n.title), body ?? String(n.body), actor, now);
    });
    if (bodyChanged) await this.ctx.storage.setAlarm(Date.now());
    return { ok: true as const, note: this.#noteView(actor, this.#one("SELECT * FROM notes WHERE id = ?", id)!) };
  }
  /** Notes the reader may open: their personal notes, and project and site notes of their projects (site restriction applies). */
  async listNotes(actor: string, f: { projectId?: string | null; scopes?: string[]; siteIds?: string[]; category?: string; query?: string; mine?: boolean; cursor?: { at: number; id: string } | null; limit?: number }) {
    if (!this.#orgRole(actor)) return DENIED;
    if (f.projectId && !this.#member(f.projectId, actor)) return NOT_FOUND;
    const limit = Math.max(1, Math.min(f.limit ?? 30, 100));
    const where = ["n.deleted = 0", "((n.scope = 'personal' AND n.owner_id = ?) OR (n.scope <> 'personal' AND n.project_id IN (SELECT project_id FROM project_members WHERE user_id = ?)))"], args: SqlStorageValue[] = [actor, actor];
    if (f.projectId) { where.push("n.project_id = ?"); args.push(f.projectId); }
    if (f.scopes?.length) { where.push(`n.scope IN (${f.scopes.map(() => "?").join(",")})`); args.push(...f.scopes); }
    if (f.mine) { where.push("n.owner_id = ?"); args.push(actor); }
    if (f.siteIds?.length) { const q = f.siteIds.map(() => "?").join(","); where.push(`(n.site_id IN (${q}) OR EXISTS (SELECT 1 FROM json_each(COALESCE(n.suggested_sites, '[]')) j WHERE j.value IN (${q})))`); args.push(...f.siteIds, ...f.siteIds); }
    if (f.category) { where.push("EXISTS (SELECT 1 FROM json_each(n.categories) j WHERE j.value = ?)"); args.push(f.category); }
    for (const t of (f.query ?? "").toLowerCase().split(/\s+/).filter((w) => w.length > 1).slice(0, 6)) { where.push("instr(lower(n.title || ' ' || n.body || ' ' || n.tags || ' ' || COALESCE(n.summary, '')), ?) > 0"); args.push(t); }
    const out: ReturnType<OrganizationStore["noteViewPublic"]>[] = [];
    let cursor = f.cursor ?? null, more = false;
    for (let round = 0; round < 10 && out.length < limit; round++) {
      const w = [...where], a = [...args];
      if (cursor) { w.push("(n.pinned * 10000000000000 + n.updated_at, n.id) < (?, ?)"); a.push(cursor.at, cursor.id); }
      const rows = this.#sql(`SELECT n.* FROM notes n WHERE ${w.join(" AND ")} ORDER BY n.pinned * 10000000000000 + n.updated_at DESC, n.id DESC LIMIT ?`, ...a, limit + 1);
      more = rows.length > limit;
      for (const n of rows.slice(0, limit)) {
        cursor = { at: Number(n.pinned) * 1e13 + Number(n.updated_at), id: String(n.id) };
        if (this.#noteReadable(actor, n)) out.push(this.#noteView(actor, n));
        if (out.length >= limit) break;
      }
      if (!more) break;
    }
    return { ok: true as const, notes: out, next: more || out.length >= limit ? cursor : null };
  }
  noteViewPublic(actor: string, n: Row) { return this.#noteView(actor, n); }
  #siteIdsByName(projectId: string, names: string[]) {
    return names.flatMap((s) => this.#sql<{ id: string }>("SELECT id FROM sites WHERE project_id = ? AND (site_number = ? OR instr(lower(institution_name), lower(?)) > 0 OR instr(lower(?), site_number) > 0)",
      projectId, s, s, s).map((x) => x.id));
  }
  /** Think's on-demand note retrieval: informal reference. Personal notes only when the user asked about their own notes; 'never' excluded. */
  async agentNotes(actor: string, conversationId: string, f: { query?: string; sites?: string[]; personal?: boolean }) {
    const c = this.#one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ? AND status != 'deleted'", conversationId);
    if (!c || c.user_id !== actor) return NOT_FOUND;
    const r = await this.listNotes(actor, { projectId: c.project_id, scopes: f.personal ? ["personal", "project", "site"] : ["project", "site"], siteIds: this.#siteIdsByName(c.project_id, f.sites ?? []), query: f.query, limit: 10 });
    if (!r.ok) return r;
    // Personal content given to Think is recorded against the conversation: an answer from it is never shared for review (F1).
    if (r.notes.some((n) => n.scope === "personal" && n.retrieval !== "never")) this.#audit(actor, "notes.personal_read", c.project_id, conversationId);
    // The sites of what Think received, kept against the conversation: a shared answer's coverage comes from what was actually read (F1).
    const noteSites = [...new Set(r.notes.filter((n) => n.scope === "site" && n.retrieval !== "never" && n.site).map((n) => n.site!.id))];
    if (r.notes.length) this.#audit(actor, "notes.agent_read", c.project_id, conversationId, { notes: r.notes.map((n) => n.id), sites: noteSites });
    return { ok: true as const, notes: r.notes.filter((n) => n.retrieval !== "never").map((x) => ({ noteId: x.id, revision: x.revision, scope: x.scope, site: x.site?.label ?? null, title: x.title,
      generatedSummary: x.summary, text: x.body.slice(0, 4000), truncated: x.body.length > 4000, categories: x.categories, infoType: x.infoType, author: x.owner, updatedAt: seoulDate(x.updatedAt) })) };
  }
  /** Destination authorization for a note snapshot: a current project member allowed to register documents and use the assistant. */
  #snapshotDestination(actor: string, projectId: string) {
    for (const action of ["doc.register", "assistant.use"] as const) {
      const a = this.#requireProject(actor, projectId, action);
      if (!a) return NOT_FOUND;
      if (a === "denied") return DENIED;
    }
    return null;
  }
  /** A registered note snapshot whose conversation could not start: removed again (never usable evidence). Returns its storage key. */
  async discardNoteSnapshot(actor: string, versionId: string) {
    const v = this.#one<{ document_id: string; r2_key: string; created_by: string; meta: string | null }>("SELECT document_id, r2_key, created_by, meta FROM versions WHERE id = ?", versionId);
    if (!v || v.created_by !== actor || !(JSON.parse(v.meta ?? "{}") as { note?: unknown }).note) return null;
    if (this.#one("SELECT 1 FROM conversation_sources s JOIN conversations c ON c.id = s.conversation_id WHERE s.version_id = ? AND c.status != 'deleted'", versionId)) return null; // in use: kept
    const d = this.#one<{ project_id: string }>("SELECT project_id FROM documents WHERE id = ?", v.document_id);
    this.ctx.storage.transactionSync(() => {
      this.#sql("DELETE FROM versions WHERE id = ?", versionId);
      this.#sql("DELETE FROM documents WHERE id = ? AND NOT EXISTS (SELECT 1 FROM versions WHERE document_id = ?)", v.document_id, v.document_id);
    });
    this.#audit(actor, "note.snapshot_discarded", d?.project_id ?? null, v.document_id, { versionId });
    return v.r2_key;
  }
  /** A note's current revision for a snapshot document (evidence): what, where and who may read it. */
  async noteForSnapshot(actor: string, id: string) {
    const n = this.#one("SELECT * FROM notes WHERE id = ?", id);
    if (!n || !this.#noteReadable(actor, n) || !n.project_id) return NOT_FOUND;
    const dest = this.#snapshotDestination(actor, String(n.project_id));
    if (dest) return dest;
    return { ok: true as const, projectId: String(n.project_id), scope: String(n.scope), siteId: (n.site_id as string | null) ?? null, title: String(n.title), body: String(n.body), revision: Number(n.revision) };
  }
  /** The note snapshot document: the note's revision as a registered text version with the note's own visibility (personal stays personal). */
  async registerNoteSnapshot(actor: string, noteId: string, documentId: string, versionId: string, v: { name: string; sha256: string; size: number; key: string }, expectedRevision: number) {
    const n = await this.noteForSnapshot(actor, noteId);
    if (!n.ok) return n;
    // The bytes must be exactly the note as it is now, at the revision they were made from: an edit during storage is a conflict, never
    // a snapshot registered under the wrong revision.
    const now0 = new TextEncoder().encode(noteSnapshotText(n.title, n.body));
    const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", now0))].map((x) => x.toString(16).padStart(2, "0")).join("");
    if (n.revision !== expectedRevision || digest !== v.sha256 || now0.byteLength !== v.size) return fail(409, "the note changed while its snapshot was being prepared; try again");
    const org = await this.info();
    if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
    // Last synchronous check before registration (no await from here to the insert): the note still exists, the user can still read it,
    // and it is still exactly this revision and text. Deletion or an access change during hashing is refused (closure F6).
    const cur = this.#one("SELECT * FROM notes WHERE id = ?", noteId);
    if (!cur || !this.#noteReadable(actor, cur)) return NOT_FOUND;
    // ... and the destination: still a member of the project who may register documents and start a conversation (closure F6).
    const dest = this.#snapshotDestination(actor, n.projectId);
    if (dest) return dest;
    if (Number(cur.revision) !== expectedRevision || String(cur.body) !== n.body || String(cur.title) !== n.title || String(cur.scope) !== n.scope || ((cur.site_id as string | null) ?? null) !== n.siteId)
      return fail(409, "the note changed while its snapshot was being prepared; try again");
    const scope = n.scope === "personal" ? "user" : n.scope, now = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'project', 'source', ?, 0, ?, ?)",
        documentId, n.projectId, scope, scope === "site" ? n.siteId : null, scope === "user" ? actor : null, `노트: ${n.title}`.slice(0, 200), actor, now);
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, meta) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)",
        versionId, documentId, v.name, v.sha256, v.size, v.key, actor, now, JSON.stringify({ note: { id: noteId, revision: n.revision } }));
    });
    this.#audit(actor, "note.snapshot", n.projectId, documentId, { noteId, revision: n.revision, versionId });
    return { ok: true as const, projectId: n.projectId, versionId, title: n.title };
  }

  #qaParticipant(threadId: string, userId: string) { return this.#one<{ role: string; pending: number; last_read_seq: number }>("SELECT role, pending, last_read_seq FROM qa_participants WHERE thread_id = ? AND user_id = ?", threadId, userId); }
  #qaReadable(actor: string, t: Row) {
    const project = this.#project(String(t.project_id)), m = project ? this.#member(String(t.project_id), actor) : null;
    if (!project || !m || !projectAllows(m.role, "doc.read")) return false;
    // Participation alone never grants access: every reader must be able to read what the thread's Mira snapshots rest on, now.
    if (!this.#qaSourcesReadable(actor, String(t.id), String(t.project_id))) return false;
    if (this.#qaParticipant(String(t.id), actor)) return true;
    return (t.visibility === "project" || t.visibility === "site") && scopeReadable(m, { restrictBySite: !!project.restrict_by_site }, actor, t.visibility === "site" ? { kind: "site", siteId: String(t.site_id) } : { kind: "project" }, false);
  }
  /** Who among `users` cannot read every pinned source (a snapshot never carries a source to someone who could not open it). */
  #pinProblem(users: string[], pins: { versionId: string; documentName?: string }[]) {
    for (const u of users) for (const p of pins) if (!this.#canRead(u, p.versionId)) {
      const name = this.#one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", u)?.name ?? "a recipient";
      return `${name} cannot open the cited source "${p.documentName ?? p.versionId}": choose another reviewer or share without that evidence`;
    }
    return null;
  }
  /** "Ask Mira" from a thread: its content (site, coverage) enters the new conversation, so a later shared answer carries it too (F1). */
  async noteQaAsk(actor: string, threadId: string, conversationId: string) {
    const t = this.#sql<Row>("SELECT project_id, visibility, site_id FROM qa_threads WHERE id = ?", threadId)[0];
    const c = this.#sql<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ?", conversationId)[0];
    if (!t || !c || c.user_id !== actor || c.project_id !== t.project_id) return;
    const cov = this.#qaCoverage(threadId);
    const sites = [...new Set([...(t.visibility === "site" && t.site_id ? [String(t.site_id)] : []), ...cov.flatMap((x) => x.sites ?? [])])];
    this.#audit(actor, "qa.agent_read", String(t.project_id), conversationId, { threads: [threadId], sites, unblinded: cov.some((x) => x.unblinded) });
  }

  /** Every source a thread rests on: the cited pins and the uncited dependencies of its Mira snapshots (never the coverage entries). */
  #qaPins(threadId: string) {
    return this.#sql<{ evidence: string }>("SELECT evidence FROM qa_posts WHERE thread_id = ?", threadId)
      .flatMap((p) => JSON.parse(p.evidence) as QaEvidence[]).filter((e): e is QaPin | QaDependency => !!(e as { versionId?: string }).versionId);
  }
  /** The operational coverage the Mira snapshots of a thread were made under (records, notes and Q&A Think could reach for their author). */
  #qaCoverage(threadId: string) {
    return this.#sql<{ evidence: string }>("SELECT evidence FROM qa_posts WHERE thread_id = ? AND kind = 'ai_answer'", threadId)
      .flatMap((p) => JSON.parse(p.evidence) as QaEvidence[]).filter((e): e is QaCoverage => !!(e as QaCoverage).coverage).map((e) => e.coverage);
  }
  /**
   * F1 (pilot.4 review): the information scope of a Mira answer shared from a conversation. Besides its resolved citations, Think may have
   * used anything connected to the conversation (cited or not) and the operational records, notes and Q&A its author can read. A snapshot
   * therefore carries (a) every version connected to the conversation as an uncited dependency and (b) its author's coverage where it is
   * narrower than the project (site-restricted projects, unblinded members). Refused when personal notes were given to Think in it.
   */
  #snapshotScope(actor: string, projectId: string, conversationId: string): { ok: true; deps: QaDependency[]; coverage: QaCoverage[] } | { ok: false; status: number; error: string } {
    const c = this.#one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ? AND status != 'deleted'", conversationId);
    if (!c || c.user_id !== actor || c.project_id !== projectId) return fail(404, "the source conversation is not yours in this project");
    if (this.#one("SELECT 1 FROM audit WHERE action = 'notes.personal_read' AND target = ?", conversationId)) return fail(409, "this conversation used your personal notes: share the answer by writing it in the thread instead");
    const deps = this.#sql<{ version_id: string; name: string }>("SELECT version_id, name FROM conversation_sources WHERE conversation_id = ?", conversationId)
      .map((r) => ({ versionId: r.version_id, documentName: r.name, dependency: true as const }));
    const project = this.#project(projectId)!, m = this.#member(projectId, actor)!;
    // Operational content Think received in this conversation (records, notes, Q&A; audited at each read): its site-scoped items and
    // any blinded record set the coverage, whoever the author is. A site-limited author in a site-restricted project also keeps their
    // own sites (conservative: covers anything their reads could reach).
    const reads = this.#sql<{ action: string; detail: string | null }>("SELECT action, detail FROM audit WHERE target = ? AND action IN ('record.agent_read', 'notes.agent_read', 'qa.agent_read')", conversationId)
      .map((a) => ({ action: a.action, d: JSON.parse(a.detail ?? "{}") as { records?: string[]; sites?: string[]; unblinded?: boolean } }));
    const sites = new Set<string>(reads.filter((a) => a.action !== "record.agent_read").flatMap((a) => a.d.sites ?? []));
    let blindedRead = reads.some((a) => a.d.unblinded === true);
    const recordIds = [...new Set(reads.filter((a) => a.action === "record.agent_read").flatMap((a) => a.d.records ?? []))];
    for (const r of recordIds.length ? this.#sql<{ scope: string | null; site_id: string | null; blinded: number }>(`SELECT scope, site_id, blinded FROM records WHERE id IN (${recordIds.map(() => "?").join(",")})`, ...recordIds) : []) {
      if (r.scope === "site" && r.site_id) sites.add(r.site_id);
      if (r.blinded) blindedRead = true;
    }
    // Q&A content Think received (published retrieval, Ask Mira): every source that thread rests on (pins and inherited dependencies) and
    // its coverage and site are inherited, so passing content through another conversation, once or repeatedly, never widens it (closure F1).
    const threadIds = [...new Set(reads.filter((a) => a.action === "qa.agent_read").flatMap((a) => (a.d as { threads?: string[] }).threads ?? []))];
    for (const tid of threadIds) {
      const t = this.#one<{ visibility: string; site_id: string | null }>("SELECT visibility, site_id FROM qa_threads WHERE id = ?", tid);
      if (t?.visibility === "site" && t.site_id) sites.add(t.site_id);
      for (const pin of this.#qaPins(tid)) if (!deps.some((d) => d.versionId === pin.versionId)) deps.push({ versionId: pin.versionId, documentName: pin.documentName ?? "", dependency: true });
      for (const c of this.#qaCoverage(tid)) { for (const x of c.sites ?? []) sites.add(x); if (c.unblinded) blindedRead = true; }
    }
    if (project.restrict_by_site && SITE_LIMITED.includes(m.role)) for (const x of m.sites) sites.add(x);
    const coverage: QaCoverage[] = [];
    if (sites.size) coverage.push({ coverage: { sites: [...sites].sort() } });
    if (blindedRead || (project.blinded && m.unblinded)) coverage.push({ coverage: { unblinded: true } });
    return { ok: true, deps, coverage };
  }
  /** Whether `userId` can read everything a thread's Mira snapshots rest on, now: every pin and dependency, and the authors' coverage. */
  #qaSourcesReadable(userId: string, threadId: string, projectId: string) {
    if (!this.#qaPins(threadId).every((p) => this.#canRead(userId, p.versionId))) return false;
    const cov = this.#qaCoverage(threadId);
    if (!cov.length) return true;
    const project = this.#project(projectId), m = project ? this.#member(projectId, userId) : null;
    if (!project || !m) return false;
    return cov.every((c) => (!c.unblinded || m.unblinded) && (c.sites ?? []).every((siteId) => scopeReadable(m, { restrictBySite: !!project.restrict_by_site }, userId, { kind: "site", siteId }, false)));
  }
  /** Who among `users` could not read a snapshot with these dependencies and coverage (a named refusal, so the sharer can act on it). */
  #snapshotProblem(users: string[], projectId: string, pins: { versionId: string; documentName?: string }[], coverage: QaCoverage[]) {
    const p = this.#pinProblem(users, pins);
    if (p) return p;
    const project = this.#project(projectId)!;
    for (const u of users) {
      const m = this.#member(projectId, u);
      const ok = !!m && coverage.every(({ coverage: c }) => (!c.unblinded || m.unblinded) && (c.sites ?? []).every((siteId) => scopeReadable(m, { restrictBySite: !!project.restrict_by_site }, u, { kind: "site", siteId }, false)));
      if (!ok) return `${this.#one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", u)?.name ?? "a recipient"} cannot read all the records, notes or unblinded information this answer may rest on: choose a reviewer with the same site and blinding access`;
    }
    return null;
  }
  #qaMembersOk(projectId: string, users: string[]) {
    for (const u of users) if (!this.#member(projectId, u)) return fail(400, "every recipient must be a member of the project");
    return null;
  }
  #qaInsertPost(threadId: string, p: { kind: string; author: string; body: string; onBehalf?: string | null; channel?: string | null; saidDate?: string | null; evidence?: unknown[];
    sourceConversationId?: string | null; sourceRunId?: string | null; clientId?: string | null }) {
    const seq = Number(this.#one<{ s: number }>("SELECT last_seq + 1 AS s FROM qa_threads WHERE id = ?", threadId)!.s), now = Date.now(), id = `qp-${crypto.randomUUID()}`;
    this.#sql(`INSERT INTO qa_posts (id, thread_id, seq, kind, author_id, on_behalf, channel, said_date, body, evidence, source_conversation_id, source_run_id, client_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, threadId, seq, p.kind, p.author, p.onBehalf ?? null, p.channel ?? null, p.saidDate ?? null, p.body.slice(0, 20000),
      JSON.stringify(p.evidence ?? []), p.sourceConversationId ?? null, p.sourceRunId ?? null, p.clientId ?? null, now);
    this.#sql("UPDATE qa_threads SET last_seq = ?, updated_at = ? WHERE id = ?", seq, now, threadId);
    this.#sql("UPDATE qa_participants SET last_read_seq = ? WHERE thread_id = ? AND user_id = ?", seq, threadId, p.author);
    return { id, seq };
  }
  #qaAdd(threadId: string, users: string[], role: string, by: string, pending: boolean) {
    for (const u of users) this.#sql(`INSERT INTO qa_participants (thread_id, user_id, role, pending, added_by, added_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(thread_id, user_id) DO UPDATE SET pending = MAX(pending, excluded.pending)`, threadId, u, role, pending ? 1 : 0, by, Date.now());
  }
  /**
   * A new Q&A thread. `direct`: a question to members (no model call). `manual`: a question and answer that happened elsewhere, recorded by
   * the CRA (the answer is a record of what someone said, not their confirmation; a member respondent may be asked to confirm). `review`: a
   * selected Mira answer snapshot (built by the Worker from the conversation turn) sent to reviewers. Only participants can read it.
   */
  async createQa(actor: string, projectId: string, x: { origin: "direct" | "manual" | "review"; question: string; title?: string | null; recipients?: string[]; siteIds?: string[];
    questioner?: string | null; questionDate?: string | null; channel?: string | null; answer?: { body: string; onBehalf?: string | null; saidDate?: string | null; channel?: string | null } | null;
    confirmer?: string | null; ai?: { body: string; evidence: QaPin[]; conversationId: string; runId: string; instructions?: string | null } | null; clientId?: string | null }) {
    const a = this.#requireProject(actor, projectId, "doc.read");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    const question = x.question.trim();
    if (!question) return fail(400, "a question is required");
    const recipients = [...new Set((x.recipients ?? []).filter((u) => u !== actor))];
    const bad = this.#qaMembersOk(projectId, [...recipients, ...(x.confirmer ? [x.confirmer] : [])]);
    if (bad) return bad;
    if (x.origin === "direct" && !recipients.length) return fail(400, "choose who should answer (or ask Mira in a conversation)");
    let aiEvidence: QaEvidence[] = [];
    if (x.ai) {
      const sc = this.#snapshotScope(actor, projectId, x.ai.conversationId);
      if (!sc.ok) return sc;
      const deps = sc.deps.filter((d) => !x.ai!.evidence.some((p) => p.versionId === d.versionId));
      const p = this.#snapshotProblem([actor, ...recipients, ...(x.confirmer ? [x.confirmer] : [])], projectId, [...x.ai.evidence, ...deps], sc.coverage);
      if (p) return fail(409, p);
      aiEvidence = [...x.ai.evidence, ...deps, ...sc.coverage];
    }
    const known = new Set(this.#sql<{ id: string }>("SELECT id FROM sites WHERE project_id = ?", projectId).map((s) => s.id));
    if ((x.siteIds ?? []).some((s) => !known.has(s))) return fail(400, "unknown site");
    if (x.clientId) { const dup = this.#one<{ thread_id: string }>("SELECT thread_id FROM qa_posts WHERE client_id = ?", x.clientId); if (dup) return { ok: true as const, threadId: dup.thread_id, duplicate: true }; }
    const id = `qa-${crypto.randomUUID()}`, now = Date.now(), userTitle = (x.title ?? "").trim().slice(0, 120);
    this.ctx.storage.transactionSync(() => {
      this.#sql(`INSERT INTO qa_threads (id, project_id, title, title_source, question, status, visibility, sites, origin, questioner, question_date, question_channel, source_conversation_id, user_fields, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'participants', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, projectId, userTitle || question.split("\n")[0]!.slice(0, 60), userTitle ? "user" : "auto", question,
        x.answer || x.ai ? "answered" : "open", JSON.stringify(x.siteIds ?? []), x.origin, x.questioner ?? null, x.questionDate ?? null, x.channel ?? null, x.ai?.conversationId ?? null,
        JSON.stringify([...(userTitle ? ["title"] : []), ...(x.siteIds?.length ? ["sites"] : [])]), actor, now, now);
      this.#qaAdd(id, [actor], "asker", actor, false);
      this.#qaInsertPost(id, { kind: "question", author: actor, body: question, onBehalf: x.questioner ?? null, channel: x.channel ?? null, saidDate: x.questionDate ?? null, clientId: x.clientId ?? null });
      if (x.answer) this.#qaInsertPost(id, { kind: "recorded_answer", author: actor, body: x.answer.body, onBehalf: x.answer.onBehalf ?? null, saidDate: x.answer.saidDate ?? null, channel: x.answer.channel ?? null });
      if (x.ai) {
        this.#qaInsertPost(id, { kind: "ai_answer", author: actor, body: x.ai.body, evidence: aiEvidence, sourceConversationId: x.ai.conversationId, sourceRunId: x.ai.runId });
        this.#qaInsertPost(id, { kind: "review_request", author: actor, body: x.ai.instructions?.trim() || "Mira의 답변을 검토해 주세요." });
      }
      this.#qaAdd(id, recipients, x.ai ? "reviewer" : "recipient", actor, true);
      if (x.confirmer) this.#qaAdd(id, [x.confirmer], "confirmer", actor, true);
    });
    this.#audit(actor, "qa.create", projectId, id, { origin: x.origin, recipients, confirmer: x.confirmer ?? null, pins: x.ai?.evidence.length ?? 0 });
    await this.ctx.storage.setAlarm(Date.now());
    return { ok: true as const, threadId: id };
  }
  /** A message in a thread. Answers move an open thread to answered; a clarification waits on the asker; a review request adds reviewers. */
  async postQa(actor: string, threadId: string, x: { kind: "answer" | "recorded_answer" | "comment" | "clarification" | "review_request" | "ai_answer"; body: string; onBehalf?: string | null;
    channel?: string | null; saidDate?: string | null; recipients?: string[]; clientId?: string | null; ai?: { evidence: QaPin[]; conversationId: string; runId: string } | null }) {
    const t = this.#one("SELECT * FROM qa_threads WHERE id = ?", threadId);
    if (!t || !this.#qaReadable(actor, t)) return NOT_FOUND;
    if (!x.body.trim()) return fail(400, "write something");
    if (x.clientId && this.#one("SELECT 1 FROM qa_posts WHERE client_id = ?", x.clientId)) return { ok: true as const, duplicate: true };
    const recipients = [...new Set((x.recipients ?? []).filter((u) => u !== actor))];
    const bad = this.#qaMembersOk(String(t.project_id), recipients);
    if (bad) return bad;
    const readers = [...new Set([...this.#sql<{ user_id: string }>("SELECT user_id FROM qa_participants WHERE thread_id = ?", threadId).map((p) => p.user_id), actor, ...recipients])];
    if (t.visibility !== "participants" && x.ai) return fail(409, "a published Q&A takes no new Mira analysis: start a new thread");
    let aiEvidence: QaEvidence[] = [];
    if (x.ai) {
      const sc = this.#snapshotScope(actor, String(t.project_id), x.ai.conversationId);
      if (!sc.ok) return sc;
      aiEvidence = [...x.ai.evidence, ...sc.deps.filter((d) => !x.ai!.evidence.some((p) => p.versionId === d.versionId)), ...sc.coverage];
    }
    const p = this.#snapshotProblem(readers, String(t.project_id), [...this.#qaPins(threadId), ...aiEvidence.filter((e): e is QaPin | QaDependency => !!(e as { versionId?: string }).versionId)],
      [...this.#qaCoverage(threadId).map((coverage) => ({ coverage })), ...aiEvidence.filter((e): e is QaCoverage => !!(e as QaCoverage).coverage)]);
    if (p) return fail(409, p);
    const post = this.ctx.storage.transactionSync(() => {
      this.#qaAdd(threadId, [actor], "participant", actor, false);
      const r = this.#qaInsertPost(threadId, { kind: x.kind, author: actor, body: x.body.trim(), onBehalf: x.onBehalf ?? null, channel: x.channel ?? null, saidDate: x.saidDate ?? null, clientId: x.clientId ?? null,
        evidence: x.ai ? aiEvidence : undefined, sourceConversationId: x.ai?.conversationId ?? null, sourceRunId: x.ai?.runId ?? null });
      this.#sql("UPDATE qa_participants SET pending = 0 WHERE thread_id = ? AND user_id = ? AND role <> 'confirmer'", threadId, actor);
      if ((x.kind === "answer" || x.kind === "recorded_answer" || x.kind === "ai_answer") && t.status === "open") this.#sql("UPDATE qa_threads SET status = 'answered' WHERE id = ?", threadId);
      if (x.kind === "clarification") this.#sql("UPDATE qa_participants SET pending = 1 WHERE thread_id = ? AND role = 'asker'", threadId);
      if (recipients.length) this.#qaAdd(threadId, recipients, x.kind === "review_request" ? "reviewer" : "recipient", actor, true);
      return r;
    });
    return { ok: true as const, postId: post.id, seq: post.seq };
  }
  /**
   * Confirmation of one answer: 'direct' when the person who gave the answer confirms it (its author, or the member asked to confirm a
   * recorded answer), 'recorded' when someone else records it as the answer, 'reviewed' when a person accepts Mira's answer. The stated
   * authority (PM, Medical Monitor, Sponsor...) is the confirmer's statement; a PM's answer is not by itself a medical decision.
   */
  async confirmQa(actor: string, threadId: string, x: { postId: string; authority?: string | null }) {
    const t = this.#one("SELECT * FROM qa_threads WHERE id = ?", threadId);
    const me = t ? this.#qaParticipant(threadId, actor) : undefined;
    if (!t || !me || !this.#qaReadable(actor, t)) return NOT_FOUND;
    const p = this.#one("SELECT * FROM qa_posts WHERE id = ? AND thread_id = ?", x.postId, threadId);
    if (!p || !["answer", "recorded_answer", "ai_answer"].includes(String(p.kind))) return fail(400, "choose an answer to confirm");
    if (t.status === "superseded") return fail(409, "this Q&A was superseded");
    // A published answer is pinned (its post, confirmation and applicability): confirming another answer never replaces it implicitly.
    if (t.status === "published") return fail(409, "this answer is published: to replace it, record the new answer in a new Q&A and supersede this one");
    const confirmation = p.kind === "ai_answer" ? "reviewed" : (p.kind === "answer" && p.author_id === actor) || (p.kind === "recorded_answer" && me.role === "confirmer") ? "direct" : "recorded";
    const now = Date.now(), authority = (x.authority ?? "").trim().slice(0, 80) || null;
    this.ctx.storage.transactionSync(() => {
      this.#sql("UPDATE qa_threads SET status = 'confirmed', confirmed_post_id = ?, confirmed_by = ?, confirmed_at = ?, confirmation = ?, authority = ?, updated_at = ? WHERE id = ?",
        x.postId, actor, now, confirmation, authority, now, threadId);
      this.#qaInsertPost(threadId, { kind: "confirmation", author: actor, body: `답변 확정 (${confirmation === "direct" ? "답변자 본인 확인" : confirmation === "reviewed" ? "Mira 답변 검토·채택" : "기록자 확인"}${authority ? ` · ${authority}` : ""})` });
      this.#sql("UPDATE qa_participants SET pending = 0 WHERE thread_id = ? AND user_id = ?", threadId, actor);
    });
    this.#audit(actor, "qa.confirm", String(t.project_id), threadId, { postId: x.postId, confirmation, authority });
    return { ok: true as const, confirmation };
  }
  /** Explicit publication of a confirmed answer as project knowledge, at a scope the pinned evidence allows. Never automatic. */
  async publishQa(actor: string, threadId: string, x: { scope: "project" | "site"; siteId?: string | null; applicability?: string | null }) {
    const t = this.#one("SELECT * FROM qa_threads WHERE id = ?", threadId);
    if (!t || !this.#qaReadable(actor, t)) return NOT_FOUND;
    if (!projectAllows(this.#member(String(t.project_id), actor)?.role, "record.approve")) return DENIED;
    if (!t.confirmed_post_id) return fail(409, "confirm an answer before publishing");
    // F5: a publication is pinned (scope, applicability, publisher, time); changing it means a new Q&A that supersedes this one.
    // Publication is only from the confirmed state: a published or superseded thread keeps its historical publication (closure F5).
    if (t.status === "superseded") return fail(409, "this Q&A was superseded: its historical publication stays as it was");
    if (t.status === "published") return fail(409, "already published: to change its scope or applicability, record a new Q&A and supersede this one");
    if (t.status !== "confirmed") return fail(409, "confirm an answer before publishing");
    if (x.scope === "site" && !this.#one("SELECT 1 FROM sites WHERE id = ? AND project_id = ?", x.siteId ?? "", String(t.project_id))) return fail(400, "unknown site");
    const pins = this.#qaPins(threadId);
    if (pins.some((p) => !!this.#one<{ blinded: number }>("SELECT d.blinded FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", p.versionId)?.blinded)) return fail(409, "answers resting on blinded sources stay with their participants");
    const constraint = this.#accessConstraint([...new Set(pins.map((p) => p.versionId))].map((versionId) => ({ versionId, name: "", visibility: "project" as const, siteId: null, site: null, blinded: false, taskUpload: false })));
    if (!constraint) return fail(400, "the cited sources span several sites: publish separate site answers");
    if (constraint.kind === "site" && (x.scope !== "site" || x.siteId !== constraint.siteId)) return fail(400, "the cited sources are site-restricted: publish to that site");
    // An answer made under a narrower coverage (one site's records; unblinded information) is published no wider than that coverage.
    const cov = this.#qaCoverage(threadId);
    if (cov.some((c) => c.unblinded)) return fail(409, "this answer may rest on unblinded information: it stays with its participants");
    const covSites = [...new Set(cov.flatMap((c) => c.sites ?? []))];
    if (covSites.length > 1 || (covSites.length === 1 && (x.scope !== "site" || x.siteId !== covSites[0]))) return fail(400, covSites.length === 1 ? "this answer may rest on one site's records: publish to that site" : "this answer may rest on several sites' records: it stays with its participants");
    const now = Date.now();
    this.#sql("UPDATE qa_threads SET status = 'published', visibility = ?, site_id = ?, applicability = ?, published_by = ?, published_at = ?, updated_at = ? WHERE id = ?",
      x.scope, x.scope === "site" ? x.siteId! : null, (x.applicability ?? "").trim().slice(0, 300) || null, actor, now, now, threadId);
    this.#audit(actor, "qa.publish", String(t.project_id), threadId, { scope: x.scope, siteId: x.siteId ?? null, postId: String(t.confirmed_post_id), applicability: (x.applicability ?? "").trim().slice(0, 300) || null });
    return { ok: true as const };
  }
  /** A newer answer replaces this one (kept, marked superseded, linked); never deleted. */
  async supersedeQa(actor: string, threadId: string, by: string) {
    const t = this.#one("SELECT * FROM qa_threads WHERE id = ?", threadId), n = this.#one("SELECT * FROM qa_threads WHERE id = ?", by);
    if (!t || !n || t.project_id !== n.project_id || threadId === by || !this.#qaReadable(actor, t) || !this.#qaReadable(actor, n)) return NOT_FOUND;
    if (!projectAllows(this.#member(String(t.project_id), actor)?.role, "record.approve")) return DENIED;
    if (t.status === "superseded") return fail(409, "already superseded: its supersession stays as recorded");
    this.#sql("UPDATE qa_threads SET status = 'superseded', superseded_by = ?, updated_at = ? WHERE id = ?", by, Date.now(), threadId);
    this.#audit(actor, "qa.supersede", String(t.project_id), threadId, { by });
    return { ok: true as const };
  }
  async updateQaMeta(actor: string, threadId: string, x: { title?: string; category?: string | null; tags?: string[]; siteIds?: string[] }) {
    const t = this.#one("SELECT * FROM qa_threads WHERE id = ?", threadId);
    if (!t || !this.#qaReadable(actor, t) || !this.#qaParticipant(threadId, actor)) return NOT_FOUND;
    const fields = new Set(JSON.parse(String(t.user_fields)) as string[]);
    if (x.title !== undefined) fields.add("title");
    if (x.category !== undefined) fields.add("category");
    if (x.tags) fields.add("tags");
    if (x.siteIds) fields.add("sites");
    const known = new Set(this.#sql<{ id: string }>("SELECT id FROM sites WHERE project_id = ?", String(t.project_id)).map((s) => s.id));
    if (x.siteIds?.some((s) => !known.has(s))) return fail(400, "unknown site");
    const title = x.title?.trim().slice(0, 120) || null;
    this.#sql(`UPDATE qa_threads SET title = COALESCE(?, title), title_source = CASE WHEN ? IS NULL THEN title_source ELSE 'user' END, category = CASE WHEN ? THEN ? ELSE category END,
      tags = COALESCE(?, tags), sites = COALESCE(?, sites), user_fields = ?, updated_at = ? WHERE id = ?`, title, title,
      x.category !== undefined ? 1 : 0, x.category ?? null, x.tags ? JSON.stringify(x.tags.slice(0, 10)) : null, x.siteIds ? JSON.stringify(x.siteIds) : null, JSON.stringify([...fields]), Date.now(), threadId);
    return { ok: true as const };
  }
  #qaSummary(actor: string, t: Row) {
    const me = this.#qaParticipant(String(t.id), actor);
    const name = (u: unknown) => (u ? this.#one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(u))?.name ?? null : null);
    return { id: String(t.id), projectId: String(t.project_id), title: String(t.title), titleSource: String(t.title_source), question: String(t.question).slice(0, 400), status: String(t.status),
      visibility: String(t.visibility), site: t.site_id ? { id: String(t.site_id), label: this.#siteLabel(String(t.site_id)) } : null,
      sites: (JSON.parse(String(t.sites)) as string[]).map((id) => ({ id, label: this.#siteLabel(id) })), category: (t.category as string | null) ?? null, tags: JSON.parse(String(t.tags)) as string[],
      origin: String(t.origin), confirmation: (t.confirmation as string | null) ?? null, authority: (t.authority as string | null) ?? null, applicability: (t.applicability as string | null) ?? null,
      supersededBy: (t.superseded_by as string | null) ?? null, createdBy: name(t.created_by), createdAt: Number(t.created_at), updatedAt: Number(t.updated_at),
      me: me ? { role: me.role, pending: !!me.pending, unread: Number(t.last_seq) - Number(me.last_read_seq) } : null };
  }
  /** One thread with its messages; opening it marks it read. Pinned evidence is shown as available only to readers who can open it now. */
  async getQa(actor: string, threadId: string) {
    const t = this.#one("SELECT * FROM qa_threads WHERE id = ?", threadId);
    if (!t || !this.#qaReadable(actor, t)) return NOT_FOUND;
    const name = (u: unknown) => (u ? this.#one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(u))?.name ?? null : null);
    const posts = this.#sql("SELECT * FROM qa_posts WHERE thread_id = ? ORDER BY seq", threadId).map((p) => ({ id: String(p.id), seq: Number(p.seq), kind: String(p.kind), author: name(p.author_id),
      authorId: String(p.author_id), onBehalf: (p.on_behalf as string | null) ?? null, channel: (p.channel as string | null) ?? null, saidDate: (p.said_date as string | null) ?? null, body: String(p.body),
      evidence: (JSON.parse(String(p.evidence)) as QaEvidence[]).filter((e): e is QaPin => !!(e as QaPin).reference).map((e) => ({ documentName: e.documentName, location: e.location, reference: e.reference, versionId: e.versionId, available: !!this.#canRead(actor, e.versionId) })),
      conversationId: p.author_id === actor ? (p.source_conversation_id as string | null) ?? null : null, at: Number(p.created_at) }));
    const participants = this.#sql<{ user_id: string; role: string; pending: number }>("SELECT user_id, role, pending FROM qa_participants WHERE thread_id = ?", threadId)
      .map((p) => ({ userId: p.user_id, name: name(p.user_id), role: p.role, pending: !!p.pending }));
    const summary = this.#qaSummary(actor, t);
    this.#sql("UPDATE qa_participants SET last_read_seq = ? WHERE thread_id = ? AND user_id = ?", Number(t.last_seq), threadId, actor);
    return { ok: true as const, thread: { ...summary, question: String(t.question), questioner: (t.questioner as string | null) ?? null, questionDate: (t.question_date as string | null) ?? null,
      questionChannel: (t.question_channel as string | null) ?? null, confirmedPostId: (t.confirmed_post_id as string | null) ?? null, confirmedBy: name(t.confirmed_by), confirmedAt: (t.confirmed_at as number | null) ?? null,
      publishedBy: name(t.published_by), publishedAt: (t.published_at as number | null) ?? null, userFields: JSON.parse(String(t.user_fields)) as string[] }, posts, participants };
  }
  /** Threads: inbox (waiting on me or unread), mine (I take part), published (project knowledge I may read), or all I can read. Paged, checked per row. */
  async listQa(actor: string, projectId: string | null, f: { view?: "inbox" | "mine" | "published" | "all"; statuses?: string[]; category?: string; siteIds?: string[]; query?: string; cursor?: { at: number; id: string } | null; limit?: number }) {
    if (!this.#orgRole(actor)) return DENIED;
    if (projectId && !this.#member(projectId, actor)) return NOT_FOUND;
    const limit = Math.max(1, Math.min(f.limit ?? 30, 100));
    const where = ["t.project_id IN (SELECT project_id FROM project_members WHERE user_id = ?)"], args: SqlStorageValue[] = [actor];
    if (projectId) { where.push("t.project_id = ?"); args.push(projectId); }
    const part = "EXISTS (SELECT 1 FROM qa_participants q WHERE q.thread_id = t.id AND q.user_id = ?";
    if (f.view === "inbox") { where.push(`${part} AND (q.pending = 1 OR q.last_read_seq < t.last_seq))`); args.push(actor); }
    else if (f.view === "mine") { where.push(`${part})`); args.push(actor); }
    else if (f.view === "published") where.push("t.status = 'published'");
    else { where.push(`(${part}) OR t.visibility <> 'participants')`); args.push(actor); }
    if (f.statuses?.length) { where.push(`t.status IN (${f.statuses.map(() => "?").join(",")})`); args.push(...f.statuses); }
    if (f.category) { where.push("t.category = ?"); args.push(f.category); }
    if (f.siteIds?.length) { const q = f.siteIds.map(() => "?").join(","); where.push(`(t.site_id IN (${q}) OR EXISTS (SELECT 1 FROM json_each(t.sites) j WHERE j.value IN (${q})))`); args.push(...f.siteIds, ...f.siteIds); }
    for (const w of (f.query ?? "").toLowerCase().split(/\s+/).filter((x) => x.length > 1).slice(0, 6)) {
      where.push("(instr(lower(t.title || ' ' || t.question || ' ' || t.tags), ?) > 0 OR EXISTS (SELECT 1 FROM qa_posts p WHERE p.thread_id = t.id AND instr(lower(p.body), ?) > 0))"); args.push(w, w);
    }
    const out: (ReturnType<OrganizationStore["qaSummaryPublic"]> & { project: { id: string; name: string | null } })[] = [];
    let cursor = f.cursor ?? null, more = false;
    for (let round = 0; round < 10 && out.length < limit; round++) {
      const w = [...where], a = [...args];
      if (cursor) { w.push("(t.updated_at, t.id) < (?, ?)"); a.push(cursor.at, cursor.id); }
      const rows = this.#sql(`SELECT t.* FROM qa_threads t WHERE ${w.join(" AND ")} ORDER BY t.updated_at DESC, t.id DESC LIMIT ?`, ...a, limit + 1);
      more = rows.length > limit;
      for (const t of rows.slice(0, limit)) {
        cursor = { at: Number(t.updated_at), id: String(t.id) };
        if (this.#qaReadable(actor, t)) out.push({ ...this.#qaSummary(actor, t), project: { id: String(t.project_id), name: (this.#project(String(t.project_id))?.name as string | undefined) ?? null } });
        if (out.length >= limit) break;
      }
      if (!more) break;
    }
    return { ok: true as const, threads: out, next: more || out.length >= limit ? cursor : null };
  }
  qaSummaryPublic(actor: string, t: Row) { return this.#qaSummary(actor, t); }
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
  qaCounts(actor: string, projectId: string) {
    if (!this.#member(projectId, actor)) return NOT_FOUND;
    const rows = this.#sql(`SELECT t.*, (SELECT q.pending FROM qa_participants q WHERE q.thread_id = t.id AND q.user_id = ?) AS my_pending FROM qa_threads t
      WHERE t.project_id = ? AND (t.visibility <> 'participants' OR EXISTS (SELECT 1 FROM qa_participants q WHERE q.thread_id = t.id AND q.user_id = ?))`, actor, projectId, actor);
    const byStatus: Record<string, number> = {};
    let mine = 0;
    for (const t of rows) {
      if (!this.#qaReadable(actor, t)) continue;
      byStatus[String(t.status)] = (byStatus[String(t.status)] ?? 0) + 1;
      if (Number(t.my_pending) === 1) mine++;
    }
    return { ok: true as const, byStatus, mine };
  }
  /** Think's Q&A retrieval: published answers the user may read (confirmed knowledge, to be checked for current applicability), newest first. */
  async agentQa(actor: string, conversationId: string, f: { query?: string; sites?: string[] }) {
    const c = this.#one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ? AND status != 'deleted'", conversationId);
    if (!c || c.user_id !== actor) return NOT_FOUND;
    const r = await this.listQa(actor, c.project_id, { view: "published", siteIds: this.#siteIdsByName(c.project_id, f.sites ?? []), query: f.query, limit: 8 });
    if (!r.ok) return r;
    if (r.threads.length) this.#audit(actor, "qa.agent_read", c.project_id, conversationId, { threads: r.threads.map((t) => t.id), sites: [...new Set(r.threads.filter((t) => t.visibility === "site" && t.site).map((t) => t.site!.id))] });
    const out = [];
    for (const s of r.threads) {
      const t = this.#one("SELECT * FROM qa_threads WHERE id = ?", s.id)!;
      const answer = t.confirmed_post_id ? this.#one("SELECT * FROM qa_posts WHERE id = ?", String(t.confirmed_post_id)) : undefined;
      const pins = answer ? (JSON.parse(String(answer.evidence)) as QaEvidence[]).filter((e): e is QaPin => !!(e as QaPin).reference && !!this.#canRead(actor, (e as QaPin).versionId)) : [];
      out.push({ qaId: s.id, title: s.title, question: String(t.question).slice(0, 1500), answer: answer ? String(answer.body).slice(0, 2000) : null,
        answeredBy: answer ? (answer.on_behalf as string | null) ?? ((m) => m?.name || m?.email || null)(this.#one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", String(answer.author_id))) : null,
        answerKind: answer ? String(answer.kind) : null, answerDate: answer ? (answer.said_date as string | null) ?? seoulDate(Number(answer.created_at)) : null,
        confirmation: s.confirmation, authority: s.authority, applicability: s.applicability, scope: s.visibility, site: s.site?.label ?? null,
        publishedAt: t.published_at ? seoulDate(Number(t.published_at)) : null, evidence: pins.map((e) => ({ documentName: e.documentName, location: e.location })) });
    }
    return { ok: true as const, qa: out };
  }

  /** Items waiting for enrichment (the alarm): text and the project's sites only; never access. */
  async pendingEnrichment(limit = 8) {
    const sites = (projectId: unknown) => (projectId ? this.#sql<{ id: string; site_number: string; institution_name: string }>("SELECT id, site_number, institution_name FROM sites WHERE project_id = ? ORDER BY site_number", String(projectId)) : []);
    const notes = this.#sql("SELECT * FROM notes WHERE enrich_status = 'pending' AND deleted = 0 ORDER BY updated_at LIMIT ?", limit)
      .map((n) => ({ kind: "note" as const, id: String(n.id), revision: Number(n.revision), text: `${n.title_source === "user" ? `${n.title}\n` : ""}${n.body}`, userFields: JSON.parse(String(n.user_fields)) as string[], sites: sites(n.project_id) }));
    const threads = this.#sql("SELECT * FROM qa_threads WHERE enrich_status = 'pending' ORDER BY updated_at LIMIT ?", limit)
      .map((t) => ({ kind: "qa" as const, id: String(t.id), revision: 0, text: String(t.question), userFields: JSON.parse(String(t.user_fields)) as string[], sites: sites(t.project_id) }));
    return [...notes, ...threads];
  }
  /** pending -> running for each item, with a durable claim (run ids for its utility calls); items no longer pending are skipped. */
  #claimEnrichment<T extends { kind: "note" | "qa"; id: string; revision: number }>(items: T[]): (T & { runIds: [string, string] })[] {
    const now = Date.now(), out: (T & { runIds: [string, string] })[] = [];
    this.ctx.storage.transactionSync(() => {
      for (const item of items) {
        const table = item.kind === "note" ? "notes" : "qa_threads";
        const ok = this.#sql<{ id: string }>(`UPDATE ${table} SET enrich_status = 'running' WHERE id = ? AND enrich_status = 'pending'${item.kind === "note" ? " AND revision = ?" : ""} RETURNING id`, item.id, ...(item.kind === "note" ? [item.revision] : []));
        if (!ok.length) continue;
        const runIds: [string, string] = [`util-${crypto.randomUUID()}`, `util-${crypto.randomUUID()}`];
        this.#sql("INSERT OR REPLACE INTO enrich_claims (kind, id, revision, run_ids, claimed_at, state) VALUES (?, ?, ?, ?, ?, 'running')", item.kind, item.id, item.revision, JSON.stringify(runIds), now);
        out.push({ ...item, runIds });
      }
    });
    return out;
  }
  /** Whether any open booking matches (an item's own interrupted work); an unreadable ledger counts as open (its reservation would fail anyway). */
  async #bookingOpen(match: (label: string) => boolean) {
    const xid = (this.env as { MIRA_THINK_EXPERIMENT_ID?: string }).MIRA_THINK_EXPERIMENT_ID;
    if (!xid) return false;
    try {
      const view = await this.env.CaseLedger.getByName(`experiment-${xid}`).view().catch((e: Error) => { if (/unknown case/.test(String(e?.message))) return null; throw e; });
      return (view?.runs ?? []).some((r) => !r.settled && match(r.label ?? ""));
    } catch { return true; }
  }
  /**
   * Accounting recovery (closure F4/F7), one invariant for transcription and enrichment: a ledger booking whose execution is no longer
   * active (its recording is not transcribing, or is stale; its enrichment claim is no longer running, or is stale) is recorded as unknown
   * cost. A stale execution is closed (recording failed, note or thread interrupted) at once, but its recovery is complete only once the
   * ledger has acknowledged every such booking; until then this returns false and the alarm retries. Repeating it is safe (an entry
   * already settled, e.g. after a lost acknowledgement, is left as it is) and it never dispatches anything.
   */
  async #recoverBookings() {
    const now = Date.now();
    for (const c of this.#sql<{ kind: string; id: string; revision: number; run_ids: string }>("SELECT kind, id, revision, run_ids FROM enrich_claims WHERE state = 'running' AND claimed_at < ?", now - STALE_ENRICHMENT_MS)) {
      this.#sql("UPDATE enrich_claims SET state = 'recovering' WHERE kind = ? AND id = ? AND revision = ?", c.kind, c.id, c.revision);
      if (c.kind === "note") this.#sql("UPDATE notes SET enrich_status = 'interrupted', enrich_meta = ? WHERE id = ? AND revision = ? AND enrich_status = 'running'",
        JSON.stringify({ error: "organization was interrupted; its cost is unknown", runIds: JSON.parse(c.run_ids) }), c.id, c.revision);
      else this.#sql("UPDATE qa_threads SET enrich_status = 'interrupted' WHERE id = ? AND enrich_status = 'running'", c.id);
    }
    const stale = this.#sql<{ version_id: string }>("SELECT version_id FROM recordings WHERE status = 'transcribing' AND updated_at < ?", now - STALE_TRANSCRIPTION_MS).map((r) => r.version_id);
    this.#sql(`UPDATE recordings SET status = 'failed', error = 'processing was interrupted; its cost is unknown', updated_at = ? WHERE status = 'transcribing' AND updated_at < ?`, now, now - STALE_TRANSCRIPTION_MS);
    void stale;
    const xid = (this.env as { MIRA_THINK_EXPERIMENT_ID?: string }).MIRA_THINK_EXPERIMENT_ID;
    if (!xid) { this.#sql("UPDATE enrich_claims SET state = 'interrupted' WHERE state = 'recovering'"); return true; }
    try {
      const X = this.env.CaseLedger.getByName(`experiment-${xid}`);
      // A ledger that does not exist yet has no bookings (anything else unreadable is a failure, retried).
      const view = await X.view().catch((e: Error) => { if (/unknown case/.test(String(e?.message))) return null; throw e; });
      const open = (view?.runs ?? []).filter((r) => !r.settled && r.role === "utility");
      if (open.length) {
        const activeRecordings = new Set(this.#sql<{ version_id: string }>("SELECT version_id FROM recordings WHERE status = 'transcribing'").map((r) => r.version_id));
        // Enrichment bookings are recognized by their label (organize:/title:<item>:r<revision>), not by a claim row that a later claim
        // of the same item could replace: a booking is live only while a running claim holds its run id.
        const running = new Set(this.#sql<{ run_ids: string }>("SELECT run_ids FROM enrich_claims WHERE state = 'running'").flatMap((c) => JSON.parse(c.run_ids) as string[]));
        for (const r of open) {
          const rec = /^transcription:(v-[0-9a-f-]{36})$/.exec(r.label ?? "")?.[1];
          const enrichment = ENRICH_LABEL.test(r.label ?? "");
          const orphan = rec ? !activeRecordings.has(rec) : enrichment ? !running.has(r.runId) : false;
          if (orphan) await X.settle(r.runId, { costUsd: null, started: true, outcome: "lost", uncertain: true, note: `${rec ? "transcription" : "organization"} interrupted or unacknowledged; cost unknown` });
        }
      }
      this.#sql("UPDATE enrich_claims SET state = 'interrupted' WHERE state = 'recovering'");
      return true;
    } catch { return false; }
  }
  /** Explicit retry of an interrupted or failed organization (the user's choice; nothing repeats automatically). */
  async retryEnrichment(actor: string, kind: "note" | "qa", id: string) {
    const row = kind === "note" ? this.#one("SELECT * FROM notes WHERE id = ?", id) : this.#one("SELECT * FROM qa_threads WHERE id = ?", id);
    if (!row || !(kind === "note" ? this.#noteReadable(actor, row) : this.#qaReadable(actor, row))) return NOT_FOUND;
    if (row.enrich_status !== "interrupted" && row.enrich_status !== "failed") return fail(409, "organization is not interrupted or failed");
    // Usable once the interrupted run's bookings are recorded (otherwise its open booking would refuse the new one as a duplicate).
    // Recovery runs (best effort, for everything); the retry waits only for this item's own open bookings (unrelated failures never block it).
    await this.#recoverBookings();
    if (await this.#bookingOpen((l) => l.startsWith(`organize:${id}:`) || l.startsWith(`title:${id}:`))) {
      await this.ctx.storage.setAlarm(Date.now() + RECOVERY_RETRY_MS);
      return fail(409, "the interrupted run's cost is still being recorded; try again in a minute");
    }
    this.#sql(`UPDATE ${kind === "note" ? "notes" : "qa_threads"} SET enrich_status = 'pending' WHERE id = ?`, id);
    await this.ctx.storage.setAlarm(Date.now() + 1000);
    return { ok: true as const };
  }
  /** Applies enrichment results, skipping every field the user set and any note edited since (its revision changed). */
  async applyEnrichment(r: EnrichResult) {
    this.#sql("UPDATE enrich_claims SET state = 'applied' WHERE kind = ? AND id = ? AND revision = ? AND state IN ('running', 'recovering')", r.kind, r.id, r.revision);
    if (r.kind === "note") {
      const n = this.#one("SELECT revision, user_fields FROM notes WHERE id = ?", r.id);
      if (!n || Number(n.revision) !== r.revision) { // edited meanwhile: its own enrichment follows (a claim left running is released)
        this.#sql("UPDATE notes SET enrich_status = 'pending' WHERE id = ? AND enrich_status = 'running'", r.id);
        return;
      }
      const u = new Set(JSON.parse(String(n.user_fields)) as string[]);
      const title = !u.has("title") && !!r.title;
      this.#sql(`UPDATE notes SET enrich_status = ?, enrich_meta = ?, title = CASE WHEN ? THEN ? ELSE title END, title_source = CASE WHEN ? THEN 'ai' ELSE title_source END, summary = COALESCE(?, summary),
        categories = CASE WHEN ? THEN ? ELSE categories END, tags = CASE WHEN ? THEN ? ELSE tags END, info_type = CASE WHEN ? THEN ? ELSE info_type END, suggested_sites = COALESCE(?, suggested_sites) WHERE id = ?`,
        r.ok ? "done" : enrichOff(r) ? "off" : "failed", JSON.stringify(r.meta ?? null), title ? 1 : 0, r.title ?? null, title ? 1 : 0, r.summary ?? null,
        !u.has("categories") && r.categories ? 1 : 0, JSON.stringify(r.categories ?? []), !u.has("tags") && r.tags ? 1 : 0, JSON.stringify(r.tags ?? []),
        !u.has("infoType") && r.infoType !== undefined ? 1 : 0, r.infoType ?? null, r.sites ? JSON.stringify(r.sites) : null, r.id);
    } else {
      const t = this.#one("SELECT user_fields FROM qa_threads WHERE id = ?", r.id);
      if (!t) return;
      const u = new Set(JSON.parse(String(t.user_fields)) as string[]);
      const title = !u.has("title") && !!r.title;
      this.#sql(`UPDATE qa_threads SET enrich_status = ?, title = CASE WHEN ? THEN ? ELSE title END, title_source = CASE WHEN ? THEN 'ai' ELSE title_source END,
        category = CASE WHEN ? THEN ? ELSE category END, tags = CASE WHEN ? THEN ? ELSE tags END, sites = CASE WHEN ? THEN ? ELSE sites END WHERE id = ?`,
        r.ok ? "done" : enrichOff(r) ? "off" : "failed", title ? 1 : 0, r.title ?? null, title ? 1 : 0, !u.has("category") && r.categories ? 1 : 0, r.categories?.[0] ?? null,
        !u.has("tags") && r.tags ? 1 : 0, JSON.stringify(r.tags ?? []), !u.has("sites") && r.sites?.length ? 1 : 0, JSON.stringify(r.sites ?? []), r.id);
    }
  }

  // ---- Monitoring Intelligence (owner direction 2026-12-11): visits are approved site-level visit milestones; their workspace gathers what
  // the reader may already see (site records, Q&A, notes, recordings, earlier visits, documents made for the visit) and the report deadlines
  // computed from the project's own monitoring rules. Preparation, post-visit records and report drafting are ordinary conversations
  // linked to the visit; drafts, reviews and approvals stay in the Document Workspace.

  #visitRow(actor: string, milestoneId: string) {
    const r = this.#one("SELECT * FROM records WHERE id = ? AND kind = 'milestone' AND status = 'approved' AND target_id IS NULL", milestoneId);
    if (!r || !this.#recordReadable(actor, r)) return null;
    const c = JSON.parse(String(r.content)) as Record<string, unknown>;
    if (c.level !== "site") return null;
    return { r, c };
  }
  async monitoringRules(actor: string, projectId: string) {
    if (!this.#member(projectId, actor)) return NOT_FOUND;
    const row = this.#one<{ rules: string; set_by: string; set_at: number }>("SELECT rules, set_by, set_at FROM monitoring_rules WHERE project_id = ?", projectId);
    const rules = row ? this.#rulesView(actor, JSON.parse(row.rules) as MonitoringRules) : null;
    return { ok: true as const, rules, setBy: row ? this.#one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", row.set_by)?.name ?? null : null, setAt: row?.set_at ?? null };
  }
  /**
   * Every delivery of monitoring rules (current rules, overview, visit workspace, audit details) goes through here. The governing source's
   * name, location and quotation are issued only to a reader who can open that source now; a quotation stored without its source document
   * (before the closure F2 check) is unverified content and never issued. Rule values and the user's own note stay.
   */
  #rulesView(actor: string, rules: MonitoringRules): MonitoringRules {
    if (!rules?.source) return rules;
    if (rules.source.versionId && !this.#canRead(actor, rules.source.versionId)) return { ...rules, source: { documentName: "", versionId: null, location: "", quote: "", withheld: true } };
    if (!rules.source.versionId && rules.source.quote) return { ...rules, source: { ...rules.source, quote: "" } };
    return rules;
  }
  /** The organization's shared public-holiday calendars (country and year, with source and retrieval time). */
  async holidayCalendars(actor: string, country?: string | null) {
    if (!this.#orgRole(actor)) return DENIED;
    const rows = this.#sql<{ country: string; year: number; dates: string; source: string; retrieved_at: number }>(
      `SELECT country, year, dates, source, retrieved_at FROM holiday_calendars ${country ? "WHERE country = ?" : ""} ORDER BY country, year`, ...(country ? [country] : []));
    return { ok: true as const, calendars: rows.map((r) => ({ country: r.country, year: r.year, dates: JSON.parse(r.dates) as string[], source: r.source, retrievedAt: r.retrieved_at })) };
  }
  /** Stores one country-year calendar (loaded by the Worker from the public source); an organization owner, admin or a member who may approve records. */
  async saveHolidayCalendar(actor: string, c: CalendarYear) {
    const role = this.#orgRole(actor);
    const approver = this.#sql<{ role: string }>("SELECT role FROM project_members WHERE user_id = ?", actor).some((m) => projectAllows(m.role as ProjectRole, "record.approve"));
    if (!role || !(role === "owner" || role === "admin" || approver)) return DENIED;
    this.#sql("INSERT INTO holiday_calendars (country, year, dates, source, retrieved_at, loaded_by) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(country, year) DO UPDATE SET dates = excluded.dates, source = excluded.source, retrieved_at = excluded.retrieved_at, loaded_by = excluded.loaded_by",
      c.country, c.year, JSON.stringify(c.dates), c.source, c.retrievedAt, actor);
    this.#audit(actor, "calendar.load", null, `${c.country}-${c.year}`, { dates: c.dates.length, source: c.source });
    return { ok: true as const, country: c.country, year: c.year, dates: c.dates.length };
  }
  #deadlineContext(projectId: string, siteId: string | null): DeadlineContext {
    const row = this.#one<{ rules: string; set_at: number }>("SELECT rules, set_at FROM monitoring_rules WHERE project_id = ?", projectId);
    const country = row ? (JSON.parse(row.rules) as MonitoringRules).calendar?.country ?? null : null;
    const calendars = country ? this.#sql<{ country: string; year: number; dates: string; source: string; retrieved_at: number }>("SELECT * FROM holiday_calendars WHERE country = ?", country)
      .map((r) => ({ country: r.country, year: r.year, dates: JSON.parse(r.dates) as string[], source: r.source, retrievedAt: r.retrieved_at })) : [];
    return { calendars, siteId, rulesSetAt: row?.set_at ?? null };
  }
  /** The project's report deadlines, set by a member who may approve records, citing the governing document they come from. */
  async setMonitoringRules(actor: string, projectId: string, rules: MonitoringRules) {
    const a = this.#requireProject(actor, projectId, "record.approve");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    const p = rulesProblem(rules);
    if (p) return fail(400, p);
    // A pinned source must be a registered version of this project (or Company Knowledge) that the setter can open and that every member
    // who reads the rules could open: a quotation from a site-restricted, personal or blinded source is not published project-wide.
    // A quotation is document content: it needs its pinned, project-wide source (a null versionId is no bypass). A reference label without a
    // quotation (name, location) and the user's own note stay source-free (closure F2).
    if (rules.source && rules.source.quote?.trim() && !rules.source.versionId) return fail(400, "a source quotation needs its source document selected (or write your own wording as a note)");
    if (rules.source?.versionId) {
      const src = this.#canRead(actor, rules.source.versionId);
      if (!src || (src.doc.scope !== "organization" && src.doc.project_id !== projectId)) return fail(400, "the cited source is not a document of this project that you can open");
      if (!this.#projectWide(projectId, rules.source.versionId)) return fail(409, "the cited source is not readable by every project member (site-restricted, personal or blinded): cite a project-wide document");
      rules = { ...rules, source: { ...rules.source, documentName: String(src.version.name) } };
    }
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO monitoring_rules (project_id, rules, set_by, set_at) VALUES (?, ?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET rules = excluded.rules, set_by = excluded.set_by, set_at = excluded.set_at",
        projectId, JSON.stringify(rules), actor, now);
      this.#sql("INSERT INTO monitoring_rules_history (project_id, rules, set_by, set_at) VALUES (?, ?, ?, ?)", projectId, JSON.stringify(rules), actor, now);
    });
    this.#audit(actor, "monitoring.rules", projectId, projectId, rules);
    return { ok: true as const };
  }
  #visitEvents(milestoneId: string) {
    return this.#sql<{ kind: string; date: string; note: string | null; by: string; at: number; basis: string | null }>("SELECT kind, date, note, by, at, basis FROM visit_events WHERE milestone_id = ? ORDER BY date, at", milestoneId)
      .map((e) => ({ kind: e.kind, date: e.date, note: e.note, by: this.#one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", e.by)?.name ?? null, at: e.at,
        recordedAgainst: e.basis ? JSON.parse(e.basis) as { due: string; coverage: string } : null }));
  }
  #visitSummary(actor: string, r: Row, c: Record<string, unknown>, rules: MonitoringRules | null, asOf: string) {
    const events = this.#visitEvents(String(r.id));
    const actual = typeof c.actualDate === "string" ? c.actualDate : null;
    const planned = (c.revisedPlannedDate as string | null) ?? (c.plannedDate as string | null) ?? null;
    return { ...this.#timelineRecord(r), date: actual ?? planned, actualDate: actual, plannedDate: (c.plannedDate as string | null) ?? null, revisedPlannedDate: (c.revisedPlannedDate as string | null) ?? null,
      phase: actual ? "after" : planned && planned < asOf ? "overdue_visit" : "upcoming", events,
      deadlines: visitDeadlines(actual, rules, events, asOf, this.#deadlineContext(String(r.project_id), this.#one<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ? LIMIT 1", String(r.id))?.site_id ?? null)),
      links: this.#sql<{ purpose: string; n: number }>("SELECT purpose, COUNT(*) AS n FROM visit_links WHERE milestone_id = ? GROUP BY purpose", String(r.id)) };
  }
  /** Visits (site-level visit milestones the reader may see) around the as-of date, with their report deadlines. */
  async monitoringOverview(actor: string, projectId: string, f: { siteIds?: string[]; from?: string | null; to?: string | null } = {}) {
    const w = this.#recordWhere(actor, projectId, { kinds: ["milestone"], siteIds: f.siteIds });
    if (!w) return NOT_FOUND;
    w.where.push("json_extract(r.content, '$.level') = 'site'", "(json_extract(r.content, '$.visitType') IN ('SIV', 'MV', 'COV') OR json_extract(r.content, '$.category') = 'site_visit')",
      "json_extract(r.content, '$.state') <> 'cancelled'");
    const asOf = this.#asOf(), rules = (await this.monitoringRules(actor, projectId) as { rules?: MonitoringRules | null }).rules ?? null;
    const rows = this.#sql(`SELECT r.* FROM records r WHERE ${w.where.join(" AND ")} ORDER BY COALESCE(json_extract(r.content, '$.actualDate'), json_extract(r.content, '$.revisedPlannedDate'), json_extract(r.content, '$.plannedDate')) LIMIT 300`, ...w.args);
    const visits = rows.map((r) => this.#visitSummary(actor, r, JSON.parse(String(r.content)) as Record<string, unknown>, rules, asOf))
      .filter((v) => (!f.from || !v.date || v.date >= f.from) && (!f.to || !v.date || v.date <= f.to));
    return { ok: true as const, asOf, rules, visits, truncated: rows.length >= 300 };
  }
  /** One visit's workspace: the visit, its site's open work and communications, Q&A, notes, recordings, earlier visits and its own documents. */
  async visitWorkspace(actor: string, milestoneId: string) {
    const v = this.#visitRow(actor, milestoneId);
    if (!v) return NOT_FOUND;
    const projectId = String(v.r.project_id);
    const siteIds = this.#sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", milestoneId).map((s) => s.site_id);
    const asOf = this.#asOf(), rules = (await this.monitoringRules(actor, projectId) as { rules?: MonitoringRules | null }).rules ?? null;
    const brief = (r: Row) => this.#timelineRecord(r);
    const q = (f: RecordFilter, extra = "", limit = 30) => {
      const w = this.#recordWhere(actor, projectId, { ...f, siteIds, includeStudy: f.includeStudy })!;
      return this.#sql(`SELECT r.* FROM records r WHERE ${w.where.join(" AND ")} ${extra} LIMIT ?`, ...w.args, limit);
    };
    const open = q({ kinds: ["issue", "action"], open: true, includeStudy: true }, "ORDER BY r.due_date IS NULL, r.due_date", 60).map(brief);
    const contacts = q({ kinds: ["contact_log"] }, "ORDER BY r.contact_date DESC", 10).map(brief);
    const decisions = q({ kinds: ["decision"] }, "ORDER BY r.updated_at DESC", 10).map(brief);
    const visits = q({ kinds: ["milestone"] }, "AND json_extract(r.content, '$.level') = 'site' ORDER BY COALESCE(json_extract(r.content, '$.actualDate'), json_extract(r.content, '$.revisedPlannedDate'), json_extract(r.content, '$.plannedDate'))", 30)
      .map((r) => this.#visitSummary(actor, r, JSON.parse(String(r.content)) as Record<string, unknown>, rules, asOf));
    // Published Q&A for this site or project-wide (no site association applies to every site).
    const qaAll = await this.listQa(actor, projectId, { view: "published", limit: 50 });
    const qa = qaAll.ok ? { ok: true as const, threads: qaAll.threads.filter((t) => !t.sites.length || t.sites.some((x) => siteIds.includes(x.id)) || (t.site && siteIds.includes(t.site.id))).slice(0, 10) } : qaAll;
    const notes = await this.listNotes(actor, { projectId, scopes: ["project", "site"], siteIds, limit: 10 });
    const recordings = await this.listRecordings(actor, projectId, { siteIds, limit: 10 });
    // Documents made for this visit: drafts produced in the visit's conversations (latest version, its newest formal review).
    const conversations = this.#sql<{ conversation_id: string; purpose: string; created_at: number }>("SELECT conversation_id, purpose, created_at FROM visit_links WHERE milestone_id = ? ORDER BY created_at", milestoneId);
    const documents = [];
    for (const c of conversations) {
      for (const d of this.#sql<{ id: string; title: string; created_at: number }>("SELECT DISTINCT d.id, d.title, d.created_at FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.conversation_id = ? AND d.kind = 'draft'", c.conversation_id)) {
        const latest = this.#one<{ id: string; seq: number; name: string }>("SELECT id, seq, name FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", d.id)!;
        if (!this.#canRead(actor, latest.id)) continue;
        const review = this.#one<{ status: string; decided_at: number | null; created_at: number }>("SELECT status, decided_at, created_at FROM review_requests WHERE version_id = ? ORDER BY created_at DESC LIMIT 1", latest.id);
        documents.push({ documentId: d.id, title: d.title, versionId: latest.id, seq: latest.seq, name: latest.name, purpose: c.purpose, review: review ? { status: review.status, requestedAt: review.created_at, decidedAt: review.decided_at } : null });
      }
    }
    const mine = new Set(this.#sql<{ id: string }>("SELECT id FROM conversations WHERE user_id = ? AND status != 'deleted'", actor).map((x) => x.id));
    return { ok: true as const, asOf, rules, visit: { ...this.#visitSummary(actor, v.r, v.c, rules, asOf), sites: siteIds.map((id) => ({ id, label: this.#siteLabel(id) })) },
      open, contacts, decisions, visits: visits.filter((x) => x.id !== milestoneId), qa: qa.ok ? qa.threads : [], notes: notes.ok ? notes.notes : [], recordings: recordings.ok ? recordings.recordings : [],
      documents, conversations: conversations.filter((c) => mine.has(c.conversation_id)).map((c) => ({ conversationId: c.conversation_id, purpose: c.purpose, createdAt: c.created_at })) };
  }
  /** Context for a visit conversation: what the Worker puts in its first request (registry facts, no document content). */
  async visitContext(actor: string, milestoneId: string) {
    const v = this.#visitRow(actor, milestoneId);
    if (!v) return NOT_FOUND;
    const projectId = String(v.r.project_id), siteIds = this.#sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", milestoneId).map((s) => s.site_id);
    const rules = (await this.monitoringRules(actor, projectId) as { rules?: MonitoringRules | null }).rules ?? null;
    return { ok: true as const, projectId, title: recordTitle("milestone", v.c as unknown as AnyContent), visitType: (v.c.visitType as string | null) ?? null, plannedDate: (v.c.plannedDate as string | null) ?? null,
      revisedPlannedDate: (v.c.revisedPlannedDate as string | null) ?? null, actualDate: (v.c.actualDate as string | null) ?? null, sites: siteIds.map((id) => this.#siteLabel(id) ?? id), siteIds,
      rules, deadlines: visitDeadlines((v.c.actualDate as string | null) ?? null, rules, this.#visitEvents(milestoneId), this.#asOf(), this.#deadlineContext(projectId, siteIds[0] ?? null)) };
  }
  async linkVisitConversation(actor: string, milestoneId: string, conversationId: string, purpose: string) {
    if (!this.#visitRow(actor, milestoneId)) return NOT_FOUND;
    const c = this.#one<{ user_id: string }>("SELECT user_id FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== actor) return NOT_FOUND;
    this.#sql("INSERT OR IGNORE INTO visit_links (milestone_id, conversation_id, purpose, created_by, created_at) VALUES (?, ?, ?, ?, ?)", milestoneId, conversationId, purpose, actor, Date.now());
    return { ok: true as const };
  }
  /** A dated step the CRA records for the visit (report submitted, approved, follow-up letter sent). Not a clinical record; editable by adding. */
  async addVisitEvent(actor: string, milestoneId: string, x: { kind: string; date: string; note?: string | null }) {
    const v = this.#visitRow(actor, milestoneId);
    if (!v) return NOT_FOUND;
    if (!projectAllows(this.#member(String(v.r.project_id), actor)?.role, "assistant.use")) return DENIED;
    if (!(VISIT_EVENTS as readonly string[]).includes(x.kind) || !/^\d{4}-\d{2}-\d{2}$/.test(x.date)) return fail(400, "an event kind and a date (YYYY-MM-DD) are required");
    if (x.date > this.#asOf()) return fail(400, "a recorded step cannot be later than today");
    // The deadline and calendar basis in force when the step is recorded stay with it (rules and calendars may change later).
    const ctx = await this.visitContext(actor, milestoneId);
    const step = { report_submitted: "report_draft", report_approved: "report_final", followup_sent: "followup_letter" }[x.kind as string];
    const due = ctx.ok && "deadlines" in ctx ? ctx.deadlines.find((d) => d.step === step) ?? null : null;
    this.#sql("INSERT INTO visit_events (milestone_id, kind, date, note, by, at, basis) VALUES (?, ?, ?, ?, ?, ?, ?)", milestoneId, x.kind, x.date, (x.note ?? "").slice(0, 300) || null, actor, Date.now(),
      due ? JSON.stringify({ due: due.due, coverage: due.coverage, basis: due.basis }) : null);
    this.#audit(actor, "visit.event", String(v.r.project_id), milestoneId, x);
    return { ok: true as const };
  }

  async listDocuments(actor: string, projectId: string) {
    if (!this.#project(projectId) || !this.#member(projectId, actor)) return NOT_FOUND;
    const rows = this.#sql<{ id: string; title: string; kind: string; scope: string; site_id: string | null; blinded: number; created_at: number; shared_at: number | null }>(
      "SELECT id, title, kind, scope, site_id, blinded, created_at, shared_at FROM documents WHERE project_id = ? AND NOT (scope = 'user' AND kind <> 'draft') ORDER BY created_at DESC", projectId); // task uploads belong to their conversation only
    const out = [];
    for (const d of rows) {
      const latest = this.#one<{ id: string; name: string; sha256: string; size: number; seq: number; meta: string | null }>("SELECT id, name, sha256, size, seq, meta FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", d.id);
      if (!latest || !this.#canRead(actor, latest.id)) continue; // permission-filtered view: unreadable documents are not discoverable
      out.push({ ...d, blinded: !!d.blinded, version: { id: latest.id, name: latest.name, sha256: latest.sha256, size: latest.size, seq: latest.seq },
        assessment: latest.meta ? (JSON.parse(latest.meta) as { assessment?: unknown }).assessment ?? null : null,
        audio: AUDIO_NAME.test(latest.name), transcript: latest.meta ? (JSON.parse(latest.meta) as { transcript?: unknown }).transcript ?? null : null });
    }
    return { ok: true as const, documents: out };
  }

  /**
   * Access to one version, decided from the current records (a pinned version never overrides current permissions). PF-04: the editable
   * bytes of a DRAFT are served only through the export purpose (draft.export, DRAFT-labelled); a reader without export permission reviews a
   * draft through its metadata and the read-only text view ("review": draft.review or draft.export). "view" serves the bytes of non-draft
   * documents; "meta" the metadata. Pure decision, no audit.
   */
  #versionAccess(actor: string, versionId: string, purpose: VersionPurpose): { ok: true; r: { doc: Row; version: Row }; projectId: string | null } | (Fail & { denial?: string }) {
    const r = this.#canRead(actor, versionId);
    if (!r) return NOT_FOUND;
    // Company Knowledge has no project: its events are organization-level (project null).
    const projectId = (r.doc.project_id as string) || null, draft = r.doc.kind === "draft";
    if (purpose === "export") {
      const a = this.#requireProject(actor, projectId ?? "", "draft.export");
      if (!draft) return { ...DENIED, denial: "not a draft" };
      if (!a || a === "denied") return { ...DENIED, denial: "no draft.export permission" };
    } else if (purpose === "review") {
      const role = this.#member(projectId ?? "", actor)?.role;
      if (!draft || !(projectAllows(role, "draft.review") || projectAllows(role, "draft.export"))) return DENIED;
    } else if (purpose === "view" && draft) {
      return fail(403, "the editable bytes of a draft are available only through the audited draft export");
    }
    return { ok: true, r, projectId };
  }
  /**
   * The authorization at the START of a version request (before the Worker reads any byte): the decision, plus the export attempt or denial
   * audit. Nothing is issued here: the Worker reads and verifies the bytes, then asks issue() for the final decision (PF-04).
   */
  async readVersion(actor: string, versionId: string, purpose: VersionPurpose) {
    const d = this.#versionAccess(actor, versionId, purpose);
    if (!d.ok) {
      if (purpose === "export" && d.status === 403) this.#audit(actor, "draft.export_denied", this.#projectOfVersion(versionId), versionId, { reason: d.denial ?? d.error, stage: "request" });
      return { ok: false as const, status: d.status, error: d.error };
    }
    const { r, projectId } = d;
    if (purpose === "export") this.#audit(actor, "draft.export_attempt", projectId, versionId, { sha256: r.version.sha256 });
    const derivedFrom = (JSON.parse(String(r.version.derived_from)) as string[]).map((v) => {
      const p = this.#one<{ name: string; sha256: string }>("SELECT name, sha256 FROM versions WHERE id = ?", v);
      return { versionId: v, name: p?.name ?? null, sha256: p?.sha256 ?? null };
    });
    return { ok: true as const, key: r.version.r2_key as string, name: r.version.name as string, size: r.version.size as number, sha256: r.version.sha256 as string,
      kind: r.doc.kind as string, projectId, metaJson: this.#metaFor(actor, r.version), derivedFrom,
      // OWN-01: the Writer run that produced a draft, for the Worker only (it finds that run's rendering of these exact bytes); never sent as such.
      runId: (r.version.run_id as string | null) ?? null };
  }
  /**
   * PF-03/PF-04: the FINAL decision for one content-bearing version response, made after the Worker's I/O (R2 read, digest verification,
   * text extraction) and immediately before the response is returned, with its audit event in the same synchronous step: the issued
   * export (`draft.export`), the review view, a blinded read, or the denial when access changed during the I/O. `sha256` is the digest the
   * Worker verified; it must still be the registered one. This is the linearization point of the response: a revocation committed before it
   * suppresses the response; one committed after it is after issuance (not withdrawn).
   */
  async issue(actor: string, versionId: string, purpose: VersionPurpose, sha256: string, form: "text" | "pdf" | "excerpt" = "text") {
    const d = this.#versionAccess(actor, versionId, purpose);
    if (!d.ok) {
      const projectId = this.#projectOfVersion(versionId);
      this.#audit(actor, purpose === "export" ? "draft.export_denied" : "document.issue_denied", projectId, versionId, { reason: d.denial ?? d.error, stage: "issuance", purpose });
      return { ok: false as const, status: d.status, error: d.error };
    }
    const { r, projectId } = d;
    if (r.version.sha256 !== sha256) return fail(409, "the version changed during the request");
    if (purpose === "export") this.#audit(actor, "draft.export", projectId, versionId, { note: "draft export for review issued; not approval, issuance or transmission", sha256 });
    // ADR-73: the rendered PDF is a document copy (it can be saved and printed), recorded as its own action, distinct from the text view.
    if (purpose === "review" && form === "pdf") this.#audit(actor, "draft.preview_pdf", projectId, versionId, { note: "rendered PDF copy of this exact version delivered (can be saved or printed); not the original DOCX", sha256 });
    else if (form === "excerpt") this.#audit(actor, "document.evidence_excerpt", projectId, versionId, { note: "excerpt of one cited selection, re-read from this exact version", sha256 });
    else if (purpose === "review") this.#audit(actor, "draft.review_view", projectId, versionId, { note: "extracted text view; no editable bytes" });
    if (r.doc.blinded && purpose !== "meta") this.#audit(actor, "blinded.read", projectId, versionId, { purpose });
    return { ok: true as const };
  }
  /** The Worker's record of a version response that failed after authorization (stored bytes did not match the registered version). */
  async outcome(actor: string, versionId: string, action: "draft.export_failed" | "document.content_failed", detail: unknown) {
    this.#audit(actor, action, this.#projectOfVersion(versionId), versionId, detail);
  }
  #projectOfVersion(versionId: string) {
    return this.#one<{ project_id: string }>("SELECT d.project_id FROM versions v JOIN documents d ON d.id = v.document_id WHERE v.id = ?", versionId)?.project_id || null;
  }
  /**
   * PF-01: a version's Writer metadata as this actor may see it. The run and proposal identifiers link a draft to the private conversation it
   * came from; they are kept only for the draft's creator (whose conversation it is), never for other readers of a shared draft.
   */
  #metaFor(actor: string, version: Row): string | null {
    if (!version.meta) return null;
    if (version.created_by === actor && version.conversation_id && this.#one<{ user_id: string }>("SELECT user_id FROM conversations WHERE id = ?", String(version.conversation_id))?.user_id === actor) return String(version.meta);
    const { runId: _runId, proposalId: _proposalId, ...rest } = JSON.parse(String(version.meta)) as Record<string, unknown>;
    return JSON.stringify(rest);
  }

  // ---- Company Knowledge (slice 2) ---------------------------------------------------------------------------------------------------
  // Organization-scoped registry documents: SOPs, working files and company templates. Owners and admins register, version and retire
  // them; every active member reads them and may select a current one as a conversation source, from where the existing Think, Reader and
  // Writer paths use it like any other registry version (pinned by version and digest). Versions are immutable; a retired document stays
  // readable (conversations that pinned it keep working) but cannot be selected for new work.

  async canManageKnowledge(actor: string) {
    return orgAllows(this.#orgRole(actor), "knowledge.manage") ? { ok: true as const } : DENIED;
  }
  async registerKnowledge(actor: string, documentId: string, versionId: string, meta: KnowledgeMeta, v: { name: string; sha256: string; size: number; key: string }) {
    if (!orgAllows(this.#orgRole(actor), "knowledge.manage")) return DENIED;
    if (!KNOWLEDGE_KINDS.includes(meta.kind) || !meta.title.trim()) return fail(400, "a title and a kind (sop, working_file or template) are required");
    const org = await this.info();
    if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at, applicability) VALUES (?, '', 'organization', NULL, NULL, 'company', ?, ?, 0, ?, ?, ?)",
        documentId, meta.kind, meta.title.trim().slice(0, 200), actor, now, meta.applicability.slice(0, 1000));
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, effective_from, change_note) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)",
        versionId, documentId, v.name, v.sha256, v.size, v.key, actor, now, meta.effectiveFrom, meta.note.slice(0, 500) || null);
    });
    this.#audit(actor, "knowledge.register", null, documentId, { versionId, kind: meta.kind, sha256: v.sha256 });
    return { ok: true as const, documentId, versionId };
  }
  /** A new immutable version of a company document; the previous versions stay readable. */
  async addKnowledgeVersion(actor: string, documentId: string, versionId: string, m: { effectiveFrom: string | null; note: string; applicability?: string },
    v: { name: string; sha256: string; size: number; key: string }) {
    if (!orgAllows(this.#orgRole(actor), "knowledge.manage")) return DENIED;
    const doc = this.#one<{ id: string; retired_at: number | null }>("SELECT id, retired_at FROM documents WHERE id = ? AND scope = 'organization'", documentId);
    if (!doc) return NOT_FOUND;
    if (doc.retired_at) return fail(409, "the document is retired; restore it before adding a version");
    const org = await this.info();
    if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
    let seq = 0;
    this.ctx.storage.transactionSync(() => {
      seq = Number(this.#one<{ s: number }>("SELECT MAX(seq) AS s FROM versions WHERE document_id = ?", documentId)?.s ?? 0) + 1;
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, effective_from, change_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        versionId, documentId, seq, v.name, v.sha256, v.size, v.key, actor, Date.now(), m.effectiveFrom, m.note.slice(0, 500) || null);
      if (m.applicability !== undefined) this.#sql("UPDATE documents SET applicability = ? WHERE id = ?", m.applicability.slice(0, 1000), documentId);
    });
    this.#audit(actor, "knowledge.version", null, documentId, { versionId, seq, sha256: v.sha256 });
    return { ok: true as const, documentId, versionId, seq };
  }
  async retireKnowledge(actor: string, documentId: string, retired: boolean) {
    if (!orgAllows(this.#orgRole(actor), "knowledge.manage")) return DENIED;
    if (!this.#one("SELECT id FROM documents WHERE id = ? AND scope = 'organization'", documentId)) return NOT_FOUND;
    this.#sql("UPDATE documents SET retired_at = ? WHERE id = ?", retired ? Date.now() : null, documentId);
    this.#audit(actor, retired ? "knowledge.retire" : "knowledge.restore", null, documentId);
    return { ok: true as const };
  }
  /** The library as every active member sees it: each document with its versions, newest first; the current version is the latest. */
  async listKnowledge(actor: string) {
    if (!this.#orgRole(actor)) return DENIED;
    const docs = this.#sql<{ id: string; kind: string; title: string; applicability: string | null; retired_at: number | null; created_at: number }>(
      "SELECT id, kind, title, applicability, retired_at, created_at FROM documents WHERE scope = 'organization' ORDER BY title");
    return { ok: true as const, manage: orgAllows(this.#orgRole(actor), "knowledge.manage"), documents: docs.map((d) => ({
      id: d.id, kind: d.kind, title: d.title, applicability: d.applicability ?? "", retired: !!d.retired_at, createdAt: d.created_at,
      versions: this.#sql<{ id: string; seq: number; name: string; size: number; sha256: string; effective_from: string | null; change_note: string | null; created_at: number }>(
        "SELECT id, seq, name, size, sha256, effective_from, change_note, created_at FROM versions WHERE document_id = ? ORDER BY seq DESC", d.id)
        .map((v) => ({ id: v.id, seq: v.seq, name: v.name, size: v.size, sha256: v.sha256, effectiveFrom: v.effective_from, note: v.change_note ?? "", createdAt: v.created_at }))
    })) };
  }

  // ---- private conversations --------------------------------------------------------------------------------------------------------

  async createConversation(actor: string, projectId: string, title: string, versionIds: string[], caseId: string) {
    const a = this.#requireProject(actor, projectId, "assistant.use");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    // ADR-70: a conversation can start without documents (Mira finds them); selected documents are the user's starting context.
    if (versionIds.length > CONVERSATION_SOURCES || new Set(versionIds).size !== versionIds.length) return fail(400, `choose at most ${CONVERSATION_SOURCES} distinct documents`);
    const sources: SourceFile[] = [];
    for (const v of versionIds) {
      if (AUDIO_NAME.test(String(this.#one("SELECT name FROM versions WHERE id = ?", v)?.name ?? ""))) return fail(400, "an audio file is used through its transcript: transcribe it and choose the transcript");
      const r = this.#usableSource(actor, projectId, v);
      if (!r) return fail(404, "a selected document is not available");
      const company = r.doc.scope === "organization";
      if (company && r.doc.retired_at) return fail(409, "a selected company document is retired");
      // The picker offers the current version; a newer one registered meanwhile means the page is stale. This is a rule of the current
      // picker, not a prohibition on historical versions: Mira can open them (ADR-70), and existing conversations keep the version they pinned.
      if (company && Number(this.#one<{ s: number }>("SELECT MAX(seq) AS s FROM versions WHERE document_id = ?", r.doc.id as string)?.s) !== Number(r.version.seq)) {
        return fail(409, `a newer version of "${String(r.doc.title)}" was registered; refresh the page and choose again`);
      }
      sources.push(this.#sourceFile(r, r.version.name as string, "user"));
    }
    const names = sources.map((s) => s.name.toLowerCase());
    if (new Set(names).size !== names.length) return fail(409, "two selected documents have the same file name");
    const conversationId = id("c");
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO conversations (id, project_id, user_id, case_id, title, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'open', ?, ?)",
        conversationId, projectId, actor, caseId, title.slice(0, 160) || "새 대화", now, now);
      for (const s of sources) this.#sql("INSERT INTO conversation_sources (conversation_id, version_id, name, role, origin, added_at) VALUES (?, ?, ?, ?, 'user', ?)", conversationId, s.versionId, s.name, s.role, now);
    });
    this.#audit(actor, "conversation.create", projectId, conversationId, { sources: versionIds });
    return { ok: true as const, conversationId, sources };
  }

  /**
   * A version a conversation of this project may use as a source, decided from the current records: readable by the actor now, a document
   * of this project or the organization's Company Knowledge, and not a Mira-produced draft (ADR-66, ADR-70 decision 2). Null otherwise.
   */
  #usableSource(actor: string, projectId: string, versionId: string) {
    const r = this.#canRead(actor, versionId);
    // Audio is used through its transcript (a text version derived from it), never staged as a conversation source itself.
    if (!r || r.doc.kind === "draft" || AUDIO_NAME.test(String(r.version.name))) return null;
    return r.doc.scope === "organization" || r.doc.project_id === projectId ? r : null;
  }
  #sourceFile(r: { doc: Row; version: Row }, name: string, origin: "user" | "agent"): SourceFile {
    return { versionId: r.version.id as string, documentId: r.doc.id as string, name, key: r.version.r2_key as string, size: r.version.size as number,
      sha256: r.version.sha256 as string, role: r.doc.kind === "template" ? "template" : "reference", knowledge: this.#label(r.doc, r.version), origin };
  }
  /** What the agent is told a source is: domain, kind, title, version and (company) effective date and applicability. Metadata, not evidence. */
  #label(doc: Row, version: Row) {
    if (doc.scope === "organization") return knowledgeLabel(doc, version);
    const site = doc.site_id ? this.#one<{ site_number: string }>("SELECT site_number FROM sites WHERE id = ?", doc.site_id as string)?.site_number : null;
    return [`Project ${doc.kind === "template" ? "template" : "document"}: ${String(doc.title)}`, `version ${String(version.seq)}`,
      ...(site ? [`site ${site}`] : []), `registered ${seoulDate(Number(version.created_at))}`].join("; ").slice(0, 600);
  }

  /**
   * ADR-70: the metadata catalog Mira searches during a turn of this conversation: the project's documents and the organization's Company
   * Knowledge the owner can read now, drafts excluded; the current version of each (with `includeHistory`, every version and retired
   * company documents). Metadata only: returning an entry grants no access to its content and is not evidence; nothing is attached or
   * audited here. `connected` marks the versions already sources of this conversation.
   */
  async discoverDocuments(actor: string, conversationId: string, opts: { query?: string; includeHistory?: boolean } = {}, candidates: KnowledgeCandidate[] = []) {
    const gate = await this.agentAccess(actor, conversationId, { purpose: "think.discover" });
    if (!gate.ok) return { ok: false as const, status: 409 as const, error: gate.reason };
    const c = this.#one<{ project_id: string }>("SELECT project_id FROM conversations WHERE id = ?", conversationId)!;
    const connected = new Set(this.#sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ? AND excluded = 0", conversationId).map((x) => x.version_id));
    const excluded = new Set(this.#sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ? AND excluded = 1", conversationId).map((x) => x.version_id));
    const words = String(opts.query ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
    type Entry = { versionId: string; title: string; name: string; domain: "company" | "project"; kind: string; site: string | null;
      version: number; current: boolean; registered: string; effectiveFrom?: string | null; applicability?: string; changeNote?: string;
      retired?: boolean; blinded?: boolean; connected: boolean };
    const found: { score: number; at: number; entry: Entry }[] = [];
    const byId = new Map(candidates.slice(0, 20).map((candidate) => [candidate.versionId, candidate.sha256]));
    const hybrid = new Map<string, Entry>();
    for (const doc of this.#sql("SELECT * FROM documents WHERE (project_id = ? OR scope = 'organization') AND kind <> 'draft' AND scope <> 'user'", c.project_id)) { // task uploads: their own conversation only
      const company = doc.scope === "organization";
      if (company && doc.retired_at && !opts.includeHistory) continue;
      const versions = this.#sql("SELECT * FROM versions WHERE document_id = ? ORDER BY seq DESC", doc.id as string);
      for (const [i, version] of (opts.includeHistory ? versions : versions.slice(0, 1)).entries()) {
        const versionId = version.id as string;
        if (!this.#usableSource(actor, c.project_id, versionId) || excluded.has(versionId)) continue; // the user excluded it from this conversation
        const site = doc.site_id ? this.#one<{ site_number: string }>("SELECT site_number FROM sites WHERE id = ?", doc.site_id as string)?.site_number ?? null : null;
        const entry: Entry = { versionId, title: doc.title as string, name: version.name as string, domain: company ? "company" : "project", kind: doc.kind as string, site,
          version: version.seq as number, current: i === 0, registered: seoulDate(Number(version.created_at)),
          ...(company ? { effectiveFrom: (version.effective_from as string | null) ?? null, applicability: (doc.applicability as string | null) ?? "",
            changeNote: (version.change_note as string | null) ?? "", retired: !!doc.retired_at } : {}),
          ...(doc.blinded ? { blinded: true } : {}), connected: connected.has(versionId) };
        const hay = [doc.title, version.name, doc.kind, doc.applicability, version.change_note, site ? `site ${site}` : ""].join(" ").toLowerCase();
        const score = words.filter((w) => hay.includes(w)).length;
        if (byId.get(versionId) === version.sha256 && !doc.blinded && !doc.retired_at && !doc.owner_user_id &&
          (doc.scope === "project" || company)) hybrid.set(versionId, entry);
        if (!words.length || score) found.push({ score, at: Number(version.created_at), entry });
      }
    }
    found.sort((x, y) => y.score - x.score || y.at - x.at);
    const ranked = [...byId.keys()].flatMap((id) => hybrid.has(id) ? [hybrid.get(id)!] : []);
    const merged = new Map<string, Entry>();
    for (let i = 0; i < Math.max(found.length, ranked.length); i++) {
      for (const entry of [found[i]?.entry, ranked[i]]) if (entry && !merged.has(entry.versionId)) merged.set(entry.versionId, entry);
    }
    const total = merged.size;
    return { ok: true as const, documents: [...merged.values()].slice(0, DISCOVERY_RESULTS), total, truncated: total > DISCOVERY_RESULTS,
      ...(candidates.length ? { acceptedSearchCandidates: ranked.length, acceptedVersionIds: ranked.map((entry) => entry.versionId) } : {}),
      connectedCount: connected.size, limit: CONVERSATION_SOURCES };
  }

  /**
   * ADR-70: connects one version to this conversation when Mira opens it during a turn (append-only; a version already connected is
   * returned as it is). The same rules as a user selection (#usableSource), checked now; historical versions are allowed. The conversation
   * keeps at most CONVERSATION_SOURCES versions: at the limit nothing is evicted or replaced and the caller is told why. A file name already
   * used by another version gets a version suffix, so every source keeps one citation name. Audited as an attachment, not as a reading.
   */
  async attachSource(actor: string, conversationId: string, versionId: string) {
    const gate = await this.agentAccess(actor, conversationId, { purpose: "think.open" });
    if (!gate.ok) return { ok: false as const, status: 409 as const, error: gate.reason };
    const c = this.#one<{ project_id: string }>("SELECT project_id FROM conversations WHERE id = ?", conversationId)!;
    const r = this.#usableSource(actor, c.project_id, versionId);
    if (!r) return NOT_FOUND;
    const rows = this.#sql<{ version_id: string; name: string; origin: string | null; excluded: number }>("SELECT version_id, name, origin, excluded FROM conversation_sources WHERE conversation_id = ?", conversationId);
    const existing = rows.find((x) => x.version_id === versionId);
    if (existing?.excluded) return fail(409, "the user excluded this document from this conversation; it is not used unless the user adds it again");
    if (existing) return { ok: true as const, attached: false, source: this.#sourceFile(r, existing.name, existing.origin === "agent" ? "agent" : "user") };
    if (rows.length >= CONVERSATION_SOURCES) {
      return fail(409, `this conversation already uses ${CONVERSATION_SOURCES} document versions, the limit; nothing was replaced. Continue with the connected documents or start a new conversation.`);
    }
    const taken = new Set(rows.map((x) => x.name.toLowerCase()));
    const original = r.version.name as string, dot = original.lastIndexOf(".");
    const [stem, ext] = dot > 0 ? [original.slice(0, dot), original.slice(dot)] : [original, ""];
    const name = [original, `${stem}.v${String(r.version.seq)}${ext}`, `${stem}.v${String(r.version.seq)}-${versionId.slice(2, 10)}${ext}`].find((n) => !taken.has(n.toLowerCase()));
    if (!name) return fail(409, "a connected source already uses this file name");
    this.#sql("INSERT INTO conversation_sources (conversation_id, version_id, name, role, origin, added_at) VALUES (?, ?, ?, ?, 'agent', ?)",
      conversationId, versionId, name, r.doc.kind === "template" ? "template" : "reference", Date.now());
    this.#audit(actor, "conversation.source_attached", c.project_id, conversationId, { versionId, documentId: r.doc.id, name, origin: "agent" });
    return { ok: true as const, attached: true, source: this.#sourceFile(r, name, "agent") };
  }

  /** Why this user's conversation must be locked now, or null: membership, assistant permission or any source no longer readable. */
  #revocation(c: { id: string; project_id: string; user_id: string }): string | null {
    const member = this.#member(c.project_id, c.user_id);
    if (!member || !projectAllows(member.role, "assistant.use")) return "project access or assistant permission was removed";
    const sources = this.#sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ?", c.id);
    return sources.some((s) => !this.#canRead(c.user_id, s.version_id)) ? "access to a source of this conversation was removed" : null;
  }
  #lock(c: { id: string; project_id: string; user_id: string }, reason: string) {
    this.#sql("UPDATE conversations SET status = 'locked', status_reason = ?, updated_at = ? WHERE id = ? AND status = 'open'", reason, Date.now(), c.id);
    this.#audit(c.user_id, "conversation.locked", c.project_id, c.id, { reason });
  }
  /**
   * PF-03: an access change takes effect on the conversation durably at the moment it is made. Every open conversation of the affected
   * user whose access no longer holds is locked now, in the same request as the change, so a later restoration (revoke, then restore,
   * before the user's next operation) can never reopen a context that contained the revoked material.
   */
  #lockRevoked(userId: string) {
    for (const c of this.#sql<{ id: string; project_id: string; user_id: string }>("SELECT id, project_id, user_id FROM conversations WHERE user_id = ? AND status = 'open'", userId)) {
      const reason = this.#revocation(c);
      if (reason) this.#lock(c, reason);
    }
  }

  /**
   * The gate for every conversation operation: owner only (no role, organization admin or platform operator sees another user's private
   * conversation); open; the owner still a project member allowed to use the assistant (and, for execution, to approve it); and every source
   * still readable by the owner NOW. A conversation whose sources or membership were revoked is locked for good (by the access change
   * itself, and here as a fallback), so its history cannot be used to reach revoked content. Checked before every operation and again
   * after the operation's work and before its result is delivered (PF-03).
   */
  async conversationAccess(actor: string, conversationId: string, action: "assistant.use" | "execution.approve" = "assistant.use") {
    const c = this.#one<{ id: string; project_id: string; user_id: string; case_id: string; title: string; status: string; status_reason: string | null; exec_gen: number }>("SELECT * FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== actor || c.status === "deleted") return NOT_FOUND;
    if (c.status === "locked") return { ok: false as const, status: 409 as const, error: "conversation locked", reason: c.status_reason };
    const revoked = this.#revocation(c);
    if (revoked) {
      this.#lock(c, revoked);
      return { ok: false as const, status: 409 as const, error: "conversation locked", reason: revoked };
    }
    if (action !== "assistant.use" && !projectAllows(this.#member(c.project_id, actor)!.role, action)) return DENIED;
    const sources = this.#sql<{ version_id: string; name: string; role: string; origin: string | null; added_at: number | null; seq: number; title: string; scope: string;
      excluded: number; required: number; task_role: string | null; document_id: string; latest: number; retired_at: number | null; applicability: string | null; kind: string }>(
      `SELECT s.version_id, s.name, s.role, s.origin, s.added_at, s.excluded, s.required, s.task_role, v.seq, v.document_id, d.title, d.scope, d.kind, d.retired_at, d.applicability,
       (SELECT MAX(seq) FROM versions x WHERE x.document_id = v.document_id) AS latest
       FROM conversation_sources s JOIN versions v ON v.id = s.version_id
       JOIN documents d ON d.id = v.document_id WHERE s.conversation_id = ? ORDER BY s.added_at, s.rowid`, conversationId);
    // Applicability and version conflicts (warnings, never refusals): a newer registered version, a retired company document, the same
    // document connected at two versions, two templates in use, or an applicability statement the user should check against the task.
    const active = sources.filter((s) => !s.excluded);
    const templates = active.filter((s) => s.task_role === "template" || s.kind === "template");
    const warningsOf = (s: (typeof sources)[number]) => s.excluded ? [] : [
      ...(Number(s.latest) > Number(s.seq) ? [`a newer version (v${s.latest}) of this document is registered`] : []),
      ...(s.retired_at ? ["this company document is retired"] : []),
      ...(active.some((o) => o !== s && o.document_id === s.document_id) ? ["another version of the same document is also connected"] : []),
      ...(templates.length > 1 && templates.includes(s) && !active.some((o) => o.task_role === "template") ? ["more than one template is connected; select the template for this document"] : []),
      ...(s.applicability ? [`applicability: ${s.applicability.slice(0, 200)}`] : [])];
    return { ok: true as const, conversation: { id: c.id, projectId: c.project_id, caseId: c.case_id, title: c.title },
      sources: sources.map((s) => ({ versionId: s.version_id, name: s.name, role: s.role, origin: s.origin === "agent" ? "agent" as const : "user" as const,
        addedAt: s.added_at, version: s.seq, title: s.title, domain: s.scope === "organization" ? "company" as const : s.scope === "user" ? "task" as const : "project" as const,
        excluded: !!s.excluded, required: !!s.required, template: s.task_role === "template", latestVersion: Number(s.latest), warnings: warningsOf(s) })),
      execGen: Number(c.exec_gen) };
  }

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
  async agentAccess(userId: string, conversationId: string, use: { purpose: "think.stage" | "think.discover" | "think.open" | "think.dispatch" | "reader.read" | "reader.check" | "writer.admit" | "writer.stage" | "writer.continue" | "delivery";
    sources?: { key: string; sha256: string }[]; audit?: boolean; execGen?: number }): Promise<{ ok: true; versionIds: string[]; execGen: number } | { ok: false; reason: string }> {
    const c = this.#one<{ id: string; project_id: string; user_id: string; status: string; exec_gen: number }>("SELECT id, project_id, user_id, status, exec_gen FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== userId || c.status !== "open") return { ok: false, reason: "conversation is not open for this user" };
    const revoked = this.#revocation(c);
    if (revoked) { this.#lock(c, revoked); return { ok: false, reason: revoked }; }
    const member = this.#member(c.project_id, userId);
    if (!member) { this.#lock(c, "project membership was removed"); return { ok: false, reason: "project membership was removed" }; }
    if ((use.purpose === "writer.admit" || use.purpose === "writer.stage" || use.purpose === "writer.continue") && !projectAllows(member.role, "execution.approve")) {
      return { ok: false, reason: "execution approval permission was removed" };
    }
    // PF-03: a Writer (or its delivery) admitted under an earlier execution-authorization generation never continues.
    if (use.execGen !== undefined && use.execGen !== Number(c.exec_gen)) return { ok: false, reason: "execution authorization was withdrawn after this run was approved" };
    const versionIds: string[] = [];
    for (const source of use.sources ?? []) {
      const v = this.#one<{ id: string; excluded: number }>(`SELECT v.id, s.excluded FROM versions v JOIN conversation_sources s ON s.version_id = v.id
        WHERE s.conversation_id = ? AND v.r2_key = ? AND v.sha256 = ?`, conversationId, source.key, source.sha256);
      if (!v) return { ok: false, reason: "not a source version of this conversation" };
      if (v.excluded) return { ok: false, reason: "the user excluded this source from this conversation" };
      versionIds.push(v.id);
    }
    if (use.audit) {
      const blinded = (use.sources ? versionIds : this.#sql<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ?", conversationId).map((r) => r.version_id))
        .filter((v) => !!this.#one<{ blinded: number }>("SELECT d.blinded FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", v)?.blinded);
      for (const v of blinded) this.#audit(userId, "blinded.access_authorized", c.project_id, v, { purpose: use.purpose, conversationId });
    }
    return { ok: true, versionIds, execGen: Number(c.exec_gen) };
  }
  /**
   * PF-07: the record of an agent's ACTUAL use of blinded source versions, made by the agent after it happened: "staged" (the bytes were
   * placed into the agent's environment: Think's workspace or the Writer's container) or "read" (the Reader returned a reading of it).
   * Only blinded versions that are sources of this conversation are recorded. Records a fact; authorizes nothing.
   */
  async recordAgentUse(userId: string, conversationId: string, use: { purpose: string; kind: "staged" | "read"; sources: { key: string; sha256: string }[] }) {
    const c = this.#one<{ project_id: string; user_id: string }>("SELECT project_id, user_id FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== userId) return { recorded: 0 };
    let recorded = 0;
    for (const s of use.sources.slice(0, 60)) {
      const v = this.#one<{ id: string; blinded: number }>(`SELECT v.id, d.blinded FROM versions v JOIN documents d ON d.id = v.document_id
        JOIN conversation_sources cs ON cs.version_id = v.id WHERE cs.conversation_id = ? AND v.r2_key = ? AND v.sha256 = ?`, conversationId, s.key, s.sha256);
      if (!v?.blinded) continue;
      this.#audit(userId, use.kind === "read" ? "blinded.agent_read" : "blinded.agent_staged", c.project_id, v.id, { purpose: String(use.purpose).slice(0, 40), conversationId });
      recorded++;
    }
    return { recorded };
  }
  /**
   * The original-reader boundary (DocumentAgent, before any container or parser work): agentAccess with purpose "reader.read" (audited) for
   * a registry original, or for the delivered draft of one of the conversation's own production runs when no key is given.
   */
  async readerAccess(userId: string, conversationId: string, source?: { key: string; sha256: string }): Promise<{ ok: true; versionId: string | null } | { ok: false; reason: string }> {
    const r = await this.agentAccess(userId, conversationId, { purpose: "reader.read", ...(source ? { sources: [source] } : {}), audit: true });
    return r.ok ? { ok: true, versionId: r.versionIds[0] ?? null } : r;
  }

  /** An audit event recorded by the Worker for an action it performed after this store authorized it (no content, metadata only). */

  // ---- Operational Records: Contact Log (schema 10) ----------------------------------------------------------------------------------
  // Proposed by Think in its owner's private conversation (proposeRecord, through the agent with the conversation's own authorization);
  // visible only to that owner until the owner approves it (record.approve). Approved records are shared project knowledge: read by any
  // project member whose site assignment and blinding admit the record's ACCESS scope, and found by Think in that member's other
  // conversations (agentRecords). Raw conversation history is never shared: only the approved record and its cited registry versions.
  // Retrieval is a filtered, authorization-aware SQL query with cursor pagination (multicenter projects); nothing loads a whole project.

  /** Visibility of each distinct cited version, plus each borrowed record (its own access scope and blinding, which the CRA may have narrowed). */
  #recordSources(evidence: StoredEvidence[]): RecordSource[] {
    const out: RecordSource[] = [];
    for (const versionId of [...new Set(evidence.map((e) => e.versionId))]) {
      const r = this.#one<{ name: string; scope: string; site_id: string | null; blinded: number; kind: string }>(
        "SELECT v.name, d.scope, d.site_id, d.blinded, d.kind FROM versions v JOIN documents d ON d.id = v.document_id WHERE v.id = ?", versionId);
      if (!r) continue;
      out.push({ versionId, name: r.name, visibility: r.scope === "user" ? "personal" : r.scope === "site" ? "site" : r.scope === "organization" ? "company" : "project",
        siteId: r.site_id, site: r.site_id ? this.#siteLabel(r.site_id) : null, blinded: !!r.blinded, taskUpload: r.scope === "user" && r.kind !== "draft" });
    }
    for (const recordId of [...new Set(evidence.map((e) => e.record).filter((x): x is string => !!x))]) {
      const r = this.#one("SELECT kind, scope, site_id, blinded, content FROM records WHERE id = ?", recordId);
      if (!r) continue;
      out.push({ versionId: "", recordId, name: recordTitle(String(r.kind), JSON.parse(String(r.content))), visibility: r.scope === "site" ? "site" : "project",
        siteId: (r.site_id as string | null) ?? null, site: r.site_id ? this.#siteLabel(String(r.site_id)) : null, blinded: !!r.blinded, taskUpload: false });
    }
    return out;
  }
  /**
   * Whether the CRA changed what Think proposed for the CURRENT revision: compared with the proposal that produced it (the latest applied
   * update, else the record's own proposal). Owner links are the CRA's by design and do not count as an edit of the content.
   */
  #edited(r: Row) {
    const strip = (j: unknown) => { const c = JSON.parse(String(j)) as Record<string, unknown>; delete c.ownerMember; delete c.ownerExternal; return JSON.stringify(c); };
    const src = r.status === "approved" ? this.#one("SELECT proposed_content FROM records WHERE target_id = ? AND status = 'applied' ORDER BY decided_at DESC LIMIT 1", String(r.id)) : undefined;
    return strip(r.content) !== strip((src ?? r).proposed_content);
  }
  #siteLabel(siteId: string) {
    const s = this.#one<{ institution_name: string; site_number: string }>("SELECT institution_name, site_number FROM sites WHERE id = ?", siteId);
    return s ? `${s.site_number} ${s.institution_name}` : null;
  }
  /**
   * The widest ACCESS scope the record's sources allow (null: they span sites). A personal source (task upload or private draft) never
   * lifts the constraint: its own site and the scopes of everything it was derived from still count, so acknowledging a private source can
   * narrow the record but never widen it past a restricted source (pre-release review, 2026-12-11).
   */
  /** True when every member of the project who may read documents can read this version (and everything it was derived from). */
  #projectWide(projectId: string, versionId: string, depth = 0): boolean {
    if (depth > 8) return false;
    const v = this.#one<{ scope: string; project_id: string | null; blinded: number; derived_from: string }>(
      "SELECT d.scope, d.project_id, d.blinded, v.derived_from FROM versions v JOIN documents d ON d.id = v.document_id WHERE v.id = ?", versionId);
    if (!v) return false;
    if (v.scope === "organization") return true;
    const restricted = !!this.#project(projectId)?.restrict_by_site;
    if (v.project_id !== projectId || v.blinded || v.scope === "user" || (v.scope === "site" && restricted)) return false;
    return (JSON.parse(v.derived_from || "[]") as string[]).every((parent) => this.#projectWide(projectId, parent, depth + 1));
  }
  #accessConstraint(sources: RecordSource[]): DocScope | null {
    const scopes: DocScope[] = [];
    const seen = new Set<string>();
    const walk = (versionId: string, depth: number) => {
      if (seen.has(versionId) || depth > 16) return;
      seen.add(versionId);
      const v = this.#one<{ scope: string; site_id: string | null; derived_from: string }>(
        "SELECT d.scope, d.site_id, v.derived_from FROM versions v JOIN documents d ON d.id = v.document_id WHERE v.id = ?", versionId);
      if (!v) return;
      if (v.scope === "site") scopes.push({ kind: "site", siteId: v.site_id ?? "" });
      else if (v.scope === "project") scopes.push({ kind: "project" });
      else if (v.scope === "user") {
        if (v.site_id) scopes.push({ kind: "site", siteId: v.site_id });
        for (const parent of JSON.parse(v.derived_from || "[]") as string[]) walk(parent, depth + 1);
      }
    };
    for (const s of sources) {
      if (s.recordId) scopes.push(s.visibility === "site" ? { kind: "site", siteId: s.siteId ?? "" } : { kind: "project" });
      else walk(s.versionId, 0);
    }
    return promotionScope(scopes);
  }
  /** The scope offered by default: the constraint, except that a private source leaves a project-wide choice to the CRA. */
  #suggestedScope(sources: RecordSource[]): DocScope | null {
    const c = this.#accessConstraint(sources);
    return c?.kind === "site" || !sources.some((s) => s.visibility === "personal") ? c : null;
  }
  /**
   * Site associations suggested for the CRA: `selected` (preselected) are the sites the record is materially about and the sites of the
   * cited sources; `candidates` are sites only mentioned in passing or of uncertain relevance, offered unticked. Neither changes access.
   */
  #suggestedSites(projectId: string, content: { sites?: string[]; mentionedSites?: string[] }, sources: RecordSource[]) {
    const sites = this.#sql<{ id: string; site_number: string; institution_name: string }>("SELECT id, site_number, institution_name FROM sites WHERE project_id = ?", projectId);
    const match = (names: string[] | undefined) => {
      const out = new Set<string>();
      for (const n of (names ?? []).map((x) => x.toLowerCase())) {
        for (const s of sites) if (n.includes(s.institution_name.toLowerCase()) || new RegExp(`(^|[^0-9])0*${Number(s.site_number) || s.site_number}([^0-9]|$)`).test(n)) out.add(s.id);
      }
      return out;
    };
    const selected = match(content.sites);
    for (const s of sources) if (s.siteId && sites.some((x) => x.id === s.siteId)) selected.add(s.siteId);
    return { selected: [...selected], candidates: [...match(content.mentionedSites)].filter((x) => !selected.has(x)) };
  }
  /**
   * A citation borrowed from an approved record (`rec-<id>:ev-NNNN`): the record (or the applied update proposal that added it, whose
   * record is its target) must be approved and readable by the actor; the cited version must be readable too.
   */
  #borrow(actor: string, ref: string): StoredEvidence | null {
    const [rid, ev] = ref.split(":");
    const row = this.#one("SELECT * FROM records WHERE id = ?", rid ?? "");
    if (!row) return null;
    const owner = row.target_id && row.status === "applied" ? this.#one("SELECT * FROM records WHERE id = ?", String(row.target_id)) : row;
    if (!owner || owner.status !== "approved" || owner.target_id || !this.#recordReadable(actor, owner)) return null;
    const e = (JSON.parse(String(row.evidence)) as StoredEvidence[]).find((x) => x.reference === ev || x.reference === ref);
    if (!e || !this.#canRead(actor, e.versionId)) return null;
    return { ...e, reference: ref, record: String(owner.id) };
  }
  /** Approved open records of the same kind whose titles share most words with this one (advisory: shown to Think and on the card). */
  #similar(actor: string, projectId: string, kind: string, title: string, exclude: string) {
    if (kind === "contact_log") return [];
    const words = [...new Set(title.toLowerCase().split(/[\s,.;:()[\]{}"'“”‘’/·\-]+/).filter((w) => w.length > 1))];
    if (!words.length) return [];
    const q = this.#queryRecords(actor, projectId, { kinds: [kind], open: true, limit: 100 });
    return (q?.rows ?? []).filter((r) => r.id !== exclude).map((r) => ({ r, score: words.filter((w) => String(r.search_text).includes(w)).length / words.length }))
      .filter((x) => x.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, 3)
      .map(({ r }) => ({ id: String(r.id), title: recordTitle(kind, JSON.parse(String(r.content))), state: (r.state as string | null) ?? null, date: (r.contact_date as string | null) ?? null }));
  }
  #recordBrief(actor: string, x: Row | null | undefined) {
    return x && (x.status === "approved" ? this.#recordReadable(actor, x) : x.proposed_by === actor)
      ? { id: String(x.id), kind: String(x.kind), title: recordTitle(String(x.kind), JSON.parse(String(x.content))), status: String(x.status), state: (x.state as string | null) ?? null } : null;
  }
  #recordLinks(actor: string, r: Row, kind: string, content: AnyContent, evidence: StoredEvidence[]) {
    if (r.status !== "approved") return null;
    const row = (id: string) => this.#one("SELECT * FROM records WHERE id = ?", id);
    const brief = (x: Row | null | undefined) => this.#recordBrief(actor, x);
    const related = (relation: string) => this.#sql("SELECT r.* FROM record_links l JOIN records r ON r.id = l.record_id WHERE l.linked_id = ? AND l.relation = ? AND r.status = 'approved' LIMIT 50", String(r.id), relation)
      .map(brief).filter((x) => x !== null);
    const issueId = linkedIssue(kind, content);
    // Contact Log items -> the tracked records that follow them up (only those this reader may open), with their CURRENT state.
    const items = new Map<number, NonNullable<ReturnType<typeof brief>>[]>();
    if (kind === "contact_log") {
      for (const x of this.#sql("SELECT l.item AS tl_item, r.* FROM record_items l JOIN records r ON r.id = l.record_id WHERE l.log_id = ? AND r.status = 'approved' LIMIT 200", String(r.id))) {
        const b = brief(x);
        if (b) items.set(Number(x.tl_item), [...(items.get(Number(x.tl_item)) ?? []), b]);
      }
    }
    const linkedRecords = [...new Map([...items.values()].flat().map((b) => [b.id, b])).values()];
    return {
      issue: issueId ? brief(row(issueId)) : null,
      related: kind === "issue" ? related("issue") : kind === "contact_log" ? related("source") : [],
      items: [...items.entries()].sort((x, y) => x[0] - y[0]).map(([item, records]) => ({ item, records })),
      openLinked: linkedRecords.filter((b) => !b.state || !INACTIVE_STATES.includes(b.state)).length,
      sources: [...new Set(evidence.map((e) => e.record).filter((x): x is string => !!x && x !== r.id))].map((x) => brief(row(x))).filter((x) => x !== null)
    };
  }
  /** The Contact Log items a record follows up, as the reader may see them (proposals too: a log proposed in the same conversation is the owner's). */
  #trackedView(actor: string, kind: string, content: AnyContent) {
    return trackedItems(kind, content).map((t) => {
      const log = this.#one("SELECT * FROM records WHERE id = ?", t.record), b = this.#recordBrief(actor, log);
      const item = b && log ? (JSON.parse(String(log.content)) as ContactLogContent).items[t.item] : null;
      return b ? { log: b, item: t.item, type: item?.type ?? null, text: item?.text ?? null, changed: !!(item && t.digest && itemDigest(item.text) !== t.digest) } : null;
    }).filter((x) => x !== null);
  }
  #recordView(r: Row, forOwner: boolean, actor: string) {
    const kind = String(r.kind);
    const evidence = JSON.parse(String(r.evidence)) as StoredEvidence[];
    const sources = this.#recordSources(evidence);
    const content = JSON.parse(String(r.content)) as AnyContent;
    const sitesOf = (id: string) => this.#sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", id).map((x) => x.site_id);
    const linked = sitesOf(String(r.id));
    const name = (u: unknown) => u ? this.#one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", u as string)?.name ?? null : null;
    const target = r.target_id ? this.#one("SELECT * FROM records WHERE id = ?", String(r.target_id)) : null;
    const pendingUpdate = r.status === "proposed" && !!target;
    let suggestedScope: { scope: "project" } | { scope: "site"; siteId: string } | null | undefined;
    let suggestedSites: { selected: string[]; candidates: string[] } | undefined;
    if (r.status === "proposed") {
      const s = this.#suggestedSites(r.project_id as string, content, sources);
      if (pendingUpdate && target) {
        suggestedScope = target.scope === "site" ? { scope: "site", siteId: String(target.site_id) } : { scope: "project" };
        const keep = sitesOf(String(target.id));
        suggestedSites = { selected: [...new Set([...keep, ...s.selected])], candidates: s.candidates.filter((x) => !keep.includes(x)) };
      } else {
        const sc = this.#suggestedScope(sources);
        suggestedScope = sc ? (sc.kind === "site" ? { scope: "site", siteId: sc.siteId } : { scope: "project" }) : null;
        suggestedSites = s;
      }
    }
    return { id: r.id as string, kind, status: r.status as string, projectId: r.project_id as string,
      scope: r.scope as string | null, siteId: (r.site_id as string | null) ?? null, site: r.site_id ? this.#siteLabel(r.site_id as string) : null, blinded: !!r.blinded,
      sites: linked.map((id) => ({ id, label: this.#siteLabel(id) })),
      content, edited: this.#edited(r), state: (r.state as string | null) ?? null, revision: Number(r.revision ?? 1),
      evidence: evidence.map((e) => {
        const audio = (e.selection as { audio?: { versionId: string; start: number; end: number } } | undefined)?.audio;
        return { reference: e.reference, documentName: e.documentName, versionId: e.versionId, location: e.location, available: !!this.#canRead(actor, e.versionId), record: e.record ?? null,
          ...(audio && this.#canRead(actor, audio.versionId) ? { audio: { versionId: audio.versionId, start: audio.start, end: audio.end, title: this.#recordingTitle(audio.versionId) } } : {}) };
      }),
      sources: forOwner ? sources : sources.map(({ versionId, recordId, name, visibility, site, blinded }) => ({ versionId, recordId, name, visibility, site, blinded })),
      ...(forOwner ? { conversationId: r.conversation_id as string } : {}),
      proposedBy: name(r.proposed_by), proposedAt: r.proposed_at as number, decidedAt: (r.decided_at as number | null) ?? null, decisionNote: (r.decision_note as string | null) ?? null,
      approvedBy: r.status === "approved" ? name(r.decided_by) ?? "CRA" : null, links: this.#recordLinks(actor, r, kind, content, evidence),
      ownerName: name((content as { ownerMember?: string }).ownerMember),
      tracked: this.#trackedView(actor, kind, content),
      ...(r.target_id ? { targetId: String(r.target_id), change: (r.change_note as string | null) ?? null, baseRevision: Number(r.base_revision ?? 0) } : {}),
      ...(pendingUpdate && target && this.#recordReadable(actor, target) ? { target: { content: JSON.parse(String(target.content)) as AnyContent, revision: Number(target.revision),
        state: (target.state as string | null) ?? null, scope: target.scope as string, site: target.site_id ? this.#siteLabel(String(target.site_id)) : null } } : {}),
      ...(r.status === "proposed" ? { dateIssues: futureActualDates(kind, content, this.#asOf()), asOf: this.#asOf(), suggestedScope, suggestedSites, ...(!r.target_id ? { similar: this.#similar(actor, r.project_id as string, kind, recordTitle(kind, content), String(r.id)) } : {}) } : {}) };
  }
  /**
   * Think's proposal, through the conversation's own authorization. A bare reference must be a citation of this conversation's connected,
   * non-excluded source; `rec-<id>:ev-NNNN` must be evidence of an approved record the user can read. Bare references of operational
   * records are stored qualified with the proposal's id. `updates` proposes a new revision of an existing approved record.
   */
  async proposeRecord(userId: string, conversationId: string, p: { kind: string; content: unknown; evidence: RecordEvidence[]; runId: string; updates?: string | null; change?: string | null }) {
    const c = this.#one<{ id: string; project_id: string; user_id: string; status: string }>("SELECT id, project_id, user_id, status FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== userId || c.status !== "open") return fail(404, "conversation is not open for this user");
    const member = this.#member(c.project_id, userId);
    if (!member || !projectAllows(member.role, "assistant.use")) return DENIED;
    const kind = p.kind;
    // Ownership links are the CRA's (never Mira's); item digests are the store's.
    const raw = p.content && typeof p.content === "object" ? { ...(p.content as Record<string, unknown>) } : p.content;
    if (raw && typeof raw === "object") {
      const o = raw as Record<string, unknown>;
      delete o.ownerMember; delete o.ownerExternal;
      // A subject or title is a plain label: citation markers belong to the items.
      for (const k of ["subject", "title"]) if (typeof o[k] === "string") o[k] = (o[k] as string).replace(/\s*\[(?:rec-[0-9a-f-]{36}:)?ev-\d{4,6}\]/g, "").trim();
    }
    const parsed = parseRecord(kind, raw);
    if (!parsed.ok) return fail(400, parsed.error);
    if (kind === "contact_log" && p.updates) return fail(400, "a Contact Log is an account of one contact: propose a new one instead of updating it");
    const tracks: { record: string; item: number; digest: string }[] = [];
    if (kind !== "contact_log") {
      const seen = new Set<string>();
      for (const t of trackedItems(kind, parsed.content)) {
        if (seen.has(`${t.record}:${t.item}`)) continue;
        seen.add(`${t.record}:${t.item}`);
        const log = this.#one("SELECT * FROM records WHERE id = ?", t.record);
        const usable = log && log.kind === "contact_log" && log.project_id === c.project_id && !log.target_id &&
          ((log.status === "approved" && this.#recordReadable(userId, log)) || (log.status === "proposed" && log.conversation_id === conversationId));
        if (!usable) return fail(400, "tracks: each record must be an approved Contact Log you can read, or one proposed in this conversation");
        const item = (JSON.parse(String(log.content)) as ContactLogContent).items[t.item];
        if (!item || !TRACKABLE_ITEMS.has(item.type)) return fail(400, `tracks: item ${t.item} of that Contact Log is not a follow-up action, unresolved item or decision`);
        tracks.push({ record: t.record, item: t.item, digest: itemDigest(item.text) });
      }
      parsed.content = { ...(parsed.content as OperationalContent), tracks };
    }
    const refs = recordRefs(kind, parsed.content);
    const bare = new Set(refs.filter((x) => !x.includes(":")));
    const own = p.evidence.filter((e) => bare.has(e.reference));
    if (own.length !== bare.size) return fail(400, "every cited reference needs its evidence record");
    for (const e of own) {
      const v = this.#one<{ sha256: string; excluded: number }>("SELECT v.sha256, s.excluded FROM versions v JOIN conversation_sources s ON s.version_id = v.id WHERE s.conversation_id = ? AND v.id = ?", conversationId, e.versionId);
      if (!v || v.excluded || v.sha256 !== e.sha256 || !this.#canRead(userId, e.versionId)) return fail(400, `${e.reference} does not cite a readable source of this conversation`);
    }
    const borrowed: StoredEvidence[] = [];
    for (const ref of refs.filter((x) => x.includes(":"))) {
      const e = this.#borrow(userId, ref);
      if (!e) return fail(400, `${ref} is not evidence of an approved record you can read`);
      borrowed.push(e);
    }
    const recordId = id("rec");
    const qualify = (ref: string) => (kind !== "contact_log" && !ref.includes(":") ? `${recordId}:${ref}` : ref);
    const content = mapRefs(kind, parsed.content, qualify);
    const evidence: StoredEvidence[] = [...own.map((e) => ({ ...e, reference: qualify(e.reference) })), ...borrowed];
    const unverified = verifiedProblem(kind, content, evidence);
    if (unverified) return fail(400, unverified);
    const issueId = linkedIssue(kind, content);
    if (issueId) {
      const i = this.#one("SELECT * FROM records WHERE id = ?", issueId);
      const usable = i && i.kind === "issue" && i.project_id === c.project_id && !i.target_id &&
        ((i.status === "approved" && this.#recordReadable(userId, i)) || (i.status === "proposed" && i.conversation_id === conversationId));
      if (!usable) return fail(400, "issue must be an approved issue you can read, or an issue proposed in this conversation");
    }
    let base: number | null = null;
    if (p.updates) {
      const t = this.#one("SELECT * FROM records WHERE id = ?", p.updates);
      if (!t || t.project_id !== c.project_id || t.target_id || t.status !== "approved" || !this.#recordReadable(userId, t)) return fail(404, "the record to update was not found");
      if (t.kind !== kind) return fail(400, `the record to update is a ${t.kind}, not a ${kind}`);
      const baseline = this.#baselineProblem(kind, JSON.parse(String(t.content)) as AnyContent, content);
      if (baseline) return fail(400, baseline);
      base = Number(t.revision);
    }
    if ((this.#one<{ n: number }>("SELECT COUNT(*) AS n FROM records WHERE conversation_id = ? AND status = 'proposed'", conversationId)?.n ?? 0) >= 20) return fail(409, "this conversation has 20 open proposals; decide some first");
    const now = Date.now(), json = JSON.stringify(content), col = recordColumns(kind, content);
    this.#sql(`INSERT INTO records (id, project_id, kind, status, conversation_id, proposed_by, proposed_at, run_id, method, contact_date, recorded_date, state, due_date, search_text, content, proposed_content,
      evidence, target_id, base_revision, change_note, updated_at) VALUES (?, ?, ?, 'proposed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, recordId, c.project_id, kind, conversationId, userId, now, p.runId,
      col.method, col.date, col.recordedDate, col.state, col.dueDate, col.text, json, json, JSON.stringify(evidence), p.updates ?? null, base, p.updates ? (p.change ?? "").slice(0, 600) || null : null, now);
    this.#audit(userId, "record.proposed", c.project_id, recordId, { kind, conversationId, runId: p.runId, evidence: [...new Set(evidence.map((e) => e.versionId))],
      borrowedFrom: [...new Set(borrowed.map((e) => e.record))], updates: p.updates ?? null });
    const asOf = this.#asOf(), dateIssues = futureActualDates(kind, content, asOf);
    const similar = p.updates ? [] : this.#similar(userId, c.project_id, kind, recordTitle(kind, content), recordId);
    // Titles of similar records are given to Think: recorded against the conversation like any record read (closure F1 coverage).
    if (similar.length) this.#audit(userId, "record.agent_read", c.project_id, conversationId, { records: similar.map((x) => x.id), similar: true });
    return { ok: true as const, recordId, dateIssues, asOf, sources: this.#recordSources(evidence), similar };
  }
  /** The proposals and records of one conversation, for its owner (the conversation card). */
  async conversationRecords(userId: string, conversationId: string) {
    const c = this.#one<{ user_id: string; project_id: string }>("SELECT user_id, project_id FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== userId || !this.#member(c.project_id, userId)) return NOT_FOUND;
    const rows = this.#sql("SELECT * FROM records WHERE conversation_id = ? ORDER BY proposed_at", conversationId);
    return { ok: true as const, records: rows.map((r) => this.#recordView(r, true, userId)) };
  }
  /**
   * The owner's decision on a proposal: approve (optionally with edited content, a narrower access scope, the sites it concerns, or
   * blinding) or reject. A record citing a personal source (a task upload) is never promoted silently: the CRA must acknowledge that
   * other members cannot open that source and choose the scope. The access scope may never be wider than the sources (and borrowed
   * records) allow; blinding is inherited. Site associations are validated project sites; they do not change access. An update keeps its
   * record's access scope and blinding, applies only to the revision it was proposed against, and keeps every approved content as a revision.
   */
  async decideRecord(actor: string, recordId: string, d: { action: "approve" | "reject"; content?: unknown; scope?: "project" | "site"; siteId?: string | null;
    siteIds?: string[]; blinded?: boolean; note?: string; acknowledgePrivateSources?: boolean; owner?: OwnerChoice; issue?: string | null; tracks?: { record: string; item: number }[] }) {
    return this.ctx.storage.transactionSync(() => {
      const r = this.#one("SELECT * FROM records WHERE id = ?", recordId);
      if (!r || r.proposed_by !== actor) return NOT_FOUND;
      const kind = String(r.kind);
      const c = this.#one<{ user_id: string; status: string }>("SELECT user_id, status FROM conversations WHERE id = ?", r.conversation_id as string);
      const member = this.#member(r.project_id as string, actor);
      if (!c || c.user_id !== actor || !member) return NOT_FOUND;
      if (r.status !== "proposed") return fail(409, `already ${r.status}`);
      const note = typeof d.note === "string" ? d.note.slice(0, 1000) : null;
      if (d.action === "reject") {
        this.#sql("UPDATE records SET status = 'rejected', decided_by = ?, decided_at = ?, decision_note = ?, updated_at = ? WHERE id = ?", actor, Date.now(), note, Date.now(), recordId);
        this.#audit(actor, "record.rejected", r.project_id as string, recordId, { kind, note, updates: r.target_id ?? null });
        return { ok: true as const, status: "rejected" };
      }
      if (!projectAllows(member.role, "record.approve")) return DENIED;
      if (c.status !== "open") return fail(409, "the conversation is locked");
      let evidence = JSON.parse(String(r.evidence)) as StoredEvidence[];
      let content = JSON.parse(String(r.content)) as AnyContent;
      if (d.content !== undefined) {
        const parsed = parseRecord(kind, d.content);
        if (!parsed.ok) return fail(400, parsed.error);
        const known = new Set(evidence.map((e) => e.reference));
        if (recordRefs(kind, parsed.content).some((x) => !known.has(x))) return fail(400, "edited items may cite only the proposal's evidence");
        const unverified = verifiedProblem(kind, parsed.content, evidence);
        if (unverified) return fail(400, unverified);
        content = parsed.content;
      }
      // Citation cleanup: the record keeps only the evidence its final content cites, but AUTHORIZATION (scope, blinding, private sources)
      // follows everything the proposal was built from, so removing a citation never widens who may read content derived from it.
      const asOf = this.#asOf(), future = futureActualDates(kind, content, asOf);
      if (future.length) return fail(400, `an actual date cannot be later than the as-of date ${asOf} (${future.join(", ")}): correct the date or reject the proposal`);
      const proposed = evidence;
      const cited = new Set(recordRefs(kind, content));
      evidence = evidence.filter((e) => cited.has(e.reference));
      const evidenceJson = JSON.stringify(evidence);
      // The CRA's link overrides: undefined keeps the proposal's, null (issue) or [] (tracks) removes, a value replaces.
      if (kind === "action" || kind === "decision") { if (d.issue !== undefined) content = { ...(content as OperationalContent), issue: d.issue } as AnyContent; }
      else if (d.issue) return fail(400, "only actions and decisions link to an issue");
      if (kind !== "contact_log" && d.tracks !== undefined) content = { ...(content as OperationalContent), tracks: d.tracks.slice(0, 10).map((t) => ({ record: t.record, item: t.item })) };
      for (const e of proposed) if (!this.#canRead(actor, e.versionId)) return fail(409, "a cited source is no longer readable by you");
      for (const rid of new Set(proposed.map((e) => e.record).filter((x): x is string => !!x))) {
        const b = this.#one("SELECT * FROM records WHERE id = ?", rid);
        if (!b || b.status !== "approved" || !this.#recordReadable(actor, b)) return fail(409, "a record this proposal relies on is no longer approved or readable by you");
      }
      const target = r.target_id ? this.#one("SELECT * FROM records WHERE id = ?", String(r.target_id)) : null;
      if (r.target_id) {
        if (!target || target.status !== "approved" || !this.#recordReadable(actor, target)) return fail(409, "the record to update is no longer available to you");
        if (Number(target.revision) !== Number(r.base_revision)) return fail(409, "the record has changed since this update was proposed (for example its owner was changed): ask Mira to propose the update again");
        const baseline = this.#baselineProblem(kind, JSON.parse(String(target.content)) as AnyContent, content);
        if (baseline) return fail(400, baseline);
      }
      const sources = this.#recordSources(proposed);
      const personal = sources.filter((s) => s.visibility === "personal");
      if (personal.length && d.acknowledgePrivateSources !== true) {
        return { ok: false as const, status: 409 as const, error: "private sources", privateSources: personal.map((s) => ({ versionId: s.versionId, name: s.name })),
          detail: "This record cites a source only you can open (a task upload). Other members will see the record but not that source. Confirm with acknowledgePrivateSources, or register the note as a project or site document and propose again." };
      }
      const constraint = this.#accessConstraint(sources), suggested = this.#suggestedScope(sources);
      const siteRestricted = !!this.#project(String(r.project_id))?.restrict_by_site;
      // An update keeps its record's access scope: the new evidence must allow it.
      const want = target ? { scope: target.scope as "project" | "site", siteId: (target.site_id as string | null) ?? null } : { scope: d.scope, siteId: d.siteId ?? null };
      let scope: DocScope;
      if (want.scope === "site") {
        const site = this.#one<{ project_id: string }>("SELECT project_id FROM sites WHERE id = ?", want.siteId ?? "");
        if (!site || site.project_id !== r.project_id) return fail(400, "unknown site");
        if (constraint?.kind === "site" && constraint.siteId !== want.siteId) return fail(400, target ? "the new evidence belongs to another site than the record" : "the sources belong to another site");
        if (!constraint && siteRestricted) return fail(400, target ? "the new evidence spans several sites: propose separate site records" : "the sources span several sites: propose a separate record per site");
        scope = { kind: "site", siteId: want.siteId! };
      } else if (want.scope === "project") {
        if (constraint?.kind === "site") return fail(400, target ? "the new evidence is site-restricted and the record is project-wide: propose a separate site record" : "the sources are site-restricted: the record stays at that site");
        if (!constraint) return fail(400, target ? "the new evidence spans several sites and the record is project-wide: propose separate site records" : "the sources span several sites: propose a separate record per site");
        scope = { kind: "project" };
      } else if (suggested) scope = suggested;
      else return fail(400, "choose who may read the record (project or one site)");
      let blinded = sources.some((s) => s.blinded) || d.blinded === true;
      if (target) {
        if (blinded && !target.blinded) return fail(400, "blinded evidence cannot be added to an unblinded record: propose a separate blinded record");
        blinded = !!target.blinded;
      }
      if (!scopeReadable(member, { restrictBySite: !!this.#project(r.project_id as string)?.restrict_by_site }, actor, scope, blinded)) return fail(400, "you could not read a record with this scope");
      const issueId = linkedIssue(kind, content);
      if (issueId) {
        const i = this.#one("SELECT * FROM records WHERE id = ?", issueId);
        if (!i || i.kind !== "issue" || i.project_id !== r.project_id || i.target_id || !this.#recordReadable(actor, i)) return fail(409, "the linked issue is not available: remove or replace the link");
        if (i.status !== "approved") return fail(409, i.status === "proposed" ? "approve the linked issue first, or remove or replace the link" : "the linked issue was rejected: remove or replace the link");
      }
      // Contact Log item links: the log must be approved and readable, the item still the one the link was made for.
      const tracked: { record: string; item: number; digest: string }[] = [];
      for (const t of trackedItems(kind, content)) {
        const log = this.#one("SELECT * FROM records WHERE id = ?", t.record);
        if (!log || log.kind !== "contact_log" || log.project_id !== r.project_id || log.target_id || !this.#recordReadable(actor, log)) return fail(409, "a linked Contact Log is not available: remove or replace the link");
        if (log.status !== "approved") return fail(409, log.status === "proposed" ? "approve the linked Contact Log first, or remove the link" : "the linked Contact Log was rejected: remove the link");
        const item = (JSON.parse(String(log.content)) as ContactLogContent).items[t.item];
        if (!item || !TRACKABLE_ITEMS.has(item.type)) return fail(409, `item ${t.item} of the linked Contact Log is not a follow-up action, unresolved item or decision: link it again or remove the link`);
        const digest = itemDigest(item.text);
        if (t.digest && t.digest !== digest) return fail(409, "the linked Contact Log item was edited before approval: link it again or remove the link");
        if (!tracked.some((x) => x.record === t.record && x.item === t.item)) tracked.push({ record: t.record, item: t.item, digest });
      }
      if (kind !== "contact_log") content = { ...(content as OperationalContent), tracks: tracked };
      // Ownership: only through the CRA's choice (d.owner); an update keeps the record's current owner link unless the CRA changes it.
      if (ownable(kind)) {
        const { ownerMember: _m, ownerExternal: _e, ...rest } = content as OperationalContent & { ownerMember?: string | null; ownerExternal?: boolean };
        const prev = target ? JSON.parse(String(target.content)) as { ownerMember?: string | null; ownerExternal?: boolean } : {};
        const own: OwnerChoice = d.owner ?? { member: prev.ownerMember ?? null, external: !!prev.ownerExternal };
        const problem = this.#ownerProblem(String(r.project_id), kind, rest as AnyContent, own, scope, blinded);
        if (problem) return fail(400, problem);
        content = { ...rest, ...(own.member ? { ownerMember: own.member } : {}), ...(own.external ? { ownerExternal: true } : {}) } as AnyContent;
      }
      const recordKey = String((target ?? r).id);
      const existing = target ? this.#sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", recordKey).map((x) => x.site_id) : [];
      // Without an explicit choice only the preselected sites are associated, never the incidental candidates.
      const siteIds = [...new Set(d.siteIds ?? [...existing, ...this.#suggestedSites(r.project_id as string, content, sources).selected])].slice(0, 200);
      for (const s of siteIds) if (this.#one<{ project_id: string }>("SELECT project_id FROM sites WHERE id = ?", s)?.project_id !== r.project_id) return fail(400, "unknown site");
      if (scope.kind === "site" && !siteIds.includes(scope.siteId)) siteIds.push(scope.siteId);
      const now = Date.now(), json = JSON.stringify(content), col = recordColumns(kind, content);
      const revision = target ? Number(target.revision) + 1 : 1;
      if (target) {
        this.#sql(`UPDATE records SET method = ?, contact_date = ?, recorded_date = ?, state = ?, due_date = ?, owner_member = ?, search_text = ?, content = ?, evidence = ?, revision = ?, updated_at = ? WHERE id = ?`,
          col.method, col.date, col.recordedDate, col.state, col.dueDate, col.owner, col.text, json, evidenceJson, revision, now, recordKey);
        this.#sql("UPDATE records SET status = 'applied', content = ?, evidence = ?, decided_by = ?, decided_at = ?, decision_note = ?, updated_at = ? WHERE id = ?", json, evidenceJson, actor, now, note, now, recordId);
      } else {
        this.#sql(`UPDATE records SET status = 'approved', scope = ?, site_id = ?, blinded = ?, method = ?, contact_date = ?, recorded_date = ?, state = ?, due_date = ?, owner_member = ?, search_text = ?, content = ?,
          evidence = ?, decided_by = ?, decided_at = ?, decision_note = ?, revision = 1, updated_at = ? WHERE id = ?`, scope.kind, scope.kind === "site" ? scope.siteId : null, blinded ? 1 : 0, col.method,
          col.date, col.recordedDate, col.state, col.dueDate, col.owner, col.text, json, evidenceJson, actor, now, note, now, recordId);
      }
      this.#sql("INSERT INTO record_revisions (record_id, revision, content, evidence, decided_by, decided_at, change_note, proposal_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        recordKey, revision, json, evidenceJson, actor, now, (r.change_note as string | null) ?? null, recordId);
      this.#sql("DELETE FROM record_sites WHERE record_id = ?", recordKey);
      for (const s of siteIds) this.#sql("INSERT OR IGNORE INTO record_sites (record_id, site_id) VALUES (?, ?)", recordKey, s);
      this.#indexRecord(recordKey, kind, content, evidence);
      this.#audit(actor, target ? "record.updated" : "record.approved", r.project_id as string, recordKey, { kind, proposal: recordId, revision, scope: scope.kind, siteId: scope.kind === "site" ? scope.siteId : null,
        sites: siteIds, blinded, state: col.state, edited: json !== r.proposed_content, privateSourcesAcknowledged: personal.map((s) => s.versionId), note });
      return { ok: true as const, status: "approved", recordId: recordKey, revision, scope: scope.kind, siteId: scope.kind === "site" ? scope.siteId : null, sites: siteIds, blinded };
    });
  }
  /**
   * The as-of date for actual-date checks and overdue counts: today (Korea), or MIRA_SYNTHETIC_AS_OF (YYYY-MM-DD) in the trusted
   * company-test environment only, for synthetic scenarios dated ahead of the calendar.
   */
  #asOf() {
    const e = this.env as unknown as { MIRA_ENV?: string; MIRA_ENV_INDICATOR?: string; MIRA_SYNTHETIC_AS_OF?: string };
    return e.MIRA_ENV === "company-test" && e.MIRA_ENV_INDICATOR === "TEST" && /^\d{4}-\d{2}-\d{2}$/.test(e.MIRA_SYNTHETIC_AS_OF ?? "") ? e.MIRA_SYNTHETIC_AS_OF! : seoulDate(Date.now());
  }
  /** The derived indexes of an approved record (links, Contact Log items, Timeline dates), rebuilt from its content in the same transaction. */
  #indexRecord(recordKey: string, kind: string, content: AnyContent, evidence: StoredEvidence[]) {
    this.#sql("DELETE FROM record_links WHERE record_id = ?", recordKey);
    const issueId = linkedIssue(kind, content);
    if (issueId) this.#sql("INSERT OR IGNORE INTO record_links (record_id, linked_id, relation) VALUES (?, ?, 'issue')", recordKey, issueId);
    for (const src of new Set(evidence.map((e) => e.record).filter((x): x is string => !!x && x !== recordKey))) {
      this.#sql("INSERT OR IGNORE INTO record_links (record_id, linked_id, relation) VALUES (?, ?, 'source')", recordKey, src);
    }
    this.#sql("DELETE FROM record_items WHERE record_id = ?", recordKey);
    for (const t of trackedItems(kind, content)) this.#sql("INSERT OR IGNORE INTO record_items (record_id, log_id, item) VALUES (?, ?, ?)", recordKey, t.record, t.item);
    this.#sql("DELETE FROM record_dates WHERE record_id = ?", recordKey);
    for (const x of recordDates(kind, content)) this.#sql("INSERT OR IGNORE INTO record_dates (record_id, date_kind, date) VALUES (?, ?, ?)", recordKey, x.kind, x.date);
  }
  /** A milestone's original planned date is its baseline: an update may set it once, never change it (a new plan is revisedPlannedDate). */
  #baselineProblem(kind: string, before: AnyContent, after: AnyContent) {
    if (kind !== "milestone") return null;
    const was = (before as MilestoneContent).plannedDate ?? null, now = (after as MilestoneContent).plannedDate ?? null;
    return was && now !== was ? `the original planned date (${was}) is the baseline and is kept: put the new plan in revisedPlannedDate` : null;
  }
  /** A CRA's owner link: an active project member who could read the record, or an external person; never on a Mira-proposed action. */
  #ownerProblem(projectId: string, kind: string, content: AnyContent, own: OwnerChoice, scope: DocScope, blinded: boolean) {
    if (!own.member && !own.external) return null;
    if (own.member && own.external) return "an owner is either a project member or external, not both";
    if (kind === "action" && (content as { assignment?: string }).assignment === "proposed") return "a Mira-proposed action has no owner: mark it assigned (with the owner as stated) before linking an owner";
    if (!own.member) return null;
    const m = this.#member(projectId, own.member);
    if (!m) return "the owner must be a member of this project";
    if (!scopeReadable(m, { restrictBySite: !!this.#project(projectId)?.restrict_by_site }, own.member, scope, blinded)) return "that member could not read this record (site or blinding): choose another owner";
    return null;
  }
  /**
   * The CRA links, changes or removes a record's owner (a new revision; the stated owner wording is kept). A pending update proposed
   * against the previous revision then no longer applies (409), as for any other change.
   */
  async assignRecord(actor: string, recordId: string, a: OwnerChoice & { revision: number }) {
    return this.ctx.storage.transactionSync(() => {
      const r = this.#one("SELECT * FROM records WHERE id = ?", recordId);
      if (!r || r.status !== "approved" || r.target_id || !this.#recordReadable(actor, r)) return NOT_FOUND;
      const kind = String(r.kind);
      if (!ownable(kind)) return fail(400, "only issues, actions and milestones have owners");
      const member = this.#member(String(r.project_id), actor);
      if (!member || !projectAllows(member.role, "record.approve")) return DENIED;
      if (Number(r.revision) !== a.revision) return fail(409, "the record has changed: reload it and choose again");
      const content = JSON.parse(String(r.content)) as OperationalContent & { ownerMember?: string | null; ownerExternal?: boolean };
      const before = { member: content.ownerMember ?? null, external: !!content.ownerExternal };
      if (before.member === a.member && before.external === a.external) return { ok: true as const, revision: Number(r.revision), unchanged: true };
      const scope: DocScope = r.scope === "site" ? { kind: "site", siteId: String(r.site_id) } : { kind: "project" };
      const { ownerMember: _m, ownerExternal: _e, ...rest } = content;
      const problem = this.#ownerProblem(String(r.project_id), kind, rest as AnyContent, a, scope, !!r.blinded);
      if (problem) return fail(400, problem);
      const next = { ...rest, ...(a.member ? { ownerMember: a.member } : {}), ...(a.external ? { ownerExternal: true } : {}) } as AnyContent;
      const label = (o: OwnerChoice) => o.member ? this.#one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", o.member)?.name ?? "구성원" : o.external ? "외부 담당자" : "연결 없음";
      const now = Date.now(), json = JSON.stringify(next), revision = Number(r.revision) + 1, change = `담당자 연결 변경: ${label(before)} → ${label(a)}`;
      this.#sql("UPDATE records SET content = ?, owner_member = ?, revision = ?, updated_at = ? WHERE id = ?", json, a.member, revision, now, recordId);
      this.#sql("INSERT INTO record_revisions (record_id, revision, content, evidence, decided_by, decided_at, change_note, proposal_id) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)",
        recordId, revision, json, String(r.evidence), actor, now, change);
      this.#audit(actor, "record.owner_changed", String(r.project_id), recordId, { kind, revision, from: before, to: { member: a.member, external: a.external } });
      return { ok: true as const, revision };
    });
  }
  /**
   * The reader's authorization and the shared filters, as SQL over `records r` (approved, current records only). Every list, count and
   * Timeline query goes through it, so a site-limited or blinded reader never counts what they could not open.
   */
  #recordWhere(actor: string, projectId: string, f: RecordFilter) {
    const project = this.#project(projectId);
    const member = project ? this.#member(projectId, actor) : null;
    if (!project || !member || !projectAllows(member.role, "doc.read")) return null;
    const where = ["r.project_id = ?", "r.target_id IS NULL"], args: SqlStorageValue[] = [projectId];
    const status = f.status ?? "approved";
    where.push("r.status = ?"); args.push(status);
    if (status !== "approved") { where.push("r.proposed_by = ?"); args.push(actor); }
    else {
      if (!member.unblinded) where.push("r.blinded = 0");
      if (project.restrict_by_site && SITE_LIMITED.includes(member.role)) {
        where.push(`(r.scope = 'project' OR r.site_id IN (${member.sites.map(() => "?").join(",") || "NULL"}))`); args.push(...member.sites);
      }
    }
    if (f.kinds?.length) { where.push(`r.kind IN (${f.kinds.map(() => "?").join(",")})`); args.push(...f.kinds); }
    if (f.states?.length) { where.push(`r.state IN (${f.states.map(() => "?").join(",")})`); args.push(...f.states); }
    if (f.open) { where.push(`(r.state IS NULL OR r.state NOT IN (${INACTIVE_STATES.map(() => "?").join(",")}))`); args.push(...INACTIVE_STATES); }
    if (f.dueBefore) { where.push("r.due_date IS NOT NULL AND r.due_date <= ?"); args.push(f.dueBefore); }
    if (f.owner) { where.push("r.owner_member = ?"); args.push(f.owner); }
    if (f.categories?.length) { where.push(`EXISTS (SELECT 1 FROM json_each(r.content, '$.categories') j WHERE j.value IN (${f.categories.map(() => "?").join(",")}))`); args.push(...f.categories); }
    if (f.siteIds?.length) {
      const any = `EXISTS (SELECT 1 FROM record_sites x WHERE x.record_id = r.id AND x.site_id IN (${f.siteIds.map(() => "?").join(",")}))`;
      where.push(f.includeStudy ? `(${any} OR NOT EXISTS (SELECT 1 FROM record_sites y WHERE y.record_id = r.id))` : any); args.push(...f.siteIds);
    }
    return { where, args, project, member };
  }
  /**
   * The one record query: project, then the reader's authorization IN SQL (record access scope against the reader's site assignments,
   * blinding), then the filters (kinds, states, associated sites, sort-date range, due date, methods, proposer or approver, words), newest
   * first, with a cursor. Approved records are shared; proposed and rejected ones are listed only for their own proposer. Update proposals
   * are never listed as records.
   */
  #queryRecords(actor: string, projectId: string, f: RecordFilter) {
    const w = this.#recordWhere(actor, projectId, f);
    if (!w) return null;
    const { where, args } = w;
    if (f.from) { where.push("r.contact_date >= ?"); args.push(f.from); }
    if (f.to) { where.push("r.contact_date <= ?"); args.push(f.to); }
    if (f.methods?.length) { where.push(`r.method IN (${f.methods.map(() => "?").join(",")})`); args.push(...f.methods); }
    if (f.by) { where.push("(r.proposed_by = ? OR r.decided_by = ?)"); args.push(f.by, f.by); }
    for (const t of (f.query ?? "").toLowerCase().split(/\s+/).filter((x) => x.length > 1).slice(0, 8)) { where.push("instr(r.search_text, ?) > 0"); args.push(t); }
    if (f.cursor) { where.push("(COALESCE(r.contact_date, ''), r.id) < (?, ?)"); args.push(f.cursor.date, f.cursor.id); }
    const limit = Math.max(1, Math.min(f.limit ?? 50, 100));
    const rows = this.#sql(`SELECT r.* FROM records r WHERE ${where.join(" AND ")} ORDER BY COALESCE(r.contact_date, '') DESC, r.id DESC LIMIT ?`, ...args, limit + 1);
    const page = rows.slice(0, limit), last = page.at(-1);
    return { rows: page, next: rows.length > limit && last ? { date: String(last.contact_date ?? ""), id: String(last.id) } : null };
  }
  /** A project list of records (Communications, Issues and Actions; project-wide or per site): one filtered, authorized page. */
  async listRecords(actor: string, projectId: string, f: RecordFilter = {}) {
    const q = this.#queryRecords(actor, projectId, { ...f, kinds: f.kinds?.length ? f.kinds : ["contact_log"] });
    if (!q) return NOT_FOUND;
    return { ok: true as const, records: q.rows.map((r) => this.#recordView(r, false, actor)), next: q.next };
  }
  /**
   * The Project Workbook's data (deterministic export, 2026-12-11; complete-or-refused since the 2026-12-12 review): the approved records,
   * visits and Q&A threads the exporting user may read, through the same readers as the screens (#queryRecords, monitoringOverview, listQa),
   * so site access and blinding apply unchanged. Only the requested datasets are read (one CSV sheet reads only its own); optional site and
   * date filters narrow it. An export is never truncated: when a dataset exceeds its bound (records 5000, Q&A 2000) the request is refused
   * with 413 and how to narrow it. The caller records the export (recordExport) only after the file is built.
   */
  async projectExportData(actor: string, projectId: string, f: { datasets: ExportDataset[]; siteIds?: string[]; from?: string | null; to?: string | null }) {
    const project = this.#project(projectId);
    const me = this.#one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", actor);
    if (!project || !me) return NOT_FOUND;
    const want = new Set(f.datasets);
    const tooLarge = (what: string, limit: number) => ({ ok: false as const, status: 413 as const,
      error: `${what}이(가) ${limit.toLocaleString("en-US")}건을 넘어 한 번에 내보낼 수 없습니다. 기간이나 기관을 나눠 내보내세요.`, reason: "export_too_large" });
    const rows: Row[] = [];
    for (const kind of ["contact_log", "issue", "action", "decision", "milestone"] as const) {
      if (!want.has(kind)) continue;
      let cursor: { date: string; id: string } | undefined;
      do {
        const q = this.#queryRecords(actor, projectId, { kinds: [kind], status: "approved", limit: 100, cursor, siteIds: f.siteIds?.length ? f.siteIds : undefined,
          includeStudy: !!f.siteIds?.length, from: f.from ?? undefined, to: f.to ?? undefined });
        if (!q) return NOT_FOUND;
        rows.push(...q.rows);
        if (rows.length > EXPORT_RECORD_LIMIT) return tooLarge("승인된 기록", EXPORT_RECORD_LIMIT);
        cursor = q.next ?? undefined;
      } while (cursor);
    }
    const records = rows.map((r) => this.#exportRecord(r));
    let visits: Extract<Awaited<ReturnType<OrganizationStore["monitoringOverview"]>>, { ok: true }>["visits"] = [];
    if (want.has("visits")) {
      const mon = await this.monitoringOverview(actor, projectId, { siteIds: f.siteIds, from: f.from ?? null, to: f.to ?? null });
      if (!mon.ok) return mon;
      if (mon.truncated) return tooLarge("방문", mon.visits.length);
      visits = mon.visits;
    }
    const who = (u: unknown) => { const m = u ? this.#one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", String(u)) : null; return m ? m.name ?? m.email : null; };
    const qa = [];
    if (want.has("qa")) {
      let qaCursor: { at: number; id: string } | null = null;
      do {
        const r = await this.listQa(actor, projectId, { view: "all", limit: 100, cursor: qaCursor, siteIds: f.siteIds?.length ? f.siteIds : undefined });
        if (!r.ok) return r;
        for (const t of r.threads) {
          const row = this.#one("SELECT * FROM qa_threads WHERE id = ?", t.id)!;
          const day = (row.question_date as string | null) ?? null;
          if ((f.from || f.to) && !inRange(day ?? seoulDate(t.createdAt), f.from, f.to)) continue;
          const post = row.confirmed_post_id ? this.#one("SELECT * FROM qa_posts WHERE id = ?", String(row.confirmed_post_id)) : undefined;
          qa.push({ id: t.id, title: t.title, question: String(row.question), status: t.status, sites: t.sites, category: t.category, createdAt: t.createdAt, questionDate: day,
            questioner: (row.questioner as string | null) ?? who(row.created_by), answer: post ? String(post.body) : null,
            answerer: post ? ((post.on_behalf as string | null) ?? who(post.author_id)) : null, answeredAt: post ? Number(post.created_at) : null,
            confirmation: t.confirmation, authority: t.authority, visibility: t.visibility, applicability: t.applicability });
        }
        if (qa.length > EXPORT_QA_LIMIT) return tooLarge("Q&A", EXPORT_QA_LIMIT);
        qaCursor = r.next;
      } while (qaCursor);
    }
    return { ok: true as const, data: { project: { name: project.name, protocol: project.protocol }, asOf: this.#asOf(), exportedBy: me.name ?? me.email, exportedAt: Date.now(),
      records, visits, qa, filters: { siteIds: f.siteIds ?? [], sites: (f.siteIds ?? []).map((id) => this.#siteLabel(id)), from: f.from ?? null, to: f.to ?? null } } };
  }
  /** The audit of a delivered export (project.export), recorded by the route after the file was built. */
  async recordExport(actor: string, projectId: string, detail: Record<string, unknown>) {
    if (!this.#member(projectId, actor)) return NOT_FOUND;
    this.#audit(actor, "project.export", projectId, null, detail);
    return { ok: true as const };
  }
  /** The fields of an approved record the workbook uses (no evidence, sources or links: the export is a log, not a proof). */
  #exportRecord(r: Row) {
    const content = JSON.parse(String(r.content)) as Record<string, unknown>;
    const m = (u: unknown) => (u ? this.#one<{ name: string | null; email: string }>("SELECT name, email FROM members WHERE user_id = ?", String(u)) : null);
    const owner = m(content.ownerMember), by = m(r.decided_by);
    return { id: String(r.id), kind: String(r.kind), state: (r.state as string | null) ?? null, revision: Number(r.revision ?? 1), content,
      sites: this.#sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", String(r.id)).map((x) => ({ id: x.site_id, label: this.#siteLabel(x.site_id) })),
      approvedBy: by ? by.name ?? by.email : null, decidedAt: (r.decided_at as number | null) ?? null, ownerName: owner ? owner.name ?? owner.email : null };
  }
  /**
   * Think's discovery of approved records in the user's project, from any conversation (owner decision 2026-12-11: approved records are
   * shared project knowledge). Under the conversation's own authorization; structured filters plus words; only approved records the user
   * may read; at most 10 per call; audited.
   */
  async agentRecords(userId: string, conversationId: string, q: { query?: string; sites?: string[]; from?: string; to?: string; methods?: string[]; kinds?: string[]; states?: string[];
    open?: boolean; dueBefore?: string; limit?: number }) {
    const c = this.#one<{ project_id: string; user_id: string; status: string }>("SELECT project_id, user_id, status FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== userId || c.status !== "open") return fail(404, "conversation is not open for this user");
    const all = this.#sql<{ id: string; site_number: string; institution_name: string }>("SELECT id, site_number, institution_name FROM sites WHERE project_id = ?", c.project_id);
    const siteIds = (q.sites ?? []).flatMap((n) => { const x = n.toLowerCase().trim(); return all.filter((s) => s.site_number.toLowerCase() === x || s.institution_name.toLowerCase().includes(x)).map((s) => s.id); });
    if (q.sites?.length && !siteIds.length) return { ok: true as const, records: [], total: 0, note: "No project site matches those names." };
    const r = this.#queryRecords(userId, c.project_id, { query: q.query, siteIds, from: isoDate(q.from) ?? undefined, to: isoDate(q.to) ?? undefined, methods: q.methods,
      kinds: q.kinds, states: q.states, open: q.open, dueBefore: isoDate(q.dueBefore) ?? undefined, limit: Math.min(q.limit ?? 10, 10) });
    if (!r) return NOT_FOUND;
    const picked = r.rows.map((x) => this.#recordView(x, false, userId));
    this.#audit(userId, "record.agent_read", c.project_id, conversationId, { records: picked.map((p) => p.id), query: q.query ?? null, sites: siteIds, kinds: q.kinds ?? null });
    return { ok: true as const, records: picked, more: !!r.next };
  }
  /** Every approved revision of a record (oldest first), for a reader who may see the record. */
  async recordHistory(actor: string, recordId: string) {
    const r = this.#one("SELECT * FROM records WHERE id = ?", recordId);
    if (!r || r.status !== "approved" || !this.#recordReadable(actor, r)) return NOT_FOUND;
    const name = (u: unknown) => this.#one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(u))?.name ?? null;
    return { ok: true as const, revisions: this.#sql("SELECT * FROM record_revisions WHERE record_id = ? ORDER BY revision", recordId).map((x) => ({ revision: Number(x.revision),
      content: JSON.parse(String(x.content)) as AnyContent, decidedBy: name(x.decided_by), decidedAt: Number(x.decided_at), change: (x.change_note as string | null) ?? null })) };
  }
  /** One approved record for a reader who may see it (a Timeline entry opens the authoritative record). */
  async getRecord(actor: string, recordId: string) {
    const r = this.#one("SELECT * FROM records WHERE id = ?", recordId);
    if (!r || r.status !== "approved" || r.target_id || !this.#recordReadable(actor, r)) return NOT_FOUND;
    return { ok: true as const, record: this.#recordView(r, false, actor) };
  }
  /** A Timeline entry's reference to its record: the identity and the few fields a timeline row shows, read from the record now (never copied). */
  #timelineRecord(r: Row) {
    const kind = String(r.kind), c = JSON.parse(String(r.content)) as Record<string, unknown>;
    const pick = (k: string) => (typeof c[k] === "string" ? c[k] as string : null);
    const owner = r.owner_member ? this.#one<{ name: string | null }>("SELECT name FROM members WHERE user_id = ?", String(r.owner_member))?.name ?? null : null;
    return { id: String(r.id), kind, title: recordTitle(kind, c as unknown as AnyContent), state: (r.state as string | null) ?? null, revision: Number(r.revision ?? 1),
      sites: this.#sql<{ site_id: string }>("SELECT site_id FROM record_sites WHERE record_id = ?", String(r.id)).map((x) => ({ id: x.site_id, label: this.#siteLabel(x.site_id) })),
      level: pick("level"), category: pick("category"), visitType: pick("visitType"), plannedDate: pick("plannedDate"), revisedPlannedDate: pick("revisedPlannedDate"),
      actualDate: pick("actualDate"), due: pick("due"), dueDate: pick("dueDate"), method: pick("method"), assignment: pick("assignment"), owner: pick("owner"),
      ownerMember: (r.owner_member as string | null) ?? null, ownerName: owner, ownerExternal: c.ownerExternal === true };
  }
  /**
   * The Timeline: dated facets of approved records (record_dates) and shared document events (a version registered; a formal review
   * approved), newest first or oldest first, one page per call with a cursor. Records go through #recordWhere (the reader's site and
   * blinding); document events cover project and site documents only (never personal uploads, unshared drafts or company knowledge) and
   * each is checked with #canRead. System timestamps are placed on the Korean calendar day. Owner and state filters select records only.
   */
  async timeline(actor: string, projectId: string, f: TimelineFilter) {
    const recordKinds = (f.types ?? []).filter((t) => t !== "document");
    const wantDocs = (!f.types?.length || f.types.includes("document")) && !f.owner && !f.states?.length;
    const wantRecords = !f.types?.length || recordKinds.length > 0;
    const w = this.#recordWhere(actor, projectId, { kinds: recordKinds, states: f.states, owner: f.owner, siteIds: f.siteIds, includeStudy: f.includeStudy });
    if (!w) return NOT_FOUND;
    const limit = Math.max(1, Math.min(f.limit ?? 50, 200)), desc = f.order !== "asc", cmp = desc ? "<" : ">", dir = desc ? "DESC" : "ASC";
    type Entry = { date: string; key: string; type: "record" | "document"; [k: string]: unknown };
    const out: Entry[] = [];
    // Each stream reads limit+1 rows; a truncated stream's last row read is its horizon. The page never extends past the earliest horizon,
    // so rows a stream did not read (or rows dropped as unreadable) can never be skipped by the next cursor (pre-release review, 2026-12-11).
    const order = (a: { date: string; key: string }, b: { date: string; key: string }) => (a.date === b.date ? (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) : a.date < b.date ? -1 : 1) * (desc ? -1 : 1);
    let horizon: { date: string; key: string } | null = null;
    const mark = (h: { date: string; key: string }) => { if (!horizon || order(h, horizon) < 0) horizon = h; };
    const range = (col: string, where: string[], args: SqlStorageValue[]) => {
      if (f.from) { where.push(`${col} >= ?`); args.push(f.from); }
      if (f.to) { where.push(`${col} <= ?`); args.push(f.to); }
    };
    if (wantRecords) {
      const where = [...w.where], args = [...w.args];
      range("d.date", where, args);
      if (f.cursor) { where.push(`(d.date, r.id || ':' || d.date_kind) ${cmp} (?, ?)`); args.push(f.cursor.date, f.cursor.key); }
      const rows = this.#sql(`SELECT r.*, d.date_kind AS tl_kind, d.date AS tl_date FROM record_dates d JOIN records r ON r.id = d.record_id WHERE ${where.join(" AND ")}
        ORDER BY d.date ${dir}, r.id || ':' || d.date_kind ${dir} LIMIT ?`, ...args, limit + 1);
      if (rows.length > limit) mark({ date: String(rows[limit - 1]!.tl_date), key: `${rows[limit - 1]!.id}:${rows[limit - 1]!.tl_kind}` });
      for (const r of rows.slice(0, limit)) out.push({ date: String(r.tl_date), key: `${r.id}:${r.tl_kind}`, type: "record", dateKind: String(r.tl_kind), record: this.#timelineRecord(r) });
    }
    if (wantDocs) {
      const docWhere = (alias: string) => {
        const where = [`${alias}.project_id = ?`, `${alias}.scope IN ('project', 'site')`], args: SqlStorageValue[] = [projectId];
        if (!w.member.unblinded) where.push(`${alias}.blinded = 0`);
        if (w.project.restrict_by_site && SITE_LIMITED.includes(w.member.role)) {
          where.push(`(${alias}.scope = 'project' OR ${alias}.site_id IN (${w.member.sites.map(() => "?").join(",") || "NULL"}))`); args.push(...w.member.sites);
        }
        if (f.siteIds?.length) {
          where.push(`(${alias}.site_id IN (${f.siteIds.map(() => "?").join(",")})${f.includeStudy ? ` OR ${alias}.scope = 'project'` : ""})`); args.push(...f.siteIds);
        }
        return { where, args };
      };
      const streams: [string, string, string][] = [
        ["registered", "v.created_at", `SELECT v.id AS vid, v.name, v.seq, v.created_at AS at, d.id AS doc_id, d.title, d.site_id, 'reg:' || v.id AS k FROM versions v JOIN documents d ON d.id = v.document_id`],
        ["reviewed", "q.decided_at", `SELECT v.id AS vid, v.name, v.seq, q.decided_at AS at, d.id AS doc_id, d.title, d.site_id, 'rev:' || q.id AS k FROM review_requests q JOIN versions v ON v.id = q.version_id JOIN documents d ON d.id = v.document_id`]
      ];
      for (const [event, at, select] of streams) {
        const { where, args } = docWhere("d");
        if (event === "reviewed") where.push("q.status = 'approved' AND q.decided_at IS NOT NULL");
        const day = `date(${at} / 1000 + 32400, 'unixepoch')`;
        range(day, where, args);
        if (f.cursor) { where.push(`(${day}, ${event === "reviewed" ? "'rev:' || q.id" : "'reg:' || v.id"}) ${cmp} (?, ?)`); args.push(f.cursor.date, f.cursor.key); }
        const rows = this.#sql(`${select} WHERE ${where.join(" AND ")} ORDER BY ${day} ${dir}, k ${dir} LIMIT ?`, ...args, limit + 1);
        if (rows.length > limit) mark({ date: seoulDate(Number(rows[limit - 1]!.at)), key: String(rows[limit - 1]!.k) });
        for (const x of rows.slice(0, limit)) {
          if (!this.#canRead(actor, String(x.vid))) continue;
          out.push({ date: seoulDate(Number(x.at)), key: String(x.k), type: "document", event, at: Number(x.at),
            document: { id: String(x.doc_id), title: String(x.title), versionId: String(x.vid), name: String(x.name), seq: Number(x.seq), site: x.site_id ? this.#siteLabel(String(x.site_id)) : null } });
        }
      }
    }
    out.sort(order);
    const h = horizon as { date: string; key: string } | null;
    const within = h ? out.filter((e) => order(e, h) <= 0) : out;
    const page = within.slice(0, limit), last = page.at(-1);
    const next = within.length > limit && last ? { date: last.date, key: last.key } : h ? { date: h.date, key: h.key } : null;
    return { ok: true as const, entries: page, next };
  }
  /**
   * The project overview: per site (and study level), the open issues, open actions and overdue actions and milestones the reader may see,
   * plus every milestone (planned, revised and actual dates) for the overview and the site comparison. `today` is the Korean calendar day.
   */
  async timelineSummary(actor: string, projectId: string, f: { siteIds?: string[] } = {}) {
    const today = this.#asOf();
    const w = this.#recordWhere(actor, projectId, { kinds: ["issue", "action", "milestone"], open: true });
    if (!w) return NOT_FOUND;
    const counts = this.#sql<{ site_id: string | null; kind: string; n: number; overdue: number }>(`SELECT x.site_id AS site_id, r.kind AS kind, COUNT(*) AS n,
      SUM(CASE WHEN r.due_date IS NOT NULL AND r.due_date < ? THEN 1 ELSE 0 END) AS overdue FROM records r LEFT JOIN record_sites x ON x.record_id = r.id
      WHERE ${w.where.join(" AND ")} GROUP BY x.site_id, r.kind`, today, ...w.args);
    const m = this.#recordWhere(actor, projectId, { kinds: ["milestone"], siteIds: f.siteIds, includeStudy: true })!;
    const milestones = this.#sql(`SELECT r.* FROM records r WHERE ${m.where.join(" AND ")} ORDER BY COALESCE(r.contact_date, '') ASC, r.id LIMIT 500`, ...m.args).map((r) => this.#timelineRecord(r));
    const sites = this.#sql<{ id: string; site_number: string; institution_name: string }>("SELECT id, site_number, institution_name FROM sites WHERE project_id = ? ORDER BY site_number", projectId)
      .map((x) => ({ id: x.id, label: `${x.site_number} ${x.institution_name}` }));
    return { ok: true as const, today, sites, counts: counts.map((x) => ({ siteId: x.site_id, kind: x.kind, open: Number(x.n), overdue: Number(x.overdue) })), milestones };
  }
  /** One record's cited evidence, for the excerpt route: the reader must see the record AND open the cited version now. */
  async recordEvidence(actor: string, recordId: string, reference: string) {
    const r = this.#one("SELECT * FROM records WHERE id = ?", recordId);
    if (!r) return NOT_FOUND;
    const visible = r.status === "approved" ? this.#recordReadable(actor, r) : r.proposed_by === actor;
    if (!visible) return NOT_FOUND;
    const e = (JSON.parse(String(r.evidence)) as StoredEvidence[]).find((x) => x.reference === reference);
    if (!e) return NOT_FOUND;
    return { ok: true as const, evidence: e, projectId: r.project_id as string };
  }
  #recordReadable(actor: string, r: Row) {
    const project = this.#project(r.project_id as string);
    const member = project ? this.#member(project.id, actor) : null;
    return !!project && scopeReadable(member, { restrictBySite: !!project.restrict_by_site }, actor, r.scope === "site" ? { kind: "site", siteId: String(r.site_id) } : { kind: "project" }, !!r.blinded);
  }

  async record(actor: string, action: string, projectId: string | null, target: string | null, detail?: unknown) { this.#audit(actor, action, projectId, target, detail); }
  async touchConversation(conversationId: string) { this.#sql("UPDATE conversations SET updated_at = ? WHERE id = ?", Date.now(), conversationId); }

  async listConversations(actor: string, projectId: string) {
    if (!this.#member(projectId, actor)) return NOT_FOUND;
    return { ok: true as const, conversations: this.#sql("SELECT id, title, status, status_reason, updated_at FROM conversations WHERE project_id = ? AND user_id = ? AND status != 'deleted' ORDER BY updated_at DESC", projectId, actor) };
  }

  /**
   * Basic lifecycle: open -> locked (revocation) -> deleted. Deletion removes the conversation from every product view and API at once.
   * The Think session content itself is retained by the platform until session purge exists (limitations: required before genuine
   * multi-user operational use); no product route can reach it.
   */
  async deleteConversation(actor: string, conversationId: string) {
    const c = this.#one<{ user_id: string; project_id: string; status: string }>("SELECT user_id, project_id, status FROM conversations WHERE id = ?", conversationId);
    if (!c || c.user_id !== actor || c.status === "deleted") return NOT_FOUND;
    this.#sql("UPDATE conversations SET status = 'deleted', status_reason = 'deleted by owner', updated_at = ? WHERE id = ?", Date.now(), conversationId);
    this.#audit(actor, "conversation.delete", c.project_id, conversationId);
    return { ok: true as const, caseId: this.#one<{ case_id: string }>("SELECT case_id FROM conversations WHERE id = ?", conversationId)!.case_id, projectId: c.project_id };
  }

  // ---- drafts: publication of a Writer output into the registry, review, sharing ----------------------------------------------------

  /** Idempotent by run. The draft starts personal to the conversation owner, inherits blinding, and is derived from the staged sources. */
  async publishDraft(actor: string, conversationId: string, d: { runId: string; documentId: string; versionId: string; title: string; name: string; sha256: string; size: number; key: string; derivedFrom: string[]; meta: unknown; execGen?: number }) {
    const existing = this.#one<{ id: string; document_id: string }>("SELECT id, document_id FROM versions WHERE run_id = ?", d.runId);
    if (existing) return { ok: true as const, documentId: existing.document_id, versionId: existing.id, existing: true };
    const access = await this.conversationAccess(actor, conversationId);
    if (!access.ok) return access;
    const allowed = new Set(access.sources.map((s) => s.versionId));
    if (!d.derivedFrom.length || d.derivedFrom.some((v) => !allowed.has(v))) return fail(400, "a draft derives only from its conversation's sources");
    const org = await this.info();
    if (!org || d.key !== `org/${org.id}/d/${d.documentId}/${d.versionId}/${d.name}`) return fail(400, "storage key does not match the registry identity");
    const scopes = d.derivedFrom.map((v) => this.#scopeOf(this.#one("SELECT d.scope, d.site_id, d.owner_user_id FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", v) as never));
    const narrow = promotionScope(scopes);
    const blinded = d.derivedFrom.some((v) => !!this.#one<{ blinded: number }>("SELECT d.blinded FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", v)?.blinded);
    // PF-03: first publication is decided on the execution authorization the run was admitted under (synchronously, with the write below):
    // a run whose approval was withdrawn after admission (exec_gen changed, even if later restored) is never published.
    if (d.execGen === undefined || d.execGen !== Number(this.#one<{ exec_gen: number }>("SELECT exec_gen FROM conversations WHERE id = ?", conversationId)?.exec_gen)) {
      return fail(409, "execution authorization was withdrawn after this run was approved");
    }
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, 'user', ?, ?, 'project', 'draft', ?, ?, ?, ?)",
        d.documentId, access.conversation.projectId, narrow?.kind === "site" ? narrow.siteId : null, actor, d.title.slice(0, 200), blinded ? 1 : 0, actor, Date.now());
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, derived_from, run_id, conversation_id, meta) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        d.versionId, d.documentId, d.name, d.sha256, d.size, d.key, actor, Date.now(), JSON.stringify(d.derivedFrom), d.runId, conversationId, JSON.stringify(d.meta));
    });
    this.#audit(actor, "draft.publish", access.conversation.projectId, d.documentId, { versionId: d.versionId, runId: d.runId, sha256: d.sha256 });
    return { ok: true as const, documentId: d.documentId, versionId: d.versionId, existing: false };
  }
  /**
   * The working document behind a draft version the actor can read: its generating run (null for an uploaded first version), conversation,
   * digest, name and, for an uploaded first version, the conversation source it copies (the case file a Judge or revision stages). Or null.
   */
  async draftOrigin(actor: string, versionId: string) {
    const r = this.#canRead(actor, versionId);
    if (!r || r.doc.kind !== "draft" || !r.version.conversation_id) return null;
    const meta = r.version.meta ? JSON.parse(String(r.version.meta)) as { origin?: string; uploadedFrom?: { versionId: string; name: string } } : {};
    return { runId: (r.version.run_id as string | null) ?? null, conversationId: r.version.conversation_id as string, sha256: r.version.sha256 as string,
      name: r.version.name as string, documentId: r.doc.id as string, ownerUserId: r.doc.owner_user_id as string | null,
      uploadedFrom: meta.origin === "uploaded" ? meta.uploadedFrom ?? null : null };
  }

  /** Records, before dispatch, which version of which working document a Judge or revision run concerns (idempotent by run). */
  async recordDocumentRun(actor: string, versionId: string, runId: string, role: "judge" | "revision", request: Record<string, unknown>) {
    const r = this.#canRead(actor, versionId);
    if (!r || r.doc.kind !== "draft" || r.doc.owner_user_id !== actor || !r.version.conversation_id) return NOT_FOUND;
    this.#sql("INSERT INTO document_runs (run_id, document_id, version_id, conversation_id, role, request, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(run_id) DO NOTHING",
      runId, r.doc.id as string, versionId, r.version.conversation_id as string, role, JSON.stringify(request ?? null).slice(0, 20000), actor, Date.now());
    return { ok: true as const };
  }

  /**
   * The user's control of one conversation source: exclude (or include again), required reading, and template selection (at most one per
   * conversation; selecting another replaces it). Excluding clears required and template. Applies to tasks started from now on; earlier
   * versions keep the sources they were made from. No approval step: the conversation owner decides.
   */
  async setSourceControl(actor: string, conversationId: string, versionId: string, x: { excluded?: boolean; required?: boolean; template?: boolean }) {
    const access = await this.conversationAccess(actor, conversationId);
    if (!access.ok) return access;
    const row = this.#one<{ version_id: string }>("SELECT version_id FROM conversation_sources WHERE conversation_id = ? AND version_id = ?", conversationId, versionId);
    if (!row) return NOT_FOUND;
    this.ctx.storage.transactionSync(() => {
      if (x.excluded !== undefined) this.#sql(`UPDATE conversation_sources SET excluded = ?${x.excluded ? ", required = 0, task_role = NULL" : ""} WHERE conversation_id = ? AND version_id = ?`, x.excluded ? 1 : 0, conversationId, versionId);
      if (x.required !== undefined) this.#sql("UPDATE conversation_sources SET required = ? WHERE conversation_id = ? AND version_id = ? AND excluded = 0", x.required ? 1 : 0, conversationId, versionId);
      if (x.template === true) {
        this.#sql("UPDATE conversation_sources SET task_role = NULL WHERE conversation_id = ? AND task_role = 'template'", conversationId);
        this.#sql("UPDATE conversation_sources SET task_role = 'template', excluded = 0 WHERE conversation_id = ? AND version_id = ?", conversationId, versionId);
      } else if (x.template === false) this.#sql("UPDATE conversation_sources SET task_role = NULL WHERE conversation_id = ? AND version_id = ?", conversationId, versionId);
    });
    this.#audit(actor, "conversation.source_control", access.conversation.projectId, conversationId, { versionId, ...x });
    const after = await this.conversationAccess(actor, conversationId);
    return after.ok ? { ok: true as const, sources: after.sources } : after;
  }

  /** The user's source controls of a conversation, for a Think turn's booking (owner-only, as every conversation operation). */
  async sourceControls(actor: string, conversationId: string) {
    const access = await this.conversationAccess(actor, conversationId);
    return access.ok ? { ok: true as const, sources: access.sources.map((s) => ({ versionId: s.versionId, excluded: s.excluded, required: s.required, template: s.template, warnings: s.warnings })) }
      : { ok: false as const };
  }

  /**
   * A task-specific upload: a document for this conversation's task only (scope 'user', readable by its uploader alone, connected to this
   * conversation). It is not registered in the project or the company knowledge and is never indexed for search.
   */
  async canRegisterTask(actor: string, conversationId: string) {
    const access = await this.conversationAccess(actor, conversationId);
    return access.ok ? { ok: true as const } : access;
  }
  async registerTaskDocument(actor: string, conversationId: string, documentId: string, versionId: string, kind: "source" | "template", v: { name: string; sha256: string; size: number; key: string }) {
    const access = await this.conversationAccess(actor, conversationId);
    if (!access.ok) return access;
    const org = await this.info();
    if (!org || v.key !== `org/${org.id}/d/${documentId}/${versionId}/${v.name}`) return fail(400, "storage key does not match the registry identity");
    const projectId = access.conversation.projectId;
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, 'user', NULL, ?, 'project', ?, ?, 0, ?, ?)",
        documentId, projectId, actor, kind, `${v.name} (this conversation only)`.slice(0, 200), actor, Date.now());
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)",
        versionId, documentId, v.name, v.sha256, v.size, v.key, actor, Date.now());
    });
    this.#audit(actor, "document.task_upload", projectId, documentId, { versionId, conversationId, sha256: v.sha256, kind });
    return { ok: true as const, documentId, versionId };
  }

  /** Removes a run binding the engine refused (nothing was admitted under it). */
  async dropDocumentRun(actor: string, runId: string) {
    this.#sql("DELETE FROM document_runs WHERE run_id = ? AND created_by = ?", runId, actor);
  }

  /**
   * The Document Workspace view of one working document: every version the actor can read (number, parent, author or generating run,
   * time, request, the runs that concern it) and the final designation. Older versions stay readable; nothing is overwritten.
   */
  async documentLifecycle(actor: string, versionId: string) {
    const r = this.#canRead(actor, versionId);
    if (!r || r.doc.kind !== "draft") return NOT_FOUND;
    const documentId = r.doc.id as string;
    const versions = this.#sql("SELECT * FROM versions WHERE document_id = ? ORDER BY seq", documentId).filter((v) => !!this.#canRead(actor, v.id as string)).map((v) => ({
      id: v.id as string, seq: v.seq as number, name: v.name as string, sha256: v.sha256 as string, size: v.size as number, createdAt: v.created_at as number,
      createdBy: v.created_by as string, parentVersionId: (v.parent_version_id as string | null) ?? null, runId: (v.run_id as string | null) ?? null,
      metaJson: (v.meta as string | null) ?? null }));
    const runs = this.#sql("SELECT run_id, version_id, role, request, created_at FROM document_runs WHERE document_id = ? ORDER BY created_at", documentId).map((x) => ({
      runId: x.run_id as string, versionId: x.version_id as string, role: x.role as string, requestJson: (x.request as string | null) ?? null, createdAt: x.created_at as number }));
    return { ok: true as const, document: { id: documentId, title: r.doc.title as string, ownerUserId: r.doc.owner_user_id as string | null, projectId: r.doc.project_id as string,
      finalVersionId: (r.doc.final_version_id as string | null) ?? null }, conversationId: (r.version.conversation_id as string | null) ?? null, versions, runs };
  }

  /** Revision runs of a working document still awaiting publication (the Worker checks each run and publishes a succeeded one). */
  async pendingRevisions(actor: string, documentId: string) {
    return this.#sql("SELECT d.run_id, d.version_id, d.request FROM document_runs d LEFT JOIN versions v ON v.run_id = d.run_id WHERE d.document_id = ? AND d.role = 'revision' AND v.id IS NULL AND d.created_by = ?", documentId, actor)
      .map((x) => ({ runId: x.run_id as string, parentVersionId: x.version_id as string, requestJson: (x.request as string | null) ?? null }));
  }

  /**
   * Publishes a succeeded revision as the NEXT immutable version of the same working document, with its actual parent (idempotent by run).
   * As the first draft: personal, derived from the parent's sources and every source staged for the run (all of the conversation's), and
   * only under the execution authorization the run was admitted with (PF-03).
   */
  async publishRevision(actor: string, d: { runId: string; versionId: string; name: string; sha256: string; size: number; key: string; derivedFrom: string[]; meta: Record<string, unknown>; execGen?: number }) {
    const existing = this.#one<{ id: string; document_id: string }>("SELECT id, document_id FROM versions WHERE run_id = ?", d.runId);
    if (existing) return { ok: true as const, documentId: existing.document_id, versionId: existing.id, existing: true };
    const run = this.#one<{ document_id: string; version_id: string; conversation_id: string; created_by: string }>("SELECT * FROM document_runs WHERE run_id = ? AND role = 'revision'", d.runId);
    if (!run || run.created_by !== actor) return NOT_FOUND;
    const parent = this.#canRead(actor, run.version_id);
    if (!parent || parent.doc.owner_user_id !== actor) return NOT_FOUND;
    const access = await this.conversationAccess(actor, run.conversation_id);
    if (!access.ok) return access;
    const allowed = new Set([...access.sources.map((s) => s.versionId), ...(JSON.parse(String(parent.version.derived_from)) as string[])]);
    if (d.derivedFrom.some((v) => !allowed.has(v))) return fail(400, "a revision derives only from its parent's and its conversation's sources");
    const org = await this.info();
    if (!org || d.key !== `org/${org.id}/d/${run.document_id}/${d.versionId}/${d.name}`) return fail(400, "storage key does not match the registry identity");
    if (d.execGen === undefined || d.execGen !== Number(this.#one<{ exec_gen: number }>("SELECT exec_gen FROM conversations WHERE id = ?", run.conversation_id)?.exec_gen)) {
      return fail(409, "execution authorization was withdrawn after this run was approved");
    }
    const derived = [...new Set([...(JSON.parse(String(parent.version.derived_from)) as string[]), ...d.derivedFrom])];
    this.ctx.storage.transactionSync(() => {
      const seq = Number(this.#one<{ n: number }>("SELECT MAX(seq) AS n FROM versions WHERE document_id = ?", run.document_id)?.n ?? 0) + 1;
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, derived_from, run_id, conversation_id, meta, parent_version_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        d.versionId, run.document_id, seq, d.name, d.sha256, d.size, d.key, actor, Date.now(), JSON.stringify(derived), d.runId, run.conversation_id, JSON.stringify(d.meta), run.version_id);
    });
    this.#audit(actor, "draft.revision_publish", access.conversation.projectId, run.document_id, { versionId: d.versionId, parentVersionId: run.version_id, runId: d.runId, sha256: d.sha256 });
    return { ok: true as const, documentId: run.document_id, versionId: d.versionId, existing: false };
  }

  /**
   * An uploaded document enters the same lifecycle: its working document's first version is a byte copy (own key) of a source connected to
   * the conversation; the registered original stays unchanged. Personal to the conversation owner, derived from that source.
   */
  async startUploadedDocument(actor: string, conversationId: string, d: { sourceVersionId: string; documentId: string; versionId: string; key: string; title: string }) {
    const access = await this.conversationAccess(actor, conversationId, "execution.approve");
    if (!access.ok) return access;
    const source = access.sources.find((s) => s.versionId === d.sourceVersionId);
    const src = source ? this.#canRead(actor, d.sourceVersionId) : null;
    if (!source || !src) return fail(404, "connect the document to this conversation first");
    const existing = this.#one<{ id: string; document_id: string }>("SELECT v.id, v.document_id FROM versions v JOIN documents d ON d.id = v.document_id WHERE d.kind = 'draft' AND d.owner_user_id = ? AND v.conversation_id = ? AND v.seq = 1 AND v.meta LIKE ?",
      actor, conversationId, `%"uploadedFrom":{"versionId":"${d.sourceVersionId}"%`);
    if (existing) return { ok: true as const, documentId: existing.document_id, versionId: existing.id, existing: true };
    const org = await this.info();
    const name = src.version.name as string;
    if (!org || d.key !== `org/${org.id}/d/${d.documentId}/${d.versionId}/${name}`) return fail(400, "storage key does not match the registry identity");
    const scope = this.#scopeOf(src.doc as never);
    const meta = { origin: "uploaded", uploadedFrom: { versionId: d.sourceVersionId, name: source.name, sha256: src.version.sha256 }, notice: "Working copy of an uploaded document. The registered original is unchanged." };
    this.ctx.storage.transactionSync(() => {
      this.#sql("INSERT INTO documents (id, project_id, scope, site_id, owner_user_id, domain, kind, title, blinded, created_by, created_at) VALUES (?, ?, 'user', ?, ?, 'project', 'draft', ?, ?, ?, ?)",
        d.documentId, access.conversation.projectId, scope.kind === "site" ? scope.siteId : null, actor, d.title.slice(0, 200), src.doc.blinded ? 1 : 0, actor, Date.now());
      this.#sql("INSERT INTO versions (id, document_id, seq, name, sha256, size, r2_key, created_by, created_at, derived_from, run_id, conversation_id, meta) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)",
        d.versionId, d.documentId, name, src.version.sha256 as string, src.version.size as number, d.key, actor, Date.now(), JSON.stringify([d.sourceVersionId]), conversationId, JSON.stringify(meta));
    });
    this.#audit(actor, "draft.upload_start", access.conversation.projectId, d.documentId, { versionId: d.versionId, sourceVersionId: d.sourceVersionId });
    return { ok: true as const, documentId: d.documentId, versionId: d.versionId, existing: false, sourceKey: src.version.r2_key as string, sha256: src.version.sha256 as string, size: src.version.size as number };
  }

  /** The CRA's final-version designation: a selection of one version of their working document, audited; later revisions stay possible. */
  async setFinalVersion(actor: string, versionId: string, final: boolean) {
    const r = this.#canRead(actor, versionId);
    if (!r || r.doc.kind !== "draft" || r.doc.owner_user_id !== actor) return NOT_FOUND;
    this.#sql("UPDATE documents SET final_version_id = ? WHERE id = ?", final ? versionId : null, r.doc.id as string);
    this.#audit(actor, final ? "draft.final_designated" : "draft.final_cleared", r.doc.project_id as string, r.doc.id as string, { versionId, seq: r.version.seq });
    return { ok: true as const };
  }

  /** User control of a conversation's sources (Sources panel): connect a readable project or Company Knowledge version. */
  async connectSource(actor: string, conversationId: string, versionId: string) {
    const access = await this.conversationAccess(actor, conversationId);
    if (!access.ok) return access;
    // A user adding a document back includes it again (an exclusion is the user's own choice, reversed only by the user).
    this.#sql("UPDATE conversation_sources SET excluded = 0, origin = 'user' WHERE conversation_id = ? AND version_id = ? AND excluded = 1", conversationId, versionId);
    const r = await this.attachSource(actor, conversationId, versionId);
    if (r.ok && r.attached) this.#sql("UPDATE conversation_sources SET origin = 'user' WHERE conversation_id = ? AND version_id = ?", conversationId, versionId);
    return r.ok ? { ...r, source: { ...r.source, origin: "user" as const } } : r;
  }
  async draftForRun(actor: string, runId: string) {
    const v = this.#one<{ id: string; document_id: string }>("SELECT id, document_id FROM versions WHERE run_id = ?", runId);
    return v && this.#canRead(actor, v.id) ? { documentId: v.document_id, versionId: v.id } : null;
  }

  /** Content review: a person records that they reviewed the draft and its required-content ledger. Not formal approval. */
  async reviewDraft(actor: string, versionId: string, note: string) {
    const r = this.#canRead(actor, versionId);
    if (!r || r.doc.kind !== "draft") return NOT_FOUND;
    const a = this.#requireProject(actor, r.doc.project_id as string, "draft.review");
    if (!a || a === "denied") return DENIED;
    this.#sql("INSERT INTO reviews (version_id, user_id, at, note) VALUES (?, ?, ?, ?)", versionId, actor, Date.now(), note.slice(0, 2000));
    this.#audit(actor, "draft.content_review", r.doc.project_id as string, versionId, { note: "content review; not formal approval" });
    return { ok: true as const };
  }
  async reviewsOf(actor: string, versionId: string) {
    if (!this.#canRead(actor, versionId)) return NOT_FOUND;
    return { ok: true as const, reviews: this.#sql<{ user_id: string; at: number; note: string | null; email: string | null }>("SELECT r.user_id, r.at, r.note, m.email FROM reviews r LEFT JOIN members m ON m.user_id = r.user_id WHERE r.version_id = ? ORDER BY r.at", versionId) };
  }

  // ---- formal review workflow (slice 2) -----------------------------------------------------------------------------------------------
  // A review request pins one shared draft version by id and digest. Only a Reviewer/QA (draft.approve) who can read that version now, and
  // who is neither the requester nor the draft's author, decides it: approved (formal approval of that exact version; not release, issuance
  // or transmission) or changes requested (with a reason). The requester may withdraw an open request. One open request per version.
  // Nothing here needs the user to list reference documents or assign their purposes: a request carries the draft and an optional scope.

  async requestReview(actor: string, versionId: string, scope: string) {
    const r = this.#canRead(actor, versionId);
    if (!r || r.doc.kind !== "draft") return NOT_FOUND;
    const projectId = r.doc.project_id as string;
    const a = this.#requireProject(actor, projectId, "draft.share");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    if (r.doc.scope === "user") return fail(409, "share the draft with the project before requesting a formal review");
    if (this.#one("SELECT id FROM review_requests WHERE version_id = ? AND status = 'open'", versionId)) return fail(409, "this version already has an open review request");
    // An approval binds this exact version: it is not reopened by an ordinary new request (a new version gets its own). Withdrawal or
    // reopening of an approval is a later, explicit lifecycle decision (ADR-69 decision 2b).
    if (this.#one("SELECT id FROM review_requests WHERE version_id = ? AND sha256 = ? AND status = 'approved'", versionId, String(r.version.sha256)))
      return fail(409, "this version is formally approved; request the review of a new version instead");
    const rid = id("r");
    this.#sql("INSERT INTO review_requests (id, project_id, version_id, sha256, requested_by, scope, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)",
      rid, projectId, versionId, String(r.version.sha256), actor, scope.trim().slice(0, 2000) || null, Date.now());
    this.#audit(actor, "review.request", projectId, versionId, { requestId: rid, sha256: r.version.sha256 });
    return { ok: true as const, requestId: rid };
  }
  #reviewView(actor: string, q: Row) {
    const r = this.#canRead(actor, String(q.version_id));
    if (!r) return null; // permission-filtered: a request on an unreadable version is not visible
    const role = this.#member(String(q.project_id), actor)?.role;
    const email = (u: unknown) => u ? this.#one<{ email: string }>("SELECT email FROM members WHERE user_id = ?", String(u))?.email ?? null : null;
    return { id: String(q.id), projectId: String(q.project_id), versionId: String(q.version_id), sha256: String(q.sha256), title: String(r.doc.title), name: String(r.version.name),
      status: String(q.status), scope: q.scope ?? null, requestedBy: email(q.requested_by), createdAt: Number(q.created_at),
      decidedBy: email(q.decided_by), decidedAt: q.decided_at ?? null, decisionNote: q.decision_note ?? null,
      canDecide: q.status === "open" && projectAllows(role, "draft.approve") && q.requested_by !== actor && r.version.created_by !== actor,
      canWithdraw: q.status === "open" && q.requested_by === actor, mine: q.requested_by === actor };
  }
  async decideReview(actor: string, requestId: string, decision: "approved" | "changes_requested", note: string) {
    const q = this.#one("SELECT * FROM review_requests WHERE id = ?", requestId);
    const view = q ? this.#reviewView(actor, q) : null;
    if (!q || !view) return NOT_FOUND;
    const a = this.#requireProject(actor, String(q.project_id), "draft.approve");
    if (!a || a === "denied") return DENIED;
    if (q.status !== "open") return fail(409, "the review request is no longer open");
    if (!view.canDecide) return fail(403, "the requester or the draft's author cannot decide its formal review");
    if (decision === "changes_requested" && !note.trim()) return fail(400, "say what needs to change");
    const current = this.#one<{ sha256: string }>("SELECT sha256 FROM versions WHERE id = ?", String(q.version_id));
    if (current?.sha256 !== q.sha256) return fail(409, "the version changed after the review was requested");
    this.#sql("UPDATE review_requests SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ? AND status = 'open'",
      decision, actor, Date.now(), note.trim().slice(0, 2000) || null, requestId);
    this.#audit(actor, decision === "approved" ? "review.approved" : "review.changes_requested", String(q.project_id), String(q.version_id),
      { requestId, sha256: q.sha256, ...(decision === "approved" ? { note: "formal approval of this exact version; not release, issuance or transmission" } : {}) });
    return { ok: true as const, status: decision };
  }
  async withdrawReview(actor: string, requestId: string) {
    const q = this.#one("SELECT * FROM review_requests WHERE id = ?", requestId);
    if (!q || q.requested_by !== actor || !this.#reviewView(actor, q)) return NOT_FOUND;
    if (q.status !== "open") return fail(409, "the review request is no longer open");
    this.#sql("UPDATE review_requests SET status = 'withdrawn', decided_at = ? WHERE id = ? AND status = 'open'", Date.now(), requestId);
    this.#audit(actor, "review.withdrawn", String(q.project_id), String(q.version_id), { requestId });
    return { ok: true as const };
  }
  /**
   * Review requests the actor may see: of one version (its full history, newest first), of one project (the PM queue), or the actor's own
   * queue across projects. A queue is a workspace, not a history list: open requests come first, and the display limit is applied only
   * after the read check and queue eligibility, so newer closed or unreadable requests can never hide actionable pending work.
   */
  async reviewRequests(actor: string, filter: { versionId?: string; projectId?: string; mine?: boolean }) {
    if (!this.#orgRole(actor)) return DENIED;
    if (filter.projectId && !this.#member(filter.projectId, actor)) return NOT_FOUND;
    const queueOrder = "ORDER BY (status = 'open') DESC, created_at DESC";
    const rows = filter.versionId ? this.#sql("SELECT * FROM review_requests WHERE version_id = ? ORDER BY created_at DESC", filter.versionId)
      : filter.projectId ? this.#sql(`SELECT * FROM review_requests WHERE project_id = ? ${queueOrder}`, filter.projectId)
      : this.#sql(`SELECT * FROM review_requests WHERE status = 'open' OR requested_by = ? ${queueOrder}`, actor);
    const requests = [];
    for (const q of rows) {
      const v = this.#reviewView(actor, q);
      if (!v || (filter.mine && !v.canDecide && !v.mine)) continue;
      requests.push(v);
      if (!filter.versionId && requests.length >= REVIEW_QUEUE_LIMIT) break;
    }
    return { ok: true as const, requests };
  }

  /** Promotion of one's own draft into the shared project record: explicit, authorized, and never wider than its sources' scope. */
  async shareDraft(actor: string, documentId: string) {
    const d = this.#one<{ id: string; project_id: string; scope: string; owner_user_id: string | null; kind: string }>("SELECT * FROM documents WHERE id = ?", documentId);
    if (!d || d.kind !== "draft" || d.scope !== "user" || d.owner_user_id !== actor) return NOT_FOUND;
    const a = this.#requireProject(actor, d.project_id, "draft.share");
    if (!a) return NOT_FOUND;
    if (a === "denied") return DENIED;
    const v = this.#one<{ id: string; derived_from: string }>("SELECT id, derived_from FROM versions WHERE document_id = ? ORDER BY seq DESC LIMIT 1", documentId)!;
    if (!this.#canRead(actor, v.id)) return NOT_FOUND;
    const scopes = (JSON.parse(v.derived_from) as string[]).map((p) => this.#scopeOf(this.#one("SELECT d.scope, d.site_id, d.owner_user_id FROM documents d JOIN versions v ON v.document_id = d.id WHERE v.id = ?", p) as never));
    const target = promotionScope(scopes);
    if (!target || target.kind === "user") return fail(409, "its sources span more than one site or include personal material; it stays personal");
    this.#sql("UPDATE documents SET scope = ?, site_id = ?, owner_user_id = NULL, shared_at = ? WHERE id = ?", target.kind, target.kind === "site" ? target.siteId : null, Date.now(), documentId);
    this.#audit(actor, "draft.share", d.project_id, documentId, { scope: target });
    return { ok: true as const, scope: target };
  }

  // ---- usage and audit ---------------------------------------------------------------------------------------------------------------

  /**
   * PF-07. Which conversations' runs the actor may see usage for, with their attribution (organization implicit, project, user,
   * conversation, case). The Worker derives the amounts from those cases' ledgers, the authoritative settlement records, so usage never
   * depends on a conversation being reopened, and deleted or locked conversations stay attributed. Organization usage needs org.usage;
   * project usage needs usage.read; any other project member sees only their own conversations, without user attribution.
   */
  async usageScope(actor: string, projectId?: string) {
    const rows = (where: string, ...args: SqlStorageValue[]) => this.#sql<{ id: string; case_id: string; project_id: string; user_id: string; status: string }>(
      `SELECT id, case_id, project_id, user_id, status FROM conversations ${where}`, ...args);
    if (projectId) {
      const a = this.#requireProject(actor, projectId, "usage.read");
      if (!a) return NOT_FOUND;
      if (a === "denied") return { ok: true as const, attributed: false, conversations: rows("WHERE project_id = ? AND user_id = ?", projectId, actor) };
      return { ok: true as const, attributed: true, conversations: rows("WHERE project_id = ?", projectId) };
    }
    if (!this.#orgAllows(actor, "org.usage")) return DENIED;
    return { ok: true as const, attributed: true, conversations: rows("") };
  }
  /** Every conversation's case, for the platform's metadata-only activity inventory (PF-06): identifiers only, no titles or content. */
  async activityCases() {
    return this.#sql<{ case_id: string; status: string }>("SELECT case_id, status FROM conversations").map((r) => ({ caseId: r.case_id, conversationStatus: r.status }));
  }
  /**
   * PF-01: one audit event as this actor may see it. Audit permission is permission to see that actions happened, not to inspect what
   * they touched: a referenced record (target or any id in the detail) is shown only when the actor could reach it through the ordinary
   * APIs now: a conversation only its owner, a version only when readable (scope and blinding), a document when one of its versions is.
   * Detail is shown only when every record it references is visible; identifiers that link an event to a private conversation (run, case,
   * conversation, sources) are shown only when that conversation is the actor's own. Organization structure (users, projects, sites,
   * invitations) is visible to whoever may see the event.
   */
  #eventView(actor: string, e: Row, withDetail: boolean) {
    const ownConversation = (id: string) => this.#one<{ user_id: string }>("SELECT user_id FROM conversations WHERE id = ?", id)?.user_id === actor;
    const visible = (id: string): boolean => {
      if (/^c-[0-9a-f-]{36}$/.test(id)) return ownConversation(id);
      if (/^v-[0-9a-f-]{36}$/.test(id)) return !!this.#canRead(actor, id);
      if (/^d-[0-9a-f-]{36}$/.test(id)) return this.#sql<{ id: string }>("SELECT id FROM versions WHERE document_id = ?", id).some((v) => !!this.#canRead(actor, v.id));
      return true;
    };
    const target = typeof e.target === "string" && !visible(e.target) ? null : e.target ?? null;
    let detail: string | null = null;
    if (withDetail && e.detail && target === (e.target ?? null) && e.action === "monitoring.rules") {
      // Rule changes: the stored record is kept; its delivery is redacted like the rules themselves (closure F2).
      return { target, detail: JSON.stringify(this.#rulesView(actor, JSON.parse(String(e.detail)) as MonitoringRules)) };
    }
    if (withDetail && e.detail && target === (e.target ?? null)) {
      const parsed = JSON.parse(String(e.detail)) as unknown;
      const ids: string[] = [];
      const walk = (x: unknown) => { if (typeof x === "string") { if (/^[cvd]-[0-9a-f-]{36}$/.test(x)) ids.push(x); } else if (x && typeof x === "object") Object.values(x).forEach(walk); };
      walk(parsed);
      if (ids.every(visible)) {
        const conversation = [e.target, (parsed as { conversationId?: unknown })?.conversationId].find((x): x is string => typeof x === "string" && /^c-/.test(x));
        if (conversation && ownConversation(conversation)) detail = String(e.detail);
        else if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const { runId: _r, conversationId: _c, caseId: _k, sources: _s, ...rest } = parsed as Record<string, unknown>;
          detail = JSON.stringify(rest);
        } else detail = String(e.detail);
      }
    }
    return { target, detail };
  }

  /** Project audit for permitted project roles; organization audit for organization admins is metadata (actions, ids), not content. */
  async auditLog(actor: string, projectId?: string) {
    if (projectId) {
      const a = this.#requireProject(actor, projectId, "audit.read");
      if (!a) return NOT_FOUND;
      if (a === "denied") return DENIED;
      return { ok: true as const, events: this.#sql("SELECT at, actor, action, target, detail FROM audit WHERE project_id = ? ORDER BY id DESC LIMIT 200", projectId)
        .map((e) => ({ at: e.at, actor: e.actor, action: e.action, ...this.#eventView(actor, e, true) })) };
    }
    if (!this.#orgAllows(actor, "org.audit")) return DENIED;
    return { ok: true as const, events: this.#sql("SELECT at, actor, action, project_id, target FROM audit ORDER BY id DESC LIMIT 200")
      .map((e) => ({ at: e.at, actor: e.actor, action: e.action, project_id: e.project_id, target: this.#eventView(actor, e, false).target })) };
  }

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
  async exportRecords(actor: string) {
    if (this.#orgRole(actor) !== "owner") return DENIED;
    const pick = (row: Row, fields: readonly string[]) => Object.fromEntries(fields.map((f) => [f, row[f] ?? null]));
    const all = (table: string, fields: readonly string[]) => this.#sql(`SELECT * FROM ${table}`).map((r) => pick(r, fields));
    const readable = this.#sql<{ id: string }>("SELECT id FROM versions").map((v) => this.#canRead(actor, v.id)).filter((r): r is { doc: Row; version: Row } => !!r);
    const docIds = new Set(readable.map((r) => r.doc.id as string));
    const own = this.#sql("SELECT * FROM conversations WHERE user_id = ? AND status != 'deleted'", actor);
    const ownIds = new Set(own.map((c) => c.id as string));
    const mayDetail = (projectId: unknown) => projectId === null ? this.#orgAllows(actor, "org.members")
      : (() => { const a = this.#requireProject(actor, String(projectId), "audit.read"); return !!a && a !== "denied"; })();
    const tables = {
      org: all("org", ["id", "name", "created_at"]),
      members: all("members", ["user_id", "email", "name", "org_role", "status", "joined_at"]),
      invitations: all("invitations", ["id", "email", "org_role", "invited_by", "created_at", "expires_at", "accepted_by", "accepted_at", "revoked"]),
      projects: all("projects", ["id", "name", "protocol", "blinded", "restrict_by_site", "created_by", "created_at"]),
      project_members: all("project_members", ["project_id", "user_id", "role", "unblinded", "unblinding_authority", "added_by", "added_at"]),
      sites: all("sites", ["id", "project_id", "institution_id", "institution_name", "site_number", "created_by", "created_at"]),
      site_assignments: all("site_assignments", ["site_id", "user_id", "assigned_by", "at"]),
      documents: this.#sql("SELECT * FROM documents").filter((d) => docIds.has(d.id as string))
        .map((d) => pick(d, ["id", "project_id", "scope", "site_id", "owner_user_id", "domain", "kind", "title", "blinded", "created_by", "created_at", "shared_at", "applicability", "retired_at"])),
      versions: readable.map(({ version: v }) => {
        const linked = typeof v.conversation_id === "string" && ownIds.has(v.conversation_id);
        return { ...pick(v, ["id", "document_id", "seq", "name", "sha256", "size", "r2_key", "created_by", "created_at", "derived_from", "effective_from", "change_note"]),
          run_id: linked ? v.run_id ?? null : null, conversation_id: linked ? v.conversation_id : null, meta: this.#metaFor(actor, v) };
      }),
      conversations: own.map((c) => pick(c, ["id", "project_id", "user_id", "case_id", "title", "status", "status_reason", "created_at", "updated_at"])),
      conversation_sources: this.#sql("SELECT * FROM conversation_sources").filter((s) => ownIds.has(s.conversation_id as string) && !!this.#canRead(actor, s.version_id as string))
        .map((s) => pick(s, ["conversation_id", "version_id", "name", "role"])),
      reviews: this.#sql("SELECT * FROM reviews").filter((r) => readable.some((x) => x.version.id === r.version_id)).map((r) => pick(r, ["version_id", "user_id", "at", "note"])),
      review_requests: this.#sql("SELECT * FROM review_requests").filter((r) => readable.some((x) => x.version.id === r.version_id))
        .map((r) => pick(r, ["id", "project_id", "version_id", "sha256", "requested_by", "scope", "status", "created_at", "decided_by", "decided_at", "decision_note"])),
      audit: this.#sql("SELECT * FROM audit ORDER BY id").map((e) => ({ ...pick(e, ["id", "at", "actor", "action", "project_id"]), ...this.#eventView(actor, e, mayDetail(e.project_id)) }))
    };
    this.#audit(actor, "org.export", null, null, { boundary: "organization structure; content limited to what the exporting owner can read", documents: tables.documents.length, conversations: tables.conversations.length });
    return { ok: true as const, schema: SCHEMA_VERSION, boundary: "content-bearing records and audit fields are limited to what the exporting owner can reach through the ordinary APIs now; usage is derived from the case ledgers (see usage)", tables };
  }
  /** The schema version stored with this organization's data (PF-11 compatibility check; metadata only). */
  async storedSchema() { this.#sql("SELECT 1"); return Number(this.#one<{ v: string }>("SELECT v FROM meta WHERE k = 'schema'")?.v ?? 0); }
}

/** The most requests one queue response shows; applied after the read check and queue eligibility (open requests first). */
const REVIEW_QUEUE_LIMIT = 200;

const PROJECT_ACTIONS: ProjectAction[] = ["doc.read", "doc.register", "assistant.use", "execution.approve", "draft.review", "draft.export", "draft.share", "draft.approve", "record.approve", "project.members", "site.manage", "site.assign", "audit.read", "usage.read"];

const KIND_LABEL: Record<string, string> = { sop: "Company SOP", working_file: "Company working file", template: "Company template" };
/** What the agents are told about a Company Knowledge source: enough to understand and apply it, without interpretation rules. */
function knowledgeLabel(doc: Row, version: Row) {
  const parts = [`${KIND_LABEL[String(doc.kind)] ?? "Company document"}: ${String(doc.title)}`, `version ${String(version.seq)}`];
  if (version.effective_from) parts.push(`effective ${String(version.effective_from)}`);
  if (doc.applicability) parts.push(`applies to: ${String(doc.applicability)}`);
  return parts.join("; ").slice(0, 600);
}
