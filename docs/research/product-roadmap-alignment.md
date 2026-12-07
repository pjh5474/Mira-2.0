# Product discovery and engineering roadmap alignment (read-only assessment, 2026-12-03)

**Status:** accepted by the owner (2026-12-03). ADR-53 was adopted in principle with refinements; see [ADR-53](../decisions/adr-053-product-design-track-alignment-and-target-entity-model.md). The draft wording at the end of this document is superseded by the ADR.
- This is an assessment, not an authorization. Nothing here changes ADR-52, the S2 closure record (pending acceptance) or the implementation sequence.
- It authorizes no UI, agent, connector, shared library, storage or Skill.
- The product capability groups are the owner's Product Design Track proposal. The code references were inspected on 2026-12-03 at `10050b9`. Where something was not inspected, the text says **not verified**.

**Legend:**
- **Exists**: a working, tested path, usable as it is.
- **Partial**: the parts exist, but the composition or contract that the feature needs does not.
- **None**: nothing in the code.

## 1. Existing capabilities that directly support the proposed features

| Product group | Supporting capability | State |
| --- | --- | --- |
| **Document Intelligence** | Review of any uploaded or Writer document (S1, `document-review` Skill, typed findings with locations). Location-level approval, revision and closure, including uploaded originals (S2, `src/studio/findings.ts`, revise route `src/studio/api.ts`). The confirmation is bound to the staged authorization (S2 §17). Writer production with template preservation (Harness). Revision lineage and digests in the ledger (`revisionInputs`, `parentRunId`) | **Exists** for one case and one user. Not held-out validated (S4) |
| Document Workspace: explicit document and evidence selection | Owner-direct route with designated originals (F1, owner-direct). **Not** in the Think-coordinated flow | **Partial**, and the gap belongs to S3 |
| Document Workspace: original request preservation | Run instructions are stored, but the ledger view strips them (`case.ts:54`, F8). There is no `request.md` | **Partial**, the gap belongs to S3 |
| Document Workspace: exact template-to-output binding | `#postprocess` verifies against the first template found (`document-agent.ts:893`, F7 defect) | **None**, the gap belongs to S3 (F7) |
| Document Workspace: versions, lineage, approvals | Findings digest; pinned bases; `selected-findings.json` (`mira.selected-findings/2`); closure statuses | **Exists** for revisions |
| Document Workspace: proposed, approved, applied and unresolved changes | S2 holds the data: findings (proposed), decisions (approved, rejected, deferred, undecided), the reviser's claims (claimed), and closure statuses (`implemented` / `not_implemented` / `not_reported`). Closure is model-assessed, not proof (ADR-52 §1) | **Partial**: the data exists for revisions only; there is no general vocabulary |
| **Project Intelligence** | Think workspace profile: `listCaseFiles`, `read`, `grep` and `readDocument`, up to 12 original reads, consulted sources recorded (F9). Paid verified on SIM-HARBOR and SIM-DAL. E1-L lookup failed, and Think's draft review failed (SIM-LINDEN, SIM-ORCHARD) | **Partial**: within one case, not validated as a capability |
| **Clinical Toolkit** | Clinical Skills `core`, `monitoring-follow-up`, `site-readiness` and `issue-deviation-capa`. Document Timeline utility (`src/utilities/contracts.ts`: contract, risk class, executors, echo/live modes, cost ceilings). Shared xlsx export (`src/export/xlsx.ts`) | **Exists** as Skills and one utility. The live timeline is off (`modes.live: false`) |
| **Monitoring Intelligence** | `monitoring-follow-up` Skill (visit evidence, procedure, actions through closure). The utility contract classes executors as `e1` deterministic, `e2` extraction or `e3` Document Agent, with risk `R0`–`R2`. This is the existing place to separate deterministic EDC-export analysis from semantic interpretation | **Partial**. There is no EDC-export utility, and none is proposed here |
| **Workflow Intelligence** | Think evidence tools; the timeline's date roles; the SDK's `schedule()` and `submitMessages` (F10: unused); the S2 action-tracking wording in `monitoring-follow-up` | **Partial** for drafted recommendations. **None** for event-driven updates (no project event model) |
| **Communication Intelligence** | Nothing specific. A pasted email or call note could be uploaded as `evidence` and reviewed or drafted from, but there is no contact entity, no Contact Log template and no attribution to a project or site | **None** |
| Contextual assistant across contexts | Think is keyed **per case**: `ProjectAgent.getByName(caseId)` (`src/studio/api.ts:176`, `:281`). There is no study-, site- or organization-level context | **None** beyond one case |

