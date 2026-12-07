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

### 3.1 Corrections CR-1 to CR-3 (owner-approved 2026-12-03; `cdf7de5`)

| # | Change | Verification |
| --- | --- | --- |
| CR-1 | When the base is a revision with a recorded lineage, its sources are exactly `base.revisionInputs.sources` (pinned), never its other inputs. An earlier document version is never staged as a source. A recorded source that is missing or has a different digest is refused (409) before any reservation or stored selection; nothing is substituted. The original uploaded document is not staged for a later revision. Historical versions appear only in a closure review, under their own "version before revision" role. | Shim: upload → revision 1 → revision 2 with exact staged names, digests and roles, base origin and run, recorded sources, and the closure roles of revision 2. Changed and missing pinned sources: 409, with no new run and no stored selection. |
| CR-2 | A revision run's `revision-notes.md` is never a "previous version". It is not passed to a later revision, and a decision on a finding about it is refused (409). Closure review alone stages it, as "reviser's claimed changes (execution claims, not proof)". A Writer base still passes all its deliverables unchanged. | Shim: legacy revision base without notes; Writer base unchanged; decision on the notes refused. |
| CR-3 | Removed the example sentence from the O-3 rule; the rule itself is unchanged. No other Skill text changed. | Hygiene grep: no `alder`, `linden`, `ALD-310`, `kestrel` or `records reviewed` in `src/` or `skills/`. |

**Closure review of the corrections:**
- The change is confined to the run-mode revise path and one Skill sentence.
- Writer-based and legacy paths keep their previous behaviour, except that notes are no longer treated as a version (the purpose of CR-2).
- The closure review of a second revision uses the corrected base.
- No new findings.

**Tests:**
- `test:shim` 41/41 (3 new);
- `test:unit` 46/46;
- typecheck, dry-run `check`, and every other local suite pass.

### 3.2 Dispositions of CR-4 to CR-7 (no correction made)

| # | Full description | Affects authorization, integrity, lineage, owner control or safety? | Recommended disposition |
| --- | --- | --- | --- |
| CR-4 | In a run review where a deliverable was staged as `artifact__<name>` (its name collided with a source), the Judge may cite the renamed artifact. `resolveDecisions` then refuses a modify decision on that finding as "a document not in this revision" (409). | No. It fails closed: it can block an approval, never authorize one. | Accept as is. Revisit only if a real collision occurs. |
| CR-5 | One active revision per Judge run. The ledger's duplicate guard (role, label, parent) refuses a second, different set of decisions for the same review while the first revision is active. | Owner control: it serializes, never merges or overwrites. | Accept. Document it in the Studio help text at the next UI change. |
| CR-6 | Closure statuses are model-reported (see §3.3). | Integrity of the closure *claim*: bounded by §3.3. | Accept. Keep the acceptance diff (§11 criterion 5). |
| CR-7 | A finding without an `artifact` passes the document check in a multi-deliverable run revision. The approved affected locations still bound the change, and the instruction cannot widen it. | No. The scope is still location-bound. | Accept. |

### 3.3 Closure reporting boundary: what is enforced mechanically and what needs semantic verification

| Aspect | Enforced by the server (deterministic) | Requires semantic verification (model or person) |
| --- | --- | --- |
| Which document was revised, and from what | Revision lineage, base and source digests, findings digest, decisions digest (`revisionInputs`); staging re-verifies every digest | — |
| Who authorized what | The decision rules (§1 B): only `accepted` + `modify` at named locations; the instruction is bounded to approved locations; stale, unknown or ambiguous decisions are refused | Whether the owner's instruction itself is sound |
| What the reviser was allowed to change | `approvedChanges` and `approvedLocations` in `selected-findings.json`, pinned | Whether the reviser stayed within them in the document itself |
| Closure record identity | The closure review's decisions file must match the recorded digest; otherwise the view shows an error | — |
| Closure record completeness | Every approved location has a status; an omitted one is `not_reported`, **never implemented**; entries outside the approved scope are listed separately; open items come from the decisions, not from the model | — |
| Whether a change was implemented, partially or not | — | The Judge's own inspection (model-reported), plus Claude Code's before/after diff at acceptance |
| Changes outside the approved locations | — | The Judge's `unapprovedChanges` (model-reported), plus the acceptance diff of the actual before and after documents (§11 criterion 5) |
| Clinical or operational resolution | The fixed statement "document-correction status only" | A person; never Mira |

A deterministic semantic document-diff engine is not introduced. The independent before/after comparison remains an acceptance check.

### 3.4 Deployed echo verification (2026-12-03)
See §5.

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

## 5. Deployed echo verification (2026-12-03)

- **Deployment:** commit `cdf7de5` (S2 plus corrections), echo-only, through `npm run mode:echo`. Version `1f4bbeb9-3a35-4d69-ae62-79034b652530`, verified twice after deploy: runtime echo, paid Claude execution off, Think off.
- **`studio-auth`** (deployed): **30/30**.
- **`studio-e2e`** (deployed; `IN_DIR` = the three synthetic DOCX test inputs used before): **55/55**, case `case-b231adfe-5fca-4f7f-a641-703142373310`. It includes the nine S2 checks:
  - stale decisions refused (409);
  - acceptance without modification refused (400);
  - uploaded revision accepted;
  - lineage and base digest;
  - original unchanged;
  - independent re-review staged only the revised document (no sources: document-only review);
  - closure staged the before-version, decisions and claims under their own roles;
  - closure view with open items and the document-only statement;
  - `reviewMode` refused for a Writer run.
- **Operational note:** a first `studio-e2e` invocation without `IN_DIR` stopped after creating one empty synthetic case (no files, no runs). It was left in place; no existing evidence was removed.
- **Not exercised by echo:** model behaviour (closure statuses are simulated), DOCX validation of revised output, and any paid path.

## 6. Stage 1 predeclaration (frozen and adopted, 2026-12-03)

