# IRB Watch, Institution Knowledge and enterprise connectivity

**Status.** Planned. Recorded direction only; nothing is built in Mira, and the IRB Watch system has not been inspected or changed ([ADR-59](../decisions/adr-059-irb-watch-integration-direction-and-authentication-provider.md) §7). What exists today: a global **institution list** (name, country) used for study sites ([Projects, sites and team](projects-sites-and-team.md)).

**Decisions.** [ADR-59](../decisions/adr-059-irb-watch-integration-direction-and-authentication-provider.md) (IRB Watch as Institution Data Service, My IRB, two authorization boundaries), [ADR-60](../decisions/adr-060-shared-product-foundation-and-cloudflare-account.md) §1 (new domains and connectors extend existing features without redesign), plan [§2.1](../research/product-foundation-implementation-plan.md#21-global-navigation-long-term), [§7](../research/product-foundation-implementation-plan.md#7-knowledge-domains-and-shared-context), [§13](../research/product-foundation-implementation-plan.md#13-later-not-proposed-now).

## IRB Watch integration and My IRB (planned)

**CRA workflow.** CRAs and regulatory staff follow many institutions' IRBs: notices, forms and their versions, review schedules and submission deadlines, contacts. Today IRB Watch collects this from institutional websites. Mira should make it usable where the work happens: in the user's followed institutions (My IRB), in a project's regulatory work (Project › Regulatory / IRB), and as context for drafting, review and Q&A.

**Intended design (ADR-59).**
- **IRB Watch** stays an independent Institution Data Service: collection, version history, change detection, institution metadata, administration and its Supabase backend. **Mira** becomes the user-facing application.
- **My IRB** (global navigation): followed and assigned institutions, directory and contacts, notices and updates, forms and version history, review schedules and deadlines, personal subscriptions and notification preferences, a contextual assistant. Cross-project.
- **Project › Regulatory / IRB:** the study-specific workspace (submissions, approvals, institution requirements). Both reference the same Institution identity; no duplicated institutional data.
- **Data ownership:** IRB Watch for collected shared information; the Mira organization for its private institution knowledge; the project for study and site regulatory records; the user for follows, read states and notification preferences.
- **Two authorization boundaries:** Mira user → Mira server authorization → IRB Watch Connector → authenticated read-only Institution Data API. IRB Watch authorizes Mira as a least-privilege service; Mira authorizes each user with its own permissions.
- **Agents:** controlled Think discovery tools over Institution Knowledge; pinned original source versions staged for the Harness and the Judge, with external identity, version, provenance and digests preserved.
- **Authentication** stays Cloudflare Access; Supabase Auth is not introduced into Mira.

Before implementation (ADR-59 §6): inspect the existing IRB Watch schema, APIs, RLS and Storage; define a narrow versioned read-only contract; verify service authentication and version retrieval.

Related backlog: IRB Approval Letter Analysis, Protocol and ICF change comparison, amendment site actions and re-consent candidates.

## Enterprise connectivity (planned)

| Connector | Intended use | Status |
|---|---|---|
| Microsoft 365: SharePoint (Graph, read-only, one registry with external origins), Teams (user-selected messages into Contact Log), MCP (optional) | Knowledge Source, communications, interface | Direction only: [ADR-89](../decisions/adr-089-microsoft-365-sharepoint-teams-integration-direction.md) |
| Read-only NAS connector, registry freshness | bring company and project files into the registry by reference; detect stale copies | Later (plan §13) |
| Email integration / intake | correspondence into Communications and Contact Logs | Later (Communication Intelligence) |
| EDC export utilities | EDC-assisted in-house monitoring, export analysis | Later |

Constraints for all connectors (ADR-60): reuse the registry identity, authorization, provenance and applicability contracts; keep document knowledge and structured operational records distinct; adding a connector must not require redesigning existing features; no speculative abstractions now. Connectors need their own owner authorization (credentials, data handling).

## Requirements for a future design

- Institution identity is shared reference data; organization notes, project records and personal follows are separate and differently scoped.
- External sources keep their original identity, version and provenance visible, and the exact version used in a task is pinned.
