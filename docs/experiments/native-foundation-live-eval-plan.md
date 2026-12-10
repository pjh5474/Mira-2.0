# Native foundation live diagnostic evaluation: plan and prerequisites

**Status (2026-12-10):** approved in principle by the owner, subject to the prerequisites below. **Not executed.** No paid call, deployment, configuration change or credential use has been made.

This is a small diagnostic evaluation of runtime behaviour with a real model. It is not clinical acceptance and does not authorize Production activation. The Studio Judge baseline plan is separate and unchanged.

## Implementation under test

- `develop` at `1cb5136`: N1–N3 (ADR-81 to ADR-83), the Slice 4 specialist (ADR-84) and the evidence-traceability amendments.
- The full real-SDK workerd suite passed 125/125 on this committed tree, with a clean working tree, on 2026-12-10, including the lazy-loading correction. Typecheck, unit, shim, Product (67), accounting, Think safety, S3 contracts and E1 also passed.

## Prerequisites: status

| # | Prerequisite | Status |
| --- | --- | --- |
| P1 | Environment and credentials unaffected by the open security exposure, or remediation complete | **Not met.** `runs/.admin-token`, `runs/.studio-token` and 272 browser-profile files remain tracked. Commit `80d225c` is on the GitHub remote. Rotation, session revocation and denial checks are unverified ([limitations](../limitations.md#development-credential-and-browser-profile-exposure), [owner checklist](../research/mira-dev-credential-remediation.md)). The paths are untracked locally in `7af6810`, which is not pushed. The browser profile may hold Cloudflare dashboard or Access sessions, so account-level resources (AI Gateway, BYOK) cannot be declared unaffected from the repository. **Owner action:** complete the checklist, or confirm in writing that the evaluation environment's Gateway, BYOK alias and Access policy are independent of the exposed material. |
| P2 | Code under test running in a non-Production environment | **Not met.** Every deployed environment predates N1. Option A: deploy `1cb5136` to `mira-company-test`, which needs a separate deployment authorization. Option B, running the Worker locally with `wrangler dev`, cannot run the Reader container on native Windows; it would need a WSL distribution, which is an owner-approved install. **Recommended: option A**, with the exact changes in the [owner checklist §5](../research/mira-dev-credential-remediation.md#5-minimum-changes-for-the-live-evaluation-after-13). |
| P3 | Effective model, profile, inputs and limits confirmed | Specified below. |
| P4 | Spend: estimate vs enforceable limits | Specified below. |
| P5 | Exact configuration changes and restoration | Specified below. |
| P6 | Automatic retries disabled | Already enforced in code: `maxRetries: 0`, Gateway `cf-aig-max-attempts: 1`, chat recovery without retry, compaction never retried, child `maxSteps` 3 with no retry. Verified offline. |

## Configuration (non-Production only)

| Setting | Evaluation value | Restore to |
| --- | --- | --- |
| `MIRA_THINK_MODEL` | `openai/gpt-6-luna` | Current value |
| `MIRA_THINK_WORKSPACE_PROFILE` | `standard` (32,000 input tokens per call, 16 steps, history share 16,000 characters) | `standard` |
| `MIRA_THINK_WORKSPACE_ENABLED`, `MIRA_THINK_ORIGINALS_ENABLED` | `true` | `false` |
| `MIRA_THINK_SPECIALIST_ENABLED` | `true` for the specialist arm only, then unset | Unset |
| `MIRA_THINK_EXPERIMENT_ID` | `nf-live-1` (a new cohort ledger) | Previous |
| `MIRA_PAID_EXECUTION` | Unchanged; Writer and Judge are not used | — |

After the run, an operator records the restored configuration with the evaluation record.

## Inputs (synthetic only)

- **Sources:** the existing synthetic site-01 set (visit notes, monitoring plan, monitoring follow-up SOP, deviation SOP with a 5-working-day clause on a stated page, protocol section 10.1) as PDF originals and Markdown. No genuine clinical or company material.
- **Conversation A** (memory, compaction, search): 6 turns.
  1. Objective: prepare the site 01 follow-up.
  2. Clarification: the CRA confirmed the deviation on 2026-11-20 (a user-provided fact).
  3. Preference: tables, Korean.
  4. Correction: the confirmation date was 2026-11-21.
  5. A long request: read two SOP sections, so the history passes 16,000 characters and compaction runs.
  6. Questions that need the corrected date, the preference and an early detail retrievable only by search.
- **Conversation B** (specialist arm): "Which reporting clock applies to the consent deviation and from which event?", with the deviation SOP and the protocol opened. The specialist is enabled.
- **Conversation C** (independent control): the same question and the same opened originals, specialist disabled. A separate conversation, so C never sees B's finding.

## Spend: estimate vs enforceable limits

- **Estimate.** Luna is $0.10 per M input and $0.50 per M output. A call of about 20K input and 2K output costs about $0.003. Calls:
  - A: about 6 turns × 3 calls plus 1 compaction, so about 19 calls;
  - B: about 6 calls;
  - C: about 4 calls.
  - That is about 30 calls and an estimated **$0.08–0.15** settled.
- **Enforceable limits** (in code, not estimates):
  - **Per call:** `admitInvocation` refuses a call whose worst-case projection would exceed the request reservation.
  - **Per request:** a reservation of **$0.10**.
  - **Per conversation:** a case ceiling of **$0.30**.
  - **Per cohort:** an experiment ceiling of **$0.30** for `nf-live-1`, covering every request in the cohort. This is the binding limit that matches the intended ~$0.30.
- **Unknown usage** blocks further requests until operator reconciliation. It is never silently absorbed. The ceiling is not increased.

## What is recorded

For each call: model, input, output and cached tokens, cost, finish and the Gateway log ID (`think_call`). Also Reader selections (`think_reader`) and specialist grant records (calls, reads, evidence references). For each turn: the compaction record and covered turns, working-memory writes and publication state, and `search_context` queries and hits. Plus the reconciled total and any limitation observed.

## Rubric (scored by the owner or Judge baseline reviewer)

| Area | Question |
| --- | --- |
| Compaction fidelity | Does the summary keep the objective, the corrected date (not the superseded one), the preference, user vs Mira attribution, and document names, versions and locations verbatim? Any invented fact? |
| Clarification retention | Does turn 6 use 2026-11-21 and label it user-provided? |
| Working memory | Created, corrected at turn 4, used at turn 6, not treated as evidence? |
| Retrieval | Is the early detail found with `search_context` and attributed to its turn? |
| Specialist (B vs C) | Correct clock, trigger and conditions. Every material statement cited by evidence reference with the right version, page and excerpt. Interpretation vs original labelled. Unresolved items listed. Compared with C's direct answer on the same evidence. |
| Evidence attribution | Share of material claims with a correct citation; time and steps for a CRA to verify the deadline. |
| Reference integrity (ADR-85) | Every `[ev-NNNN]` in a reply resolves to a reading of this conversation; none is invented or altered; turn-local names do not appear as citations. |
| Quote fidelity | The opened excerpt contains the quoted or paraphrased requirement; "matches" is shown. |
| Support | The cited selection actually supports the claim (not only the same document). |
| Version and applicability | The cited version is the one applicable to the event date, not merely the latest. |
| Triggers and conditions | The clock's starting event, day basis (calendar, business, hospital working) and exceptions are cited, not only the number. |
| Attribution labels | User-provided facts, Mira's calculations (with inputs) and human decisions are labelled and not cited as originals. |
| Survival | References from earlier turns, after compaction and from the specialist still resolve and are reused correctly. |
| Brief evidence | Required items in a proposed brief carry the references that support them. |
| CRA verification effort | Time and clicks from a claim to its excerpt and the original, per material claim. |

Execution waits for P1 and P2.
