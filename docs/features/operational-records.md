# Operational records and Monitoring Companion: Contact Log, Tasks and Issues, monitoring preparation

**Status.** The Contact Log is built on `develop` (2026-12-11, `85df74e`). It is enabled only on company-test (`recordsEnabled`, the company-TEST identity). It is deployed there and exercised live with a synthetic call note: [cl-live-1](../../runs/cl-live-1/RESULTS.md). Everything else on this page is planned. Slice 3: [plan §10](../research/product-foundation-implementation-plan.md#slice-3-open-items-commitments-and-monitoring-preparation).

## Contact Log (built)

**Flow.**
1. The CRA gives Mira a communication source. Today that is a pasted or uploaded note, registered as a project or site `.txt`/`.md` document or as a task-only upload. Later sources are emails, Teams messages and audio transcripts, each entering as a registered text version with external provenance (ADR-86, [ADR-89](../decisions/adr-089-microsoft-365-sharepoint-teams-integration-direction.md)).
2. Think opens the source and cites each passage it relies on with **`citeText`**. The quoted passage is located in the registered, digest-checked bytes and recorded as an ordinary `ev-NNNN` reference, with selection `{ lines }` and reader `mira-text-lines-v1`. These line citations are generic, not Contact Log-specific: Writer proposals and replies can use them too.
3. **`proposeContactLog`** saves a *proposed* record in the OrganizationStore, visible only to the conversation's owner.
4. The CRA approves, edits or rejects it in the conversation card. Approval (`record.approve`: PM, Lead CRA, CRA) is the owner's explicit, audited act.
5. Approved records are shared project knowledge. Members whose site assignment and blinding admit the record see them under **Communications**. Think finds them from any of that user's conversations with **`findRecords`**, which is audited (`record.agent_read`). Raw conversation history and working memory are never shared.

**Record content: the epistemic types stay distinct (ADR-53).** Every item is one of:
- `reported` (with who said it);
- `verified` (must name what it was checked against);
- `interpretation`;
- `decision`;
- `unresolved`;
- `action` (owner and due date, as stated).

Every item except an interpretation cites evidence. Items may carry a review flag: safety, deviation, consent, privacy or other. Approval does not make a reported statement true.

**Dates are kept distinct** for the Timeline:
- `contactDate`: when it was communicated, which is the awareness date of what it reports;
- `recordedDate`: when the source was written;
- `item.occurredDate`: when the event itself happened;
- `action.due`: the planned date;
- approval and proposal times: system times on the record.

Completion dates belong to the future Actions records.

**Scope (multicenter).**
- **Access scope:** one record has one access scope, either the project or a single site, using the document scope model. It is derived from the cited sources (`promotionScope`) and may never be wider than they allow. Blinding is inherited from any blinded source.
- **Site associations:** the sites the contact concerns live separately in `record_sites`, so a multi-site contact is stored once. Associating a site never widens who can read the record.
- **Private uploads:** a cited task-only upload is never promoted silently. The CRA must acknowledge that other members cannot open that source, and must choose the scope.
- **Reuse:** the same model (project, one access scope, site associations) is intended for Issues, Actions, Decisions, monitoring activities and timeline references.

**Retrieval.** One authorization-aware SQL query (`#queryRecords`) serves both the Communications list and `findRecords`.
- **Authorization in the query:** the reader's site assignments and blinding.
- **Filters:**
  - associated sites (several at once);
  - contact-date range;
  - methods;
  - proposer or approver;
  - approval status (proposed and rejected show only the caller's own);
  - words.
- **Ordering and paging:** newest contact first, with cursor pages of up to 100 (50 in the UI, 10 for Think).
- **Indexes:** `records(project_id, status, contact_date)` and `record_sites(site_id, record_id)`.

Nothing loads a whole project into the page or into Think's context.

**Evidence outside the conversation.** The record keeps a copy of each cited evidence record: version, digest, selection and text digest. `GET records/<id>/evidence/<ref>` re-reads a line citation from the same verified bytes, but only for a reader who can see the record **and** open that version now.

**Sites and actions (2026-12-11, second pass).**
- `sites` holds only the sites the contact is materially about. Incidental mentions go to `mentionedSites` and are offered unticked as optional candidates; without an explicit choice only the preselected sites are associated.
- Every action states its `assignment`:
  - `assigned`: a source states who took it on. Owner and due date are given exactly as stated, null when not stated.
  - `proposed`: Mira's suggestion, with no owner and no due date (enforced).
- An unresolved item stays an unresolved item. A follow-up action links to it with `followsUp`.

**Not yet:**
- semantic (RAG) retrieval over records: the word filter is literal for now;
- virtualized lists;

## Issues, Actions and Decisions (built 2026-12-11, company-test)

They are new kinds in the same `records` table (schema 11), so they share the Contact Log's access scope, site associations, proposal → approval path, audit and filtered query. Content: `src/product/operational-records.ts`.

**Content.** Each record has a title, a state and typed, cited `facts` (reported, verified, interpretation, unresolved).
- **Issue:** category, subjects, `occurredDate` / `identifiedDate` / `resolvedDate`.
- **Action:** `assignment`, owner and due date as stated, `dueDate` (ISO, only when a calendar date is stated), `completedDate`, and the issue it belongs to.
- **Decision:** what the parties decided, by whom and when; never Mira's recommendation.
- **Closing:** an action done or cancelled, or an issue resolved or closed, needs `stateEvidence`.

**Sources.**
- A bare `ev-NNNN` is a citation made in the proposing conversation.
- `rec-<id>:ev-NNNN` borrows the evidence of an approved record, typically a Contact Log found with `findRecords`. Mira does not reopen the note; the borrowed record must still be approved and readable at proposal and at approval.
- The store qualifies bare references with the proposal's id, so references never collide across conversations or revisions.
- The suggested access scope comes from the cited versions **and** the borrowed records' own scope and blinding.

**Updates, not duplicates.**
- Think searches first and proposes an update with the same tools (`updates: <recordId>`, the whole new content and a change note).
- The approver sees the change against the current revision. Approval applies only to the revision the update was proposed against (409 otherwise) and keeps the record's access scope and blinding; evidence that would need a narrower scope is refused.
- Every approved content is kept in `record_revisions`.
- New proposals show approved open records with similar titles. This is advisory and never blocks.

**Links.** `record_links` holds action/decision → issue and record → the records it borrows evidence from. The issue view shows its actions and decisions and its source Contact Logs. These are the references the Timeline will use.

**Screens and queries.**
- **이슈·조치 page:** issues, actions and decisions with server-side filters (state or open, sites, words, actions due before a date) and cursor pages. Rows expand to show the body, links and revision history.
- **Conversation card:** the same card for every kind. Update proposals show the before/after table, the change note and the fixed scope.
- **Think:** `findRecords` covers every kind and returns qualified references.

**Verified.** Product 78/78 (borrowing across site scope, no invented owners, closing evidence, stale and widening updates refused, update proposals not listed, history). Live check: [ia-live-1](../../runs/ia-live-1/RESULTS.md).

**Not yet:**
- notifications and a dedicated "My Actions" view (the owner filter and Timeline already answer "mine" and "overdue");
- semantic retrieval over records.

## Ownership, Contact Log item links and partial approval (built 2026-12-11, company-test, schema 12)

- **Owners.** The source's wording stays in `owner`. The CRA (never Mira) may link an owner to a project member or mark it as an external person; four visible states: linked member, external, stated but not linked, unassigned. A linked member must be able to read the record (site, blinding). No name matching. A change of owner is a new revision (history keeps every owner); a pending update proposed against the old revision is then refused (409). Updates keep the current owner link. `owner=me` filters lists and the Timeline.
- **Item links (`tracks`).** An issue, action or decision may name the Contact Log items (action, unresolved or decision items) it follows up. The approved Contact Log is never rewritten: it shows, per item, the tracked records with their **current** state, and separates "recorded at the time" counts from "currently open tracked records" (only records the reader may open are counted). A link stores a digest of the item text, so a log edited before approval cannot leave a link on the wrong item.
- **Same-turn proposals.** Links may point to a Contact Log or issue proposed in the same conversation (not another conversation's). Proposal id equals record id, so approval resolves them without rewriting. Each link must point to an approved, readable record when its record is approved; otherwise approval is refused with "approve it first, or remove the link". Links are explicit, never inferred from shared citations; citations stay separate.
- **Independent approval.** At approval the CRA may keep, remove or replace the issue link and the item links (`issue: null`, `tracks: []`); rejecting an issue no longer forces rejecting a valid action.
- **Deadlines.** `due` keeps the source's words; `dueDate` (YYYY-MM-DD) only when the source establishes a calendar date and only with `due`. Undated deadlines show "날짜 미확정" and never count as overdue. Existing records are not rewritten.

## Project Timeline (built 2026-12-11, company-test, schema 12)

- **Milestones** are a record kind (study or site level; contract, start-up, IRB, site activation, site visit SIV/MV/COV, enrollment, reporting, data management, close-out). `plannedDate` is the baseline and an update can never change it; a new plan goes in `revisedPlannedDate` (with the reason) and the history keeps each revision; `actualDate` only as a source states it (done needs `stateEvidence`). Think proposes them from registered plans or notes; the CRA approves.
- **Index, not copies.** `record_dates` holds every dated facet of an approved record (planned, revised, actual, due, completed, occurred, identified, resolved, decided, contact, recorded), rebuilt with each approval or revision. A Timeline entry is a record reference plus a date kind; titles and states are read from the record. Shared document versions (registered) and approved formal reviews are events too; personal uploads, unshared drafts and company knowledge never appear. System times use the Korean calendar day.
- **Views** (`/app/p/<id>/timeline`): Project Overview (study milestones with planned, revised, actual and variance; per-site open issues, open and overdue actions, next and last milestones), Site comparison (selected sites, milestones side by side), Activity history (project-wide or one site, optionally with study-level items).
- **Filters and paging** run in the store: site, date range, type, state, owner, order; cursor pages. Records use the same authorization clause as every record list; document events are checked per version.

**Verified.** Product 80/80 (owner links and history, item links and digests, same-turn and partial approval, baseline protection, Timeline authorization, paging without repeats or gaps, migration backfill over existing records). Live check: [tl-live-1](../../runs/tl-live-1/RESULTS.md).

**Not yet:** rule-derived deadlines (for example report due N working days after a visit, with a holiday calendar), Gantt rendering, document effective dates, notifications.

## Project Workbook and contextual documents (built 2026-12-12, company-test)

**Project Workbook.** `GET /api/app/orgs/:org/projects/:p/workbook` returns one XLSX with these sheets: a cover, 연락 기록, 이슈, 조치, 결정, 방문·보고 기한, 마일스톤 and Q&A. `?format=csv&sheet=contacts|issues|actions|decisions|visits|milestones|qa` returns one sheet as CSV.
- **Readers:** the export uses the same readers as the screens (`#queryRecords`, `monitoringOverview`, `listQa`), so site access, blinding and Q&A participation apply unchanged.
- **Content:** only approved records, and only confirmed Q&A answers. Overdue actions are highlighted. Provisional deadlines (a year without a holiday calendar) are marked "(잠정)".
- **CSV:** UTF-8 with BOM. Cells starting with `= + - @` are written as text.
- **Bounds and audit:** at most 5,000 records and 2,000 Q&A threads, with a note when a bound is reached. Each export is audited as `project.export`.
- **No model:** every cell comes from a stored field.
- **Where:** download buttons on the project overview (workbook) and on Communications, Issues & Actions, Monitoring and Q&A (that list's CSV). Code: `src/product/workbook.ts`, `projectExportData` in the store, `frontend/src/components/workbook-download.tsx`.

**Protocol Deviation Report from an issue.** An approved issue offers "일탈 보고서 초안" (the primary button when its category or review flag is deviation). `POST records/:id/document {purpose: "deviation_report"}` starts the user's own conversation:
- **Carried over:** the issue's registry facts (title, category, subjects, dates, description, typed facts, related actions and decisions), its site and the sources the user can still open.
- **Mira's task:**
  - find the institution's deviation form and IRB reporting requirements in project documents and Company Knowledge;
  - cite the protocol basis;
  - leave unconfirmed fields such as seriousness and the PI signature as "확인 필요";
  - propose the draft through document production, so the CRA reviews it in the Document Workspace.
- **Never submitted:** the report never goes to the IRB.
- **Later:** IRB Watch will supply the institution's current requirements once it is connected.

**UX pass (2026-12-11, synthetic CRA/PM journeys in the preview fixtures):**
- The project overview has an operations status: late report deadlines, overdue actions and Q&A waiting, each linked.
- 내 업무 has a badge (my-turn questions and overdue items), refreshed every minute.
- Visit workspace:
  - its links look like links;
  - states are in Korean;
  - overdue actions are flagged;
  - after a completed visit, the post-visit record is the primary step;
  - contact logs open with `?record=`.
- Q&A shows unnamed members by email, and the answerer can send and confirm in one step.
- Notes do not repeat a first-line title. No auto-organize retry is shown where utility models are off (status `off`).
- Provisional deadlines are marked once ("· 잠정").

## Domain reference: a company Project Status Report (examined 2026-12-11)

A real company status workbook was examined for structure only (no names, contacts or clinical details are recorded here or committed). It tracks: study timeline (planned, actual, first and second revised dates, comment), essential document versions (version, effective date, change type, summary), study team, site list, SAE log, IRB initial and continuing review (submission, review, result, notification, approval period, fees), site visits (plan and actual visit dates; report preparation, review request and approval dates against working-day targets; follow-up letter dates), contracts, enrollment by month, payments, protocol deviation log, Contact Log, Q&A log and Issue Log (issue date, site, level, description, responsible person, due date, resolved date, comments).

What it means for Mira:
- **Contact Log:** most entries are short routine communications (IRB, contracts, visits, enrollment, EDC queries, safety, protocol and training, payments, CRA changes, document delivery). Records therefore need only one cited item; `categories`, `direction` and `responsibleCra` (as stated) are optional fields, and Communications filters by category.
- **Issues and actions:** the Issue Log fields map onto issue and action records (level ≈ category and review flag; responsible person ≈ owner with optional member link; due ≈ due/dueDate; resolved date ≈ resolvedDate/completedDate). Repeated communications update the existing record; a reported promise is not a resolution (closing needs `stateEvidence`).
- **Timeline:** planned, revised and actual dates are first-class and distinct (built above).
- **Project Q&A (future):** question date, site, category, channel, questioner, question, answer, answer date, answerer, channel. Approved Q&A should become project knowledge Think can find, with answer provenance, authority, applicable document version and scope; a historical answer is not assumed to apply universally.
- **Monitoring (future):** visit report and follow-up letter deadlines are project-specific rules (for example 10, 15 and 20 working days with a holiday calendar), to be derived from authorized project documents and procedures, never global defaults; reports and letters stay in the Document Workspace.
- **Other domains (future navigation and integrations):** document tracking, team, sites, SAE, IRB, contracts, enrollment, payments, deviations. Not built now.
- **Integrations (direction unchanged, not built):** each external source feeds these same records and the Timeline through one path (register a version → Think cites it → CRA approves): SharePoint for plans, trackers and source workbooks (read-only, originals never changed); EDC for enrollment and query status; IRB Watch for IRB events; Email, Teams and Audio as Contact Log sources; MCP as an access route under the same authorization. Indexes and caches confer no access.
- **Import (future):** reviewable imports of existing workbooks keep workbook identity, version, sheet and row/cell provenance; multi-communication monthly cells are split only with CRA review, never by silent inference; originals are never overwritten; exports can use company templates.

**Decisions and research.** [ADR-53](../decisions/adr-053-product-design-track-alignment-and-target-entity-model.md) (epistemic states: approval does not make a claim true), [ADR-60](../decisions/adr-060-shared-product-foundation-and-cloudflare-account.md) §1 (operational records become context for drafting and review), plan [§7 Operational Records](../research/product-foundation-implementation-plan.md#7-knowledge-domains-and-shared-context), [CRA workflow opportunities](../research/cra-workflow-product-opportunities.md), the recorded [Communication Intelligence requirement](../architecture.md#future-product-requirement-recorded-only-owner-2026-11-27-communication-intelligence).

## Purpose and CRA workflow (intended)

Much of a CRA's work is keeping track: what the site promised, what the CRA promised, what is awaiting a reply, what must be checked at the next visit. Today this lives in letters, notes, emails and spreadsheets. Slice 3 turns documents Mira already handles into approved, attributable records.

Intended workflow (plan §10, Slice 3):
1. Follow-up letters, visit notes and pasted correspondence yield **proposed work items** (open items, commitments, issues, actions), each with its evidence.
2. A CRA approves them into **Operational Records**; nothing becomes a record without that explicit, attributable step. Proposed, confirmed and inferred stay distinct.
3. **Tasks & Issues** and **Calendar** appear as permission-filtered views over project records (no second copy of the data).
4. The assistant drafts the next-visit checklist and preparation pack, and **contact logs** from pasted notes.

Responsibilities (intended): Think extracts and proposes; the CRA approves, edits or rejects; software keeps record state, provenance, permissions and audit. Approved records then become context that Think, the Writer and the Judge use in later drafting and review (ADR-60).

## Planned features

| Feature | Intended scope | Source | When |
|---|---|---|---|
| Work items with epistemic states | open items, commitments (awaiting reply, self-made promises), issues, actions; proposed → approved | plan §10, CRA 1 | Slice 3 |
| Tasks & Issues | project section and global view, filtered by membership, site and blinding | plan §2 | Slice 3 |
| Contact Log | contact log drafting from pasted notes; one fact across several pastes | CRA 7, CRA 8 | Built on `develop` (company-test), above |
| Audio as a communication source | prerecorded calls transcribed (batch STT) into the same Contact Log proposal and approval path; transcript is derived, not proof | [ADR-86](../decisions/adr-086-audio-as-a-communication-source.md) (direction only) | Slice 3 (planned, not authorized) |
| Communications section | correspondence and contact logs (paste or upload first; email later) | plan §2.2 | Slice 3 |
| Site contacts and role card | site contacts as records | CRA 22 | Slice 3 |
| Calendar | visits, deadlines, expiries as a filtered view | plan §2.1 | Slice 3 (from approved records) |
| Portfolio (PM) | simple cross-project view from approved records only | plan §10 | Slice 3 (simple); analytics later |
| Persistent Interactive Task Resolution | questions for the user that persist across sessions | plan §3 | Slice 3 |
| Multi-user private conversations with a deletion contract | conversation purge before genuine multi-user use | plan §10, C4 | Slice 3 |
| Timeline section | milestones (planned, revised, actual) and dated record and document events | plan §2.2 | Built on `develop` (company-test), above |
| Living Status Report, Voice Memo to Work Record | from approved records | backlog (ADR-58 §1) | Backlog |
| Communication Intelligence | emails, call transcripts, meeting records → decisions, requests, unresolved issues, evidence-linked follow-up | architecture (recorded only) | Later |

## Monitoring Companion (planned feature group)

**Owner decision (2026-12-05).** Monitoring Companion is a planned **workflow-oriented feature group**, not a separate agent or technical subsystem. It covers the CRA's monitoring cycle:
- monitoring preparation (prior open items, pre-visit pack);
- visit support;
- MVR and Follow-up Letter production;
- findings and issue management;
- follow-up action tracking;
- preparation for the next visit.

It reuses existing and planned capabilities: Knowledge ([Company Knowledge](company-knowledge.md), [project documents](project-documents.md)), [Conversations and Think](conversations-and-think.md), [Document production](document-production.md), [Review and approval](review-and-approval.md), and the Contact Log and Tasks & Issues records below. No separate infrastructure. Its detailed scope will be set through future CRA workflow simulations; nothing is implemented now. The clinical Skills `skills/clinical/monitoring-follow-up` and `skills/clinical/site-readiness` already carry the CRA method Think would apply.

### Monitoring preparation

The first approved slice of it is Slice 3 monitoring preparation: a **prior open items checklist for this visit** (CRA 2) and a **pre-visit preparation pack** (CRA 3), built from approved records and the follow-up letters produced in Slices 1–2, plus later "next actions and deadline awareness".

## Existing foundations this will reuse

- Registry document versions as provenance for records (see [Project documents](project-documents.md)).
- The organization store's authorization, site scope and blinding checks, and audit.
- Conversations and Think for extraction and proposals; the Writer for checklists and logs.

## Requirements for a future design

- Proposed items must look different from approved records, and approval must be an explicit act with the approver recorded.
- Every record links to its evidence (document version and location).
- Views are filters over records the viewer may read; never a separate copy.

## My Actions (built 2026-12-11, company-test)

The 내 업무 home page has a 내 조치 section, from `GET orgs/<org>/my-work`: one read over every project of the member, through the same record query as the project lists (approved records, site restriction, blinding).
- **Mine:** open actions, issues and milestones the CRA linked to me as owner, never matched by name. Grouped by the as-of date into overdue, due within 7 days, later and undated. The date is the normalized due date (actions) or the current planned date (milestones), so a deadline given only in words stays undated.
- **Pending proposals:** record proposals awaiting my decision in my own conversations, linked to the conversation.
- **No owner link at my sites:** open actions and issues with neither a member nor an external owner (Mira-proposed actions excluded), shown only to members who may link owners. The stated owner wording is shown; linking stays the CRA's.
- Each list is capped at 200 per project and says when it is truncated. A row opens the exact record on 이슈·조치 (`?kind=…&record=…`), where the owner can be linked.

## Notes, Project Q&A and automatic organization (built 2026-12-11, company-test, schema 14)

Owner direction: chat-first, not chat-only; users give content and intent, Mira organizes, users correct. Research: [collaboration](../research/mira-human-in-the-loop-collaboration-research.md), [lightweight models](../research/mira-lightweight-decision-models-research.md).

**Notes** (노트; personal, project or site): saved at once from the page, a site view (`?site=`) or a Mira reply ("노트로 저장"). Visibility is the user's choice and nothing changes it; project and site notes follow site restriction. Every text change is a revision; a note used as evidence becomes a registered text snapshot of that revision with the note's own visibility ("기록 제안" opens a conversation on it). Mira's retrieval can be switched off per note.

**Project Q&A** (one thread per question in the organization store; Think conversations stay private):
- Ask members directly (no model call); record a Q&A from a call, mail, meeting or Teams (the answer is marked as recorded on someone's behalf; a member respondent can be asked to confirm); or send a selected Mira reply for review. The Worker builds that snapshot from the conversation turn (reply and version-pinned evidence) and refuses a recipient who cannot open a pinned source. "Mira에게 조사 요청" opens the participant's own conversation, booked as usual.
- Posts keep kind (question, answer, recorded answer, Mira answer, comment, clarification, review request, confirmation), author, on whose behalf, channel and date. A thread's own state (open, answered, confirmed, published, superseded) and per-participant "waiting on me" and unread counts drive My Work; no Action is created for a question.
- Confirmation records how: by the answerer (direct), by the person recording it (recorded), or a person accepting Mira's answer (reviewed), with the stated authority. A PM answer is not by itself a medical decision.
- Only participants see a thread until someone with record-approval rights publishes a confirmed answer to the project or one site, within what the pinned evidence allows (never blinded sources). Published Q&A is confirmed knowledge for Think (`findProjectQa`), to be checked for current applicability; superseded answers stay, linked to the newer one.

**Authority in Think:** governing documents first; published Q&A and decisions are confirmed knowledge if still applicable; records are operational; notes (`findNotes`) are informal; personal notes only when the user asks. Retrieval is on demand. Identity and metadata (sites, members) come from the registry, not from reading and citing documents (au-live-2 lesson).

**Automatic organization:** in the organization store's alarm, never blocking a save: one Cloudflare Clef-flash decision call (category, information type, the site among the project's sites) and, unless the user titled it, one small generative call (`@cf/mistralai/mistral-small-3.1-24b-instruct`: title, summary, tags), concurrently. Results are applied without approval; uncertain answers stay empty; fields the user edited are never overwritten; a failed call leaves the item usable. Both are utility runs on the pilot envelope (reservation bounded by the truncated input; settled from `input_tokens`/`prompt_tokens`; a failed call counts its reservation, which does not block the envelope). Models never decide access, blinding, safety, deviation, eligibility, applicability or approval.

## Monitoring Intelligence (built 2026-12-11, company-test, schema 15)

One CRA workflow over what already exists; no new agent.
- **Visits** are approved site-level visit milestones (SIV, MV, COV, or site-visit category), with planned, revised and actual dates. 모니터링 lists upcoming and completed visits; a visit page gathers, within the reader's sites, the site's open issues and actions, recent Contact Logs and decisions, published Q&A, notes, recordings, earlier and later visits, the documents made for the visit and its conversations.
- **Steps** are ordinary conversations linked to the visit, each started with the visit's registry facts (site, type, dates, deadlines) so Think need not read documents to identify them: preparation (checklist from the MP, protocol and SOP plus the site's open records, Q&A and notes), after the visit (the site's transcripts since the visit attached; proposals for Contact Logs, record updates and the milestone's actual date, nothing completed without evidence), MVR and follow-up letter drafts (company templates through document production; drafts, formal review and approval in the Document Workspace).
- **Report deadlines** are computed in code from the project's own rules (MVR draft, final MVR, follow-up letter; working or calendar days; the project's holiday calendar), set by a member with record-approval rights and citing their source document; "MP에서 찾기" asks Mira to find them with quotations. No built-in 10/15/20-day values; without rules or an actual visit date nothing is computed. The CRA records dated steps (MVR submitted, approved, follow-up letter sent, not later than today); each deadline shows done, done late, due or overdue.
