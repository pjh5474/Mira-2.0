# Operational records and Monitoring Companion: Contact Log, Tasks and Issues, monitoring preparation

**Status.** Planned. Nothing on this page is built in the product. Scheduled as Slice 3 ([plan §10](../research/product-foundation-implementation-plan.md#slice-3-open-items-commitments-and-monitoring-preparation)); several related items are "Later" or backlog in the [feature mapping](../research/product-foundation-implementation-plan.md#3-feature-to-section-mapping).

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
| Contact Log | contact log drafting from pasted notes; one fact across several pastes | CRA 7, CRA 8 | Slice 3 |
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
