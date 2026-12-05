# Product Foundation implementation plan (approved 2026-12-04; slice 1 implemented, independent review and acceptance pending)

**Status:** approved by the owner on 2026-12-04 with clarifications ([ADR-58](../decisions.md#adr-58-product-foundation-approval-and-slice-1-design-owner-decisions-2026-12-04)). Later decisions on the same day: IRB Watch as a future Institution Data Service ([ADR-59](../decisions.md#adr-59-irb-watch-integration-direction-and-authentication-provider-owner-decision-2026-12-04)), and shared-foundation and account-portability constraints ([ADR-60](../decisions.md#adr-60-shared-product-foundation-and-cloudflare-account-portability-owner-constraints-2026-12-04)). The clarifications are folded into the sections below; [§16](#16-slice-1-as-implemented-2026-12-04) records what slice 1 implements. Where an earlier sentence and §16 differ, §16 and ADR-58 govern.

This plan reconciles:
- ADR-50 to ADR-57;
- the [Mira 2.0 implementation proposal](mira-2-implementation-proposal.md): the §8 backlog, the §9.x–9.z cross-cutting capabilities and §13 on core systems;
- [architecture](../architecture.md#roadmap) (core systems, knowledge domains, composition);
- the [roadmap alignment assessment](product-roadmap-alignment.md);
- the [clinical project knowledge architecture](clinical-project-knowledge-architecture.md);
- the [CRA workflow opportunities study](cra-workflow-product-opportunities.md).

**Refinement (2026-12-04).** This version refines the three-slice plan of `eddd037`. It adds:
- the long-term information architecture;
- the feature-to-section mapping;
- the multi-tenant entity model;
- roles and permissions;
- tenant isolation;
- role-aware layouts.

It also revises slice 1 so that the decisions that are hard to change later are made now. It is not a new development phase.

**Constraints carried in (ADR-57):**
- synthetic data in an internal testing environment only, with human evidence review, approval and release checks;
- real clinical data and production use stay unauthorized;
- Company Knowledge is adopted only for the tested uploaded-document Judge path;
- template seeding stays off until its activation prerequisite is met;
- the `agents` upgrade verification still applies;
- Studio stays the developer and evaluation environment.

All Core System readiness decisions and S4 limitations are unchanged.

## 1. Approach

- **Workspace-first.** Mira is a workspace-first clinical research application, not a chat application or a set of separate AI tools. The contextual **Mira Assistant** (Think) appears inside the workspace the user is in. It acts on that workspace's authorized context, and its results become drafts, proposals or work items there.
- **Built in vertical slices.** Each slice is one end-to-end CRA workflow the owner can accept as a CRA user (ADR-54).
- **Hard-to-change decisions first.** Identity, tenancy, ownership, scope and document identity are decided and built in slice 1. Everything else is built only when a slice needs it.
- **No placeholder pages.** No empty page is built just to fill the long-term navigation.
- **Compositions, not agents.** Features are compositions (ADR-50, ADR-53):
  - Think plans and converses, the Claude Harness writes and revises, Judge reviews independently;
  - Skills, deterministic utilities, knowledge, workflow state and UI make up the rest.

  No new agent and no generalized permission engine.

## 2. Product information architecture

### 2.1 Global navigation (long term)

```
Mira ─┬─ My Workspace      today's work for me: assigned sites, my tasks, drafts, review requests, deadlines
      ├─ Portfolio         across my projects: status, risks, delays, review queues (PM-oriented)
      ├─ Projects          list → Project Workspace (2.2)
      ├─ Documents         every document version I may see, across projects (a filtered view of the registry)
      ├─ Tasks & Issues    every work item I may see, across projects (a filtered view of project records)
      ├─ Calendar          visits, deadlines, IRB dates and expiries I may see (a filtered view of dated records)
      ├─ Knowledge         Company Knowledge (my organization) and Institution Knowledge
      ├─ My IRB            followed and assigned institutions: directory and contacts, IRB notices, forms and their versions,
      │                    review schedules and deadlines, personal subscriptions and notifications (ADR-59; cross-project)
      ├─ Clinical Toolkit  utilities that run on documents I choose (timeline, comparisons, checks)
      └─ Administration    organization only: members, access, organization knowledge, policies, integrations, usage, audit

Studio (separate application, developer and evaluation only; own credentials; never a product route)
```

**Navigation grouping (approved).** One common layout for CRA, PM and Admin. Navigation is permission-aware and grouped where useful into **Workspace** (My Workspace, Projects), **Resources** (Documents, Knowledge, My IRB, Clinical Toolkit) and **Management** (Administration items the user holds). Default views depend on the user's roles. Empty future pages are never shown.

**My IRB vs Project › Regulatory / IRB (ADR-59).** My IRB is a cross-project institutional information workspace. Project › Regulatory / IRB is the study-specific operational workspace for actual study and site regulatory activities. Both reference the same Institution identity and Institution Knowledge; neither keeps a duplicate copy of institutional data.

**Documents, Tasks & Issues and Calendar are views, not separate stores.**
- Each is a query over the records owned by projects (and, for Knowledge, by the organization).
- The query is filtered by the caller's memberships, site assignments and blinding permission.
- There is no second copy of the data.

### 2.2 Project Workspace

```
Project ─┬─ Overview          status, open risks, upcoming visits and deadlines, recent decisions
         ├─ Sites             study sites (institution + site number), assignments, site status
         ├─ Documents         project and site documents, versions, applicability; drafts and reviews
         ├─ Communications    correspondence and contact logs (paste/upload first; email later)
         ├─ Monitoring        visit preparation, confirmation and follow-up letters, visit outcomes
         ├─ Regulatory / IRB  submissions, approvals, institution requirements (IRB Watch later)
         ├─ Tasks & Issues    open items, commitments, issues, actions
         ├─ Timeline          dated events and milestones (Document Timeline utility as input)
         └─ Team              project members, project roles, site assignments
```

**Mira Assistant placement.**
- A side panel in My Workspace, in the Project Workspace and its sections, and beside a document.
- Its context is the current scope: user, organization, project, site and document. The server sets it; the model never chooses it.
- Each user has their own private conversations (§6). The assistant can **propose** documents, work items and records. It never creates approved records itself.

**Studio** stays a separate developer and evaluation environment (ADR-53). It keeps its own tokens and its case model, and is never linked from product navigation.

## 3. Feature-to-section mapping

The table below maps the established inventory:
- the six capability groups (ADR-53);
- the §8 feature backlog;
- the cross-cutting capabilities;
- the 22 low-effort, high-value features and §4 inventory of the CRA study;
- the owner's discovery list (Contact Log automation, email integration, EDC-assisted in-house monitoring, pre-visit checklists).

"S1–S3" are the slices in §10. "Later" means designed into the IA but not scheduled, and built only with evidenced need. Nothing is dropped.

| Feature (source) | Capability group | Product section | Core systems | When |
| --- | --- | --- | --- | --- |
| Site-facing document drafting with required-content ledger (VEILWATER correction; CRA 4 confirmation letter, 5 follow-up from visit notes) | Document | Project › Monitoring / Documents; My Workspace › Drafts | Think, Harness | **S1** |
| Smart template selection (§8) | Document | Project › Documents | Think + registry | **S1** (template from registry) |
| Evidence Inspector, claim-level citations (§9.z) | cross-cutting | beside any document or finding | — | **S1** v1 (required items), S2 (findings) |
| Interactive Task Resolution (§9.x) | cross-cutting | Assistant panel; My Workspace › Questions for me | Think | **S1** v1 (gaps), S3 (persistent) |
| Project-aware Q&A (§8) | Project | Assistant in Project Workspace | Think | **S1** (scoped to the user's project documents) |
| Review any document; approve, revise, re-review (S1–S2) | Document | Project › Documents › Review; My Workspace › Review requests | Judge, Harness | **S2** |
| Company Knowledge in review (ADR-57 adoption) | Document / Knowledge | Knowledge › Company; used by review | Judge | **S2** |
| Report vs follow-up letter cross-check (CRA 6) | Monitoring | Project › Monitoring | Judge | S2 (as a review type) |
| Open items and commitments; awaiting reply and self-made promises (CRA 1; §8 open-issue tracking) | Workflow / Communication | Tasks & Issues; Project › Tasks & Issues | Think | **S3** |
| Prior open items checklist for this visit (CRA 2); pre-visit preparation pack (CRA 3; discovery: pre-visit checklists; §8 monitoring preparation) | Monitoring | Project › Monitoring | Think + clinical Skills | **S3** |
| Contact Log drafting (CRA 7; discovery) | Communication | Project › Communications | Think, Harness | **S3** (from pasted notes) |
| One fact, several pastes (CRA 8) | Communication | Project › Communications | Think | S3 |
| Next actions and deadline awareness (§8) | Workflow | My Workspace; Calendar | Think | S3 (from approved records); proactive `schedule()` later |
| Files received: placement and gaps (CRA 9) | Document | Project › Documents | Think + registry | Later |
| Expiry and latest version (CRA 10) | Document | Calendar; Project › Team / Documents | utility | Later |
| Amendment: site actions only (CRA 11); re-consent candidates (CRA 12); change-impact analysis (§8) | Regulatory | Project › Regulatory / IRB | Think, Harness, utility | Later |
| Queries into site language (CRA 13) | Monitoring | Project › Monitoring | Think | Later |
| Drug accountability arithmetic (CRA 14) | Clinical Toolkit | Clinical Toolkit; Project › Monitoring | `e1` utility | Later |
| SAE minimum information check (CRA 15) | Clinical Toolkit | Clinical Toolkit | Judge / utility | Later |
| Handover packet (CRA 16) | Workflow | Project › Team | Think | Later |
| Pre-inspection gap list (CRA 17) | Workflow | Project › Overview | Think | Later |
| Report skeleton with unseen sections left blank (CRA 18) | Monitoring | Project › Monitoring | Harness | Later |
| PM cross-site summary (CRA 19); sponsor reporting; project health and daily briefings (§8) | Workflow | Portfolio; Project › Overview | Think over approved records | Later (needs S3 records) |
| Budget/payment status note (CRA 20) | Workflow | Project › Sites | Think | Later |
| Repeated issue flag (CRA 21); multi-site intelligence (§8) | Workflow | Portfolio | Think | Later |
| Site contact and role card (CRA 22) | Communication | Project › Sites / Team | records | S3 (site contacts as records) |
| Email integration (discovery) | Communication | Project › Communications | connector | Later (Enterprise Connectivity) |
| EDC-assisted in-house monitoring; EDC-export analysis (discovery) | Monitoring | Project › Monitoring; Clinical Toolkit | `e1` utility + Think | Later |
| Document Timeline (utility) | Clinical Toolkit | Clinical Toolkit; Project › Timeline | utility | Later (product exposure) |
| Clinical Skills: core, monitoring-follow-up, site-readiness, issue-deviation-capa | Clinical Toolkit | used by features, not a page | Skills | as features need them |
| Agent-authored Skills (owner-reviewed) | Administration | Administration › Policies (organization Skill approvals) | Think | Later |
| Institution Knowledge, IRB Watch (ADR-59: IRB Watch becomes the Institution Data Service; Mira the user-facing application) | Knowledge | Knowledge › Institutions; My IRB; Project › Regulatory / IRB | IRB Watch Connector (read-only service API) + Think discovery tools | Later |
| My IRB: followed institutions, directory and contacts, notices, forms and version history, schedules and deadlines, subscriptions and notifications, contextual assistant (ADR-59) | Knowledge | My IRB | IRB Watch Connector; user-scoped preferences in Mira | Later |
| Backlog (approval 2026-12-04, reconciled; no schedule): Visit Window Calculator | Clinical Toolkit | Clinical Toolkit; Project › Monitoring | utility | Backlog |
| Protocol Quick Reference; Protocol Screening Checklist | Project | Project › Documents; assistant | Think + registry | Backlog |
| Protocol and ICF change comparison | Regulatory | Project › Regulatory / IRB | Judge / utility | Backlog |
| Excel Log Reconciliation | Clinical Toolkit | Clinical Toolkit; Project › Monitoring | utility | Backlog |
| Voice Memo to Work Record | Communication | Project › Communications | Think (proposes records) | Backlog (after S3 records) |
| Multi-format Information Output | Document | any document | Harness | Backlog |
| Living Status Report | Workflow | Project › Overview; Portfolio | Think over approved records | Backlog (after S3 records) |
| IRB Approval Letter Analysis | Regulatory | Project › Regulatory / IRB; My IRB | Think, Judge | Backlog |
| Read-only NAS connector, registry freshness | Enterprise Connectivity | Administration › Integrations | connector | Later |
| Cross-capability consultation (TC) | cross-cutting | — | Think | not scheduled (ADR-57: no separate experiment) |

## 4. Entity relationship model (organization, user, project, site)

```mermaid
erDiagram
  USER ||--o{ AUTH_IDENTITY : "signs in as"
  USER ||--o{ ORG_MEMBERSHIP : has
  ORGANIZATION ||--o{ ORG_MEMBERSHIP : has
  ORGANIZATION ||--o{ PROJECT : owns
  PROJECT ||--o{ PROJECT_MEMBERSHIP : has
  USER ||--o{ PROJECT_MEMBERSHIP : has
  PROJECT ||--o{ STUDY_SITE : has
  INSTITUTION ||--o{ STUDY_SITE : "is the institution of"
  STUDY_SITE ||--o{ SITE_ASSIGNMENT : has
  PROJECT_MEMBERSHIP ||--o{ SITE_ASSIGNMENT : "assigned to"
  ORGANIZATION ||--o{ DOCUMENT : owns
  DOCUMENT ||--o{ DOCUMENT_VERSION : "immutable versions"
  PROJECT ||--o{ WORK_SESSION : contains
  PROJECT ||--o{ WORK_ITEM : contains
  USER ||--o{ CONVERSATION : "owns (private)"
  WORK_SESSION ||--o{ RUN : contains
  RUN }o--o{ DOCUMENT_VERSION : "pinned inputs and outputs"
  ORGANIZATION ||--o{ AUDIT_EVENT : owns
  ORGANIZATION ||--o{ USAGE_RECORD : owns
```

| Entity | Meaning and ownership | Key fields (direction, not schema) |
| --- | --- | --- |
| **User** | A person. Mira's own stable internal id; it outlives any authentication provider. A user can belong to several organizations (future SaaS: a consultant CRA). | `userId`, display name, status |
| **Auth Identity** | Binds a provider identity to a User, e.g. a Cloudflare Access subject plus email. It is never used as the domain id, and replacing the provider changes only this table. | provider, subject, `userId` |
| **Organization** | The tenant. It owns every customer record: projects, documents, Company Knowledge, conversations, runs, audit and usage. | `orgId`, name |
| **Organization Membership** | User in an organization, with an organization role (§5). | `orgId`, `userId`, orgRole, status |
| **Project** (Study) | A clinical project inside one organization. It is the primary scope for clinical content. | `orgId`, `projectId`, protocol identifiers, blinding flag |
| **Project Membership** | User in a project, with a project role and project-level attributes such as unblinded access (§5). The user's role may differ in each project. | `projectId`, `userId`, projectRole, `unblinded` |
| **Institution** | A real-world hospital or IRB. **Global reference identity**, owned by the platform: name, identifiers and public contact routes. Organization-private notes about an institution are Institution Knowledge owned by the organization, not fields on this entity. | `institutionId`, names, identifiers |
| **Study Site** | One institution's participation in one project, e.g. "Site 012 at Hospital X". Organization-private and project-scoped. Site-level documents and records hang here. | `projectId`, `studySiteId`, `institutionId`, site number, PI |
| **Site Assignment** | A project member assigned to a study site, e.g. a CRA monitoring Site 012. It drives "my sites" and site-scoped access when the project restricts by site. | `studySiteId`, `userId`, assignment kind |
| **Document** / **Document Version** | Registry identity plus immutable versions, each with a SHA-256 digest, R2 key, provenance and uploader. Owned by an organization, scoped by a **document scope** (organization, project or study site) and a **knowledge domain**; it can be marked blinded. Work sessions and runs **reference** versions; they never copy them. | `documentId`, `orgId`, scope, domain, `blinded`; version: `versionId`, sha256, key, effective dates |
| **Conversation** | A private Think conversation of one user in one context (My Workspace or a project). Never shared, and never promoted automatically into shared state. | `conversationId`, `orgId`, `userId`, context (`projectId` or none) |
| **Work Session** | Today's Studio *case*, as a bounded unit of work inside a project, such as "draft the Site 012 follow-up letter". It groups runs and proposals. | `sessionId`, `projectId`, optional `studySiteId`, creator |
| **Work Item** | An attributable project record (task, issue, commitment, open item) with provenance and an epistemic state: proposed, approved, evidence-supported or completed (ADR-53 §3). | `workItemId`, `projectId`, optional `studySiteId`, state, source refs |
| **Run** | One Think, Writer, Revision or Judge execution. It records the organization, project, session, user who authorized it, deployment, pinned input and output versions, and cost. | as today, plus `orgId`, `projectId`, `userId`, `deploymentId` |
| **Audit Event** | An append-only record of who did what, where and when: an approval, a release, a membership change or an access to a blinded document. | `orgId`, actor, action, target, scope, time |
| **Usage Record** | Cost and volume per run or turn, attributed to organization, user and project. It is the basis for future quotas and billing; nothing is billed now. | `orgId`, `userId`, `projectId`, `runId`, usd, tokens |

**Scope rule, applied everywhere.** Every record is owned by exactly one organization, except Institution, which is global reference data. Each record also has the narrowest scope that fits: organization, project or study site, or user-private for conversations and personal drafts. Access is decided from that scope plus the caller's memberships (§5). It is never decided from a path, a file name or a model argument.

## 5. Roles and authorization

**Four independent axes**, deliberately not one hierarchy:

1. **Platform role.** *Platform Operator* runs the service: deployment, health, abuse handling. It is separate from every customer organization and gives no access to customer content. Support access, if ever needed, is a time-boxed, audited grant made by the customer.
2. **Organization role** (per Organization Membership).
   - **Owner:** billing contact in the future, can transfer ownership.
   - **Admin:** members, organization policies, organization knowledge, integrations, usage and audit.
   - **Member.**
3. **Project role** (per Project Membership; it can differ per project).
   - **PM:** runs the project, its membership and site assignments.
   - **Lead CRA:** leads monitoring and can do everything a CRA can.
   - **CRA:** monitoring work on assigned sites.
   - **Reviewer/QA:** content review and formal approval.
   - **Contributor:** drafts and uploads; no approvals.
   - **Viewer:** read-only.
4. **Site assignment.** Optional per member. When the project sets *restrict by site*, CRA and Contributor access to site-scoped content follows the assignment. **Unblinded access** is a separate project-membership attribute that only a PM can grant, and every use of it is audited.

**Organization administration is not clinical access.** An organization Admin sees members, usage and audit metadata. To read a project's clinical documents, the Admin must be a member of that project. Private conversations are visible only to their owner. Blinded content needs the unblinded attribute. This holds for the Owner too.

**Four different approvals** are never merged:
- **Run approval:** authorizing an AI task and its cost.
- **Content review:** accepting findings or a draft as correct enough to proceed.
- **Formal approval:** recording that a document version is approved under the project's procedure. This is a recorded approval event, not an electronic signature, and no Part 11 claim is made.
- **External release:** a human downloads or sends an approved version. Mira never sends or files anything.

Each approval is an Audit Event with the actor, the target version digest and the scope.

**Proposed permission matrix** (✓ = allowed; ◐ = allowed within assigned sites when the project restricts by site; — = not allowed). Organization roles appear in the first two columns; the remaining columns are project roles. Org Admin and Owner have project rights only through a project membership.

| Action | Org Owner/Admin | Org Member | PM | Lead CRA | CRA | Reviewer/QA | Contributor | Viewer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Manage organization settings, members and policies | ✓ | — | — | — | — | — | — | — |
| Manage Company Knowledge (register versions, retire) | ✓ | — | — | — | — | — | — | — |
| Create a project | ✓ (and org policy may let Members) | policy | — | — | — | — | — | — |
| Manage project membership and roles | — (only as PM) | — | ✓ | — | — | — | — | — |
| Create study sites; assign members to sites | — | — | ✓ | ✓ assign only | — | — | — | — |
| Grant unblinded access | — | — | ✓ (audited) | — | — | — | — | — |
| Discover and read project documents | — | — | ✓ | ✓ | ◐ | ✓ | ◐ | ✓/◐ |
| Read blinded documents | — | — | with `unblinded` | with `unblinded` | with `unblinded` | with `unblinded` | — | — |
| Register or upload a document version | — | — | ✓ | ✓ | ◐ | — | ◐ | — |
| Read Company Knowledge | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Use the Mira Assistant (own private conversation) | ✓ (org scope) | ✓ (org scope) | ✓ | ✓ | ◐ | ✓ | ◐ | read-only questions |
| Approve an AI run and its cost (Writer, Judge, Revision) | — | — | ✓ | ✓ | ◐ | ✓ (review runs) | — | — |
| Authorize revision locations (approve findings for change) | — | — | ✓ | ✓ | ◐ | ✓ | — | — |
| Content review (accept a draft or findings) | — | — | ✓ | ✓ | ◐ | ✓ | — | — |
| Formal document approval | — | — | per project procedure | per procedure | — | ✓ | — | — |
| External release (download the approved version for sending) | — | — | ✓ | ✓ | ◐ | — | — | — |
| Create or propose work items | — | — | ✓ | ✓ | ◐ | ✓ | ◐ | — |
| Approve work items into project records; close issues | — | — | ✓ | ✓ | ◐ | — | — | — |
| View project audit events | ✓ metadata | — | ✓ | — | — | ✓ | — | — |
| View usage (organization, project, own) | ✓ all | own | project | own | own | own | own | — |

**Enforcement.**
- A small fixed role-to-permission table lives in code and is checked on the server for every product request. There is no policy engine and no custom roles; custom roles are deferred.
- The same check runs at every **agent and tool boundary**:
  - Think tools, document staging and retrieval resolve scope from a server-side session context (`orgId`, `projectId`, `studySiteIds`, `userId`, `unblinded`) and never from model arguments;
  - staging re-checks that the caller may read each pinned version at staging time;
  - a run's outputs are created under the run's scope.

## 6. Tenant isolation and data ownership

| Store | Isolation rule |
| --- | --- |
| **System of record** (memberships, project records, registry, work items, audit, usage) | **Approved: one SQLite-backed Durable Object per Organization.** It is the authoritative store for that organization's domain records, and authorization of organization content is decided at this boundary. It is a logical tenant boundary inside shared platform infrastructure, not dedicated physical infrastructure, and not complete tenant security by itself: route checks, R2 key discipline, tool and staging scope and the Studio/operator guards are the other layers. Schema is versioned, IDs are stable, and records are exportable; no sharding. A minimal **global directory** holds only stable user IDs, auth-identity bindings, organization discovery and public institution identities. Conversation and Run Durable Objects stay separate; bytes stay in R2 behind permission-checked routes. |
| **R2 objects** (document versions, run artifacts, staged sources) | New keys under `org/<orgId>/…`, written only by server code that has resolved the scope. Downloads go through permission-checked routes; no public or bucket-level URLs. |
| **Retrieval and search indexes** (when built) | Per organization: Company and Project Knowledge in that organization's own instances (per the knowledge architecture: one instance per study inside an organization; metadata filters are not an authorization boundary). Never a shared index filtered by tenant. |
| **Agent conversations** (Think) | One conversation DO per `(orgId, userId, conversationId)`, with project context recorded. The tools inside it are scoped by the server-side context. No conversation is readable by another user, including Admins. A deletion contract comes before multi-user use (C4). |
| **Source staging** | Only versions the authorizing user may read, pinned by digest, from that organization's prefix. The run record lists them. |
| **Artifacts and run records** | Every run carries `orgId`, `projectId` and `userId`; artifacts are written under the organization prefix and registered as document versions in the session's scope. |
| **Audit and usage records** | Append-only in the organization's store. Platform operators see aggregate operational metrics only. |
| **Platform-shared** | Skills, agent images, the Institution catalogue and public IRB Watch content. They contain no customer data. **Exception to fix before enabling seeding:** the template-seeding snapshot (`template-setup`) is one global Durable Object today, so before activation it must provably contain no tenant data, or become per organization. |

**Data ownership.**
- The organization owns its documents, records, Company Knowledge, conversations (each held privately by its user), runs and audit.
- Institution identity is global reference data. Organization knowledge *about* an institution belongs to the organization.
- Users are global identities. Their memberships belong to organizations.
- **Not now:** subscriptions, self-registration, payments, per-customer infrastructure. Usage records are attributed now so that quotas and billing can be added later without migration.

## 7. Knowledge domains and shared context

| Domain | Owner | Access scope | Registry relationship |
| --- | --- | --- | --- |
| **Company Knowledge** (SOPs, working files, templates) | Organization; **organization-specific**, never shared across tenants | All organization members may read it; Admins register and retire versions | Documents with scope = organization, domain = company; versioned, with effective dates; used by reference with C3 task roles |
| **Project Knowledge** (protocol, plans, guidelines, approved decisions) | Organization, project scope | Project members (site-restricted where configured; blinded where marked) | Scope = project or study site, domain = project; applicability by study, site and dates |
| **Institution Knowledge** (IRB forms, requirements, schedules, contacts; IRB Watch) | Shared institutional information permitted for reuse: **owned and maintained by IRB Watch** (ADR-59). Organization-private institution knowledge: the organization. Study and site regulatory records: the project. Personal follows, read states and notification preferences: the user, in Mira | Shared: authorized Mira members regardless of site assignment; organization notes: organization members; project records: project and site authorization | Referenced, not copied: original external identity, version, provenance, collection and effective dates and digests are kept; the exact source version is pinned when used in a task |
| **Operational Records** (contact logs, communications, monitoring records, issues, actions, milestones) | Organization, project or study-site scope | Project members, by site and blinding | Work items and records reference document versions as provenance; they are not documents themselves |

**Kept separate:**
- **Private conversations** belong to one user and are never shared project state.
- **Model output** (claims, extracted items, proposed work items) stays *proposed* until a permitted user approves it. The approval records the approver, the evidence references and the epistemic state.
- **Approval does not make a claim true** (ADR-53 §3).

Nothing moves from a conversation or a run into Operational Records without that explicit, attributable step.

## 8. Role-aware workspace layouts

These are deliberately simple. It is one workspace, and its default panels depend on the user's roles; it is not separate applications.

**CRA, My Workspace**
```
┌──────────────────────────────────────────────────────────────┬──────────────────┐
│ My sites: Site 012 (Proj A) · Site 031 (Proj A) · Site 007 (B) │  Mira Assistant  │
├──────────────────────────────┬───────────────────────────────┤  (my private     │
│ Today                        │ Upcoming (7 days)             │   conversation,  │
│ ▢ Confirm visit Site 012     │ 12/09 Site 031 monitoring     │   scope: me)     │
│ ▢ Answer: inbox for letter?  │ 12/11 GCP cert expires (S007) │                  │
├──────────────────────────────┼───────────────────────────────┤  "Prepare Site   │
│ Pending site responses       │ Drafts & review requests      │   012 visit"     │
│ Site 012 · CAPA plan · 9 d   │ Follow-up letter S012 · draft │                  │
│ Site 031 · ICF copy · 3 d    │ Report S031 · review by QA    │                  │
└──────────────────────────────┴───────────────────────────────┴──────────────────┘
```

**PM, Portfolio and Project Overview**
```
┌ Portfolio ─────────────────────────────────────────────────────────┬────────────┐
│ Project A  ▇▇▇▇▇░ 5/7 sites active · 3 risks · 2 overdue items      │ Assistant  │
│ Project B  ▇▇░░░░ 2/6 sites active · 1 risk                        │ (scope:    │
├ Review queue ───────────────────┬ Team & assignments ───────────────┤  Project A)│
│ Follow-up S012 · content review │ Kim (Lead CRA): S012, S031        │            │
│ Report S031 · formal approval   │ Lee (CRA): S007 · unassigned: S044│ "Draft     │
├ Risks & delays ─────────────────┴ Sponsor reporting ────────────────┤  sponsor   │
│ S044 activation +21 d · IRB pending │ Monthly status: draft ready     │  update"   │
└─────────────────────────────────────┴─────────────────────────────────┴────────────┘
```

**Organization Admin, Administration**
```
┌ Administration ───────────────────────────────────────────────────────────────┐
│ Members (24) · invite · org roles      │ Access: project memberships summary   │
│ Organization knowledge: SOPs (41 v.)   │ Policies: who may create projects     │
│ Integrations: (none) · NAS (later)     │ Usage: this month by project and user │
│ Audit: approvals, releases, membership and unblinded-access events            │
└────────────────────────────────────────────────────────────────────────────────┘
(No project content here unless the admin is also a project member.)
```

## 9. Existing implementation constraints that materially affect these decisions

Each is verified in the current code.

1. **Shared bearer tokens, no user principal.** Studio and admin access use two shared tokens (`src/studio/auth.ts`), and approvals record *what* was approved, not *who*. Product routes need the new identity layer. Studio keeps its tokens and stays separate.
2. **Everything is keyed by case.**
   - The `CaseLedger` (budget, files, runs, decisions, Skill revisions) is keyed by `caseId` (`src/studio/api.ts:75`).
   - Case files live under `studio/<caseId>/inputs/…`.
   - Think tools read only those (`src/agents/document-agent.ts:194`, `:269`).

   In the product, a case becomes a Work Session under a Project. Document versions must become **references** to registry versions under the organization prefix, and the existing prefix checks are the boundary to generalize.
3. **Think conversation is per case, shared by whoever opens it.** `ProjectAgent.getByName(caseId)` (`src/studio/api.ts:180`) means one conversation per case. Private per-user conversations need a different Durable Object key. The existing Studio DOs and data are not renamed or migrated (ADR-53).
4. **Run records and artifacts carry no tenant.**
   - `DocumentAgent` is keyed by `runId`, and artifacts are under `runs/<runId>/…` (`src/studio/api.ts:429`).
   - Records carry `caseId` but not organization, project or user, and not the starting deployment (a deferred readiness item).

   New runs need `orgId`, `projectId`, `userId` and `deploymentId`, and artifacts under the organization prefix.
5. **Budgets and accounting are per case.** Usage attribution by organization, user and project needs the new Usage Record; the existing ledger settlement stays the source of truth for each run's cost.
6. **Global singletons.** The template-seeding DO (`template-setup`, `src/agents/document-agent.ts:52`) and the Think experiment ledger (`experiment-<id>`) are global. Seeding stays off (§6 exception); experiment ledgers stay Studio-only.
7. **Execution gate.** Think and paid Writer execution are mutually exclusive by development-time policy (ADR-52 §2). Slice 1 needs both in one workflow, which needs the per-role execution-policy gate (§10).
8. **Container egress is open** (`enableInternet: true`) and conversation deletion is missing. Both remain real-data prerequisites. Neither blocks synthetic slices.
9. **Retrieval.** Metadata filters on AI Search are not an authorization boundary (knowledge architecture §3), so per-organization instances are required when retrieval is built.

None of these is changed by this plan. They determine what slice 1 must add alongside the existing system rather than inside it.

## 10. Revised three-slice implementation scope

### Slice 1: Foundation plus first complete document-production workflow

**Workflow.**
1. A CRA signs in through Cloudflare Access and lands in My Workspace.
2. They open a project they are a member of, pick documents in the project or site scope (visit evidence, correspondence, a registry template), and ask the assistant for a site-facing letter.
3. The assistant proposes it with the required-content contract (§11), asks only about genuine gaps, and starts the Writer once a permitted user approves the run.
4. The CRA reviews the editable draft with its required-content ledger and records a content review.
5. The CRA exports the draft for review; the export is audited and labelled as a draft. **Slice 1 ends here** (approval clarification): nothing in slice 1 is represented as formal approval, issuance, release or transmission. Formal approval and release are slice 2.

**Implemented now (minimum, hard-to-change decisions):**
- **Tenancy and identity:**
  - Organization and Organization Membership;
  - stable internal User, with Auth Identity bound to Cloudflare Access;
  - Platform Operator kept separate.
- **Projects and sites:**
  - Project and Project Membership, with the fixed role table (§5) enforced on the server and at tool and staging boundaries;
  - Institution (global) separate from Study Site (project-scoped);
  - basic Site Assignment and site-scoped document access when a project restricts by site;
  - the blinded flag and `unblinded` attribute in the model and the access check. Blinded UI flows are minimal.
- **Documents:**
  - reference-based registry: Document and immutable Document Version, scope organization, project or study site, domain, under `org/<orgId>/…`;
  - sessions and runs pin versions, and outputs register as new versions.
- **Conversations and runs:**
  - Conversation per user with server-set context; no cross-user visibility;
  - Work Session under Project;
  - Run records with `orgId`, `projectId`, `userId`, `deploymentId`;
  - Audit Events for run approval, content approval and release;
  - Usage Records.
- **UI:**
  - My Workspace (CRA-oriented panels with today's tasks; drafts and review requests);
  - Project Workspace with **Overview, Documents, Monitoring and Team only**;
  - the assistant panel;
  - Evidence Inspector v1 for required items.

  No empty sections.
- **Workflow:**
  - the first complete document-production workflow;
  - the required-content correction (§11), Worker wrapper first;
  - Interactive Task Resolution v1 for required-content gaps.
- **Gate:** the combined Think and Writer workflow, meaning the per-role execution-policy gate (design, then verification).
- **Deferred readiness items closed here:** run start deployment and billing route recorded; container timeout classification; tracked development credentials retired for product routes (Studio keeps its own).

**Acceptance:**
- two or more synthetic document types on fresh fixtures, none of them VEILWATER, with a planted to-resolve item;
- a truthful and complete required-content ledger, no unsupported content, template preserved;
- **isolation checks:**
  - a second user in the same project cannot see the first user's conversation;
  - a user in another project cannot discover or stage its documents;
  - a site-restricted CRA cannot read another site's documents;
  - an organization Admin without project membership cannot read project content;
  - a second synthetic organization cannot see anything of the first;
- the owner accepts it as a CRA user.

### Slice 2: Review and correct a document before issue

**Workflow.**
1. A CRA or a Reviewer/QA submits a registry document for review against project evidence and Company Knowledge (ADR-57 path).
2. Findings come with elements and claim-level evidence.
3. Location approval by a permitted role, then revision, then independent re-review.
4. **Formal approval** by Reviewer/QA, then release.

**Adds:**
- Knowledge › Company: an organization-scoped, versioned Company Knowledge library managed by organization Admins;
- review requests and queues in My Workspace and the PM review queue;
- Evidence Inspector for findings;
- the deferred readiness items: persisted review-qualified finding identity, finding-level partial validation, and task-role inheritance as an explicit displayed choice.

**Acceptance:** synthetic fixtures including the S4 branches that were not exercised (a planned second-revision lineage and a truthful `not_implemented` closure).

**Progress (2026-12-05, branch `slice-2`, developer verification only; see [handoff](../handoff.md)).**
- Done:
  - Knowledge › Company (ADR-68);
  - review requests, queues and human formal approval (ADR-69).
- Review workflow independently verified at `73be49c` (PASS).
- Revised sequence (owner, 2026-12-05, after the independent product and architecture assessment): agent-driven knowledge discovery; Product Think instructions; a synthetic Follow-up Letter quality comparison; then Judge-assisted review; finding-level decisions, revision and re-review; release.
- Knowledge discovery and Product Think instructions implemented on `slice-2` (ADR-70; developer verified, scripted models only). Next: the synthetic Follow-up Letter quality comparison (separately authorized).
- Owner direction (ADR-69): document discovery and task roles become agent-driven, and manual selection is optional.

### Slice 3: Open items, commitments and monitoring preparation

**Workflow.**
1. Follow-up letters, visit notes and pasted correspondence yield proposed work items.
2. A CRA approves them into Operational Records.
3. Tasks & Issues and Calendar appear as permission-filtered views.
4. The assistant drafts the next-visit checklist and preparation pack, and contact logs from pasted notes.

**Adds:**
- Work Items with epistemic states;
- the Communications, Tasks & Issues, Sites and Timeline sections;
- the global Tasks & Issues and Calendar views;
- persistent Interactive Task Resolution;
- multi-user private conversations with a deletion contract (C4);
- a simple PM Portfolio view built only from approved records.

## 11. Required-content correction (S4 VEILWATER carry-forward)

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

## 12. Implement now, design now, SaaS later

| Implement now (slice 1, or the slice named) | Designed now, built later | Not required until SaaS expansion |
| --- | --- | --- |
| Stable internal User plus Auth Identity binding (Cloudflare Access) | Full site management (site status, activation tracking) | Self-service registration and organization sign-up |
| Organization, Organization Membership (Owner, Admin, Member) | Portfolio analytics, sponsor reporting, project health | Subscriptions, plans, payments, invoicing |
| Project, Project Membership, fixed project roles, server and tool-boundary enforcement | Custom roles and per-organization role editing | Quotas enforced per organization (usage is recorded now) |
| Institution (global) vs Study Site; basic Site Assignment and site-scoped access | Blinded workflows beyond the access check (unblinded document handling UI) | Dedicated customer infrastructure, regional data residency |
| Reference-based document registry with immutable versions under `org/<orgId>/` | Institution Knowledge, IRB Watch, NAS connector, email integration | Cross-tenant platform analytics |
| Private per-user conversations with server-set context | Persistent ITR, Calendar and Tasks views (S3), Communications (S3) | Customer-managed identity providers (SAML/OIDC per tenant) beyond Access |
| Work Session under Project; Run, Audit Event, Usage Record attribution | Advanced organization management (transfer, multiple organizations per user in UI) | Platform support-access workflow beyond an audited grant |
| My Workspace, Project Workspace (Overview, Documents, Monitoring, Team), assistant panel | Remaining Project sections and global navigation items, built when their slice arrives | |
| First document-production workflow; required-content correction; Think and Writer gate | Per-organization retrieval instances (when retrieval is built) | |
| Company Knowledge library (S2); work items (S3) | Conversation deletion contract (before multi-user, S3) | |

## 13. Later (not proposed now)

Each item comes after slice 3 and only with an evidenced need:
- Institution Knowledge and IRB Watch;
- read-only NAS connector and registry freshness checks;
- per-site applicability with effective dates beyond slice 1's scope field;
- email intake;
- EDC-export utilities (`e1`);
- the "Later" rows of §3.

Other Company Knowledge uses beyond the Judge path need their own evidence. There are no separate Clinical Core Skill or Think Consultation experiments (ADR-57).

## 14. Standing gates and prerequisites (unchanged)

- **Real clinical data or production use.** Not authorized. Prerequisites:
  - enforced container egress isolation;
  - identity and access controls (slice 1 provides the model, not the qualification);
  - conversation lifecycle and deletion (ADR-53 §6).
- **Template seeding.** Stays off until its activation prerequisite is met, and until the global template snapshot is shown to be tenant-free or is made per organization (§6).
- **`agents` upgrades.** Each needs the launch-record verification.
- **Paid execution.** Every slice's paid checks need separate authorization.
- **S4.** All limitations are preserved. Nothing is rerun.

## 15. Owner decisions requested

1. Approve the information architecture (§2) and the feature mapping (§3) as the long-term product structure.
2. Approve the entity model (§4). The key choices:
   - Mira's own stable user ids, with Cloudflare Access bound as an Auth Identity;
   - Institution as global reference identity, separate from the organization-private Study Site;
   - the case becomes a Work Session under a Project.
3. Approve the four-axis role model and the permission matrix (§5), including:
   - organization administration does not grant clinical, private-conversation or blinded access;
   - the four distinct approvals.
4. Choose the system-of-record store (§6): **one Durable Object per organization** (recommended) or one D1 database with `org_id` on every row.
5. Approve the revised slice 1 scope (§10) and the implement-now list (§12).
6. Authorize the per-role execution-policy gate (design, then verification) as the first piece of slice 1.
7. Approve the required-content correction (§11) as part of slice 1, starting with the Worker-only change.

## 16. Slice 1 as implemented (2026-12-04)

Implemented locally under the approval ([ADR-58](../decisions.md#adr-58-product-foundation-approval-and-slice-1-design-owner-decisions-2026-12-04)); not deployed. Code: `src/product/` (directory, organization store, permissions, Access verification, product API, page) and focused changes to the case engine. Tests: `npm run test:product`.

**User-facing workflow (synthetic data only).**
1. A platform operator creates an organization and its owner's invitation (admin token; grants no content access).
2. A user signs in through Cloudflare Access (signed application token verified: RS256, issuer, audience, expiry) and accepts an invitation addressed to exactly that verified email. Membership is never inferred from an email address or domain.
3. Organization Admins invite members and create projects with a PM. The PM adds project members with fixed roles, creates Study Sites from global institutions and assigns sites.
4. Members register project or site documents; each upload is an immutable version under `org/<orgId>/d/<docId>/<versionId>/`.
5. A CRA opens Project › Monitoring, starts a **private conversation** with chosen documents (server-set context), and asks the assistant for a site-facing letter.
6. Think proposes it with a **required-content contract**; the CRA reviews the exact proposal and approves the Writer run (execution approval is the user's own act on that proposal's ID and digest; Think never supplies it).
7. The Writer output is published once as the CRA's **personal draft**, derived from the conversation's sources, with the required-content assessment (contract, Writer ledger, document check) and Writer notes.
8. The CRA records a content review (not approval) and exports the draft for review (audited, file name prefixed `DRAFT -`, status header). Optionally the CRA shares the draft into the narrowest scope its sources allow.

**Layout.** One common layout: Workspace (My Workspace, projects), Resources (institution list), Management (members, usage, audit; shown only with the permission). Project Workspace: Overview, Documents, Monitoring (conversations and drafting), Team (members, roles, sites, assignments, unblinding). No empty sections.

**Material design decisions.**
- **Authorization at the organization boundary.** The Organization store decides every content operation from its own records on every request; the Worker only authenticates and asks. Deny by default. The permission table is fixed (no custom roles).
- **Separate permissions.** `assistant.use` (Think), `execution.approve` (Writer), `draft.review`, `draft.export` and `draft.share` are independent; Viewer has none of them. Organization Owner/Admin roles grant no project content, private conversation or blinded access.
- **Unblinding.** Only the organization Owner delegates unblinding authority (audited); only a delegated authority grants unblinded access to another member (no self-grant, audited). PM status alone does nothing. Blinded documents can be registered and read only by unblinded members; derived drafts inherit blinding.
- **Product cases.** A conversation is backed by its own case (`CaseState.tenant`), whose files are references to registry versions. The Studio API answers a tenant case as unknown unless called internally by the product API after authorization; admin routes (`/api/tasks`, ledger, Think requests, purge, import, echo diagnostics, `/api/project/ask`) refuse tenant cases and their runs.
- **Revocation.** Every conversation operation re-checks the owner's membership, permission and current read access to every source. On failure the conversation is locked permanently (re-granting access does not reopen old context). A version is readable only if all versions it was derived from are readable, so derived drafts never escape their sources' scope; sharing promotes only to the narrowest common source scope and refuses drafts mixing sites.
- **Conversation lifecycle.** open → locked (revocation) → deleted (owner). Deletion removes the conversation from every product view and API immediately; Think session content is retained by the platform until session purge is built (required before genuine multi-user use; [limitations](../limitations.md#product-foundation-slice-1-implemented-locally-2026-12-04)).
- **Execution policy.** `MIRA_EXECUTION_POLICY=per-role` gates Think and the Writer independently (Think: its own gate and limits; Writer: echo, or Claude with `MIRA_PAID_EXECUTION=true`). Unset keeps the legacy coexistence gate, so the deployed behaviour is unchanged. Request, source-version, proposal, template and Writer-instruction bindings are the existing ones.
- **Required content (§11).** Worker-only: an optional `requiredContent` contract in the proposal, Think guidance that non-inspection is never an owner reservation, a Writer wrapper rule (`WRITER_INSTRUCTIONS_VERSION` `2026-12-04.1`) and `required-content.json`. The product keeps contract basis, Writer report, document text check and human review distinct; verified-but-omitted content and unresolved mandatory items are flagged before any completion or release claim. No Skill change, no new agent.
- **Run provenance and safe updates (ADR-61, accepted).** Writer, Judge, Revision runs and Think requests record the admitting Worker version and execution configuration at admission, and the Worker version that recorded their terminal outcome (continuity); product usage rows record the version that first recorded them. Schemas are versioned and additive; the drain gate for runtime-affecting production deployments is a recorded requirement, not built.
- **Original reader in product conversations (pre-acceptance correction).** The existing bounded reader serves product conversations: scope from the case record, the exact registered version and digest, and an Organization-store re-check at the reader boundary (open conversation owned by the user, `assistant.use`, every source still readable including sites and blinding, the key a source version of that conversation) before any container start.
- **Required-content check (schema 2).** Writer report and platform text check are separate; the check reads body, headers, footers, footnotes and endnotes and reports `text_present` (with parts), `text_absent`, `unverified` or `not_applicable`; nothing unverifiable is a pass; no placement, completeness or correctness claim.
- **Portability (ADR-60).** No account, gateway, domain or Access identifiers in code or the domain model; Access team domain and AUD are per-environment variables. Mira user and organization IDs are internal; identity bindings record the provider issuer and subject.

**Blockers for owner acceptance as a CRA user** (need separate owner action or authorization):
1. A Cloudflare Access application for the product paths (`/app`, `/api/app/*`) and its team domain and AUD in the environment.
2. A deployment with the new Durable Object classes (migration `v3`) and `MIRA_EXECUTION_POLICY=per-role` with Think enabled (echo Writer): Think usage is metered Workers AI/Gateway spend.
3. Paid Writer integration checks (per document type, §11 acceptance) need separate approval.

Provisioning and deployment steps for both the existing account and a fresh company account: [deployment checklist](../deployment-checklist.md).

**Plan items listed in §10 for slice 1 that are not implemented as written** (reconciled 2026-12-04; see the [checkpoint](product-foundation-slice-1-checkpoint-2026-12-04.md)):
- run records carry `caseId` and the admitting `deployment`, not `orgId`, `projectId` and `userId` (these are on the product case);
- no separate Work Session entity: the product case backing a conversation plays that role;
- My Workspace shows projects, conversations and drafts, not "today's tasks" (task data arrives with slice 3);
- Evidence Inspector v1 and Interactive Task Resolution v1 are the required-content table on the draft page, not separate components;
- the billing route per run and the container timeout classification (listed as "closed here") are still open.

**Known gaps (accepted for slice 1, recorded in limitations).** The verbatim request object stays under the case's `studio/<caseId>/work/` prefix; conversation deletion does not yet purge Think session content; Interactive Task Resolution v1 and the Evidence Inspector are the required-content table, not a separate component.