## 2. Missing shared architectural contracts

1. **Entity model.** Organization, Project/Study, Site, User, private conversation, work session, Run, Document and version, verified project record, and event or decision have no defined relationships.
   - Today the only container is the **Case**: an R2 prefix `studio/<case>/`, a `CaseLedger` DO and a `ProjectAgent` DO.
   - Note that the code's "ProjectAgent" already means "per case". The name must not be read as evidence that a Case is a Project.
2. **Identity and access (C5).** There are two bearer tokens (Studio, admin) and no user principal, per-project or per-site access list, or audit of who approved what. The S2 decisions record *what* was approved, not *who* approved it.
3. **Conversation lifecycle (C4).** Purging a case does not empty the Think session (`docs/limitations.md`). Private conversations need an owner, a scope and a deletion contract before multi-user use.
4. **Verified project record and event contract.** F10, the Living Status Report, open-issue tracking and next actions all need a record of what is scheduled, completed, recommended or authorized, with provenance (C2) and a verification state. None exists. It is distinct from case files, run outputs and conversation text.
5. **A general change-state vocabulary** for proposed, approved, applied, verified and unresolved changes, across documents, actions and records. S2's revision-specific states are the tested starting point.
6. **Controlled knowledge role (C3).** There is no distinct role for company knowledge versus event evidence. A `reference` SOP is staged as a source document. This is decided after J1.
7. **Execution policy.** Per-role execution switches and concurrent Think, Writer, Judge and Revision (ADR-52 §2) are classified as future work but not designed. The two-request limit is still open (proposal §8, open question 4).
8. **Network isolation.** Enforced container egress is a mandatory readiness item (ADR-52 §5) and not yet designed.

## 3. Requirements that belong to S3 or Knowledge Integration

**S3: Direct Evidence and exact template binding.** These are already in scope; the product alignment adds no new items, only acceptance emphasis.
- **F1:** per-request designated evidence in the Think-coordinated flow (cap and wrapper) and a preserved `request.md`. This covers *explicit selection* and *original request preservation*.
- **F7:** `outputs: [{ name, template }]`, digest-covered, verified per binding. An ambiguous binding reports "not verified". This covers *exact template-to-output binding*.
- **F8:** `instructionsSha256` and the request digest in the ledger view. This covers auditability of what a run received.
- **Expose, do not redesign:**
  - versions, lineage, location approvals and change states already exist from S2;
  - S3 only needs to keep them intact for Think-coordinated outputs: same roles, same digests, the same `selected-findings` path.
- **Explicitly excluded** (per the owner): an embedded Word editor, tracked changes and batch revision.

**Company Knowledge Integration** (after Stage 1 J0/J1, separately authorized):
- the C3 controlled-knowledge role and the register-row provenance question (C2 ambiguity);
- the C1 copy-in-at-registration rule for any shared library;
- the `clinical-core` incremental-benefit measurement (ADR-52 §4).

## 4. Requirements for a separate product backlog (not S3, Knowledge or S4)

- **Communication Intelligence:**
  - owner-supplied email and call notes, contact extraction, project and site attribution, Contact Log drafting, approved action items;
  - deferred: email sync and call recording.
- **Monitoring Intelligence:**
  - synthetic EDC-export analysis as an `e1` utility, with semantic interpretation through `monitoring-follow-up`;
  - a pre-visit checklist;
  - excluded: real EDC access, Playwright, write-back.
- **Workflow Intelligence:**
  - next actions, action extraction, status-report drafting;
  - Living Status Report, scheduling and event-driven updates, gated on contract 4 above;
  - no event-streaming infrastructure until the need is evidenced.
