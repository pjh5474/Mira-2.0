# Clinical Toolkit and Skills

**Status.**
- Document Timeline: Core only (Studio). The legacy deterministic utility runs with a fixed, labelled synthetic extraction in echo (Cloudflare runtime verified); live extraction is not built. A separate Think full-task Timeline (Luna reads the sources and produces an XLSX) passed its engineering confirmation. Not in the product.
- Other utilities: Planned (catalog and backlog; none built).
- Skills: Core (used by Think, the Writer and the Judge in Studio and in product conversations). Agent-authored Skills: Studio only; live owner PASS.

**Decisions and records.** [utility catalog](../utilities.md), [ADR-17](../decisions/adr-017-phase-2-approval-and-first-increment-2026-11-27-non-llm-one.md) (utility echo route), [ADR-31](../decisions/adr-031-owner-reviewed-case-skills.md) (owner-reviewed case Skills), [ADR-35](../decisions/adr-035-general-cra-workflow-skills-for-synthetic-evaluation.md), [ADR-58](../decisions/adr-058-product-foundation-approval-and-slice-1-design-owner.md) §1 (backlog), [architecture: Clinical Utilities](../architecture.md#clinical-utilities), [Skill layers](../architecture.md#skill-layers).

## Purpose and CRA workflow

Small, frequent CRA tasks with direct value: which version of a document applied at a site on a date, drug accountability arithmetic, visit windows, log reconciliation, screening checklists as decision support. They run on documents the user chooses or the agent finds, keep every value traceable to its source (file, location, quote), expose missing and conflicting information instead of inventing it, and produce editable outputs. Screening utilities never determine eligibility.

## As built (core)

- **Document Timeline** (`src/utilities/timeline/`): date roles (registration, submission, approval, effective, site implementation), conflicts, missing dates, ordering and applicable-version lookup (`model.ts`); extraction validation where a fact needs a quote that occurs in the source and contains the date (`extract.ts`); workbook output (`workbook.ts`, `think-workbook.ts`). Shared start function `src/utilities/service.ts`, contracts `contracts.ts`. Runs are recorded in the case ledger (role `utility`, $0) without a container. Skill: `skills/clinical/utilities/document-timeline`.
- **Spreadsheet export** (`src/export/xlsx.ts`): editable XLSX with typed dates and exact source references, shared by Think workbooks.
- **Skills** (loaded natively by the agents, not product pages):
  - clinical: `skills/clinical/core`, `monitoring-follow-up`, `site-readiness`, `issue-deviation-capa`;
  - document technique: `skills/document/docx`, `pdf`, `xlsx`, `think` (pinned upstream revision);
  - tasks for the Harness: `skills/tasks/custom-document-task`, `document-review` (Judge), `document-revision`, `protocol-deviation-report`.
  - **shared clinical writing Skills (2026-12-12; released in `v2.0.0-pilot.5`, Production images pinned):** `mvr-writing`, `follow-up-letter-writing`, `deviation-report-writing` and `capa-writing`, built on `clinical-core`. They contain generic GCP-level guidance only; company, institution and project rules stay in Knowledge.
    - One text serves every role: the Think Planner (workspace clinical manifest), the Writer and Revision (Writer image) and the Judge (Judge image, which still never holds the Writer's own task Skills).
    - The Planner sets the optional proposal field `documentType`, and the Studio Writer start accepts the same field. When it is absent, the content and digest are unchanged and `custom-document-task` alone applies.
    - The Writer brief names the selected Skill and its SHA-256, the run records `documentSkill`, and Judge and Revision get their own line.
    - Verified live (2026-12-12, company-test, [release walkthrough](../release-pilot5.md#final-company-test-walkthrough-company-test-5c0c3b03-owner-signed-in-synthetic-kst-204)): a Product Follow-up Letter conversation started from a visit. The Planner set `documentType: "follow-up-letter"`, then the Writer, Judge and an instruction revision ran on the new images.
    - Registry: `src/tasks/clinical-documents.ts`. Test: `npm run test:clinical-documents`.
    - An edit to a Skill needs `image:prepare`, a rebuild and the rollout deploy.
- **Agent-authored Skills** (Studio): Think turns the owner's natural-language feedback into a Markdown Skill proposal; the owner approves the exact content and SHA-256; approved revisions are discoverable in that case only and grant no runtime permissions. Code: `src/studio/authored-skills.ts`.

## Planned

From the feature mapping and the approved backlog: Visit Window Calculator, Protocol Quick Reference, Protocol Screening Checklist, Protocol and ICF change comparison, Excel Log Reconciliation, Multi-format Information Output, IRB Approval Letter Analysis, drug accountability arithmetic, SAE minimum information check, EDC-export analysis, Document Timeline in the product (Clinical Toolkit and Project › Timeline). Organization-level Skill approvals (Administration › Policies) are later. Each is built only with evidenced need and as a composition (Skill, sources, output specification, deterministic checks), not a per-utility agent.

## Frontend integration

None in the product. Studio exposes the legacy Timeline catalog entry and agent-authored Skill review to developers only ([Studio and platform](studio-and-platform.md)).

## Requirements for a future design

- A utility runs on explicit, authorized sources and shows their identity; outputs are editable and label machine-extracted values.
- Missing, conflicting and "needs confirmation" items are first-class output.
- Decision-support utilities say so in the output.
