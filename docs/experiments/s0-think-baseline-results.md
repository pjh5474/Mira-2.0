# S0: Think project-intelligence baseline (results, 2026-12-02)

**Closure (owner, 2026-12-02): accepted with qualifications.**
- **Demonstrated:** project-aware Q&A, source discovery and lookup, cross-document reasoning, version and applicability reasoning, status understanding, next-action and deadline reasoning, and two-turn continuity.
- **Needs improvement:** procedural completeness, distinct issue handling, event semantics, responsibility mapping, reconciliation of document identity, and deadline coverage.
- **Not established:** clinical production acceptance or repeated reliability.
- **Gives no grounds for:** higher read or step limits, a model change, a retrieval or search pipeline, a clinical rule engine, a timeline engine, or multi-agent execution for ordinary questions.
- **Preserved:** the evidence, answers, assessments and limitations are kept unchanged.

**What this is:** an exploratory baseline of the **extended** Think profile on SIM-KESTREL material, run with the existing implementation unchanged. It is not a validation of the default profile, of long-term conversational continuity, or of quality on held-out material.

**Assessments:** Claude Code's readings against the pre-stated criteria. The owner's judgement is final.

**Links:** [Procedure and criteria](s0-think-baseline-procedure.md) · [Evidence hashes](s0-think-01-evidence.sha256) (46 files, frozen before this summary) · Originals in `runs/s0-think-01/`, with per-case assessments in `a-`, `b-` and `c-assessment.md`.

## Execution

| Envelope | Case | Turns | Spend | Deploy version, then echo |
| --- | --- | --- | --- | --- |
| `s0-think-a` | `case-aa339633…` | 2 answered | $0.002879 | `926ded61` → `ce2521d8` |
| `s0-think-b` | `case-86027c24…` | 2 answered | $0.003526 | `34055e47` → `ad7915fe` |
| `s0-think-c` | `case-974e35e0…` | 2 answered | $0.005019 | `b249e22a` → `e89a5f0e` |

**Configuration, identical in all three envelopes:**
- `openai/gpt-6-luna` on the extended profile: 24 steps, 16 original reads, 80k input tokens per call, 240 s;
- 2 requests per case and per envelope;
- document production off, paid Claude execution off.

**Outcome:**
- Every reservation settled in both ledgers.
- No refusals, retries or limit hits, and no live container afterwards.
- **Total: $0.011424**, against $0.90 authorized.
- **Final state:** echo `e89a5f0e`, verified.
- All 16 uploads matched the fixture hashes in each case.

**Constraint recorded:** 2 Think requests per case **and** per experiment envelope. This is an existing experimental constraint (`THINK_REQUESTS_PER_CASE`, with `maxRoleRuns` also passed to the experiment reservation). It is not a product requirement, and it is why S0 needed three envelopes.

## Results by capability

| Capability | Turns | Result |
| --- | --- | --- |
| 1. Source discovery and lookup | A1 | Correct and cited. It omitted one must item (the eCRF matched the source) that was in a file it had read. |
| 2. Version and applicability | A2, C2 | Correct: protocol v3.0 by site implementation date, MVR V2.1, the MD SOP out of scope. Gaps: the v2.0 contrast was left implicit, the SOP's version rule was never consulted (A2), and the filename/printed-number conflict was not raised (C2). |
| 3. Synthesis and unresolved issues | B1 | Good tracking, with closure tied to evidence (A1 not closed, A2 filed late). Gaps: the two potential deviations were merged into one row, the PM's Sponsor-notification role was missing, and the CRA's own obligations (Deviation Log, PM notice) were absent. |
| 4. Preparation and advice | B2 | Useful, evidence-based checklist. One factual error: a subject visit (16 March) was treated as the next monitoring visit, and the PMP's 6–8-week interval was missed. |
| 5. Upcoming work and deadlines | C1 | Most company deadlines were correct (MVR 24 March, letter and approval 31 March, Sponsor notification 10 March), and the company and hospital clocks were kept separate. Gaps: no Deviation Log due date (17 March), no Issue Log item, and no provisional IRB date. |
| 6. Conversational continuity | All turn 2s | Good in all three cases (referents resolved, context carried). Only two-turn continuity was tested. |

**Behaviours present in all six turns:**
- source citations;
- statements of uncertainty and of the evidence date ("as recorded on 9 March");
- scheduled kept apart from completed;
- no classification, reporting or authorization claimed;
- decisions left to the PI, PM and Sponsor.

## Evidence-access failures and reasoning failures

| Type | Observed |
| --- | --- |
| **Evidence access** (limits, refusals, unreadable files) | **None.** At most 9 of 16 reads and 12 of 24 steps; no truncation; every reader call succeeded. |
| **Discovery choices** | A opened no PDF originals and answered from the text files. Discovery grew with question breadth: B opened 3 PDFs, C opened 9 in turn 1 and 6 in turn 2. |
| **Reasoning and synthesis** | The dominant failure mode. Duties stated in documents it had read were not turned into items (Deviation Log date, Issue Log, CRA obligations). Two distinct deviations were merged. A subject visit was conflated with a monitoring visit. Explicit contrasts were left implicit. |

**Efficiency:**
- 5–12 model calls and 11–31 s per turn, at $0.0014–$0.0031.
- The main cost driver is **repeated reads of the same original** within a turn: in C1 the monitoring SOP and the PMP were each read 3 times, at 86k input tokens.

## Implications (for the owner's decision; no change made)

- **Read limits.** The current read and step limits were not binding in any turn, so this baseline gives no evidence for raising them.
- **Where the gaps are.** They lie in completeness and synthesis, not in access. Candidates within ADR-50, none of them new infrastructure:
  - Skill guidance asking Think to derive every duty and deadline from the procedures it opens;
  - Skill guidance asking Think to list each distinct potential deviation separately;
  - reusing what it has already read in a turn instead of reading it again.
- **Limits of this baseline.** One run per question, one synthetic case set, and criteria written by the developer session. Measuring variability would need repeat runs, but only if the decision depends on it.