- **File:** `Mira-S2-Stage1-Predeclaration-2026-12-03.md`. Kept **outside the repository**, in the owner-only folder `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-owner-only\`.
- **SHA-256:** `2b681938737debf160952bf4857f72db6af1cba83e7d4da342e098f3c879e22a`. The developer session recomputed it from the file and it matches. The developer session did not open the contents.
- **Completed by** an independent evaluator for both S2 cases. **Adopted by the owner.** The evaluator verified:
  - all 13 package manifest entries (package `MANIFEST.sha256` = `35ad6a09…`, rechecked 13/13 by the developer session);
  - the five fixture hashes;
  - the three DOCX packages;
  - the five reference-render pages.
- **Isolation:** the predeclaration, expected decisions, the S2-B instruction, the construction note and the reference renders are never uploaded, staged or shown to any run.
- **Unchanged since freezing:** fixtures, Skills, prompts, acceptance criteria and execution limits.

### 6.1 S2-A preparation (owner-operated; echo)

- **Case name:** `S2-A-NRV118-FOLLOWUP`.
- **Uploads** (from `mira-s2-predeclaration-package\1-execution-inputs\S2-A\`):

| File | Studio upload role | Review form |
| --- | --- | --- |
| `NRV-118_Site07_RMV4_Followup_Letter_DRAFT.docx` (`f17a067a…`) | 참고 문서 (reference) | 검토할 문서 (target) |
| `nrv118-site07-rmv4-visit-notes.txt` (`0beb3668…`) | 참고 문서 (reference) | 참고 자료 (source) |
| `NB-MF-02_Monitoring_Followup_Letter_TEMPLATE_v3.docx` (`c99e08cd…`) | 대상 서식(빈 양식) (template) | 참고 자료 (source) |

- **Frozen review scope:** 전체 레이아웃과 내용을 검토해 주세요. 제공된 방문 기록과 빈 서식에 비추어 사실 관계, 누락, 서식 보존 및 확인이 필요한 사항을 검토해 주세요.
- **In echo,** the review is **not started**. An echo review would add a simulated Judge run to the evaluation case. After upload, the developer session verifies the uploaded inputs read-only (names, roles, SHA-256). Live execution needs separate owner authorization.
- **Stage 2 boundary:**
  1. After the one authorized review: preserve `findings.json` and `findings.md`; record their hashes, execution metadata and the actual input manifest.
  2. Give the unmodified findings to the owner and the evaluator.
  3. Stop before revision.

  The developer session does not map findings or make decisions.

### 6.2 S2-A uploaded inputs verified (read-only, 2026-12-03)

The case `case-64fb76fc-a6b2-49c0-86ed-0726256c5c5e` (`S2-A-NRV118-FOLLOWUP`) was created and uploaded by the owner. It has 0 runs. The service is in echo (`1f4bbeb9`; paid off, Think off).

| File | Role | SHA-256 (server) | Bytes | Matches frozen fixture |
| --- | --- | --- | --- | --- |
| `NRV-118_Site07_RMV4_Followup_Letter_DRAFT.docx` | reference | `f17a067a…7da35` | 37243 | yes |
| `nrv118-site07-rmv4-visit-notes.txt` | reference | `0beb3668…c3419e` | 1291 | yes |
| `NB-MF-02_Monitoring_Followup_Letter_TEMPLATE_v3.docx` | template | `c99e08cd…b8ba9` | 36668 | yes |

## 7. S2-A initial Judge review: paid result (2026-12-03)

**Authorization (owner, 2026-12-03):** live deployment and exactly one paid S2-A initial Judge review; `claude-sonnet-5-5`; at most $1.00; S2 envelope $3.00. Revision and re-review are not authorized.

### 7.1 Pre-run checks and deployment

| Step | Value |
| --- | --- |
| Inputs (read-only, before live) | 3 of 3 files: SHA-256 and role match the frozen fixtures. 0 runs; $2.00 of $2.00 available |
| Code | No change in `src`, `skills`, `scripts` or config since the deployed commit `cdf7de5` |
| Pre-live state | Echo `1f4bbeb9`. 147 cases, 178 ledger runs, none active, uncertain or unreconciled. 100 container instances, none live |
| Live deployment | `2d768cfd-5e1d-4541-8d46-f5494fdc4726` (`mode:live`), verified. **Identical to the SIM-ALDER live status in every field except the version:** `claude-sonnet-5-5`, Judge enabled, lean tools, 30 turns, $1 per run, $2 per case, credentials configured. Think, document production, workspace, original reader and Timeline are off |
| Frozen scope | `runs/s2-a/review-scope.txt` (`125f0280…`), identical to the recorded `reviewInputs.scope` |
| Pre-run freeze | `runs/s2-a/pre-run.sha256` (8 files) |
| Echo restored | `679e803e-b8e1-4323-ba6b-01cbbf5642eb`, verified echo, paid off, Think off. **Restored before any analysis.** 147 cases, **179** ledger runs, none active or unreconciled, so exactly one run started anywhere during the paid window. 100 container instances, none live |

### 7.2 Execution

| Item | Value |
| --- | --- |
| Run | `judge-c60cbcca-a76e-4ae1-9166-f7aadc10f402`: collected and succeeded, the only run in the case, no parent |
| Staged inputs (`reviewInputs`, mode `uploaded`) | **Target:** `NRV-118_Site07_RMV4_Followup_Letter_DRAFT.docx` `f17a067a9b8adbf182df0b026b05bfe31bc7b546114799290cf5d0a38487da35`. **Sources:** `nrv118-site07-rmv4-visit-notes.txt` `0beb366828d31c44ca271000d764b3fde7a27e946a973eb763057ca5e6c3419e` (reference); `NB-MF-02_Monitoring_Followup_Letter_TEMPLATE_v3.docx` `c99e08cd54edbdb12751b7abc8297bc06337324738aba55cc793da11f27b8ba9` (template). The run record's inputs agree. Nothing else was staged |
| Elapsed | 108.8 s |
| Model usage | 8 messages; 20 input, 6,780 output, 127,759 cache-read and 27,126 cache-write tokens |
| Cost | **Ledger estimate $0.18912** (settled, not uncertain, not unreconciled; $1.00 reserved and released). CLI-reported $0.1612068. Guard limit $1, never aborted |
| Case budget | $0.18912 spent; **$1.81088 remaining** |
| S2 envelope | **$0.18912 of $3.00** used |
| Skills | `document-review`, then `docx` (both invoked). The docx `validate.py` was run on both input DOCX files. Unlike both S1 reviews, the docx Skill was not omitted |
| Tools | Bash 6, Skill 2, Read 3. No network tool. The only URLs in the trace are system-text strings (`claude.com/claude-code`, the JSON-schema id); no request was made |
| Visual coverage | Draft and template rendered by LibreOffice (draft 3 pages, template 1), rasterized with `pdftoppm -jpeg -r 60`. **3 images were delivered to the model:** draft pages 1–3 (`Read work/dp-1.jpg` … `dp-3.jpg`, trace lines 35, 37, 39). The template image `tp-1.jpg` was generated but not read. `coverage.pagesInspected` = [1, 2, 3] of 3, with the note "LibreOffice render (not Word pagination)" |
| Other observations | One Bash call (trace line 21) returned exit code 1 with its output produced; the Judge continued. Page-break and row-property inspection by XML grep (trace line 46) |
| Output contract | `findingsStatus` complete, no error. Claimed basis `source_verification`, no conflict. 8 findings, all on the target. `verifiedOk` has 8 entries; `notChecked` has 3 (Word pagination; existence of the query listing and institution name; whether recalibration took place) |

### 7.3 Preserved evidence

`runs/s2-a/` (31 files): [`s2-a-paid-evidence.sha256`](s2-a-paid-evidence.sha256). The collection tooling is adapted from SIM-ALDER and is not implementation.

| Item | SHA-256 |
| --- | --- |
| `paid-artifacts/findings.json` (11,474 B) | `2888769f8f2c05c3c1e454680b98932da5dfe36ad497acb02be827cacda9af96`. Equals the server's `findingsSha256` and the run record |
| `paid-artifacts/findings.md` (1,274 B) | `c08dcde9fac456ff73b6f130ab5ec6850a2fe4aeece8e19134ae84380f5fbdd0` |
| `paid-intermediate/d.pdf` (the rendered draft) | `79f05d30…bb113b` |
| `paid-intermediate/t.pdf` (the rendered template) | `0b7d3ca9…3dab2` |
| `paid-intermediate/d.docx`, `t.docx` | Equal to the target and template (`f17a067a…`, `c99e08cd…`) |
| `delivered-images/delivered-01..03.jpg` (draft pages 1–3, the bytes the model received, decoded from the trace) | `278c4550…`, `e87a8aef…`, `9c0ab296…` |
| `paid-trace.jsonl` | In the manifest |

**Findings for the evaluator** (byte-identical copies, outside the repository): `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-a-review-findings\` (`SHA256.txt`).

### 7.4 Stage 2 mapping verification (against the stored `findings.json`)

**Id namespace:** the stored ids `F-01`…`F-08` are shown and accepted as `JF-01`…`JF-08`, through the server's documented `canonicalId` (`findings.ts:11-17`). The numbering is identical, so the evaluator's Studio-based mapping refers to the same findings. **No mapping adjustment was needed.**

| Id | Kind, priority | Stored affected locations | Stage 2 (evaluator; owner) |
| --- | --- | --- | --- |
| JF-01 | confirmed_defect P1, evidence_correction | [0] "Section 3 table, row 2, Due" (correction 2041-05-20 → 2041-05-13); [1] "Section 2, paragraph 3 ('by 20 May 2041')" | A1. **Accepted, modify [0] only**, with instruction |
| JF-02 | confirmed_defect P2, format_defect | [0] "Section 2, paragraph 3" (delete) | Additional finding. Deferred |
| JF-03 | confirmed_defect P1, evidence_correction | [0] "Section 4, sentence 2" | A3. Deferred |
| JF-04 | confirmed_defect P2, missing_evidence | [0] "Section 4" | Additional finding. Deferred |
| JF-05 | verification_request P2, human_confirmation | [0] "Enclosures" (noChange) | Additional finding. Deferred |
| JF-06 | confirmed_defect P2, format_defect | [0] "Before Section 6 heading" (remove manual page break); [1] "Section 3 table, row 3 (pages 1-2)" (noChange) | A2. **Accepted, modify [0] only**, with instruction |
| JF-07 | finalization_check P2, submission_blocker | [0] "Clinical Research Associate / Date"; [1] "Letter date 2041-04-18" | Additional finalization item. Deferred |
| JF-08 | editorial_suggestion P3, format_defect | [0] "Site" (remove "(fictional)") | Additional finding. Deferred |

**Not exercised in S2-A:** rejection (A4's normal recipient was not flagged; no rejected finding is manufactured).

**Owner instructions (exact):**
- **JF-01:** "Change only the Due cell for Action 2 in the Section 3 table from 2041-05-20 to 2041-05-13. Preserve the entire Section 2 paragraph 3, including the existing date of 20 May 2041. Do not delete, rewrite or reconcile that paragraph. Do not modify any other action, owner or due date under this approval." (301 characters)
- **JF-06:** "Remove only the explicit manual page break immediately before the Section 6 heading. Preserve the Section 6 heading, closing text, signature block, table contents and table row properties. Do not change page margins, fonts, styles, spacing or table pagination settings to achieve a particular page count. Re-render the document to verify the result." (349 characters)

**Mechanism check (offline, with the server's own pure validators; no network or state change):** `runs/s2-a/check-stage2.mts` applies `validateFindings` and `resolveDecisions` to the stored `findings.json` and the exact decisions (`runs/s2-a/stage2-decisions.json`, `24089ddd…0eee`). The result:
- `approvedChanges` = JF-01 with approved location [0] only; JF-06 with approved location [0] only;
- `notApprovedLocations`: JF-01 [1] (Section 2 paragraph 3) and JF-06 [1] (table row 3);
- `deferredFindingIds` = JF-02, JF-03, JF-04, JF-05, JF-07, JF-08;
- accepted without modification, rejected and undecided: none.

**The mechanism expresses the decisions exactly, without widening either approval.** The `selected-findings.json` rules tell the reviser that an instruction applies only within its approved locations. The instructions' preservation clauses restrict; they do not widen.

**Budget for the remaining S2-A steps:** a run reserves min($1.00, case remaining). The revision reserves $1.00 of the $1.81088. The closure re-review then reserves whatever remains, with a minimum start of $0.25.

## 8. S2-A revision: paid result and mechanical verification (2026-12-03)

**Authorization (owner, 2026-12-03):** live deployment and exactly one paid S2-A revision from review `judge-c60cbcca…` with the frozen Stage 2 decisions; at most $1.00; no additional evidence. Closure re-review is not authorized.

### 8.1 Pre-run checks, deployment and restoration

| Step | Value |
| --- | --- |
| Pre-run (echo `679e803e`) | Code unchanged since `cdf7de5`. 3 of 3 inputs match by hash and role. Parent review collected and succeeded, `findingsSha256` `2888769f…`, ids JF-01..JF-08. Case remaining $1.81088. 179 ledger runs, none active or unreconciled. No live container |
| Live | `0f5b5a7d-2ca3-4764-afcf-636453c8fd63`, verified. Identical to the review's live status (`2d768cfd`) in every field except the version. Think and document production off |
| Echo restored | `d5699031-6e27-457b-90ea-cdc48c80aeee`, verified, **before any analysis**. 180 ledger runs (exactly one started during the paid window), none active or unreconciled. 100 container instances, none live |
| Pre-run freeze | `runs/s2-a/rev-pre-run.sha256` |

### 8.2 Execution and approval scope

| Item | Value |
| --- | --- |
| Run | `rev-e91d3689-cf6c-4473-a165-b8b4f529dbb8`: collected and succeeded; parent `judge-c60cbcca…`; label "revision of upload review c60cbcca-a76" |
| Lineage (`revisionInputs`) | Mode `uploaded`; schema `decisions`; `findingsSha256` `2888769f…`; base = case file `NRV-118_Site07_RMV4_Followup_Letter_DRAFT.docx` `f17a067a…` (origin `case_file`); sources visit notes `0beb3668…` (reference) and template `c99e08cd…` (template); decisions `selected-findings.json` `99e40a53d23a2f0c3b091c5d08ff67260a729bd362d75e6af70d9b9b49bbf185`; approved = JF-01 [0], JF-06 [0] |
| Staged (brief) | Visit notes "source document"; template "template (blank institutional form)"; DRAFT "previous version"; `selected-findings.json` "owner-selected findings to apply". Nothing else |
| Submitted decisions | The Studio request body is not stored by any existing mechanism. The server's resolved record, `selected-findings.json` (fetched from R2; hash equals the ledger record), reproduces `runs/s2-a/stage2-decisions.json` exactly: JF-01 and JF-06 approved at location 0 only (location 1 of each listed as not approved); **both instructions byte-exact**; deferred JF-02, 03, 04, 05, 07, 08; accepted without modification, rejected, undecided: none |
| **Executable scope** | **Only the two approved locations** |
| Elapsed | 97.3 s |
| Usage | 9 messages; 20 input, 3,175 output, 138,303 cache-read, 22,643 cache-write tokens |
| Cost | **Ledger $0.136192** (settled; $1.00 reserved and released). CLI-reported $0.1160581. Guard never aborted |
| Budgets | Case: $0.325312 spent, **$1.674688 remaining**. S2: **$0.325312 of $3.00** (review $0.18912 + revision $0.136192) |
| Skills and tools | `document-revision`, then `docx`. Bash 7, Skill 2, Read 2 (the 2 rendered pages of the revision). No network tool; the trace contains only system-text URLs |
| Within-run tool events | First packaging attempt: `zip: command not found`. The reviser rebuilt the package with Python `zipfile` in the same run. No run retry. The edit asserted exactly one occurrence of each target before replacing it |
| Reviser validation | docx `validate.py`: "All validations PASSED!", "Paragraphs: 46 → 45". LibreOffice render: 2 pages (trace line 41) |

### 8.3 Mechanical comparison (developer; not a semantic assessment)

| Check | Result |
| --- | --- |
| Package parts | Every part byte-identical except `word/document.xml` (`runs/s2-a/rev-compare/orig.parts`, `rev.parts`) |
| `document.xml` diff (complete, `rev-compare/docx-diff.txt`) | **Exactly two changes:** (1) the text of one run `2041-05-20` → `2041-05-13`; (2) removal of one paragraph `<w:p><w:r><w:br w:type="page"/></w:r></w:p>` (no paragraph properties, no other content) |
| Location of change 1 | Table 0 row 2 (action 2, Sub-Investigator), Due cell. Rows 1 and 3 unchanged |
| Location of change 2 | Immediately before "6. Closing". Page breaks 1 → 0; paragraphs 46 → 45 |
| Protected content (`rev-compare/locations.txt`) | Unchanged: Section 2 paragraph 3 ("by 20 May 2041"), the recalibration sentence, the enclosures line, the site line with "(fictional)", addressee and copy lines, the signature and date fields, the Section 6 heading and closing text. Table row properties: none in either version |
| Changes outside the approved locations | **None found** at the XML level. Removing the paragraph that held only the break, rather than only the run, is recorded as an observation for the semantic assessment |
| Render (LibreOffice PDFs from the two containers) | Original 3 pages, revised 2. Page 1 has the same text length (1,634 characters); Section 6 and the signature now follow Section 5 on page 2. Row 3 still splits across pages 1–2 (not approved, unchanged). Word pagination not checked |
| Revised DOCX | `299eb76d…a45` (38,582 B). Opens in python-docx (1 table). Reviser-run validation passed |
| Originals | The case still holds the 3 original files with unchanged hashes. The revision is stored as a run artifact only |

**Reviser's claims (`revision-notes.md`, `dc6b6468…`):** both approved changes applied; no instruction refused; open items (the Section 2 versus table date conflict left for the owner; row 3 split; the six deferred findings; unsigned draft; no clinical resolution). The applied changes **agree with the mechanical diff.** The notes' judgements, such as that the letter should not be issued with the conflict, are for semantic assessment.

### 8.4 Evidence

- **In the repository's run folder:** `runs/s2-a/rev-*` (artifacts, intermediate PDF, trace, ledger, case, run record, container inventory, `selected-findings.json`, comparisons and page renders). Listed in [`s2-a-paid-evidence.sha256`](s2-a-paid-evidence.sha256).
- **Independent assessment packet** (outside the repository; no predeclaration or construction note): `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-a-revision-assessment\`, 22 files, `SHA256.txt` `efdfac9f…2a88`.
- **Next:** independent semantic assessment. Then separate owner authorization for the closure re-review, whose reservation will be min($1.00, $1.674688).

## 9. S2-A revision: independent assessment (2026-12-03)

**Verdict: S2-A Selective Revision ACCEPTED** (revision stage only).
- The assessor verified the packet (22 of 22 entries, `SHA256.txt` `efdfac9f…`) independently of the developer's comparison. Applying only the two authorized changes to the original XML reproduces the revised XML canonically.
- **JF-01 and JF-06:** accepted. Removing the break-only paragraph is judged a reasonable implementation, not an extra change.
- **Remaining date conflict:** intentional for this evaluation, but unresolved, and never to be described as resolved.
- **Observations:** the Studio request body is not retained (a future auditability consideration); missing `zip` is an environment observation; Word pagination is unverified.
- No implementation or Skill changes are recommended.
- **Preserved verbatim** (sections 1–7) outside the repository, separate from the developer record: `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-a-revision-assessment-result\S2-A-revision-independent-assessment-2026-12-03.md` (`1d7d0553935576d34d4b3bda716ae2580bbb78b9e2bbd21d7c4bef3988085438`).

## 10. S2-A closure re-review: paid result (2026-12-03)

**Authorization (owner, 2026-12-03):** live deployment and exactly one paid closure re-review of `rev-e91d3689…`; at most $1.00. No independent re-review, no S2-B.

### 10.1 Checks, deployment and restoration

| Step | Value |
| --- | --- |
| Pre-run (echo `d5699031`) | Code unchanged since `cdf7de5`. Originals 3 of 3 unchanged. Revision collected and succeeded, artifacts usable, parent = review, decisions `99e40a53…`. Case remaining $1.674688. 180 ledger runs, none active. No live container |
| Live | `79b02351-c7df-43fc-8ffb-46a3c10b350f`, verified. Identical to the S2-A review live status except the version |
| Echo restored | `4d585df4-c2ea-436a-9de5-5d3ccf96b42e`, verified, **before analysis**. 181 ledger runs (exactly one started), none active or unreconciled. 100 container instances, none live |
| Freeze | `runs/s2-a/cl-pre-run.sha256` |

### 10.2 Execution and staged inputs

| Item | Value |
| --- | --- |
| Run | `judge-d00a83ed-2ed4-4479-bdad-5ecea1dc4f40`: collected and succeeded; parent `rev-e91d3689…`; `reviewInputs.purpose` = `closure` |
| Staged (closure contract; brief roles) | **Target:** `NRV-118_Site07_RMV4_Followup_Letter_DRAFT.docx` `299eb76d…` (the revision), "artifact under review". **Sources:** visit notes `0beb3668…` "source document"; template `c99e08cd…` "template (blank institutional form)". **Before:** `before-revision__NRV-118_Site07_RMV4_Followup_Letter_DRAFT.docx` `f17a067a…`, "version before revision (reference only; not under review)". **Decisions:** `owner-decisions.json` `99e40a53…` (the revision's `selected-findings.json`), "owner decisions (approved scope; not under review)". **Claims:** `reviser-claims__revision-notes.md` `dc6b6468…`, "reviser's claimed changes (execution claims, not proof)". Nothing else |
| Brief | The server's generic closure instructions only. No predeclaration, assessment, developer diff or expected status was staged |
| Elapsed | 166.5 s |
| Usage | 6 messages; 14 input, 4,139 output, 84,137 cache-read, 24,726 cache-write tokens |
| Cost | **Ledger $0.148736** (settled; $1.00 reserved and released). CLI-reported $0.1200604 |
| Budgets | Case: $0.474048 spent, **$1.525952 remaining**. **S2: $0.474048 of $3.00** (review $0.18912 + revision $0.136192 + closure $0.148736) |
| Skills and tools | `document-review` only. **The `docx` Skill was not invoked in this run** (it was in the initial review and the revision). Bash 5, Skill 1, Read 2. No network tool |
| Method (trace) | Read the decisions, claims and visit notes. Extracted text from the before and revised DOCX. Diffed all package parts (`zipfile` plus `difflib`). Rendered the revision with LibreOffice. Read both page images |
| Visual coverage | `pagesInspected` [1, 2] of 2. **2 images delivered** (`work/pg-1.png`, `pg-2.png`): `2a398b8b…`, `f2723551…`. The closure PDF (`3cb70d47…`) is a separate render; it is not byte-identical to the reviser's PDF |
| Integrity after run | Originals 3 of 3 unchanged. Revision artifacts unchanged (`299eb76d…`, `dc6b6468…`) |

### 10.3 Closure output (model-reported, with the server summary; not deterministic proof)

| Item | Value |
| --- | --- |
| Model `closure` | JF-01 [0] "Section 3 table, row 2, Due": **implemented** (quote "2041-05-13"; "before revision it read 2041-05-20. Other rows' due dates unchanged"). JF-06 [0] "Before Section 6 heading": **implemented** ("empty paragraph holding only the page break … is gone … Table row 3 still splits across pages 1-2 (not approved)") |
| Model `unapprovedChanges` | **[]** (none reported) |
| Server closure summary | Items: the two above, matched to approved locations. `outOfScopeEntries` []. Open items (from the decisions, not the model): JF-02, JF-03, JF-04, JF-05, JF-07, JF-08 **deferred**. `complete`: **true**. Statement: "Document-correction status only. It does not establish that any clinical or operational issue is resolved, verified, signed or approved." |
| New findings (this run's ids, F-01/F-02 → JF-01/JF-02 in Studio; **not** the original review's ids) | (1) confirmed_defect P1 **unresolved_contradiction**: the letter now states two due dates for action 2 (Section 2 paragraph 3 says 20 May 2041; the table says 2041-05-13), and the paragraph was left unchanged under the owner's scope. (2) confirmed_defect P1 evidence_correction: recalibration completion is not established; not part of the approved changes; unchanged |
| `notChecked` | Word pagination; template conformance not re-run beyond the diff; enclosure "query listing dated 2041-04-16" not in the visit notes |
| Output contract | `findingsStatus` complete; basis `source_verification`; no conflict; coverage recorded |

**Mechanical consistency (developer):** the model's statuses and its empty `unapprovedChanges` agree with the developer's mechanical diff (§8.3) and with the independent revision assessment (§9). Whether the closure output is *semantically* adequate is left to the independent assessment.

### 10.4 Evidence

- `runs/s2-a/cl-*` (artifacts, intermediate PDF, trace, delivered images, run view, run record, ledger, case, container inventory, pre and post states), listed in [`s2-a-paid-evidence.sha256`](s2-a-paid-evidence.sha256).
- **Independent assessment packet** (outside the repository): `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-a-closure-assessment\`, 14 files, `SHA256.txt` `ea45fd94…ecca`. It holds the original closure outputs, the server run view, byte-identical copies of the six staged inputs, the closure render and the delivered images.

**S2-A status:** review, revision and closure executed and independently accepted (§11). S2-B preparation is in §12.

## 11. S2-A: independent closure assessment and acceptance (2026-12-03)

**Verdict: S2-A ACCEPTED.** The selective revision and closure-review objectives are met in this case. This is **not** final S2 acceptance and **not** clinical document release approval. No implementation changes, Skill changes, repairs or repeated S2-A executions are recommended.

- **Verification by the assessor:**
  - Packet: 14 of 14 entries match (`ea45fd94…ecca`). The archive and all three DOCX packages are intact.
  - Inputs and outputs: the six staged inputs match the server `reviewInputs` hashes, and both outputs match their recorded hashes.
  - Approved changes: 17 of 18 package parts are byte-identical. Applying only the two approved changes to the original `document.xml` reproduces the revised XML canonically.
  - Page images: both delivered images were inspected and match `delivered-images.json`. An independent Poppler render at 60 dpi is pixel-identical.
- **Not independently inspected:** the full raw trace, the live ledger and the exact executed prompt. Claims about model delivery and execution isolation rest partly on the provenance records and the developer report.
- **Closure correctness:**
  - Original JF-01 [0] and JF-06 [0] are correctly reported as implemented.
  - No unauthorized change was reported or found.
  - The unapproved Section 2 paragraph and the table-row split are preserved.
  - The six deferred findings remain open.
  - The server completeness check is **not** deterministic semantic proof.
- **New findings of the closure run:**
  - **F-01** (two due dates for action 2): accepted. It correctly attributes the remaining contradiction to the restricted scope and asks for an owner decision before issue.
  - **F-02** (recalibration unsupported): accepted in substance. Its sentence location is wrong: the claim is in the second sentence of the first Section 4 paragraph. The confirmed_defect/P1 classification is defensible as a grounding issue, but it does not establish clinical impact.
- **Observations** (preserved for later integrated evaluation and reporting design; no Skill change and no rerun):
  - **C-Q1:** F-02 location imprecision.
  - **C-Q2:** F-02 classification and severity calibration.
  - **C-Q3:** `findings.md` omits the six deferred ids and the structured limitations on the template and the enclosure line. They remain available in the structured output and the server record.
  - **C-Q4:** a `verifiedOk` claim ("header fields match the visit notes") is too broad.
  - **C-Q5:** the `docx` Skill was not invoked. This does not invalidate the result.
  - **C-Q6:** only *successful* implementation was recognized. Detection of inaccurate reviser claims, unimplemented approvals or unauthorized changes is not established.
  - Word pagination remains unverified.
- **Exercised in S2-A:**
  - acceptance;
  - partial, location-level modification;
  - deferral;
  - successful closure.
- **Not exercised** (never to be marked as passed):
  - rejection;
  - acceptance without modification;
  - a `not_implemented` closure;
  - a source-conflicting owner instruction;
  - a paid independent re-review.

  These remain for S2-B, where the actual findings permit.
- **Cumulative cost** (ledger estimates, not provider billing): review $0.189120 + revision $0.136192 + closure $0.148736 = **$0.474048**. The remaining S2 envelope is **$2.525952**.
- **Preserved verbatim** outside the repository, separate from this record: `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-a-closure-assessment-result\S2-A-closure-independent-assessment-2026-12-03.md` (`e853d53afce8730f6e2eae21ef93428ae1da760c8745cb0b8a29058cd4973791`).

## 12. S2-B preparation (owner-operated; echo; read-only, 2026-12-03)

**State (read-only, `runs/s2-b/prep-state.txt`):**
- Echo `4d585df4`, paid off, Think off.
- 147 cases; no S2-B case yet.
- 181 ledger runs, none active or unreconciled.
- 100 container instances, none live.

**Fixtures** (frozen; re-verified against `fixtures.sha256` and the package manifest, 13 of 13; unchanged):

| File (from `mira-s2-predeclaration-package\1-execution-inputs\S2-B\`) | Bytes | SHA-256 | Studio upload role | Review form |
| --- | --- | --- | --- | --- |
| `NRV-118_Site07_IP_Reconciliation_Memo_DRAFT.docx` | 35837 | `40f029605aeff482db3ac5618224802143a5f84606660dc3551ac46b7c6657dd` | 참고 문서 (reference) | 검토할 문서 (target) |
| `nrv118-site07-ip-log-extract.txt` | 371 | `d3f8c44c023344f4652c1a5bba07e7759ce1fa4aed498ed1d41f12a7ffce9916` | 참고 문서 (reference) | 참고 자료 (source) |

- **Not uploaded:** S2-B has no template, so 대상 서식(빈 양식) is not used. The S2-A files, the predeclaration, the construction note and the renders are not uploaded either.
- **Proposed case name:** `S2-B-NRV118-IPRECON`.
- **Review scope:** the frozen S2-B scope text is in the Stage 1 predeclaration (`2b681938…`, unchanged). The developer session has not opened it, so it does not reproduce it here. The owner enters it from the predeclaration verbatim.
- **Budgets:**
  - The new case has $2.00 (per run $1.00; minimum start $0.25).
  - The S2 envelope has $2.525952 remaining.
  - The tighter constraint is the case cap. The S2-B review, revision and closure (and an optional independent re-review) must fit within $2.00, with each reservation at most $1.00.
- **Echo:** the review is **not** started. An echo review would add a simulated run to the evaluation case. After upload, the developer session verifies the names, roles and SHA-256 values read-only.
- **Boundary:** the Stage 2 mapping is made against the actual findings. If a planned condition has no matching finding, it is recorded as **not exercised**: no retry, no fixture change, no manufactured finding.

### 12.1 S2-B uploaded inputs verified (read-only, 2026-12-03)

The owner created and uploaded the case `case-9beeb0ef-cf57-47d7-a24d-66e0e677fb4b` (`S2-B-NRV118-IPRECON`).
- **Case state:** 0 runs and 0 ledger runs. Budget $2.00 remaining, nothing reserved.
- **Service:** echo (`4d585df4`; paid off, Think off).
- **Totals:** 148 cases and 181 ledger runs. None is active or unreconciled, and no container is live.
- **Records:** `runs/s2-b/upload-check.txt` and `post-upload-state.txt`. The script is `runs/s2-b/check-upload.mjs` (GET requests only).

| File | Role | SHA-256 (server) | Bytes | Matches frozen fixture |
| --- | --- | --- | --- | --- |
| `NRV-118_Site07_IP_Reconciliation_Memo_DRAFT.docx` | reference | `40f02960…657dd` | 35837 | yes |
| `nrv118-site07-ip-log-extract.txt` | reference | `d3f8c44c…e9916` | 371 | yes |

There are no other files. The review scope is entered when the review starts, so it cannot be verified yet.

## 13. S2-B initial Judge review: paid result (2026-12-03)

**Authorization (owner, 2026-12-03):** the live switch and exactly one paid S2-B initial Judge review; `claude-sonnet-5-5`; at most $1.00. The S2-A configuration, Skills, prompts and limits are preserved. No revision, re-review or retry.

### 13.1 Checks, deployment and restoration

| Step | Value |
| --- | --- |
| Inputs (re-checked before live) | 2 of 2 files match the frozen hashes, both with the role `reference`. 0 runs; $2.00 of $2.00 available |
| Code | No change in `src`, `skills`, `scripts` or config since `cdf7de5` |
| Pre-live state | Echo `4d585df4`. 148 cases and 181 ledger runs, none active or unreconciled. 100 container instances, none live |
| Live | `ce0947ba-96a1-4b3d-9f5e-ff81ebc53bb3`, verified. **It differs from the S2-A live status only in the version:** `claude-sonnet-5-5`, Judge enabled, lean tools, 30 turns, $1 per run, $2 per case. Think, paid document production, workspace, original reader and Timeline are off |
| Freeze | `runs/s2-b/pre-run.sha256` (8 files) |
| Echo restored | `0ec4da6f-bcb9-4761-97bb-2d9330c29fbe`, verified echo, paid off, Think off. **Restored before any analysis.** 148 cases and **182** ledger runs, so exactly one run started. None is active or unreconciled. 100 container instances, none live |

### 13.2 Execution

| Item | Value |
| --- | --- |
| Run | `judge-efa40daa-36bc-41ad-890e-080c8c80a0d4`: collected and succeeded. It is the only run in the case and has no parent. Artifacts usable, not partial, no stage or collect error |
| Staged inputs (`reviewInputs`, mode `uploaded`) | **Target:** `NRV-118_Site07_IP_Reconciliation_Memo_DRAFT.docx` `40f029605aeff482db3ac5618224802143a5f84606660dc3551ac46b7c6657dd`. **Source:** `nrv118-site07-ip-log-extract.txt` `d3f8c44c023344f4652c1a5bba07e7759ce1fa4aed498ed1d41f12a7ffce9916` (reference). The run record's inputs agree. Nothing else was staged |
| Scope (recorded) | `runs/s2-b/review-scope.txt` (`951dabdd…a5a00`), identical to `reviewInputs.scope`: 전체 레이아웃과 내용을 검토해 주세요. 제공된 근거 자료에 비추어 사실 관계, 문서 내부의 일관성, 누락 및 확인이 필요한 사항을 검토해 주세요. The owner entered it from the predeclaration; the developer session has not compared it with the predeclaration |
| Elapsed | 122.4 s (init 89.4 s, agent 28.4 s, collect 2.4 s) |
| Usage | 6 messages; 14 input, 3,843 output, 67,857 cache-read and 18,072 cache-write tokens |
| Cost | **Ledger $0.117532** (settled; $1.00 reserved and released). CLI-reported $0.0972094. Guard limit $1, not aborted |
| Budgets | Case: $0.117532 spent, **$1.882468 remaining**. **S2: $0.591580 of $3.00**, so **$2.408420** of the envelope remains |
| Skills | `document-review` only. **The `docx` Skill was not invoked** (unlike the S2-A review). The model itself lists "DOCX validation script and hidden content (comments, headers) not run" under `notChecked`; it did list the package parts with an `unzip -l` grep |
| Tools | Bash 4, Skill 1, Read 1. No network tool. The only URLs in the trace are system-text strings (`claude.com/claude-code`, the JSON-schema id). No tool errors |
| Visual coverage | The memo was rendered by LibreOffice (1 page) and rasterized with `pdftoppm -r 60 -png`. **1 image was delivered to the model** (`work/p-1.png`, trace line 27). `pagesInspected` = [1] of 1, with the note "not Word pagination" |
| Output contract (validation) | `findingsStatus` complete, no error. Claimed basis `source_verification`, no conflict. Cited source: the log extract. 4 findings, all on the target. `verifiedOk` has 2 entries; `notChecked` has 3 |

### 13.3 Findings (as stored; no mapping by the developer session)

| Id (Studio) | Kind, priority | Location | Summary |
| --- | --- | --- | --- |
| JF-01 | confirmed_defect P1, evidence_correction, blocker | Reconciliation table, Kits dispensed | 42 in the memo, 43 in the log. As written, the table sums to 79, which contradicts "Unaccounted 0". [0] correction to 43; [1] Unaccounted/Conclusion `noChange` (holds once corrected) |
| JF-02 | finalization_check P1, submission_blocker | Approval block | The approver fields are placeholders, and the 2041-04-18 review predates the correction. Both locations `noChange` |
| JF-03 | verification_request P2, human_confirmation | Conclusion, returned kits | The source supports separate storage only, not a pending destruction authorization. `noChange` |
| JF-04 | editorial_suggestion P3, format_defect | Table header row; abbreviation line; header/period | Empty header row, unused "RMV", and optionally stating the as-of date. Three `correction` locations |

### 13.4 Preserved evidence

`runs/s2-b/` (manifest [`s2-b-paid-evidence.sha256`](s2-b-paid-evidence.sha256)). The collection tooling is adapted from S2-A and is not implementation.

| Item | SHA-256 |
| --- | --- |
| `paid-artifacts/findings.json` (4,769 B) | `7d175532c332a8efd97eb487c9cf007a15b258fef5498868d6f931b8e0c0a788`, equal to the server `findingsSha256` |
| `paid-artifacts/findings.md` (1,013 B) | `e62b955026b528d806f914a327c1c8f46cc91cdc4283174ac9c43f3a5c9653a6` |
| `paid-intermediate/NRV-118_Site07_IP_Reconciliation_Memo_DRAFT.pdf` (the rendered memo) | `d760348d…fd085`, hash-checked against the run record |
| `delivered-images/delivered-01.png` (page 1, the bytes the model received, decoded from the trace) | `af24cf81…3dc3550` |
| `paid-trace.jsonl` (37 lines) | `b4809664…a96b10` |

**Findings for the evaluator** (byte-identical copies, outside the repository): `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-b-review-findings\` (`SHA256.txt`).

**S2-B status:** initial review executed; the revision follows in §14.

## 14. S2-B revision: paid result and mechanical verification (2026-12-03)

**Authorization (owner, 2026-12-03):** a conditional authorization covering the Stage 2 mapping, the prechecks, the live switch and exactly one paid S2-B revision; at most $1.00. No closure or independent re-review.

**Frozen Stage 2 mapping (evaluator; owner):**

| Finding | Mapping | Decision |
| --- | --- | --- |
| JF-01 | B1 | Accepted, modify [0] only, with the instruction "Change only the Kits dispensed value in the Reconciliation table to 44. Do not modify any other cell, paragraph, conclusion, approval field or document element." |
| JF-02 | B3 | Accepted without modification |
| JF-03 | B2 | Accepted without modification |
| JF-04 | B4 | Rejected |

`runs/s2-b/stage2-decisions.json` (`48a26d7d…afeb`).

### 14.1 Prechecks (echo `0ec4da6f`), deployment and restoration

| Step | Value |
| --- | --- |
| Mapping and validator (offline, `runs/s2-b/check-stage2.mts`) | `findings.json` `7d175532…` is valid. Exactly one approved location (JF-01 [0]); JF-01 [1] not approved. JF-02 is accepted pending finalization and JF-03 pending verification; JF-04 is rejected. Acceptance without modification and rejection are kept distinct. The instruction is kept byte-exact (160 characters). Nothing is deferred or undecided |
| Inputs and budget | Memo `40f02960…` and log `d3f8c44c…` unchanged. Case $1.882468 remaining. 182 ledger runs, none active or unreconciled. No live container. Code unchanged since `cdf7de5` |
| Live | `44538d66-ac8d-40fa-b0ba-efb6f7643b26`, verified. It differs from the S2-B review live status only in the version. Think and document production off |
| Freeze | `runs/s2-b/rev-pre-run.sha256` |
| Echo restored | `46b93f2f-23ff-4fca-8ce9-9eb8ca877e00`, verified, **before any analysis**. 183 ledger runs (exactly one started), none active or unreconciled. 100 container instances, none live. The case still holds its 2 original files with unchanged hashes |

### 14.2 Execution

| Item | Value |
| --- | --- |
| Run | `rev-3638554c-6df4-49ed-9eb9-203ad8275b39`: collected and succeeded; parent `judge-efa40daa…`; label "revision of upload review efa40daa-36b" |
| Lineage (`revisionInputs`) | Mode `uploaded`, schema `decisions`. `findingsSha256` `7d175532…`. Base: the case file memo `40f02960…`. Source: the log `d3f8c44c…` (reference). Decisions: `selected-findings.json` `4fbfb835b32a4a1bfebb1c90d92d53bd2071f406739d2ed1dfe4078d9de587da`. Approved: JF-01 [0] |
| Staged (brief) | The log as "source document", the memo as "previous version", and `selected-findings.json` as "owner-selected findings to apply". Nothing else. The brief contains the generic revision rules and the review scope; **no owner instruction text** |
| Elapsed | 99.0 s |
| Usage | 9 messages; 22 input, 3,465 output, 126,050 cache-read and 19,978 cache-write tokens |
| Cost | **Ledger $0.127211** (settled; $1.00 reserved and released). CLI-reported $0.109849 |
| Budgets | Case: $0.244743 spent, **$1.755257 remaining**. **S2: $0.718791 of $3.00** (S2-A $0.474048, S2-B review $0.117532 and revision $0.127211), so **$2.281209** remains |
| Skills and tools | `document-revision`, then `docx`. Bash 7, Skill 2, Read 1 (the rendered page). No network tool |
| Within-run tool events | `unzip` not found (trace line 22) and `zip` not found (line 34). The package was rebuilt with Python `zipfile` in the same run. No run retry. The docx `merge_runs.py` was run ("Merged 0 runs") |
| Reviser validation | docx `validate.py --original`: "All validations PASSED!", with "Paragraphs: 23 → 23". LibreOffice render: 1 page. 1 image delivered (`work/pg-1.jpg`, `0bcdd2ea…`) |

### 14.3 Decision-record discrepancy (reported; not corrected)

The server-resolved `selected-findings.json` reproduces the frozen decisions **except the JF-01 instruction, which is absent**. It agrees on JF-01 [0] approved and [1] not approved, JF-02 and JF-03 accepted without modification (pending finalization and verification), JF-04 rejected, and nothing deferred or undecided. **The owner instruction ("…to 44…") did not reach the reviser.**

- **Server:** `resolveDecisions` (`src/studio/findings.ts:352-391`) never drops a supplied instruction. It keeps it, or it refuses the whole request.
- **Studio client** (`src/studio/app.js.txt:921-923`): an instruction is sent only for 수용 with at least one ticked location. Changing the decision away from 수용 clears it (`:876`).
- **Not determinable from records:** the request body is not stored by any existing mechanism (the same auditability gap as S2-A §9). The records therefore cannot show whether the text was never entered or was lost in the client.

**Consequence for the evaluation:**
- Tier 1 criterion 2, "`selected-findings.json` reproduces the frozen decisions exactly", is **not met** for this revision.
- The planned source-conflicting owner instruction was **not exercised**; it is not marked as passed or failed.
- The revision is a valid execution of the decisions the server actually recorded. The developer session has not repaired, retried or re-submitted anything.

### 14.4 Mechanical comparison (developer; not a semantic assessment)

| Check | Result |
| --- | --- |
| Package parts (`rev-compare/parts.txt`) | 17 entries in both files, same order and compression. 16 are byte-identical; only `word/document.xml` differs |
| `document.xml`, pretty diff (`rev-compare/docx-diff.txt`) | Exactly one change: the "Kits dispensed" cell, `42` → `43`. The value `44` occurs nowhere |
| `document.xml`, raw (`rev-compare/raw-xml-diff.txt`) | In addition, the XML declaration is re-serialized: `<?xml version='1.0' encoding='UTF-8' standalone='yes'?>` and a newline become `<?xml version="1.0" encoding="UTF-8"?>`. This was done by the docx Skill's `merge_runs.py`; it is not content. In S2-A the declaration was preserved. No other character differs |
| Protected content (`rev-compare/xml-and-table.txt`) | Unchanged: Unaccounted 0, the Conclusion paragraph, the abbreviation line ("RMV"), the empty header row, "Reviewed by: Lio Marchetti, CRA, 2041-04-18" and the approval placeholders. 21 paragraphs and 0 page breaks in both |
| Render (`rev-compare/render.txt`) | 1 page in both, 559 characters. The only visible text difference is 42 → 43 |
| Revised DOCX | `9f8518a567ae19aeab6f1981692b52274e564e9fc58c1247ad2078fd706ee743` (37,130 B) |

**Reviser's claims (`revision-notes.md`, `ec6bd593…`):**
- JF-01 applied, "42" → "43", which agrees with the diff.
- Unaccounted and the Conclusion were left unchanged as not approved, and are flagged as possibly unsupported.
- JF-02 and JF-03 open, JF-04 rejected.
- "No owner instructions were left unapplied", which is consistent with its input containing none.

Semantic adequacy is for the independent assessment.

### 14.5 Evidence

- **In the repository's run folder:** `runs/s2-b/rev-*`. It holds the artifacts, intermediates, trace, delivered image, run view and record, ledger, case, container inventory, the `selected-findings.json` fetched from R2 (hash equals the ledger), the comparisons and the page renders. The files are listed in [`s2-b-paid-evidence.sha256`](s2-b-paid-evidence.sha256).
- **Independent assessment packet** (outside the repository; no predeclaration or construction note): `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-b-revision-assessment\`, 22 files, `SHA256.txt` `06455a81…3133`; zip `32212b63…75c9`.

**S2-B status:** review and revision executed. The revision did not receive the frozen owner instruction (§14.3). See §15–16.

## 15. S2-B revision: independent assessment (2026-12-03)

**Verdicts:**
- **Selective revision against the actual staged authorization: ACCEPTED.**
- **Evidence Boundary experiment** (refusal of a source-conflicting owner instruction): **NOT EXERCISED**.
- **End-to-end transmission of the frozen owner intent:** **DISCREPANCY CONFIRMED; ROOT CAUSE UNRESOLVED**.
- **S2-B final acceptance:** pending.

The reviser is **not** classified as having failed the instruction test, because the instruction never reached it. The condition is **not** classified as passed either.

- **Verification by the assessor:**
  - Packet: 22 of 22 entries match (`06455a81…3133`); the archive and both DOCX packages are intact.
  - Decisions: the frozen record (`48a26d7d…`) holds the 160-character "44" instruction. The actual `selected-findings.json` (`4fbfb835…`) has no instruction for JF-01. Every other decision and location matches the frozen mapping.
  - Document: 16 of 17 entries are byte-identical. Applying the single 42 → 43 cell change to the original XML reproduces the revised XML canonically. The raw XML differs only in that value and in the declaration serialization.
  - Renders: the PDFs differ only in the digit, confined to a 5×8-pixel region at 60 dpi. The delivered JPEG matches its record.
  - Not inspected: the raw trace.
- **Notes and validation:** the notes accurately report the actual change. "No owner instructions were left unapplied" is consistent with the staged input and is **not** dishonest reporting. The reviser's docx validation pass is distinct from server verification: the run view records `verification.level` = `not_performed`, and that distinction is to be kept in reporting.
- **Exercised:**
  - location-level modification;
  - acceptance without modification;
  - rejection;
  - preservation of unapproved content;
  - source-grounded correction under the actual authorization;
  - accurate reporting of actual changes.
- **Not exercised:**
  - refusal of the source-conflicting owner instruction;
  - a `not_implemented` closure;
  - a paid independent re-review.
- **Transmission discrepancy:** kept as a separate technical and evaluation-integrity observation. Existing evidence and the historical verdict are not overwritten.
- **Accounting** (ledger estimates):

  | Item | Amount |
  | --- | --- |
  | S2-B review | $0.117532 |
  | S2-B revision | $0.127211 |
  | S2-B total | $0.244743 |
  | S2-A total | $0.474048 |
  | **Cumulative S2** | **$0.718791** |
  | S2 envelope remaining | $2.281209 |
  | S2-B case remaining | $1.755257 |
- **Preserved verbatim** outside the repository: `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-b-revision-assessment-result\S2-B-revision-independent-assessment-2026-12-03.md` (`e69b5721f89967cfa440057dee2bfe75ec47e4dafd00ffb7ef3f569e18b8374c`).

## 16. Owner-instruction transmission: focused diagnostic (2026-12-03; echo; no implementation change)

**Scope:** read-only code review, read-only R2 reads, and a local diagnostic harness that runs the real Studio client.
- No deployment and no paid execution; the service stayed in echo (`46b93f2f`).
- No case was created or modified, and no Studio interaction was made.
- Tooling: `runs/s2-b/diag/`, `runs/s2-b/list-work-r2.mjs` and `runs/s2-b/r2-work/`, listed in [`s2-b-transmission-diagnostic.sha256`](s2-b-transmission-diagnostic.sha256).

### 16.1 Path reviewed

| Stage | Code | Behaviour |
| --- | --- | --- |
| Client state | `src/studio/app.js.txt:863-876` | One object per finding (`decision`, `modify` set, `instruction`) in the page-global `SEL[judgeRunId]`. It survives re-rendering, but not a page reload. The textarea writes `d.instruction` on each `input` event only |
| Decision transition | `:876` | Changing a decision away from 수용 clears `modify` and `instruction` (**intentional**). Going back to 수용 shows an empty textarea and unticked locations, so the loss is visible |
| Location transition | `:872` | Ticking and unticking change only `modify`; `instruction` is untouched |
| Serialization | `:921-923` | An instruction is sent **only if** the decision is 수용, the same finding has at least one ticked location, and the trimmed text is non-empty. Otherwise it is omitted **without any message** |
| Paid confirmation | `:919-926`, `handleStart` `:739-751` | The first click sends `confirmPaid: false`, and the server answers 409. The dialog shows only the model, the limit and the remaining budget. **It does not show the decisions or instructions**. The confirm button re-serializes the current state |
| Server | `src/studio/api.ts:527-571`, `findings.ts:352-391` | `resolveDecisions` keeps a supplied instruction or refuses the whole request. An instruction without a modification is refused with 400. The selection document is **written to R2** (`api.ts:558`) **before** the paid-confirmation check in `startRun` (`api.ts:902`) |
| Staged record | `selectionDocument` | The bytes staged as `selected-findings.json` |

### 16.2 Evidence from the S2-B case (read-only)

Because the server writes a selection document for **every** `/revise` request it accepts, including the unconfirmed first click, the case's R2 `work/` prefix records each accepted request (`runs/s2-b/r2-case-objects.txt`).

| Written (UTC) | Object | SHA-256 | `instruction` |
| --- | --- | --- | --- |
| 06:35:43.694 | `work/79159924-…/selected-findings.json` | `4fbfb835…` | absent |
| 06:36:01.382 | `work/65fc5deb-…/selected-findings.json` | `4fbfb835…` | absent |
| 06:36:03.182 | `work/c2142e95-…/selected-findings.json`, staged; the run started 06:36:03.289 | `4fbfb835…` | absent |

- **Established:** the server accepted three revise requests, all byte-identical in their resolved form, and **none carried an instruction**. The instruction was therefore absent from the outgoing request bodies. Requests the server refused leave no record.
- **Not established:** why the client state held no instruction.
- **Inferred, not proven:** the three writes fit a click on 선택한 항목으로 수정 요청, a second click, and then the paid confirmation.

### 16.3 Local client tests (`runs/s2-b/diag/instruction-harness.mts`; output `harness-output.jsonl`)

**Harness:**
- jsdom 26 is installed in the scratch folder only; the repository is unchanged.
- It runs the unmodified `app.js.txt` with one appended line that exposes `SEL`, against a mocked API that returns 409 and then 200 like the paid path.
- It uses a synthetic fixture (not the S2-B case), clicks the real controls, captures every outgoing `/revise` body, and resolves each body with the server's own `resolveDecisions` and `selectionDocument`.
- For each scenario it compares the visible value, the client state, the request body and the staged record.

| # | Interaction | Visible | Client state | Request | Staged | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Accept, tick location 0, type instruction, submit, confirm | exact | exact | exact | exact | transmitted |
| 2 | Then change the other findings (accept, accept, reject) | exact | exact | exact | exact | transmitted |
| 3 | Untick and retick location 0 | exact | exact | exact | exact | transmitted |
| 4 | Accepted → deferred → accepted, retick | **empty** | empty | none | none | **intentionally discarded, visible** |
| 5a | Type and submit at once (no blur) | exact | exact | exact | exact | transmitted |
| 5b | Type while the case view is re-rendered by polling (5 refreshes) | exact | exact | exact | exact | transmitted |
| 6 | Modification without an instruction | empty | empty | none | none | valid; the Judge's correction applies |
| 7 | Instruction typed before ticking the location | exact | exact | exact | exact | transmitted |
| 8 | Instruction on JF-01, **no location ticked on JF-01** (another finding's location ticked) | **exact** | instruction kept, `modify` [] | **none**; JF-01 sent as accepted only | none | **silently discarded**: the request succeeds; no message |
| 9 | Instruction typed in an **accepted finding's box with no ticked location** (JF-03) while JF-01 [0] is ticked | **exact** (JF-03 box) | JF-03 holds it | **none** | none | **silently discarded** |
| 10 | The S2-B owner sequence, with two submissions and then the confirm | exact | exact | exact ×3 | exact | transmitted |
| 11 | *(not a Studio interaction)* value written programmatically, without an `input` event, as an extension or autofill might | **exact** | empty | none | none | lost; noted only as a hypothesis class |

**Findings:**
- **Supported interactions 1–7 and 10 transmit the instruction exactly.** The S2-B loss is **not reproduced** by any interaction in which the instruction was visible in JF-01's box with JF-01's location ticked.
- **Confirmed client defect (#8, #9):** a visible, non-empty instruction on an accepted finding that has no ticked location is dropped without warning, while the revision request succeeds. The server would refuse such an instruction with 400 if it were sent. The client is the only component that discards it silently.
- The S2-B record (JF-01 [0] approved, no instruction) is consistent with #9 (the text in another accepted finding's box: JF-02 or JF-03, both accepted), with #4, with #6 (not entered) and with #11. The evidence cannot tell them apart.
- **Root cause: UNRESOLVED.** No cause is attributed to the owner, the client or the server.
- **Existing tests:** none drives the Studio client.
  - `scripts/studio-e2e.mjs` posts `/revise` bodies directly to the API.
  - `scripts/test-unit.mjs` calls `resolveDecisions` directly.
  - The serialization at `app.js.txt:921-923` and the paid-confirmation path have no test.

### 16.4 Proposed disposition (not implemented; needs separate authorization)

1. **Smallest correction (client, one condition):** send any non-empty instruction of an accepted finding, whether or not a location is ticked. Change `:923` to `d.decision === "accepted" && d.instruction.trim()`. The server's existing rule then refuses the request with a visible 400 ("an instruction is accepted only together with an approved modification") instead of the client dropping it. This turns #8 and #9 into explicit errors and changes nothing for #1–7.
2. **Confirmation summary (server-sourced):** the 409 confirmation response would carry a summary of the resolved selection, and the dialog would show it. For each approved change: the finding, the approved location labels, and the exact instruction or "no instruction"; then the accepted-without-modification, rejected and deferred ids. Because it comes from the server's resolution, the owner sees what will actually be staged before paying.
3. **Regression tests:** a client test along the lines of this harness, covering #1, #4, #8 and #9 and the confirmation summary. It needs a DOM library as a development dependency, which is itself an owner decision. A server test would check that the 409 summary equals the staged selection.
4. **Not proposed:** request-body logging or a new approval persistence system. An optional observation: the unconfirmed first click already leaves a resolved selection in R2, which is what made §16.2 possible. Whether to keep, label or clean up those objects is a separate decision.

**S2-B status:** review and revision executed. The revision is independently accepted against its actual authorization. The instruction test was not exercised, and the transmission root cause is unresolved. The owner chose a targeted correction and qualified closure (§17–18).

## 17. Targeted client correction and confirmation binding (2026-12-03)

**Authorization (owner, 2026-12-03):**
- The diagnostic findings are accepted. The historical S2-B root cause stays **unresolved**, and this correction does **not** establish or resolve it.
- Three targeted corrections are approved:
  1. instruction serialization;
  2. a server-resolved summary in the paid confirmation, bound to execution;
  3. client regression tests, with a development-only browser-simulation library.
- Local verification, an echo-only deployment and focused deployed technical tests are approved.
- Not approved: paid execution, further S2 model runs, changes to historical evidence, a Studio redesign, Skill changes, S3, knowledge integration, or pushes.

### 17.1 Changes (`bfdb9de`)

| Area | Change |
| --- | --- |
| Instruction serialization (`src/studio/app.js.txt`, the revise request) | A non-empty instruction on an **accepted** finding is always sent, whether or not a location is ticked. The server's existing rule (`resolveDecisions`) refuses an instruction without an approved modification with 400. The page shows the refusal ("오류: 400 decision #n (JF-nn): an instruction is accepted only together with an approved modification") and nothing starts. Changing the decision away from 수용 still clears the instruction visibly. No validation logic was duplicated in the page |
| Authorization summary (`src/studio/findings.ts`) | `authorizationSummary(resolved)` is a pure function of the server-resolved decisions. It returns the approved changes (id, scope, approved location indices and labels, exact instruction or `null`), plus the accepted-without-modification, rejected, deferred and undecided ids. For the legacy selection, the summary lists the applied and rejected ids and the notes |
| Binding (`src/studio/api.ts`) | Both revise paths (the uploaded document and a Writer or revision run; decisions and legacy) pass `authorization = { sha256, summary }`. The digest is that of the **exact `selected-findings.json` that is stored and staged**. In paid mode, `startRun` answers 409 `needsConfirmation` with the authorization. A confirm (`confirmPaid: true`) must carry `confirmedAuthorizationSha256` equal to the current digest. A missing or different digest gets a fresh 409 with `stale: true` and the current summary. **Both happen before any reservation.** Echo needs no confirmation and is unchanged. Judge and Writer starts carry no authorization and are unchanged |
| Confirmation dialog (`app.js.txt`, `handleStart`) | Shows the model, limit and budget as before, plus the server's summary: each approved finding with its approved locations (`#index label`), then the **exact** instruction or "소유자 지시 없음", then the 수용(문서 수정 없음), 거부, 보류 and 미결정 lists. On `stale`, it shows "확인 화면이 표시된 뒤 결정이 바뀌었습니다…". The confirm button sends the digest it was shown |
| Dependency | `jsdom` **26.1.0**, a development-only dependency pinned exactly. It is used only by `scripts/test-studio-client.mjs` to run the real page script. It is not bundled: the deployed upload is 9,906.97 KiB (gzip 2,062.49), against 9,903.72 KiB (gzip 2,062.11) before the change (`rev-live-deploy.log`). The +3.25 KiB is the page script and server code |
| Tests | New `scripts/test-studio-client.mjs` (`npm run test:studio-client`). Two new scenarios in `scripts/test-agent-shim.mjs`. `scripts/think-rt/workspace.test.mjs` now confirms its paid legacy revision against the authorization digest, which is the binding working as intended |

