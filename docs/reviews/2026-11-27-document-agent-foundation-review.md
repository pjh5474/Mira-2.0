# Mira Document Agent foundation review (2026-11-27)

Scope: HEAD f6cad10 plus working tree (CLAUDE.md, package-lock.json, skills-lock.json are the only uncommitted changes; no source changes). Milestones 71a0138, 39b0bd8, 9be79fd, 51769b6, f6cad10 all exist in history. Review only: no deploy, no paid call, no source edits.

## 1. Executive summary
The foundation is mostly sound: two disjoint bearer tokens, record-based case/run/artifact access, no storage keys exposed, strict CSP and no innerHTML in the Studio, serialized budget reservations in a per-case Durable Object, allowlist-based Judge Skill isolation (setupFor("judge")), snapshot-key check in the harness that prevents a writer-built template from seeding a Judge, SHA-256 bound artifacts re-read from R2, and a revision flow that kept every non-selected package part byte-identical in the one reported experiment.
The defects are in lifecycle edges and in what the UI and verification imply, not in the core design. None allows unauthenticated access. Several make spending, run state or "verified" claims less accurate than the docs state.

## 2. Architecture assessment
Reasonable and proportionate: Think Project Agent (not yet used for documents), one DocumentAgent DO + container per run, CaseLedger DO for budget, R2 for bytes, Lifecycle job for the watchdog. No rewrite is warranted. Risks: the harness snapshot-seeding path relies on internal storage keys (agents 0.34.1, experimental, default off); the budget guard trusts a usage log inside the agent-writable container; run terminal state is not a single explicit field, which causes several of the findings below. Adding SOP Skills is cheap (Skill files plus baked setup), but the JUDGE_TASK_SKILLS allowlist and the contamination script denylist (scripts/judge-contamination-check.mjs, WRITER_SKILLS) must be kept in sync.

## 3. Confirmed findings (see JSON in the review response for file:line)
High/Medium (blocking before project-level automation):
1. Run guard alarm never ends and the UI shows the run as live forever after container_lost / not_started (document-agent.ts:316, 454-462; api.ts:47). Confirmed by code reading; not executed.
2. Admin POST /api/tasks in paid mode has no spend guard (limitUsd unset, no caseId, so no settlement) (index.ts:70, document-agent.ts:320).
3. A failed or ambiguous startStudio releases the reservation although the run may already be submitted; later settlement is ignored (api.ts:268-270, case.ts:111-117, 123-126).
4. Aborted, guard-aborted or failed executions still end as status "collected", artifactsAvailable=true, so Judge/Revision can proceed on partial output (document-agent.ts:492-504).
5. Revise does not bind the Judge run or findings to the base run, does not de-duplicate finding IDs, and does not validate the findings schema (api.ts:177-184, 244).
6. Deterministic verification is hard-fail only for templates that use content controls; for plain-table forms it passes with only the validator and package checks, and the signature-cell check compares counts, not cells (verify-docx.py:50, 54; "ok" computed document-agent.ts:545).
7. CaseLedger.reconcile has no route; an unreconciled case is blocked with no documented operator action (case.ts:151).
8. No wall-clock limit and no container compute in the ledger: a hung run holds its reservation and its container indefinitely (document-agent.ts:314-333).
Low: budget env values of "0" silently fall back to defaults (api.ts:33); case list silently capped at 200 R2 index objects (api.ts:84); acknowledgement is a click-through the token holder can mint without the checkbox (api.ts:112), so it is a record, not a control; upload content is not type-validated (only size/name) and all inputs are buffered in memory at staging (document-agent.ts:742); Judge finding ids (F-xx) and CRA follow-up ids share a namespace (ADR-12 minor); runs/ evidence is git-ignored, so preserved artifacts are local-only.

## 4. Tests and reproductions
- npm run typecheck: passes (tsc --noEmit).
- Preserved evidence re-hashed locally: runs/judge-eval/FROZEN.sha256 3/3 OK; runs/rev-eval/REVISED.sha256 4/4 OK (paths rewritten); runs/gate2-baseline.sha256 12/12 OK.
- Not run: scripts/studio-auth-test.mjs, studio-e2e.mjs, /api/admin/selftest (they need a deployed Worker and tokens; deploy/cost excluded). So the claims 15-16/16 selftest, 28/28 auth, 31/31 e2e are developer-reported only.
- No finding above was reproduced dynamically; all are confirmed from source reading and should be treated as such.

## 5. Reported results
- Writer (S01, ADR-9) / Judge (ADR-11) / Revision (ADR-12): one case each, one paid run each, synthetic data. Cost figures are internally consistent (estimate above CLI cost: 0.188 vs 0.163; 0.228 vs 0.189). Judge contamination check was post hoc on the tool-use log only. Revision result (two selected findings applied, DOCX diff limited to two paragraphs) is supported by preserved hashes; Word pagination defect persisted and shifted, as the author states. Evidence of usefulness, not reliability. Live abort of a running CLI process and provider-side spend limits remain unverified; simulated tests do not establish them.

## 6. Outstanding operational risks
Provider billing vs token estimate; no compute cost accounting; container image/setup pulls from github.com at setup; experimental harness APIs; single-tenant Studio (any Studio token holder sees every case); no token rate limiting.

## 7. Remediation plan
1. Add an explicit terminal marker (settledFinal) set on every end path; end the guard job and mark runs finished from it (finding 1).
2. Refuse or guard admin paid tasks (give them a limit and a ledger case) (2).
3. On start failure, read DO status before releasing; release only if no run record was created (3).
4. Make "collected" require execution.status === "done" and no abort; expose "partial" otherwise (4).
5. Validate Judge findings (schema, unique ids), require judge.parentRunId === base.runId (5).
6. Make protected-area checks hard for non-content-control templates or label verification "limited" in the UI (6).
7. Add an operator reconcile route (7); add wall-clock deadline (8).

## 8. Readiness decision
CONDITIONAL PASS. Correct findings 1-5 and 7 (and either fix or explicitly document 6 and 8) before Clinical Domain Intelligence builds on Writer/Judge/Revision. Evidence: sound authorization and isolation design, hashes reproduce, typecheck passes, but run-state accuracy, spend accounting at failure edges and verification wording do not yet match what the docs and UI claim, and dynamic tests were not re-run.
