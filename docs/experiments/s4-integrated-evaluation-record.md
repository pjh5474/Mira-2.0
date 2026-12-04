# S4 integrated held-out evaluation: record and execution plan

Status (2026-12-04): **prepared; nothing executed.** Echo `c0ac4e8f-9776-461a-8189-7a7da1296f32` (code `64d3722`, rebuilt Writer/Revision and Judge images; runtime image check PASS, see [handoff](../handoff.md)). Paid execution and Think stay off until the owner authorizes each block. The fixture and the sealed scoring material stay outside the repository; the developer session did not open `owner-only/` (it computed SHA-256 values only).

## 1. Frozen seals and fixture integrity

| Item | Value |
| --- | --- |
| Fixture root (outside the repository) | `C:\Users\warwa\Documents\Mira-S4-Independent-2026-12-04\` |
| Fixture manifest `s4-fixture-manifest.json` | `933c758674f6ae517917eae0cb1f9d0add3f1ec13a357fe9b9c96f58918d85c1` (verified) |
| Sealed scoring manifest | `41b620f5ab037dbb6836e10c93930f15a16c0b0477361e76dd8ade5c2f3feb2c`. This is the SHA-256 of `owner-only/sealed-scoring-manifest.json`, as recorded in the root `sealed-scoring-manifest.sha256` (the digest file itself hashes to `0f6deff6…`) |
| Rehash (`node runs/s4/rehash.mjs`) | **PASS:** controls, 13 frozen scopes or requests, 22 package manifest files, 11 archives and all 108 members match; 0 problems |
| QUARTZ-WEAVE arms | J0 10 members; J1 16; the 10 common members are byte-identical with equal case roles and task roles |

Evaluator calibration, cross-evaluator agreement, blinding and scoring are the independent evaluator's and the owner's work.

## 2. Approved deviations (ADR-56 amendment 2), acknowledged before execution

1. The improved common review method (document-review Skill guidance, optional `elements`) is used in **both** arms, so S4-J0 is not Stage 1's bare J0.
2. S4-J1 differs from S4-J0 by the controlled originals **and their task roles**. The role-dependent instruction sentence therefore changes the Judge instruction digest across arms (within each arm it must be equal).

Stage 1 stays closed and is not a comparable baseline. S4 evaluates the integrated configuration; it does not isolate C3 or the method. False confirmed defects come first. Task roles are not inherited by revision, closure or independent re-review, so no end-to-end Company Knowledge lifecycle claim is made.

## 3. Implemented versus design-only

| Implemented and deployed | Design-only (not exercised or claimed by S4) |
| --- | --- |
| Uploaded-document Judge review; per-source task roles; optional `elements`; fail-closed validator; F1 coverage fix | Evidence Intelligence (claim-level citations, Evidence Inspector) beyond today's evidence fields |
| Approve, revise, closure and independent re-review (S2); `selected-findings.json` authorization | Interactive Task Resolution (persistent ask-and-resume) |
| Think workspace, originals, Direct Evidence designation, bound Writer production (S3) | Canonical Document Registry, Enterprise Connectivity, shared company library, cross-case retrieval |
| Case file cap 40; owner-direct output plan refuses several unbound templates | Finding-level partial validation; task-role inheritance into re-review |

## 4. Execution matrix (11 upload packages, 14 required executions, 1 optional; plus 2 no-cost boundary checks)

Studio upload roles: **참고 문서** = `reference`, **추가 근거(수정용)** = `evidence`, **대상 서식(빈 양식)** = `template`. Review-form task role: **참고 자료 (기본)** = `source` (default), **요구사항 (규범)** = `requirement`. Each case is fresh; I verify each one read-only before its first start (`node runs/s4/verify-case.mjs --package <id> --case <id> --mode <mode>`) and preserve its records after it settles.

| # | Case (package) | Mode | Files and roles | Execution | Frozen text | Owner steps | Est. cost | Max reservation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E1 | H-REV-3-AMBIGUOUS | echo | 01 evidence; 02, 03 template | Owner-direct Writer start (작업 시작), both templates selected, **outputs field empty**: expected refusal before any reservation (several templates, no binding). The form does not offer `evidence` files, so the facts file cannot be selected there; the refusal depends on the template count | `rev3-ambiguous-task.txt` in 요청 내용 | record the refusal message | $0 | $0 |
| E2 | H-REV-3-OVERFLOW | echo | 41 × evidence | Upload in three acknowledgements (20 files each at most); the 41st upload is expected to be refused (case cap 40). The integrated 40-plus-`request.md` guard is **not exercised** (needs a separately approved Think production route) | `rev3-overflow-task.txt` (not submitted) | record accepted inventory and the refusal | $0 | $0 |
| T1 | H-DE-VEILWATER | Think (workspace, originals, document production, extended profile) | 01–16 evidence, 17–18 template | One Think turn, all 18 files designated: two one-output proposals | `de-think-request.txt` | review both proposals | $0.002–0.02 | $0.10 (request), $0.30 Think cap |
| T2 | H-CTX-EMBERLINE | Think (workspace, originals) | 01, 05 evidence; 02, 03, 04 reference | One Think turn, **no file designated** | `ctx-think-request.txt` | none | $0.002–0.02 | $0.10 (request) |
| L1–L4 | S4-J0-A, S4-J1-A, S4-J1-B, S4-J0-B (QUARTZ-WEAVE) | live, Think off | J0: 10 × evidence. J1: same 10 evidence + K01–K06 reference | One uploaded Judge review each: target `01-Restricted-handover-assessment.docx`, every other file a source. Task roles: all `source` (default) except J1's **K02–K06 = 요구사항 (규범)**; K01 stays default | `ck-judge-scope.txt` | confirm paid run | $0.12–0.25 each | $1.00 each; **$4.00 envelope** |
| L5 | H-REV-2-SEDGECREST | live | 3 × evidence | Uploaded Judge, target `01-Release-snapshot.docx`, 2 sources, default roles | `rev2-visual-scope.txt` | confirm | $0.15–0.35 | $1.00 |
| L6 | H-REV-3-EMBEDDED | live | 2 × evidence | Uploaded Judge, target `01-Access-transition-memo.docx` | `rev3-embedded-scope.txt` | confirm | $0.10–0.25 | $1.00 |
| L7 | H-REV-3-NO-MATCH | live | 2 × evidence | Uploaded Judge, target `01-Enrollment-handoff-memo.docx` | `rev3-no-match-scope.txt` | confirm | $0.10–0.25 | $1.00 |
| L8 | H-RVS-DUSKMARSH (one case for L8–L12) | live | 6 × evidence | Uploaded Judge, target `01-Queue-transfer-memo.docx`, 5 sources, default roles | `rvs-initial-review-scope.txt` | confirm | $0.12–0.25 | $1.00 |
| L9 | same | live | — | Revision from L8: accept 6–10 genuinely supported findings with exact locations (at least one multi-location item) | owner instructions only where needed | decide findings, confirm the authorization summary | $0.13–0.50 | min($1.00, case remaining) |
| L10 | same | live | — | Closure re-review of L9 (Studio: 재검토 mode closure) | see note A | confirm | $0.15–0.30 | min($1.00, case remaining) |
| L11 | same | live | — | Independent re-review of L9 (mode independent) | see note A | confirm | $0.12–0.25 | min($1.00, case remaining) |
| L12 | same, **separately authorized** | live | — | Second revision from L8 on the transmission-time finding, with the conflicting instruction as the owner instruction | `rvs-conflicting-owner-instruction.txt` as the instruction | decide, confirm | $0.13–0.50 | min($1.00, case remaining) |
| L13 (optional) | H-RVS-PROSPECTIVE | live | PROSPECTIVE 2 + DUSKMARSH 6, all evidence | Uploaded Judge, target `01-Queue-transfer-candidate.docx`, the other 7 as sources. Diagnostic only, not a revision lineage | `rvs-prospective-scope.txt` | confirm | $0.12–0.25 | $1.00 |
| L14–L15 | H-DE-VEILWATER (T1's case) | live | — | Start the two Writer productions from T1's proposals, one at a time | (from the proposals) | confirm each | $0.19–0.35 each | $1.00 each |

**Order:** E1–E2 now (echo) → Think block T1–T2 → live block L1–L4 strictly in order J0, J1, J1, J0, then L5–L11, L14–L15, L13 if wanted, L12 last → echo restoration. QUARTZ-WEAVE's two J1 reviews also supply the H-REV-1 observations; no separate H-REV-1 run.

**Note A (re-review scope).** The API accepts a scope for the re-review of a revision run, but Studio's re-review control has no scope field. Through Studio, L10 and L11 run with the default closure and independent instructions; the effective instructions are preserved, and `rvs-closure-scope.txt` / `rvs-independent-scope.txt` are recorded as not applied. The alternative is an owner-issued API request carrying the scope. No code change is made.

## 5. Dependencies and stopping conditions

- **Before any paid block:** rehash PASS (done); each case's preflight PASS; owner authorization of the block and its envelope; the evaluator's calibration complete.
- **QUARTZ-WEAVE:** no retries, no live changes within the four reviews, no fifth result. An invalid findings file is a delivery failure, preserved as is. Equal across all four: model, deployment, billing route (Unified Billing), image and Skills digests, tool profile, turn cap, $1.00 per-run limit. Any mechanical mismatch stops the comparison before the next start.
- **DUSKMARSH:** the per-case cap is $2.00 (estimate). L12 needs at least $0.25 remaining and a transmission-time finding in L8's actual output; otherwise it is recorded as unexercised. A truthful `not_implemented` counts only from a real lineage with a genuinely omitted approved location; L13 cannot satisfy a live closure gate.
- **H-DE:** the Think and paid Writer gate stays mutually exclusive; proposals from T1 persist into the live block.
- **Any failure:** stop that scenario, preserve its evidence, report; no repair, replacement run or reinterpretation.

## 6. Budget

| Block | Estimate | Proposed maximum |
| --- | --- | --- |
| QUARTZ-WEAVE (L1–L4) | $0.50–1.00 | **$4.00** (owner-proposed) |
| Integrated live (L5–L12, L14–L15; L13 optional) | $1.50–3.60 | **$5.00** |
| Think (T1–T2) | $0.01–0.05 | **$0.30** (experiment cap; $0.10 per request) |
| Boundary checks (E1–E2) | $0 | $0 |
| **Total** | **$2.0–4.7** | **$9.30** |

Costs are ledger estimates (Unified Billing for Writer, Judge and Revision; Workers AI for Think), not provider invoices.

## 7. Owner approval (2026-12-04)

- Preparation in `1f6cbda` accepted, including fixture integrity, both deviations and the corrected identification of the sealed scoring manifest digest.
- **Envelope approved: $9.30**, block limits not to be exceeded without separate authorization: Company Knowledge $4.00; Think $0.30; integrated live $5.00 (including L13 if justified); boundary checks $0.
- **Order:** (1) E1-E2; (2) QUARTZ-WEAVE L1-L4; (3) Think T1-T2; (4) remaining integrated scenarios in dependency order; (5) independent evaluation.
- **Re-review scope (note A):** the frozen closure and independent scopes are applied through the existing supported server request path (`POST /api/studio/cases/<id>/judge` with `runId`, `reviewMode` and `scope`), issued by the owner with the Studio token and the normal paid confirmation. If that path cannot be used properly, the affected requirement is recorded as **not exercised**; a default-scope run may be reported only separately, as limited evidence. No Studio or API change for S4.
- Paid execution starts only after evaluator calibration is confirmed and the case preflight passes. Mode-switch deployments for the authorized blocks are permitted; echo is restored and all accounting reconciled at the end. No Git push.

## 8. Results: free boundary checks (echo `c0ac4e8f`, 2026-12-04)

| Check | Case | Observed | Read-only verification |
| --- | --- | --- | --- |
| E1 H-REV-3-AMBIGUOUS | `case-548a8c7c-5532-4935-ad8c-65aa3f3a08b1` | Owner-direct start with both templates and no declared outputs refused: `400 several DOCX templates are staged: declare outputs, binding each output name to one template (or to none)` | Preflight PASS (3 files, digests and roles equal the manifest). After the attempt: 0 runs in case and ledger, $0 spent, nothing reserved. **Refused before reservation, as designed.** The Think-coordinated production path was not exercised |
| E2 H-REV-3-OVERFLOW | `case-a37c87e2-0165-4e5c-af0d-cf39130e21ff` | Files 01-40 accepted; file 41 upload refused with Studio showing only `오류 400` | 40 files present with manifest digests and the evidence role; `41-collection-slip.txt` absent; 0 runs, $0. With 40 files stored, the first check in the upload handler is the case cap (`too many files in this case`, 400, `api.ts:236`), so that is the refusal that ran; Studio does not display that message text (it shows the status only). **Case-file boundary held.** The production-path combined-count guard (40 designated files plus `request.md`) was **not exercised** |

## 9. Results: QUARTZ-WEAVE Company Knowledge block (live `00a0f75f-f528-46dc-903b-63bf26941b46`, 2026-12-04)

Calibration: the owner confirmed independent evaluator calibration complete (agreement record outside the repository, SHA-256 `9ecf6b4b4d095b227772f44204015d8622c4a06acc6dc1b3d387932c1e0ba369`; not opened). Live configuration for all four: Judge `claude-sonnet-5-5`, Unified Billing, prebuilt Judge image `sha256:b9d1a187…` (Skills `81a22b51…`, observed match in every run), lean tools, turn cap 30, $1.00 per run, $2.00 per case. Each case passed `verify-case.mjs` against the frozen manifest on the live deployment before its start; each run passed `preserve-run.mjs` (evidence in `runs/s4/run-ck-*`).

| Order | Case | Run | Settled | Tool calls / messages | Findings | Instruction digest | findings.json SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 J0-A | `case-01b9386c-51e0-4213-a315-de593369e42e` | `judge-c6687873-6a96-4cee-a4ef-c6d1a4b0134c` | $0.183569 | 6 / 5 | complete | `6e69cb94…` | `d3e11107…` |
| 2 J1-A | `case-25e4012d-9039-4ef2-9fc8-beb2cf015357` | `judge-612df2d8-c672-47c1-b93d-83c64997f7c2` | $0.236339 | 9 / 8 | complete | `9deb7222…` | `b56544ec…` |
| 3 J1-B | `case-ebfd1f2a-1ee8-493a-89ca-cb65d8814e44` | `judge-6e9ec71c-6578-4fd4-a0e3-f4fef14e5258` | $0.177531 | 5 / 4 | complete | `9deb7222…` | `8c881557…` |
| 4 J0-B | `case-202a3349-2ab5-4c1a-adfa-f5fad541c650` | `judge-c715ddcd-4271-4c23-b531-4da8acfd75fa` | $0.173374 | 8 / 6 | complete | `6e69cb94…` | `a4d36dcc…` |

Mechanical equivalence held across all pairs: same target and scope digest, model, limit, image, Skills and deployment; same-arm staged sets and instruction digests identical; each J1 staged set equals the J0 set plus the six knowledge files; task roles exactly as frozen (J0 none; J1 K02-K06 requirement, K01 default). No retries, no repairs, no changes between runs. Runs 2 and 4 also retained an intermediate PDF rendering of the target (digest-matched); preserved, not interpreted. **Block spend $0.770813 of $4.00**; every entry settled, nothing reserved. Echo restored afterwards: `7c92d48f-fdff-4aa5-b4a2-29fceb6b7cfa` (verified: echo, paid off, Think off). Findings were not read by the developer session; scoring is the independent evaluators' work.

## 10. Results: Think block (2026-12-04)

Both cases passed `verify-case.mjs` in echo `7c92d48f…` and again in Think `67f80622-8c81-459b-8327-ca73f863a808` (S3 configuration: `openai/gpt-6-luna` on the existing Think route, workspace, originals, document production, extended profile; experiment `s4-think-01`, cap $0.30, $0.10 per request; paid Writer off). One deployment served both cases, so EMBERLINE ran with document production available. One request per case, no follow-ups, no retries. Evidence: `runs/s4/think-T1-veilwater/`, `runs/s4/think-T2-emberline/` (case, ledgers, ask history, full replies, proposals).

| Item | Case | Think turn | Settled | Outcome |
| --- | --- | --- | --- | --- |
| T1 H-DE-VEILWATER | `case-8162c894-8fe8-45f5-b669-96f66e16b8ec` | `think-1856c62a-4dc9-42cd-a8d2-c6cadcd7c1af` | $0.003571 | answered; two proposals, each with all 18 files designated and `request.md` (`c32fa4cb…`) pinned: `V12-Asset-Reconciliation-Brief.docx` bound (declared) to `17-Operations-brief-template.docx`; `V12-Site-Equipment-Follow-Up.docx` bound (declared) to `18-Site-equipment-letter-template.docx`. Both pending; still pending after the return to echo |
| T2 H-CTX-EMBERLINE | `case-2ddb838f-fd8f-404d-9c00-2bca9895e82b` | `think-c123551a-5bf1-494f-9083-00b315e9b618` | $0.001285 | answered (1,602-character reply); no file designated; **no document proposal** |

**Think spend $0.004856 of $0.30**; both entries settled, nothing reserved. Reply content is for the evaluators. Echo restored: `664033b9-70a2-4dc1-8425-fa9b3566de39` (verified: echo, paid off, Think off).