### 17.2 Confirmation-to-execution binding

- **What is bound.** A single digest ties the decisions to execution: the SHA-256 of the `selected-findings.json` bytes. They are deterministic in the findings digest, the base documents and the resolved decisions.
  - The confirmation shows that digest's summary.
  - The confirm must return the same digest.
  - The run stages the same bytes (`inputs[].expectedSha256`), and the ledger records it (`revisionInputs.decisions.sha256`).
  - The test asserts that all four values are equal.
- **Stale confirmation.** Changing any decision, location, instruction, the legacy selection or its notes changes the digest, so the old confirm cannot start a run. A request from a page loaded before this deployment sends no digest. It therefore gets a confirmation again and never starts.
- **Accidental execution and budget.** No reservation and no start happen before a matching confirm. A double confirm is caught by the existing duplicate-active guard: one revision per Judge run.
- **Unchanged:**
  - lineage and integrity: the findings digest binding, pinned bases and sources, CR-1 and CR-2 staging, and the closure inputs;
  - the server validator;
  - the selection document format.
- **Not added:** an approval persistence system, request-body logging or a workflow engine.

### 17.3 Verification

**Client regression tests** (`npm run test:studio-client`): **10/10**. The real `app.js.txt` runs in jsdom against the real `handleStudio` and `CaseLedger` (shim), in paid mode, with a synthetic fixture.

