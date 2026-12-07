# Projects, study sites and team

**Status.** Product (Slice 1). Independently verified (`1406664`). Not deployed. Owner browser acceptance pending.

**Decisions.** [ADR-58](../decisions.md#adr-58-product-foundation-approval-and-slice-1-design-owner-decisions-2026-12-04); plan [§2.2 Project Workspace](../research/product-foundation-implementation-plan.md#22-project-workspace), [§4 entity model](../research/product-foundation-implementation-plan.md#4-entity-relationship-model-organization-user-project-site), [§16](../research/product-foundation-implementation-plan.md#16-slice-1-as-implemented-2026-12-04).

## Purpose and CRA workflow

A clinical study is run as a project with a PM, a team in fixed roles and study sites at institutions. CRAs normally monitor specific sites and must see only those sites' documents when the project restricts access by site. A blinded study keeps unblinded material away from blinded staff.

- **Organization admin** creates the project, names its protocol and PM, and sets *blinded* and *restrict by site*.
- **PM** adds members in roles, creates study sites from the institution list and assigns members to sites. **Lead CRA** may assign sites.
- **CRA / Reviewer / Contributor / Viewer** work inside the project according to their role (see [roles](identity-and-organization.md#functional-specification-as-built)).

## Functional specification (as built)

- **Project:** name, protocol, PM (an organization member), `blinded`, `restrictBySite`. Created by an organization role with `project.create`.
- **Project membership:** one fixed role per member per project (`pm`, `lead_cra`, `cra`, `reviewer`, `contributor`, `viewer`), set or removed by a PM (`project.members`). A project always keeps at least one PM. Organization admins cannot place themselves or others into an existing project; PM transitions are made by the project's PMs.
- **Institution** is global reference data (name, country), created by the platform operator. **Study site** is project-private: institution plus site number (`site.manage`).
- **Site assignment:** a member is assigned to or removed from a site (`site.assign`: PM, Lead CRA). With *restrict by site*, site-limited roles read site-scoped content only for their assigned sites.
- **Project overview:** project facts, the caller's role and allowed actions, sites with assignments, team with roles and unblinding attributes.
- **My Workspace** (cross-project landing page): my projects and roles, my sites, review queue (see [Review and approval](review-and-approval.md)), my drafts and my conversations.

Not built: site status and activation tracking, project-level PM recovery when no PM can act (needs an audited procedure), the Sites, Communications, Regulatory/IRB, Tasks & Issues and Timeline project sections (planned for later slices; no empty pages are shown).

## How it works

- `OrganizationStore` (`src/product/organization.ts`): `createProject`, `setProjectMember`, `createSite`, `assignSite`, `setUnblindingAuthority`, `setUnblinded`, `workspace`, `projectOverview`.
- `Directory.institutions` / `addInstitution` (`src/product/directory.ts`) for the global institution list.
- Access checks: `scopeReadable` and `SITE_LIMITED` in `src/product/permissions.ts`.
- Each change is an audit event in the organization store.

## Frontend integration

| Where | Element / action | API | Who sees it |
|---|---|---|---|
| `#/` My Workspace (`myWorkspace`) | "내 프로젝트", "내 기관", "검토", "내 초안", "내 대화" panels | `GET /orgs/<org>/workspace`, `GET /orgs/<org>/reviews` | every member |
| Sidebar | one link per project | from the workspace | project members |
| `#/p/<p>/overview` (`projectView`, `overviewTab`) | project header (name, role pill, protocol, blinded / restricted flags), tabs Overview · Documents · Monitoring · Reviews · Team; counts; "확인이 필요한 초안" (drafts whose assessment needs attention) | `GET /orgs/<org>/projects/<p>`, `GET .../documents`, `GET .../conversations` | project members |
| `#/p/<p>/team` (`teamTab`) | team table (role, unblinded pills, assigned site numbers) | from the overview | project members |
| | "구성원 추가 / 역할 변경": choose member and role, "저장"; "프로젝트에서 제외" | `POST /orgs/<org>/projects/<p>/members` `{userId, role}` (`role: null` removes) | `project.members` |
| | "기관 (Study Site)" list with per-site assignment ("배정" / "해제") | `POST /orgs/<org>/sites/<siteId>/assignments` `{userId, on}` | `site.assign` |
| | "기관 추가": institution and site number | `POST /orgs/<org>/projects/<p>/sites` `{institutionId, siteNumber}` | `site.manage` |
| | unblinded grant (see [identity](identity-and-organization.md#frontend-integration)) | `POST .../unblinded` | unblinding authority |
| `#/institutions` (`institutionsView`) | public institution list | `GET /api/app/institutions` | every signed-in user |
| `#/admin/members` | project creation form | `POST /orgs/<org>/projects` | `project.create` |

Errors appear in the page's message area; actions reload the view on success.

**React frontend (`/app-next/p/<p>/team`, `/app-next/institutions`; Stage C increment 6, 2026-12-07; developer verified, not deployed).** `frontend/src/features/team/`, `frontend/src/features/admin/institutions-page.tsx`. The same routes; the server re-checks every change. The project 개요 is migrated in Increment 7 (below).
- **Kept apart, never merged:** project role (a column), assigned sites (a column, and on each site), unblinded access and unblinding authority (separate marks, in a column shown only for blinded projects), and 이 프로젝트에서 내 권한, which lists the caller's role, the actions the server derives from it (`me.actions`), assigned sites, unblinded access and authority. Organization roles are not shown here; the page states they grant no project access.
- **팀** (`project.members`). 구성원 추가 (an active organization member not yet in the team, and a role: **no role is preselected**); 역할 변경 (dialog, no new role preselected; it names member, project and change, and lists the server's consequences: unblinded access cleared when the member had it, Writer authorizations invalidated when the new role lacks execution approval, conversations locked when material becomes unreadable; site assignments stay; a warning when the member is the only PM); 제외 (Confirm: the project role and its site assignments end, organization membership stays). Refusals (one PM at least, not an organization member) are shown in plain words.
- **비눈가림 부여 / 해제** (blinded projects, the caller holds delegated unblinding authority; never for oneself). Confirmed with member, project and change; revocation states that affected conversations lock and do not reopen on a new grant.
- **기관 (Study Site).** Sites with their assigned members; 기관 추가 (`site.manage`: institution from the directory and site number), 구성원 배정 and per-member 배정 해제 (Confirm) (`site.assign`). For site-restricted projects the page states the actual rule: CRA, Contributor and Viewer see site material only for their assigned sites; PM, Lead CRA and Reviewer/QA regardless of assignment.
- **기관 목록.** The public directory (name, country) with search.
- Roles without these permissions see the team, sites and their own access, with no actions.

**React project overview (`/app-next/p/<p>/overview`, also `/p/<p>`; Stage C increment 7, 2026-12-07; developer verified, not deployed).** `frontend/src/features/projects/project-overview.tsx`. Header with protocol, my project role, blinded and site-restriction labels and **Mira와 새 대화** (`assistant.use`). 이 프로젝트에서 내 접근: role, assigned sites (and the site rule for site-limited roles), on blinded projects unblinded access and authority, what the role allows in user wording. 바로 가기: 대화 (my conversation count), 문서 (readable documents and drafts), 검토 (open requests, mine to decide), 팀·기관 (members, sites). 확인이 필요한 초안: drafts in the permission-filtered document list whose recorded assessment needs attention, each opening its exact version (drafts without a recorded assessment are not listed; absence is not a pass). 진행 중인 공식 검토: up to five open requests from the project review queue. Reads only those lists (no conversation detail, draft text or audited view); on a blinded project without unblinded access it states that unblinded-only material is neither listed nor counted. No progress, deadlines, risk or KPIs; no placeholders.

## Usage

Local preview: sign in as **PM** and open SYN-101 › Team to add members, change roles, assign site 01 or 02, or add a site. Sign in as **CRA (site 01)** to see that site 02 material is not listed.

## Requirements for a redesign

- Keep the project as the unit of work with its role-dependent actions, and the project facts (protocol, blinded, restricted by site) visible.
- Keep team management (add, change role, remove; one PM minimum with its refusal), site creation from the institution list and site assignment.
- Keep My Workspace as the cross-project starting point: projects, sites, review work, drafts and conversations.
- The tab set is today's structure, not a requirement; later slices add Sites, Communications, Regulatory/IRB, Tasks & Issues and Timeline (plan §2.2).
