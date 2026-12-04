# Product Foundation slice 1 checkpoint (2026-12-04)

**Status: Product Foundation Slice 1 — Implemented, Independent Review and Acceptance Pending.**

Slice 1 is **not** accepted, production-ready, clinically validated or deployed. The deployed environment is unchanged: `mira-dev` echo `0e3ae6b9-d9bf-4c63-bb57-bff8a4283ab3`, with paid execution off, Think off, `MIRA_SEED_SETUP` off and `MIRA_EXECUTION_POLICY` unset.

**Review target:** `f4d29b8`, relative to the approved plan `dcb462d`. This checkpoint is a separate, documentation-only commit.

This document consolidates the state of the project. It does not replace the detailed sources it links to: [plan](product-foundation-implementation-plan.md) (§16 is the implementation record), [decisions](../decisions.md), [limitations](../limitations.md#product-foundation-slice-1-implemented-locally-2026-12-04), [architecture](../architecture.md#product-foundation-approved-2026-12-04-slice-1-implemented-independent-review-and-acceptance-pending), [development](../development.md#product-foundation-slice-1-local-not-deployed), [deployment checklist](../deployment-checklist.md) and [handoff](../handoff.md).

## 1. Development history

**Core System development (to 2026-12-04).** Mira 2.0 was built and evaluated as a Core System of three execution systems, used in a private developer Studio on synthetic data:

| System | Role |
| --- | --- |
| Think | Context, discovery, planning, proposals |
| Claude Code Harness | Writer and Revision |
| Judge | Independent review |

It was built on Cloudflare Workers, Durable Objects, R2 and Containers. The bounded demonstrations are recorded in the [handoff milestones](../handoff.md#milestones-and-evidence):
- Timeline;
- the interactive Studio;
- SIM-DAL original-document access;
- agent-authored Skills;
- SIM-LINDEN and SIM-ORCHARD document production;
- S1 to S3.

The Core System readiness review found F1 (the cancellation race), F2 (elements as a veto) and F3 (revision binding display). These were corrected and independently verified, with the final F1 correction in `e645b88` deployed as echo `0e3ae6b9`. **Disposition:** Core System readiness is closed (ADR-57 §3). Product Foundation development is approved for synthetic/internal data only. Real clinical data and production use stay unauthorized.

**S4 integrated evaluation (ADR-57 §1–2, §4).** The developer-shareable summary was used. The owner-only report, answer keys and sealed scoring materials were not accessed.
- **Company Knowledge** is adopted for the tested uploaded-document Judge path only:
  - the knowledge-enabled runs found 4/4 grounded procedural defects against 0/4 in the controls, with fewer false confirmations in every cross-arm comparison;
  - the tested combination (originals, C3 task roles, requirement elements and review guidance) is preserved as a whole;
  - no causal effect is claimed for any single component, and no validated use is claimed for other workflows.
- **Overall S4 acceptance is withheld:**
  - the VEILWATER required reply-route omission stands;
  - the DUSKMARSH selection requirement is unmet (the authorized revision scope was executed correctly, without acceptance credit);
  - S4 is not rerun and its criteria are not relaxed.
- **Preserved limitations:**
  - partial blinding;
  - deployment identity taken at capture time, not at run start;
  - four planned paths not exercised;
  - no same-input direct-model comparator;
  - L12 deviation D2;
  - L13 is diagnostic only;
  - all frozen scoring criteria and historical evidence.

**Transition (ADR-57 §5–6).** Core System correction work ended. The VEILWATER omission became the required-content correction, carried into the first document-production slice. Product Foundation proceeds as user-facing vertical slices. Studio stays the developer and evaluation environment.

**Product Foundation commits:**

| Commit | Content |
| --- | --- |
| `dcb462d` | Implementation plan refined and **approved** (ADR-58): information architecture, feature mapping, entity model, roles and permissions, tenant isolation, role-aware layouts, three slices, required-content correction (§11) |
| `c6d22d4` | **Slice 1 implementation** (local): Access-verified identity, per-organization system of record, document registry, private conversations, per-role execution policy, required-content correction, draft review and audited draft export, `/app` page; ADR-59 and ADR-60 recorded |
| `c8d3802` | **Safe-update requirements** (ADR-61) and run-start execution provenance for Writer, Judge and Revision runs |
| `f4d29b8` | **Pre-acceptance corrections:** product document reader restored, required-content verification semantics (assessment schema 2), conservative-revocation UI text, Think and usage provenance with admission vs continuity, [deployment checklist](../deployment-checklist.md); ADR-61 accepted |

## 2. Current product architecture

Implemented behaviour unless marked as **direction** (recorded, not built).

- **Execution systems:**
  - Think (Workers AI / AI Gateway, inside an experiment envelope) proposes and reads;
  - the Claude Code Harness Writer produces the DOCX, in echo or paid mode;
  - Judge and Revision are unchanged from the Core System and are not yet reachable from the product (slice 2).
- **Execution policy:**
  - `MIRA_EXECUTION_POLICY=per-role` gates Think and the Writer independently, and Think never authorizes Writer execution;
  - unset (the deployed default) keeps the legacy coexistence gate, under which a Writer start is refused while Think is on.
- **Authentication and identity:**
  - every `/api/app/*` request verifies the Cloudflare Access application token (RS256, issuer, audience, expiry);
  - a global `Directory` Durable Object binds the Access issuer and subject to Mira's own stable user ID;
  - membership comes only from explicit, email-bound, single-use invitations, never inferred from an email or domain;
  - Supabase Auth is not used (ADR-59).
- **Storage:**
  - one SQLite `OrganizationStore` Durable Object per organization holds members, projects, sites, assignments, the document registry, conversations, reviews, audit and usage (versioned schema, now v2);
  - document bytes are in R2 under `org/<orgId>/d/<docId>/<versionId>/`;
  - product cases and runs reuse the existing `CaseLedger`, `ProjectAgent` and `DocumentAgent` objects.
- **Authorization:**
  - organization roles (owner, admin, member) and fixed project roles (pm, lead_cra, cra, reviewer, contributor, viewer) map to separate actions: read, register, assistant use, execution approval, draft review, export, share, membership, site management, audit and usage;
  - access is deny by default;
  - site-limited roles read only assigned sites;
  - blinded documents need an unblinded grant from a delegated authority, never a self-grant;
  - organization admins and platform operators get no clinical content.
- **Document Registry:**
  - immutable versions with SHA-256, scope (project, site or user) and kind (source, template or draft);
  - `derived_from` provenance: a version is readable only if all its sources are readable;
  - sharing promotes a draft only to the narrowest common source scope.
- **Conversations and derived artifacts:**
  - private per user, backed by a product case whose files reference exact registry versions;
  - every operation re-checks membership, permission and source readability;
  - on revocation a conversation is locked permanently;
  - deletion hides the conversation (storage purge is not built);
  - Writer output is published once as the user's personal derived draft, with the required-content assessment, content review records and an audited draft export.
- **Studio separation:** Studio and admin routes treat product (tenant) cases and runs as unknown. The case engine is reached only internally, after product authorization.
- **Shared Knowledge and Context (direction, ADR-60 and architecture):**
  - four logical domains (Company, Project and Institution Knowledge, and Operational Records) shared by Think, Harness and Judge through common authorization, provenance, version and applicability contracts;
  - slice 1 routes every source through one registry identity and one authorization check that later domains reuse;
  - no other domain is implemented.

## 3. Product and infrastructure decisions

| Decision | Content | State |
| --- | --- | --- |
| [ADR-58](../decisions.md#adr-58-product-foundation-approval-and-slice-1-design-owner-decisions-2026-12-04) | Plan approval: information architecture, per-organization store, authorization principles, tenant and scope integrity, slice 1 scope ending at a reviewable draft and audited draft export, per-role gate, required-content correction, acceptance criteria | Implemented in slice 1 (review pending) |
| [ADR-59](../decisions.md#adr-59-irb-watch-integration-direction-and-authentication-provider-owner-decision-2026-12-04) | Cloudflare Access stays the authentication provider. IRB Watch becomes an independent **Institution Data Service**. **My IRB** (cross-project: followed institutions, notices, forms, schedules, subscriptions) sits beside **Project › Regulatory / IRB** (study-specific records); both reference one Institution identity. Data ownership is split, with two independent authorization boundaries through a read-only connector. | Recorded only |
| [ADR-60](../decisions.md#adr-60-shared-product-foundation-and-cloudflare-account-portability-owner-constraints-2026-12-04) | **Shared foundation:** future knowledge and operational records (contact logs, open issues, Institution Knowledge, EDC, email, NAS) extend existing capabilities and are not isolated systems. **Portability:** the future company-owned Cloudflare account gets a fresh deployment; no account or Access identifiers in code. | Constraint; inventory and checklist written |
| [ADR-61](../decisions.md#adr-61-safe-application-updates-while-users-are-active-owner-operational-constraint-2026-12-04) | Separate environments, backward compatibility, no unnecessary container rollouts, run provenance, integrity across interruptions, drain requirement, rollback does not revert data | **Accepted** (with `c8d3802`); drain and deploy-during-run verification are prerequisites for operational use, not for synthetic slice 1 acceptance |

## 4. Slice 1 implementation status

**Intended CRA workflow (synthetic data):**
1. An operator bootstraps an organization and the owner's invitation.
2. The user signs in through Access and accepts the invitation.
3. Admins invite members; a PM sets up the project, sites, assignments and unblinding.
4. Members register project or site documents.
5. A CRA opens a private conversation with chosen sources.
6. Think proposes a site-facing letter with a required-content contract and may read the originals.
7. The CRA approves the exact proposal and the Writer runs.
8. The draft is published as the CRA's personal derived version with the assessment.
9. The CRA records a content review and exports the draft for review (audited, labelled DRAFT), and may share it to the narrowest permitted scope.

Nothing is represented as approval, issue, release or transmission.

| Category | Items |
| --- | --- |
| **Implemented and locally tested** | Access token verification and identity binding; invitations; organization, project and site roles; assignments; unblinding delegation; registry and immutable versions; scope and derivation checks; private conversations; revocation lock; deletion (hide); Studio and admin guards for tenant cases; proposal approval and Writer start; draft publication with assessment schema 2; content review; audited export; sharing; usage and audit; product reader authorization; admission and settlement provenance |
| **Implemented, not independently reviewed** | Everything in `c6d22d4`, `c8d3802` and `f4d29b8`. The next step is the focused code review. No item is claimed as a verified success beyond its local tests, and none is claimed as a confirmed defect. |
| **Tested only with shims, stubs or fake containers** | Think and Writer are stubbed in `test:product`. The product reader path uses the real `DocumentAgent` reader code with a fake container. Durable Object SQL runs on `node:sqlite`, R2 is an in-memory map, and Access uses a locally generated RS256 key. Settlement-version continuity is shim-tested. |
| **Not deployed** | All Product Foundation code (migration `v3`, OrganizationStore schema v2) |
| **Not exercised through the product UI** | The `/app` page has not been driven in a browser against a running Worker; there is no browser-based owner acceptance yet |
| **Not verified through paid execution** | Paid Writer checks per document type (§11 acceptance: two or more synthetic document types on fresh fixtures, none of them VEILWATER, with a planted to-resolve item) and live Think in product conversations |
| **Deferred or not implemented** | Conversation storage purge; drain gate; rate limiting; tenant fields on run records; separate Work Session entity; Evidence Inspector and Interactive Task Resolution as separate components; "today's tasks"; per-run billing route; container timeout classification; formal approval and release (slice 2) |

**Pre-acceptance corrections (`f4d29b8`):**
- **Product document reader.** The reader's scope now comes from the case record. Before any container start, the Organization store re-checks:
  - that the conversation is open and owned by the user;
  - that the user still holds `assistant.use`;
  - that every source of the conversation is still readable (sites, private records, blinding);
  - that the exact key and digest are a source version of that conversation.

  Lifecycle protections are unchanged, and unsupported formats are refused as before.
- **Required content.** The Writer's report is separate from the platform's text check. The check reads the body, headers, footers, footnotes and endnotes, and reports `text_present` (with the parts), `text_absent`, `unverified` (never passed) or `not_applicable`. It makes no claim of placement, completeness or correctness.
- **Revocation.** The conservative behaviour is kept and explained in the UI.
- **Provenance.** Admission identity and runtime continuity are recorded separately.

## 5. Verification and limitations

**Latest results** (local, at `f4d29b8`; historical suites not rerun for this checkpoint):

| Suite | Result |
| --- | --- |
| `test:product` | 24/24 |
| `test:shim` | 72/72 |
| `test:think-rt` | 85/85 (two stale Writer-instruction version expectations from slice 1 corrected) |
| Original-reader suite | 22/22 |
| typecheck and dry-run check | Pass |
| Other focused suites | Pass: `test:unit`, `test:s3-contracts`, `test:studio-client`, `test:think-safety`, `test:selftest-shim`, `test:utility-shim`, `test:accounting`, `test:think-responses`, `test:timeline-b`, `test:dev-loop` |
| `test:e1-preservation` | Fails only on the recorded `runs/think-feasibility/raw/T01.json` working-copy hash; the committed blob matches ([limitations](../limitations.md#existing-evidence-integrity-issue-recorded-2026-12-04-not-investigated)). No evidence was modified. |

**Remaining gaps:**

| Gap | State |
| --- | --- |
| Conversation storage purge | Not built. **Mandatory before genuine multi-user use.** Deletion only hides the conversation; Think session content, the product case and run artifacts are retained. |
| Product reader with a real container | Not exercised. Covered only with a fake container. The tool is published only when `MIRA_THINK_ORIGINALS_ENABLED=true`. |
| Product proposal storage | The verbatim request object stays under `studio/<caseId>/work/requests/` (keyed by the product case and unreachable through Studio), not under the organization prefix |
| Required-content verification | Exact normalized text match of Writer-reported values only. Not read: comments, embedded objects, charts, images. Values under 4 characters are unverified. No placement, context, completeness or correctness check. Drafts from before schema 2 keep their body-only result. Human review is always required. |
| Organization usage accounting | Usage rows are upserted when the conversation owner opens the conversation, not pushed at settlement. `recorded_version` is the version that first recorded the row; admission identity is reached through `run_id`. |
| Drain mode | Not built (ADR-61 §6). Prerequisite for operational use. |
| Deployment during active runs | Not exercised. Durable Object deferral is at most 300 s against runs of up to 30 min. Prerequisite for operational use. |
| Rate limiting | None beyond Think and Writer budgets |
| Paid functional checks | Not run. Need separate authorization. |
| Production and real-data readiness | Not authorized. Prerequisites:<ul><li>enforced container egress isolation;</li><li>identity and access qualification;</li><li>conversation lifecycle and deletion (ADR-53 §6);</li><li>`MIRA_SEED_SETUP` activation prerequisite;</li><li>`agents` upgrade verification;</li><li>rotation and untracking of the development tokens (deferred security item).</li></ul> |

## 6. Roadmap

Every slice extends the same foundation (ADR-60). Later knowledge sources and operational records must become context for existing capabilities (drafting, review, Q&A, monitoring) through the shared registry, authorization and provenance contracts. They are not isolated feature systems. Detail: [plan §10–§13](product-foundation-implementation-plan.md#10-revised-three-slice-implementation-scope).

| Stage | Scope | State |
| --- | --- | --- |
| **Slice 1: Document Production** | Foundation (identity, tenancy, roles, registry, private conversations) plus the first complete document-production workflow, ending at a reviewable draft and audited draft export | Implemented; review and acceptance pending |
| **Slice 2: Document Review, Revision and Company Knowledge** | Registry documents reviewed against project evidence and an organization Company Knowledge library (the ADR-57 Judge path); findings with evidence; location approval, revision and independent re-review; formal approval and release; review queues; the unexercised S4 branches as acceptance fixtures | Planned, not started |
| **Slice 3: Project Operations and Operational Records** | Proposed work items from letters, notes and correspondence approved into Operational Records; Tasks & Issues, Calendar, Communications, Sites, Timeline; next-visit preparation; contact logs; persistent Interactive Task Resolution; PM portfolio from approved records | Planned |
| **My IRB and Institution Knowledge** | IRB Watch as Institution Data Service through a read-only connector; My IRB and Project › Regulatory / IRB (ADR-59) | Recorded direction, after slice 3 and on evidenced need |
| **Enterprise Connectivity** | Read-only NAS connector, registry freshness checks, per-site applicability with effective dates, email intake, EDC-export utilities | Recorded direction (plan §13) |
| **Other approved capabilities** | Backlog per ADR-58 §1 (Visit Window Calculator, Protocol Quick Reference, Protocol Screening Checklist, Protocol and ICF change comparison, Excel Log Reconciliation, Voice Memo to Work Record, Multi-format Information Output, Living Status Report, IRB Approval Letter Analysis); Evidence Intelligence, Interactive Task Resolution and Communication Intelligence as cross-cutting capabilities (architecture) | Unscheduled |

## 7. Next actions

1. **Independent, focused Product Foundation code review** of `f4d29b8` relative to `dcb462d`.
2. Correct material findings if necessary.
3. Verify their closure independently.
4. Prepare the selected Cloudflare account and Access configuration ([checklist](../deployment-checklist.md)).
5. Obtain explicit deployment and execution authorization (Think on, `MIRA_EXECUTION_POLICY=per-role`, optionally originals).
6. Conduct synthetic browser-based owner acceptance.
7. Conduct the authorized paid document-production checks.
8. Proceed to slice 2 after slice 1 acceptance.

Not authorized now: deployment, paid model calls, push, account or resource changes, real clinical data, production use, slice 2 work.
