# ADR-68 Slice 2, increment 1: Company Knowledge library (2026-12-05)

**Context.** The company account is not yet available, so Slice 1 deployment and owner acceptance are pending. The owner directed Slice 2 development to continue on a separate branch (`slice-2`), with Slice 1 (`1406664`, deployment preparation `e950981`) kept deployable on `main`. Slice 2 (plan §10) starts with "Knowledge › Company: an organization-scoped, versioned Company Knowledge library managed by organization Admins" (§7).

**Decision: the smallest end-to-end increment, built on the existing registry and agent paths.**
1. **Company documents are registry documents** with scope `organization`, domain `company` and project `''`. Their kinds are `sop`, `working_file` and `template`. They live under the same `org/<orgId>/d/<doc>/<version>/<name>` keys, with immutable versions, the digest checked at upload, and the same streaming upload helper as project documents. There are no new tables. OrganizationStore schema v6 is additive: `documents.applicability`, `documents.retired_at`, `versions.effective_from`, `versions.change_note`.
2. **Access.** Every active organization member reads Company Knowledge; it is never blinded or derived. Owners and admins manage it (new organization action `knowledge.manage`): register, add a version, retire or restore. Its events are organization-level audit entries (project `null`).
3. **Applicability is a free-text statement plus an effective date per version.** No SOP normalization and no field-by-field template mapping: the agents read and apply the documents.
4. **Use in work: by reference, pinned.** When a conversation starts, the user may select the current version of any non-retired company document alongside project documents. From then on it is an ordinary conversation source: Think staging, the Reader, the Writer (a company template is a template) and every Slice 1 authorization boundary apply unchanged. A company source carries a label (kind, title, version, effective date, applicability) into Think's catalog (`sources.txt`) and into the Writer's brief. Retiring a document stops new selection only; conversations that pinned a version keep working.
5. **Judge and formal review integration is deferred** to the Slice 2 review workflow. It builds on registered Product drafts (the authorized document lifecycle), not on raw Writer artifacts (ADR-66).
4a. **Correction after the owner's review (2026-12-05).**
   - A new conversation may select only the *current* version of a company document. A stale page gets a 409 with a refresh instruction, and the UI offers a refresh.
   - This is a constraint of today's picker, not a prohibition on historical versions: they stay readable, and existing conversations keep the version they pinned.
   - Effective dates must be real calendar dates (`2026-02-30` is refused).
6. **Local browser preview.** `npm run product:preview` runs the real Worker under the existing Node shim (as `test:product` does), with synthetic seed data, local stand-in Access identities and stubbed Think and Writer. It binds to 127.0.0.1 only and keeps data in memory. It is a development aid, not a deployment path.

**Deployment note.** Schema v6 exists only on `slice-2`. A Slice 1 environment that later receives this code migrates additively, and `scripts/mode.mjs` then refuses older targets (schema floor), as designed.
