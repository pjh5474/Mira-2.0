# Design note: C3 task-scoped source roles and the general review method

Status: design approved and **minimum implementation done locally** (owner authorization 2026-12-04; section 9). Not deployed; images not rebuilt. It authorizes no implementation, Skill or image change, evaluation run, deployment or paid call. Stage 1's non-adoption disposition, scores and evidence are unchanged. It informs the existing Evidence Intelligence design ([architecture](../architecture.md)) and is not a fixture-specific prompt patch. Origin: [Stage 1 record §8](../experiments/knowledge-stage1-record.md), [protocol §2 and §8](knowledge-stage1-j0-j1-protocol.md), ADR-52 §3, ADR-56.

## 0. What the evidence says, and what it does not

The independent evaluator classified all four false confirmed defects ([record §8.6](../experiments/knowledge-stage1-record.md)):
- **J1-A F-05 and J1-B F-05:** a genuine procedural defect, overstated: several elements described as absent were already in the target.
- **J0-B F-06 (A-061 and A-063):** operationally compatible wording and actions treated as confirmed discrepancies needing correction.
- **No observed evidence** that SOP version selection, applicability or the current source-role labelling contributed to any of the four.
- Requirement decomposition and semantic matching are plausible mechanisms, **not proven internal causes**.

Consequences for this design: (1) C3 is kept as an architectural improvement for clarity of source meaning, **not as a demonstrated remedy**; (2) the review-method work targets two general weaknesses, requirement-level verification and semantic and operational assessment, and its effect is a hypothesis to be measured in S4.

## 1. C3: a source's semantic role within the current task

**Problem.** Every staged source is labelled "source document" today (`api.ts:465`), so a controlled procedure and a visit record look alike. The ledger's case role (`reference` or `evidence`) is a storage fact, not a task meaning.

**Principle.** A role belongs to the pair (source, task), not to the document. The same SOP is a normative requirement in a report review and could be event evidence in an audit of SOP handling.

| Role in this task | Meaning for the reviewer |
| --- | --- |
| `target` | the artifact under review (exists today as "artifact under review") |
| `requirement` | normative: what must be done, included or true (procedure, template, plan section) |
| `evidence` | establishes what happened (notes, logs, correspondence, exports) |
| `source` | unspecified: today's behaviour and the default |

Applicability (effective dates, superseded revisions, study or site scope) is **not** decided by C3; it stays with the model's reading now and with the planned registry and Interactive Task Resolution later.

## 2. General review method (two weaknesses)

