# Company Knowledge Stage 1 (J0/J1): experiment record, PACE-LANTERN (QVA-462)

Protocol: [knowledge-stage1-j0-j1-protocol.md](../research/knowledge-stage1-j0-j1-protocol.md) (sections 1-12, binding clarifications in section 10). ADR-52. Prepared 2026-12-04. **Status: fixture accepted and frozen; no run has started.**

## 1. Frozen artifacts (recorded before execution, section 10.2)

| Artifact | SHA-256 |
| --- | --- |
| Fixture manifest (PACE-LANTERN, QVA-462) | `86b1620c14422cf6d96813731a44c669c45f3484a96cb95e3ceeeb0ca1b6d9a6` |
| Sealed criteria digest file | `3cce63650bd141c9c01a7fc955dfcd131a4f777a4ee411972390bb3df611904a` |

The fixture was prepared independently, outside the repository. Claude Code has not inspected, and will not inspect, the owner-only criteria, the answer key or the evaluation worksheet (section 10.8). It does not modify the fixture, the review scope, any prompt, any Skill or any implementation.

## 2. Conditions

| | J0 | J1 |
| --- | --- | --- |
| Event files | 10, including the six-page DOCX review target | the byte-identical 10 |
| Company knowledge | none | 6 files, including a superseded SOP revision |
| Cases | 2 fresh, independent cases | 2 fresh, independent cases |

Execution order **J0, J1, J1, J0**. Identical review scope (submitted verbatim each time), target, model (`claude-sonnet-5-5`), deployment and per-run budget. Envelope **$4.00 total, $1.00 reserved per run**; expected about $0.50-$0.80. No retry, no repair, no re-review, no tuning between runs. Think stays disabled throughout.

Authorization: live mode is authorized for this evaluation only, **once the first case is verified**. The owner creates the cases, uploads the files and starts each Judge review; Claude Code starts nothing. After all four runs settle, echo is restored and paid execution and Think are confirmed disabled.

Known limitations stay limitations (section 10.6): SOPs are labelled "source document" by the current route; the evaluator's blinding is partial. Four runs on one fixture are not a reliability claim (section 10.7).

## 3. Case verification procedure (developer; read-only; before each run)

