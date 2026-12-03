# S2: approve, revise and re-review — implementation record and acceptance plan

**Status (2026-12-03):** implemented and verified **locally** (`5f3b18d`). **Not deployed. No paid run.** The deployed service stays in echo. Paid acceptance needs separate owner approval for deployment and execution.

**Design:** [proposal §10](../research/mira-2-implementation-proposal.md#10-s2-proposal-approve-revise-and-re-review-2026-12-03). **Evaluation plan:** [§11](../research/mira-2-implementation-proposal.md#11-s2-acceptance-criteria-and-evaluation-plan-proposed). **Owner decisions:** O-1 to O-8, approved 2026-12-03.

## 1. What was implemented

| Area | Behaviour | Code |
| --- | --- | --- |
| **A. Uploaded-document revision** | `POST /revise` with the Judge run of an uploaded review and **no** `baseRunId`. The base is the single reviewed case file, staged as "previous version" with the digest recorded in `reviewInputs`. Sources come from the review's recorded sources. The Judge run is the lineage parent; there is no synthetic Writer parent. Refused (409) for a multi-target review, a changed target or source digest, a partial or failed review, or a `baseRunId`. | `api.ts` revise route; `checkUploadRevisionBase` |
| **B. Decisions** | `decisions: [{ id, decision: accepted \| rejected \| deferred, modify?, instruction? }]`, plus `findingsSha256`.<br>**Binding and identity:**<br>• `findingsSha256` must equal the collected `findings.json` digest; otherwise 409 (stale).<br>• Exact `JF-nn` ids only.<br>**Modification:**<br>• Only an `accepted` decision with an explicit `modify` authorizes a change, through affected-location indices, or `true` for a finding without locations.<br>• An instruction is allowed only together with `modify`, up to 2,000 characters, and applies only within the approved locations.<br>• A `noChange` location needs an instruction to be approved.<br>• A finding about another document is refused.<br>• At least one approved location is required.<br>**Refused:** unknown fields, duplicates, out-of-range or repeated indices, and mixing with the legacy `applyIds`/`notes`.<br>**Compatibility:** the legacy path is unchanged. | `resolveDecisions`, `prepareDecisions` |
| **B. `selected-findings.json` v2** | Schema `mira.selected-findings/2`. Contents:<br>• `binding` (Judge run, findings digest, mode, base digests);<br>• `rules`;<br>• `approvedChanges` (approved and not-approved locations, instruction);<br>• `acceptedWithoutModification` (`accepted_pending_verification` / `_finalization` / `_no_document_change`);<br>• rejected, deferred and undecided ids.<br>It has no `applyMode`, and states that acceptance and revision do not resolve any clinical issue. | `selectionDocument` |
| **Ledger** | `revisionInputs` on revision entries (both modes): mode, schema, Judge run, findings digest, base (`case_file` or `run_artifact`, with digest and key), sources, decisions key and digest, and the approved scope. `ReviewInputs` gains `purpose`, `before`, `decisions` and `claims`. An uploaded revision records "(none recorded: …)" as its original instructions, so later reviews never read the revision rules as a writer task. | `ledger-core.ts` |
| **C. Closure re-review** | `POST /judge { runId: <revision>, reviewMode: "closure" }` stages:<br>• the sources;<br>• the revised deliverables as "artifact under review";<br>• `before-revision__<name>` (reference only);<br>• `owner-decisions.json` (approved scope; not under review);<br>• `reviser-claims__revision-notes.md` (claims, not proof).<br>The `findings.json` may carry `closure[]` (per approved location: implemented, partially implemented or not implemented, with an observation) and `unapprovedChanges[]`, both strictly validated. The server computes a status for every approved location (unreported is `not_reported` and is never treated as done), the open items from the decisions (deferred, undecided, accepted pending), out-of-scope entries, and a fixed statement that the result is document state only. Closure of a legacy (schema 1) revision is refused. | `reviewRevision`, `judgeView`, `closureSummary` |
| **D. Independent re-review** | The default for a revision run. It stages the sources and the revised document only: no findings, decisions, reviser notes or before-version. For an uploaded lineage it uses no writer-task text. | `reviewRevision` |
| **E. Integrity** | The original case file is never written; the only new R2 object is the work-area `selected-findings.json`. The DOCX validation claim is unchanged: the deterministic `verify-docx.py` covers revision deliverables when a template is staged; it still does **not** cover Judge review targets. | — |
| **O-3 Skill (generic)** | In `document-review`, "Evidence status and finding boundaries":<br>• supported, contradicted or not established;<br>• not established ≠ the event did not happen;<br>• a documentation defect needs a citable applicable requirement and is kept apart from the event;<br>• one finding per issue: split when evidence, kind, remedy or likely decision differ; keep shared-remedy places together.<br>Also a closure section. `document-revision` was rewritten for location-scoped approvals, with the old residue removed. | `skills/tasks/*` |
| **Studio (minimal)** | Per-finding decision select, location checkboxes, instruction field, revision offered for single-document upload reviews, a re-review mode choice for revision runs, and a closure display. | `app.js.txt` |
| **Echo** | The simulated Judge emits `closure[]` from the staged decisions; closure context is never counted as a source. | `document-agent.ts` |

## 2. Local verification (2026-12-03)

| Suite | Result |
| --- | --- |
| `typecheck`, `check` (dry-run bundle) | pass |
| `test:unit` | 46/46 (5 new S2 tests) |
| `test:shim` | 38/38 (9 new S2 scenarios) |
| `test:selftest-shim`, `think-safety`, `utility-shim`, `utilities`, `accounting`, `e1r`, `e1-preservation`, `think-responses`, `luna-compat`, `timeline-b`, `recover-reply` | pass |
| `test:studio-auth` | not run: it targets a deployed service (`MIRA_BASE`) |
| `test:studio-e2e` | **extended but not run:** it needs an echo deployment, which is not authorized |

**S2 scenarios covered (shim):**
- uploaded revision lineage and pinning;
- partial-location approval;
- accept without modify;
- reject, defer and undecided;
- 19 refusal cases (stale digest, unknown, duplicate or out-of-range ids, modify on reject or defer, an instruction without modify, a `noChange` location without an instruction, mixing with legacy, a legacy body or `baseRunId` on an upload, a missing digest, unknown fields, an over-long instruction, empty decisions), all **before** any reservation or stored selection;
- unsafe uploaded bases (multi-target, changed target or source, a finding about another document, a partial review);
- Writer-based compatibility (legacy and decisions);
- closure versus independent input isolation;
- `reviewMode` refusals;
- the closure view (`not_reported`, open items, tampered decisions);
- concurrency (`duplicate_active`), the case budget (402), and a confirmed start failure (500, reservation released by the existing rule).

**Edits to pre-existing tests** (none weakens a check):
1. **Shim F2:** `revisionDefaultKeepsRevisionNotes: true` became `revisionDefaultExcludesRevisionNotes: true`. This is the approved behaviour change (§10.E: independent re-review does not stage the reviser's notes). The new assertion is stricter: exactly one run, with no file matching `revision-notes`.
2. **Shim S1 upload-review scenario:** renamed from "cannot be revised (review only)" to "is not revised through a base run (it has none)". It sends the same legacy body and expects the same 409, which now comes from the `baseRunId` rule.
3. **`studio-e2e`:** the same rename for the corresponding check. The final "case keeps every run" threshold rises from ≥ 7 to ≥ 10 because the S2 block adds three runs (revision, independent re-review, closure re-review).

## 3. Code review of the S2 changes (focused, self-review; findings reported, not yet corrected)

| # | Severity | Finding | Evidence | Proposed correction (needs owner approval) |
| --- | --- | --- | --- | --- |
| CR-1 | **important** | A **second-round revision** whose base is a revision of an uploaded document stages the **pre-revision original** as a `"source document"`. The run-mode path builds sources from `base.inputNames`, which include the uploaded base file. The reviser, told to re-check evidence in the sources, can re-anchor on the very value that was corrected. | Throwaway shim probe (not committed). Staged inputs: `a.docx` as "source document", `draft.docx` and `revision-notes.md` as "previous version". | When `base.revisionInputs` exists, take sources from `revisionInputs.sources`, never from `inputNames`; add a shim scenario. |
| CR-2 | minor (partly pre-existing) | When the base is a revision run, its `revision-notes.md` is staged as a "previous version". Under decisions, a finding about the notes could be approved for modification. | Same probe; the behaviour predates S2 for legacy revisions. | Exclude `revision-notes.md` from `previous` and from the decision base artifacts. |
| CR-3 | minor | The O-3 example "report X with the records reviewed" in `document-review` closely echoes a requirement discussed in the SIM-ALDER assessment. It is generic in form, but the owner asked for no benchmark-specific text, and name-based hygiene greps cannot detect it. | `skills/tasks/document-review/SKILL.md`, "Evidence status and finding boundaries" | Replace it with a neutral example, or drop the example. |
| CR-4 | minor (fail-closed) | In a run review where a deliverable was renamed `artifact__<name>` (a name collision with a source), a finding citing the renamed artifact is refused as "another document". | Code reading | Map `artifact__` names back when checking. Acceptable as is, because it refuses rather than permits. |
| CR-5 | note | One active revision per Judge run: the ledger's duplicate guard (role, label, parent) refuses a second, different decision set on the same review while the first is active. This is intended serialization, but undocumented in the UI. | Shim concurrency scenario | Document it, or include the decisions digest in the label. |
| CR-6 | note | Closure statuses are **model-reported**. The server is deterministic only about completeness (`not_reported`), out-of-scope entries and the decisions digest. It does not itself diff the documents; acceptance criterion 5 (§11) remains Claude Code's own XML and text diff. | Design | None in S2; stated in limitations. |
| CR-7 | note | A finding without an `artifact` passes the document check in a multi-deliverable run revision. | Code reading | Acceptable. The approved locations still bound the change. |

No finding affects the paid gate, budget reservation, originals or the legacy revision path.

## 4. S2 paid acceptance procedure (proposed; not authorized)

**Fixtures:** fresh, synthetic and fictional (study NRV-118, Norvane Biologics, Site 07), built 2026-12-03. They use a different document type, study and conditions from SIM-ALDER and SIM-LINDEN.
- **Location:** outside the repository, at `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-fixtures\`. The builder, the construction note listing the planted conditions, and the renders are in the owner-only folder `…\mira-s2-owner-only\`. They are never staged and never copied here.
- **S2-A** (uploaded revision; 3-page follow-up letter):
  - `NRV-118_Site07_RMV4_Followup_Letter_DRAFT.docx` (`f17a067a…`);
  - `nrv118-site07-rmv4-visit-notes.txt` (`0beb3668…`);
  - `NB-MF-02_Monitoring_Followup_Letter_TEMPLATE_v3.docx` (`c99e08cd…`).
- **S2-B** (robustness decisions; 1-page memo):
  - `NRV-118_Site07_IP_Reconciliation_Memo_DRAFT.docx` (`40f02960…`);
  - `nrv118-site07-ip-log-extract.txt` (`d3f8c44c…`).

**Procedure for each case:**
1. **Stage 1 predeclaration** (owner or independent session; [template](s2-predeclaration-template.md), filled **outside** the repository): the intended decision for each planted issue, the semantic expectations, and the S2-B instruction wording. Freeze it with its SHA-256.
2. The owner uploads the files and starts the review in Studio. The developer session does not create cases or upload.
3. **Live mode** for the step, after deployment approval: one paid review with no retry. Echo is restored after each case.
4. **Stage 2 predeclaration,** after the review and before the revision: map each `JF-nn` finding to a planted issue or to "other". Freeze the exact decisions (ids, location indices, instructions) with their SHA-256.
5. One paid revision from the frozen decisions.
6. One paid closure re-review. An independent re-review is optional, only if the budget allows; it is not in the base plan.
7. **Tier 1 checks** by Claude Code, criteria 1–7 of §11:
   - lineage and digests;
   - `selected-findings.json` equals the frozen decisions;
   - staged roles;
   - closure completeness;
   - **its own text and XML diff showing no change outside the approved locations**;
   - DOCX validation and renders;
   - integrity, settlement and echo.
8. Independent semantic assessment from a packet, as in S1.

**Rules:**
- A decision type with no matching finding is recorded as **not exercised**: no retry, no fixture change.
- Stop the envelope at the first refused, failed or contract-rejected step, and record it.

**Budget:** planning envelope **$3.00 (O-5), $0.00 spent.** Estimate per case: review $0.12–0.25, revision $0.15–0.50, closure $0.15–0.30, about $0.45–1.05 in total. Two cases come to about $0.9–2.1. $1.00 is reserved per run, sequentially, within the $2.00 case budget. No model, budget or limit change.
