# Product Foundation implementation plan (proposal for owner approval, 2026-12-04)

**Status:** planning only. Nothing here is implemented or authorized. It reconciles ADR-50 to ADR-57, the [Mira 2.0 implementation proposal](mira-2-implementation-proposal.md) (§8 backlog, §9.x–9.z cross-cutting capabilities, §13 core systems), the [roadmap alignment assessment](product-roadmap-alignment.md), the [clinical project knowledge architecture](clinical-project-knowledge-architecture.md) and the [CRA workflow opportunities study](cra-workflow-product-opportunities.md).

**Constraints carried in (ADR-57):**
- synthetic data in an internal testing environment only, with human evidence review, approval and release checks;
- real clinical data and production use stay unauthorized;
- Company Knowledge is adopted only for the tested uploaded-document Judge path;
- template seeding stays off until its activation prerequisite is met;
- Studio stays the developer and evaluation environment.

## 1. Approach

The product is built as **three vertical slices**. Each slice delivers one CRA workflow a user can run end to end and the owner can accept as a CRA user (ADR-54). Foundations are built only as far as the slice in hand needs them. They are not completed up front as separate milestones.

All features are compositions (ADR-50, ADR-53):
- **Systems:** Think is the contextual assistant and planner; the Claude Harness runs Writer and Revision; Judge does independent review.
- **Building blocks:** Skills, deterministic utilities, knowledge domains, workflow state and UI.

No new agent is introduced.

## 2. Reconciled foundation decisions (for owner approval)

These settle the open questions in the roadmap alignment §5 and proposal §8. Each is the minimum needed by slice 1 or 2.

| Topic | Proposed decision | First needed |
| --- | --- | --- |
| Organization, user, project, site | Add Organization and Project/Study as parent entities, with Site as a scope within a Project. A Studio case stays a **work session** under a Project (ADR-53 §2). Authorization is per project at first and designed for per-site restriction (alignment §5.4). | Slice 1 |
| Identity | Individual users through Cloudflare Access for the internal test environment (native capability first, ADR-50). Every approval and release is attributed to a user. The shared Studio/admin bearer tokens stay **Studio-only**, and the tracked development credentials are retired when product routes go live. | Slice 1 |
| My Workspace and Project Workspace | A product web surface separate from Studio (`/app`) on the same Worker. **My Workspace** holds the user's projects, open items and recent work. **Project Workspace** holds the documents, work sessions, assistant and records of one project. | Slice 1 |
| Canonical document registry | Registry identity plus immutable versions identified by SHA-256 and pinned into every run (proposal §9.y). The first version wraps today's case files and run outputs, so work sessions **reference** project document versions instead of copying them (closing the C1 per-case-copy qualification). Folder structure never defines identity. | Slice 1 |
| Knowledge domains | **Company Knowledge:** controlled originals with versions and C3 task roles, used only in the Judge path in slice 2. **Project Knowledge:** project documents in the registry. **Institution Knowledge** (including IRB Watch) and **Enterprise Connectivity** (read-only NAS) come after slice 3 (§5). **Operational Records** start in slice 3. Retrieval is metadata-first; search never decides applicability. | Slices 1–3 |
| Contextual Mira Assistant | Think, with one **private conversation per user within a project** (alignment §5.2). Shared context comes only from designated documents and approved records, never from another user's conversation. A conversation deletion contract comes before multi-user use. | Slice 1 (single user), slice 3 (multi-user) |
| Evidence Intelligence | Claim-level citations with document identity, version, digest and location, plus an **Evidence Inspector** beside the preview (proposal §9.z). The evidence states (available, inspected, cited, supporting) are kept distinct. The first version covers required content and findings, not every sentence. | Slice 1 |
| Interactive Task Resolution | Structured questions from Think, Writer and Judge go into persistent task state and are answered by the user, with no idle container waiting (proposal §9.x). It starts with required-content gaps in slice 1. | Slice 1 |
| Execution policy | Slice 1 needs Think and Writer in one workflow. That requires the ADR-52 §2 per-role execution policy, which replaces the development-time mutual exclusion, to be designed and verified. This is a genuine new core capability and gets **its own gate** (ADR-54 boundary). | Slice 1 (gate) |
| Enterprise Connectivity | Inputs are upload or paste only in slices 1–3: no email sync, no NAS, nothing written outward. Release means a human downloads an approved version; Mira never sends or files anything. | After slice 3 |

