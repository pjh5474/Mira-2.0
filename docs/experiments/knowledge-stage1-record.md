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
| 4 | J0 | - | - | - | - | not started |

**Status (2026-12-04): experiment paused after run 3.** Runs 1 and 2 are complete and preserved; run 3 is preserved as a failed non-execution attempt (no model work, no output). Echo was restored (`855fe93e`, paid and Think off). Runs 1 and 2 used the stored-key (BYOK) Anthropic route. Whether the remaining runs continue on that route (after provider credit is restored) or after a billing migration to Unified Billing is an owner decision; a route change is a material upstream-routing change and must be recorded as such (see the migration assessment in the handoff). Evidence: `runs/knowledge-s1/` with [manifest](knowledge-s1-evidence.sha256).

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
