# ADR-53 Product Design Track alignment and target entity model

Owner direction, 2026-12-03, adopted in principle on the [product roadmap alignment assessment](../research/product-roadmap-alignment.md). The final wording is for owner review. **Architectural direction only:** it authorizes no implementation, migration, agent, connector, storage system, Skill change or UI. ADR-50, ADR-51 and ADR-52 still apply.

1. **Product capability groups are compositions.**
   - The groups are Project, Document, Communication, Monitoring and Workflow Intelligence, and the Clinical Toolkit.
   - They are compositions of the one agent system (Think, Harness, Judge), Skills, native tools and authorized context.
   - They are not six agents.
   - The Product Design Track proceeds separately. Its planning materials and synthetic prototypes stay outside Developer Studio, which remains the engineering and evaluation environment.
2. **Target logical entities** (distinctions, not schemas):

   | Entity | Meaning |
   | --- | --- |
   | Organization | Company knowledge, members and organizational policy |
   | Project / Study | Persistent shared clinical project context |
   | Site | Site-specific scope within a project |
   | User | An individually identifiable actor |
   | Conversation | A private user conversation in an authorized context. A user may hold several in one project |
   | Work Session / Case | A bounded unit of work or evaluation |
   | Run | One execution |
   | Document and Version | Source and artifact identity |
   | Project Record | Shared operational information with provenance |
   | Event and Decision | Attributable operational activity and authorization |

   A Studio case is conceptually a **work session**, not the product Project. `ProjectAgent` is keyed per case (`src/studio/api.ts:176`). No storage migration, rename or Durable Object identity change is made to match this model.
3. **Shared context keeps epistemic states distinct.** These states stay separate:
   - original source records;
   - extracted claims;
   - proposed actions;
   - human-approved records;
   - evidence-supported facts;
   - authorized decisions;
   - actual execution results.

   Approving a record does not establish the truth of every claim in it. An approved Contact Log entry saying a CRC reported training completion does not show that completion was verified. An approved AI-generated record keeps its provenance, evidence status and authority limits. Private conversation history and unapproved model output never silently become shared project state. No project-record database or general state machine is introduced by this decision.
4. **Identity and authorization.**
   - Design for organization, project and site boundaries.
   - Project-level authorization may come first if it suffices for the selected pilot.
   - Site-specific and blinding-related restrictions are enforced before any pilot that needs them.
   - Product approvals become attributable to individual authorized users.
   - Private conversations stay separate from shared project records (C4, C5).
5. **Deterministic computation is separate from model interpretation.**
   - The Document Timeline utility (executor and risk classes in `src/utilities/contracts.ts`) is the precedent.
   - It is not the home for EDC analysis.
   - Future EDC-export analysis, snapshot comparison and date calculation get their own responsibility boundaries, and are built only when an actual capability requirement justifies them.
6. **Execution policy and readiness.**
   - Simultaneous availability of Think and document execution is a product integration requirement, distinct from live Think consultation.
   - The development-time mutual-exclusion gate stays until a per-role execution policy is designed, approved and verified (ADR-52 §2).
   - The prerequisites for real clinical data are: enforced container network isolation, user identity and access controls, and conversation lifecycle controls.
7. **Sequence (unchanged in substance).**
   1. S2 qualified closure and final regression;
   2. this ADR;
   3. S3 and Company Knowledge Stage 1 preparation in parallel;
   4. evidence-driven integration design, with the target entity and context contracts clarified on paper first;
   5. minimal approved integration;
   6. S4 independent held-out validation;
   7. product foundation and MVP;
   8. feature expansion.

   Product features and external connectors are not prerequisites for S4 acceptance. The runtime is not migrated merely to match a future product diagram.

**Owner clarification (2026-12-03), approving ADR-53:**
- **Feature groups are provisional.**
  - The product feature groups may evolve through independent product discovery.
  - All current and future groups are compositions of shared agents, Skills, deterministic tools, connectors and authorized context. None is a dedicated agent or runtime.
- **The entity model is direction, not schema.**
  - The target entity model is a conceptual direction, not a finalized implementation schema.
  - It must not unnecessarily constrain future communication records, external clinical-data references, monitoring findings, commitments or other product requirements.
- **Product discovery adds no engineering requirements.**
  - Separate product discovery is under way: Contact Log automation, email integration, EDC-assisted in-house monitoring, pre-visit monitoring checklists and other CRA workflows.
  - These are not implementation requirements for S3 or prerequisites for S4.
- **Nothing is started:** no entity migration, product UI, new agent or connector implementation.
