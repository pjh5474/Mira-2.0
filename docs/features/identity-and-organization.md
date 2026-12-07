# Identity, organization, roles and administration

**Status.** Product (Slice 1). Independently verified (final verification of `1406664`: PASS). Not deployed; owner browser acceptance pending ([deployment checklist §C](../deployment-checklist.md#c-initial-product-echo-in-the-company-environment-prepared-2026-12-05)). Slice 2 added the project action `draft.approve` and the organization action `knowledge.manage` (developer verified).

**Decisions.** [ADR-58](../decisions.md#adr-58-product-foundation-approval-and-slice-1-design-owner-decisions-2026-12-04) (system of record, authorization), [ADR-59](../decisions.md#adr-59-irb-watch-integration-direction-and-authentication-provider-owner-decision-2026-12-04) §1 (Cloudflare Access stays the provider), [ADR-60](../decisions.md#adr-60-shared-product-foundation-and-cloudflare-account-portability-owner-constraints-2026-12-04) (portability), [ADR-62](../decisions.md#adr-62-slice-1-review-corrections-pf-01pf-11-2026-12-04) to [ADR-67](../decisions.md#adr-67-complete-the-pf-03-simplification-2026-12-05) (Slice 1 corrections). Plan: [§4–§6](../research/product-foundation-implementation-plan.md#5-roles-and-authorization).

## Purpose and CRA workflow

A CRO organization needs its people in Mira with the right access and nothing more: CRAs see their assigned sites, PMs run projects, Reviewer/QA approves documents, organization admins manage people without seeing clinical content. Every access decision is auditable.

- **Owner / Admin:** invite colleagues, create projects with a PM, remove or restore members, look at usage and audit metadata. Organization administration never grants project content, private conversations or blinded data.
- **PM:** builds the project team (see [Projects, sites and team](projects-sites-and-team.md)).
- **Platform operator** (Mira's operator, not a customer): creates organizations and their first owner invitation, and recovers ownership. No access to customer content.

## Functional specification (as built)

**Sign-in and identity.**
- Sign-in is Cloudflare Access. The Worker verifies the Access application token (RS256, issuer, audience, expiry) on every request. Mira binds the Access issuer and subject to its own stable user id (`u-...`) in the global directory; email is not the identity.
- A verified identity with no Mira user can only read `/me` and accept an invitation. Everything else answers 403 "no Mira account for this sign-in; accept an invitation first".

**Organizations and invitations.**
- The platform operator creates an organization and its owner invitation. Owners and admins invite members (`member` or `admin`; only an owner may invite an owner).
- An invitation is single-use, bound to the exact verified email (never a domain match), revocable and expiring. Accepting creates the membership; accepting twice as the same user is answered as already accepted (Directory repair).
- **Removal** of a member ends all their project roles and site assignments and locks their open conversations. It is refused if it would leave a project without an active PM or the organization without an active owner. **Restoring** returns organization membership only; project roles, sites and unblinded access must be granted again.

**Roles and permissions** (fixed table, no custom roles; `src/product/permissions.ts`):

| Organization role | Organization actions |
|---|---|
| Owner | `org.members`, `org.audit`, `org.usage`, `project.create`, `unblinding.delegate`, `knowledge.manage` |
| Admin | the same except `unblinding.delegate` |
| Member | none (project rights come only from project membership) |

| Project role | Project actions |
|---|---|
| PM | `doc.read`, `doc.register`, `assistant.use`, `execution.approve`, `draft.review`, `draft.export`, `draft.share`, `project.members`, `site.manage`, `site.assign`, `audit.read`, `usage.read` |
| Lead CRA | `doc.read`, `doc.register`, `assistant.use`, `execution.approve`, `draft.review`, `draft.export`, `draft.share`, `site.assign` |
| CRA | `doc.read`, `doc.register`, `assistant.use`, `execution.approve`, `draft.review`, `draft.export`, `draft.share` (site-limited) |
| Reviewer/QA | `doc.read`, `assistant.use`, `draft.review`, `draft.approve`, `audit.read` |
| Contributor | `doc.read`, `doc.register`, `assistant.use` (site-limited) |
| Viewer | `doc.read` (site-limited) |

Site limitation (`SITE_LIMITED`: CRA, Contributor, Viewer) applies when the project is set to *restrict by site*. Blinded content additionally needs the `unblinded` attribute.

**Unblinding.** Only the organization owner delegates *unblinding authority* to a project member (audited). Only a delegated authority grants or removes another member's `unblinded` access (no self-grant, audited). PM status alone gives neither.

**Usage, audit and export.**
- Usage is an estimate from the case ledgers, never a bill; unknown spend is shown as unknown, never $0.
- Audit lists events with actor, action, project and target; detail is limited to what the viewer may see.
- The organization export (owner) returns organization structure, plus content limited to what the exporting owner can read.

## How it works

- `src/product/access.ts`: `verifyAccessToken`, `accessConfig` (team domain and AUD are per-environment variables, ADR-60).
- `src/product/directory.ts` (`Directory` Durable Object, one global instance): `resolve`, `bind`, `user`, `organizationsOf`, `organizationsInvited`, `linkUser`, `institutions`. It holds identities and discovery only, never organization content.
- `src/product/organization.ts` (`OrganizationStore`, one SQLite Durable Object per organization): `bootstrap`, `invite`, `pendingInvitations`, `acceptInvitation`, `revokeInvitation`, `members`, `setOrgMemberStatus`, `setUnblindingAuthority`, `setUnblinded`, `usageScope`, `auditLog`, `exportRecords`, `#audit`. Authorization is decided here on every request (default deny).
- `src/product/api.ts` (`handleProduct`): authentication, the `x-mira-app` header check, routing to the store.
- Platform operator routes in `src/index.ts`, admin token only: `POST /api/admin/product/orgs`, `POST /api/admin/product/institutions`, `POST /api/admin/product/orgs/<orgId>/revoke-invitation|owner-invitation`, `GET /api/admin/product/activity`, `POST /api/admin/product/recovery` (metadata only).

## Frontend integration

| Where (route) | User action | API | Visible to |
|---|---|---|---|
| Start-up (`boot`) | Load identity, organizations, invitations | `GET /api/app/me` | everyone signed in |
| Welcome gate (`invitationsView` via `gate()`, full screen without sidebar; shown when the user has no organization, and for sign-in or workspace errors) | one card per open invitation (organization, role, what the role can do, validity) with "초대 수락" (progress, done, retry on error); an empty state with the signed-in email and "새로 고침"; "다른 계정으로 로그인" (`/cdn-cgi/access/logout`) | `POST /api/app/invitations/<orgId>/<invitationId>/accept` | invited user |
| Sidebar organization selector | switch organization (stored in `localStorage` `mira.org`) | reloads `/me` and workspace | members of more than one organization |
| `#/admin/members` (`membersView`) | list members and pending invitations | `GET /orgs/<org>/members` | `org.members` |
| | "초대" invite (email, role) | `POST /orgs/<org>/members` | `org.members` |
| | "초대 취소" revoke invitation | `POST /orgs/<org>/members/<invitationId>/revoke` | `org.members` |
| | "제외" / "복원" remove or restore member | `POST /orgs/<org>/members/<userId>/status` `{status}` | `org.members` |
| | "만들기" create project (name, protocol, PM, blinded, restrict by site) | `POST /orgs/<org>/projects` | `project.create` |
| `#/admin/usage` (`tableView`) | organization usage table | `GET /orgs/<org>/usage` | `org.usage` |
| `#/admin/audit` (`tableView`) | organization audit table | `GET /orgs/<org>/audit` | `org.audit` |
| Project › Team (`teamTab`) | "비눈가림 부여/해제" grant or remove unblinded access | `POST /orgs/<org>/projects/<p>/unblinded` `{userId, on}` | holder of unblinding authority, blinded projects |

Management links appear in the sidebar only when the user holds the permission (`orgCan`). Errors are shown inline (`errBox`); buttons are disabled while a request runs.

**Backend implemented, no frontend control yet:**
- `POST /orgs/<org>/projects/<p>/unblinding-authority` (owner delegates unblinding authority);
- `GET /orgs/<org>/projects/<p>/usage` and `GET /orgs/<org>/projects/<p>/audit` (project-level views for PM and Reviewer/QA);
- `GET /orgs/<org>/export` (owner export).

## Usage

In the local preview, sign in as Owner to see Members, Usage and Audit; as Admin to see Members without unblinding delegation; as CRA to see that no management links appear. Invitations are pre-accepted by the seed.

## Requirements for a redesign

- Keep: invitation acceptance for users without an organization; organization switching; member invitation, revocation, removal and restoration with their refusal messages; project creation; usage and audit views (with "estimate, not billing" and "incomplete" signals); unblinding grant and delegation.
- Keep the separation of organization administration from clinical access visible to admins (today: the note on the Members page).
- Show management controls only to holders of the permission, but never rely on hiding: the server enforces every action.
- Surface the project-level usage and audit views and the owner export when a design needs them; the APIs exist.