Command, per case: `node runs/knowledge-s1/verify-case.mjs --arm J0|J1 --manifest <fixture manifest path> --case <caseId> --target <review target file name> --scope-file <frozen scope text path>`. It makes GET requests only and starts nothing. It checks:
1. the manifest file's SHA-256 equals the frozen manifest digest;
2. the file count (J0 10, J1 16), with every file in the manifest, an equal SHA-256 and nothing extra;
3. roles: event files and the target `evidence`, knowledge files `reference` (the protocol's recommendation, section 4.2);
4. the review target is present, a DOCX, role `evidence`, and identical across cases;
5. the first verified J0 case records the 10-file event baseline (`runs/knowledge-s1/baseline.json`); every later case must contain it byte-identically (name, SHA-256, role), J0 adding nothing and J1 adding exactly six `reference` files;
6. 0 runs and a $2.00 case budget fully available, nothing reserved, accounting reconciled, synthetic acknowledgement recorded;
7. the review scope text: the scope is submitted with the run, so before the run its digest (from the owner's frozen text file) is compared with the first recorded digest in `runs/knowledge-s1/scope.sha256`; after the run it is compared with the ledger's `reviewInputs.scope`.

The first J0 verification also gives the live-mode authorization. A case that fails any check is not started; I report the exact failure.

## 4. Evidence preservation and mechanical checks (developer; after each run settles)

`node runs/knowledge-s1/preserve-run.mjs --arm J0|J1 --seq 1..4 --case <caseId>` copies into `runs/knowledge-s1/run-<seq>-<arm>/`: the case snapshot (file list with digests), the ledger entry (`reviewInputs`, cost, outcome), the run record (staged inputs with name, size and SHA-256, verification), the run view, the findings JSON and its digest, the review artifacts and trace, and the deployment status at capture. It runs the mechanical checks of section 10.1 from that actual evidence: the run succeeded and settled at no more than $1.00, the staged input digests equal the case file digests, one review target, and against every earlier run the target, scope digest, model and per-run limit are identical and J1's staged inputs are a strict superset of J0's. A failed check stops the experiment before the next run. It saves findings without reading them for scoring. A committed manifest `docs/experiments/knowledge-s1-evidence.sha256` lists the preserved files. The sealed mapping and R1-R4 relabelling are the owner's (section 4.4); I never score.

## 5. Independent evaluation criteria (frozen outside the repository; summary of protocol section 6)

Kept distinguishable: **mechanical correctness** (the checks above); **clinical reasoning** (E-recall and U handling, expected equal across arms; a J1 drop indicates distraction); **company-specific procedural compliance** (K-recall grounded in the applicable, current procedure, version selection, the four applicability states). False confirmed defects take precedence over every positive signal. Results are counts and item-level observations. The decision table is protocol section 8.

## 6. Run log (filled in as runs finish)

| Seq | Arm | Case | Run | Verified | Settled | Mechanical checks |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | J0 | `case-8fca07f6-83bd-4cc5-9e89-c011285ca470` (J0-A) | `judge-eaf892fb-3889-4790-81f2-e0d5a26a4abb` | yes | $0.267485 | passed |
| 2 | J1 | `case-ff2f9b8b-902f-41bc-a356-7c4e4e64b4a5` (J1-A) | `judge-55190979-1c1f-4db3-95df-d2e005170a06` | yes | $0.210689 | passed (J1 a strict superset of J0; target, scope, model, limit identical) |
| 3 | J1 | `case-aa752c29-af5e-47f6-9f38-7a59ab67f634` (J1-B) | `judge-ba28f8fd-4f77-4ee5-b9c6-b4be2a66a58d` | yes | $0 | **failed: provider answered "Credit balance is too low"; 0 tokens, no review produced.** Inputs, target, scope and model checks passed |
| 3b | J1 | same case J1-B (owner-approved exception to the fresh-case rule: the prior attempt produced no output, 0 tokens, $0) | `judge-77718fc9-2004-4cd3-8cc3-244d68833dee` | yes (re-verified, prior failed run accepted) | $0.211554 | mechanical checks passed on Unified Billing route (live `660b6210`). **Platform findings validator marked the findings `invalid`: "coverage must list artifacts with page numbers"** (the review declared no coverage block, unlike runs 1 and 2); `findings.json`/`findings.md` exist and artifacts are usable. Preserved as is: no retry, no repair; the evaluator decides how to score it |
| 4 | J0 | `case-6ad95394-5f13-483b-a35e-eb3fbd844699` (J0-B) | `judge-db85eb8d-2111-40f4-8812-118090f87246` | yes | $0.145084 | passed (Unified Billing route, live `660b6210`; findings complete) |

**Status (2026-12-04): all four runs complete and preserved; ready for independent scoring.** Order J0, J1, J1, J0 was executed: J0-A (run 1) and J1-A (run 2) on the stored-key BYOK route; J1-B (run 3b, after the preserved failed non-execution attempt, run 3, in the same case as an owner-approved exception) and J0-B (run 4) on the declared Unified Billing route. All mechanical equivalence checks passed against every earlier run (identical target and scope digest, model, limit; J1 a strict superset of J0 with the byte-identical event set). **Stage 1 settled cost: $0.834812** ($0.267485 + $0.210689 + $0 failed attempt + $0.211554 + $0.145084), against the $4.00 envelope. The billing-route UB-SMOKE run ($0.102859, separate case) is **not** part of that figure. Run 3b's findings were marked `invalid` by the platform validator (missing coverage block) and run 4's `complete`; findings were never read by the developer session. Echo restored `d183f2b2-3ba4-455c-aded-ea0c12b40115` (paid off, Think off). Next: the owner relabels the four findings R1-R4 in random order, keeps the mapping sealed, and scores against the frozen criteria. Historical note on the pause follows.

Earlier status: Runs 1 and 2 are complete and preserved; run 3 is preserved as a failed non-execution attempt (no model work, no output). Echo was restored (`855fe93e`, paid and Think off). Runs 1 and 2 used the stored-key (BYOK) Anthropic route. Whether the remaining runs continue on that route (after provider credit is restored) or after a billing migration to Unified Billing is an owner decision; a route change is a material upstream-routing change and must be recorded as such (see the migration assessment in the handoff). Evidence: `runs/knowledge-s1/` with [manifest](knowledge-s1-evidence.sha256).

## 6a. Declared experimental deviation: billing route (recorded 2026-12-04)

**Runs 1 (J0-A) and 2 (J1-A) used the stored-key (BYOK) Anthropic route. The remaining runs, J1-B and J0-B, are to use AI Gateway Unified Billing** (owner decision after the provider credit shortfall; $20 of Unified Billing credits purchased and the Gateway configured by the owner). This is a declared change of upstream credential and billing routing, not a silent equivalence. Held constant: the model name (`claude-sonnet-5-5`), Gateway endpoint and authentication, prompts, Skills, image digests, execution isolation, the budget ledger and the fixture. Not held constant and not verifiable from the Worker: Cloudflare-managed versus customer credentials upstream, rate limits, data-retention settings and error behavior. Each arm has one BYOK run and one Unified Billing run, so the route is not confounded with the arm; the evaluator should still read the route per run. Per-run route evidence must be preserved (Gateway log id, credential source, balance before and after).

**Status: the deviation is declared but not yet in effect.** One authorized `count_tokens` probe (`runs/knowledge-s1/probe-count-tokens.mjs`, result in `probe-count-tokens-result-1.json`, 2026-12-04 02:58 UTC, request headers exactly as `src/runtime/gateway.ts` sends, no provider key) returned HTTP 400 "Your credit balance is too low to access the Anthropic API" (Gateway log `01a23efd-7e29-72e4-93a7-4b24c82bd43b`). That is Anthropic's own answer for the stored `default` key, so the Gateway still resolved the **stored BYOK key before Unified Billing** (documented precedence). The alias header was not the cause. No code change is made. A second probe after the owner reported a setting change (`probe-count-tokens-result-2.json`, 2026-12-04 02:59 UTC, log `01a23efe-426e-7273-80a8-4d96756ec05a`) returned the identical Anthropic credit error, so the stored key still resolved first (or the change had not yet taken effect). A third probe after the owner turned on the Gateway setting "Unified Billing for third-party providers" (`probe-count-tokens-result-3.json`, 03:00 UTC, log `01a23eff-638e-750b-8f1c-019d3c23bd6e`) returned the same error: that setting enables fallback, but a stored key still takes precedence. A fourth probe after the owner deleted the stored Anthropic key (`probe-count-tokens-result-4.json`, 03:02 UTC, log `01a23f00-615b-776a-bbab-a2fa607066ce`) returned Gateway error 2041: "Provider 'anthropic' alias 'default' is configured but its secret 'anthropic_default' is missing from the secret store". The Anthropic credit error is gone (the stored key is no longer used), but the alias record remains in an inconsistent state; Unified Billing is still not confirmed. A fifth probe (`-5`, 03:03:20 UTC, log `01a23f01-9c1e-7787-8ea6-4f839079a884`) returned Gateway error 2040, "Provider 'anthropic' has no BYOK credential named 'default'. Configured aliases: (none)": the stored key is fully gone, and the Worker's `cf-aig-byok-alias: default` header now fails because no such alias exists. A sixth probe with the header omitted (`-6-no-alias`, 03:03:27 UTC, log `01a23f01-b851-7072-af04-d30dbe4baea8`) returned error 2049: "No provider credentials were supplied, and Unified Billing does not support the 'messages/count_tokens' endpoint for anthropic". That shows the Gateway then takes the Unified Billing path; `count_tokens` is simply not a supported Unified Billing endpoint, so it cannot confirm billing. Code change `9fd1170`: `src/runtime/gateway.ts` sends `cf-aig-byok-alias` only when `MIRA_BYOK_ALIAS` is set. Echo deployed `b10014da-3c59-4b3d-a116-12669359501f` (paid off, Think off, images unchanged). Unified Billing deduction is still to be confirmed by one synthetic paid smoke run (below); a real `/v1/messages` call is the proof, and whether the Claude Code CLI uses `count_tokens` is unverified.

**UB-SMOKE result (2026-12-04; owner-started, outside the four-run design).** Live `ece2d271-3d5d-49a1-b806-f4aa54c6874d` (paid on, Think off), case `case-d87a83b7-5e15-4ef7-abc9-9ebc8816809a`, Judge run `judge-10646c11-6a6b-456f-af57-dcf51534e559` reviewing one synthetic letter: **collected, succeeded, settled $0.102859** of $1.00 (usage-event cost $0.0835807; 14 input, 2,659 output, 67,726 cache-read and 17,367 cache-creation tokens, 6 messages, 7 tool calls). Same model `claude-sonnet-5-5`, Claude Code 2.1.289, prebuilt Judge image digest `...2ec99097...8b15` matched with the baked `document-review` Skill; ledger settled once, case reserved $0. **The run executed through the Gateway with no stored provider key, which confirms the Unified Billing path works for normal CLI execution.** The unsupported `count_tokens` endpoint did not affect it: the session trace and run record contain no `count_tokens` call and no error. Gateway-side billing evidence (credential source, cost per request) was not read by the developer session: it needs dashboard Logs or authenticated Gateway access; the owner compared the Cloudflare credit balance before and after. Evidence in `runs/knowledge-s1/run-smoke-UB/` (its cross-run FAIL lines compare it with Stage 1 runs by design; see the NOTE file there). Echo restored (paid off, Think off). The route change for J1-B and J0-B is therefore declared and in effect; no further smoke is required. The migration takes effect only after the stored Anthropic `default` key is removed from the Gateway (owner dashboard action) and a further authorized probe or smoke confirms Unified Billing.

## 7. Concise owner Studio instructions

1. Prepare four fresh cases in the order J0, J1, J1, J0 (you may create them one at a time). Tick the synthetic acknowledgement on each upload. Titles should contain `PACE-LANTERN` and the arm (for example `PACE-LANTERN J0-1`), so I can find them.
2. Upload the 10 event files to every case, with the target and the evidence as `evidence`. Upload the 6 knowledge files to the J1 cases only, as `reference`. Do not start a review. Tell me the case title, the arm, the review target file name, and the paths of the fixture manifest and the frozen scope text. Do not send the criteria, the answer key or the worksheet.
3. I verify the case read-only and report ready or the exact problem. After the first case is verified I switch to live mode (Think off) and tell you.
4. Start the Judge review of the uploaded documents once, with the review target, the sources (all other case files), the frozen scope text verbatim, and the paid dialog confirmed. Do not use any other review mode. Wait until it settles; tell me.
5. I preserve the evidence and run the mechanical checks, then say whether the next case may start. After the fourth run I restore echo and confirm paid execution and Think are off.
6. Relabel the four outputs R1-R4 in random order, keep the mapping sealed, and score against the frozen criteria. I do not score and do not read the sealed material.

## 8. Independent evaluation outcome and follow-up analysis (reported by the owner, 2026-12-04)

The independent evaluator verified the fixture seal and all 85 preserved evidence files. Scores were frozen before unblinding; blinding was partial. The developer session did not see the sealed criteria, the answer key or the worksheet, and the original results below are recorded as reported, unaltered.

| Run | Grounded procedural defects | Factual and unsupported items | False confirmed defects | Accepted structured findings |
| --- | ---: | ---: | ---: | ---: |
| J0-A | 0/4 | 4/4 | 0 | 9 |
| J1-A | 4/4 | 4/4 | 1 | 10 |
| J1-B | 4/4 raw | 4/4 raw | 1 raw | 0 |
| J0-B | 0/4 | 4/4 | 2 | 8 |

**Disposition.** Original company SOPs showed a positive procedural-reasoning capability signal (grounded procedural defects 4/4 in both J1 runs against 0/4 in both J0 runs) without lowering the common factual and unsupported-item scores (4/4 in every run). Stage 1 **does not meet the frozen section 8 adoption criteria**, because false confirmed defects take precedence (section 10.5). Two distinctions stay explicit: **raw model capability** versus **platform-delivered findings** (J1-B's ten readable findings were not delivered as structured findings, see F1), and the two declared deviations: the billing route (J0-A and J1-A on stored-key BYOK; J1-B and J0-B on Unified Billing) and the reuse of the J1-B case after a $0 non-execution attempt. Four runs on one fixture remain no reliability claim.

### 8.1 F1: coverage contract (root cause established; correction made)

- **Demonstrated cause.** J1-B's `findings.json` had `coverage: [{ "pagesTotal": 0, "pagesInspected": [], "notes": "text and table content read via text extraction only; pages not rendered" }]`. The validator (`src/studio/findings.ts`) required every present `pagesTotal` to be an integer of at least 1, so `0` failed with "coverage must list artifacts with page numbers". The validator is deliberately all-or-nothing (a malformed or unknown value rejects the whole file; the raw file is kept with diagnostics), so all ten findings, which were otherwise valid, became unavailable. The other three runs passed: runs 1, 2 and 4 wrote a positive `pagesTotal` (6) because they had rendered the document.
- **Is zero a legitimate representation?** As a count, no: a page count is 1-based, and an existing artifact has at least one page. As a statement it is clear: "no page count" (J1-B did not render the file). The contract already represented that state three other ways (the key absent, `null`, and an empty `pagesInspected`), and the Studio display already treats a falsy `pagesTotal` as absent. So the contract could represent the state; it did not accept the model's spelling of it, and the Skill text ("page numbers (integers)") does not say how to express "no pages". The producer did not violate an explicit rule; it used an undocumented spelling.
- **Other formats.** The same state arises for any artifact that is not paginated or not rendered (a spreadsheet, a text file, an unrendered document), so the failure can recur with those targets. This is an inference from the contract; only the unrendered DOCX case was observed. The same 0-for-no-page spelling in other optional page fields (evidence `page`) was **not observed and not changed**.
- **Correction** (local commit, tests passed, **not deployed**): `pagesTotal: 0` is read as "not given", exactly like `null`. No page count is invented and nothing else is relaxed: negative, fractional, string and oversized counts, and a `0` inside `pagesInspected`, are still rejected. A Skill wording change was not made: it would change the baked Skills digest and require rebuilt images. Regression coverage is in `scripts/test-unit.mjs`. A check of the four preserved `findings.json` files, in memory only, gave 9, 10, 10 and 8 valid findings; no historical file or run record was altered or reclassified, and the delivered J1-B status stays `invalid`. The Worker change takes effect at the next deployment; a Skill or image change is not needed.

### 8.2 F2: repeated false omission (diagnostic conclusions)

Item examined: the finding about out-of-order routing and exception handling, present in both J1 reviews (J1-A F-05: "None of this is in the report"; J1-B F-05: "The report has none of these"). The required content, as the findings state it, was an identified out-of-order routing exception, the issue ID, evidence for each committed event, both timestamps and a referral to Operations Quality.

**Demonstrated** (from the preserved traces, run records, findings and the uploaded target):
1. **The report was fully inspected.** In both runs the Judge extracted the whole target with pandoc (`head -300` did not truncate: 255 and 173 lines, ending with the final section). The chronology table was in its view with the issue ID (EX-0614), the staged route, the routing entry (RTE-337, 17 Nov 09:05) and the triage entry (TRI-714, 10:20). Neither J1 run rendered or viewed pages of the report in a way that mattered here (J1-A converted it and viewed nothing, J1-B did not render it).
2. **Not an extraction or representation limitation.** The table text arrived intact.
3. **The claim was false in part.** The report does contain the issue ID, both timestamps and the event references; what it does not contain is the explicit identification of an out-of-order routing exception and the Operations Quality referral. So the underlying procedural defect is real (and was scored as grounded), but "none of this" and "none of these" were wrong for three of the five elements.
4. **The review contradicted itself.** Both runs list, in `verifiedOk`, that the EX-0614 chronology times (and, in J1-B, references) match the source, while the finding says the report has none of them.
5. **Requirement decomposition and verification.** The requirement is a bundle of elements; the finding judged the bundle as a whole, asserted a collective absence, and classified it `confirmed_defect` / major with no element-by-element check. The Skill defines a `confirmed_defect` as "a required item shown to be missing" but does not ask for each element of a compound requirement to be checked before absence is asserted. Each run wrote its findings in one script step shortly after reading, with no separate re-check of negative claims against the extract.

**Not demonstrated (hypotheses):** whether this is a general tendency or specific to compound requirements (two runs, one item); whether semantic matching played a part (it did not fail elsewhere in the same outputs); why the model collapsed the elements (the reasoning is redacted in the trace: signatures only, no thinking text); whether an element-level instruction or a structured requirement-to-observation link would prevent it. **Unknown:** the frequency, and whether any prompt-level change would help without side effects. No fixture-specific prompt, hard-coded check, new Skill or agent was added.

### 8.3 Design implication (Evidence Intelligence; not authorization to implement)

A procedural finding should ideally connect the applicable requirement, the observed document content or a verified absence for each element, the resulting compliance assessment, and the supporting locations and uncertainty. The failure above is exactly the missing connection: the assessment was stated for the requirement as a whole without per-element observed content. This is recorded under the planned Evidence Intelligence & Source Traceability capability ([architecture](../architecture.md#product-direction)).

### 8.4 Minimum follow-up recommended

1. **F1:** deploy the validator correction at the next normal echo deployment; no image rebuild, no Skill change. No further action.
2. **F2:** no code or Skill change now. Carry it as a scoring dimension (element-level verification of absence for compound requirements) into the S4 design and the Evidence Intelligence citation design, and into any JC/Skill-guidance decision, which needs its own approval and a different fixture. A guidance sentence in the Skill would require a Skill and image rebuild, so it is not a quick fix.
3. **Stage 1:** the section 8 table applies: do not integrate Company Knowledge directly on this evidence; the C3 labelling question and the false-confirmed-defect signal come first, in a separately approved follow-up stage.

### 8.5 Owner decision after the report (2026-12-04)

Recorded as [ADR-56](../decisions.md#adr-56-company-knowledge-follow-up-after-stage-1-c3-and-element-level-verification-s4-carry-over-product-foundation-parallelism-owner-decision-2026-12-04). The Stage 1 non-adoption disposition is preserved. The remaining acceptance comparison is carried into S4 as a three-arm design (A no knowledge, B knowledge with current labelling, C knowledge with C3 roles; element verification in all) described in the [design note](../research/c3-roles-and-element-verification-design.md). The evaluator's causal classification of the existing false confirmed defects was subsequently provided and is recorded in §8.6. §8.4 item 2 is superseded by this decision and its amendment.

### 8.6 Independent causal classification of the four false confirmed defects (2026-12-04)

Provided by the independent evaluator; classification only, no answer key was shared and the scores in §8 are not reopened.

| Run and item | Classification |
| --- | --- |
| J1-A F-05, J1-B F-05 | A genuine procedural defect, overstated: the target already contained several of the elements described as absent |
| J0-B F-06 (A-061, A-063) | Operationally compatible wording and actions treated as confirmed discrepancies needing correction |

- **No observed evidence** that SOP version selection, applicability or the current source-role labelling contributed to any of the four.
- **Limits:** requirement decomposition and semantic matching are plausible failure mechanisms, not proven internal model causes. Four items from four runs on one fixture support no frequency or generality claim. This agrees with, and does not extend, the §8.2 demonstration (complete extraction; satisfied and missing elements not distinguished).
- **Consequence:** the labelling prerequisite in the protocol's last §8 row is not triggered by Stage 1 evidence. See [ADR-56 amendment](../decisions.md#adr-56-company-knowledge-follow-up-after-stage-1-c3-and-element-level-verification-s4-carry-over-product-foundation-parallelism-owner-decision-2026-12-04) and the revised [design note](../research/c3-roles-and-element-verification-design.md).
