# ADR-89 Microsoft 365 integration direction: SharePoint as a Knowledge Source, Teams as a communication source, MCP optional

**Status.** Accepted as direction (owner, 2026-12-11). Nothing is implemented. Implementation waits for company adoption, tenant permissions and the company's data-handling decisions. When it starts, build a practical end-to-end path through existing Mira features, not an isolated connector demo.

**Research.** [Microsoft 365 integration research](../research/mira-microsoft-365-integration-research.md).
- **Correction to the research.** Its headline recommendation pins SharePoint bytes in the Mira registry. The owner's direction (§1 below) replaces that with reference-based, on-demand access and version-aware caching. The research's other findings stand as background, including its listed conflicts (Teams metering, protected APIs, Work IQ scopes, driveItemVersion hashes).

## 1. SharePoint: a first-class Knowledge Source, not a download feature

**Authority.** SharePoint stays the authoritative original repository. Mira never modifies, overwrites, moves, restores or deletes a SharePoint original. Two things enforce this: read-only permissions (Graph `Sites.Selected` with role `read`, delegated where possible) and application behaviour.
- The initial integration has no write-back.
- A document Mira produces or revises is always a separate working artifact.

**Access path.** Microsoft Graph is the primary path for discovery, exact version retrieval and synchronization.
- Synchronization uses delta queries. Change notifications come later, only if they bring a practical benefit.
- Work IQ MCP may be an optional discovery layer. It is never the evidence source, and it never gets SharePoint write permissions.

**Hybrid access, without mirroring every document into R2.**
- **Persistent:**
  - metadata registration;
  - a hybrid RAG index in the existing AI Search, with passage and location hints;
  - incremental sync.
- **Reused while the version is unchanged:**
  - version-aware extracted text, keyed by document identity, exact version, content digest and extraction configuration;
  - authorized original working copies, where permitted.
- **On demand:** retrieval of the original under current authorization.
- **By policy only:** retention of historical evidence snapshots.
- These are distinct classes: temporary working copies, reusable extracted representations, persistent search indexes and retained evidence snapshots. None of them confers access.

**Connection scopes.**
- The scopes are Organization / Company Knowledge, Project, Clinical Site, and library, folder or single document.
- A SharePoint site is not assumed to be a clinical trial site.
- A connected folder makes its authorized documents discoverable without per-document upload or attachment.
- Metadata discovery and original reading work before indexing finishes. Independent indexing tasks run concurrently on native async capabilities.
- Sync handles new documents, new versions, moves, renames, deletions and permission changes. Sync and indexing status appear in the existing Knowledge UI.

**One registry.** The existing Document Registry gains internal and external origins. There is no SharePoint-specific registry or retrieval pipeline.
- **Fields:** storage provider, tenant and external resource identity, external document and version identity, content digest, original link, project/site/knowledge/blinding scope, and sync and index state.
- **Identity:** the exact version identity does not depend on storage location.
- **Agents** use the same logical interfaces whatever the storage:
  - findDocuments, openDocument, extractDocument and readDocument;
  - evidence citations and the Procedure Specialist;
  - proposals, Writer, Judge and Revision;
  - the Document Workspace, with source and template controls, required reading and exclusion, version history and comparison;
  - Contact Log, Issues, Actions and Decisions, the Timeline, monitoring and IRB workflows.

**Document Workspace.** The user can:
- select SharePoint references and templates;
- review an existing SharePoint document;
- create a separate working document from it and revise that repeatedly;
- compare the work against the original SharePoint version;
- inspect provenance, open the original, and download generated and revised documents.

Every review, generation and revision keeps the exact original version it used.

**Version applicability.** The latest SharePoint version is not assumed to be the applicable clinical version.
- Version choice follows study, site, event date and applicability evidence.
- A newer version is never silently substituted for an approved source.
- Existing artifacts, evidence references and operational records keep their original provenance.

## 2. Teams: a communication source first, an interface optionally

- **First input:** messages and threads the user selects, fed into Contact Log through the existing proposal, approval, project/site scope and authorization path.
- **Provenance kept:** message identity, link, author, timestamps and source.
- **Later:**
  - project-specific RSC access, meeting transcripts and change notifications;
  - tabs, bots and Adaptive Cards as a Mira interface.
- **No default collection:** no unrestricted message collection or monitoring.
- **No provider coupling:** Contact Log stays independent of the provider. A Teams message, an email or an audio transcript enters as a registered text version with external provenance, cited by line through `citeText`.

## 3. MCP

Two directions stay open for later:
- Mira consuming authenticated external MCP tools;
- Mira exposing its own authorized capabilities as an MCP server, with the native Cloudflare Agents SDK MCP support.

Graph stays the deterministic source of truth.

## 4. Security and governance (all sources)

- **Two authorizations:** both Microsoft's source authorization and Mira's organization, project, site and blinding permissions apply. They hold through retrieval, caching, indexing, passages, citations and generated artifacts, and before anything reaches Think or a specialist.
- **Revocation and deletion:** they invalidate access. Derived data is removed under the approved retention policy.
- **Open policy question:** how earlier generated artifacts are handled when their source permissions change still needs a defined policy.
- **External AI processing:** Microsoft 365 access does not authorize it. Persistent original snapshots and external AI processing need explicit company data-handling approval.
- **Structured data:** EDC, IRB Watch and operational data use structured queries. They are not forced into the document RAG index.

## 5. Not now

- No connectors yet.
- No generic integration framework, connector framework or separate registry.
- No separate agent runtime, readiness gate or evaluation milestone.