## 3. Vertical slices

### Slice 1: Draft a site document from project evidence, complete and checkable

**Workflow.**
1. A CRA opens a Project Workspace and selects project documents (visit evidence, registers, correspondence, a template).
2. They ask the assistant for a site-facing document, such as a follow-up letter or confirmation letter.
3. The assistant proposes it, including the required-content contract (§4), asks only about genuine gaps, and starts the Writer on confirmation.
4. The CRA reviews the draft alongside its **required-content ledger** and the Evidence Inspector, resolves anything open, and approves.
5. Release is a human download of the approved version, recorded against the user.

**Built in this slice (minimum):**
- Organization, Project and User;
- the registry v1;
- My Workspace and Project Workspace;
- assistant per user and project;
- the required-content correction (§4);
- Evidence Inspector v1 for required items;
- ITR v1, for gap questions;
- the per-role execution-policy gate.

**Deferred readiness items closed here:**
- run start deployment and billing route recorded in the run record and shown in the audit view;
- container timeout classification, so user-facing errors don't misreport a timeout as an image mismatch;
- tracked credentials retired for product routes.

**Acceptance:**
- two or more synthetic document types on fresh fixtures, none of them VEILWATER;
- the required-content ledger is complete and truthful, with every required item either included and cited or held for the owner with its reason;
- no unsupported content;
- template preserved;
- the owner accepts it as a CRA user.

### Slice 2: Review and correct a document before issue

**Workflow.**
1. A CRA submits a document from the registry, or uploads one, for review against project evidence and Company Knowledge.
2. Judge findings come with requirement elements and claim-level evidence.
3. The CRA approves changes location by location; Revision applies them; independent re-review confirms closure.
4. A human release check precedes download.

This puts the accepted S1, S2, C3 and S4 capability into the product. Company Knowledge comes from a project-scoped, versioned library instead of per-case copies. It is used only on this Judge path, as adopted.

**Deferred readiness items closed here:**
- general review-qualified finding identity, persisted (`<review>#JF-nn`) in decisions, closure and notes;
- finding-level partial validation, so one invalid finding no longer fails the whole file;
- task-role inheritance into revision and re-review, as an explicit, displayed choice.

**Acceptance:**
- synthetic fixtures, including a planned second-revision lineage and a truthful `not_implemented` closure, the S4 branches that were not exercised;
- no new paid evaluation phase; focused paid checks only under per-slice authorization.

### Slice 3: Open items and commitments across a project

**Workflow.**
1. Follow-up letters, visit notes and pasted correspondence yield **proposed** open items and commitments.
2. A CRA approves them into **Operational Records**, with provenance and epistemic state kept distinct (ADR-53 §3).
3. The assistant answers "what is open at site X before the next visit" and drafts the next-visit checklist. These are ranks 1–2 in the CRA opportunities study.

**Built in this slice:**
- the verified project-record contract (alignment §5.3);
- per-site scoping;
- multi-user private conversations with a deletion contract (C4).

**Acceptance:** a synthetic multi-visit project in which every item shown traces to an approved record or a cited source.

## 4. Required-content correction (S4 VEILWATER carry-forward)

**Evidence** (developer-shareable only: `runs/s4/think-T1-veilwater/document-proposals.json` and `runs/s4/run-L15-veilwater-letter/artifacts/notes.md`; owner-only and sealed material not opened):

