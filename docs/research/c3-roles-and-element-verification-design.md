# Design note: C3 task-scoped source roles and element-level requirement verification

Status: **design only** (owner direction 2026-12-04). It authorizes no implementation, Skill or image change, evaluation run, deployment or paid call. Stage 1's non-adoption disposition and all historical evidence are unchanged. It informs the existing Evidence Intelligence design ([architecture](../architecture.md)) and is not a fixture-specific prompt patch. Origin: [Stage 1 record §8](../experiments/knowledge-stage1-record.md), [protocol §2 and §8](knowledge-stage1-j0-j1-protocol.md), ADR-52 §3, ADR-56.

## 1. C3: a source's semantic role within the current task

**Problem.** Today every staged source is labelled "source document" (`api.ts:465`), so a controlled procedure and a visit record look alike to the reviewer. The ledger's case role (`reference` or `evidence`) is a storage fact, not a task meaning.

**Principle.** A role belongs to the pair (source, task), not to the document. The same SOP is a normative requirement in a report review and could be event evidence in an audit of SOP handling. No document carries one immutable role across workflows.

**Roles (initial vocabulary, to be confirmed):**

| Role in this task | Meaning for the reviewer |
| --- | --- |
| `target` | the artifact under review (exists today as "artifact under review") |
| `requirement` | normative: states what must be done, included or true (procedure, template, plan section, rule) |
| `evidence` | establishes what actually happened (visit notes, logs, correspondence, data exports) |
| `source` | unspecified: today's behaviour, and the default |

**Shape (for later authorization).**
- An optional per-source `taskRole` on the review request, chosen by the user in the request, never inferred by the model. Absent means `source`, so existing requests behave as today.
- Recorded in `reviewInputs.sources[]` beside the existing case role, listed in `BRIEF.md`, and shown in Studio's recorded-inputs view.
- It conveys meaning only. **Applicability** (effective dates, superseded revisions, study or site scope) is not decided by C3: it stays with the model's reading for now and with the planned Canonical Document Registry and Interactive Task Resolution later. Stage 1 showed the model chose the current revision from the document text, but that is a single fixture.
- What the model may say changes: a finding against a `requirement` cites the requirement element and the observed content; one against `evidence` cites it as what happened.

## 2. Element-level requirement verification

**Capability.** Evidence-based assessment: applicable requirement → individual requirement elements → observed content or verified absence → element-level assessment → overall finding. It is reusable across clinical document review (reports, letters, checklists, plan conformance), not specific to any fixture.

**When it applies.** A finding that rests on a compound requirement (two or more independently checkable elements) or that asserts an omission or absence. It is **not required** where the existing finding contract is enough (a date mismatch, an unsupported statement, a single contradicted fact).

**Element status (four values):**

| Status | Requires |
| --- | --- |
| `satisfied` | observed content with location (and a short exact quote when text) |
| `missing` | a `searched` statement naming what was inspected (for example "whole document text and tables") and that nothing matches |
| `not_applicable` | the reason, tied to the requirement's own condition |
| `unclear` | what prevented a decision; includes anything not fully inspected |

**Rule: insufficient inspection is never verified absence.** If the reviewer did not inspect the relevant portion (for example no render, or partial read), the element is `unclear`, not `missing`.

**Shape (optional field on a finding, for later authorization):** `requirementCheck: { requirement: {file, location, quote}, elements: [{ element, status, observed?, searched?, reason? }] }`.
- Mechanical checks only: required fields per status; at least one `missing` element for an omission-kind `confirmed_defect`; an omission finding whose elements are all `satisfied` or `unclear` is inconsistent. The server cannot verify the truth of an assessment, which remains the model's judgment (consistent with ADR-52 §1 on closure).
- The overall finding's problem text cites the `missing` elements and does not restate satisfied ones as missing; satisfied elements are listed, not hidden.
- Studio shows the elements as a small table under the finding.

**Evidence Intelligence link.** The same record is the substrate for claim-level citations: `satisfied` is observed content, `missing` is verified absence (an ADR-53 epistemic state), `unclear` is unverified or not inspected.

**What is not demonstrated.** That this reduces false omissions: the model's internal cause is unknown (Stage 1 record §8.2). It is a structured place to make the distinction, evaluated in S4 (section 3), not an assumed fix. Whether a Skill sentence is also needed is decided after S4 results, because any Skill change needs an image rebuild.

## 3. S4 comparison design (Company Knowledge acceptance carried into S4)

No separate Stage 1b milestone unless the protocol makes it unavoidable (section 3.3).

**Arms** (identical event evidence and scope text; element verification on in all three):

| Arm | Company knowledge | Source labelling |
| --- | --- | --- |
| A | none | n/a |
| B | present | current (`source`) |
| C | present | C3 task roles |

**Replicates.** At least two runs per arm, each in a fresh case, on a fresh held-out fixture (PACE-LANTERN is unblinded). Six Judge runs, about $0.12-0.21 each at observed cost; the budget is set at predeclaration.

**3.1 Decision rule (to be frozen before execution):**
1. **Direct Company Knowledge access** is accepted only for a knowledge arm that meets Stage 1 §8 row 1 against arm A: K-recall higher in every pairwise comparison, E-recall not lower, and false confirmed defects not higher in either run. False positives take precedence (§10.5).
2. **C3** is adopted if arm C meets that test and is no worse than B on false confirmed defects and grounding. If B passes and C is not better, C3 is deferred. If C is worse than B on false confirmed defects, C3 is not adopted.
3. If neither knowledge arm passes, no adoption; the other §8 rows (JC, J2 or stop) apply.
4. All §10 owner clarifications carry over: equivalence verified from runtime evidence, frozen fixture and sealed criteria digests, grounding scored, U class separate, no reliability claim. The independent evaluator scores, and the false-confirmed-defect causes are classified.
5. Scoring adds one element-level dimension: for compound requirements, whether satisfied and missing elements were separated correctly.

**3.2 What the design does and does not establish.**
- A versus B reproduces Stage 1's J0 versus J1 under a common element layer. It satisfies the adoption test for the product configuration, which includes element verification. **Named deviation:** the baseline is no longer Stage 1's bare J0; this does not retroactively change Stage 1.
- B versus C is the re-run of J1 after addressing labelling that §8's last row asks for.
- The individual effect of element verification is **not isolated** (no arm without it). The decision does not depend on it: its effect is common to all arms and cancels in the A, B and C comparisons. Whether it reduces false omissions is observed descriptively only, and a cross-fixture comparison with Stage 1 is not valid.
- C3 and element verification are separate changes in separate implementation steps, but only C3 is varied between arms, so the C3 effect is attributable.

**3.3 When a separate confirmation would be unavoidable:** only if S4's held-out fixture cannot carry K, E, T and U items with frozen criteria, or the S4 predeclaration cannot keep the §10 conditions. Then a minimal Stage 1b with the same arms is the fallback.

## 4. Prerequisites and open questions (owner)

- Implementation (a small `taskRole` field and the optional `requirementCheck`, behind configuration, plus one image rebuild if the Skill text changes) needs separate authorization, as do the S4 predeclaration and paid runs.
- Open: should an invalid optional `requirementCheck` invalidate only that finding's block, or the whole file as today? The F1 case argues for isolating optional blocks, but the all-or-nothing validator is deliberate and is not changed here.
- Open: should an `unclear` element on a `confirmed_defect` automatically downgrade it to a verification request?
- Open: where in Studio the user picks a task role.
