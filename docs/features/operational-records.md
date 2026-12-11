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
- owner identities: owners are names as stated, not members;
- notifications and overdue views beyond the due-date filter;
- semantic retrieval over records;
- the Timeline itself.

## Project Timeline (requirements recorded 2026-12-11; not built)

- **Sources:** study and site milestones, planned and actual visits, communications (approved Contact Logs), issues, actions and decisions, regulatory events and important document events.
- **No duplication:** entries reference their authoritative records and are never copied into a separately maintained timeline.
- **Views:**
  - Project Overview: aggregated progress, major milestones and critical open items;
  - Multi-site Timeline: selected sites as comparable swimlanes or a Gantt view;
  - Site Timeline: one site's detailed chronology.
- **Filters:** site, date range, event category, status and responsible CRA.
- **Date kinds:** planned, actual, occurrence, awareness, recording, approval and deadline dates stay distinct.
- **Scale:** indexed, site-scoped and date-ranged queries; server-side filtering with cursor pages; incremental detail loading; aggregation that respects authorization; virtualized rendering where lists get large.
  - Think retrieves on demand: structured queries for structured conditions, semantic retrieval for narrative content.
  - No new database, generic event framework or analytics layer.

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
| Timeline section | dated events and milestones | plan §2.2 | Later |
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