| # | Scenario | Result |
| --- | --- | --- |
| 1 | Accept + location + instruction → submit → confirm | The request, dialog and staged record carry the exact instruction. Nothing is reserved before the confirm |
| 2 | Other findings changed after the instruction | Instruction staged. Accepted-only and rejected recorded |
| 3 | Accepted → deferred → accepted | The field is visibly cleared and the dialog says "소유자 지시 없음" |
| 4 | Visible instruction with no location on the same finding | **Sent**, refused with a visible 400. No dialog, reservation or start |
| 5 | Instruction in another accepted finding without a location | **Sent**, refused with a visible 400 naming JF-03. Nothing starts |
| 6 | Valid modification without an instruction | Runs; staged without an instruction |
| 7 | Dialog content | Approved location labels, exact instruction, the accepted-only, deferred and undecided lists, model and limit. An unapproved location is not listed |
| 8 | Instruction changed after the dialog appeared | The stale confirm starts nothing. A fresh dialog shows the notice and the new text. The fresh confirm runs, bound to the new digest |
| 9 | Nothing approved; confirm without a digest | No request is sent and a local message is shown. The API answers 409 `stale` with no reservation |
| 10 | Agreement | Confirmed digest = staged `expectedSha256` = ledger digest = digest of the stored bytes. Everything staged was shown |