**2.1 Requirement-level verification.**
- Split a compound requirement into independently verifiable elements.
- Give each element one of four statuses: `satisfied` (observed content with location), `missing` (what was inspected, and that nothing matches), `not_applicable` (the reason, tied to the requirement's own condition), `unclear` (what prevented a decision).
- Reconcile the elements with the final finding: the finding cites only the missing elements and does not restate satisfied ones as absent.
- **Insufficient coverage is never verified absence.** Anything not fully inspected is `unclear`.

**2.2 Semantic and operational assessment.**
- Compare substantive meaning, not wording.
- Recognize the relation between an objective and the steps used to achieve it.
- Keep **planned action, execution, supporting evidence and completion** distinct.
- Do not classify compatible wording or compatible operational steps as a `confirmed_defect` without a material contradiction. The existing kinds already provide the lower tiers (`risk`, `verification_request`, `editorial_suggestion`), so no new category is needed.

**2.3 Where each lives (smallest necessary contract).**
- **Guidance:** one short section in the existing `document-review` Skill covers 2.1 and 2.2. No new Skill, agent, rule engine or schema for semantic assessment.
- **Structured contract:** one optional field on a finding, `elements: [{ element, status, note }]`, used only where a finding rests on a compound requirement or asserts an omission. `note` carries the location or short quote, the search coverage for `missing`, or the reason. Mechanical checks only: a bounded list, status in the four values, a non-empty element, a `note` for every status, and, **if `elements` is present**, a `confirmed_defect` needs at least one `missing` element. Whether an assessment is true remains the model's judgment (ADR-52 §1).
- **C3:** an optional per-source `taskRole` on the review request, chosen by the user, absent meaning `source`; recorded in `reviewInputs.sources[]`, listed in `BRIEF.md`.
- Simple findings keep today's contract. Nothing else is added.

## 3. Minimum implementation scope (for later authorization)

1. The guidance section in the existing `document-review` Skill. This changes the baked Skills digest, so images are rebuilt as in ADR-55. The Skill text is the one place the method lives; confirm after S4 whether it suffices.
2. The optional `elements` field in `src/studio/findings.ts` (type, validation, carried through) and its display in Studio's findings view; focused unit tests.
3. The optional `taskRole` on the Judge request, recorded in the ledger and the brief, and used in the Judge instruction wording; default unchanged.
4. Echo-mode verification, then S4 as the paid evaluation. No other code.

## 4. Compatibility with existing findings and revision workflows

- **Existing findings.** The validator builds each finding from known fields only; unknown keys are dropped, so `elements` must be added explicitly or it would be silently stripped. Files without it validate as today (v1 and v2 compatible). Because the validator is all-or-nothing, an invalid `elements` block would invalidate the file, the same exposure F1 showed. Whether optional blocks should be isolated is an open owner question; it is not changed here.
- **Revision workflows.** `selected-findings.json` (`mira.selected-findings/2`) carries owner-selected findings to the reviser. A finding with `elements` can tell the reviser to add only the missing elements; this is a benefit to verify at implementation, since the pass-through of the new field is not yet confirmed. Closure statuses and affected locations are unaffected. The findings digest changes only for new files.
- **`taskRole`.** Optional and recorded; requests without it behave as today.

## 5. Evidence Traceability implications

- Element statuses map to ADR-53 epistemic states: `satisfied` is observed content, `missing` is verified absence (with its search coverage), `unclear` is unverified or not inspected.
- Each element's `note` location and quote is the claim-level citation the planned Evidence Inspector would link; the finding is then traceable as requirement, elements, observed content or verified absence, assessment, overall finding.
- This is design groundwork. It builds no Evidence Inspector, registry or citation UI.

## 6. S4 comparison (final proposal)

**Arms (two replicates each, fresh independently prepared fixture, frozen criteria):**

| Arm | Review method | Company knowledge | Source roles |
| --- | --- | --- | --- |
| S4-J0 | improved (section 2) | none | n/a |
| S4-J1 | identical | present | C3 task roles |

**Does the protocol require a direct old-versus-new labelling comparison? No.**
- §8 row 1 compares J1 with J0 and adopts direct Company Knowledge access, then proceeds to "the C3 role decision". The C3 decision follows adoption; it is not a precondition.
- The only row that routes through labelling is the last: J1 has more false confirmed defects than J0, **"especially from SOP text or version confusion"**, then "address the C3 labelling first, then re-run J1". The evaluator found no such cause in Stage 1, so that remedy is not triggered by Stage 1 evidence.
- Therefore the three-arm design is not required and is replaced by two arms. It remains a **conditional** follow-up: if S4 shows more false confirmed defects in J1 than J0 and the evaluator's classification implicates SOP text, version or labelling, row 5 applies as written.

**Decision rule.** The frozen Stage 1 §8 row 1 and §10 conditions are unchanged: K-recall higher in every J1-versus-J0 pairwise comparison; E-recall not lower; false confirmed defects not higher in either J1 run; false positives take precedence; grounding scored; U class separate; equivalence verified from runtime evidence; no reliability claim. The evaluator classifies the cause of each false confirmed defect again.

**Named deviations (owner acknowledgement at predeclaration; nothing silently reinterpreted):**
1. The method is improved in **both** arms, so S4-J0 is not Stage 1's bare J0.
2. Protocol §2 defines J1 as differing from J0 "only by the knowledge set". Here J1 differs by the knowledge set **and its task-role labelling**. The predeclaration states the contrast as "knowledge set with its roles".

**What S4 does and does not establish.** It evaluates the intended integrated product configuration. It does **not** isolate the causal effect of C3 or of the review method, and a cross-fixture comparison with Stage 1 is not valid. A passing result adopts direct access in this configuration; it does not show C3 helped.

**New general failure classes in the fresh S4 fixture** (authored by the independent evaluator; no PACE-LANTERN content):
- **Omission verification:** a compound requirement with some elements present and some missing, and a requirement whose elements appear in different parts of the target.
- **Semantic equivalence:** differently worded but operationally compatible statements or actions, including a stated objective and the steps toward it, and planned versus executed versus evidenced versus completed actions.

Scoring adds, per class, whether the review separated satisfied from missing elements and avoided a confirmed defect without material contradiction.

## 7. Product Foundation dependencies

None on the unresolved experimental results for design work. Remaining conditions: product features and connectors are not prerequisites for S4 (ADR-53 §7); building starts only when development reaches them, with authorization (ADR-54); a workspace-first UX still depends on the target entity model being clarified on paper first; unaccepted Company Knowledge behaviour is excluded and designs treat knowledge access as a placeholder; any findings display in the workspace treats `elements` and `taskRole` as optional until S4 reports.

## 8. Open questions (owner)

- Should an invalid optional `elements` block invalidate only that finding's block, or the whole file as today?
- Should a `confirmed_defect` with an `unclear` element be downgraded to a verification request automatically?
- Where in Studio does the user pick a task role?

## 9. Owner resolutions and implementation record (2026-12-04)

**Resolutions (owner).**
1. **Invalid `elements`:** isolating one invalid finding would need a new partial-validation state through the findings view, the decision and revision gates and Studio, so it is a validator redesign. The existing fail-closed behaviour is kept: an invalid block invalidates the file, the raw output is preserved with diagnostics, and no approval or revision can use it. Finding-level isolation is recorded as a Product Foundation improvement ([limitations](../limitations.md)).
2. **`unclear` elements:** never downgrade a finding automatically. A `confirmed_defect` stated through `elements` needs at least one `missing` element (structural check); the validator never rewrites `kind`; unclear parts go to the existing verification-request mechanism by the reviewer's own choice. A `missing` status alone is not a finding of noncompliance.
3. **Task-role selection:** a per-source selector in Studio's Judge source-selection area, before the review starts, for this request only.

**Implemented (local, not deployed; images not rebuilt):**
- `src/studio/findings.ts`: `ELEMENT_STATUSES`, optional `elements` on a finding (1-30 entries of element, status, note; null means not given), the confirmed-defect structural check, carried into `approvedChanges` of `selected-findings.json`; the rule that elements are context only is added to the selection document only when an approved change carries elements, so every other selection document is byte-identical. `checkTaskRoles` and `TASK_ROLE_LABELS` (`requirement`, `evidence`; absent or `source` means the default). `uploadReviewKey` includes roles only when set.
- `src/studio/api.ts`: `taskRoles` on the uploaded-document Judge request; refused for a target, an unselected file, a template, an unknown role or a run review. The staged role label (`BRIEF.md`) and the recorded `reviewInputs.sources[].taskRole` carry the role; the stored case file is untouched. One instruction sentence about roles is added only when a role is set, so a request without roles has byte-identical instructions.
- `src/studio/ledger-core.ts`: optional `taskRole` on a recorded source.
- `src/studio/app.js.txt`: the role column in the review form (enabled only for a selected non-template source); any selection, role or scope change withdraws a shown paid confirmation; the confirm resends the exact request that was shown, and the confirmation lists the roles. Recorded inputs show the roles. Findings show elements labelled as the Judge's assessment, not a verified citation.
- `skills/tasks/document-review/SKILL.md`: task roles in Inputs; a general section on requirements with several parts and on meaning over wording; `elements` in the deliverable contract; `pagesTotal` omitted for unpaginated artifacts (F1).

**Compatibility verified (focused tests):** existing findings without `elements` validate as before; a selection document without elements is unchanged; elements reach `selected-findings.json` and the authorization stays the approved locations; a review without roles keeps its instructions, staged roles and duplicate key; existing client approval-boundary tests 1-10 unchanged.

**Image rebuild requirement:** the Writer image carries every task Skill and the Judge image carries the Judge Skills, so both Skills digests change (writer `7b9f1cfc…`, judge `81a22b51…`; the reader image is unaffected). One consolidated rebuild of **both** agent images, then `MIRA_AGENT_IMAGE_SKILLS` and the image map in `wrangler.jsonc`, then one deploy with the container rollout ([development guide](../development.md#prebuilt-agent-images-owner-decision-2026-12-03-default-off)). Until then a deployment of this code with the old images refuses container runs (digest mismatch, fail-closed).

**S4 deviations recorded before execution:** see section 6 (method improved in both arms; J1 differs by the knowledge set with its task roles). The comparison evaluates the integrated configuration and does not isolate C3 or the method. Stage 1's non-adoption disposition is unchanged.
