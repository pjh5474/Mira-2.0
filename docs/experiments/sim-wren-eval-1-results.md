# SIM-WREN `wren-eval-1`: first Product run, preserved evidence (2026-12-07)

**Status: Round 1 concluded (owner, 2026-12-07 end of day). The original results are preserved. Formal rubric scoring is incomplete.** The owner ran the scored WRN-204 Site 01 Follow-up Letter request once in company Product as identity B and approved the paid Writer. The run produced a DOCX draft and its rendered PDF. The owner and an independent artifact review checked the visible content and layout. The owner then completed a general-purpose Claude Opus comparison (§7). Neither this record nor the comparison claims that Mira passed the sealed rubric or outperformed a general-purpose AI overall. No correction has been made. The findings in §4 and §8 are observed findings, not completed corrections. [Procedure](follow-up-letter-comparison-procedure.md) · [Task](../../evals/sim-wren/README.md#2-task-objective-identical-for-both-systems)

Evidence is in `runs/sim-wren/eval-1/` (git-ignored). [Hashes](sim-wren-eval-1-evidence.sha256)

## 1. Execution evidence

### 1.1 Recorded from operator metadata and the preserved artifacts

| Item | Value |
| --- | --- |
| Environment | `mira-company-dev`, built from `slice-2` `f4b7598`. Worker version `e2d878f6-0d1d-4bd7-96d7-ce5d23fc720a`, deployment `a2dd8c98-8a80-4176-b9d7-efbfbd984cd6`. Activation: `node scripts/mode.mjs product-live --confirm --experiment wren-eval-1 --cap-usd 4.00 --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-dev --profile company` |
| Configuration served during the run (status read before the return to Echo) | Runtime live, paid execution enabled, per-role execution policy, Product isolation level 2. **Think:** `openai/gpt-6.2-sol` (`openai-responses`, Unified Billing), standard workspace profile, original reader and proposal tool on. The request reservation was $2.00, with a $4.00 case budget and a $4.00 experiment cap. **Writer:** `claude-sonnet-5-5`, $1.00 per run, $6.00 per case, $0.25 minimum start, turn cap 30, lean tools. **Judge:** `claude-sonnet-5-5`, configured as enabled. The operator metadata cannot show whether a Judge run occurred; the owner's Product view confirms it. |
| Think run | `think-55b71459-55fa-453b-a3f7-8a705c9186ce`. Started 2026-12-07 09:58:18.190 UTC (18:58 KST). Outcome `answered`. Reserved $2.00, **settled at $0.089793**, not uncertain and not unreconciled. It is the only run in the `experiment-wren-eval-1` ledger. |
| Experiment ledger | The serialized run array has SHA-256 `908fc66430eedab01ad38caca936e43bb8656faf7e5223c953fb50b8ea1d0aac`. It was identical before and after the return to Echo. |
| Product activity (metadata only) | Complete: 1 organization, 4 cases (3 before the evaluation), schema 7. No active, unsettled or unknown-spend Product run, before or after the return to Echo. The Writer run therefore left no open or unknown-spend accounting. |
| Editable DOCX | `DRAFT - WRN-204_Site01_IMV3_Follow-up-letter_DRAFT.docx`, 7,222 bytes, owner download 19:03:41 KST. SHA-256 `2cabc1331c1e8d73accfad435801e66893aae202ad6404d56bbddc26014adc07`. Its core properties are inherited from the template `TPL-MON-007-02 Follow-up letter template`. |
| Rendered PDF | `7c955d83-5517-4498-bd06-0ce0ceff3ee7.pdf`, 99,900 bytes, 3 pages, owner download 19:03:26 KST. SHA-256 `a2cf68aa1b42f7a91d40d769cb0c4bdcb008d271aa0d0f4e22bad8923b5cff55`. The file name is the download name. Its link to a Product identifier is not established here. |
| Preservation | Both artifacts were copied byte for byte from the owner's downloads into `runs/sim-wren/eval-1/artifacts/` and marked read-only. The copies' hashes equal the originals. Their content was not modified, scored or corrected. |

### 1.2 Owner-provided Product evidence still to be recorded

**Update (2026-12-08).** The following are now recorded in the [Writer comparison readiness report](writer-model-comparison-preparation.md#87-final-readiness-report-2026-12-08), from the owner's read-only export and the authorized read of the Writer session trace (hashes in [`sim-wren-eval-1-trace.sha256`](sim-wren-eval-1-trace.sha256)): the proposal and draft identifiers, the Writer run ID (`55b71459-…`, as predicted), the staged sources, the Writer's duration and settled cost ($0.370294), its turns and termination, and its Skill and rendering history. Still not recorded: the Think durations and source trail, interventions, the automatic assessment export and formal scoring. The text below is kept as written.

The operator routes do not expose tenant Product cases by design (the PF-06 metadata-only boundary). The following items are visible only in the owner's signed-in Product view. They had not been supplied to this session and are **not recorded**. Nothing here is inferred.

- Conversation, proposal, Writer run, draft document and draft version identifiers. Under the deterministic publication rule seen in `echo-smoke-2`, the Writer run may share the Think run's UUID. That remains unconfirmed until the owner's view confirms it.
- Sources discovered, opened, read and staged for the Writer, with their versions, including the protocol and SOP versions.
- Think and Writer execution durations, and the elapsed time from submission to publication.
- The Writer's settled cost and its unknown-spend status. The inventory shows no open or unknown-spend run, but the amount is not visible to the operator.
- Owner interventions and approval actions, including the explicit paid-Writer approval.
- The Think reply, the proposal, the Writer execution contract and notes, and the automatic assessment. Each should be preserved as an unmodified export or screenshot in `runs/sim-wren/eval-1/owner/`.
- Completion and publication status as Product shows it, and the audit and usage records.

## 2. Return to Echo (owner-authorized 2026-12-07)

The owner authorized the return once no execution remained open. Before deploying, the experiment ledger showed one settled Think run and the Product inventory showed no active runs. The `product-echo` dry run passed, and the deployment was verified on version `42cf4aba-a871-4cea-b1c3-779ed62437ec` at 100%, created 2026-12-07 10:12:58 UTC. Containers were not rolled out, and no asset changed. The code was the `f4b7598` tree, and the working tree differed only in documentation.

The status after deployment was runtime Echo with paid execution disabled. Think was disabled with no experiment set, and the workspace profile, original reader and proposal tool were disabled. The execution policy was `legacy` and the Product isolation level 2. The `wren-eval-1` ledger and the Product inventory were unchanged.

## 3. Preserved, unmodified

The DOCX and PDF are preserved as in §1.1. The proposal, Writer notes and automatic assessment remain in Product unchanged. They still need the owner's export (§1.2). No artifact, Product record or evaluation material was edited. The answer key was not accessed.

## 4. Observed evaluation findings (owner and independent artifact review, 2026-12-07)

These are observations from the first run. Each remains open. **Visible content is not verified clinical correctness.** The owner establishes correctness by scoring against the sealed rubric.

1. **Automatic assessment versus visible content.** Content was visible in all six assessment groups that the automatic assessment marked as not found.
2. **Verbatim sentence marked missing.** The automatic assessment marked a response-request sentence as missing, although the sentence appears verbatim in the draft.
3. **Unresolved mandatory fields.** Two mandatory fields added by the Writer remain legitimately unresolved in the draft.
4. **Line breaking.** Action-item identifiers, dates and protocol section numbers break across lines.
5. **Table pagination.** A table row splits across pages, and the column headings do not repeat.
6. **Rendering environments.** The DOCX (Word) and the LibreOffice rendering differ.

**Source-evidence warnings.** No source-evidence warning is classified as a false positive. Each needs a check against the relevant source evidence first. That check has not been made.

## 5. Not done at the close of Round 1

The following were not done: Content Assessment changes, Judge integration, revision, layout corrections, new project-awareness capabilities, further paid execution, retries and changes to evaluation materials. Formal owner scoring against the sealed rubric is incomplete. The §1.2 Product-view evidence has not been recorded. Any further deployment needs separate authorization.

## 6. Round 1 conclusion (owner, 2026-12-07)

| Category | Established | Basis |
| --- | --- | --- |
| Live execution | **Succeeded.** Live Sol discovery and reading, a proposal, owner approval, a paid Claude Sonnet 5.5 Writer run, publication, PDF rendering and export all completed. The Think run settled, and no run was left open or with unknown spend. | Operator ledger and inventory (§1.1), and the owner's run |
| Observed document quality | An editable letter on the company template, usable as a draft. It has content-completeness and layout weaknesses (§8 B, C). | Owner review of the visible content and layout |
| Confirmed artifact-level findings | The response-request sentence appears verbatim, but the assessment marked it missing. Table rows split without repeated headers. Identifiers, dates and section references break across lines. DOCX and LibreOffice renderings differ. | Owner and independent review of the preserved artifacts (§4) |
| Writer self-reports | The Writer notes and the Writer's required-content report are the Writer's own claims. They are not evidence and were not independently verified here. | Product draft record (exports pending, §1.2) |
| Preliminary comparative findings | Each system has distinct strengths (§7). The comparison is qualitative, comes from one run per system and does not isolate the effect of the architecture. | Owner comparison |
| Formal rubric scoring | **Incomplete.** No pass, fail or overall winner is recorded. | The sealed rubric is held by the owner |

## 7. Mira versus Claude Opus: preliminary findings (owner, 2026-12-07)

Both systems produced editable follow-up letters from the supplied company template and the same original task.

**Mira strengths**
- Discovered and selected the project-scoped sources automatically.
- Distinguished reported actions from verified completion.
- Treated unresolved responsibilities and dates conservatively.
- Distinguished required escalation from completed escalation.
- Reasoned across protocol versions over time.
- Produced an explicit production brief, source records, Writer notes and versioned artifacts.
- Kept project-level authorization and execution provenance.

**Claude Opus strengths**
- Its visit summary said more than who attended.
- Its action items were more operationally detailed.
- It stated reporting intervals and obligations more explicitly.
- It preserved the established responsibilities better.
- It gave the identified protocol deviation its own action item.
- Its tables paginated better: header rows repeat and rows do not split.
- It corrected the layout after rendering.

**Limitations**
- Claude Opus stated that the laboratory issue had already been escalated, while also instructing the CRA to escalate it.
- Other differences need evaluation against the sources before any is classified as a factual error. They concern SAE reporting timeliness, responsible persons, agreed deadlines and issuance dates.
- Mira's Writer was Claude Sonnet 5.5, and the comparator was Claude Opus. The comparison therefore does not separate the effect of Mira's architecture from differences in model and tools.

## 8. Confirmed improvement opportunities (recorded, not implemented)

**A. Content Assessment.**
- The assessment reported visible content as not found in six groups.
- The verbatim response-request sentence is the clearest confirmed false negative.
- Investigate the extraction and comparison mechanism before considering an LLM-based replacement.
- Keep the legitimate warnings about unresolved fields.
- Do not classify unverified source-evidence warnings as false positives.

**B. Writer content completeness.** Carry facts Mira had already understood into the final document:
- material monitoring activities and findings in the visit summary;
- explicit applicable reporting obligations;
- established action-item responsibilities;
- operationally actionable follow-up instructions.

Keep the distinctions between observed, reported, agreed, proposed and completed actions.

**C. DOCX quality.**
- Table rows split across pages.
- Table headers do not repeat.
- Action-item identifiers, dates and protocol section references break.
- Words break mid-word.
- Layout defects found during rendering were not fully corrected.

Prefer improvements to the existing document-editing skills and the Writer's completion criteria.

## 9. Proposed next-session direction (owner agreement, not an implementation authorization)

The owner agrees that SKILL and prompt improvements may address many of the differences, without changing the architecture or the Writer model. The next session starts by inspecting the existing Think and Writer skills, prompts and task contracts. It should establish four things:
- which relevant instructions exist;
- whether the agents actually received them;
- whether the agents followed them;
- whether each problem comes from missing guidance, ineffective guidance, an implementation defect or an execution constraint.

Prefer small improvements to existing skills. Keep six layers separate:
- core safety and factual-integrity rules;
- CRA domain skills;
- general document-editing skills;
- company SOP and template requirements;
- project-specific evidence;
- task-specific production briefs.

Do not hardcode SIM-WREN answers, company-specific reporting deadlines or scenario facts into reusable skills.

Proposed sequence:
1. Audit the existing skills and prompts.
2. Refine the monitoring follow-up letter skill.
3. Refine the DOCX editing and visual-review skill.
4. Make a minimal root-cause correction to Content Assessment.
5. Reassess with the existing evaluation materials, under separate authorization.
6. Decide on Judge integration and project continuity from the evidence.