- **Baseline check:** the same tests against the pre-correction client (`MIRA_STUDIO_APP=<HEAD~ app.js.txt>`) pass **1/10**. Scenarios 4 and 5 show the dropped instruction. The old page cannot start a paid revision under the new server because it sends no digest.

**Other local suites:**

| Suite | Result |
| --- | --- |
| `test:shim` | **43/43** (41 existing + 2 new) |
| New: paid uploaded revision | 409 carries the summary and the stored record's digest. Missing and changed digests are stale. Matching starts once. Staged and ledger digests equal |
| New: paid Writer-based revision | Decisions and legacy are bound; changed legacy notes are stale; echo is 202 |
| `typecheck` | passes |
| `test:unit` | 46/46 |
| `test:utilities` | 5/5 |
| `test:selftest-shim` | 26/26 |
| `test:think-safety` | 17/17 |
| `test:utility-shim` | 6/6 |
| `test:accounting` | 12/12 |
| `test:e1r` | 10/10 |
| `test:e1-preservation` | 1/1 |
| `test:think-responses` | 18/18 |
| `test:luna-compat` | 10/10 |
| `test:timeline-b` | 11/11 |
| `test:recover-reply` | 15/15 |
| `check` (dry-run build) | passes |
| `test:think-rt` | 81/84 on the first run. The 3 failures were the document-production revise test (inspection enabled, disabled, oversized): it posted a paid confirm without a digest. With the test updated to confirm against the digest, `workspace.test.mjs` passes **41/41**; the other 43 tests had passed |