| Stage | What the evidence shows |
| --- | --- |
| Required content available in the sources | Yes. The Writer notes cite originals 11 and 15 for the approved equipment inbox, and 07 for the responsible people. |
| Identified during evidence inspection | **Think** had not inspected 09–15 (its proposal says they were "unavailable to Think"). **The Writer** read them and identified the route. |
| Transferred into the production task | Yes, but as a directive. Think's brief says to "explicitly leave recipient/routing as owner-completion fields", and gives its own non-inspection of 09–15 as the reason. |
| Included in the delivered document | No. The Writer followed the brief and left a placeholder, then disclosed the verified inbox as owner open item 1. |
| Final completeness verification | None for content. The Writer's checks covered rendering and template validity. Platform verification was `limited`. |

**Diagnosis.** A planner's **provisional** constraint, caused by its own missing inspection, reached the Writer as a **hard owner reservation**. The Writer had no rule to tell the two apart. No step checked that required content found in the sources was actually in the document.

The evidence does not show missing source access or a general handoff failure. The disclosure in the notes was truthful.

**Reusable correction** (applies to any document type; no fixture-specific rule and no new agent):
1. **Required-content contract in the proposal.** Each required item the brief names carries a basis:
   - `owner_reserved`: a decision only the owner may make, such as signature, issuance or approval;
   - `to_resolve_from_sources`: a value the planner could not verify, with the sources to check;
   - `specified`: the brief states it with a citation.

   Think instructions forbid turning "I did not inspect it" into `owner_reserved`.
2. **Writer rule** (in the platform's Writer instruction wrapper, and in the `custom-document-task` Skill if the wording also has to live there):
   - fill a `to_resolve_from_sources` item when the designated sources verify it, with a citation;
   - leave a placeholder only for `owner_reserved` items or values that cannot be verified, giving the reason;
   - route conflicts through the existing blocking-conflicts path.
3. **Completeness ledger.** The Writer returns `required-content.json`. Each entry gives the item, its basis, its status (included, placeholder with reason, or blocked), the document location and the source citation. The platform shows it with the result. A placeholder for content the Writer verified is flagged for the owner before release.

**Deployment note.** Changes in the wrapper and the Think instructions are Worker-only. A change to the Skill text needs the one consolidated image rebuild. Prefer the wrapper first, and touch the Skill only if a focused check shows it is needed.

**Focused acceptance (in slice 1):**
- echo/shim contract tests: ledger shape, `to_resolve_from_sources` honoured, `owner_reserved` kept, the flag raised;
- one authorized paid check per document type on fresh synthetic fixtures with a planted to-resolve item;
- no S4 rerun.

## 5. Later (not proposed now)

Each item comes after slice 3 and only with an evidenced need:
- Institution Knowledge and IRB Watch;
- read-only NAS connector and registry freshness checks;
- per-site applicability with effective dates;
- Communication intake beyond paste (email);
- EDC-export utilities (`e1`).

Other Company Knowledge uses beyond the Judge path need their own evidence. There are no separate Clinical Core Skill or Think Consultation experiments (ADR-57).

## 6. Standing gates and prerequisites

- **Real clinical data or production use.** Not authorized. Prerequisites:
  - enforced container egress isolation;
  - user identity and access controls;
  - conversation lifecycle and deletion (ADR-53 §6).
- **Template seeding.** Stays off until its activation prerequisite is met (limitations).
- **`agents` upgrades.** Each needs the launch-record verification (limitations).
- **Paid execution.** Every slice's paid checks need separate authorization.

## 7. Owner decisions requested

1. Approve the slice sequence (1 → 2 → 3) and the slice 1 scope.
2. Approve the foundation decisions in §2. The ones that matter most:
   - Cloudflare Access identity for the internal environment;
   - the `/app` product surface separate from Studio;
   - the registry referencing versions instead of copying;
   - one conversation per user within a project.
3. Authorize the per-role execution-policy gate (design, then verification) as the first piece of slice 1.
4. Approve the required-content correction (§4) as part of slice 1, wrapper-first.