- **Product UX:** the Project Workspace, the contextual assistant, wireframes and synthetic prototypes, built separately from Studio. **Studio stays the engineering and evaluation environment.**
- **Multi-user operation:** identity, access lists and conversation lifecycle (contracts 2 and 3).
- **Project Intelligence validation (F9).** The owner-run Studio question sets are a no-code validation step. They can be scheduled independently of the product UI.

## 5. Decisions needed before product UI implementation

Each decision is phrased as a question, with a recommendation.

1. **Is a Studio Case a work session or a Project?**
   - **Recommendation:** a *work session* under a Project.
   - The Project/Study and Site would be new parent entities. Verified project records would belong to the Project, not to any one case.
   - Decide this on paper before S4, so S4 does not measure a context model that will change. No storage or DO identity migration without separate authorization.
2. **Where does the contextual assistant's state live: per case, per project or per user?**
   - **Recommendation:** per user *within* a project for private conversation (C4).
   - Shared context would come only from verified project records and designated files, never from another user's conversation.
3. **What is a verified project record, and who verifies it?**
   - **Recommendation:** a human-approved, digest-pinned record with provenance (C2) and an explicit state (scheduled, completed, recommended, authorized).
   - Model output is never a record until approved. Defining this precedes any Workflow or Living Status work.
4. **Identity granularity: per project, or per site within a project?** This is the C5 ambiguity and a product decision. **Recommendation:** design for per site; implement per project first.
5. **Execution policy:** keep the current mutual exclusion until the per-role switch and concurrent-execution verification are designed (ADR-52 §2)? **Recommendation:** yes. Record that "Think and Harness always available" is a product requirement for the integration stage, not a reason to relax `gate.ts` or `think-gate.ts` now.
6. **Readiness:** should enforced egress and conversation purge be preconditions for *any* real-data product pilot? **Recommendation:** yes; both are already readiness items (ADR-52 §3, §5).

## 6. Conflicts with ADR-52 and the existing sequence

**Consistent:**
- **The execution gate:** the request treats it as development-time, as ADR-52 §2 already does.
- **The Case:** the request says not to assume it becomes the product Project; C1 already says per-case copying is not the permanent library.
- **The sequence:** S2 → S3 ∥ Knowledge Stage 1 → conditional clinical-core and consultation → minimal integration → S4 is unchanged.
- **S4:** the held-out objectives are unchanged. A synthetic end-to-end CRA scenario can be an *additional* S4 case, not an acceptance prerequisite. The three S2 unexercised conditions stay carried forward, unpassed (S2 §18).

**Tensions to resolve:**
1. **ADR-51, "one agent system, not several clinical agents".**
   - Six "X Intelligence" groups read naturally as six agents.
   - **Recommendation:** record them as *product capability groups realized as compositions* of Think, Harness, Judge, Skills and utilities, as in proposal §8's feature backlog. They are not agents or runtimes.
2. **Sequencing of the context model.**
   - Proposal §9.3 places the UI after readiness, which still holds.
   - However, a Project Workspace-first UX depends on the entity model (decision 1), and "minimal integration" happens before S4.
   - **Recommendation:** add a paper-only entity and record-contract decision to the integration-stage entry criteria, without implementation, so integration and S4 do not lock in the Case-only model.
3. **Naming.** `ProjectAgent` is per case. If the product introduces a Project entity, the name will mislead.
   - **Recommendation:** note this in the integration design. Do not rename the DO now: identity changes are not authorized, and a rename is a migration.

**Proposed ADR wording**, for the owner to adopt or amend. Not written to `decisions.md`.
> *ADR-53 (draft) Product Design Track alignment.*
> - The Product Design Track proceeds separately, with planning materials and synthetic prototypes outside Studio.
> - Product capability groups are compositions under ADR-51, not agents.
> - The engineering sequence of ADR-52 is unchanged.
> - Before minimal integration, the owner decides on paper:
>   - the entity model (Case as work session under Project);
>   - conversation scope;
>   - the verified project-record contract.
> - Think and Harness availability is a product integration requirement, handled by the ADR-52 §2 per-role policy, with no change to the gate until it is designed and verified.
