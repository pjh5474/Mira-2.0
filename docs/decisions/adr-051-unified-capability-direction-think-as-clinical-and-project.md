# ADR-51 Unified capability direction: Think as Clinical and Project Intelligence

Owner direction, 2026-12-02, after S0 closure. **Refines [ADR-50](adr-050-native-capability-first-and-capability-based-architecture.md), which still applies.** Nothing here authorizes implementation.

**Decision.**
1. **One agent system, not several clinical agents.**
   - **Think** is the centre of Clinical and Project Intelligence:
     - understanding intent and project context;
     - discovering documents;
     - understanding SOP and Working File relationships, applicability and procedural requirements;
     - grounded workflow advice;
     - open issues, deadlines and next actions;
     - coordination;
     - consultation for document work.
   - **Judge** stays focused on independent review: factual, procedural, structural and presentation defects, omissions and risks, correction proposals, and implementation re-review. It does not duplicate the Clinical Intelligence layer.
   - **Claude Harness** stays focused on professional document execution.
   - **Writer, Judge and Revision** are complementary execution roles, not separately growing knowledge systems.
2. **Think Consultation is an architectural candidate, not adopted.** Writer, Judge or Revision runs may later consult Think for clinical knowledge, procedural interpretation or project context.
   - **Requirements for any design:**
     - tenant, project and site boundaries are preserved;
     - authorization and approvals are unchanged;
     - pinned versions and integrity hold;
     - Judge keeps independent reasoning;
     - lineage stays auditable;
     - time and cost are bounded.
   - **Responses are advisory analysis, never evidence.** Callers can still inspect the authoritative sources.
   - **Consultation must never:**
     - expand an approved source manifest;
     - replace pinned versions;
     - change project state;
     - authorize decisions;
     - recurse or create circular dependencies;
     - wait on an occupied user conversation.
   - **Consultation is not mandatory.** Staged evidence and native document tools remain sufficient where they are.
   - **Mechanisms to evaluate before any choice:**
     - Think programmatic submissions and `chat()`;
     - Agents RPC;
     - sub-agents and agents-as-tools;
     - Claude Code MCP and Harness tools;
     - the existing pinning and authorization paths.

     MCP is one option, not a decision.
3. **Clinical Intelligence enhancement is a workstream that runs alongside S1–S4.**
   - **Knowledge layers:**
     - Soul: shared behaviour, evidence grounding and decision boundaries;
     - Clinical Skills: task workflow guidance;
     - Company Knowledge: authoritative SOPs, Working Files, registers and their relationships;
     - Project Context: the project's actual documents, events, decisions and records.
   - **Where it lives:** mainly in Think. Judge and the Harness keep role-specific Skills and access to evidence.
   - **The S0 gaps are generalized, not reproduced.** Skills will cover:
     - obligations, owners, deadlines and prerequisites;
     - separate issues kept separate;
     - event types (subject visits versus monitoring visits);
     - version applicability and conflicting identifiers;
     - confirmed versus conditional or provisional deadlines;
     - completeness against the procedures inspected;
     - reusing evidence already inspected;
     - the boundary between recommendation, fact and authorization.
   - **Bounds:**
     - no SOP lookups for simple factual questions;
     - Skills guide discovery and never hard-code mutable SOP requirements;
     - no SIM-KESTREL answers, identifiers, dates or known deficiencies in production Skills.
4. **The plan is refreshed periodically** from observed capability, quality and product needs. The roadmap is not fixed.
5. **Evaluation dimensions are kept separate:**
   - evidence discovery;
   - interpretation;
   - procedural completeness;
   - event semantics;
   - responsibility and authority;
   - deadline reasoning;
   - efficiency.

   Baseline cases serve regression and independent held-out cases serve generalization. If consultation is built, results with and without it are compared on quality, missed or incorrect obligations, unsupported conclusions, use of evidence, consultation frequency and usefulness, cost and time, and Judge independence. Multi-agent composition is not assumed to help.

**Relation to existing decisions.**
- **ADR-50:** refined. Think's role now explicitly includes Clinical Intelligence and consultation, and Judge is scoped not to duplicate it. The three-capability principle and Native Capability First stand.
- **ADR-48 and ADR-49:** consistent. Think augments the originals it is given and never replaces them. User-designated evidence goes to document tasks directly.
- **Judge isolation:**
  - **The current state:** the Judge container holds only `document-review` and the document Skills, and `studio-e2e` checks this. In the Experiment 2 contamination boundary, the review agent received no analysis.
  - **Why consultation conflicts:** a Judge that consults Think would receive analysis produced outside its own reasoning.
  - **What follows:** any Judge consultation must keep this isolation verifiable, for example by recording consultation as a labelled input or with an independent-only mode, before ADR-49's Document Review workflow relies on it.
- **Two-request limits** (per case and per experiment, S0): an experimental constraint. They must be revisited before Think serves as an always-available consultation or Q&A capability.
- **The Mira 2.0 proposal:** F9 (Think validation) is closed by S0. The S1–S4 sequence is unchanged, and S1 does not depend on consultation or on this workstream.

**Amendment (2026-12-02, end of day): status of the direction items.** No new infrastructure is authorized.

- **Adopted:**
  - Native Capability First (ADR-50);
  - the unified capability architecture: Think as the centre of Clinical and Project Intelligence, Judge for independent review, the Claude Harness for professional document execution;
  - periodic roadmap refresh based on observed results.
- **Architectural candidates (investigation only; not decisions):**
  - Think Consultation from Writer, Judge and Revision;
  - conversation-scoped Think identity;
  - separating private conversation memory from shared project and site context;
  - agent identity, context scope, authorization and memory architecture;
  - reusable company SOP and Working File knowledge;
  - composition through native Skills, sub-agents, scheduling and workflows.
- **Deferred product and infrastructure ideas:**
  - NAS and external document-source integration;
  - event-driven Project Intelligence;
  - a Living Status Report;
  - project health checks and multi-site intelligence;
  - operational analytics;
  - K2 Streams and Basin, only if future requirements justify them.
- **Studio (owner decision):**
  - Mira Studio stays a development and capability-validation environment. Assessments prioritize reasoning, evidence, document quality and execution integrity over product UX, and Studio usability work is not added to the current scope.
  - A user-facing product UI is developed before internal CRA user testing.
  - Before multi-user testing, the following are verified: authentication, authorization, data isolation, concurrency, load behaviour and operational safety.
  - The internal demo date depends on actual product readiness, not a fixed milestone.
