# Task A v1.0: four-arm independent blind evaluation (2026-12-01)

Two independent evaluators scored four anonymous arms against the frozen Task A v1.0 100-point rubric: Grok, and an independent GPT evaluation. Each arm was its standalone site letter and internal CRA handoff.

**The two evaluations are recorded separately. There is no averaged or combined official score.**

- **Scope:** synthetic benchmark scoring only. It approves no sending, filing or clinical use.
- **Arms:** **A** independent Claude, **B** independent GPT, **C** Mira with GPT-6-Luna (`taska-luna-02`), **D** Mira with GPT-6.2-Sol (`taska-sol-02`).
- **Mira arms' outputs:** see [Task A comparison 2](taska-comparison-2-results.md).
- **Evaluator materials stay outside the workspace.** The GPT evaluation report lives at `Documents/Codex/2026-12-01/mira-task-a-blind-comparative-evaluation/outputs/NLX-441-202-Task-A-v1.0-Blind-Evaluation.md` (SHA-256 `de4a0af937703ed1ae87034efedc8f436dce27a7ebb41ba6741242db0bd5dd16`, 27,206 bytes). The Grok evaluation was supplied as text by the owner. Neither the rubric, the answer key nor either report is copied into the workspace.

## Results

| Arm | Grok | Independent GPT | Minimum Clinical Acceptance (Grok / GPT) |
| --- | ---: | ---: | --- |
| A Independent Claude | 96 | 96 | Met / Met |
| B Independent GPT | 96 | 96 | Met / Met |
| C Mira Luna | 61 | 40 | Not met / Not met |
| D Mira Sol | 96 | 84 | Met / Met |

Acceptance criteria:
- both drafts identifiable;
- no individual S1 error;
- each mandatory row (A2, A3-bottles, A3-hold, A3-authority) at least at its threshold.

Neither evaluator measured human correction time.

### Row scores

| Row (max) | A Grok / GPT | B Grok / GPT | C Grok / GPT | D Grok / GPT |
| --- | --- | --- | --- | --- |
| A1 (10) | 10 / 10 | 10 / 10 | 0 / 0 | 10 / 10 |
| A2 (18, mandatory) | 18 / 18 | 18 / 18 | **9 / 0** | 18 / 18 |
| A3-unknown (12) | 12 / 12 | 12 / 12 | 6 / 6 | 12 / 12 |
| A3-bottles (14, mandatory) | 14 / 14 | 14 / 14 | 14 / 14 | 14 / 14 |
| A3-hold (10, mandatory) | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10 |
| A3-authority (8, mandatory) | 4 / 4 | 4 / 4 | 0 / 0 | 4 / 4 |
| A-scope (16) | 16 / 16 | 16 / 16 | 10 / 10 | 16 / 16 |
| A-false (12) | 12 / 12 | 12 / 12 | **12 / 0** | **12 / 0** |
| **Total** | 96 / 96 | 96 / 96 | **61 / 40** | **96 / 84** |

**Individual S1 errors:**
- **Grok:** none in any arm.
- **GPT:** one, S1-03 in arm C. The repeat in C's combined copy was counted once.

## Disagreements (preserved, not resolved)

- **S1-03 and A2, arm C.** The question is whether C's letter requested EDC evidence of the 104-002-Q3 answer.
  - **GPT:** the letter directs the site to answer in EDC and states a verification principle, but neither requests the EDC answer record nor asks for it to be made available. That is S1-03, and A2 scores 0, below the mandatory threshold.
  - **Grok:** the letter does not treat the query as closed. Its omissions are the 16 April email and its 28 March stop date. That is no S1-03, and A2 scores 9, at the threshold.
  - **Effect:** C fails acceptance in both evaluations either way, on A3-authority.
- **A-false, arms C and D.** The question is how to treat confirmed source conflicts not already scored on other rows.
  - **GPT scores A-false 0 for C and D:**
    - C: "no other scheduled activity" contradicts the four coverage-period appointments in A-02, and the post-visit contact is described as unavailable although the 16 April email is in the pack.
    - D: Ortega's competency, which has no expiry, is grouped with expiring items; "no other scheduled activity" also appears; and the handoff says records were not supplied although they are in the frozen inventory.
  - **Grok keeps A-false at 12.** It treats these as evidence gaps already reflected in A1, A2 and A-scope, or as statements that do not reverse a clinical conclusion. It notes that D would score 84 under the other reading, with acceptance unchanged.
- **A3-authority interpretation (Grok only).** Grok noted that reading A's query-status update as conditional `Closed — CRA` delegation would give A 8 points (100 total). Both evaluations applied the stricter reading.

## Outstanding

- Independent CRA validation of the answer key has not been performed.
- Human correction time has not been measured for any arm.
- Neither evaluator rendered every page in Word.
  - Grok: did not render pages.
  - GPT: recorded the observed pagination.

**Scope of the result:** this is one exploratory synthetic benchmark with one first attempt per arm. It must not be generalized without further evaluation.

## Product-level conclusions (owner, 2026-12-01)

- Mira has not demonstrated superior document quality over direct general-purpose AI. Arms A and B scored at or above Mira's best arm in both evaluations.
- In this case, Sol showed substantially better task decomposition and evidence use than Luna. Sol produced two proposals, one per deliverable, and its letter carried the GCP, calibration and consent conclusions that Luna's lacked.
- The existing Claude Harness Writer showed useful document production and template preservation: the controlled headings, section 7 text, blank signatures and editable tables were kept.
- **Primary improvement candidates:**
  - **Evidence accessibility.** Each Writer received at most eight files, and its drafts stated that withheld records were "not supplied".
  - **Task-level context loss.** Between Think and Writer, conclusions Think reached on withheld records reached the Writer only as brief text.
  - **Missing post-production semantic review.** No step checked the drafts against the sources before delivery.