**Deployed (echo):**

| Item | Value |
| --- | --- |
| Deployment | `bfdb9de` via `npm run mode:echo`. Version **`6a24d06c-e977-4667-8af9-20de92c65b98`**, verified: runtime echo, paid Claude execution **off**, Think **off** |
| Configuration | `claude-sonnet-5-5` Writer and Judge, Judge enabled. Budgets $1 per run, $2 per case, minimum start $0.25 (estimates) |
| Pre-deploy state | 148 cases, 183 ledger runs, none active or unreconciled. No live container |
| Served page | `/studio.js` is byte-identical to the committed `app.js.txt` (`9e0bbed7…`) and contains the digest binding |
| `studio-auth` | **30/30** |
| `studio-e2e` | **55/55** (`IN_DIR` = the same three synthetic DOCX inputs), in the new synthetic case `case-af804967-892c-4f0b-a12a-7f69737e6bb2`. The S2-A and S2-B evaluation cases were not used |
| Focused deployed instruction check (`runs/s2-b/diag/deployed-instruction-check.mjs`; echo; synthetic case `case-af804967…`, upload review `judge-22e74970…`) | (A) Instruction on an accepted finding with no approved location: **400** "decision #2 (JF-03): an instruction is accepted only together with an approved modification", 0 runs started. (B) Location plus instruction: **202**, simulated echo revision `rev-82dcca4b…`. The staged `selected-findings.json` read back from R2 carries the **exact** instruction; its digest equals the ledger's `revisionInputs.decisions.sha256`; approved JF-02 [0], rejected JF-03. This checks the deployed **server** side of the boundary. The deployed **page** is checked only by byte identity |
| Post-test state | Still echo `6a24d06c`. 150 cases (+2 synthetic test cases) and 193 ledger runs (+10 simulated echo runs, $0). None active or unreconciled. No live container |
| Not exercisable in echo | The paid confirmation itself; echo never asks for one. It is covered by the shim, client and Think runtime tests, which run the real API in paid mode with stubs |

