# ADR-48 Proposed: direct evidence and context augmentation (not authorized)

Proposed owner direction, 2026-12-01. **Investigation and design only. Not adopted and not authorized for implementation.** It refines ADR-47 P0-A and P0-B. The priority order is unchanged. [Design note](../research/direct-evidence-and-context-augmentation.md)

- **Direction.** Files the user uploaded or explicitly selected for a task go to the Writer as originals by default, within the authorized scope. Think stops being a mandatory selection bottleneck. Its role becomes:
  - interpret intent;
  - discover project documents, SOPs, Working Files and earlier decisions the user did not attach;
  - supplement the evidence with source-grounded context;
  - delegate;
  - review.
- **Three layers:**
  - user-provided and selected evidence;
  - retrieved project context;
  - organizational and domain knowledge.

  The original request, approved source versions, authorization boundaries, input integrity and approval digests are preserved. Think's interpretation and RAG summaries never replace authoritative sources.
- **Explicitly excluded:** sending every project document, removing resource limits, bypassing approvals.
- **Finding (code at `37787f6`): the separation is not supported today.**
  - The booked snapshot is every case file, and a file has no layer or origin.
  - Writers receive only Think's ≤8 proposal files, although the Writer accepts 40.
  - The original user request never reaches the Writer or the Judge; both see only Think's brief.
- **Smallest candidate changes:**
  - record a pinned layer-1 selection at submission;
  - split proposal inputs into platform-supplied user evidence and Think-chosen context files, both covered by the digest;
  - pass the booked request text and its SHA-256 to the Writer as its own section;
  - give the same inputs to the review path;
  - re-size the 8-file cap from measurement.

  All other limits and approvals stay. Existing proposal digests must recompute unchanged.
- **Evaluation before adoption:**
  - **Direct Evidence:** a within-task ablation on Task A.
  - **Context Augmentation:** a held-out task, authored and frozen outside the workspace; it needs the layer distinction first.
  - **Semantic Review:** on copies of the preserved Task A drafts in a fresh case, never in the preserved cases, with reference findings from the independent evaluations kept outside the workspace.

  Each paid run needs separate authorization.
