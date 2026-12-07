# ADR-69 Slice 2, increment 2: formal review requests and queues, and the agent-driven knowledge direction (2026-12-05)

**Context.**
- The owner accepted the Company Knowledge review (ADR-68). The stale-picker and calendar-date corrections were made (ADR-68 §4a).
- Two directions from the owner:
  - proceed with the planned Slice 2 review workflow (plan §10: "review requests and queues in My Workspace and the PM review queue", formal approval by Reviewer/QA);
  - record a product direction on document discovery.

**Decision 1: product direction (owner, 2026-12-05).**
- Manual document selection and explicit task-role assignment are **temporary interaction mechanisms**, not Mira's intended primary workflow.
- Users should be able to describe a CRA task conversationally. Think finds the accessible Company Knowledge, Project Knowledge, Institution Knowledge and Operational Records; identifies and inspects the relevant documents; reasons about their applicability; and decides each document's task-specific role.
- Roles are **contextual**, never permanently assigned to files.
- Discovery and interpretation are agent-driven, using the existing registry, Reader and retrieval capabilities. **No** exhaustive deterministic SOP-applicability or document-role classification engine.
- Manual selection remains an optional way to direct the agent.
- The current picker's "current version only" rule is a constraint of that picker, not a prohibition on historical versions in appropriate clinical contexts.
- This increment does **not** build autonomous discovery. It avoids anything that would block it: a review request carries only the draft version and an optional free-text scope, never a reference list or per-file roles.

**Decision 2: formal review requests (the smallest end-to-end review workflow).**
1. **Request.**
   - A holder of `draft.share` who can read a **shared** draft version requests its formal review, with an optional scope.
   - The request pins the version id and SHA-256. A personal draft must be shared first, and a version has at most one open request.
2. **Decide.**
   - A Reviewer/QA (new project action `draft.approve`, reviewer role only) who can read the version decides it once:
     - **approved**: formal approval of that exact version. It is *not* release, issuance or transmission, and the draft keeps its draft notice;
     - **changes requested**: a reason is required.
   - The requester and the draft's author cannot decide. The requester may withdraw an open request.
3. **Queues.**
   - My Workspace shows requests the user can decide or made.
   - The project's Reviews tab shows the project queue.
   - Every request is filtered through the ordinary version read check: site scope, blinding, personal scope and membership. A request on an unreadable version is invisible and returns 404.
4. **Audit.** `review.request`, `review.approved`, `review.changes_requested` and `review.withdrawn` are project audit events whose target is the version. The organization export includes requests on versions the exporting owner can read.
5. **Schema.** The same unreleased v6 step adds the `review_requests` table. v6 exists only on `slice-2`.

**Decision 2a: corrections after the independent review (2026-12-05).** The independent review confirmed the design and raised two material findings, corrected in `2af24dd`:
1. **Pending work stays visible.** A queue is an operational workspace, not a history list. Open requests come first; the display limit (200) is applied only after the version read check and queue eligibility, so newer closed or unreadable requests cannot hide actionable open requests. The full history of one version stays on the draft. The same queries and authorization are reused; no new queue subsystem.
2. **Consistent approval status.** Point 2 above ("the draft keeps its draft notice") is superseded: the unconditional "Not approved" notice contradicted an approved version. The notice (draft page, read-only text, export header) now follows the version's own latest formal review decision for its exact digest: approved ("Formally approved (this exact version). Not released, issued or transmitted."), changes requested, or the draft notice. Draft creation, review, changes requested, formal approval and release remain distinct; approval is still not release, issuance or transmission. No lifecycle subsystem was added.

**Decision 2b: no ordinary new request on an approved version (owner, 2026-12-05).** An ordinary review request on a version that is formally approved (same id and digest) is refused (409); the approval record and its exact version binding are preserved, and new versions get their own requests. An explicit approval withdrawal or reopening workflow, for issues found after approval, is deferred to the release and document lifecycle discussion. No lifecycle subsystem.

**Monitoring Companion (owner, 2026-12-05).** A planned workflow-oriented feature group, not a separate agent or subsystem: monitoring preparation, visit support, MVR and Follow-up Letter production, findings and issue management, follow-up action tracking and next-visit preparation, reusing the Knowledge, Conversation, Document Production, Review, Contact Log and Task/Issue capabilities. Scope to be set through CRA workflow simulations; nothing implemented ([feature documentation](../features/operational-records.md#monitoring-companion-planned-feature-group)).

**Judge-assisted review** waits for an independent product and architecture assessment before its implementation direction is decided.

The local preview now seeds a readable synthetic DOCX follow-up letter (`scripts/lib/synthetic-docx.mjs`) instead of Markdown. Living feature documentation was established in [docs/features](../features/README.md).

**Deferred (next increments):**
- Judge-assisted review on a request: the ADR-57 uploaded-document path applied to the registered draft, with Company Knowledge found by the agent, not listed by the user;
- the Evidence Inspector for findings, location approval, revision and independent re-review;
- release;
- the autonomous discovery workflow itself.

The local preview seeds a shared draft with an open request, so the review flow can be tried in a browser.