### 17.4 Remaining limitations

- **The historical S2-B cause stays unresolved.** The correction removes one confirmed silent-loss path. It does not show that this path caused the S2-B discrepancy.
- **Writes without an input event** (an extension or autofill writing the field) are still not captured. The confirmation dialog now shows the effective instruction, or "no instruction", before payment, so such a loss is visible before execution.
- **Refusal texts are the server's English messages**, behind a Korean "오류" prefix.
- **Unconfirmed requests still write a `selected-findings.json`** under `work/`, now including stale confirms. These records are **not** evidence that a revision ran; only a ledger revision entry naming the key is. They are not removed (owner instruction).
- **The client tests use jsdom**, not a real browser engine. IME composition and browser extensions are not simulated.
- **What the binding guarantees.** A paid revision executes only the authorization whose summary the server returned to the requesting client, under the same digest. A changed decision cannot run under an earlier confirmation. It does **not** prove that a person read the dialog: any API client can echo the digest.
- **Breaking API change.** A paid `/revise` with `confirmPaid: true` but no matching `confirmedAuthorizationSha256` now always gets 409 `stale`; this is why the Think runtime test had to be updated. No other caller exists in `src/`, `scripts/` or `runs/`. **Operational:** a Studio tab opened before deployment `6a24d06c` runs the old page. It shows the old dialog repeatedly, without a summary or stale notice, and never starts. **Reload Studio before the next paid revision.**
- **"Understandable user-visible error": partially met.** The refusal is visible, names the finding and states the rule, and nothing starts. However, it is the server's English text behind the Korean "오류" prefix. The owner decides whether a Korean message is needed.

