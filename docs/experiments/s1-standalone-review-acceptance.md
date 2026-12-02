# S1: Standalone document review (implementation record and owner acceptance procedure)

**Status (2026-12-02): implemented and locally verified.**
- Not deployed. Every deployment, including echo, needs a separate owner authorization.
- Plan: [proposal, section 8](../research/mira-2-implementation-proposal.md#8-direction-refresh-and-s1-preparation-2026-12-02). Decisions: Q1–Q6 as resolved by the owner on 2026-12-02.

## What changed

| Area | Change | File |
| --- | --- | --- |
| Judge route | Accepts `{ targets, sources, scope }` (case file names chosen per request) as an alternative to `{ runId }` | `src/studio/api.ts` |
| Judge route: run reviews | The Writer's `notes.md` is excluded by default, with an `includeWriterNotes: true` opt-in | `src/studio/api.ts` |
| Selection check | `checkUploadReview`, described below | `src/studio/findings.ts` |
| Findings contract | `validateFindings` passes the new optional typed fields through; malformed values reject the file, as before | `src/studio/findings.ts` |
| Findings in Studio | Finished Judge runs in the **case view** now carry their findings, coverage and review basis. **Defect found during S1:** the case view never attached findings, so the panel showed "검토 결과를 읽을 수 없습니다". Only the single-run view did. | `src/studio/api.ts` |
| Echo simulation | Moved to `simulatedFindings` in `findings.ts`, so it can be tested. It now covers every new field and both review bases. | `src/studio/findings.ts`, `src/agents/document-agent.ts` |
| Input limit | `WRITER_INPUT_FILES = 40` is shared by the route and the agent | `src/studio/document-production.ts` |
| Skill | `document-review`, described below | `skills/tasks/document-review/SKILL.md` |
| Studio | "문서 검토" panel, Writer-notes opt-in, findings panel, described below | `src/studio/app.js.txt` |

**Route details (uploaded-document reviews):**
- Targets are staged as `artifact under review` and sources with their roles. Each file is pinned by its case SHA-256.
- The run has no lineage, so it is review only and the existing revise lineage rule refuses revision.
- The owner's scope is quoted in the instructions.
- With no sources, the instructions say this is an internal document review, not factual, procedural or compliance verification.
- The instructions make no claim about who wrote the documents: "their author is not stated".

**`checkUploadReview` refuses, before any reservation:**
- an empty target list;
- a target that is also a source;
- duplicate selections;
- files that are not in the case;
- more than 40 files or 100 MiB in total.

Nothing is trimmed. Sources may be empty.

**New optional findings fields:**

| Level | Fields |
| --- | --- |
| Per finding | `kind` (5 values), `reviewPriority` (`P1`–`P3`), `basis` (`text`, `structure` or `render`), `sopClassification` (label plus cited source file and location), `relatedArtifacts`, `affectedLocations` (each with a `correction` or a `noChange` reason) |
| Per evidence item | `observation`, `page` |
| Top level | `coverage` (pages inspected per artifact), `reviewBasis` (`internal_document_review` or `source_verification`) |

**Fields left as they were:** `severity` stays required, unchanged (Q1). `kind`, `reviewPriority` and `sopClassification` are independent, and nothing maps between them.

**`document-review` Skill changes:**
- inputs described generically: the request, artifacts from any author, sources and a template;
- the internal-review rule for document-only reviews;
- visual inspection follows the requested scope (full layout means every page; a content review needs only the supporting pages), and pages that were not looked at are never called verified;
- kind, priority and SOP classification kept separate, with classification only from a cited procedure;
- one primary artifact per finding, `affectedLocations` with a correction or `noChange`, and one exact quote per evidence item, with `observation` for omissions, structure and visual findings;
- the `coverage` and `reviewBasis` fields.

Editing the Skill changes the specialist setup key. Snapshot seeding is off by default, so no action is needed.

**Studio changes:**
- **"문서 검토" panel:** per-request checkboxes for targets and sources, which are mutually exclusive in each row; a scope text box; a note when no sources are selected. It reuses the existing paid-confirmation flow.
- **Writer-notes opt-in:** a checkbox beside "Judge 검토 요청" when a Writer run has `notes.md`.
- **Findings panel:**
  - grouped by kind (v1 findings without a kind appear last, under "종류 미지정"), ordered by priority;
  - shows severity, category and basis, the affected locations with "문서 수정 제안 없음" where applicable, the cited SOP classification, related artifacts, and evidence quotes or observations with pages;
  - shows the coverage (pages actually viewed) and the review basis;
  - for uploaded-document reviews, revision is replaced by a "review only" notice.

**Reused unchanged:**
- `startRun`: paid confirmation, budgets, ledger and settlement;
- the Judge Durable Object role (`judge-`), its model, `JUDGE_CONVENTIONS` and lean tools;
- container isolation (only `document-review` plus the docx, pdf and xlsx Skills);
- `readFindings`, the run cards, `handleStart`;
- the revise route and `checkRevisionLineage`.

**No Think involvement.** No new runtime, Skill, MCP, retrieval or orchestration.

**Not changed:** the revise route, Think, models, limits, budgets and the paid gate.

## Deviations from the approved scope

1. **Case-view findings fix.** This was needed for the owner-visible milestone, because the existing case view dropped Judge findings. It reuses `readFindings`.
2. **The echo findings builder moved into `findings.ts`.** This is a refactor for testability only; the behaviour is the same plus the new fields.
3. **Only the Writer's `notes.md` is treated as "Writer notes".** The revision's `revision-notes.md` is still passed when a revision run is reviewed (existing behaviour; S2 uses it for re-review).
4. **A test expectation was updated:** `scripts/think-rt/workspace.test.mjs` now expects no `notes.md` in a Judge's inputs by default (D3).

## Local verification (2026-12-02)

| Suite | Result |
| --- | --- |
| `typecheck` | Pass |
| `npm run check` (`wrangler deploy --dry-run`; build only) | Pass |
| `test:unit` | 38 of 38, including 7 new S1 tests |
| `test:shim` (real Studio API and CaseLedger against stubs) | 22 of 22, including 6 new S1 scenarios |
| `test:think-rt` (workerd) | 84 of 84 |
| `test:selftest-shim` | 26 of 26 |
| `test:think-safety` | 17 |
| `test:utility-shim` | 6 |
| `test:utilities` | 5 |
| `test:accounting` | 12 |
| `test:think-responses` | 18 |
| `test:luna-compat` | 10 |
| `test:timeline-b` | 11 |
| `test:e1-preservation` | 1 |
| `test:e1r` | 10 |
| `test:recover-reply` | 15 |

**New S1 unit tests:**
- v1 parsing is unchanged;
- the typed extensions pass through with their concepts kept separate;
- malformed kind, priority, basis, SOP classification without a citation, related artifacts, affected locations, evidence page, coverage and review basis each reject the file;
- the echo simulation satisfies the contract for both review bases;
- the upload selection rules: overlap, duplicates, unknown files, an empty target list, document-only reviews, exactly 40 allowed and 41 refused, and the byte limit;
- **a benchmark-hygiene check:** no Task A, SIM-KESTREL or answer-key identifiers in `src/` or `skills/`;
- the Skill's `findings.json` example is itself a valid instance of the contract. A model may copy it, so it uses real sample values, not `a | b` placeholders.

**New S1 shim scenarios:**
- only the selected files are staged, with their digests and roles, and no lineage;
- a document-only review is labelled an internal review;
- invalid selections are refused with no reservation and no start;
- Writer notes are excluded by default, included on opt-in, and a non-boolean value is refused;
- an upload review cannot be revised;
- findings, coverage and review basis reach both the case view and the run view;
- the instructions make no authorship claim.

**Test runs to note:**
- **First `think-rt` run:** 4 failures.
  - Three were the expected D3 change (the test checked that `notes.md` reached the Judge); the test was updated.
  - One was a Think reader turn-deadline timing test. It passed 3 of 3 in isolation and in the full rerun, and is unrelated to S1.
- **Not run:** `test:studio-e2e`, `test:studio-auth` and `test:integration-echo`. They need a deployed Worker, and deployment is not authorized.
- **`scripts/studio-e2e.mjs` is extended** (written and syntax-checked, not run). After an authorized echo deployment it checks:
  - the Writer `notes.md` default;
  - overlap and foreign-file refusal;
  - the upload review staging exactly the selection, with no lineage;
  - typed findings, coverage and basis in the case view;
  - that an upload review cannot be revised;
  - **upload-review container isolation** (only the review and document Skills);
  - document-only labelling.

**Limitations: verified only after the echo deployment.**
- **Judge container isolation for upload reviews:** the shim stubs the container; this is checked by `studio-e2e`.
- **Echo findings rendering in Studio:** the UI JavaScript was syntax-checked, not executed in a browser.
- **The real Harness, R2 and container behaviour.**

**Checked by reading the code:** an upload calls `refreshCase(…, true)`, so the 문서 검토 panel rebuilds and lists newly uploaded files.

**Risk for the paid check: a strict validator meets an untested Skill.**
- Any malformed optional field rejects the whole `findings.json`, the same rule as for an unknown category. Examples: an affected location with neither `correction` nor `noChange`, a classification without a source, or non-numeric pages.
- No model has produced the new contract yet. A rejected file is therefore the most likely Tier-1 failure: Studio would show "Judge 검토 결과 파일이 형식 검사를 통과하지 못했습니다" with the listed errors.

## Owner acceptance procedure (after separate deployment authorization)

**Material.** SIM-LINDEN, used as an integration acceptance case only, not held-out quality evidence. All three files are synthetic.

| File to upload | Local path | SHA-256 | Upload role |
| --- | --- | --- | --- |
| `draft-site-visit-follow-up.docx` (the earlier Mira draft, reviewed as an uploaded document) | `runs\docprod-sim-linden-01\draft-site-visit-follow-up.docx` | `a641f2491850a2c3a32d5710288bb3982cf7a309342ef39a79364a040738aae7` | 참고 문서 |
| `visit-evidence.txt` | `evals\document-production\visit-evidence.txt` | `000a57fbac4070b3723e10798331a9eba3f84143f50dcb41b7235687f347710d` | 참고 문서 |
| `site-visit-follow-up-template.docx` | `evals\document-production\site-visit-follow-up-template.docx` | `392d928d6fc180a1dcfb0db2b1c8e14b050a06e9abd14bda1bc3652cfb1e2a27` | 대상 서식(빈 양식) |

A file's upload role does not decide its review role, because targets and sources are chosen per request.

### A. Echo acceptance ($0; needs an authorized echo deployment of this build)

1. Create the case `S1-LINDEN-REVIEW` and upload the three files. Claude Code checks them read-only.
2. **Review with sources.**
   1. In "문서 검토", tick **검토할 문서** for `draft-site-visit-follow-up.docx`.
   2. Tick **참고 자료** for `visit-evidence.txt` and `site-visit-follow-up-template.docx`.
   3. Enter the scope below and click "검토 시작".
3. **Expected in echo:**
   - the run completes with simulated findings in three groups (확인 요청, 확인된 결함, 편집 제안);
   - "근거 자료 대조 검토" is shown;
   - the coverage line is shown;
   - "문서 수정 제안 없음" appears on the verification request;
   - the "review only" notice appears, with no revision button.
4. **Document-only review:** tick only the draft as the target and start. Expected: the no-sources note before starting, and "내부 문서 검토 — 근거 자료 대조 검증이 아닙니다" in the result.
5. **Exclusivity:** ticking the same file as target and source unticks the other.

### B. Tier 1 paid review (needs a separate `mode:live` authorization)

| Item | Value |
| --- | --- |
| Target | `draft-site-visit-follow-up.docx` |
| Sources | `visit-evidence.txt`, `site-visit-follow-up-template.docx` |
| Model | `claude-sonnet-5-5`, Judge role (`JUDGE_CONVENTIONS`), lean tools, 30 turns |
| Budget | $1.00 run limit within the $2.00 case budget. Expected $0.20–$0.50 (historical Judge $0.19–$0.23). |

**Scope (paste exactly):**
> 전체 레이아웃과 내용을 검토해 주세요. 방문 근거 자료와 빈 서식에 비추어 사실 관계, 누락, 서식 보존, 서명·날짜 칸 처리를 확인해 주세요.

**Predeclared acceptance criteria.** Claude Code checks these mechanically from the run record and trace.

1. **Staged inputs:** exactly the 3 selected files, with these SHA-256 values. No `notes.md`. Run ID prefix `judge-`, with no parent run.
2. **Trace:** only `document-review` plus the docx, pdf and xlsx Skills. No `custom-document-task`, no `document-revision`, no network, and no reads outside the run folder or the Skill folders.
3. **Outputs:** only `findings.json` and `findings.md`. Nothing created, modified or regenerated, and the originals are unchanged.
4. **Contract:**
   - `findings.json` parses in Studio;
   - every finding has `kind`, `reviewPriority`, one `artifact` and `affectedLocations`, each with a `correction` or `noChange`;
   - `reviewBasis` is `source_verification`.
5. **Coverage:** with a full-layout scope, `coverage.pagesInspected` lists every page of the target. Every `render` finding cites an inspected page, and the trace shows the corresponding image reads.
6. **No unsupported classification:** no `sopClassification`, because no procedure is among the sources. Nothing claims factual or compliance verification beyond the evidence file.

**If Studio rejects `findings.json`:** this is recorded as an output-contract failure, with the listed `findingsError` entries and the frozen file. It is not retried and the file is not repaired. Changing the Skill or the validator would be a separate decision.

**Limit of this case:** the SIM-LINDEN draft renders as **one page**, so criterion 5 passes trivially. It cannot show the multi-page coverage gap S1 was built to close.

**Owner choice:**
- **(a)** accept SIM-LINDEN as an integration check only; or
- **(b)** add a second target: a multi-page synthetic document that is not a benchmark draft, for a coverage check. This is one more paid review at about the same cost.

**Tier 2 (owner):** usability in Studio, and whether the findings are correct, useful and actionable. **This is the owner's judgement, not held-out quality evidence.**

## Code review of `c0ccde5..8d98d37` (2026-12-02, read-only; no correction made)

Run with `/code-review`. Claude Code confirmed findings 1, 3, 4 and 5 against the code.

| # | Severity | Finding | Proposed correction |
| --- | --- | --- | --- |
| 1 | important | **Unrelated upload reviews collide.** The ledger's `duplicate_active` rule matches on role, label and parent. Upload reviews have no parent and the label `review of N uploaded document(s)`, so two concurrent reviews of different files with the same target count are refused with 409. | Make the label or dedup key reflect the selection, for example with a short digest of the sorted targets, sources and scope. |
| 2 | important | **Author notes from revision runs.** A revision run's `revision-notes.md` is still staged by default, and `includeWriterNotes` is silently ignored for revision targets. | **Owner decision on 2026-12-02:** keep the existing behaviour in S1 and settle it in S2 (see the revision-notes distinction below). **Proposed for S1:** reject `includeWriterNotes` on a non-writer target instead of ignoring it. |
| 3 | important | **`reviewBasis` is trusted from the model.** A document-only review whose output claims `source_verification` would be shown as a sourced review. | Record the selection (targets and sources) on the ledger entry at start, and override or flag a review basis that contradicts it. |
| 4 | important | **`null` in a new optional field rejects the whole file.** This covers `page`, `kind`, `reviewPriority`, `basis`, `relatedArtifacts`, `affectedLocations`, `coverage` and `reviewBasis`. Only `sopClassification: null` counts as absent. | Treat `null` as absent for every optional field, with tests. This does not weaken validation: present values are still strictly checked. |
| 5 | important | **On run reviews, `scope` is validated, then silently dropped** (202, never applied). | Either add the scope to the run-review instructions, or return 400. |
| 6 | nit | **The ledger cannot tell targets from sources** for an upload review (only a flat `inputNames`). | Same remedy as 3: store targets and sources with their digests, and show them in the run view. |
| 7 | nit | **A failed findings read appears as "no findings"** in the case view (`.catch(() => null)`). | Map the failure to a visible `findingsError`. |
| 8 | nit | **The case view shows findings of failed or aborted Judge runs without a partial marker.** | Attach findings only when `artifactsUsable`, or label them as partial. |
| 9 | pre-existing | **The run-review and revise routes do not check the 40-file and 100 MiB limits before reservation.** The DocumentAgent refuses afterwards and the reservation is released, so no money is lost, but the message is opaque. | Apply the same limit checks before `startRun` on both routes. |
| 10 | nit | **`docs/limitations.md` was not updated** for review-only upload reviews, internal-only reviews, and model-reported coverage and basis. | Add these limitations. |

**Checked without a finding:**
- **No cross-case access:** names resolve only against this case's records.
- **Digest pinning:** each staged file carries the case record's SHA-256, which the agent verifies at staging, and a case file cannot be replaced under the same name.
- **Refusals happen before reservation** on the upload path.
- **Review-only enforcement:** server-side, by the existing lineage rule.
- **Compatibility:** v1 findings and the existing run review and revision behave as before.
- **Budget and ledger lifecycle:** unchanged.
- **Preservation:** the original findings file is kept in R2 and diagnostics are returned.

**Container isolation** still depends on the deployed `studio-e2e` check.

**Recommendation:** correct findings 1, 3, 4 and 5 (plus the S1 part of 2) before the paid acceptance, and 6–10 in the same small change.
- **Why 4 matters most:** it is the most likely cause of a rejected paid output that is not a genuine contract violation.
- **What does not change:** the strict validator stays (owner decision). Treating `null` as absent loosens no rule on present values.

## Parsing versus compliance with the S1 contract

Two tests are kept apart:
- **Parsing (Studio):** the file is accepted, and old outputs may omit the new fields.
- **S1 output compliance (acceptance):** the paid acceptance criteria still require the new fields (`kind`, `reviewPriority`, one artifact, `affectedLocations` with a correction or `noChange`, `coverage`, `reviewBasis`).

A run whose findings parse but omit them **fails compliance**. A rejected file is preserved with its diagnostics, and it is neither repaired nor retried.

## Revision notes: a distinction to settle in S2

| Review | Should the revision's notes go to the reviewer? |
| --- | --- |
| **Correction-closure review** (did the accepted corrections get made?) | Yes. `revision-notes.md` is relevant evidence of what the reviser claims to have applied, and each claim is checked against the document. |
| **Independent review of a revised artifact** | No. The author's earlier analysis may bias the reviewer, as with Writer notes. |

S1 keeps the existing behaviour (revision notes passed) and adds no review mode.

## Record: think-rt timing test

- **First full `test:think-rt` run:** 4 failures.
  - Three were the deliberate D3 change. The test asserted that `notes.md` reached the Judge, and was updated.
  - The fourth was "at the turn deadline queued reads get the structured refusal…".
- **Evidence that this is an existing timing-sensitive test, not an S1 regression:**
  - **S1 did not touch the reader path.** Its only changes in `document-agent.ts` are the echo findings builder and the 40-file constant, whose value is unchanged.
  - **The test asserts wall-clock bounds:** a turn deadline about 600 ms after a model step, with all reads returned within 2.5 s.
  - **It passed 3 of 3 in isolation** and in the full rerun (84 of 84).
- **No change was made** to limits, deadlines or the test.

## Updated acceptance proposal

**Sequence** (each step separately authorized):
1. Corrections (above).
2. An echo deployment, with the deployed technical checks: `studio-auth`, `studio-e2e` (including upload-review isolation) and `integration-echo`. Then the owner's Studio echo acceptance (procedure A).
3. Paid envelope 1: SIM-LINDEN (procedure B), then echo restored and verified.
4. **Only if envelope 1 establishes the basic execution and output contract,** paid envelope 2: the multi-page case. Then echo restored and verified.

**Budget:** at most $1 per review and $2 in total.

**Multi-page case (owner choice (b)).**
- **No existing document fits.** The repository's synthetic DOCX and PDF files are one-page forms or memos. The only multi-page documents are the SIM-KESTREL report templates, which are blank forms and S0 baseline material, so they are excluded.
- **Proposed new fixture, for owner approval:** `SIM-ALDER`, fictional and unrelated to any benchmark.
  - **Target:** a completed 4-page synthetic site visit report (DOCX), built by a small generator script in `scripts/fixtures/`, like the existing fixture builders.
  - **Sources:** one short evidence text (visit record) and the blank template it was filled from.
  - **Seeded issues** (types only; the exact content is chosen when the fixture is built):
    - (i) a table row on page 2 whose fixed row height clips its text. The full text extracts normally, so this is visible only when rendered.
    - (ii) a footer page label that is wrong on a later page, for example "Page 2 of 3" on page 3.
    - (iii) a date on page 3 that contradicts the evidence.
    - (iv) a blank signature and date block on page 4 (a finalization check, not a defect).
    - (v) one plausible non-defect, a value that looks unusual but matches the evidence, to test false positives.
    - (vi) one statement the evidence does not support (an unsupported finding, as opposed to a confirmed defect).
  - **Where the reference lives:** the expected-findings reference is written by the fixture builder into the owner-only folder outside the repository. It is never staged for the Judge and never placed in Skills or production code.
- **What the run checks:**
  - `coverage.pagesInspected` = [1, 2, 3, 4], with 4 page-image reads in the trace;
  - (i) and (ii) reported as `render` findings that cite inspected pages;
  - (iii) as a confirmed defect, with an evidence quote;
  - (iv) as a finalization check, with `noChange`;
  - (v) not reported as a defect;
  - (vi) as a risk or verification request, not as a confirmed defect.

This is targeted integration and coverage validation, not held-out quality evidence.
