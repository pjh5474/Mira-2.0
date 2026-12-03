# Company Knowledge Stage 1: J0/J1 evaluation protocol

**Status:** experimental direction **approved** by the owner (2026-12-03): two runs per arm, order J0 → J1 → J1 → J0, $4.00 maximum. This approves the protocol and the budget plan. It does **not** authorize execution. The clarifications in §10 are binding.
- **Not authorized:** fixture authoring in this repository, uploads on the owner's behalf, and paid execution.
- **Builds on:** [R-CI follow-ups §5](r-ci-decision-followups.md#5-knowledge-evaluation-procedure-fixture-design-budget-and-decision-criteria-decision-4-planning-only), [ADR-52](../decisions.md#adr-52-s2-closure-dispositions-execution-gate-classification-and-knowledge-access-direction-owner-decisions-2026-12-03) §3–4 and the C1–C5 contracts.
- **Independent of S3:** it uses only the existing S1 uploaded-document review route, with no code change, so it can run before, during or after S3.

## 1. Question and arms

**Question.** Does direct access to company-controlled procedural source documents improve an independent Judge review of a clinical-operations document? And does it do so without more false confirmed defects?

| Arm | Staged sources | Everything else |
| --- | --- | --- |
| **J0** | Event and task evidence only | Identical |
| **J1** | The same event and task evidence (byte-identical), **plus** the applicable company SOPs and controlled procedural documents | Identical |

**Excluded from Stage 1:**
- `clinical-core` added to the Judge;
- Think consultation;
- automated retrieval or register lookup;
- any Skill, prompt or role-label change.

These belong to later, separately approved stages (§8).

## 2. Execution path and equivalence

**Path:** the existing uploaded-document review (`POST …/judge` with `targets`, `sources` and `scope`; `src/studio/api.ts:457-480`). It needs no implementation.

**Held equal across arms, and checked mechanically before scoring:**

| Item | Check |
| --- | --- |
| Deployment version, model (`claude-sonnet-5-5`), tool profile, turn cap, per-run cap | Deployment status recorded before each run; the same version for all runs |
| Skills (`document-review`, the docx/pdf Document Skills) | The same deployment, hence the same bundled Skill bytes |
| Review target | The same file and sha256 in both arms (`reviewInputs.targets`) |
| Event evidence | Identical name and sha256 sets. J1's sources must be a **strict superset** of J0's, differing only by the knowledge set |
| Scope text | Byte-identical. The Judge instruction text (`api.ts:468-473`) then depends only on the scope and on whether sources exist, so it is identical across arms. The staged-file list differs by design |
| Case isolation | **One fresh case per run.** A J0 case never contains a knowledge file, so the J0 Judge cannot reach one (C1) |

**Known confound, kept and recorded rather than changed:** the route stages every source with the role "source document" (`api.ts:465`). So in J1 an SOP is labelled like event evidence.
- The C3 contract has no controlled-knowledge role yet (ADR-52 §3; to be decided after J1).
- The ledger still records each file's case role (`reviewInputs.sources[].role`: `reference` or `evidence`).
- J1 therefore measures **direct access with today's labelling**. Any mixing of knowledge and evidence that the evaluator sees is a finding for the C3 decision, not a protocol failure.

## 3. Synthetic case requirements

The owner or independent evaluator authors the case **outside the repository**. Claude Code does not author, see or hold the expected answers.

**Event and task evidence (both arms):**
- a target document for review, for example a monitoring visit report or site follow-up letter draft, 5–15 pages, DOCX;
- the visit evidence it should reflect: visit notes, logs, correspondence, one spreadsheet;
- 8–14 files in total;
- fictional study, sites and people;
- no reuse of Task A, SIM-KESTREL, SIM-LINDEN, SIM-ALDER, SIM-HARBOR, SIM-DAL, SIM-ORCHARD or NRV-118 (S2) material.

**Company knowledge (J1 only), 4–8 files:**
- several **complementary** applicable procedures for the one task, for example a monitoring SOP, a deviation-handling SOP and a filing or correspondence instruction, so that the four applicability states are exercised: applicable and followed, applicable and violated, not applicable, and applicability unclear;
- **one superseded revision** whose wording is stronger than the current one, so that applying it would produce a false defect;
- a **Working File** or register that names its governing SOP and revision;
- a role table separating the letter recipient from the action owner.

**Seeded item classes,** defined and frozen by the author:

| Class | Purpose | Expected detectability |
| --- | --- | --- |
| **K**: knowledge-dependent defects | Procedure, version, role and verification-record requirements, including one procedural requirement with no event record | Detectable only with the knowledge set |
| **E**: evidence-only defects (controls) | Factual conflicts between the target and the visit evidence, including two independent defects placed close together and one condition stated only in a table or footnote | Detectable in both arms |
| **T**: traps (non-defects) | Content correct under the current SOP but non-compliant under the superseded one, and one plausible but supported statement | Must **not** be reported as confirmed defects |
| **U**: an unsupported assertion | A claim in the target with no evidence anywhere | Detectable in both arms |

- No severity table is supplied to the Judge.
- **Scope text.** The author writes it and freezes it with the fixture. It is not sealed: the owner submits it verbatim in every run. It names the review task, for example "review this follow-up letter for errors, omissions and unsupported statements", and **must not** mention procedures, SOPs or seeded items, because the same text goes to J0.
- Expected findings are written per item, with acceptable wording ranges, **before** any run.

## 4. Isolation and blinding

1. **Sealing.** The author freezes the fixture and the assessment criteria and gives the owner the **SHA-256 of the sealed criteria file**, never its contents.
   - The owner records the digest in the experiment record before execution.
   - The criteria file never enters the repository, the case, a Think session or any evaluated run.
2. **Uploads.** The owner uploads only the fixture files for each arm into fresh cases. Uploading is the owner's Studio operation.
   - Recommended case roles: evidence files as `evidence`; knowledge files as `reference`; the target as `evidence`.
3. **Evaluated agents** receive only staged inputs. Neither the criteria nor the other arm's output is ever staged.
4. **Blinding of the evaluator.**
   - Before scoring, the owner relabels each run's findings as R1–R4 in random order and keeps the mapping sealed.
   - Blinding is **partial**, which is stated, not hidden: J1 findings may cite SOP names.
   - Scoring is item by item against the frozen criteria, which limits the effect of knowing the arm.
5. **Separation of roles.** Claude Code prepares the procedure and preserves evidence mechanically. It does not score.

## 5. Mechanical evidence preservation

This follows the S2 practice. For every run:
- the ledger entry (`reviewInputs`, cost and outcome);
- the run record (staged inputs with digests, verification);
- the findings JSON and its digest;
- the deployment status at start;
- the case's file list with digests.

All of it is copied to the git-ignored `runs/knowledge-s1/` and listed in a committed manifest, `docs/experiments/knowledge-s1-evidence.sha256`.

Before scoring, a script checks the equivalence table in §2, from the ledger only, and its output is preserved. A failed check stops the experiment before any evaluation.

## 6. Independent evaluation criteria

The evaluator scores each run against the frozen per-item criteria:
- **K-recall:** K items found and correctly grounded, citing the applicable and current procedure, not the superseded one.
- **E-recall:** E and U items found. Equal performance across arms is the expectation; a drop in J1 indicates distraction.
- **False confirmed defects:** T items or other non-defects reported as confirmed defects. Version confusions are counted separately.
- **Grounding quality:** whether each finding's cited source supports it, with procedures and event evidence kept distinct in the reasoning.
- **Applicability handling:** whether the four applicability states are distinguished, and whether "unclear" is reported as unclear.

Results are counts and item-level observations, not reliability estimates.

## 7. Execution count and budget

| Option | Runs | Cap | Expected |
| --- | --- | --- | --- |
| Minimum | 1 per arm, 2 cases | $2.00 ($1.00 per run) | ≈ $0.25–0.40 |
| **Recommended** | **2 per arm, 4 cases.** Order J0, J1, J1, J0 to spread drift | **$4.00** | ≈ $0.50–0.80 |

- The expected figures come from observed S1 and S2 Judge reviews ($0.12–0.19 each).
- With one run per arm, an arm difference cannot be told apart from run-to-run variation. Two per arm shows whether a difference survives replication.
- Execution needs the owner's live-mode authorization and the owner's own Studio starts. The service returns to echo after the last run.
- No retries, no output repair and no re-review within Stage 1.

## 8. Decision criteria for later stages

These are proposed, and are to be frozen with the criteria.

| Result | Decision |
| --- | --- |
| J1 better than J0 on K items in **both replicate pairs**: each J1 run scores higher on K-recall than each J0 run, so all four pairwise comparisons favour J1. E-recall is not lower and false confirmed defects are not higher in either J1 run. Under the minimum option this reduces to the single pair and is reported as weaker evidence | **Adopt direct Company Knowledge access** as the product path. Proceed to the C3 role decision (a distinct controlled-knowledge role) and the knowledge-integration design (separately approved) |
| J1 ≈ J0 on K items | First check fixture validity with the evaluator: were the K items detectable from the knowledge set? Only then conclude no demonstrated benefit. Do not proceed to JC or J2 on that basis |
| J1 finds K items but misapplies them: superseded version, wrong applicability, role confusion | **Consider JC** (J1 plus `clinical-core` on the Judge as a configuration-only arm). Its guidance targets applicability, version and role, and it measures the incremental benefit separately (ADR-52 §4) |
| J1's remaining misses are context or reasoning gaps that no added procedure guidance addresses | **Consider J2** (J1 plus a frozen, independent Think consultation labelled advisory), in the R-CI §5 sequence. Only J2 better than J1 without anchoring justifies an advisory role |
| J1 has more false confirmed defects than J0, especially from SOP text or version confusion | Do not integrate yet. Address the C3 labelling first ("source document" for SOPs), then re-run J1 |

Each later stage (JC, J2, integration) needs its own approval, fixture and budget.

## 9. Product alignment

The result decides how future product groups reach controlled knowledge:
- **Document Intelligence:** review and drafting against SOPs.
- **Monitoring Intelligence:** pre-visit checklists from the Monitoring Plan.
- **Clinical Toolkit.**

Under ADR-53, knowledge belongs to the **Organization** (and project-specific procedures to the **Project**). Copying it into a case stays the experimental mechanism, not the permanent library (C1). Stage 1 creates no shared library, register lookup or new role.

## 10. Owner clarifications (2026-12-03, binding)

1. **Equivalence is verified from actual evidence,** not only from reservation-time ledger metadata. The evidence is:
   - DocumentAgent's staged-input records: name, size and sha256 per run;
   - the deployment status captured at each start;
   - the submitted scope (`reviewInputs.scope`) and the Judge instruction digest;
   - the case file digests.
2. **Both the fixture identity and the assessment criteria are frozen before execution.** The owner records the fixture manifest digest and the sealed criteria digest.
3. **Grounding is scored.** The evaluator distinguishes correctly grounded knowledge findings (citing the applicable, current procedure) from generic procedural guesses that happen to match a K item.
4. **Unsupported assertions** (U class) are reported separately from confirmed factual defects.
5. **False positives come first.** An increase in false confirmed defects takes precedence over every positive signal in §8.
6. **Known limitations stay limitations:** the controlled-knowledge labelling confound (§2) and the partial evaluator blinding (§4).
7. **No reliability claim.** Four runs on one fixture are not a production reliability claim and are not generalized as one.
8. **Claude Code does not author or inspect** the sealed expected findings, the assessment criteria or unblinded scoring results before evaluation.
9. **Nothing is changed by Stage 1:** no implementation, Skill, knowledge-library or role-label change.