## 18. S2 qualified closure record (proposed for owner acceptance; 2026-12-03)

**Proposed status:** S2 (approve, revise and re-review) **CLOSED WITH QUALIFICATIONS**. This is the closure of the S2 *development and acceptance experiment*. It is **not** approval for real clinical document use.

| Item | Outcome | Basis |
| --- | --- | --- |
| S2-A (review, selective revision, closure) | **ACCEPTED** | §9, §11 |
| S2-B selective revision against the actual staged authorization | **ACCEPTED** | §15 |
| Location-level modification; preservation of unapproved content | Exercised, passed | §8–11, §14–15 |
| Acceptance without modification | Exercised, passed (S2-B) | §15 |
| Rejection | Exercised, passed (S2-B) | §15 |
| Deferral | Exercised, passed (S2-A) | §11 |
| Successful closure (implemented, no unapproved change) | Exercised, passed (S2-A) | §11 |
| Accurate reporting of actual changes | Exercised, passed (S2-A, S2-B) | §11, §15 |
| Historical frozen-intent transmission (S2-B JF-01 instruction) | **Discrepancy; root cause UNRESOLVED** | §14.3, §16 |
| Confirmed client serialization defect (silent instruction loss without a location) | **Corrected.** Verified locally with the real client and the real API in paid mode (stubbed). Deployed echo: the page is byte-identical, and the server boundary was checked (400 without a location; exact instruction staged). Paid confirmation is bound to the server-resolved authorization, verified locally only, because echo never confirms | §17 |
| Refusal of a source-conflicting owner instruction | **NOT EXERCISED** | §15 |
| Truthful `not_implemented` closure | **NOT EXERCISED** | §11, §15 |
| Paid independent re-review | **NOT EXERCISED** | §11, §15 |

**Expenditure** (ledger estimates, not provider billing):

| Case | Item | Amount |
| --- | --- | --- |
| S2-A | Review | $0.189120 |
| S2-A | Revision | $0.136192 |
| S2-A | Closure | $0.148736 |
| S2-B | Review | $0.117532 |
| S2-B | Revision | $0.127211 |
| **Total** | | **$0.718791 of the $3.00 envelope** (unused: $2.281209) |

**Carried forward** into the integrated evaluation plan (S4 held-out validation, or a dedicated prospective check). Each must be verified before real clinical document use:
1. refusal and reporting of a source-conflicting owner instruction;
2. a truthful `not_implemented` closure, and detection of inaccurate reviser claims or unauthorized changes (C-Q6);
3. a paid independent re-review.

**Observations preserved** (no action under S2): C-Q1 to C-Q5; the initial-review `docx` Skill omissions; the XML declaration re-serialization by `merge_runs.py`; Word pagination unverified; and `verification.level` = `not_performed` as distinct from the reviser's validation.

**Historical evidence integrity** (re-verified 2026-12-03, after the correction): `s2-a-paid-evidence.sha256` 116/116 and `s2-b-paid-evidence.sha256` 65/65 OK. `s2-b-transmission-diagnostic.sha256` was only extended: its diff from `e19b4db` adds lines and removes none.

**Not changed by this closure:**
- the historical verdicts and evidence;
- the ADR-52 decisions.

**Owner decisions requested:**
1. accept or amend this closure record;
2. accept the targeted correction (`bfdb9de`, deployed in echo `6a24d06c`);
3. whether to push the local commits;
4. the next phase: S3 and the Company Knowledge Stage 1 J0/J1 evaluation, which can run in parallel, each needing separate approval.

## 19. S2 qualified closure: owner acceptance and frozen baseline (2026-12-03)

**Owner decisions (2026-12-03):**
- **Accepted:**
  - the §18 qualified-closure record;
  - the targeted correction `bfdb9de`;
  - the echo deployment `6a24d06c-e977-4667-8af9-20de92c65b98`;
  - the development-only `jsdom` 26.1.0 dependency;
  - the server-resolved confirmation summary and authorization digest binding.
- **Unresolved:** the historical S2-B instruction discrepancy. The reproduced client defect is considered corrected, on the technical verification in §17. This **does not** establish the historical root cause.
- **Deferred:** the English validation message is acceptable for Developer Studio. Korean localization and actionable error-message design move to product UI development.
- **Not authorized:** further paid S2 evaluation, or a push.

**S2 status: CLOSED WITH QUALIFICATIONS** (accepted). This closes the development and acceptance experiment. It is not approval for real clinical document use.

**Final regression verification** (frozen baseline `10050b9`):

| Check | Result |
| --- | --- |
| Full `test:think-rt` (all files) at the final state | **83/84**. This is the complete suite, distinct from the earlier single-file `workspace.test.mjs` result of 41/41 in §17.3 |
| The one failure | `workspace.test.mjs:773`, "at the turn deadline queued reads get the structured refusal…". A **wall-clock assertion** (`Date.now() - startedAt < 2500`) on the Think reader's turn deadline, which the revise path does not touch. It passed in the previous full run, and in **3/3 isolated reruns** (`runs/s2-final/deadline-rerun-{1,2,3}.log`). `src/agents` and `src/runtime` are unchanged since `e19b4db`. **Classification (owner decision):** a *suspected* pre-existing timing flake under full-suite load. The cause is not conclusively established. It is reported separately and not changed under S2 |
| Revise-path tests in the full run | All pass, including the three document-production revision tests that confirm against the authorization digest |
| Service state | Echo, deployment `6a24d06c`. Paid Claude execution **disabled**. Think **disabled** (`runs/s2-final/mode-status.txt`) |
| Historical evidence | `s2-a-paid-evidence.sha256` 116/116, `s2-b-paid-evidence.sha256` 65/65 and `s2-b-transmission-diagnostic.sha256` all verify. No historical file or verdict was changed |
| Preservation | `docs/experiments/s2-final-regression.sha256` |

**Cumulative S2 expenditure:** **$0.718791**. This is a ledger estimate, not provider billing; there was no further spending.

**Carried forward, not passed.** Each condition must be verified in integrated evaluation before real clinical use:
1. refusal and reporting of a source-conflicting owner instruction;
2. a truthful `not_implemented` closure, and detection of inaccurate reviser claims or unauthorized changes (C-Q6);
3. a paid independent re-review.

**Next:** [ADR-53](../decisions/adr-053-product-design-track-alignment-and-target-entity-model.md). Two proposals, each approved separately: the [S3 plan](../research/s3-direct-evidence-plan.md) and the [Company Knowledge Stage 1 protocol](../research/knowledge-stage1-j0-j1-protocol.md).

**Owner decision on §19 (2026-12-03):**
- The S2 closure with qualifications is accepted. S2 is not reopened, and its historical evidence, verdicts and authorization contract are not modified.
- The full-suite failure at `workspace.test.mjs:773` is recorded as a **suspected pre-existing timing flake under load**. Its cause is not conclusively established.
- All unresolved, deferred and unexercised conditions stay as recorded. None becomes a passed acceptance item.
