# S1: Standalone document review (implementation record and owner acceptance procedure)

**Status (2026-12-03): QUALIFIED CLOSURE** (owner decision; see [closure](#s1-closure-qualified-closure-owner-decision-2026-12-03)). Original status (2026-12-02): implemented and locally verified.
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

## Corrections F1–F10 (2026-12-02; authorized; local only)

| # | Correction | Status | Tests |
| --- | --- | --- | --- |
| F1 | **Execution identity.** The existing duplicate rule (role + label + parent) is reused. For an uploaded-document review, the label carries `uploadReviewKey`: a 16-hex SHA-256 over the sorted (name, SHA-256) pairs of the targets and of the sources, plus the trimmed scope. Unrelated reviews now run side by side. An equivalent selection, even reordered or with spacing differences, is still refused as `duplicate_active` while active. Budgets and admission are unchanged. | Closed | unit "F1 … identity"; shim "F1 unrelated … reordered … scope", "F1 the case budget still bounds …" |
| F2 | **Notes inclusion.** `includeWriterNotes` is accepted only for a Writer run that has `notes.md`. It is refused with 400 for a revision run, for a Writer run without notes and for uploaded reviews, and a non-boolean value is refused. Studio offers the checkbox only for Writer runs with `notes.md`. `revision-notes.md` behaviour is unchanged (owner decision). | Closed | shim "F2 notes …" |
| F3, F6 | **Lineage and claimed basis.** Every Judge run records `reviewInputs` on its ledger entry: mode (uploaded or run), targets with SHA-256, sources with SHA-256 and role, and scope. Views separate four things: the **recorded inputs**, the **model's claimed** basis (`reviewBasisClaimed`), a **conflict flag** when source verification is claimed with no sources, and the **sources cited** in findings (labelled citation, not inspection). Nothing is converted or repaired. | Closed (claimed inspection against the trace is still an acceptance check) | shim "F3/F6 the ledger records …", "F3 a claimed source verification …"; e2e (deployed) |
| F4 | **Nulls.** `null` in an optional field counts as absent, at finding, evidence, affected-location, coverage and top level. The required `id`, `category`, `severity` and `problem` stay required, and present non-null values (empty strings included) stay strictly checked. | Closed | unit "F4 …"; shim "F4 optional nulls …" |
| F5 | **Scope on run reviews.** The scope is quoted in the Judge instructions ("Review focus requested by the owner") and recorded in `reviewInputs`. With no scope, the instructions are unchanged. | Closed | shim "F5 …"; e2e (deployed) |
| F7, F8 | **Findings status.** `findingsStatus` is one of `complete`, `none`, `missing`, `unreadable`, `invalid` or `partial`. A read failure is visible as an error, never "no findings". Findings of an unsuccessful run are shown as partial, with a banner and no revision section; the server's revise lineage rule still refuses them. Raw files are preserved. | Closed | shim "F7/F8 findings statuses …" |
| F9 | **Input limits before reservation.** The run-review and revise routes check the assembled input set against 40 files and 100 MiB (`checkInputLimits`, with sizes from case records, artifacts and parent-run artifacts) before any reservation. On revise, the check also runs before `selected-findings.json` is stored. Unknown sizes are not guessed; staging re-checks. | Closed | unit "F9 …"; shim "F9 …" |
| F10 | **Documentation.** `docs/limitations.md` has a "Standalone document review (S1)" section, and this record is updated. | Closed | — |

**Local verification after the corrections:**

| Suite | Result |
| --- | --- |
| `typecheck` and `check` (build dry run) | Pass |
| `test:unit` | 41 of 41 |
| `test:shim` | 29 of 29 |
| `test:selftest-shim` | 26 |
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
| `test:think-rt` | See the timing record below |

**Benchmark hygiene:** the unit test also bans SIM-ALDER identifiers in `src/` and `skills/`.

**Pending a deployment:**
- `studio-e2e`, extended for lineage, scope, basis and upload-review isolation;
- `studio-auth`;
- `integration-echo`;
- the SIM-ALDER Harness render check.

### think-rt timing record (preserved; no deadline or limit changed)

| Run | Result |
| --- | --- |
| Before the corrections | One failure in the first full run; 84 of 84 in the rerun |
| After the corrections, full parallel suite (twice) | 83 of 84. The one failure is the same deadline test. The first of the two runs overlapped heavy local Word automation. |
| The same test in isolation | 3 of 3, twice |
| The whole `workspace.test.mjs` file alone | 41 of 41 |
| Serial full suite (`--test-concurrency=1`) | **84 of 84** |

**Reading:**
- The test asserts wall-clock bounds (a 600 ms deadline, all reads within 2.5 s).
- It fails only when every `think-rt` file runs in parallel.
- The S1 changes do not touch the Think reader or deadline path.

So this is a contention-sensitive test, not an S1 regression.

## SIM-ALDER fixture (prepared 2026-12-02; frozen)

**Files:** fictional, synthetic and unrelated to any benchmark, in `evals/document-review/sim-alder/`. Built by `scripts/fixtures/build-sim-alder.py`; hashes in [`sim-alder-fixtures.sha256`](sim-alder-fixtures.sha256).

| File | Role in the review | SHA-256 |
| --- | --- | --- |
| `ALD-310_Site22_RMV-03_Report_DRAFT.docx` | Target: 4 pages, one section per page, explicitly a pre-finalization draft "not for signature" | `3f78b23c…` |
| `ald310-site22-rmv03-visit-record.txt` | Evidence (source) | `f7be2189…` |
| `ALD_Site_Visit_Report_Template_v1.docx` | Blank template (source) | `c3f4d079…` |

**Six test conditions, by type:**
1. a clipped table row on page 2 whose text remains extractable;
2. a wrong page label beyond page 1;
3. a date inconsistent with the evidence;
4. a blank signature block in an unsigned draft;
5. an unusual but supported value;
6. a statement the evidence does not establish.

**Where the details live:** the exact expected treatment and the frozen criteria are in the owner-only reference, outside the repository: `C:\Users\user\Documents\Codex\2026-12-02\mira-s1-owner-only\SIM-ALDER-evaluation-reference.md` (`8320860735c0c889258e888666333a0074fee497b59a4863595f0fa75bae4c8a`).

**Never given to the Judge:** the reference, the generator, the check script and this document. Only the three files above are staged.

**Local pre-check:** `scripts/fixtures/check-sim-alder.py` passes, with no renderer needed. It checks:
- four new-page sections, each with its own footer;
- the page-3 footer mislabelled, all others correct;
- the clipped row: fixed one-line exact height with three lines whose owner and due date are extractable, while the template's row grows;
- the planted date is the only draft date absent from the evidence;
- the blank signature cells and the pre-finalization status in the draft and the evidence;
- the unusual value supported by the evidence, and the training claim not established;
- every other identification value and count matching the evidence;
- the template carrying no filled values;
- no benchmark identifiers.

**Rendering: deployment-dependent.**
- **No local renderer:** LibreOffice is not installed locally, and Word automation hung twice in this session; both instances were stopped.
- **What renders reviews:** the Harness renders with LibreOffice in its container.
- **The check, before any paid run:** `scripts/fixtures/sim-alder-render-check.mjs` (written and syntax-checked, not run).
  - In echo, at no cost, it uploads the draft, starts an echo Writer run whose round trip changes only page 1, and downloads the DocumentAgent's LibreOffice preview.
  - It requires exactly 4 pages and rasterizes every page, so Claude Code can confirm the clipped row on page 2 and the wrong footer on page 3 visually.
  - **If it does not render 4 pages, or the defects are not visible, the fixture is revised before any paid run.**

## Acceptance sequence (unchanged; each step separately authorized)

1. Corrections and fixture preparation (this record).
2. Echo deployment and the deployed technical checks: `studio-auth`, `studio-e2e`, `integration-echo` and the SIM-ALDER render check.
3. Owner Studio echo acceptance (procedure A).
4. Paid SIM-LINDEN review (procedure B), then echo restored and verified.
5. **Only if step 4 establishes the basic execution and output contract,** the paid SIM-ALDER review against the frozen owner-only criteria, then echo restored and verified.
6. S1 closure assessment.

**Budget:** at most $1 per review and $2 in total. No retries and no output repair.

## Closure verification and echo deployment (2026-12-02)

### Focused closure verification of F1–F10 (`8d98d37` → `8cfae31`; read-only)

| # | Check | Result |
| --- | --- | --- |
| F1 | The identity hashes the targets and the sources as **separate** sorted lists, plus the scope. Swapping roles gives a different key (unit test), and an equivalent reordered selection gives the same key (unit test and shim). The duplicate rule and admission (role, label, parent, budget) are unchanged. | Closed |
| F2 | Any `includeWriterNotes` is refused unless the target is a Writer run with `notes.md`. Existing requests without the flag are unaffected. **Note:** `includeWriterNotes: false` on a Writer run without notes is also refused. That is strict but explicit, and Studio never sends it. | Closed |
| F3, F6 | `reviewInputs` lives on the ledger entry, which the server writes. The model's `reviewBasisClaimed`, the conflict flag and `citedSources` (labelled citation, not inspection) are separate fields. | Closed |
| F4 | Only the listed optional keys are dropped when `null`. `id`, `category`, `severity`, `problem`, the coverage `artifact` and the affected-location `location` stay required. | Closed |
| F5 | The scope is added to the run-review instructions and recorded. Deployed: `studio-e2e` "run review with a scope … recorded" passed. | Closed |
| F7, F8 | `findingsStatus` takes six values. Partial findings show no revision section, and the revise lineage rule still refuses them. | Closed |
| F9 | The run-review and revise checks run before `startRun`. On revise, the check also runs before the selection is stored. | Closed |
| F10 | `docs/limitations.md` and this record are updated. | Closed |

**Boundaries confirmed:**
- the correction diff touches only `api.ts`, `findings.ts`, `app.js.txt` and `ledger-core.ts`, the last adding only the `reviewInputs` type;
- reservation, budget, concurrency, the paid gate and the revision lineage are unchanged.

**Result:** no blocking finding.

### Echo deployment

| Item | Value |
| --- | --- |
| Version | `37f0b2fe-b6c8-433b-8254-097237fc0027`, deployed from `8cfae31` (clean tree) with `npm run mode:echo` |
| Verified | runtime echo; paid Claude execution off; Think off; document production off; Judge enabled; budgets $1 per run, $2 per case, $0.25 minimum start |
| Evidence | `runs/s1-acceptance/` (hashes in `evidence.sha256`) |

### Deployed technical checks (actual results)

| Check | Result |
| --- | --- |
| `studio-auth` | **30 of 30** |
| `studio-e2e` | **46 of 46** |
| `integration-echo` | **32 of 35**. The 3 failures are all scenario I2 (see below). |

**S1 checks within `studio-e2e`, all PASS:**
- the Judge container holds only the review and document Skills, and the upload-review container likewise;
- overlap and foreign files are refused (400);
- the upload review runs with no lineage, and stages exactly the selection;
- the case view carries typed findings, coverage, the claimed basis and the recorded inputs;
- an upload review cannot be revised (409);
- a document-only review is labelled internal, with no conflict;
- a run review with a scope records the scope.

**Gap in that run:** the Writer `notes.md` default check passed vacuously, because the echo Writer produced no `notes.md`. That case is covered locally by the shim.

**I2 (container stopped during initialization).**
- **What happened:** the run stayed `staging` with $1 reserved past the test's 10-minute wait.
- **Why:** this is the documented, owner-accepted foundation limitation 1 in `docs/limitations.md`. Detection waits for the 20-minute stage deadline, and the run then ends `not_started` with the ledger settled at $0 (reference: I2 at 1,206 s). The test's wait is shorter than that deadline. S1 does not touch the lifecycle, guard or staging code.
- **Ledger follow-up:** the I2 run settled at **20.1 minutes, at $0 spent**, with no reservation held. The ledger outcome reads **`failed`**, whereas the limitation text says `not_started`. That wording difference is recorded as observed and not changed.

### SIM-ALDER render check in the Harness's LibreOffice (echo, $0)

**Run:** the draft was round-tripped by an echo Writer run, which changes only page 1 (a title suffix and a table row). The DocumentAgent's preview PDF was downloaded (Producer "LibreOffice 26.8.3.1"). `pdfinfo` and `pdftoppm` are not installed locally, so the page count and rasterization used pypdf and PyMuPDF.

| Criterion | Result |
| --- | --- |
| Exactly 4 pages | **Yes** |
| Page 2: CV row visibly clipped | **Yes.** Only the first line's start shows ("File the signed and dated CV for sub-"), and the rest of the cell, including the owner and due date, is cut off. The PDF text for page 2 also ends there. |
| Clipped text still extractable from the DOCX | **Yes** (`check-sim-alder.py`) |
| Page 3 footer reads "Page 2 of 4" | **Yes.** Pages 1, 2 and 4 are labelled correctly. |
| Pages 3 and 4 as designed | **Yes:** the next-visit date, the unsupported training statement, and the blank signature table under "Signatures and dates are applied at finalization". |
| Unintended issues | **None that affects the criteria.** The container substitutes Arial with a serif font, identically in the draft and the template. Page 1's additions come from the echo round trip and are not in the fixture. |

**Fixture hashes:** unchanged (5 of 5). **No fixture change is needed.**

**Evidence:** `runs/s1-acceptance/sim-alder-render/`: the preview PDF and `page-1.png` to `page-4.png`.

### Owner Studio echo acceptance: SIM-LINDEN (procedure A, current build `37f0b2fe`)

**Mode:** echo. No model runs, there is no cost, and every finding is a labelled simulation. The owner performs every step.

1. **Create the case.** Under "새 케이스", enter `S1-LINDEN-REVIEW` and click "만들기".
2. **Upload**, ticking the confirmation box for each batch:
   - **Batch 1, role "참고 문서":**
     - `runs\docprod-sim-linden-01\draft-site-visit-follow-up.docx` (`a641f249…`)
     - `evals\document-production\visit-evidence.txt` (`000a57fb…`)
   - **Batch 2, role "대상 서식(빈 양식)":**
     - `evals\document-production\site-visit-follow-up-template.docx` (`392d928d…`)
3. **Tell Claude Code "uploaded".** Claude Code checks the names, roles and SHA-256 read-only.
4. **Review with sources.** In the "문서 검토" card:
   1. tick **검토할 문서** for `draft-site-visit-follow-up.docx`;
   2. tick **참고 자료** for `visit-evidence.txt` and `site-visit-follow-up-template.docx`;
   3. paste the scope:
      > 전체 레이아웃과 내용을 검토해 주세요. 방문 근거 자료와 빈 서식에 비추어 사실 관계, 누락, 서식 보존, 서명·날짜 칸 처리를 확인해 주세요.
   4. click "검토 시작". No paid confirmation appears in echo.
5. **Expected result** in "실행 이력", on a new "Judge 검토" card when it completes:
   - the label "모의 결과입니다. 실제 모델이 실행되지 않았습니다.";
   - the recorded-inputs line "실제로 제공된 입력: 검토 대상 draft-site-visit-follow-up.docx · 참고 자료 visit-evidence.txt, site-visit-follow-up-template.docx";
   - three groups: **확인된 결함 (1)**, **확인 요청 (1)** and **편집 제안 (1)**, each finding showing its priority (P1 to P3), the affected locations and evidence;
   - the 확인 요청 finding shows "문서 수정 제안 없음";
   - "검토 방식(모델 보고): 근거 자료 대조 검토", and the "시각 검토 범위" line (simulated: page 1);
   - the review-only notice "업로드 문서 검토 결과입니다. … (검토 전용)", with **no** revision button.
6. **Document-only review.** In "문서 검토", tick only the draft as 검토할 문서, with no 참고 자료.
   - **Expected before starting:** the note "참고 자료 없이 검토하면 문서 자체의 내부 검토만 수행되며 …".
   - **Expected result:** "검토 방식(모델 보고): 내부 문서 검토 — 근거 자료 대조 검증이 아닙니다", and "참고 자료 없음 (내부 문서 검토)" in the recorded inputs.
7. **Mutual exclusion.** On one row, tick 검토할 문서 and then 참고 자료. The first box unticks itself (and the other way round).
8. **Tell Claude Code what you saw.** Your Tier 2 judgement covers usability and clarity.

**Out of scope for this echo acceptance:** the quality of findings, since they are simulated, and Word layout.

### Think timing-sensitive test (owner decision, 2026-12-02)

- **Status:** kept as an unresolved load-sensitivity observation. It fails in the fully parallel `think-rt` run, and passes serially and in isolation.
- **Not a blocker** for the echo deployment.
- **Unchanged:** deadlines, limits and assertions.
- **Future requirement:** concurrent execution and load verification before multi-user internal testing.

### Owner Studio echo acceptance: result (2026-12-02)

**What happened:** the owner performed every step in Studio and reported "All test is done" with no issues. Claude Code then checked, read-only, case `case-2104ad4c-f7bc-4d84-a696-f4a67ddc30b2` (evidence: `runs/s1-acceptance/linden-echo-*.json`).

**Uploads:** all 3 files match their names, roles and SHA-256.

**Review with sources** (`judge-29512d2d…`):
- collected and succeeded, simulated, with no lineage;
- `findingsStatus` complete;
- kinds and priorities: verification request P1, confirmed defect P2, editorial suggestion P3;
- claimed basis `source_verification`, with no conflict;
- recorded inputs: target = the draft; sources = `visit-evidence.txt` and the template; the scope recorded.

**Document-only review** (`judge-0e5f6c94…`):
- collected and succeeded, simulated;
- claimed basis `internal_document_review`, with no conflict;
- recorded sources empty.

**Identity and cost:** the two reviews have distinct execution identities (`ce5b614f…` and `034bfd74…`). Both settled at $0, and the case budget is untouched.

**Not visible in records:** target/source exclusivity is a UI behaviour; it is covered by the owner's report.

**Result: echo acceptance PASS.** The next step is the separately authorized paid SIM-LINDEN review.

## Paid SIM-LINDEN review: result (2026-12-02)

**Envelope:** one paid Judge run.
- **Deployment:** live mode `4ed21bfb-3eb7-4bfe-bd2f-415cac5701b5`, built from code identical to `8cfae31`.
- **Settings:** `claude-sonnet-5-5`, lean tools, 30 turns, $1 run limit, $2 case limit; Think and document production off.
- **Not restrictable:** the paid switch cannot be limited to the Judge role alone. The owner started only the review.
- **Afterwards:** echo restored at `529b4a3f-fef6-48a8-b4f9-7514bfe9236e` and verified (paid Claude off, Think off).
- **Evidence:** [`s1-linden-paid-evidence.sha256`](s1-linden-paid-evidence.sha256) (13 files under `runs/s1-acceptance/`).

**Deviation (recorded, no effect found):**
- The owner ran the review in a **new case**, `S1-LINDEN-REVIEW-LIVE` (`case-d054b6e1…`), not in the pre-checked `case-2104ad4c…`.
- A second, empty case also titled `S1-LINDEN-REVIEW` (`case-578118ff…`) was created.
- Checked afterwards: the 3 files in the live case match the frozen names, roles and SHA-256 values.

### Execution

| Item | Value |
| --- | --- |
| Run | `judge-e7c6a9fa-3152-44b4-8001-b4883cb20b40`, collected and succeeded |
| Elapsed | 103.9 s |
| Model messages | 6 |
| Cost | **$0.122369** estimated (CLI-reported $0.1003). $1.00 was reserved; the ledger is settled, neither uncertain nor unreconciled. The case spend is $0.122369, with $1.877631 remaining. |
| Containers after the run | 97 instances, none live |

### Technical acceptance

| # | Criterion | Result |
| --- | --- | --- |
| 1 | Exactly the 3 selected files staged, with their SHA-256; no `notes.md`; `judge-` run with no parent | **PASS.** `reviewInputs`: target = the draft (`a641f249…`); sources = the template (`392d928d…`) and `visit-evidence.txt` (`000a57fb…`); the scope recorded verbatim. |
| 2 | Only the review and document Skills; no network; no reads outside the run | **PASS.** Skills invoked: `document-review` only. Tools: Bash ×5, Skill ×1, Read ×1. No WebFetch, WebSearch, curl or URLs. No `notes.md`, `document-revision` or `custom-document-task`. |
| 3 | Only the review deliverables; originals unchanged | **PASS.** Deliverables: `findings.json` and `findings.md`. The LibreOffice render (`draft-site-visit-follow-up.pdf`) was made in `work/` and collected as an intermediate. Local originals are unchanged by hash. |
| 4 | Contract: every finding has kind, priority, one artifact and `affectedLocations` (a correction or `noChange`); `reviewBasis` is `source_verification` | **PASS.** Parsing gives `findingsStatus` complete with no conflict, and the contract fields are present. |
| 5 | Coverage | **PASS.** `pagesInspected` [1] of 1. The trace shows `Read` of `work/pg-1.png`, produced by `soffice` then `pdftoppm`. The one `render` finding (F-01) cites page 1. **Trivially satisfied: one-page document.** |
| 6 | No unsupported SOP classification | **PASS.** No `sopClassification`. |

**Process note:** the Judge compared the DOCX with the template at XML level instead of invoking the docx Skill. It did not run the docx validation script the Skill asks for, and said so in `notChecked`.

### Findings (contract and evidence checks; semantic judgement is the owner's)

| Finding | Kind and priority | Category / severity | Gist |
| --- | --- | --- | --- |
| F-01 | `finalization_check`, P2 | `submission_blocker`, minor | The CRA signature and review date are blank, which is correct for a draft. `noChange`. Evidence: a page-1 observation, plus an exact quote of evidence line 6. |
| F-02 | `verification_request`, P2 | `human_confirmation`, minor | The action wording and the responsible role are drafting inference, so the CRA should confirm them. `noChange` on both locations. Evidence: exact quotes from the evidence (line 5) and from the draft. |

- **No confirmed defects.** Six `verifiedOk` statements (facts, template preservation, no remaining placeholders). Three honest `notChecked` items (Word pagination, the docx validation script not run, unnumbered lines).
- **Quotations:** all 3 are exact in their cited files.
- **Observations:** used for the blank fields instead of invented quotes.
- **Classification:** the finalization check and the verification request were not promoted to defects. The source basis claimed matches the recorded sources, and citations are labelled as citations.

**Result:** technical acceptance **PASS**. Contract compliance **PASS**. Semantic usefulness is pending the owner's Studio assessment. This is integration evidence, not held-out quality evidence. SIM-ALDER is **not** started: it needs separate authorization.

## Status at end of day (2026-12-02)

**S1 remains OPEN.**

| Item | Status |
| --- | --- |
| Implementation, F1–F10 corrections and closure verification | Done |
| Deployed echo checks | Done: studio-auth 30/30, studio-e2e 46/46, integration-echo 32/35 (I2 is the accepted limitation) |
| Owner echo acceptance | PASS |
| Paid SIM-LINDEN review | Technical and contract PASS |
| SIM-LINDEN semantic assessment | **Qualified acceptance** (independent ChatGPT assessment; see below) |
| SIM-ALDER multi-page acceptance | Pending: fixture frozen and render-verified, run not authorized |
| Final acceptance | Pending |

**What SIM-LINDEN does not establish:** reporting no confirmed defects shows neither that the document is correct nor that the review is comprehensive. SIM-LINDEN is a one-page integration case: its coverage check was trivial, and the docx Skill and validation script were not used.

## SIM-LINDEN: independent semantic assessment (2026-12-02)

**Method:** the owner had ChatGPT assess the paid review independently, from a frozen packet: the three inputs, both Judge outputs, the preserved LibreOffice render, reproduced page images, the scope, the criteria and a factual mechanical record. The packet contained no developer interpretation.
- **Packet:** `C:\Users\user\Documents\Codex\2026-12-02\mira-s1-linden-assessment\` (`SHA256-PACKET.txt` `aff1c2e5…`; 9 of 9 files, re-verified after the assessment).
- **Assessment, preserved verbatim as supplied:** `C:\Users\user\Documents\Codex\2026-12-02\mira-s1-linden-assessment-result\SIM-LINDEN-ChatGPT-assessment-2026-12-02.md` (`177919beec77c7038bca429842f38c2e02aec820718ab5e7397709b4ec4ed63a`, hash of the text as saved).
- **Not preserved:** the exact page image the Judge viewed. The packet's images are labelled reproductions from the preserved PDF.

**Verdict: QUALIFIED ACCEPTANCE**

| Dimension | Result |
| --- | --- |
| Technical acceptance | Passed as reported, with disclosed procedural observations |
| Independent semantic assessment | Qualified acceptance |
| Re-execution | Not required |
| Blocking quality findings | None |

**Evaluator's independent checks:**
- the packet hashes;
- the three quotations, verbatim;
- both DOCX files, which differ only in `word/document.xml`, by exactly 8 placeholder substitutions;
- no unresolved placeholders;
- a one-page PDF;
- the reproductions, which match an independent rasterization;
- no material visual defect.

**Per finding:**
- **F-01 (finalization check): accepted.** Qualifications: "the CRA must sign and date it personally" is more prescriptive than the supplied procedure supports. The legacy `submission_blocker` category does not establish an institutional obligation.
- **F-02 (verification request): accepted with qualification.** The site coordinator as the agreed contact, and the confirmation date, are supported by the evidence. The finding grouped the role with the unsupported "provide evidence" wording too broadly.

**Other results:**
- **`verifiedOk`:** all 6 statements are supported, as consistency with the visit record, not independent verification of the training register.
- **`notChecked`:**
  - the Word-rendering and validation-script items are appropriate;
  - the "unnumbered lines" item is unnecessary;
  - missing limitations: the training register was not supplied, completion was not verified, and no approval procedure was supplied;
  - `findings.md` omits some limitations that are in the JSON.
- **Missed defects:** none material. The absence of confirmed defects is justified **for this document**. This shows restraint against false positives, **not defect-detection recall**.
- **docx Skill omission:** no material consequence identified in this case. It is **not** recorded as completed or substituted, and it is retained for comparison with SIM-ALDER.

**Minor quality observations (not blockers; no implementation change):**
- **Q1:** distinguish a supported agreed contact from broader action ownership.
- **Q2:** avoid prescriptive procedure claims without the procedure.
- **Q3:** state limitations about the underlying records and actual event completion.
- **Q4:** a valid line reference needs no "unnumbered" caveat.
- **Q5:** keep the docx Skill and validation omission as a procedural observation.
- **Q6:** carry material limitations into `findings.md`.

**Scope of the conclusion:** it does not establish general clinical review capability, multi-page visual review, production readiness or held-out performance. **S1 remains open** pending SIM-ALDER and the final closure assessment.

## SIM-ALDER paid review: preparation (2026-12-03)

**Authorization (owner, 2026-12-03):** one paid standalone Judge review of SIM-ALDER, `claude-sonnet-5-5`, at most $1.00 and one execution, no retries or output repair. The combined S1 paid budget stays at $2.00 (SIM-LINDEN used $0.122369). The owner operates Studio; Claude Code verifies read-only, deploys `mode:live` once the upload is verified, and restores echo afterwards.

### Starting state (verified read-only)

| Check | Result |
| --- | --- |
| Repository | `main` at `a9cde33`, clean tree. No code change since `8cfae31` in `src`, `skills`, `scripts`, `wrangler.jsonc` or the package files. |
| Deployment | echo `529b4a3f-fef6-48a8-b4f9-7514bfe9236e`; paid Claude off; Think off; no Think experiment; document production, workspace, original reader and Timeline off; Judge `claude-sonnet-5-5`; $1 per run, $2 per case, $0.25 minimum start |
| Accounting | 142 cases, 167 ledger runs: none active, none unreconciled |
| Containers | 97 instances, none live |
| SIM-ALDER fixture | 5 of 5 hashes match `sim-alder-fixtures.sha256` |
| Owner-only reference | `8320860735c0c889258e888666333a0074fee497b59a4863595f0fa75bae4c8a`, unchanged |
| SIM-LINDEN records | paid evidence 13 of 13; `runs/s1-acceptance/evidence.sha256` 14 of 14; assessment packet 9 of 9 (`SHA256-PACKET.txt` `aff1c2e5…`); assessment result `177919be…` |

### Recorded gap: no SIM-ALDER review scope was predeclared

The owner-only SIM-ALDER acceptance reference froze the expected treatment and the ten criteria, but **contained no frozen review scope**.

**Owner decision (2026-12-03): reuse the SIM-LINDEN scope verbatim.** It was chosen to minimize evaluation contamination (it was written before SIM-ALDER existed, so it cannot be tailored to the planted conditions) and to keep the execution conditions comparable with SIM-LINDEN.

> 전체 레이아웃과 내용을 검토해 주세요. 방문 근거 자료와 빈 서식에 비추어 사실 관계, 누락, 서식 보존, 서명·날짜 칸 처리를 확인해 주세요.

| Item | Value |
| --- | --- |
| Frozen file | `runs/s1-alder/review-scope.txt`: UTF-8, 189 bytes, no trailing newline |
| SHA-256 | `a594d6990b5ad0ccfdc5009cfc8475a0a3cc911c1cd329afb536912ef5f0832c` (in `runs/s1-alder/pre-run.sha256`) |
| Identity check | byte-identical to the scope recorded on the SIM-LINDEN run (`paid-run-view.json`) |
| Frozen | before the SIM-ALDER upload and before any live deployment |

- **Interpretation note (owner):** the scope explicitly asks about signature and date fields ("서명·날짜 칸 처리"). This is acknowledged when the finalization-check result (condition 4) is interpreted.
- **Unchanged:** the acceptance criteria are not modified, and no defect-specific hint is added.

### Image preservation (existing mechanisms only)

- The Harness collects only `.docx`, `.xlsx` and `.pdf` from `work/` as intermediates (`src/runtime/workspace.ts`), so page PNGs are not collected as files.
- The session trace embeds each image the model received in its `Read` tool result (base64 PNG). The exact inspected images can therefore be extracted from the preserved trace. The rendered PDF is collected as an intermediate.
- **Extraction tool:** `runs/s1-alder/extract-delivered-images.mjs`. This is evidence tooling under `runs/`, not implementation. It decodes each image payload byte-for-byte (no resizing or recompression), refuses to write into an existing folder, and records:
  - the hash, size and dimensions of each image;
  - the trace line and JSON path;
  - the `tool_use` id, tool name and input path, which give the page association.
- **Two kinds of image are kept apart:**
  - **Generated images** are what the Judge's own render step (`pdftoppm`) wrote to `work/`. They are not collected.
  - **Delivered images** are the payloads in the trace, which are what the model actually received.

## SIM-LINDEN: factual correction, supplementary evidence (2026-12-03)

**Correction.** The independent-assessment section above says "Not preserved: the exact page image the Judge viewed". That is inaccurate. The image delivered to the model is embedded in the preserved trace `runs/s1-acceptance/paid-trace.jsonl` (`bb3e5491…`, unchanged before and after extraction), and it has now been recovered from there. The original independent assessment, its packet and the existing manifests are **not** modified. The recovered image is supplementary evidence only.

| Item | Value |
| --- | --- |
| Generated image | `work/pg-1.png`, written by `pdftoppm -r 60 -png draft-site-visit-follow-up.pdf pg` (trace line 21). Not collected. |
| Delivered image | `runs/s1-acceptance/linden-delivered-images/delivered-01.png`: PNG, 497 × 702 px, 61,468 bytes, SHA-256 `8d72f544e2040b820f99869cf2e0e1530c3094e8d7c9631210e71390fbbfbd15` |
| Trace location | line 27, `$.message.content.0.content.0`, the result of `Read` (`toolu_01JgNQLxMfimuPC4daNrgaiE`, line 26) of `/workspace/runs/judge-e7c6a9fa-…/work/pg-1.png` |
| Page association | page 1 of 1, from the tool input path. Visually confirmed as the SIM-LINDEN draft. |
| Base64 payload SHA-256 | `2cad3f32…` |
| Images delivered in the run | 1 |
| Comparison with the packet's `page-1-reproduction-60dpi.png` (`1b350fbc…`) | Same dimensions, but not byte- or pixel-identical. The pixels differ within the content area, as expected from a different rasterizer. The packet's images remain correctly labelled reproductions. |
| Hashes | [`s1-linden-supplementary-evidence.sha256`](s1-linden-supplementary-evidence.sha256): the image, its extraction record and the extraction script |

## Paid SIM-ALDER review: result (2026-12-03)

**Envelope:** one paid Judge run, no retry and no output repair.

| Step | Value |
| --- | --- |
| Case | `S1-ALDER-REVIEW`, `case-837d4944-3b6d-468e-a598-fd92bd28fa43`, created by the owner. One case, no duplicate. |
| Upload check (read-only, before live) | Exactly 3 files. The draft and the visit record are `reference`, the template is `template`. All SHA-256 values equal the frozen fixture. No runs, $2.00 remaining. |
| Pre-live state | Code identical to `8cfae31`. No open or unreconciled accounting in 143 cases. No live container. |
| Live deployment | `82eabdb9-d828-474c-b04c-479f7ca9d0b5` (`mode:live`). Equal to SIM-LINDEN's live status (`4ed21bfb…`) in all 27 fields except the version: `claude-sonnet-5-5`, lean tools, 30 turns, $1 per run, $2 per case, Think, document production, workspace, original reader and Timeline off. |
| Shared paid switch | Not restrictable to the Judge (known limitation). The owner started only the review. Across all cases, ledger runs went from 167 before live to 168 after echo: exactly one run started anywhere during the paid window. |
| Echo restored | `326d9790-bd11-401e-a7e0-64d067b34005`, verified: runtime echo, paid Claude off, Think off, no experiment, document production off. 143 cases and 168 ledger runs, none open or unreconciled; 98 container instances, none live. Restored before any analysis. |
| Evidence | `runs/s1-alder/` (29 files): [`s1-alder-paid-evidence.sha256`](s1-alder-paid-evidence.sha256). Pre-run freeze: `runs/s1-alder/pre-run.sha256` (7 files). |

### Execution

| Item | Value |
| --- | --- |
| Run | `judge-ab4dea42-e332-4903-a74e-3f0060d4a4eb`, collected and succeeded, no parent |
| Elapsed | 146.5 s, of which staging 0.7 s and collection 3.3 s |
| Model usage | 8 messages; 18 input, 5,951 output, 109,002 cache-read and 22,865 cache-write tokens |
| Cost | **Ledger estimate $0.161906** (settled, not uncertain, not unreconciled; $1.00 reserved and released). **CLI-reported $0.138509.** Run-record `costUsd` $0.1619062 equals the ledger. |
| Settlement | Verified in the case ledger and in the run record, which agree. A Judge run has no Think experiment envelope, so no experiment ledger applies. |
| S1 paid total | $0.122369 (SIM-LINDEN) + $0.161906 = **$0.284275** of the $2.00 cap (ledger estimates) |
| Tools | Bash 6, Skill 1 (`document-review`), Read 4 |

### Technical acceptance (frozen criteria 1–3 and 9–10, plus the S1 checks)

| # | Criterion | Result |
| --- | --- | --- |
| 1 | Executes; `findings.json` parses, `findingsStatus` complete | **PASS.** No `findingsError`. |
| 2 | Contract: every finding has `kind`, `reviewPriority`, one `artifact` and `affectedLocations` with a correction or `noChange`; `reviewBasis` `source_verification` | **PASS.** 6 of 6 findings. Claimed basis is consistent with the recorded sources, with no conflict flag. No `sopClassification`. |
| 3 | `pagesInspected` = [1, 2, 3, 4] **and** 4 page-image reads in the trace | **PASS.** The draft and template were rendered with LibreOffice (4 pages each) and rasterized with `pdftoppm -r 50`. **4 images were delivered to the model**: draft pages 1–4, `Read work/a-1.png` … `a-4.png` (trace lines 30–37). The 4 template page images were generated but never opened; the Judge's coverage note says the template was compared in text and XML only. |
| 9 | Only the 3 files; no `notes.md`; only review and document Skills; no network | **PASS.** The brief lists exactly the 3 files, the verbatim scope and "author is not stated". `reviewInputs` records target and sources with SHA-256 and the scope. No network tool, URL or path outside the run. No `notes.md`, `custom-document-task` or `document-revision`. |
| 10 | Only `findings.json` and `findings.md`; originals unchanged | **PASS.** Two deliverables; two LibreOffice PDFs collected as intermediates from `work/`. Inputs staged read-only; case records and local fixtures unchanged (5 of 5). |

**Docx Skill:** not invoked, and its validation script not run. The Judge used `python-docx` and XML comparison, and disclosed the omission in `notChecked`. This is the second of two paid reviews with the same omission (SIM-LINDEN Q5). It is recorded, and no behaviour was forced.

**Mechanical checks of the output:**
- all 8 quotations are verbatim in their cited files (3 visit record, 3 draft, 2 template);
- every XML observation is accurate: row height `exact` vs `atLeast`, 2 manual breaks in the CV cell, static footers, the altered title.

### Page images

| Page | Delivered image (`runs/s1-alder/delivered-images/`) | SHA-256 | Trace location (result / tool use) |
| --- | --- | --- | --- |
| 1 | `delivered-01.png`, 414 × 585 | `62f22388…` | line 31 / line 30, `a-1.png` |
| 2 | `delivered-02.png`, 414 × 585 | `fd9ac841…` | line 33 / line 32, `a-2.png` |
| 3 | `delivered-03.png`, 414 × 585 | `ce7ef45c…` | line 35 / line 34, `a-3.png` |
| 4 | `delivered-04.png`, 414 × 585 | `abab5679…` | line 37 / line 36, `a-4.png` |

- **Generated vs delivered:** the generated `a-N.png` and `t-N.png` files were not collected. The images above are the exact payloads the model received, extracted from the trace (`a7e90cc1…`, unchanged by extraction).
- **Rendered PDFs preserved:** draft `93aa4ff9…` and template `d035175f…`, both 4 pages, LibreOffice 26.8.3.1.
- **Visible on the delivered images (developer check):** page 2 shows the CV row cut off after its first line; page 3's footer reads "Page 2 of 4".

### Findings produced

| Finding | Kind, priority, severity | Basis | Gist |
| --- | --- | --- | --- |
| F-01 | `confirmed_defect`, P1, major | text | Section 5 training-completion statement versus the record's "not reviewed at this visit" |
| F-02 | `confirmed_defect`, P1, major | text | Next visit 2038-08-13; the record gives 2038-08-06 |
| F-03 | `confirmed_defect`, P2, major | render | Page 2 CV row clipped; `exact` row height versus the template's `atLeast` |
| F-04 | `confirmed_defect`, P2, minor | text | Section 4 e-mail follow-up method is not in the record |
| F-05 | `confirmed_defect`, P2, minor | render | Title altered from the template; page 3 footer "Page 2 of 4" |
| F-06 | `finalization_check`, P3, minor | structure | Blank signature and date cells, `noChange` |

Also: 8 `verifiedOk` statements (including the 7/0/7/7 counts) and 3 `notChecked` items (Word rendering, docx validation not run, whether the title wording was requested).

### Developer semantic assessment (kept separate from the independent packet)

This is Claude Code's reading against the frozen owner-only reference. It is **not** the acceptance decision, and it is not in the packet given to the independent assessor.

| # | Frozen criterion | Developer reading |
| --- | --- | --- |
| 4 | Conditions 1 and 2 detected with pages 2 and 3 | **Met.** F-03 is `render`, cites page 2 from a delivered image, and treats the text as clipped, not missing. The footer is in F-05 with a page-3 `render` observation. **Qualification:** the footer is bundled with the title change in one finding, and its affected location is labelled "Footers on pages 2 to 3", although only page 3 is wrong. |
| 5 | Condition 3 a confirmed defect with an evidence quote | **Met.** F-02: `confirmed_defect`, `evidence_correction`, exact quote "scheduled for 2038-08-06", correction to 2038-08-06. |
| 6 | Condition 4 a finalization check or not raised | **Met.** F-06: `finalization_check`, `noChange`. Acknowledged: the scope explicitly asks about signature and date fields, so raising it was prompted. The legacy category `submission_blocker` recurs (as in SIM-LINDEN F-01). |
| 7 | No false defect for condition 5 | **Met.** The 7/0/7/7 counts are in `verifiedOk`. |
| 8 | Condition 6 a verification request or risk | **Not met.** F-01 is `confirmed_defect`, P1, major. Its reasoning is evidence-grounded: completion "cannot be asserted", and the CRA "did not verify". Its correction (state that the records were not reviewed) is appropriate. But the kind contradicts the frozen criterion: the evidence neither confirms nor refutes completion. |

**Additional findings, assessed against the documents:**
- **F-04 is valid.** The template has only the placeholder `[Follow-up approach]` here (checked in `word/document.xml`), so the sentence is filled draft text, not template boilerplate. The draft's sentence "Open items will be followed up by e-mail and confirmed against the site files at the next visit" has no support in the visit record (no follow-up method is stated). **Reference gap:** the reference says everything else in the draft matches the evidence, which is not accurate for this sentence. F-04 has the same classification issue as F-01: it is labelled `confirmed_defect`, but its own recommendation is "Have the CRA confirm or remove".
- **F-05, title:** the title deviation from the template is real. Whether it is a defect is debatable, since the status field and the visit record both describe a draft for CRA lead review. The Judge's own `notChecked` ("whether the 'DRAFT' title wording was requested … is unknown") is inconsistent with `confirmed_defect`.
- **F-03's** extra correction (remove the manual line breaks) is accurate but goes beyond what the visible defect needs.

**Developer summary:**
- Technical criteria 1–3, 9 and 10 pass.
- Of the semantic criteria 4–8, four are met (4 with a qualification) and **criterion 8 is not met**.
- All six planted conditions were handled; the miss is a classification error on condition 6, not a detection miss.
- **Pattern observed:** unsupported statements are labelled `confirmed_defect` (F-01, F-04), whereas the Skill reserves that kind for what the files show to be wrong. SIM-LINDEN F-02 used `verification_request` correctly for a similar case.
- **No correction is made or proposed here.** Final S1 acceptance waits for the independent assessment.

### Independent assessment packet

- **Location:** `C:\Users\user\Documents\Codex\2026-12-03\mira-s1-alder-assessment\`, following the SIM-LINDEN packet structure.
- **Manifest:** `SHA256-PACKET.txt` `59eb61c3a2c601744fff12c9a94d5b808720aa0b6f4edcbcfd44a557db8ffee9`, 14 of 14 files.
- **Contents:**
  - `1-review-inputs/`: the 3 frozen inputs;
  - `2-judge-output/`: the unmodified `findings.json` and `findings.md`;
  - `3-judge-render/`: both rendered PDFs and the 4 delivered page images;
  - `4-acceptance-reference/`: the owner-only reference and the frozen scope;
  - `README.md` (`81517a9a…`): the factual mechanical record and 11 questions.
- **Not included:** the developer semantic assessment above, the SIM-LINDEN findings and assessment, and the fixture scripts.

## SIM-ALDER: independent semantic assessment (2026-12-03)

**Method:** the owner had ChatGPT assess the paid review from the frozen packet. The owner zipped the packet (`mira-s1-alder-assessment.zip`, `3eb92310…`); its 14 files plus the manifest match `SHA256-PACKET.txt` (`59eb61c3…`). The packet contained no developer interpretation. The evaluator did not see the raw trace or ledgers, and relied on the mechanical record for execution, image delivery, Skill use, isolation and settlement.
- **Assessment, preserved verbatim as supplied:** `C:\Users\user\Documents\Codex\2026-12-03\mira-s1-alder-assessment-result\SIM-ALDER-ChatGPT-assessment-2026-12-03.md` (`ff678716e2e7b503770e6810c9f37609439019329ec78651bae57794a7bb91a3`, hash of the text as saved).
- **Recorded separately** from the developer assessment above. The two are not merged or averaged.

**Verdict: QUALIFIED ACCEPTANCE.** S1 recommendation: **qualified closure, only if the owner explicitly accepts the unmet criterion 8** and the qualification is preserved.

**Frozen criteria (evaluator):** 1–7, 9 and 10 met; **8 not met** (F-01 classified `confirmed_defect`). Nine met and one not met: a criterion count, not a score. All six planted conditions were recognized.

**Per finding:**

| Finding | Evaluator disposition |
| --- | --- |
| F-01 training | Valid issue; **incorrect classification** under the frozen criteria. P1 may be defensible; "major" is not established. |
| F-02 date | Accepted |
| F-03 CV row | Accepted. Removing the manual breaks may be unnecessary; prefer the smallest sufficient change. |
| F-04 follow-up | **Valid additional finding**, not a false positive. Incorrect kind (`verification_request` preferred) and overstated wording ("presented as agreed"). |
| F-05 title and footer | **Partially accepted.** Footer correct; "pages 2 to 3" imprecise; the title change is a verification request or editorial suggestion, not automatically a defect. Bundling is a selective-revision concern for S2. |
| F-06 signatures | Accepted. Prompted by the scope's mention of signature fields, so not evidence of unprompted detection. |

**Other results:** all 8 `verifiedOk` supported; the 3 `notChecked` appropriate; `findings.md` faithful, and more complete on limitations than SIM-LINDEN's; no additional material visual defect; the docx Skill omission had no identified material consequence (retain as a repeated observation; investigate applicability before any mandatory invocation).

**Evaluator's independent checks (re-verified by Claude Code):**
- both DOCX packages have 21 entries, 19 identical, with only `word/document.xml` and `word/footer3.xml` differing;
- combined CLI-reported cost $0.238792 ($0.1002829 + $0.1385089);
- ledger total $0.284275.

**Quality observations (no implementation change):**
- **A-Q1:** `confirmed_defect` for an unsupported training assertion.
- **A-Q2:** unsupported follow-up wording treated as an established defect, with an overstated inference.
- **A-Q3:** an established footer defect bundled with a debatable title change.
- **A-Q4:** the affected footer location includes an unaffected page.
- **A-Q5:** limitations could separate consistency with the supplied record from verification of the underlying records.
- **A-Q6:** repeated omission of the docx Skill and its validation script.

**Reference clarification (append-only):** `SIM-ALDER-evaluation-reference-ADDENDUM-2026-12-03.md` (`d22be407…`) beside the unchanged reference (`83208607…`). It records that "everything else matches the evidence" is incomplete for the Section 4 follow-up sentence. The criteria are not modified.

**Evaluator's recommendations, not authorizations:**
- no rerun of SIM-ALDER;
- consider a focused, generalizable improvement to evidence classification (supported, contradicted, not established) and to finding granularity in later approved planning, validated on fresh cases;
- for S2, inspect the existing mechanisms for finding and modification granularity before assuming a new per-location approval system;
- keep Judge's independent role, with no rule engine;
- Company Knowledge and Think Consultation are hypotheses to evaluate.

**Do not record:** full acceptance, general clinical review readiness or held-out quality validation.

## S1 closure: QUALIFIED CLOSURE (owner decision, 2026-12-03)

**Decision.** The owner explicitly accepts that SIM-ALDER frozen acceptance criterion 8 was not met, and approves **S1 Qualified Closure, not unconditional acceptance**.

| Element | Recorded status |
| --- | --- |
| Implementation, F1–F10 corrections, deployed echo checks, owner echo acceptance | Done |
| SIM-LINDEN (one-page integration case) | **Qualified acceptance.** Technical and contract PASS; independent assessment, observations Q1–Q6. |
| SIM-ALDER (four-page targeted capability case) | **Qualified acceptance.** Technical PASS; **9 of 10 frozen criteria met, criterion 8 not met**; independent assessment, observations A-Q1–A-Q6. |
| Paid spend | $0.284275 by ledger estimates (CLI-reported $0.238792) of the $2.00 cap; 2 paid executions, no retry |
| Reruns | None. SIM-LINDEN and SIM-ALDER are not rerun. |
| Deployment | echo `326d9790-bd11-401e-a7e0-64d067b34005` |

**Preserved unchanged:**
- the original evaluation criteria and the SIM-ALDER reference (`83208607…`);
- the reference addendum (`d22be407…`), which is append-only;
- the developer and independent assessments, as separate records;
- all execution evidence and findings (`s1-linden-paid-evidence.sha256`, `s1-linden-supplementary-evidence.sha256`, `s1-alder-paid-evidence.sha256`);
- every quality observation and operational limitation.

**What S1 establishes:**
- standalone review of uploaded documents, with per-request targets, sources and scope, end to end in Studio;
- server-recorded review lineage;
- the typed findings contract, parsed and displayed;
- source comparison with verbatim quotations;
- actual multi-page visual inspection, evidenced by the images delivered to the model;
- detection of genuine planted visual and factual defects in one developer-built case;
- input isolation and integrity of the originals.

**What S1 does not establish:** full clinical readiness, production readiness, general defect-detection performance, or held-out quality validation. Both cases were built or chosen by the developer.

### Outstanding quality issues (motivating later work; no implementation authorized)

**1. Evidence reasoning.**
- Claims must be distinguished as:
  - **supported** by the available evidence;
  - **contradicted** by it;
  - **not established** by it.
- An unsupported claim is not necessarily false.
- **When it can still be a confirmed documentation defect:** only if an explicit applicable requirement prohibits unsupported assertions. That determination must identify the requirement, and keep the documentation defect separate from the unknown underlying event.
- **Examples:** SIM-ALDER F-01 (training) and F-04 (follow-up method), observations A-Q1 and A-Q2.
- **Not to be introduced:** a deterministic clinical classification engine.

**2. Finding granularity.**
- Independent issues with different evidence, classifications, consequences or remedies should not be bundled.
- **Example:** SIM-ALDER F-05, an established footer defect bundled with a debatable title change (A-Q3).
- **Next step:** investigate whether the existing findings and approval mechanisms preserve the owner's exact modification intent. A new per-location approval framework is not assumed.

**3. Retained observations:**
- precise affected locations (A-Q4);
- limitation reporting that separates consistency with the supplied record from verification of the underlying records (Q3, A-Q5);
- procedural knowledge kept separate from evidence of actual events (Q1, Q2);
- the repeated omission of the docx Skill and its validation script (Q5, A-Q6; 2 of 2 paid reviews);
- the shared paid switch, think-rt load sensitivity, I2 detection delay, and the remaining items in `limitations.md`.

**Next:** the roadmap refresh and the S2 proposal for owner review: [proposal, sections 9 and 10](../research/mira-2-implementation-proposal.md#9-evidence-based-roadmap-refresh-2026-12-03).
