# Session handoff

<a id="start-here-integrated-baseline-2026-12-07-integrationproduct-ui-awaiting-owner-acceptance"></a>

## Resume here (2026-12-13, latest): v2.0.0-pilot.8, all six capabilities in Production

- Owner decision: enable all six in Production. Tag `v2.0.0-pilot.8` (`9cd53a1`); Production `44c66ccc`, company-test `d2e38c1c`. Audio, the Procedure Specialist and Knowledge RAG are now on in Production as well; RAG uses its own private namespace `mira-company-dev`, with the 15 existing versions backfilled. [Release record](release-pilot6.md#current-state-all-six-capabilities-in-production-pilot8).
- Open: Production unknown-spend policy for utility and transcription runs; search-index cleanup of retired and deleted versions; AI Search usage outside the ledger.

## Resume here (2026-12-13): v2.0.0-pilot.6/7, released capabilities available in Production

- [Release record](release-pilot6.md). Production `0e0e9ab8`, company-test `68de206e`; tags `v2.0.0-pilot.6` (`997e9cb`, gates) and `v2.0.0-pilot.7` (`9decf12`, recording uploads refused where audio is off). No schema change (18).
- **Now in Production:** Think record proposals (Contact Log, issues, actions, decisions, milestones, text citations), automatic titles and summaries, large-document reading.
- **company-test only, with reasons:** audio (ADR-86 authorization for real recordings), the Procedure Specialist (no measured value, overlaps the shared Skills, removal candidate), Knowledge RAG (no material gain, billed outside the ledger, index retention, needs Production provisioning).
- **Open owner decisions:** whether Production admits unknown utility spend (now it blocks new Think turns until `utility-recovery`); whether to remove the specialist; the audio authorization.
- Next: IRB Watch once access is granted.

## Resume here (2026-12-12, release): v2.0.0-pilot.5 released and live in Production

- **Production (`mira-company-dev`):** **`8d4dfad9`**, `product-pilot` with unchanged settings (Sol, `pilot-2026-12` at $60, Writer $1/$6). Tag `v2.0.0-pilot.5` = `main` = `a9e18d7`.
- **Schema:** 7 → 18. Data preserved: the post-migration export equals the pre-migration one, plus the export's own audit row.
- **Images:** Writer `d2977077`, Judge `84bb9e4a`.
- **Smoke:** one synthetic Studio Writer run succeeded on the prebuilt image ($0.29, `documentSkill` recorded).
- **Product pages** load on existing pilot.1 data, and there are no 5xx since the deploy.
- **Recovery** is roll-forward. The PITR anchor is 2026-12-12T14:20:08Z. The pre- and post-migration exports are in `%USERPROFILE%\.mira\company-dev\`.
- **Next: IRB Watch** (needs repository, Supabase and test-institution access).

[Release record and deployment results](release-pilot5.md#final-result-production-deployment-2026-12-12).

**Before the deployment (same day):**
- **Walkthrough** on company-test `5c0c3b03`, owner signed in. One Product Follow-up Letter from a visit: the Planner set `documentType: "follow-up-letter"`, then the Writer, Judge and revision ran.
- **Export, review panel and collaboration checks** passed.
- **One deferred item:** review-panel 승인된 값과 다름 noise on an exact value the Writer reported with its label. Product decision.
- **Fix:** `a7e759f` corrects the stale K11 register digest (`test:knowledge-eval`).
- **Regression:** 26/26 on `a7e759f`.
- **Production preparation** (all in the release record):
  - schema 7 → 18, additive, dry run preserves all 15 tables;
  - pre-migration owner export saved outside the repository, PITR anchor recorded;
  - nothing active;
  - image pins `bb0fda1`.
- **Branches:** `main` reconciled by merge `9188079`.
- **Next:** Production deployment and verification (this section is updated after it), then IRB Watch (still needs repository and Supabase access).

## Resume here (2026-12-12, night): housekeeping done, weekend refactoring complete, shared clinical writing Skills live on company-test `5c0c3b03`

**1. Housekeeping (done).**
- The real-derived `runs/company-knowledge/controlled-document-register.draft.md` is removed from the current trees of `main` (`cc36f98`), `slice-2` (`51f92b1`) and `ui-ux` (`e200646`), all fast-forward pushes. It was already untracked and git-ignored on `develop`, and it is absent from both `cursor/*` branches. The local copy is kept.
- The sim-kestrel template codes that matched real company template codes are renamed on `develop` (`d2a483d`): MVR, Deviation Log and Follow-up Letter become `T_KS_014_02_01/02/04`. The CAPA family becomes `T_019_04_*`, because the CAPA code (`_02`) also matched the real draft, which the earlier note missed. The new codes have the same length.
  - DOCX and XLSX entries are byte-identical apart from the codes.
  - The four procedure PDFs that cite the codes were reprinted with identical page text and page counts.
  - The retrieval manifest, key and fixture hashes are updated. The retrieval corpus check passes (verify 34/34), and the metadata arm is unchanged. The think-rt test that loads the fixtures passes.
- **Remaining exposure (owner decision, untouched):**
  - completed run records under `runs/` (about 170 files, including PDFs and DOCX) and their evidence hashes keep the old codes;
  - the fixtures on `main`, `slice-2` and `ui-ux` still carry them (`main` picks up the rename at the next release merge);
  - Git history and tags `v2.0.0-pilot.0`–`pilot.4`.
  - The fixture SOP file names (`HCR_SOP_002_PMG_V3.0` and similar) mirror the structure and versions of real SOP codes with a different prefix. Not changed.
- **Stale index:** any company-test Knowledge index built from the sim-kestrel corpus still holds the old file names and hashes. Re-ingest before the next retrieval run.

**2. Weekend refactoring (complete; behavior-preserving).** Baseline `5f859b9`. Commits: OrganizationStore and Product API (earlier), Studio API `d251e41` + `6ba4c31`, Project Agent `2efabd6`, Document Agent `2cfbe2f`.

| Entry point | Before | After |
| --- | ---: | ---: |
| `src/product/organization.ts` (OrganizationStore) | 3,619 | 729 |
| `src/product/api.ts` (Product API) | 1,107 | 511 |
| `src/studio/api.ts` (Studio API) | 1,296 | 124 |
| `src/agents/project-agent.ts` | 2,053 | 1,853 |
| `src/agents/document-agent.ts` | 1,774 | 1,401 |
| **Total affected production code** (entry points; after: plus 34 extracted modules, 5,894 lines) | **9,849** | **10,512** |

The +663 lines are imports, delegators, module headers and the route context.

- **Modules and dependencies.** Each entry point imports its modules and the modules do not import their entry point, with two exceptions:
  - `org/*` modules import types from `organization.ts`, and `org/activity.ts` imports `SCHEMA_VERSION` (used inside a function, so the cycle is harmless);
  - `product/http/starts.ts` imports `noteSnapshotText` through `organization.ts`'s re-export.

  The modules:
  - `org/` (14 files, 3,286 lines): `context` (SQL, audit, membership), `common`, and one module per feature (`notes`, `qa`, `records`, `recordings`, `enrichment`, `monitoring`, `timeline`, `documents`, `conversations`, `drafts`, `activity`, `home`).
  - `product/http/` (5 files, 662 lines): shared HTTP, usage, uploads, starts, conversation.
  - Studio:
    - `studio/http.ts`, `run-start.ts` and `review-support.ts`;
    - `studio/routes/` (7 files, 812 lines): `context`, `files`, `think`, `writer`, `judge`, `revision`, `runs`. `handleStudio` keeps parsing, case resolution, the case view and the utility start, and calls the groups in the original order.
  - Project Agent:
    - `agents/project-agent-instructions.ts` (prompts and notices, verbatim);
    - `agents/document-discovery.ts` (`findDocuments`/`openDocument`).
  - Document Agent: `agents/original-reader.ts` (the `reader-<runId>` and `evidence-<uuid>` role: turn selections, preflight, excerpts, stop).
- **Wrappers and adapters introduced.** All of them exist for `#private` access, or to keep the RPC and type surface identical. None adds behavior.
  - Delegators:
    - OrganizationStore's one-line delegators, which reach the class's public methods through `self` in `org/context`;
    - the six DocumentAgent RPC delegators to `OriginalReader`.
  - Adapters:
    - the `StudioRoute` context object;
    - `DiscoveryHost`, a getter adapter over ProjectAgent's booking, SQL and workspace helpers (synchronous where those helpers are; one `as Row` cast);
    - an otherwise unused type import in `document-agent.ts`, so that the inferred RPC return types print by name.
  - Re-exports: `limitsOf`, `studioConfig`, `ProductCaseContext`, `AdmittedSettings`, `READER_INSTANCE`, `noteSnapshotText`.
- **Intentionally unchanged.** None of these has a clean separation that pays for itself.
  - **ProjectAgent:** `#documentTools` (340 lines, coupled to about 20 private members, so a host interface would be larger than the code it moves), `ask`, model dispatch and invocation, settlement and reconciliation, and the read lanes.
  - **DocumentAgent:**
    - `start`/`#step` (the run state machine) and `BudgetGuard`;
    - template-snapshot management (its constants are shared with run-side seeding);
    - the echo and operator diagnostics.
  - `RUN_CONVENTIONS`/`JUDGE_CONVENTIONS`, and all DOs, SDK lifecycle, storage, bindings, schemas, routes and authorization.
- **Evidence.**
  - Emitted class declarations of ProjectAgent and DocumentAgent are identical to the baseline (OrganizationStore as before), and moved route sections are verbatim. The multisets of string literals and comment lines are equal, plus the new headers.
  - Consolidated regression: typecheck, app typecheck and build, product 91/91, think-rt 143/143, utilities, timeline-b 11/11, browser 315/315.
  - Deployed with `mode.mjs product-pilot` (pilot-2026-12, Sol, cap $15) as company-test **`d0a3d4bc`**. Production unchanged.
- **Pitfall:** Node's strip-only TypeScript (used by the test shim) rejects parameter properties, and likely enums and namespaces.

**3. Shared clinical writing Skills (done, company-test `5c0c3b03`).**
- **Skills:** `mvr-writing`, `follow-up-letter-writing`, `deviation-report-writing` and `capa-writing`, built on `clinical-core`, with generic GCP-level content. The Think workflow Skills point to them.
- **Which role gets them:**
  - Think Planner: the workspace manifest. The proposal field `documentType` is optional; absent, the content and digest are unchanged.
  - Writer and Revision: the Writer image, with the brief line naming the Skill and its SHA-256.
  - Judge: the Judge image, with its own line. `JUDGE_CONVENTIONS` allows only the named clinical Skill, and the Writer's own task Skills stay out of the Judge image.
  - The run records `documentSkill` (commit `e093be0`, test `npm run test:clinical-documents`).
- **Images** (built from `e093be0`, company-test block only): Writer `d2977077…`, Judge `84bb9e4a…`, `MIRA_AGENT_IMAGE_SKILLS` writer `b83421de…`/judge `5a260991…`. Deployed with the rollout deploy, then `mode.mjs product-pilot`.
- **Before a Production release:** company-dev still pins the old images and digest. Deploying this code there needs the new images pinned too; otherwise every paid run is refused by the image check.
- **Comparison:** [results](experiments/clinical-skills-compare-results.md). 8/8 runs, $1.05 baseline vs $1.22 skill (estimates).
  - Follow-up Letter: clearly better (original due dates, closure evidence, review scope).
  - Deviation Report and CAPA: somewhat better (impact split into observed and unknown; root-cause status; scope).
  - MVR: about equal.
  - No regressions.
- **Not yet live:** the Planner setting `documentType` in a Product conversation, which needs the owner's session.
- Regression for this step: product 91/91, think-rt 143/143, shim 95/95, focused 4/4, typecheck.

**4.** IRB Watch still blocked on repository access. Production unchanged.

## Resume here (2026-12-12, late: weekend refactoring in progress, housekeeping prepared)

Owner brief (accepted the planner/review/export/collaboration work): 1 register housekeeping, 2 weekend refactoring (now), 3 shared clinical writing skills after the refactoring, 4 a small with/without-skill comparison, 5 authenticated UI walkthrough still pending; IRB Watch blocked; Production unchanged. Nothing from this section is deployed (company-test is still `e44a1c8f`); local `develop` is ahead of origin.

**1. Housekeeping (prepared, owner decision needed).**
- `develop`: `runs/company-knowledge/controlled-document-register.draft.md` untracked and git-ignored (kept locally), commit `5f859b9`.
- Local branches `housekeeping/remove-register-main`, `-slice-2`, `-ui-ux` delete it from those tips. Not pushed; `main` is the release branch.
- Remaining exposure: added in commit `80d225c5` (2026-12-04), contained in tags `v2.0.0-pilot.0` to `pilot.4` and reachable by commit URL until history is rewritten and GitHub purges caches (separate owner approval). 0 forks. No other commit in history carries the real SOP codes (`git log --all -G`).
- The fictional sim-kestrel set (`evals/company-knowledge/sim-kestrel/`) reused three template codes that also appear in the real-derived draft (MVR, Deviation Log and Follow-up Letter); codes only, no content. Renamed 2026-12-12 (see the section above).

**2. Refactoring (behavior-preserving; DOs, storage, bindings, schemas, routes and execution boundaries unchanged).**
- OrganizationStore 3,619 → 729 lines. Feature modules in `src/product/org/`: `context.ts` (shared core: SQL through the migrating `#sql`, audit, membership and read checks; `self` = the store, so module calls to public methods keep the store's own dispatch, which tests patch), `common.ts`, `notes`, `qa`, `records`, `recordings`, `enrichment`, `monitoring`, `timeline` (Timeline + Workbook data), `documents`, `conversations`, `drafts`, `activity`, `home`. The class keeps migrations, membership/projects/sites, `alarm`, request identity and one-line delegators with the original signatures. Verified per step: the emitted class declaration (135 members) is identical to the baseline, every original comment line is preserved exactly once, product 91/91.
- Product API 1,107 → 511 lines: the route table (`handleProduct`) stays intact (route order unchanged); helpers to `src/product/http/` (`shared`, `usage`, `uploads`, `starts`, `conversation`). Exports re-exported.
- Studio API 1,296 → 849 lines: `studio/http.ts` (+`studioConfig`), `studio/run-start.ts` (+`ProductCaseContext`, `AdmittedSettings`), `studio/review-support.ts`; re-exported from `api.ts`.
- Last check (after the Studio step): typecheck, app typecheck, product 91/91, think-rt 143/143.
- **Next:** split `handleStudio` (one 817-line function) into route-group functions over a route context (`document-production` 380–555, `judge`, `product-revise`, `revise`, one-run routes). `c` is reassigned only in the case-view section, which stays. Several sections can fall through to later routes, so a wrapper returns `undefined` to continue. Then `project-agent.ts` and `document-agent.ts`: keep prompt strings, tool names, descriptions and schema order byte-identical, and do not touch `RUN_CONVENTIONS`/`JUDGE_CONVENTIONS`/skill imports (setup key and image skills digest). Then one consolidated regression (product, think-rt, utilities, timeline-b, both type checks, app build + browser check), company-test deploy, before/after summary to the owner.
- Tooling used (scratchpad, not in repo): a member extractor and a top-level declaration mover with string-aware bracket matching, plus a declaration comparison (`tsc --declaration --emitDeclarationOnly`). Pitfalls met: locals shadowing a moved helper or namespace alias (aliases are PascalCase; colliding helpers renamed, e.g. `Records.asOfNow`, `siteSuggestions`), braces inside strings/return types, multi-line JSDoc, values that must not import `organization.ts` at module load (shared constants moved to `org/common.ts`).

**3. Shared clinical writing skills (accepted, after the refactoring).** Inventory: Think loads `skills/clinical/` (core, monitoring-follow-up, issue-deviation-capa, site-readiness; `src/utilities/skill-files.ts`); Product Writer runs always use `custom-document-task`; a legacy `protocol-deviation-report` Writer skill exists for the Studio path; Judge uses `document-review` + `JUDGE_CONVENTIONS`; the procedure specialist (off by flag) reuses the monitoring and deviation skills; Writer/Judge images carry skills under a digest (`src/runtime/agent-image.ts`, `agent.Dockerfile`). Plan: one skill per document (PD Report, MVR, Follow-up Letter, CAPA) under `skills/clinical/`, generic GCP-level content only (the repository is public: nothing from company SOPs; institution/company/project requirements stay in Knowledge and Evidence), short descriptions (the Think planner input is near the luna 32k test limit), staged into the Writer, Judge and Revision images with role-appropriate wording, the selected skill and its version recorded in the generation brief/metadata, `custom-document-task` when none applies; rebuild images in the same company-test deploy. Then compare a few synthetic cases with and without the skill.

**5.** Authenticated walkthrough of `e44a1c8f` still needs the owner's sign-in. IRB Watch blocked. Production unchanged.

## Resume here (2026-12-12, planner, review panel, exports, collaboration): company-test `e44a1c8f`

- **Planner** (owner-approved): `specified` only for exact fixed values (date, quantity, ID, name, version); narrative facts are `to_resolve_from_sources` stating the fact and its status; the Writer may reword them keeping facts, uncertainty and status; the Judge reports changed facts/status, not wording. Checklist: a narrative `specified` value (older contracts) is checked on its dates, numbers and identifiers only, so rewording no longer flags, a changed or added date/number/ID still does. **Status changes (예정→완료, 의심→확정, 요청→수행, 검토 중→승인, 미상→음성) are enforced by the Writer and Judge instructions, not by the deterministic check.** A blank signature/seal placeholder is 작성자 결정 필요, not a Writer omission.
- **Review panel**: 값 불일치 / 근거·포함 확인 필요 / 사람의 결정·완료 필요 / 표시 없음; 문서에서 보기 (extracted text, highlighted) and 근거 자료 보기.
- **Exports**: list-page CSVs use the page's site/date filters; 범위 dialog on every export; 413 offers 범위 좁혀 다시 받기.
- **Collaboration**: My Work has a Q&A section (답변 필요 / 새 답변 / 새 글); the 내 업무 badge opens it (`/?focus=questions`); confirm and publish say who sees the answer now and after publication.
- **Tests**: the knowledge-search think-rt test runs on Sol (owner: tests may use Sol). The money-ceiling think-rt tests stay on Luna: the fake Sol stream reports no usage, so a settled run keeps its $2.00 reservation (correct for unknown spend) and a $4.00 case admits two requests in the harness.
- **Idempotency**: `start_requests` is keyed by user, request key and a free-form scope (`record-document:<record>:<purpose>`), so other contextual document actions reuse `startOnce` with no new table.
- Regression (parallel): product 91/91, think-rt 143/143, utilities, timeline-b 11/11, browser 315/315, both type checks.
- Document-specific writing knowledge: see the session report (no implementation yet). Weekend refactoring: separate task, not started.

## Resume here (2026-12-12, corrections): independent review fixes and product improvements; schema 18; company-test `633b223e`

Owner brief "Focused Corrections from Independent Develop Review" (review of `92ea5ab`), plus the session-2 product requests. Refactoring was dropped by the owner; L6 (Q&A GET marks read) deferred.

- **Workbook/CSV (M1, M2)** `bc03029`, `d075342`: complete or refused. A dataset beyond its bound (records 5000, Q&A 2000) or a workbook beyond the XLSX ceilings returns **413 with how to narrow it**, never a partial file. Each CSV reads only its own datasets. `?site=` (repeatable), `?from=`/`?to=` narrow every export (scope shown on the cover). Audit `project.export` only after the file is built. The download button fetches first, saves only a successful file and shows the server's message. Native Excel date cells, AutoFilter on data sheets (post-processing with fflate, declared at the installed 0.8.3; verified in Excel: opens without repair, filters, dates sort as dates). Frontend sends no filters yet (API only).
- **Overview Q&A counts (M3)** `e83c90b`: `GET projects/:id/qa/summary` counts every readable thread by status (+ waiting on me).
- **Contextual generation (L5)** `e83c90b`: `requestKey` per Issue-page visit; a repeat returns the same conversation (200, `repeated`), a new key is a new report. Generic `startOnce` + **schema 18** `start_requests` (additive; after deploy, rolling back to older code is refused by the compatibility check). Start errors keep their status.
- **Access keys (L4)** `da71ddc`: unknown `kid` forces one JWKS refresh (≤ every 30 s per team).
- **Product** `fd9d0a1`, `1abffed`: asker not offered as a recipient; note summaries in the note's language and faithful (prompt + deterministic check dropping other-language summaries or added status words). Required-content check: approved values compared and looked up without the planner's `[ev-NNNN]` markers (the live "12/16 후속 경위" flag). **Open, for the owner:** the Writer also paraphrased that narrative "specified" value, which exact comparison still flags; proposal: the planner marks only literal values (dates, numbers, IDs, names) as `specified` and narrative facts as `to_resolve_from_sources`.
- **Housekeeping (L7, verified, nothing deleted)**: the `slice-2`/`ui-ux` token files are rejected (401) on dev, company-dev and company-test while the current tokens are accepted (owner confirms all rotated); the committed Edge profile has 0 cookies and 0 saved logins. Evaluation fixtures (84 on develop, 74 on slice-2): no e-mail, resident number, mobile number or company name in any text (docx/xlsx/pdf extracted); 77 of 84 marked synthetic, the rest fictional registers, schemas and question files. **Not synthetic:** `runs/company-knowledge/controlled-document-register.draft.md` lists what appear to be the company's real controlled SOP codes, effective dates, page references and a QC rule; it is on develop, main, slice-2 and ui-ux of the public repository. It is not an evaluation fixture (evaluations use the fictional `evals/company-knowledge/sim-kestrel/controlled-document-register.txt`). Left in place; removal and history are the owner's decision.
- Portable review package: `C:\Users\warwa\Desktop\Mira-ux-live-1-review.zip` (gallery, screenshots, workbook renders, RESULTS.md, final workbook and deviation draft; e-mail masking not needed per owner).
- Regression: product 91/91, utilities, timeline-b 11/11, think-rt 143/143, both type checks; browser check 315/315.

## Resume here (2026-12-12, live): CRA/PM collaboration, Workbook and deviation report verified on company-test; IRB Watch still needs access

- **Done today** ([runs/ux-live-1](../runs/ux-live-1/RESULTS.md), gallery `runs/ux-live-1/gallery.html`): two live sessions (CRA = owner's second account added to KST-204 as `cra` at site 01; PM = owner); Q&A ask → badge → 보내고 확정 → 게시 → CRA sees it → Think cites it; Workbook and CSVs downloaded and rendered in Excel; one paid Protocol Deviation Report run end to end (Think → proposal → Writer → Document Workspace). Spend: $0.559 ledger-settled (the ledger calls these estimates); Q&A auto-titling utility spend unknown.
- **Fixed and deployed** (`eb70b3d`, company-test **`2075d881`**, after a follow-up top-aligning workbook cells): KST dates in Think's Q&A/notes/document/record outputs; answerer by email when unnamed; workbook export time in KST, due-date fallback, wider site column; proposal `preparing` while the turn runs; no "Studio" in replies; overview 답변 대기 vs 확정 대기; badge counts new answers to my questions; stale footer removed. Product 90/90, think-rt workspace 45/45, browser 315/315.
- **Open (minor):** asker listed as own recipient; note summary drift; "승인된 값과 다름" noise when the Writer expands a specified value; workbook dates as text, no filter. The my-work poll pauses in hidden tabs by design (refreshes on return).
- **IRB Watch: blocked on access.** Not on this machine (no clone; `gh` not installed; no credentials). Needed from the owner: the repository (URL + read access, or a local clone path), the Supabase project ref with read access to schema, RLS policies and Storage buckets (a read-only role or a dashboard invite), and a test institution set. Then ADR-59 §6.
- **Production unchanged.**

## Resume here (2026-12-12): UX pass, Project Workbook and deviation report on company-test; IRB Watch needs owner access

**Stopped for the day (owner, 2026-12-12).** No further development, deployments, paid evaluations or IRB Watch work until resumed. Production unchanged; the development direction stays as recorded here.

**Resume with, in order:**
1. **Company-test UX and Workbook verification.**
   - The owner signs in, through the `runs/nf-live-3` driver or the browser, and checks the overview's 운영 현황, the 내 업무 badge, the visit page and the notes on real company-test data.
   - Download the Project Workbook (XLSX) and one CSV per list, and check them in Excel: Korean text, overdue highlights, the (잠정) markers and that only readable items appear.
2. **Multi-user CRA/PM collaboration**, in two live sessions:
   - the CRA asks and the PM sees it, through the badge within a minute;
   - the PM answers with 보내고 확정, then publishes;
   - the CRA sees the answer, and Think finds the published answer in a later conversation.
3. **Contextual Protocol Deviation Report.** One paid run on the synthetic SYN project: from an approved deviation issue, "일탈 보고서 초안" → Think finds the form and IRB requirements → document production proposal → Writer → Document Workspace review. Not yet exercised live; the preview has no Think.
4. **IRB Watch.** Needs from the owner: the repository location or read-only API base URL, service authentication for Mira, permission to inspect the Supabase schema, RLS and Storage, and test or synthetic institution data. Then follow ADR-59 §6: inspect, define a narrow read-only contract, verify service authentication and version retrieval.

**Open for the next Production decision:** the workbook route, the overview's operations section and the one-minute my-work refresh are not behind the company-test-only gate that the records features use.

- **company-test** runs `develop` (`3d33965d` at `f613260`), schema 17. Production unchanged.
- **Enrichment status `off`** only when utility models are not enabled in the environment; transient reasons (paid execution switched off, Gateway missing) stay `failed` with a retry.
- **Done:** the multi-user and UX pass (synthetic CRA, PM and second-CRA journeys in `product-preview --fixtures`, which now seeds operational data), the Project Workbook and contextual document generation (an issue's Protocol Deviation Report). [What was built](features/operational-records.md#project-workbook-and-contextual-documents-built-2026-12-12-company-test)
- **Verification:**
  - Product tests 90/90.
  - Browser check 315/315, including new operational, export and document checks.
- **Not yet exercised live:** the deviation report conversation needs a signed-in owner session on company-test (Think).
- **Blocked:** IRB Watch. Neither its code nor any credentials are on this machine. ADR-59 §6 requires inspecting its schema, APIs and RLS and defining a read-only contract first, and a connector needs the owner's authorization.
- **Deploy-script change:** `mode.mjs` waits up to 120 s for the Product inventory.

## Earlier (2026-12-11, released): v2.0.0-pilot.4; next is the accepted roadmap

- **`v2.0.0-pilot.4` released** (tag and `main`). Grok verified `1c0f6ee` with all nine findings closed. The final regression passed 24/24: [release record](release-readiness-pilot4.md#final-verification-and-release-2026-12-11). **company-test: `de021201` (pilot.4 + deploy-script timeout fix), schema 17 on both organizations**, product-pilot `pilot-2026-12`, Sol, cap $15. The Product inventory now takes about 56 s, so `mode.mjs` waits up to 120 s for it. Production unchanged; a deploy needs owner approval.
- **Next, in order:**
  1. Multi-user collaboration and UX validation.
  2. IRB Watch integration.
  3. Deterministic XLSX/CSV exports and the Project Workbook.
  4. Contextual document generation from operational pages.
- **Representative workflow:** an institution-specific Protocol Deviation Report (IRB Watch → project records → Document Workspace; never auto-submitted).
- **Deferred:** M365 and EDC, pending company-level preparation.
- **Working mode:** back to feature-oriented development with focused tests, parallel execution and minimal approval interruptions. The extended pilot.4 review was release-specific.

## Earlier (2026-12-11, final residuals): candidate `1c0f6ee` awaiting focused closure verification

- **Codex at `e0edb1f`:** F5 closed, and schema 17 verified. F1, F2, F4, F6 and F7 are now corrected by invariant in `20fac32` and `1c0f6ee`. [Mapping](release-readiness-pilot4.md#independent-review-remediation-2026-12-11).
- **Next:** focused closure verification of `e0edb1f..1c0f6ee`. Production unchanged.

## Earlier (2026-12-11, closure corrections): candidate `e0edb1f`

- **Codex closure verification of `b391702`:**
  - **Closed and accepted:** F3, F8 and F9.
  - **Corrected in `287eabb` and `e0edb1f`:** F1, F2, F4, F5, F6 and F7, each with a regression and a negative control. [Mapping](release-readiness-pilot4.md#independent-review-remediation-2026-12-11).
- **Schema:** 17 (additive `enrich_claims`).
- **Next:** focused closure verification of the six findings (`b391702..e0edb1f`), then the release commit and tag. A Production deploy would migrate 12 → 17. Production unchanged.

## Resume here (2026-12-11, remediation): pilot.4 corrected candidate awaiting Codex closure verification

- The Codex review of `9dfeb6f` was **Not ready**: F1–F4 blocking, F5–F9 important. All nine findings are corrected with regressions, and the think-rt `zero-dispatch` and `test:e1r` failures are resolved (test-side). The corrected candidate is **`b391702`** (unknown spend is non-blocking on company-test, owner 2026-12-11): [finding-to-fix mapping, changed assumptions and residuals](release-readiness-pilot4.md#independent-review-remediation-2026-12-11).
- **Consolidated regression:** think-rt 143/143 and Product 88/88.
- **Spending:** unknown spend is recorded and reported, not blocking, on company-test; reconciliation is optional.
- **Access policy:** no migration needed; the site restriction is already an opt-in per project.
- **Next:** Codex closure verification of `9dfeb6f..b391702`, then the release commit and tag. Production unchanged.

## Resume here (2026-12-11, freeze): pilot.4 candidate in independent review

- **Candidate:** `9dfeb6f` on `develop`, frozen for the Codex review. The owner accepted the four improvements. Regression at the candidate: see [release readiness § Candidate freeze](release-readiness-pilot4.md#candidate-freeze-and-full-regression-2026-12-11).
- **During review:** no features and no refactoring. Paid live evaluations are not repeated. The final release commit and tag wait for the independent findings. Production unchanged.
- **After the findings (owner, 2026-12-11): the aim is quality, not only blocking defects.**
  - **What to fix:** all Blocking findings and, as far as possible, all Important ones. Minor findings are fixed when they improve correctness, reliability, security, usability or meaningful maintainability. Earlier deferred defects that still matter are reconsidered, and no valid finding is dismissed only because it is not blocking.
  - **Where to look closely:** Audio (background execution, transcription recovery, duplicate processing, accounting, transcript revisions, access control, evidence integrity and recording lifecycle), the think-rt `zero-dispatch` failure, `test:e1r`, and the multi-user and browser verification gaps.
  - **How:** no cosmetic refactoring, speculative architecture or evaluation frameworks. Focused tests during the corrections, then one consolidated regression and an independent closure verification before the release.
- **After release:** follow the [post-pilot.4 roadmap](architecture.md#roadmap):
  1. collaboration and UX validation;
  2. IRB Watch integration, with the Protocol Deviation Report as the representative workflow, alongside deterministic XLSX/CSV exports and the Project Workbook;
  3. contextual document generation from operational pages.

  Microsoft 365 and EDC are deferred.

## Resume here (2026-12-11, final): release readiness since pilot.3 (schema 16)

- **Summary:** [release readiness](release-readiness-pilot4.md): Audio, My Actions, Q&A, Notes, lightweight AI, Monitoring Intelligence, calendars; tests and verification status; limitations. Production unchanged; a Production deploy would migrate schema 12 → 16 and needs owner approval.
- **Latest:** shared Markdown view for conversation replies; compaction module (document readings only, identity-keeping stubs); working-day calendars (shared KR calendars, project/site days, coverage warnings, basis kept). Live [dv-live-1](../runs/dv-live-1/RESULTS.md).
- **company-test:** `737169ac`, schema **16**.

## Resume here (2026-12-11, latest): Monitoring Intelligence live end to end (schema 15)

- **Built** ([Operational records](features/operational-records.md#monitoring-intelligence-built-2026-12-11-company-test-schema-15)): visits, visit workspace, preparation / post-visit / MVR / FUL conversations, report deadlines from the project's rules. Live [mi-live-1](../runs/mi-live-1/RESULTS.md): rules found in the SOP with quotations, checklist, post-visit proposals, MVR and FUL drafts linked to the visit.
- **Think fix:** long reading turns failed at the 128k per-call input limit; older large tool outputs now become citation-keeping stubs near the limit, and failed turns record the SDK's error.
- **Also:** container billing reconciled (delayed billing of pre-fix orphans, stopped 12-11 01:00 UTC; [runs/billing-recon](../runs/billing-recon/RESULTS.md)); Q&A Markdown view; Think reasons from note text, not generated summaries.
- **company-test:** `268a3387`, schema **15**. Production unchanged.
- **Open:** conversation replies still show raw Markdown; the PMP holiday list covers 2037 only (rules need yearly holidays).

## Resume here (2026-12-11, newest): Notes, Project Q&A and automatic organization (schema 14); next Monitoring Intelligence

- **Built** ([Operational records](features/operational-records.md#notes-project-qa-and-automatic-organization-built-2026-12-11-company-test-schema-14)): Notes (personal, project, site), Project Q&A (direct, recorded, Mira review snapshots with pinned evidence, confirmation kinds, publication, supersession), Q&A in My Work, Think tools `findNotes`/`findProjectQa` with authority rules, automatic organization by Clef-flash and `mistral-small-3.1` (utility runs on the pilot envelope).
- **Live** [cl-live-2](../runs/cl-live-2/RESULTS.md): organization in about 8 s, $0.000435 for 8 runs; Think used published Q&A and flagged a protocol-version applicability gap.
- **company-test:** `59eb8a36`, schema **14** (one-way).
- **Next:** Monitoring Intelligence (owner sequence).

## Resume here (2026-12-11, latest): Audio in Communications (schema 13); next Project Q&A

- **Audio is a shared capability** ([ADR-86](decisions/adr-086-audio-as-a-communication-source.md)): Communications › 녹음 (project or a site view) and conversation attachments, background transcription and proposal preparation (organization store alarm), titles (user titles kept; Mira's when none), suggested vs confirmed sites, access chosen separately (private until confirmed), one paid transcription per recording. Live [au-live-2](../runs/au-live-2/RESULTS.md). Meeting Minutes and Voice Instructions recorded as future extensions.
- **company-test:** `b72cc789` at the latest `develop` commit, schema **13** (one-way). My Actions to be verified in the next integrated product test (owner).
- **Next:** Project Q&A (owner's requirements, 2026-12-11), then Monitoring Intelligence.

## Resume here (2026-12-11, late night): release pilot.3 prepared; Audio as a Contact Log source

- **`v2.0.0-pilot.3` (Project Intelligence)** prepared: see [Release v2.0.0-pilot.3](#release-v200-pilot3-project-intelligence-prepared-2026-12-11-tag-and-main-local-not-pushed). Tag and `main` are local; pushing awaits the owner. Production unchanged.
- **Audio** ([ADR-86](decisions/adr-086-audio-as-a-communication-source.md), live [au-live-1](../runs/au-live-1/RESULTS.md)) on `develop` after the release: upload, Grok STT transcription booked per minute, transcript review and correction as versions, Contact Log from a transcript, playback at cited time spans. 78 s synthetic call: $0.0022, terms and negation correct, diarization merged two speakers (corrected by the CRA). No schema change.
- **company-test:** `808f39a7` at the latest `develop` commit, schema 12.
- **Released 2026-12-11 (owner-approved):** `main` and `v2.0.0-pilot.3` pushed; `develop` (with Audio) pushed. Audio stays outside pilot.3. Grok STT continues for synthetic audio on company-test only; the unknown-spend rule for failed transcriptions stays.
- **My Actions** built on `develop` ([Operational records](features/operational-records.md#my-actions-built-2026-12-11-company-test)); Product 83/83. Not live-checked in the browser.
- **Next** (owner): Project Q&A; then Monitoring Intelligence.

## Resume here (2026-12-11, night): ownership, item links, Project Timeline (schema 12)

- **Built** (design: [Operational records](features/operational-records.md#ownership-contact-log-item-links-and-partial-approval-built-2026-12-11-company-test-schema-12)):
  - CRA-set owner links (member, external, stated-only, unassigned), reassignment as revisions, `owner=me`;
  - Contact Log item links (`tracks`, with item digests), current status per item and separate recorded/open counts;
  - same-turn links resolved at approval; partial approval with keep/remove/replace of issue and item links;
  - milestones (baseline `plannedDate` protected, `revisedPlannedDate`, `actualDate`), `record_dates` index, Timeline API and page (overview, site comparison, activity history);
  - Contact Log `categories`, `direction`, `responsibleCra`, category filter; citation markers stripped from subjects and titles.
- **Domain reference:** the company Project Status Report was read for structure only; findings in [Operational records](features/operational-records.md#domain-reference-a-company-project-status-report-examined-2026-12-11). Nothing from the workbook is committed.
- **Live check** [tl-live-1](../runs/tl-live-1/RESULTS.md): 17 milestones from synthetic plans; one follow-up call gave a Contact Log, 2 milestone updates, 2 actions and 1 issue with correct item links and `dueDate`; partial approval refusals as designed. Deviation: the first schema-12 migration failed on Durable Object SQLite (compound SELECT limit); fixed and redeployed.
- **company-test:** `08aecb9f` at the latest `develop` commit, schema **12** (one-way).
- **Next:** Project Q&A as project knowledge; monitoring workflow deadlines from project procedures; notifications and My Actions.

## Resume here (2026-12-11, evening): Issues, Actions and Decisions built and live on company-test

- **Contact Log improvements:**
  - incidental sites are optional candidates (`mentionedSites`);
  - actions state `assigned` or `proposed` (no invented owner or due date);
  - unresolved items stay, and follow-ups link to them (`followsUp`).
- **Issues, Actions and Decisions** use the same records table (schema 11), scope, approval and query.
  - They borrow evidence from approved Contact Logs (`rec-<id>:ev-NNNN`).
  - Updates are revisions (`updates`), with a stale or widening update refused.
  - New proposals get advisory similar-record hints. There is a 이슈·조치 page.
  - Design: [Operational records](features/operational-records.md#issues-actions-and-decisions-built-2026-12-11-company-test).
- **Live check** [ia-live-1](../runs/ia-live-1/RESULTS.md):
  - from the approved 12/10 log, 11 site-scoped records were proposed with no invented owners;
  - from the 12/16 note, 7 updates and 2 new actions. Actions closed only with evidence; issues stayed open while verification is pending.
  - Two defects found and fixed: reply citations shortened from borrowed references, and stated due dates not usable by the due-date filter (`dueDate`).
- **company-test:** `87341dfc` at the latest `develop` commit. OrganizationStore **schema 11** (one-way). The test project has synthetic sites 01 Hanbit and 02 Gaon plus the approved records from cl-live-1 and ia-live-1.
- **Next** (owner's call):
  - the Project Timeline over these records and links;
  - owner identities (members) for actions;
  - an overdue and my-actions view.

## Resume here (2026-12-11, later): Contact Log built on `develop`; Microsoft 365 direction recorded

- **Contact Log built** (`85df74e`, company-test only through `recordsEnabled`). Covers line citations of text sources (`citeText` → `ev-NNNN`, reader `mira-text-lines-v1`); proposed, approved and rejected records (schema 10, `records` + `record_sites`); owner approval with scope, site associations and acknowledgement of private sources; Communications with server-side filters and cursor pages; and `findRecords` for Think across the project. Details and remaining gaps: [Operational records](features/operational-records.md).
  - Tests: Product 77/77, Product think-rt 26/26, accounting 14/14, think-safety 18/18, typecheck, app typecheck and build.
  - Found in testing and fixed: the request check (`think-responses.ts`) keeps its own tool allowlist and needed the `records` flag.
- **Project Timeline requirements** are recorded in [Operational records](features/operational-records.md#project-timeline-requirements-recorded-2026-12-11-not-built). Not built.
- **Microsoft 365 direction:** [ADR-89](decisions/adr-089-microsoft-365-sharepoint-teams-integration-direction.md).
  - SharePoint is a first-class Knowledge Source in the one registry, read-only through Graph, with reference-based, version-aware caching. This overrides the research's "pin bytes in R2" recommendation.
  - Teams messages the user selects feed Contact Log.
  - MCP is optional. Nothing is implemented.
- **cf CLI 1.1.0** is installed globally (instructions in CLAUDE.md). It is **not signed in**: the owner runs `cf auth login` (browser). Wrangler and `mode.mjs` are unchanged.
- **Image handling inspection** (read-only, 2026-12-11).
  - Implemented: text only, no OCR, in `extractDocument`, the Reader and the Mira indexing filter. Think's request check admits `input_text` only. The Writer and Judge render DOCX through LibreOffice and pdftoppm and read the page images in the Harness; the Judge's layout findings come from those renders.
  - Not verified:
    - whether embedded images survive a Writer or Revision DOCX edit (no check compares `word/media`);
    - whether AI Search's own converter indexes image-derived content.
- **company-test:** `c6433a2e` (product-pilot, `pilot-2026-12`, Sol), at `f82b5d7`. OrganizationStore **schema 10** is one-way: `targetCompatibility` refuses older code there. The first deploy attempt is sometimes refused on a transient Product inventory timeout; a retry works.
- **Live check done:** [`runs/cl-live-1/RESULTS.md`](../runs/cl-live-1/RESULTS.md). The propose → approve → cross-conversation `findRecords` path works on company-test, and the reported/verified/interpretation/unresolved distinctions held. Two bugs it found are fixed:
  - the decision route dropped `siteIds`;
  - `citeText` could not cite documents opened mid-turn (fixed before the run).
- **Open product points (owner's call; not fixed):**
  - Suggested site associations include sites mentioned only incidentally. The CRA must untick them.
  - An unresolved matter that also has a follow-up (the pharmacy log) was typed as an `action`, not as `unresolved`.
- **Next:**
  1. Issues and Actions on the same scope model, then the Timeline.


## Resume here (2026-12-11): Production unchanged; Contact Log slice on `develop`

**Owner decisions (2026-12-11).**
- Judge layout improvement accepted.
- No Production (`company-dev`) deployment. The personal `dev` environment is not restored. company-test stays the primary development and functional-test environment.
- Document Workspace changes now follow the owner's actual usage and feedback.
- Next: Contact Log and communication-driven Project Intelligence on `develop`, with no general review or readiness milestone.

**Production containers, inspected read-only.** Checked 2026-12-11 ~04:00 UTC through the containers applications API and GraphQL `containersMetricsAdaptiveGroups`.
- `mira-company-dev-documentagent` shows 0 active and 0 starting. Nothing is running, so nothing was stopped.
- Past orphans were genuinely `active=1`:
  - DO `6031b7b7…` ran from 12-07 09:00 to 12-09 10:00 UTC (50 h);
  - DO `2ce6cdd0…` ran from 12-07 10:00 to 12-08 02:00 (17 h).
- There has been no Production container activity since 12-09 10:00.
- Production runs pre-fix code, without the `#finish` container release or the admin sweep. Any Production use before the next approved deploy can leave containers running again. The isolated lifecycle hotfix becomes necessary only if Production is used before then. No admin route was called on Production.
- Query notes: the GraphQL `applicationId` filter returned no rows, so filter client-side. `wrangler containers list` fails with an authentication error under the company OAuth profile, but `GET /accounts/<id>/containers/applications` works with `wrangler auth token`.

**Contact Log slice: prerequisites found in the code.**
- The Reader cites PDF, DOCX and XLSX only. A pasted `.txt` note read with `read` gets no `ev-` reference (the known Q05 gap). Contact Log evidence therefore uses a **text-line reference**: version ID, sha256, line range and quote, verified server-side against the registered bytes when the proposal is saved. `ev-NNNN` stays the reference for PDF, DOCX and XLSX.
- Task-only uploads are personal. Notes that back approved records are registered as project or site `source` documents, so other project members can open the evidence under site and blinding rules.

**Build order.**
1. OrganizationStore schema 10: additive `contact_records` with status proposed, approved or rejected, an attributable approver and audit.
2. A Think `proposeContactLog` tool in its own module. Reported statements, verified facts and inferences stay distinct, and items needing safety or deviation review are flagged.
3. Approve, edit and reject routes.
4. A conversation card and the project's Communications list.
5. A Think tool that reads approved records on request. There is no automatic cross-conversation injection, which would need separate approval.
6. One synthetic call-note task on company-test.

Audio stays direction-only (ADR-86).

## After pilot.2 (2026-12-11, `develop`)

- **Judge page furniture** (`51e0bac`): `JUDGE_CONVENTIONS` (run-time, outside the image Skills digest, so no image rebuild) now requires every review, whatever its scope, to render each DOCX/PDF under review and check headers, footers, the DOCX header/footer parts, page-number fields versus literal text and stated totals, and title/study/site/version/date. Deployed to company-test `9822dae0`. A first Studio review of the original ALD-310 draft (`judge-68fb32d7`, `runs/ws-live-1/judge-layout-*`) inspected all 4 rendered pages and the footer XML. It reported the stale footer ("page 3 footer … Page 2 of 4", minor, basis render), which the earlier first review had missed, together with the content findings.
- **Other environments.** `company-dev` is Production (ADR-77), so applying the release there waits for the owner's explicit Production decision. `dev` (`mira-dev`) is on the personal account and is unreachable with the company Wrangler login; its token files were removed in the credential remediation. It needs the owner's personal login and new tokens. The container lifecycle and sizing are live on company-test only.

## Release v2.0.0-pilot.3, Project Intelligence (prepared 2026-12-11; tag and `main` local, not pushed)

Contents since `v2.0.0-pilot.2`: Contact Log; Issues, Actions, Decisions and milestones; record ownership and reassignment; Contact Log item links, same-turn links and partial approval; the Project and Site Timeline; OrganizationStore schemas 10 to 12. Owner decisions applied before the release:
- any member with record-approval rights and access may change an owner, with history kept and visibility unchanged;
- actual dates may not be later than the as-of date: flagged on the proposal and refused at approval, with the wording kept. A synthetic as-of date (`MIRA_SYNTHETIC_AS_OF`) is honoured only on company-test;
- citation cleanup never widens access: authorization follows every source the proposal was built from.

**Pre-release review** (independent, read-only), with all findings resolved before tagging:
- *Blocking, fixed:* a private task upload cited with a site document let the record be approved project-wide. The access constraint now counts a private source's site and its derivation lineage, and in site-restricted projects a record whose sources span sites cannot be narrowed to one of them.
- *Important, fixed:* Timeline paging could skip a readable document event after an unreadable one; each stream's horizon now bounds the page. A failed migration is now retried. An owner link no longer marks the record as edited by the CRA.
- *Deferred (minor):* silent caps (500 milestones in the summary, 50 related and 200 item links); per-row lookups in Timeline entries; summary counts ignore `siteIds`.

**Checks (once, at `200d11c`):** backend and frontend type checks and the app build pass. Product 81/81, including migration replay, the v11→v12 backfill over existing records, and the review regressions. Accounting 14/14. think-rt 142/143: the only failure is the pre-existing `zero-dispatch … request_limit` test (see pilot.2). company-test runs `ba03b0c9` at this commit; the deploy check read both organizations at schema 12. Earlier live scenarios (cl-live-1, ia-live-1, tl-live-1) were not repeated.

**Production:** unchanged. A Production deployment would run migrations v10–v12 in one start and needs separate owner approval. Pushing `main` and the tag also awaits the owner.

## Release v2.0.0-pilot.2 (2026-12-11, owner-approved; `main` fast-forwarded from `32c1cc5`)

Contents since `v2.0.0-pilot.1`: the Document Workspace (versions, Judge and revision of any version, comparison, source and template controls, task-only uploads), container release and sizing, conversation limits removed on company-test, and large-document reading in Think (company-test). No Production deployment or configuration change: Production (`mira-company-dev`) is deployed only manually through `mode.mjs`. The repository has no CI, and Workers Builds is not connected (ADR-77).

**Known non-blocking pilot issues**

| Issue | Status |
|---|---|
| think-rt `workspace.test.mjs` "zero-dispatch releases … request_limit" fails: the third request in a conversation is admitted where the test expects `request_limit` | Pre-existing: fails identically at `1f1241a`, before this release's changes. The rest of think-rt passes (141/142). Deferred |
| Comprehensive whole-document analysis | Not demonstrated. Whole-document search and targeted reading are: the comprehensive turn read 9 of 93 pages and said so. Assess in normal Product use |
| Concurrent Reader execution; multi-page selections and a fuller outline inside `readDocument` | Deferred: needs a demonstrated need, and the second needs a Reader image rebuild |
| Large-document settings, the RAG passages and the removal of conversation limits | company-test only. Production unchanged; any Production adoption needs owner approval |
| Think turns failed within 1 s on deploy `53b985d3` | Not reproduced on `fab7e874`; cause not established. company-TEST now shows a failed turn's internal reason in its notice |
| Why the two Dec-8 containers outlived the idle timeout | Not evident from code. Mitigated: containers are now stopped when a run finishes, and an operator sweep exists |
| Version comparison is a paragraph text diff | Formatting, table layout and images are compared only through the side-by-side rendered previews |
| Workers Builds API and GitHub webhooks not directly inspectable (token scope; no `gh`) | Push safety rests on ADR-77, the absent CI files and the manual-only Production deployment history |

## Owner decisions (2026-12-11, end of day)

- **Large-document reading accepted.** Keep `extractDocument`, passage-level retrieval and the expanded company-test settings. No Reader image rebuild and no further document-reading milestone now. Parallel Reader execution stays deferred until a practical need is demonstrated. The company-TEST diagnostic notice stays: it carries the run's internal reason, shown only to that conversation's user, and holds no secrets or document content.
- **Whole-document search is demonstrated; comprehensive whole-document analysis is not.** In the comprehensive turn, Think searched all 93 pages but read only the relevant pages, and said so. Whether it can analyse a full document end to end is to be assessed through normal Product use.
- **Document Workspace usable.** Actual outputs inspected:
  - KS-07 letter v1→v2: only the two accepted findings changed. No invented IRB date; the deviation is left unclassified.
  - ALD-310 report v1→v3: all fixes kept, with the footer now "Page N of 4".
  Review, revision, version history, previews and comparison were verified live on `5f6ba476` (Workspace code unchanged since). Container peaks were 0.77–1.09 GiB on the 3 GiB instances.
- **Committed on `develop`:** `c19c3c9` containers, `09aabc1` Document Workspace and source controls, `605c511` large-document reading, plus this documentation and run-record commit. Each code commit's tree was typechecked; the Workspace tree also passed `test:product` 75/75.
- **Release verification of the `develop` head:**
  - passing: typecheck, app build, test:product 75/75, shim 95/95 (after updating the S2 key expectation to `work/requests/<uuid>/`), think-safety 18/18, accounting 14/14, think-responses 19/19, studio-client 13/13;
  - think-rt 141/142. The one failure, `workspace.test.mjs` "zero-dispatch releases … request_limit", is pre-existing: it fails identically at `1f1241a`. It is deferred, not blocking.
- **Released** as `v2.0.0-pilot.2` (see above). A Production deploy is separate and needs owner approval.

## Large-document reading in Think (2026-12-11, company-test `fab7e874`)

The changes are gated to company-TEST (`largeDocumentsEnabled`; Production and other environments unchanged; deploy verification expects the gate from the target).
- **`extractDocument`** (new Think tool; reuses Workers AI `toMarkdown` for PDF and the DOCX body walk in `docx-text.ts`). It writes the whole original once to `document-NN.txt`, with every line tagged `[p.N]` or `[b.N]`. The header gives the exact version and sha256 and the coverage (pages without a text layer are listed). It returns a full outline (up to 400 entries; DOCX beyond the first 60 blocks). Native `read` (2,000 lines per call) and `grep` then give multi-page reads, in-document search and whole-document reading. Authorization is `agentAccess think.stage` with a digest check and recordAgentUse. Citations still come only from `readDocument` at the tagged page or block.
- **Profile** (company-test): 40 steps, 40 original reads, 300 s, 8,192 output tokens. Text openings up to 2 MB per file. `MAX_KNOWLEDGE_SEARCHES` 2 → 6.
- **Knowledge RAG passages**: `metadata_only: false`. Up to 3 clipped passages per version, with `[p.N]` page hints, are returned only for versions the live registry accepted (`acceptedVersionIds`). They are labelled navigation aids, not evidence.
- **Coverage rule** in the turn context: name the pages read and say what was not read.
- **Company-TEST diagnostic**: a failed turn's notice carries the internal reason. Added because operator routes hide tenant cases and the tail did not show ProjectAgent.
- **Deferred**: concurrent Reader execution (the single-flight lease carries the execution-boundary guarantees). Multi-page selections and a fuller outline inside the Reader script itself need an image rebuild (Docker, owner authorization).

**Live check** on the 93-page synthetic `LRX-417-201_Protocol_v2.0.pdf` (`v-097899ce…`; answer key `evals/long-protocol/facts.md`):

| Turn | Result |
|---|---|
| Targeted | F2, F3, F4, F6, with the §10.2→§14.4 link. 37 s, 6 citations resolved at pp. 46–47, 51, 56, 74 |
| Comprehensive | F1, F4, F5, F7 (Amendment 1, p. 90). 59 s, 7 citations. Coverage stated: "extracted 1–93; read originals 1, 20–21, 47, 56, 73, 90; other pages not read; not a complete review" |
| Retrieval-led | F5 on p. 73, via hybrid search → extract → grep → readDocument. 34 s |

The first attempts (deploys `4d23eed0`, `53b985d3`) failed in about 1 s before any tool ran. `4d23eed0` was missing `extractDocument` in the request-gate allowlist (fixed). The `53b985d3` failures did not recur on `fab7e874`, and their cause was not established.
Tests: think-rt product-discovery, evidence and specialist (14/14), test:product 75/75, think-safety 18/18, think-responses 19/19, accounting, typecheck.

## Update (2026-12-11, night): conversation limits removed on company-test; source and template controls; orphaned containers stopped

- **No cumulative conversation limits on company-test** (owner, 2026-12-11). `conversationLimitsRemoved(env)` is true only for `MIRA_ENV=company-test` with the TEST indicator.
  - Removed there: the per-conversation Writer/Judge/Revision case budget and the Think request and booking counts.
  - Kept: per-run reservations, deadlines and turn limits, usage accounting, and the environment-level Think envelope.
  - Every other environment, Production included, is unchanged.
- **Source and template controls** (schema 9, additive columns on `conversation_sources`):
  - **Exclude** is refused at every boundary: `agentAccess` staging (covers Think, the Reader and the Writer), `attachSource`/`openDocument` and discovery. It is also dropped from Think's booked catalog and from Judge and revision inputs (`excludeSources`). Adding the document back re-includes it.
  - **Required** sources are designated for every proposal and added to every review and revision. A proposal is refused until each readable required source has been inspected.
  - **Template selection:** one per conversation. It overrides Think's template choice; other templates are left out of the task; a revision gets `templateSelectedByOwner`.
  - **Warnings:** newer registered version, retired document, two versions of one document, several templates, applicability text.
  - **Task-only uploads** (`PUT conversations/<c>/uploads`): personal scope, this conversation only, not in project lists or discovery, never indexed.
  - Earlier versions keep the sources recorded in their runs.
- **Orphaned containers** (owner report, 2026-12-11):
  - `68ea7910-b495-4ac6-882e-d689ec528213` (Writer) and `judge-3a996545-d887-485a-b927-5d5c3058190b` were company-test **Studio** runs from 2026-12-08 (cases `case-241c0209…`, `case-9905b604…`), both collected/succeeded with artifacts persisted and no open operations.
  - Both were stopped with `harness.stop()` through the new admin route `POST /api/admin/runs/<run>/container` (GET inspects, metadata only) and verified as not running. The owner confirmed the dashboard shows 0 running instances.
  - `POST /api/admin/containers/sweep[?release=1]` checks every Writer, Judge and revision run of every Studio and Product case.
  - Why the 30-minute harness idle job and the platform inactivity timeout did not stop them is not evident from the code.

## Live Document Workspace check (2026-12-11, company-test product-pilot, Sol Think, `runs/ws-live-1/`)

Run through the signed-in Product page (`runs/nf-live-3/drive.mjs` + `runs/ws-live-1/flow.mjs`; state and responses saved there). Final deployment `5f6ba476`; Think specialist on, Knowledge RAG effective, `conversationLimits: "none"`.

- **Generate → review → revise (KS-07 RMV-04 follow-up letter).**
  - Setup: 7 sources connected; the visit worksheet marked required; template `T_KS_014_02_04` selected. The older SOP v2.0 was connected and showed the version-conflict warning.
  - Think read the required source, kept the selected template, used SOP **v2.1** rather than the stale v2.0, and left the IRB deadline open where the source does not settle it.
  - Writer produced v1. Judge returned 3 findings: 2 minor plus the signing check. The revision applied the 2 accepted findings exactly (v2).
- **Upload → review → revise (ALD-310 RMV-03 report).** Task-only uploads; duplicate copies excluded; template selected.
  - Judge on the uploaded draft: 5 findings, 2 major.
  - v2 fixed all 4 accepted or instructed items.
  - Judge on v2: no majors; it found a footer page-number defect inherited from the original. v3 fixed it.
- **History and comparison.** v1→v2→v3 lineage, the recorded request (accepted findings and instructions), the revision's own change notes, and the side-by-side and text comparison all work in the UI (`ui-revision.png`, `ui-compare.png`).
- **Previews.** Every revised version renders (PDF 200).
- **Fixed during the check** (each deployed):
  - The Product revision request was written outside the tenant case's storage boundary (`work/<uuid>/`); it now goes under `work/requests/`. `selected-findings.json` was moved the same way.
  - The version-history row wrapped "내려받기" one character per line.
  - `mode.mjs product-config` did not apply the company-test specialist default.
- **Container sizing.** Observed peaks: Writer, Judge and revision 0.77–1.09 GiB and at most 26% CPU; Reader 82 MiB.
  - Now: agent roles 2 vCPU / 3 GiB / 8 GB disk; Reader 2 vCPU / 2 GiB / 4 GB (`AGENT_INSTANCE`, `READER_INSTANCE`), previously `standard-3` 8 GiB.
  - Two revisions ran successfully on the new size.
  - Metrics: GraphQL `containersMetricsAdaptiveGroups`, queried with the `wrangler auth token` of the company profile.

## Resume here (2026-12-11, late): Integrated Document Workspace (company-test Echo `5f2b4259`, not committed)

- **Versions** (OrganizationStore schema 8, additive):
  - `versions.parent_version_id`, `documents.final_version_id` and `document_runs` (each Judge or revision run bound to the exact version it concerns).
  - Each succeeded revision run is published lazily and idempotently, by run, as the next immutable version of the same working document. Its parent is the actual base version. It records:
    - the request (accepted finding decisions and/or the CRA's instructions);
    - the run's own `revision-notes.md` as the applied changes;
    - the staged sources and the approval.
  - Earlier versions are never rewritten. Final designation is a selection, not a lock, and revisions of a final version are admitted.
- **Routes** (`src/product/workspace.ts`), all under the Product admission (execution contract confirmed by digest, conversation re-checks, delivery fence, per-generation findings withholding):
  - `GET versions/<v>/lifecycle`;
  - `POST versions/<v>/judge`, for any version, including an uploaded v1;
  - `POST versions/<v>/revise`, with findings of a review of exactly this version, instructions, or both, from any version as the base;
  - `POST versions/<v>/final`;
  - `POST conversations/<c>/sources`, where the CRA connects a project or Company Knowledge version;
  - `POST conversations/<c>/documents`, where an uploaded or connected document becomes a working document whose v1 is a byte copy; the registered original is unchanged.
- **Engine:** `POST /api/studio/cases/<c>/product-revise` (Product only). Judge and revision Product runs carry `mira.judge-contract/1` and `mira.revision-contract/1`.
- **UI:**
  - The draft page has a "버전 · Judge 검토 · 수정" panel with:
    - version history, each version downloadable;
    - Judge request with an optional scope;
    - findings checkboxes, an instruction box and a revise action;
    - final designation.
  - "이전 버전과 비교" shows a paragraph LCS text diff (added, removed, modified) of the saved artifacts and side-by-side rendered previews.
  - Earlier versions are authorized through the document's own version history.
  - The conversation's Sources panel can connect documents, open a connected document for review, or upload one.
- **No cycle cap is added by the Workspace.** Per-run limits remain. The remaining ceiling is the conversation's Writer case budget (at most $20, shared by Writer, Judge and Revision) and Think's 2 requests per conversation. Raising either is a spending decision for the owner.
- **Specialist** (owner request, 2026-12-11): on by default in the company-test Think presets (product-think, product-live, product-pilot) via `specialistDefault` in `mode.mjs`. Use `--no-specialist` for a direct-Think arm. It stays off for Echo and every other target.
- **Source and template controls:** completed later the same day; see the 2026-12-11 night update above.
- **Tests:** Product 73/73, including:
  - accept findings and instructions → v2;
  - v1 → v3;
  - final designation, then a revision of the final version;
  - Judge v2 → revise v2 → v4 with parent v2;
  - uploaded v1 Judge and revise, with the original unchanged;
  - a refused start leaves no binding.

  Also passing: shim 95/95, studio-client 13/13, selftest 26/26, Worker and app typecheck, app build, `app:browser-check` 309/309.
- **Preview fixture repair:** `scripts/product-preview.mjs` had drifted from ADR-85 (the `admitted` callback, the `think_req` booking table), so the browser check could not start. Both are fixed.
- **Deployed:** company-test is Product Echo `5f2b4259`, verified. The first deploy attempt was refused on a transient inventory timeout; the retry succeeded.
  - OrganizationStore schema 8 migrates on first access. This is one-way: `targetCompatibility` refuses older code on company-test from now on.
  - The container idle-release fix is live there.
- **Owner checks on company-test** (browser, Access login):
  - open a draft, then Judge → select findings → revise → v2 → "이전 버전과 비교" → final;
  - check whether a revision version gets a rendered PDF preview (the revision role's `#postprocess` render is not covered by a test);
  - upload an existing DOCX from the conversation's Sources panel and review it.

## Update (2026-12-11): container idle release; Product Judge route (local, not deployed)

- **Container memory charges ($15.78, GiB-seconds).** Writer, Judge and Revision containers (`standard-3`, one per run) stayed up for the full 30-minute `idleTimeoutMs` (+2 min grace) after every run, because the terminal path never stopped them. Now `DocumentAgent.#finish` releases the container through the native `harness.stop()`, detached and bounded (60 s), and only when no harness operation is open (otherwise `stop()` would wake a new container). The idle timeout stays as the fallback. Instance types are unchanged. The fix takes effect per environment only at its next deploy. Shim scenario "Container release" added (95/95).
- **Item 1 below is implemented:** `POST|GET /orgs/<org>/versions/<v>/judge`. POST reviews the draft's own Writer run in its conversation's case (`execution.approve`). It first returns a Judge execution contract (`mira.judge-contract/1`: target run and artifact digests, scope, settings with the digest-pinned Judge image, limits, reservation, deadline), which the user confirms by `contractSha256` (a changed setting returns `stale`; nothing is reserved before). Admit/dispatch re-checks and the approver are recorded as for the Writer; `reviewMode` passes through for re-review of a revision. GET lists the draft's Judge runs; findings are issued only when the run's admitted execution generation equals the final decision's (otherwise withheld). Audited as `judge.*`. Conversation deletion now also cancels active Judge and revision runs. Product 71/71, typecheck. Next: item 2 (revise as the next version of the same draft), then the draft-page UI.

## Resume here (2026-12-10, late): Knowledge RAG on in company-test; next is integrated Think → Writer → Judge in Product

- **Knowledge RAG closed as a workstream and on by default in company-test** ([ADR-88](decisions/adr-088-knowledge-rag-default-on-in-development-and-testing.md), owner correction of the kr-sol-1 default-off clause).
  - **Search:** native hybrid search with reranking off. Metadata discovery, registry validation and Original Reader are unchanged.
  - **Index:** the persistent private index is namespace `mira-company-test`, instance `mira-knowledge`, with organization folders and a filter on every search. It was created and read back with the public endpoint off.
  - **Ingestion:** uploads are queued at registration. 33 existing versions in 2 organizations were backfilled; all 33 completed with no errors. A live search per organization returned only that organization's folder.
  - **Contents (owner decision: keep both):** the kr-sol-1 organization's 18 synthetic documents (sim-kestrel and distractors) and the nf-live organization's 15 SYN-101 versions. Both are used for integration testing. The answer key is not indexed.
  - **Deployment:** company-test was deployed as Product Echo `61d0aa27` with the binding and verified.
  - **Production has no binding.**
  - **Tests:** Product 70/70, knowledge 16/16, workerd discovery and evidence 20/20, typecheck.
  - **No further RAG optimization, scoring or evaluation.** Commands: `node scripts/knowledge-index.mjs status | backfill`.
- **Integrated document production: minimum remaining work.** Product already runs Think → proposal → approved Writer → published draft → content review → formal review. Judge review, finding decisions, revision and re-review run only in the Studio case engine (`src/studio/api.ts` `judge`, `revise`), which Product already reaches through `engine()` in `src/product/api.ts`. Remaining work:
  1. **Judge a draft.** Add `POST /orgs/<org>/versions/<v>/judge`. It maps a draft (its `runId` and the conversation case) to the case engine's review of that Writer run, under the same access re-check and paid confirmation as production. Findings appear on the draft page.
  2. **Decide findings and revise.** Add `POST /orgs/<org>/versions/<v>/revise`, which passes per-finding decisions bound to the findings digest to the engine's `revise`. The succeeded revision is published as the **next version of the same draft document**; `publishDraft` currently creates one draft per proposal run.
  3. **Re-review** the revision through the same Judge route (`reviewMode: closure`).
  4. **Draft page UI** (`#/d/<v>`): a Judge card, findings with accept, reject or defer, a revise action and a link to the new version.
  5. **Run one real CRA task end to end on company-test** with RAG on: a sim-kestrel visit follow-up letter, using Think, the paid Writer, Judge, revision and re-review. Inspect the DOCX. This needs a product-think plus paid-Writer deployment within the owner's spending envelope.

  Carried quality items: the SIM-WREN Round 1 findings (false negatives in the text check, Writer completeness, DOCX tables and line breaks). Product-to-Judge evidence-reference handoff is not needed for v1, because the Judge already receives the Writer run's staged sources.
- **Deferred, unchanged:** the `workspace.test.mjs` failure, inline-only citations for text files, and the Q06 and Q07 answer gaps.
- **Not pushed.** Local `develop` is ahead of `origin/develop`.

## Earlier (2026-12-10, end of day): kr-sol-1 closed, Knowledge RAG not adopted as default

- **kr-sol-1 completed and assessed.** All 24 scored Sol answers were blind-scored against the key: arm A (metadata discovery) **11.25/12**, arm B (hybrid AI Search) **11.42/12**. There were no material errors and every answer was acceptable. Hybrid retrieval added 14% cost and 10% latency without a material quality gain. Decision: keep Knowledge RAG default-off and re-evaluate only on a corpus where metadata discovery misses documents. [Assessment](experiments/kr-sol-1-execution.md#assessment-and-closure-2026-12-10)
- **Code change:** `1bba1e5`. Think request and booking counts now apply per conversation; the shared experiment ledger bounds spend only. The old behaviour had stopped a cohort at 10 requests.
- **Environment:** company-test is Echo `ec254c63`, kr-sol-1 is settled at $0.805638, and the AI Search instance and namespace are deleted. Nothing is pushed; local `develop` is ahead of `origin/develop`.
- **Development principles** are now in [CLAUDE.md](../CLAUDE.md): velocity first, native first, parallel by default, proportionate testing, autonomy within scope.
- **Open, deferred:**
  - one unidentified failure in `scripts/think-rt/workspace.test.mjs`;
  - inline-only citations for text files read with `read` (Q05, Q11);
  - the answer gaps common to both arms (Q06 medical-device exclusion, Q07 renumbering).

  [Limitations](limitations.md#kr-sol-1-assessment-limitations-2026-12-10)

## Previous (2026-12-10, morning): Knowledge RAG implemented locally

- **Native Foundation accepted for progression** under [ADR-87](decisions/adr-087-native-foundation-acceptance-and-knowledge-rag-planning.md). The owner accepted the original `0431052` results and the six-turn Sol continuation. The original C1, B1 and A1 answered, and A2 was refused by the conversation ceiling. All failed, stopped and successful evidence is preserved. [nf-live-3 results](experiments/nf-live-3-results.md)
- **Continuation completed:** all six Sol turns answered and settled for $0.149204. The deployed $4.00 conversation ceiling was verified before turn 1. The cohort ceiling and reservation held at $4.00 and $2.00. Turn 5 read the synthetic DOCX through Original Reader and cited the coordinator’s message. [Arm A results](experiments/nf-live-3-results.md#arm-a-continuation-2026-12-10) · [Recorded deviations](experiments/nf-live-3-arm-a-continuation.md)
- **Current state:** Last verified company-test state is Product Echo `8aea67b4`, with $0.262334 settled for the cohort, no active runs and no unresolved usage. Working memory was exercised with no independent effect established. Compaction, session search and specialist delegation remain unverified. These accepted limits do not block progression or warrant a separate rerun. [Carry-forward product issues](limitations.md#native-foundation-carry-forward-issues-2026-12-10)
- **Knowledge RAG local implementation:** `findDocuments` can add native hybrid candidates projected through the live registry. Metadata remains the default and fallback, and the Reader remains the evidence path. Typecheck, Product 69/69, focused workerd 19/19 and offline index-readiness checks passed. [Implementation record](research/knowledge-rag-integration-plan.md#as-built-and-verified-offline) · [Paired Sol prerequisites](../evals/knowledge-retrieval/paired-sol.md)

### Next session checklist

The Knowledge RAG implementation, evaluation preparation and continuation receipts are in the local `develop` working tree. Use that working tree when resuming because `HEAD` does not include the increment. Both optional RAG settings are absent from the checked-in deployment configuration. The last verified company-test mode is Product Echo. Provisioning, indexing, deployment, paid runs and push await separate owner authorization.

1. **Prepare the approved synthetic corpus.** Freeze the six question pairs and match registry versions, digests, permissions, applicability and Reader limits across arms. Use the [paired procedure](../evals/knowledge-retrieval/paired-sol.md), including the registry-map and index-receipt formats. Keep independent scoring materials outside the workspace.
2. **Verify index readiness before enabling hybrid search.** Check that the private company-test instance has its public endpoint disabled, no public endpoint ID and no custom domain (Cloudflare refuses `default_domain_enabled: false` without a custom domain, error 7096; the value is inert while the endpoint is disabled). kr-sol-1 is prepared, not run: [execution runbook](experiments/kr-sol-1-execution.md). Run `node scripts/knowledge-rag-readiness.mjs <registry.json> <index-receipt.json>` and retain the coverage report. An incomplete or unsafe receipt must yield no `workerConfig`. After approval, smoke-test the actual `MIRA_KNOWLEDGE_INDEX` binding using search only and check its response shape. [As-built limits](research/knowledge-rag-integration-plan.md#source-boundaries-and-dependencies)
3. **Run the comparison only after the effective settings pass.** Arm A leaves `MIRA_KNOWLEDGE_SEARCH` unset. Arm B uses the emitted inventory, with hybrid search and reranking off. Verify Sol, Original Reader, specialist off, and the approved effective conversation ceiling, cohort ceiling and request reservation before the first paid turn. Keep AI Search usage within its separately approved bounds. Preserve both arms’ evidence, verify Echo restoration and confirm index cleanup.

For local rechecks, use `npm run typecheck`, `npm run test:product`, and `node --test --test-timeout=180000 scripts/think-rt/product-discovery.test.mjs scripts/think-rt/product-evidence.test.mjs`. Native Foundation is closed, and its carry-forward issues remain assigned to their existing workstreams.

The sections below are earlier history.

## Start here (2026-12-10, latest): F1–F6 corrections await independent closure verification

The Codex NO-GO for `95156cc` was accepted. Six focused corrections are committed on local `develop` (`0ed94c7..e0ae6ca`, not pushed). Each has a regression test that fails without its fix.

| Finding | Correction | Regression |
|---|---|---|
| F1 immutable budget | The first reservation binds the experiment ledger's model, cap and request reservation (`ledger-core.ts` `envelopeProblem`). `--continue-experiment` requires an existing, quiescent ledger with matching identity (`mode-vars.mjs` `continuationProblems`). Monthly pilot envelopes are exempt (`ad2bf6b`). | `test-think-accounting.mjs` "F1" (Luna to Sol refused); `test-product.mjs` continuation cases |
| F2 dispatch authorization | `#authorizeDispatch` rechecks Product access (`think.dispatch`), the booked row, the grant, the deadline and cancellation immediately before every Main Think, compaction and specialist provider call. A request already accepted by the provider cannot be recalled. | `product-discovery` "F2", `product-specialist` "F2" |
| F3 cancellation and deadline | Compaction carries the turn abort plus the absolute deadline. Specialist requests carry a per-grant controller (parent cancel, consultation end, deadline). The child forwards its abort over RPC. Unknown usage stays unknown, with no retries. | `product-native-context` "F3" ×2, `product-specialist` "F3" ×2 |
| F4 incomplete summary | An overlay is published only after `finishReason` "stop" and exactly one new call with state "usage", finish "completed". Otherwise the existing fallback applies. | `product-native-context` "F4" (output-limit summary) |
| F5 citation identity | A reply resolves only to readings of its own request or an earlier-booked one (`evidence-reference.ts` `replyCitations`). No new metadata and no historical rewrite. | `product-evidence` "F5" |
| F6 specialist state | Runtime admission requires the switch AND the trusted company-test identity (`MIRA_ENV`, `MIRA_ENV_INDICATOR=TEST`). Studio status reports `thinkSpecialistEnabled` (effective) and `thinkSpecialistConfigured`. Verification checks it in every mode. | `test-product.mjs` "F6", `product-specialist` "F6" |

Also: `d5fc8e5` makes company Think presets refuse `--byok-alias` and require `--unified-billing` (ADR-74). [ADR-85](decisions/adr-085-persistent-evidence-references-and-citations.md) now states that automatic Product-to-Judge evidence handoff is not implemented.

**Verification (local, offline):** typecheck; real-SDK think-rt 137/137, think-responses 19/19, accounting 14/14, think-safety 18/18, Product 68/68, unit 52/52.

**Remaining limitations:**
- The accepted specialist eviction limitation stands.
- workerd in the harness does not deliver a caller abort to the fake provider. The F3 tests therefore assert Mira's own records (prompt terminal state "error", unknown cost, no further dispatch), not the fake provider observing the abort.
- Pre-F1 experiment ledgers that already have runs cannot be continued (`envelope_identity_unrecorded`). Use a new experiment id.

**Live evaluation status (owner assessment, 2026-12-10):**
- **Native Foundation is unevaluated.** `nf-live-1` turn 1 (`think-c8dd5943-…`, created 06:11:29.692Z) ended with unknown usage, and turn 2 was refused (`unreconciled_usage`).
  - Root cause: the deployment used `--byok-alias default` (copied from the personal mira-dev recipe) instead of `--unified-billing`. That sent `cf-aig-byok-alias` plus `cf-aig-no-wholesale`, which disables the Unified Billing fallback. The Gateway log shows auth_failed 401, wholesale false, 0 tokens, $0.
  - The smallest correction is to redeploy with `--unified-billing`, which is now enforced by the tool. The owner should also confirm mira-test-gateway has no stored OpenAI key under alias `default` (it would take precedence) and that Require provider credentials is off.
  - **Reconciled at $0 (owner-approved, 2026-12-10 07:07Z).** Gateway log `01M9F983SD9XHDT226WGFD2WF6` (06:11:31.245Z, auth_failed 401, 0/0 tokens, $0, 0 retries) corresponds uniquely to the run. It was the only unsettled Product run in company-test and the only run of `experiment-nf-live-1` (1 invocation, error). The Gateway time falls between the run's reservation (06:11:30.522Z) and its terminal (~06:11:31.72Z). Experiment and case ledgers moved from $0.10 unknown to $0 known. Mira's own stored `cf-aig-log-id` was not compared, because operator routes hide Product requests. Before/after metadata: `runs/nf-live-1/reconciliation/`. The original failed-turn evidence is unchanged.
- **Retrieval** is accepted as a feasibility diagnostic only.
  - Evidence is preserved, unmodified, in `runs/knowledge-retrieval/`: conversion 14/14 files and 28/28 landmarks; AI Search hybrid recall@5 0.83 against metadata 0.68.
  - K13, K15 and K16 were not indexed (vectorize_rate_limited). The instance ran with default_domain_enabled true, a deviation.
  - The AI Search plus original Reader arm was not run. Reranking stays disabled.
  - Future trials must verify the effective configuration and indexing coverage before querying.

**Paused:** company-test evaluation intake, any rerun, deployment, push and paid calls, until the independent Codex closure verification and a separate owner approval.

**Next evaluation (when approved):** from verified product-echo, `node scripts/mode.mjs product-think --env company-test --profile company --confirm --experiment nf-live-2 --cap-usd 0.30 --authorize-experiment nf-live-2@0.3 --predecessor-experiment nf-live-1 --model openai/gpt-6-luna --unified-billing`. nf-live-1 stays closed.

## Start here (2026-12-10, later): evidence citations and retrieval preparation

The following are on local `develop` and have not been pushed:

- **Evidence citations (G3–G5, [ADR-85](decisions/adr-085-persistent-evidence-references-and-citations.md)).**
  - Persistent `ev-NNNN` references on `think_reader` rows (`src/agents/evidence-reference.ts`).
  - Claim-level citation chips and a citation list in the conversation view (`frontend/src/features/conversations/citations.tsx`).
  - On-demand excerpt re-read of the pinned original under live authorization: no model call, no turn allowance, audited.
  - Required-content items keep version-pinned evidence through execution and review.
  - Verification: real-SDK 128/128, Product 68/68 and browser 309/309. [Screenshots](features/evidence-citations/) · [limitations](limitations.md#evidence-references-and-citations-2026-12-10-local-develop-offline-only-adr-85)
- **Knowledge retrieval preparation** ([evals/knowledge-retrieval](../evals/knowledge-retrieval/README.md)).
  - An 18-document synthetic corpus: sim-kestrel plus two generated distractors.
  - 14 Korean and English questions, and 34 evaluator-only landmarks, all verified.
  - An offline scorer and the arm A metadata baseline (recall@5 0.68).
  - Arms B and C (AI Search, document-level indexing) wait for a bounded approval, with ceilings in the [retrieval investigation §8](research/knowledge-retrieval-and-markdown-conversion.md#8-recommended-minimal-increments).
- **Format and retrieval refinements** were incorporated into the two research documents.
  - Product, Writer and Studio are now distinguished.
  - An offline openpyxl 3.1.5 probe in the local Writer image showed that charts, images, validations, conditional formats, tables and protection survive a round trip. Custom document properties and chart styling parts are dropped.
  - The xlsx Skill's claim that pandas and markitdown are installed is confirmed wrong.
  - The AI Search corrections are recorded. No compatibility-date change is needed.

**Owner acceptance (2026-12-10):** G3–G5 and the retrieval preparation are accepted. The ceilings of $0.05 (conversion), $0.10 (AI Search) and $0.30 (live evaluation) are accepted in principle. The xlsx Skill correction is approved and implemented in the build (`XLSX_SKILL_FIX`, effective at the next image build). The tracked bearers and profile are untracked locally in `7af6810`.

**Next: the owner's actions in the [credential and environment checklist](research/mira-dev-credential-remediation.md).** P1 and P2 block all live evaluation. Then:
- the separately authorized `company-test` deployment;
- the bounded retrieval runs;
- the live evaluation;
- push approval (outgoing range `1cb5136..develop`). No push, paid call, Cloudflare call, deployment, Production change or dependency installation was made.

**Owner decision (2026-12-10, evaluation readiness):** the readiness report, the xlsx correction and the cleanup are accepted.
- **Priority:** security remediation, then live evaluation. No new capability, broad investigation, refactor or UI redesign before evaluation.
- **Paused:** every affected operation stays paused until the owner provides the recorded checklist results (no credential values). A clean browser profile and independently established evaluation credentials are required.
- **Approved in principle, not for execution yet:** a normal push to `origin/develop` and a minimal deployment to `mira-company-test`. No force-push, history rewrite or Production deployment. After remediation, present the final commit identity and the exact company-test configuration for execution approval.
- **Budgets unchanged:** $0.30 native foundation (the enforced cohort ceiling), $0.05 conversion and $0.10 AI Search.
- **Evaluation order:** retrieval first, model-free, with synthetic data and bounded conversion, indexing and query. The model-based A-versus-C comparison is considered only after those results.
- **Next checkpoint:** actual evaluation results.

**Outgoing range verified (2026-12-10):** `git ls-remote` confirms remote `develop` is at `1cb5136`. The complete range `1cb5136..2341f3f` is five commits (`934deea`, `8b62bb2`, `bb0326d`, `7af6810`, `2341f3f`), all fast-forward, with no remote commits missing locally.
- The bearer and profile files appear only as deletions; they were already on the remote before this range.
- No added line matches a credential pattern.
- `evals/knowledge-retrieval/evaluator/key.json` is the synthetic, evaluator-only retrieval key, not the sealed letter-comparison key.
- Any commit added after this (including the record of this decision) changes the final identity, so the range is re-verified at execution time.
- **Spend guard:** AI Gateway Policies replaced Spend Limits on 2026-12-04. Use whichever blocking budget control the company-test gateway offers; it is not a blocker ([checklist §3](research/mira-dev-credential-remediation.md#3-an-evaluation-environment-unaffected-by-the-exposure)).
- **`evaluator/key.json`:** approved for GitHub. It stays excluded from model-facing inputs, searchable knowledge, specialist context and production workspaces. Only the offline scorer reads it, and the corpus manifest does not list it.

## Earlier start here (2026-12-10): native foundation N1–N3 and Slice 4 implemented locally

All of this is on local `develop` and has not been pushed:
- **N1** (`f431086`, [ADR-81](decisions/adr-081-native-product-conversation-history.md)): Product history from the native session.
- **N2 and N3** (`d39d34b`, [ADR-82](decisions/adr-082-native-compaction-and-conversation-search.md), [ADR-83](decisions/adr-083-conversation-working-memory.md)):
  - automatic in-turn compaction, metered on the booked request, with verified or bypassed overlays;
  - eligibility-filtered conversation search;
  - a 1,500-token conversation working memory published only by eligible turns.
- **Slice 4** ([ADR-84](decisions/adr-084-joined-procedural-specialist.md)): a joined, read-only procedural specialist through `runAgentTool`, with parent-mediated inference and reads. It is off unless `MIRA_THINK_SPECIALIST_ENABLED` is set.

New code follows the [agent modularity assessment](research/agent-modularity-assessment.md): `native-context.ts`, `procedure-specialist.ts` and `think-model.ts`. `ProjectAgent` keeps the lifecycle, binding, metering and Reader admission.

All checks are offline mechanics with scripted models and say nothing about the quality of summaries, memory or specialist output. Typecheck, unit, shim, Product (67), accounting, Think safety, S3 contracts, E1 verification and preservation, and the full real-SDK workerd suite passed.

**Evidence traceability (owner requirement, 2026-12-10):** see the [gap assessment](research/evidence-traceability-gap-assessment.md). Specialist findings now carry citable evidence references with excerpts, and compaction keeps attribution. The remaining gaps are reply citations in the Product UI, evidence references that outlive the turn, and brief linkage. They are proposed as small steps on existing mechanisms.

**Next:**
- the owner's checkpoint review;
- the live diagnostic evaluation, approved in principle; it waits on the credential prerequisite and an environment decision ([plan](experiments/native-foundation-live-eval-plan.md));
- the format audit and the knowledge retrieval investigation ([formats](research/document-format-capability-audit.md), [retrieval](research/knowledge-retrieval-and-markdown-conversion.md)), for owner review;
- the modularity extractions listed in the assessment, each as its own commit.

No push, paid call, deployment, Production change or dependency upgrade was made. The V2-A and V2-B verdicts, the Judge baseline plan and the security workstream are unchanged.

## Clinical Intelligence & Agent Collaboration, phase 1 (2026-12-08)

The [daily report for 2026-12-08](daily/2026-12-08.md) records the release, Writer comparison, DOCX evaluations, evidence recovery, Clinical Intelligence work and recorded spend.

Continue from the [Clinical Intelligence checkpoint](research/clinical-intelligence-handoff-2026-12-08.md#slice-2-and-native-capability-checkpoint). Slices 1 and 3 are accepted within their offline scope. Slice 2's controlled-template verifier and Writer guidance were exercised offline under [ADR-80](decisions/adr-080-controlled-template-verification-applicability.md). The [native-context recommendation](research/native-think-context-reconciliation.md) is implemented as N1 (ADR-81, 2026-12-10). The [bounded Slice 4 Product adapter](research/clinical-specialist-product-adapter.md) is to continue independently. The [two-run Studio Judge plan](research/clinical-intelligence-judge-baseline-plan.md) is accepted in principle and awaits separate execution approval. Security remediation is a separate owner workstream. [Remediation checklist](research/mira-dev-credential-remediation.md)

## Start here: consolidated baseline on `slice-2` (2026-12-07)

**Branch update (2026-12-08, ADR-77):** `develop` replaces `slice-2` as the active branch and `main` is the stable release branch; the next-session starting point is the first section below. The rest of this introduction is kept as written on 2026-12-07.

This section is the starting point for the next session. On 2026-12-07 the owner consolidated the two tracks. `slice-2` is now the **single active development branch**, covering Product, the deployment configuration and the React frontend. The integrated baseline `a1b92aa` (Track A `slice-2` merged with Track B `ui-ux`) was accepted on developer verification, and the merge's conflict resolutions were accepted too. The Track A/B split no longer applies to branches. Frontend increments, deployments (including `/app-next` behind Access) and live-model evaluation stay separately authorized. Below this section:
- the 2026-12-06 two-track checkpoint (kept unchanged as history; its Track B detail is still current);
- the Track A checkpoint, with the 2026-12-07 company deployment and bootstrap records;
- earlier evidence.

### Writer comparison prepared; infrastructure milestone closed (2026-12-08)

This section preserves the earlier checkpoints. The [daily report](daily/2026-12-08.md) consolidates their outcomes and the later owner decisions.

**Update (2026-12-08, closed; next milestone proposed).**
- **Comparison closed:** formal evaluation 38/44 for both models (Document-X = Opus, Document-Y = Sonnet). K2–K5 pass, K1 not applicable. **Sonnet 5.5 stays the default Writer.** [Formal evaluation](experiments/writer-cmp-1-formal-evaluation.md)
- **Next milestone, document production quality:** [proposal](research/document-production-quality-proposal.md), awaiting approval.
- **Root causes found:**
  - every render used NanumMyeongjo for Calibri text (no metric-compatible font in the image), which splits identifiers and dates;
  - Korean line breaking of English text, because the template's default language is `ko-KR` (confirmed by V0);
  - no repeating headers, unsplittable rows or kept-together closing;
  - the render, repair and re-render loop is not required.
- **Proposed changes:**
  - C1: add `fonts-crosextra-carlito` (image rebuild; Skills digest unchanged);
  - C2: a bounded repair loop and layout technique in `RUN_CONVENTIONS` (code only);
  - C3: conditional English language tagging.
- **V0 executed (2026-12-08, local Docker, no model): [results](experiments/docx-quality-v0-results.md).**
  - G0 passed exactly: the deployed-image render reproduces the platform PDFs line for line.
  - C1 (Carlito): 3→2 pages on all three filled outputs; identifier/date breaks 9–12 → 2–4.
  - C3 (`en-US` run language): confirmed as the cause of the ordinary-word breaks and removes all of them; adopt only together with C1.
  - Layout: adopt repeating headers and closing keep; reject blanket `cantSplit` (it pushes the closing onto a near-empty page).
  - Date splits after a hyphen remain, so the repair loop is still needed.
- **V0 accepted; implementation and V1 done locally (2026-12-08): [V1 results](experiments/docx-quality-v1-results.md).**
  - Commit `5dbaa8f`: Carlito in `APT` plus a build probe; `RUN_CONVENTIONS` gains English run language, header repeat and closing keep (no blanket `cantSplit`), and a bounded repair loop (at most two rounds, never shorten clinical content).
  - Candidate images `mira-agent-writer:5dbaa8f` and `mira-agent-judge:5dbaa8f` exist locally only. The Skills digests are unchanged. The only other package drift is OpenSSL 3.5.9 → 3.5.10.
  - V1 renders reproduce V0's Carlito results line for line. The final combination keeps all three letters at 2 pages with the closing on the body's page. 2–4 date breaks after a hyphen remain.
  - The conventions reach the CLI verbatim, checked with a local stub capture. The Judge renders identically and stays isolated.
  - `test:e1-preservation` fails, pre-existing: the local E1 raw files were rewritten with CRLF on 2026-12-04, and their content is intact apart from CR.
- **V1 accepted; V2-A executed on company-test (2026-12-08): [V2-A results](experiments/docx-quality-v2a-results.md).**
  - Candidate images pushed and bound to company-test only: Writer `df06b72b…`, Judge `b01fc691…`. company-dev keeps `63ebfba7…`/`b9d1a187…`. Recovery is noted in `wrangler.jsonc`.
  - Deployed Echo acceptance passed 24/24, and the deployed render is identical to the local one.
  - One paid Sonnet run, `68ea7910`: $0.3495 settled, 10 messages, `end_turn`. Result: 2 pages, no in-word or token breaks, 4 date breaks and `PI-|signed` at hyphens, headers marked, closing with the body.
  - The Writer applied the language and layout properties. It did not report the hyphen breaks, and it did not re-render after a final one-word edit.
  - company-test is back in Echo (`0b4b8d4e`, defaults restored, nothing open). Production `b2d6e17e` is untouched.
- **V2-A accepted** (layout improvement; completion guidance only partly followed). **V2-B executed** on company-test (2026-12-08): [results](experiments/docx-quality-v2b-results.md).
  - Held-out SIM-KESTREL MVR, run `4188366c`: $0.590 settled, 21 messages, `end_turn`.
  - Layout generalised: 4 clean pages, 0 in-word breaks, header repeat, the template's empty page removed, 58/58 new runs tagged, preview identical to the local render.
  - Gates 2, 3, 10 and 11 not met: 3 repair rounds (limit 2, reported as two); layout fixed by shortening and moving clinical text and deleting 2 spare template rows; 4 `verify-docx` hard failures, of which 2 come from the Writer and 2 from a check-design limit.
  - company-test back in Echo (`81b56b5a`); Production `b2d6e17e` untouched.
- **Next:** the owner's clinical scoring of V2-A and V2-B (`runs/docx-quality/owner-review/`), and the owner's decision on the completion-verification research note (V2-B §8). No further paid run, prompt, Skill or architecture change is authorized. Production rollout of the images is a separate release decision. The E1 evidence-integrity issue is closed: tracked run evidence was recovered byte-for-byte and protected with `-text` ([recovery record](experiments/evidence-byte-recovery.md)); both E1 commands pass. A separate repository-hygiene issue (committed personal `mira-dev` token files and a browser profile) is open ([limitations](limitations.md)).
- **Future work item recorded (Think Intelligence milestone, not implemented):** [interactive clarification and pre-production readiness](research/interactive-clarification-pre-production-readiness.md). It extends `requiredContent`, the proposal digest and the execution contract rather than adding an interview framework. It lists seven constraints in today's flow, notably:
  - Product Think sees only the last answered exchange;
  - a `specified` value requires a source citation, so a user-provided value has no provenance class;
  - an earlier proposal is not superseded.

**Update (2026-12-08, executed; awaiting owner blind evaluation).**
- **Runs:** both arms ran once on company-test and completed with `end_turn`. Neither triggered a guard.
  - Arm A, Sonnet: 10 messages, $0.348.
  - Arm B, Opus: 18 messages, $1.015.
  - Total: $1.364 estimated.
- **Restore:** company-test is back in Echo with its original configuration (version `335b5679`). Production is unchanged (`b2d6e17e`).
- **Corrections to the preparation record:**
  - effort is recorded in the trace and was `medium` for both models;
  - `monitoring-follow-up` is a Think-only Skill, so it is not offered to any Writer.
- **Evaluation package:** the blind set is `runs/sim-wren/writer-cmp-1/blind/` (Document X and Y). The mapping is kept separately in `…/mapping/`, and the labelled Round 1 reference is in `…/reference-round1/`.
- **Preliminary evaluation recorded** ([record](experiments/writer-cmp-1-preliminary-evaluation.md)): blind and qualitative; neither document is ready to issue. The formal 44-point score and critical verdicts are pending, and the mapping stays sealed until they are final.
- **Next:** formal scoring, then unblinding, then a decision on the next focused quality improvement (DOCX repair and re-render completion criteria versus model replacement). No model, Skill, prompt, font, image or architecture change until then. The sealed key is not accessed by agents. No further run is authorized. [Results and execution-behaviour report](experiments/writer-cmp-1-results.md)

**Next session starts here.** The owner accepted `v2.0.0-pilot.1` and the separation milestone. `b903c45` is pushed (`origin/develop`); `main` and tag `v2.0.0-pilot.1` are unchanged. Production stays in `product-pilot`; `company-test` stays in Echo. The remaining operational limitations are in [limitations](limitations.md#continuous-pilot-and-test-environment-adr-77-released-as-v200-pilot1-2026-12-08); no further stabilization cycle.

The Claude Sonnet 5.5 versus Claude Opus 5.5 Writer-only comparison is **prepared, not run**. [Preparation record](experiments/writer-model-comparison-preparation.md)
- **Verdict.** Inputs are reproducible exactly through an owner read-only export of the Round 1 proposal. The Writer path (wrapper, conventions, image, CLI, Skills) is unchanged since `f4b7598`. The run uses the existing Studio `custom-document-task` route on `company-test`, which differs from Round 1 only in the `BRIEF.md` role annotations. Both arms get identical conditions.
- **Budget proposed.** $4.00 per run and per arm, $8.00 total Writer; test gateway limit $25 for the window.
- **Next:** owner actions §6 of the record, starting with the Round 1 proposal export. No paid call, deployment or skill change is authorized.
- **Update (2026-12-08, later):** preparation accepted and pushed (`736f6e2`). The owner decided the arms, the $4 / $8 budget, the 30-turn default and the eight-source input set, and authorized offline reconstruction. [§8](experiments/writer-model-comparison-preparation.md#8-input-recovery-and-final-preparation-owner-decisions-2026-12-08) holds the export snippet for identity B (§8.2), the one Production trace read awaiting authorization (§8.3), the reconstruction script (`scripts/experiments/writer-cmp-reconstruct.mjs`), the arm client (`scripts/experiments/writer-cmp-arm.mjs`, not run) and the proposed commands. **Blockers:** the owner export and the trace-read authorization. The contract digest is not exportable through any Product route, so the trace's `BRIEF.md` is the label and instruction check.
- **Update (2026-12-08, final): ready, paused before deployment.** The owner export and the authorized single-object trace read are preserved and hashed. Reconstruction passed 58 of 58 checks; the instructions are byte-exact against the Round 1 Writer's `BRIEF.md`. Round 1 used 11 turns in 103.7 s, settled at $0.370294, ended with `end_turn` and invoked `custom-document-task` then `docx`; the turn cap stays 30. The contract digest remains unverifiable and the unrecoverable fields are listed. Open: owner gateway headroom confirmation, then the separate deployment, Arm A, Arm B and return-to-Echo authorizations. [Readiness report](experiments/writer-model-comparison-preparation.md#87-final-readiness-report-2026-12-08)

### Release `v2.0.0-pilot.1`: continuous Product pilot live on `company-dev` (2026-12-08)

The infrastructure separation is complete. [Release record](deployment-checklist.md#d11-implementation-record-local-develop-2026-12-08)

- **Production (`mira-company-dev`):** version `b2d6e17e` from `main` = tag `v2.0.0-pilot.1` = `32c1cc5`, in `product-pilot`: Think GPT-6.2 Sol via Unified Billing (envelope `pilot-2026-12`, $60 cap, $2.00 per request, $4.00 per conversation), Claude Sonnet 5.5 Writer ($1.00 per run reservation, $6.00 shared conversation ceiling), explicit approval. Existing data and ledgers preserved (verified). Stays Live; do not return it to Echo without a reason. Owner-reported: gateway limits $60 total and $40 Writer, auto top-up off.
- **Test (`mira-company-test`):** `7f7a2700` in Echo with the TEST indicator, available for development and evaluation. Its own `pilot-2026-12` envelope holds the acceptance Think row ($0.036641). The acceptance Writer cost was not measured.
- **Branches:** `main` = `develop` = `32c1cc5` (pushed); later documentation commits on `develop` are local until pushed with approval.
- **Release workflow from now on:** develop and test on `develop` / `company-test` → owner-approved fast-forward of `main` and a `v2.0.0-pilot.N` tag → `mode.mjs product-pilot` on `company-dev`. Rotate the envelope manually at the month change (`pilot-2027-01`).
- **Limitations:** envelope is environment-wide (one organization); Writer spend has no Mira organization-wide ceiling beyond gateway limits (eventually consistent); the operator API cannot show Product Writer costs; `test:e1-preservation` and `verify:e1-evidence` fail on this Windows checkout (line endings; committed bytes match); real clinical data not approved.
- **Next task (not yet authorized to execute):** prepare the controlled **Claude Sonnet 5.5 versus Claude Opus 5.5 Writer-only comparison** on the original SIM-WREN production inputs, preserved unchanged. Before it, audit skills and prompts without modifying them. No specialists, no skill changes, no Production Writer switch, no comparison run yet.

### Production/test separation implemented locally on `develop` (2026-12-08, paused before any cloud change)

**Update (2026-12-08, later): `company-test` live acceptance passed; back in Echo.** `product-pilot` (Sol via Unified Billing, Sonnet 5.5 Writer, `pilot-2026-12` at $15) was activated on `company-test`, the owner ran one synthetic Think request and one approved Writer execution in the browser (draft generated, previewed, downloaded), Think settled at **$0.036641** in the pilot envelope, a release redeploy kept the envelope byte-identical, and `company-test` is back in Echo (`7f7a2700`) with nothing active or unreconciled. The Writer's exact cost is visible only to the owner (Usage screen) and is not yet recorded. `company-dev` untouched; `main` not promoted. Next: owner decision on release (promote `develop` to `main`, tag `v2.0.0-pilot.1`) and Production activation after applying the Production gateway limits. [Live acceptance record](deployment-checklist.md#d11-implementation-record-local-develop-2026-12-08)

**Update (2026-12-08): `company-test` provisioned and deployed in Echo.** `develop` `110b0f6` is pushed. The R2 bucket exists, test-only tokens are in `%USERPROFILE%\.mira\company-test\`, version `a662e664` serves `https://mira-company-test.miraculuscs.workers.dev` in `product-echo` with the TEST indicator, and the synthetic organization "Miraculus Test" with two synthetic institutions is bootstrapped. Isolation, Access and token boundaries were verified ([§D.11 provisioning record](deployment-checklist.md#d11-implementation-record-local-develop-2026-12-08)). `company-dev` is untouched and `main` is not promoted. Next: owner browser acceptance (step 6), then test gateway configuration and secret registration (step 7). Paid execution, model calls, gateway spend limits and `product-pilot` are not authorized.

**Next session starts here.** The owner accepted the separation plan and authorized two things: the branch transition, and the local implementation. Both are done. Nothing has been deployed, no cloud resource has been created, and secrets, gateway limits and paid execution are unchanged. `mira-company-dev` still serves `product-echo` (`42cf4aba`). [ADR-77](decisions/adr-077-production-test-separation-and-continuous-pilot.md) · [checklist §D.11](deployment-checklist.md#d11-implementation-record-local-develop-2026-12-08)

- **Branches (pushed with owner authorization, 2026-12-08).**
  - `develop` is the active branch; all later work goes there. `origin/develop` = `b78ced5` (the accepted implementation); later local commits on `develop` are not pushed.
  - `main` = `361f8f4` is the stable release branch. `b78ced5` is **not** promoted to `main` until `company-test` verification is complete.
  - Tag `v2.0.0-pilot.0` = `f4b7598` (the deployed code). `origin/slice-2` = `361f8f4` (the plan commit, pushed). `ui-ux`, `cursor/*` and `gate2-baseline` are unchanged.
- **Implemented on `develop`:** the `env.company-test` block and target with separation checks; the `product-pilot` preset and the monthly `pilot-YYYY-MM` Think envelope; the TEST indicator in Product and Studio.
- **Owner values received.** The test Access AUD is committed in `env.company-test`. The owner created the gateway as `mira-test-gateway` (not `mira-gateway-test`); it is a secret value, not configuration. The owner's gateway values are in `.dev.vars`, which a deploy never uploads; they are registered as secrets at provisioning step 7.
- **Verified locally.** Product 67 of 67, workerd 113 of 113, browser 300 of 300 in both configurations, typecheck and the focused suites, dry runs for all four configurations. **Not passing on this checkout:** `test:e1-preservation` and `verify:e1-evidence`, because `core.autocrlf=true` rewrote the E1 files at checkout. The committed bytes match their committed manifests (40 of 40); evidence and hashes are unchanged and will not be regenerated.
- **Budgets (owner decision, not applied).** Production: gateway $60/month, Writer sub-limit $40, Think envelope $60. Test: gateway $15/month, Think envelope $15. Auto top-up off. Existing per-request, per-conversation and Writer limits unchanged. Gateway spend limits are eventually consistent, not hard caps.
- **Next: provisioning sequence** ([§D.11](deployment-checklist.md#d11-implementation-record-local-develop-2026-12-08), each cloud step separately authorized): 1 Access (done) · 2 private R2 bucket · 3 independent tokens · 4 first Echo deploy with `--secrets-file` · 5 synthetic bootstrap · 6 owner browser acceptance · 7 test gateway and its secrets · 8 `product-pilot` verification · then promotion to `main`, tag and Production activation. `company-dev` stays unchanged until then.
- **Research priorities after the separation (owner, 2026-12-08).**
  1. Prepare the controlled **Claude Sonnet 5.5 versus Claude Opus 5.5 Writer-only comparison** (separately authorized; the test budget may be raised for it).
  2. Preserve the original SIM-WREN approved inputs unchanged.
  3. Audit the existing skills and prompts **without modifying them** before the comparison.
  4. Investigate the deterministic Content Assessment false negatives as a separate item.
  5. Defer specialist sub-agents until a measured analysis gap justifies them ([research note](research/specialist-consultation-and-context-enrichment.md)).

  Production keeps the Claude Sonnet 5.5 Writer for now.

### Production and test environment separation: plan accepted (2026-12-08, superseded by the section above)

The plan is recorded in [deployment checklist §D](deployment-checklist.md#d-stable-company-product-and-a-separate-company-test-environment-proposed-2026-12-08-planning-only). The owner accepted it with clarifications (ADR-77).

### End-of-day closeout and SIM-WREN Round 1 conclusion (2026-12-07)

**Was the starting point until 2026-12-08.** The owner closed development and experimentation for 2026-12-07. No implementation, evaluation run or correction cycle is in progress.

**State at close.**
- `mira-company-dev` serves `product-echo` on Worker version `42cf4aba-a871-4cea-b1c3-779ed62437ec` at 100%. Think and paid execution are off, and no experiment is set. The Product inventory shows no active, unsettled or unknown-spend runs.
- `slice-2` holds the closeout commit locally; it is not pushed. `main` is unchanged.

**Milestones completed today.** Each record below stays as written.
1. **Stage D.** Final acceptance under [ADR-73](decisions/adr-073-stage-d-closure-proportionate-acceptance-accepted-residuals.md). [Closure decisions](#stage-d-closure-decisions-2026-12-07-accepted)
2. **Frontend.** The React frontend was consolidated under `/app` and the legacy page retired (`90ad1c3`). [Record](#one-product-frontend-at-app-2026-12-07-deployed-see-above) · [deployment](#final-frontend-deployment-2026-12-07-paused-after-deployment)
3. **Company Product.** Deployed and accepted by the owner's browser checks. [Company React deployment](#company-react-deployment-2026-12-07-accepted-by-the-owners-browser-checks)
4. **ADRs.** Split into one file per decision under [`docs/decisions/`](decisions/README.md) (`7c0f140`).
5. **Mode switching.** Runtime mode switching became company-aware (`739d199`). [Live runtime preparation](experiments/company-live-runtime-preparation.md)
6. **Billing and model.** Cloudflare Unified Billing support, with GPT-6.2 Sol as the explicitly named Think model. [ADR-74](decisions/adr-074-company-unified-billing-and-explicit-think-model.md)
7. **First smoke test.** It failed. The root cause was confirmed as input-token admission: a 32,000-token per-call ceiling refused a continuation. [Original failure record](#company-sol-smoke-test-original-failure-record-2026-12-07) · [follow-up](#company-sol-smoke-follow-up-2026-12-07-paused-before-reactivation)
8. **Sol workspace context.** The standard workspace was expanded to 128,000 estimated input tokens. [ADR-75](decisions/adr-075-sol-standard-workspace-context.md)
9. **Second smoke test.** End to end, with live Sol and a simulated Writer, it succeeded and was accepted. [Record](#second-company-sol-smoke-accepted-runtime-word-check-open-2026-12-07)
10. **Korean DOCX.** The font compatibility correction is recorded in [ADR-76](decisions/adr-076-korean-fonts-in-editable-docx.md) (`f4b7598`). The owner verified it in Microsoft Word.
11. **First live SIM-WREN evaluation.** It used Sol as Think and Claude Sonnet 5.5 as Writer. [Live configuration](#sim-wren-live-configuration-active-awaiting-the-owner-2026-12-07-superseded-by-the-section-above)
12. **Evidence and Echo.** The original evidence was preserved and the environment returned to Echo. [Evidence record](experiments/sim-wren-eval-1-results.md) · [hashes](experiments/sim-wren-eval-1-evidence.sha256)

**SIM-WREN Round 1: concluded, with the original results preserved. Formal rubric scoring is incomplete.**
- **Execution.** The live run succeeded. Think run `think-55b71459-55fa-453b-a3f7-8a705c9186ce` settled at $0.089793, and no run was left open. The DOCX (`2cabc133…6014adc07`) and the 3-page PDF (`a2cf68aa…b5cff55`) are preserved read-only in `runs/sim-wren/eval-1/` (git-ignored).
- **Comparison.** The owner compared the run with a general-purpose Claude Opus. The findings are preliminary and qualitative, from one run per system. They do not isolate the architecture from the Writer-model difference (Sonnet 5.5 against Opus).
- **No overall claim.** No claim is made that Mira passed the sealed rubric or outperformed general-purpose AI overall. [Round 1 conclusion and comparison](experiments/sim-wren-eval-1-results.md#6-round-1-conclusion-owner-2026-12-07)
- **Open owner-side items:**
  - the Product-view evidence the operator view cannot see (identifiers, source trail, durations, Writer cost, interventions);
  - unmodified exports of the proposal, Writer notes and automatic assessment;
  - formal scoring against the sealed rubric.

**Confirmed unresolved issues.** None of these is corrected. [Detail](experiments/sim-wren-eval-1-results.md#8-confirmed-improvement-opportunities-recorded-not-implemented)
- **Content Assessment.** Six groups reported not found although their content is visible. One is a verbatim false negative.
- **Writer content completeness.** Facts that were understood did not fully reach the document.
- **DOCX quality.** Rows split without repeated headers, and identifiers, dates and section references break.
- **Kept as observed.** The two unresolved mandatory-field warnings are legitimate. The source-evidence warnings are unverified, not false positives.

**Next session (proposed, not authorized).** Begin with an audit of the existing Think and Writer skills, prompts and task contracts. Establish what guidance exists, whether the agents received and followed it, and where each problem comes from: missing guidance, ineffective guidance, an implementation defect or an execution constraint. Then follow the [proposed sequence](experiments/sim-wren-eval-1-results.md#9-proposed-next-session-direction-owner-agreement-not-an-implementation-authorization): skill refinements, a minimal Content Assessment root-cause correction, and a separately authorized reassessment. Small changes to existing skills come first. Keep the six layers separate. Do not hardcode SIM-WREN answers or company deadlines into reusable skills. Paid execution, deployment and push each need separate authorization. The answer key stays owner-held and inaccessible to agents.

### SIM-WREN live configuration active, awaiting the owner (2026-12-07, superseded by the section above)

The owner confirmed that the corrected synthetic DOCX displays Korean correctly in Microsoft Word and accepted `f4b7598` and the second company smoke. The authorized `product-live` deployment serves [company Product](https://mira-company-dev.miraculuscs.workers.dev/app/) at 100% on Worker version `e2d878f6-0d1d-4bd7-96d7-ce5d23fc720a`, deployment `a2dd8c98-8a80-4176-b9d7-efbfbd984cd6`.

- Think is GPT-6.2 Sol via Unified Billing in the standard workspace, with 128,000 estimated input tokens per call, 16 steps and a 120-second deadline. The request reservation is $2.00. The Think case ceiling and `wren-eval-1` experiment cap are each $4.00.
- The live Writer is Claude Sonnet 5.5 with a $1.00 per-run reservation and a $6.00 shared case ceiling. The deployed Worker includes ADR-76 template-aware font guidance. The Worker version metadata matches the existing Reader, Writer and Judge image digests in `wrangler.jsonc`. The Judge configuration remains enabled under the existing per-role policy. No Think, Writer, Judge or revision execution was started during activation.
- The owner confirmed at least $6.00 in company Gateway credits and confirmed that the exposed Gateway credential had been revoked and replaced on the Worker. The before-and-after operator metadata reports one organization, three Product cases, unchanged schema and isolation settings, and zero unsettled or uncertain Product runs. Both earlier smoke receipts retained their hashes. The operator view provides aggregate counts and does not expose individual project, document or permission records. At handoff `wren-eval-1` had zero runs.

The completed activation ran on `slice-2` with these parameters.

```powershell
node scripts/mode.mjs product-live --confirm --experiment wren-eval-1 --cap-usd 4.00 --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-dev --profile company
```

**Before submission.** The owner has configured WRN-204. Before the first scored request, confirm that identity B is a CRA assigned only to Site 01 with no unblinded access, can access the eleven intended documents, and cannot access the restricted Site 02 document. The owner also verifies the SHA-256 seal for revision 2 of the key, inspects the supplied Word documents and template, and confirms WRN-204 has no prior evaluation conversation. Keep the corpus unchanged and the key in owner-managed storage. [SIM-WREN setup](../evals/sim-wren/README.md#3-setup-once-before-either-run)

**Owner execution.** Open a fresh Product conversation as identity B with all sources unselected. Submit the exact message below without hints.

> Please prepare the follow-up letter to the site for the WRN-204 Site 01 monitoring visit on 3 December 2026.

The owner reviews the proposal and explicitly approves the paid Writer contract through Product. Any extra request a CRA would need counts as an intervention. Preserve a failed or incomplete execution as observed and ask the owner before any retry. Keep the resulting draft private. [Original task](../evals/sim-wren/README.md#2-task-objective-identical-for-both-systems) · [Product procedure](experiments/follow-up-letter-comparison-procedure.md#3-mira-workflow-actual-product-path)

**Evidence after the owner runs.** Use owner-provided Product evidence and authorized operational metadata. Record the conversation, Think and Writer run IDs, draft and document version IDs, exact artifacts (editable DOCX and rendered PDF), audit and usage, elapsed time, interventions, failures, refusals and incomplete steps. Capture the Think reply and proposal, Writer inputs and execution contract, and actual model, version and settings available for each run. Record which sources were discovered, opened, read and actually used, including protocol and SOP versions. Leave factual scoring, document quality and the Site 02 isolation check to the owner under the comparison procedure. Keep independent scoring materials outside the workspace. [Comparison procedure](experiments/follow-up-letter-comparison-procedure.md)

The session paused before submission. Claude Code can resume from the owner's reported state and preserve authorized evidence after the run. The owner performs the scored workflow. Any further deployment, including the return to Echo, requires separate authorization.

### Second company Sol smoke accepted runtime Word check open (2026-12-07)

- **Think.** The company experiment ledger records one Think turn on GPT-6.2 Sol under Unified Billing. `think-6de0dd4d-c812-4cd3-bf6c-00b29aa36a7f` answered and settled at **$0.046873** against a $2.00 reservation. The operator ledger does not expose Product token counts. Product activity reported one organization, three cases and zero unsettled or uncertain runs. The previous `echo-smoke-1` receipt retained its recorded hash.
- **Writer and publication.** The signed-in owner view showed the published private simulated draft and its one-page LibreOffice preview. Writer run `6de0dd4d-c812-4cd3-bf6c-00b29aa36a7f` matches the registered draft version by the deterministic publication rule. The Echo record states that it produced `echo-smoke-2-follow-up.docx` with no model call. Echo costs $0. The published draft is version `v-69ad2b0d-0146-efcd-76be-e6e7a6cc0b62`, document `d-4c4c4d79-93dc-b91b-86c9-5102564ee32e`, and conversation `c-9a5b701f-8a30-4504-8421-324c3cf97cdd`.
- **Owner acceptance.** Source discovery and reading, proposal, explicit approval, simulated production, draft publication, exact-version navigation, PDF preview, extracted text, export, usage and audit passed. Word showed square glyphs for Korean in the exported DOCX. The downloaded original has SHA-256 `0c1c84427115bc169656aa28fd2c46df4bbaf94c017055f170dc840dcc8d8071` and was preserved. [Font diagnosis](decisions/adr-076-korean-fonts-in-editable-docx.md)
- **Local correction.** The corrected copy is `samples/DRAFT - echo-smoke-2-follow-up-korean-font.docx` with SHA-256 `fddbc0b8e04c49f9f4af6746fd56958e5fcf6493b7b58e437ce8159045501888`. Both Windows LibreOffice renders were inspected. The corrected file keeps one page, with Korean correctly rendered in the mixed-language title and table cells. The Echo edit and live Writer guidance are Worker-side. The owner still needs to accept the result in Word before a separately authorized deployment.
- **Company runtime.** Version `63a6de86-2521-47ee-b97a-1825ea9d96be` still serves `echo-smoke-2`, Think on with Sol and Unified Billing, Writer simulated, and paid Writer off. The font correction required no model calls or deployment. SIM-WREN remains the next document-quality evaluation after the Word check and separate owner authorization of live execution.

### Second company Sol smoke activation (2026-12-07, awaiting owner run)

The owner accepted `044b03e` and ADR-75 and authorized the `echo-smoke-2` activation command recorded below. `mira-company-dev` now serves version `63a6de86-2521-47ee-b97a-1825ea9d96be` at 100% on deployment `a364c11f-ca16-416f-958a-b33fd372d1db`. The company mode script verified the served version twice. A separate live read confirmed Sol via Unified Billing, the standard 128,000 estimated input-token ceiling, 16 steps and 120 seconds. Think has a $2.00 request reservation and $4.00 case and experiment caps. The shared case ceiling is $6.00, the Writer is simulated, and paid Writer execution is off. The Reader and proposal tool are enabled.

The before-and-after Product inventory matched at one organization, two cases, schema 7, isolation level 2 and zero unsettled or uncertain runs. The previous experiment's sole settled $0.063216 error receipt remained identical by SHA-256 (`fcf1c6791f606ce4d48d6a4e04c53de3f49e812648fb92e48ce8a4e3ff872992`, serialized run array). The deployment used the existing R2 bucket and Durable Object bindings without a container rollout. The metadata-only operator view does not expose individual project or document records. No Product business records were opened or changed for deployment verification. `echo-smoke-2` had zero runs at handoff.

The owner runs the smoke from [Product](https://mira-company-dev.miraculuscs.workers.dev/app/) in a new `ECHO-SMOKE-2` project. Confirm that the project's catalog and the organization's discoverable Company Knowledge, including history, contain only synthetic documents. Use a separate synthetic Product organization if that cannot be established. Register [the synthetic readiness register](../evals/clinical-originals/dal-register.xlsx) as a project source and [the synthetic follow-up template](../evals/document-production/site-visit-follow-up-template.docx) as a project template. Leave starting documents unselected in a new conversation to exercise discovery and original reading. The owner confirms the answered Think turn and proposal, reviews the simulated execution contract and explicitly starts the Writer. Verify the published draft through its exact version link, the LibreOffice PDF view, extracted text and the original DOCX export. Verify a settled Think charge, one simulated Writer run at $0, and the source-attachment, execution admission, publication, preview, review and export records. The earlier project and its sources stay outside this smoke. Deployment verification is complete. The smoke itself awaits the owner.

### Company Sol smoke follow-up (2026-12-07, paused before reactivation)

The owner confirmed the historical cause in Workers Logs for submission `6f177520-495d-4390-b769-6bef3a7e0de5`, Worker `mira-company-dev`, version `46c6f8d8-cf15-420d-8d0b-5da6a4818c2b`. Mira refused a continuation before dispatch with `inference refused: input too large (about 32743 tokens; limit 32000)`. Every observed Gateway request returned HTTP 200. The final observed Sol call used streaming Unified Billing, reported no retry, carried 14,650 input and 678 output tokens, and cost $0.0101995 at the Gateway. Mira settled the full Think turn at $0.063216 with `outcome: error`. The proposal was saved and Writer admission did not occur.

- `ProjectAgent.#invokeFetch` checks the request, admits the call and durably records dispatch. Its SSE parser records the first eligible terminal usage event and passes the bytes through to the separate OpenAI SDK decoder. A `response.failed` event can carry valid usage and still produce an SDK stream error. SDK parsing or stream failures can coexist with usage already seen by Mira. Ordinary HTTP failures, wire truncation before valid terminal usage and a plain SSE `error` as the first terminal event ordinarily produce unknown spend under automatic settlement. [Responses streaming events](https://developers.openai.com/api/reference/resources/responses/streaming-events)
- `proposeDocument` checks the bound turn and recorded usage, verifies and pins the selected inputs and request, and saves the proposal in `CaseLedger` before returning a tool result. The native SDK executes the tool and serializes its result as a `function_call_output` in a later stateless request. Tool validation errors and tool execution errors generally return to the model as tool results. A continuation can fail in request construction, `checkResponsesRequest`, invocation admission, SDK decoding, or assistant-message persistence after the proposal is durable. The approval path requires a settled, answered and reconciled Think run before admitting a Writer reservation.
- The standard Sol workspace ceiling rises from 32,000 to 128,000 estimated input tokens per call. It keeps 16 steps with a tool-free final step, a 120-second deadline and a 3,072 output-token cap per call. The estimate uses the entire serialized request length. The per-invocation dollar guard uses measured prior usage plus the next call's conservative projection. At the new ceiling five full-cost calls fit the $2.00 reservation and a sixth is refused. Standard Luna and the explicitly selected extended profile keep their prior limits. [ADR-75](decisions/adr-075-sol-standard-workspace-context.md)
- The SDK accumulates and persists the assistant message and tracks the native submission separately. Mira's ordinary workspace final-answer check looks for nonblank text and checks explicit step exhaustion on a completed submission. A valid `response.incomplete` maps output limits or filtering to finish reasons. It does not by itself force `error`; a nonblank partial response can satisfy the text check. `onChatError`, an error-status response hook or an inspected native error can finalize `error`. `finalCost` calculates spend separately and delivers it to both ledgers.
- Local `workerd` previously reproduced both a failed HTTP 200 stream with usage and a refusal before dispatch after proposal persistence. The owner recovered the historical classification through existing Workers Logs access. Product and operator routes keep their existing visibility rules. [Reproduction tests](../scripts/think-rt/workspace.test.mjs)
- Local corrections let `product-think` take and verify `--writer-case-usd 6.00` while the Writer is simulated and Sol keeps its $2.00 request and $4.00 Think case and experiment caps. Product shows an unavailable proposal at the proposal stage with its content readable and no approval or Writer progress. `MIRA_ENV=company-dev` corrects the descriptive Gateway tag. [ADR-74 follow-up](decisions/adr-074-company-unified-billing-and-explicit-think-model.md#company-smoke-follow-up-2026-12-07)
- The revised `workerd` check accepted the same synthetic continuation previously refused at about 44,379 estimated tokens, and the simulated Writer ran only after explicit approval. A 152,179-token estimate was refused before dispatch and its proposal stayed unavailable. Accounting also accepted 128,000, refused 128,001 and refused a sixth full-cost call within the existing reservation. Focused runtime, accounting, Think safety, Product, typecheck and offline preset checks passed. Earlier frontend verification passed all 299 browser checks.

The original activation and observations are preserved below. This follow-up made local changes only. When separately authorized, use a synthetic document and the new smoke envelope:

```powershell
node scripts/mode.mjs product-think --confirm --experiment echo-smoke-2 --cap-usd 4.00 --model openai/gpt-6.2-sol --unified-billing --writer-case-usd 6.00 --env company-dev --profile company
```

Deployment and paid execution remain paused.

### Company Sol smoke test: original failure record (2026-12-07)

**Where things stand.** `41bfec3` (Unified Billing for Think, ADR-74) was accepted by the owner. The owner then authorized the smoke-test activation, run with exactly this command:

```
node scripts/mode.mjs product-think --confirm --experiment echo-smoke-1 --cap-usd 4.00 --model openai/gpt-6.2-sol --unified-billing --env company-dev --profile company
```

- **Deployed:** company-dev version `46c6f8d8-cf15-420d-8d0b-5da6a4818c2b` (100%), verified by `mode.mjs status`.
- **Effective configuration:** Think on with `openai/gpt-6.2-sol`, `thinkBilling: unified`. Writer simulated (runtime echo), paid execution off.
- **Budgets:** Think $2.00 per request, $4.00 per case, $4.00 for the experiment. Writer case budget $2.00 (the default).
- **Records:** Product store schema 7, inventory complete.
- **The company-dev Worker is STILL IN THIS THINK-ON CONFIGURATION.** Returning it to Echo (`node scripts/mode.mjs product-echo --env company-dev --profile company`) needs the owner's separate authorization. It is safe now: nothing is pending.

**What the owner observed in ECHO-SMOKE.**
- Think discovered, opened and read one XLSX and produced a detailed DOCX production proposal.
- After the owner's approval step, the card showed stage 작성 with "확인 중", plus "Mira 처리 실패 / 요청 처리가 실패했습니다".
- No draft was produced.
- Usage: Think 1 request, $0.0632; document production 0 requests.

**Established by the read-only investigation.** Admin routes used: `/api/admin/product/activity` and `/api/admin/ledger/experiment-echo-smoke-1`. No source or reply content was read.

1. **The Think run:**
   - run `think-6f177520-495d-4390-b769-6bef3a7e0de5`, started 2026-12-07 08:47:10Z;
   - reserved $2.00, settled at $0.063216; the cost is known, the run is reconciled, and **its outcome is `error`**;
   - a known cost above zero means the provider was reached through Unified Billing at least once. That is first practical evidence for Sol on Unified Billing, not a confirmed success.
2. **The failure message belongs to the Think turn,** not the Writer. "요청 처리가 실패했습니다" is `#outcome` for a settled, cost-known, non-answered turn (`src/agents/project-agent.ts` around line 1585). `error` is set by `onChatError` or by an `error`/`aborted` terminal status (`#finalizeSubmission`).
3. **The proposal cannot be executed.**
   - `readyProposal` (`src/studio/document-production.ts:108`) requires the proposing Think run to be `answered`, so the proposal lists as `unavailable`.
   - The frontend's `productionState` (`frontend/src/lib/presentation.ts`) falls through to "확인 중" at stage 3. The stepper therefore ticks 제안, 실행 조건 and 승인 and marks 작성 as current, which is misleading.
   - An approval POST against an `unavailable` proposal returns 409 before any reservation, recorded as `execution.refused`. Whether the owner actually clicked approve is visible only in the owner's 감사 기록.
4. **Nothing pending.** Product activity: complete, 2 cases, no unsettled, uncertain or unknown-spend run. No Writer reservation, staging, container start or Writer run exists.
5. **Root cause NOT established.**
   - The stored error note (`think_req.why`, at most 150 characters; also the case ledger settle note) is not readable through operator routes, because PF-06 hides tenant cases.
   - The Workers Logs telemetry API returned 403 for the Wrangler OAuth token.
   - **Candidates, unverified:** a provider error on a later step, a `checkResponsesRequest` refusal of a later Sol request (thrown before the provider), or a stream error.
   - **Next evidence:** the owner's AI Gateway log entries for `mira-gateway` around 17:47 KST (request count, statuses, model, error code of the last request; no payloads), and the 감사 기록 `execution.*` events.
6. **Budget configuration defect (mine; verified in code, not by a run).**
   - With a $2.00 case budget, after one settled Sol turn: `productionBudgetRemaining` = max(0, (2 − 0.063) − (2 × 2.00 − 0.063)) = **0**, below `minStartUsd` $0.25 (`src/studio/ledger-core.ts:143`).
   - The simulated Writer reserves money (it is not `fixedLimitUsd: 0`), so even it would be refused (`writerReservationUsd` null, `budget_exhausted`).
   - The preparation record prescribed a $6.00 case budget only for `product-live`, and `product-think` has no case-budget option.
   - This did not cause this failure, because Think failed first, but it would block the next stage.

**Data-handling note.** The owner may have used a real company operational XLSX in ECHO-SMOKE. Treat it as confidential and do not retrieve or reproduce its contents.
- **Received the content:** R2 (the upload and the stored request object), Mira's original reader, and Think: GPT-6.2 Sol at OpenAI via `mira-gateway`. The proposal's cell-level analysis shows it was in the model input.
- **Did not receive it:** the Writer and the Judge.
- **Gateway:** payload logging should be off per the owner attestation; the owner should confirm.
- **Preserve all evidence:** no deletion of the source, the conversation, run records or gateway logs without separate authorization.
- **Any further execution:** synthetic material only.

**Proposed smallest corrections (NOT implemented; owner decision first):**
1. Give `product-think` an optional `--writer-case-usd` (set `MIRA_BUDGET_TASK_USD`; check it in `violations`), used as `6.00` with Sol. This is a configuration change in `scripts/mode.mjs` and `scripts/lib/mode-vars.mjs`; the budget implementation is unchanged. Alternative: smoke on Luna, but the owner chose Sol for both runs.
2. Fix the Think `error` once the gateway evidence identifies the cause.
3. Optionally, present an `unavailable` proposal as "제안한 턴이 실패하여 실행할 수 없음" instead of "확인 중" with approval ticked.

**Standing restrictions:**
- Read-only until the owner authorizes otherwise: no further Think requests, Writer execution, retries, paid calls, deployments, cloud or secret changes.
- No Git push.
- No WRN-204 access, no answer-key access, no real clinical data.

**Pending owner inputs:**
- gateway log summary;
- audit events;
- remaining Unified Billing credit balance (from $10);
- authorization to return to Echo;
- decision on the corrections.

The scored SIM-WREN evaluation must not start before these are resolved.

**Diagnostics tip (Git Bash):** set `MSYS_NO_PATHCONV=1` before passing `/api/...` paths to node scripts, otherwise Git Bash rewrites them into Windows paths. Admin token: `%USERPROFILE%\.mira\company-devdmin-token`; never print it.

### Final frontend deployment (2026-12-07; paused after deployment)

- **Accepted (owner):** the route consolidation `90ad1c3` and the ADR split `7c0f140`/`254e53e`.
- **Deployed:** `254e53e` to company-dev as version **`7ee0ce9c-e68a-41d5-b165-69dedb3c34c5`** (deployment `f8772dff-bbfb-4ba1-8d64-b04dd2dca948`, 100%), Worker and static assets only, `--containers-rollout=none`.
- **React Product URL:** https://mira-company-dev.miraculuscs.workers.dev/app/ (old `/app-next/…` links redirect there).
- **Verified on the deployment (without signing in):**
  - version `7ee0ce9c` at 100%; status echo, paid off, Think off, `legacy`, no seeding, isolation 2, no model credentials;
  - inventory unchanged (complete, 1 organization, 0 cases, 0 active, schema 7); both secrets `secret_text`; container application last modified at the first deploy, 0 instances (no rollout, no model call);
  - Access: `/app`, `/app/`, deep links, assets, `/APP/`, `/app/%2Fx`, `/app-next`, `/app-next/…` (with query) and `/api/app/*` all redirect to the "Mira Company Dev" login with the existing AUD; `/app%2F`, `/app-next%2F` and `/api/app%2Fme` reach the Worker and get 401, also with garbage and `alg:none` assertions;
  - tokens: `/` (Studio page) 200; Studio status only with the Studio token; admin inventory only with the admin token.
  - Not observable without sign-in (Access answers first): the Worker's `/app-next` → `/app` 301 and the `/app` response headers; both are covered by the local checks (`app:browser-check` 297/297) and are owner browser checks below.
- **Owner checks (browser, behind Access):** `/app/` and a deep link load after sign-in and survive a reload; an old `/app-next/…` bookmark lands on the same `/app/…` page; the `/app` CSP in DevTools is the base policy plus `font-src 'self'` and `frame-src blob:`; Studio at `/` still works. After that confirmation the React migration and legacy retirement are complete.
- **Unified Billing and Sol (2026-12-07, ADR-74; paused before Think activation):** Think's request guard forbade Unified Billing (mandatory alias plus `cf-aig-no-wholesale: true`); `MIRA_THINK_BILLING=unified` now requires both absent (BYOK default unchanged). The Writer already works with Unified Billing. The company target requires `--model`; the intended Think model is GPT-6.2 Sol (ADR-46 reservations: $2.00 per request, $4.00 case and experiment; case budget $6.00 for the Writer's $2.00). The owner set the gateway secrets (company-dev `a22240ad`, still Echo). Commands and costs in [the preparation record](experiments/company-live-runtime-preparation.md).
- **Company live runtime preparation (2026-12-07; paused before Think or paid execution):** `mode.mjs` targets company-dev explicitly (`--env company-dev --profile company`, account pin, own host and tokens, fail closed; `dev` unchanged; `--dry-run`); gateway setup steps, model reconciliation (Think Luna via BYOK alias, Writer Sonnet 5.5; the $0.10 smoke cap is refused by the workspace budget gate: owner decision) and exact commands in [the preparation record](experiments/company-live-runtime-preparation.md). Download audit: registered-document downloads are not audit events by contract (documentation corrected, no code change).
- **SIM-WREN setup guide (2026-12-07):** [owner steps in the deployed Product](experiments/sim-wren-setup-guide.md) (members, project, sites, the registration matrix, Echo acceptance and live prerequisites). Nothing in it has been performed.
- **Next (owner priority):** SIM-WREN project and document setup; synthetic Echo workflow acceptance; separately authorized live-model configuration and execution; the practical document-quality comparison; then the evidence-based choice of the next capability. Judge, revision, release and project continuity stay conditional on the evaluation.

### One Product frontend at `/app` (2026-12-07; deployed, see above)

- **Owner acceptance:** the company browser checks of `deb3742c` passed. The React Product is accepted for the synthetic-data pilot under [ADR-73](decisions/adr-073-stage-d-closure-proportionate-acceptance-accepted-residuals.md).
- **Owner decision:** one Product frontend. The React frontend moves to `/app`, and the legacy single-file page is retired (Git history keeps it).
- **Implemented on `slice-2` (not deployed):**
  - `serveProduct` (`src/product/static.ts`) serves the React build at `/app` and `/app/*` with the same headers and CSP;
  - `/app-next` and everything under it answer 301 to the same path and query under `/app` (GET/HEAD only, no loop);
  - Vite base `/app/`, output `frontend/dist/app/`;
  - removed `src/product/app.html`, `app.js.txt`, `app.css.txt` and their legacy-page test;
  - Studio, `/api/app/*`, the admin API, `wrangler.jsonc` settings (comments only changed), account pins, images, R2, secrets, Echo and paid-off are unchanged.
- **Access (verified live, read-only):** `/app`, `/app/`, deep links, assets, uppercase and `/app/%2Fx` and `/app-next/…` all redirect to the "Mira Company Dev" login with the existing AUD; `/app%2F` reaches the Worker and gets 401. No policy change needed.
- **Verification:** `app:browser-check` 297/297 (on `/app`, plus the redirects, the bare `/app`, the retired files' absence and an `/app-next` bookmark in the browser); `test:product` 63/63 (the legacy-page test replaced by a redirect test); `test:shim` 94/94; `test:unit` 51/51; `test:studio-client` 13/13; `test:dev-loop`; type checks; `app:build`; dry runs (top level, `dev`, `company-dev`; company profile dry run: no legacy page in the bundle).
- **Next:** a separately authorized Worker and asset update of company-dev ([checklist C.4 step 6](deployment-checklist.md#c4-exact-first-deployment-when-authorized)), then the authenticated Echo workflow and SIM-WREN setup.

### Company React deployment (2026-12-07; accepted by the owner's browser checks)

- **Accepted:** the final Stage D closure verification of `2ddefd3` (owner). SD-02, SD-05 and the OWN-01 audit are closed; the ADR-73 limitations stay accepted.
- **Access:** the owner added `/app-next` and `/app-next/*` to "Mira Company Dev". Before enabling assets, unauthenticated requests were verified to redirect to the team login with the same AUD.
- **Deployed:** `ec68747` (the `env.dev` assets block added to `env.company-dev`, nothing else) as version **`deb3742c-a29d-4f8a-b135-aa01927feff6`** at 100%, Worker and static assets only, `--containers-rollout=none`.
- **Verified on the deployment:**
  - echo, paid off, Think off, isolation 2, no model credentials;
  - inventory unchanged (1 organization, 0 cases, schema 7);
  - Access and token boundaries as before;
  - no container rollout.
  - Record: [checklist C.4 step 6](deployment-checklist.md#c4-exact-first-deployment-when-authorized).
- **React Product URL:** https://mira-company-dev.miraculuscs.workers.dev/app-next/ (`/app` is unchanged and still served; Studio at `/`).
- **Owner checks still open (browser, behind Access):**
  - sign-in and the React page loading;
  - headers and CSP on the deployed entry;
  - deep links;
  - accepting the Miraculus invitation;
  - then the authenticated Echo workflow acceptance.
- **Then:** SIM-WREN setup and the separately authorized live evaluation. Nothing started.

### Stage D closure decisions (2026-12-07; accepted)

- **Closure verification** of `fe3084c` (Codex, [kept unchanged](reviews/2026-12-07-stage-d-closure-verification.md)): NO-GO with residuals. SD-03 and SD-04 are closed; SD-01, SD-02, SD-05, SD-V01 and OWN-01 are partially closed.
- **Owner decisions:** [ADR-73](decisions/adr-073-stage-d-closure-proportionate-acceptance-accepted-residuals.md). Acceptance is proportionate to real CRA workflows, frequency, impact and security risk.
  - SD-01 and SD-V01: the in-session reauthorization residual is accepted for the synthetic pilot only.
  - SD-02 and SD-05: one small correction each.
  - OWN-01: the rendered PDF is an accepted synthetic-pilot document copy (an exception to ADR-62), audited as `draft.preview_pdf`.
- **Corrections (developer verified):**
  - consent is discarded for good on any identity change (A → B → A does not restore it);
  - starting documents are dropped when the effective project changes;
  - the PDF delivery has its own audit action, and the text view's detail says "extracted text view".
- **Next:**
  1. Focused verification limited to these corrections and the ADR-73 criteria.
  2. Owner acceptance.
  3. The ADR-72 sequence: company React deployment (with `/app-next` Access first), synthetic Echo acceptance, SIM-WREN.

### Stage D correction pass and evaluation-first roadmap (2026-12-07; superseded by the closure decisions above)

- **Reviews (kept unchanged):**
  - the [Stage D frontend acceptance review](reviews/2026-12-07-stage-d-independent-frontend-acceptance-review.md) (Codex) of `c0b013b`: NO-GO;
  - the [product strategy review](reviews/2026-12-07-independent-product-strategy-review.md) (Grok, advisory).
- **Owner decision:** [ADR-72](decisions/adr-072-stage-d-corrections-faithful-document-preview-and.md). It accepts the NO-GO, authorizes a focused correction pass, defers SD-06 and records the faithful-preview requirement OWN-01. It also adopts the evaluation-first sequence. Judge, finding decisions, revision, re-review and release are candidates, not an approved sequence.
- **Corrections (developer verified, independent closure pending):** SD-01 to SD-05 and the SD-V01 generated blinded-draft scenario. Closure table and evidence: [Stage D correction pass](research/ui-ux-stage-b-design-discussion-2026-12-06.md#stage-d-correction-pass-2026-12-07).
- **OWN-01, implemented as a bounded reuse.** Generated drafts open on the LibreOffice PDF that the Writer container already makes at the end of every run. A new read-only Product route serves it: `versions/<id>/preview`, with the review view's authorization and audit, bound to the version's SHA-256, never export. `/app-next` adds `frame-src blob:`. There is no image, schema, permission, persistence or `wrangler.jsonc` change.
  - Open owner decision: the PDF viewer can save or print the rendering for `draft.review` holders.
- **Verification:**
  - `app:browser-check` 291/291; `test:product` 63/63; `test:shim` 94/94; `test:unit` 51/51; `test:studio-client` 13/13;
  - type checks, `app:build` and the three dry runs pass;
  - `company-dev` has no `ASSETS`.
  - Developer verification only; the earlier 232/232 was never independently reproduced.
- **Next (ADR-72 decision 3):**
  1. Codex closure verification.
  2. Owner acceptance.
  3. Company React deployment, separately authorized, with the `/app-next` Access coverage first.
  4. Synthetic Echo runtime acceptance.
  5. The SIM-WREN live evaluation, separately authorized, under the [procedural clarifications](experiments/follow-up-letter-comparison-procedure.md#7-procedural-clarifications-owner-2026-12-07).
  6. A development decision from that evidence ([ADR-72 decision 4](decisions/adr-072-stage-d-corrections-faithful-document-preview-and.md)).
- **Decisions split (owner request, done 2026-12-07):** `docs/decisions/` holds one file per ADR and a README index; `docs/decisions.md` keeps only the old anchors.

### Repository (2026-12-07)

| Item | State |
|---|---|
| Active branch | `slice-2`, fast-forwarded to the accepted integration merge `a1b92aa` (`77ac845` and `ui-ux` `60800b5` merged, base `9dbb2f5`). The temporary `integration/product-ui` was deleted after confirming `slice-2` pointed to the same commit. Local only |
| Preserved | `ui-ux` `60800b5` (read-only historical reference) and `main` `e950981` (until a separate release decision). Nothing pushed, nothing rewritten |
| Conflicts | `.gitignore` only: both additions kept (`.dev.*` credential files and `frontend/dist/`). `wrangler.jsonc`, `docs/handoff.md` and `scripts/product-preview.mjs` merged automatically and were reviewed |
| Reconciliation change | `wrangler.jsonc`: `assets` moved from the top level to per-environment. Wrangler environments inherit a top-level `assets`, which after the merge would have given `env.company-dev` an `ASSETS` binding and so published `/app-next` outside its Access application. `env.dev` keeps its `assets`. The top level and `env.company-dev` have none, so the company block is identical to the deployed one apart from comments |

### Company deployment (unchanged by the integration)

- **Live:** `mira-company-dev` version `b7717622…` (from `slice-2` `5b3d756`: the legacy invitation gate; owner accepted, do not roll back), echo, paid off, Think off, isolation 2, schema 7. The full record is in the [deployment checklist §C](deployment-checklist.md#c-initial-product-echo-in-the-company-environment-prepared-2026-12-05).
- **Organization:** "Miraculus", with its owner invitation still pending. The synthetic institutions are Hanbit University Hospital and Gaon Medical Center. The rollback floor applies.
- **`/app-next`:** not deployed anywhere. Prerequisites: [checklist §C.5](deployment-checklist.md#c5-before-the-next-step-product-think-separately-authorized). *(Superseded 2026-12-07: deployed to company-dev as `deb3742c`; see the top of this section.)*

### Effective configuration

| Environment | Account | Worker / bucket | Images | `/app-next` (`ASSETS`) |
|---|---|---|---|---|
| top level | personal | `mira` / `mira-files` | none | no |
| `dev` | personal | `mira-dev` / `mira-files-dev` | personal registry, digest-pinned | yes |
| `company-dev` | company | `mira-company-dev` / `mira-files-company-dev` | company registry, digest-pinned; Skills from `image:prepare` | no (Access does not cover it) |

Company commands use `--env company-dev --profile company` ([§C.2a](deployment-checklist.md#c2a-account-and-authentication-selection-2026-12-07-wrangler-41680)).

### Verification of the integrated baseline (developer, 2026-12-07)

- **Checks:**
  - `typecheck`, `app:typecheck`, `test:unit`, `test:dev-loop` and `test:selftest-shim` pass;
  - `test:product` 62/62; `test:shim` 94/94; `app:build` and `check` pass;
  - `app:browser-check` 119/119 (the same count as `ui-ux`), covering the conversation, production proposal, exact-version navigation, content and formal review, My Workspace and queues, mobile, the CSP and the existing `/app`.
- **Dry runs:** top level, `dev` and `company-dev` all pass. `ASSETS` is present only for `dev`.
- **Invitation gate (in the preview):** the invited and empty states render, and Accept opens the workspace.
- **`/app-next` in the preview:**
  - for a user without an organization it points to `/app` (React invitation acceptance is Increment 7);
  - it is served with the `/app` headers and CSP plus `font-src 'self'`.
- **Not done:** independent review of the integration; owner acceptance; any deployment.

### Increment 5: Project Documents and Company Knowledge (2026-12-07; accepted by the owner)

- **What:** `/app-next/p/<project>/documents` and `/app-next/knowledge` replace the legacy 문서 and 회사 지식 screens in the new frontend. It is a frontend migration only: no Worker, API, store, schema or `wrangler.jsonc` change. Legacy `/app` is unchanged.
- **Parity:** every legacy interaction is present. Project documents show one version each because the API has no project-document versioning. Parity table and implementation decisions: [Increment 5 as implemented](research/ui-ux-stage-b-design-discussion-2026-12-06.md#increment-5-as-implemented-2026-12-07). Screenshots F01–F08: [review page](research/ui-ux-design-discussion-2026-12-06/index.html#stage-c-5).
- **Verification:**
  - `app:browser-check` 150/150 (31 new checks);
  - `test:product` 62/62; `test:shim` 94/94; type checks, `check` and the three dry runs pass;
  - `company-dev` still has no `ASSETS`.
- **Owner acceptance (2026-12-07):** `048d9a1` and both implementation decisions accepted; applicability on a new version is now labelled as the document's (one value for all versions, as the API stores it); retired knowledge stays hidden by default; limitations accepted without new backend capabilities.

### Increment 6: Team, Sites and Administration (2026-12-07; accepted by the owner)

- **What:** `/app-next/p/<project>/team`, `/app-next/admin/members`, `/admin/usage`, `/admin/audit` and `/institutions` replace the legacy team, members (with project creation), usage, audit and institution screens in the new frontend. Frontend migration only: no Worker, API, store, schema, permission or `wrangler.jsonc` change; legacy `/app` and Studio unchanged. Only the project 개요 still opens `/app`.
- **Parity:** every legacy interaction is present. Unsafe defaults removed (no preselected project role or PM; invitations start at Member). Unblinding-authority delegation and project-level usage and audit remain API only (not in `/app` either). Parity table and decisions: [Increment 6 as implemented](research/ui-ux-stage-b-design-discussion-2026-12-06.md#increment-6-as-implemented-2026-12-07). Screenshots G01–G11: [review page](research/ui-ux-design-discussion-2026-12-06/index.html#stage-c-6).
- **Verification:**
  - `app:browser-check` 208/208 (58 new checks);
  - `test:product` 62/62; `test:shim` 94/94; `test:unit` 51/51; type checks, `check` and the three dry runs pass;
  - `company-dev` still has no `ASSETS`.
- **Owner acceptance (2026-12-07):** `d192ec5` accepted with its decisions and limitations; no stabilization cycle.

### Increment 7: Project Overview and welcome gate (2026-12-07; developer verified; Stage D review NO-GO, corrected above)

- **What:** `/app-next/p/<project>/overview` and the full-page welcome gate (invitations, acceptance, no-invitation state) replace the last legacy dependencies; no React navigation leads to `/app` any more. Frontend only: no Worker, API, store, schema, permission, invitation or `wrangler.jsonc` change; `/app` (with its gate) and Studio unchanged and still served.
- **Parity and decisions:** [Increment 7 as implemented](research/ui-ux-stage-b-design-discussion-2026-12-06.md#increment-7-as-implemented-2026-12-07); screenshots H01–H08: [review page](research/ui-ux-design-discussion-2026-12-06/index.html#stage-c-7).
- **Stage D preparation:** [frontend migration completion report](research/ui-ux-stage-b-design-discussion-2026-12-06.md#frontend-migration-completion-report-stage-d-preparation-2026-12-07) (routes, API-only capabilities, future features, Studio, limitations, outstanding independent verification including blinded drafts, company deployment and Access prerequisites).
- **Verification:**
  - `app:browser-check` 232/232 (24 new checks);
  - `test:product` 62/62; `test:shim` 94/94; `test:unit` 51/51; type checks, `check` and the three dry runs pass;
  - `company-dev` still has no `ASSETS`.
- **Not done:** independent review; owner review; Stage D; any deployment.

### Remaining work (in order; ADR-72)

1. Done 2026-12-07:
   - the baseline accepted, `slice-2` fast-forwarded and the temporary branch deleted;
   - Increments 5 and 6 implemented and accepted, and Increment 7 implemented: the planned React migration is complete;
   - the Stage D review (NO-GO) and the correction pass, with OWN-01 (above).
2. **Frontend:**
   - Codex closure verification of SD-01 to SD-05 and SD-V01, plus a review of OWN-01;
   - owner acceptance;
   - then, separately authorized: `/app-next` Access coverage, company React deployment and the synthetic Echo runtime acceptance;
   - later, legacy `/app` retirement.
3. **Product and evaluation:**
   - owner acceptance of the Miraculus invitation;
   - project, members, sites and synthetic documents through the Product workflow;
   - SIM-WREN owner preparation (hash confirmation, Word inspection) and the separately authorized live execution, under the 2026-12-07 procedural clarifications;
   - then the development decision from its evidence. Judge, revision, re-review and release are not automatic next steps.

The 2026-12-07 strategy review's central conclusion was accepted by the owner (ADR-72); the advisory note recorded here earlier is superseded by that decision.

`/app` stays the production entry point until the React migration is completed and accepted.

**Restrictions:** no deployment, push, merge into `main`, paid model call, cloud or Access change, real clinical data, historical evidence modification or answer-key access without explicit owner authorization in that session.

<a id="start-here-checkpoint-2026-12-06-two-tracks-development-paused"></a>

## Two-track checkpoint 2026-12-06 (superseded as the starting point by the 2026-12-07 integration above)

This section was the starting point until 2026-12-07. There are **two separate development tracks**; do not merge them automatically, and do not make Track B a prerequisite for Track A. Track A's full detail is the [2026-12-05 checkpoint](#track-a-checkpoint-2026-12-05-product-development-paused) below (still current, except that the visual redesign now proceeds as Track B). Everything after that is earlier history and evidence, kept unchanged.

### Repository (2026-12-06)

| Item | State |
|---|---|
| Branches | `main` `e950981` (Slice 1 baseline, unchanged); `slice-2` `9dbb2f5` (Track A, paused, unchanged); `ui-ux` (Track B) branched from `slice-2` at `9dbb2f5`; this checkpoint commit follows `25028b2` on `ui-ux` (see `git log -1`) |
| Working tree | clean after the checkpoint commit; no uncommitted or untracked development material |
| Unpushed | `ui-ux` has no remote branch: its 23 commits after `9dbb2f5` (including this one) are local only. `slice-2` 13 and `main` 15 commits ahead of their remote branches as of the last fetch (unchanged). Nothing pushed, merged or deployed |
| Build and preview | `npm run app:build` builds `/app-next` into `frontend/dist/app-next/` (git-ignored; built from the current `ui-ux` code); no preview is running. Preview: `npm run app:build`, then `npm run product:preview -- --fixtures`, open `http://127.0.0.1:8788/preview`, choose a synthetic user, then `/app-next/` (`/app` stays at `/app`) |
| Deployment and cloud | unchanged (see Track A: `mira-dev` echo `0e3ae6b9`; company environment not provisioned) |

### Track A — Product deployment and practical evaluation (`slice-2` at `9dbb2f5`, paused)

Product development remains paused at `slice-2` `9dbb2f5`; nothing changed on it on 2026-12-06. Status by area, accepted limitations and owner actions: the [2026-12-05 checkpoint](#track-a-checkpoint-2026-12-05-product-development-paused). Resume sequence:

1. Complete the outstanding SIM-WREN owner preparation (answer-key hash confirmation, Word layout inspection, execution-environment preparation; the answer key is owner-managed and must not be searched for or accessed).
2. Prepare the fresh company Cloudflare environment ([deployment checklist §C](deployment-checklist.md#c-initial-product-echo-in-the-company-environment-prepared-2026-12-05)).
3. Obtain separate deployment authorization.
4. Deploy the explicitly selected Product candidate.
5. Owner browser acceptance.
6. Obtain separate authorization for live model execution.
7. Conduct the SIM-WREN practical Follow-up Letter comparison.
8. Evaluate actual CRA utility and document quality.
9. Decide justified improvements before Judge-assisted review.

The candidate for deployment is an explicit owner choice; the React frontend is not part of the Track A candidate unless the owner decides so separately.

### Track B — UI/UX redesign (`ui-ux`, local only)

Completed, in order (each developer verified; owner decisions as stated):

| Step | Outcome | Reference |
|---|---|---|
| UI/UX assessment of the existing `/app` | Baseline report and screenshots | [assessment](research/ui-ux-assessment-2026-12-06.md) |
| Stage A — frontend foundation | React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui on Base UI, React Router, TanStack Query; served by the Worker at `/app-next`; accepted on developer verification | [ADR-71](decisions/adr-071-product-frontend-stack-stage-a-acceptance-and-brand.md), [Stage A report](research/ui-ux-stage-a-frontend-foundation-2026-12-06.md) |
| Stage B — design decisions | D1–D9 and E1 approved (navigation, Conversation Workspace, document-first review, action-oriented home, terminology, theme, migration order) | [Stage B document](research/ui-ux-stage-b-design-discussion-2026-12-06.md) |
| Increment 1 — application shell; Increment 2 — Conversation Workspace | Independently reviewed from screenshots and accepted as the design baseline (shell, navigation, visual direction, typography, density, Conversation Workspace); design-direction acceptance, not final frontend acceptance | [independent review, preserved](research/ui-ux-stage-b-design-discussion-2026-12-06.md#independent-design-review-of-14ed134-preserved-unchanged-2026-12-06) |
| Mobile execution approval and usability corrections | Applied before Increment 3 | [as implemented](research/ui-ux-stage-b-design-discussion-2026-12-06.md#corrections-and-increment-3-as-implemented-2026-12-06) |
| Increment 3 — Document & Review Workspace | Accepted as incremental implementation | same |
| Increment 4 — My Workspace and review queues | Accepted on developer verification (owner, 2026-12-06), including its implementation decisions and the exact-version project-context and shared document-list cache corrections | [as implemented](research/ui-ux-stage-b-design-discussion-2026-12-06.md#increment-4-as-implemented-2026-12-06) |

Current frontend (routes, migrated and legacy screens, API integration, roles, conventions, theme, responsive behaviour, contracts, verification): [Product frontend](features/product-frontend.md). Screenshots: [review page](research/ui-ux-design-discussion-2026-12-06/index.html). Limitations: [frontend limitations](limitations.md#product-frontend-react-foundation-ui-ux-branch-2026-12-06).

**Latest verification (developer, 2026-12-06, at `25028b2`):** `npm run app:browser-check` 119/119; `npm run test:product` 62/62; frontend type check passed; `npm run check` (build and deployment dry run) passed. Developer verification only: Increments 3–4 have had no independent review; there is no final frontend acceptance, no owner browser acceptance of a deployed frontend and no live model-quality evaluation.

**Outstanding limitations (main ones):** extracted text rather than faithful DOCX rendering; My Workspace covers the review queue and the 20 most recent drafts only; no home aggregation of running or blocked production (E1); blinded-draft browser verification outstanding (no fixture; a final acceptance item); remaining legacy screens open in `/app`; Vite bundle-size warning (entry 621 kB); no live Product model-quality evaluation; no company deployment.

**Resume point:** Increment 5 — Project Documents and Company Knowledge (D9 step 5), not started; it needs the owner's go-ahead in that session. Then Increment 6 — Team, Sites and Administration; Increment 7 — invitation acceptance and remaining supported screens; Stage D — comprehensive frontend acceptance (including blinded-draft browser verification); then separate authorization for legacy frontend retirement and deployment.

**Principles kept (all approved decisions stay in force):** the Stage A stack; centralized, brand-independent theme tokens in `frontend/src/styles/globals.css` (a corporate palette change edits that file, not pages; status colours independent of the brand); self-hosted Pretendard; agent-first, project-aware navigation; a dedicated Conversation Workspace; a document-first review workspace; an action-oriented My Workspace; Korean-first wording with familiar clinical research terms (one glossary in `presentation.ts`); technical information by progressive disclosure; execution approval, content review, formal approval and release kept separate; the server decides every permission; no speculative infrastructure or unnecessary abstraction.

**Restrictions (both tracks):** no deployment, push, merge, paid model call, cloud change, real clinical data, historical evidence modification or answer-key access without explicit owner authorization in that session. Keep `main` at `e950981` and `slice-2` at `9dbb2f5`.

## Track A checkpoint 2026-12-05 (Product development paused)

The Track A starting point; its content is unchanged and remains current for Track A, except that the visual redesign, deferred below, now proceeds separately as Track B on `ui-ux` (ADR-71; it does not change `slice-2`).

**Update 2026-12-07 (Track A resumed): company `product-echo` deployed.** The record is the [deployment checklist §C](deployment-checklist.md#c-initial-product-echo-in-the-company-environment-prepared-2026-12-05).
- **Deployment:** `mira-company-dev` at `https://mira-company-dev.miraculuscs.workers.dev`, in the company account, version `a6911ea5-6ad7-4eb9-be8a-9c7e80442620` (deployment `dfd7e8a9…`), from `slice-2` `67a0742`.
- **Execution:** echo, paid off, Think off, policy `legacy`, Product isolation 2.
- **Access:** team `mira-team-domain.cloudflareaccess.com`, application "Mira Company Dev". It covers `/app`, `/app/*`, `/api/app` and `/api/app/*`, with one-time PIN sign-in and the policy "Mira Test Users".
- **Accounts:** every environment pins its own account in `wrangler.jsonc`; company commands use `--env company-dev --profile company`.
- **Bootstrap (Action F, 2026-12-07):**
  - the owner's Access sign-in worked;
  - created the synthetic institutions Hanbit University Hospital and Gaon Medical Center (KR), and the organization "Miraculus" (`o-f5ff7605…`) with its owner invitation;
  - persisted schema 7, so the rollback floor now applies (checklist C.4 step 7).
- **Invitation screen update (2026-12-07):** the redesigned welcome/invitation gate (`5b3d756`) is live as Worker-only version `b7717622…` (checklist C.4 step 6). This is a limited fix to the legacy screen, not the UI/UX migration.
- **Not done yet:**
  - owner acceptance of the invitation;
  - the project, members, sites and synthetic documents (through the Product workflow);
  - any live, Judge or SIM-WREN step.

### Repository and runtime

| Item | State |
|---|---|
| Branch / HEAD | `slice-2`; the checkpoint commit follows `e1e5bf5` (see `git log -1`) |
| `main` | `e950981`, unchanged (independently verified Slice 1 code baseline; implementation closure recorded at `1406664`). `main` is an ancestor of `slice-2` |
| Working tree | clean after the checkpoint commit; no uncommitted development material |
| Unpushed | `slice-2` is 13 commits ahead of `origin/slice-2` (`73be49c`) as of the last fetch; local `main` is 15 commits ahead of `origin/main` (`a807e4d`). Nothing pushed this session |
| Deployment | unchanged: `mira-dev` runs echo version `0e3ae6b9` (2026-12-04; paid execution off, Think off, no Product code). The company environment is not provisioned. Not re-queried this session |
| Execution modes | `scripts/mode.mjs`: legacy `echo`, `live`, `think`; Product presets `product-echo`, `product-think`, `product-live`, all fixed to `env dev` (company environment needs the §C.5 parameterization of the [deployment checklist](deployment-checklist.md#c5-before-the-next-step-product-think-separately-authorized)) |
| Spending profiles | Think workspace profile (Studio): 2 requests and 6 booking attempts per case; GPT-6-Luna $0.10 reserved per request, $0.30 per case and per experiment (GPT-6.2-Sol $2.00 / $4.00 / $4.00). Product conversations: 10 requests and 14 booking attempts with the same money ceilings, so ten are reached only if turns cost about $0.02 (`PRODUCT_REQUEST_LIMITS`). Writer defaults $1.00 per run, $2.00 per case, $0.25 minimum start; `product-live` requires explicit Writer budgets (at most $20). $0.20 of a Product case stays reserved for Think |

### Status by area

Labels: implemented (code exists), developer verified (own tests; scripted models verify mechanics, never agent judgment or document quality), independently verified, owner accepted, deployed. Full detail and code references: [docs/features](features/README.md).

| Area | Status |
|---|---|
| Core Think, Reader, Writer, Judge (Studio) | Implemented; Cloudflare runtime and paid-model evidence on synthetic cases (see milestones below). Judge, revision and re-review are core only, not in the Product |
| Product Foundation (Slice 1: identity, organizations, projects, sites, document registry, conversations, document production, drafts, execution gates) | Independently verified (final closure of `1406664`, all nineteen findings closed); on `main`; not deployed; owner browser acceptance pending |
| Company Knowledge (ADR-68) | Implemented on `slice-2`; owner accepted the increment review; the stale-picker and calendar-date corrections independently verified |
| Human review workflow (review requests, queues, formal approval; ADR-69) | Independently verified at `73be49c` (PASS) |
| Agent-driven knowledge discovery, Product Think instructions, dynamic source opening with version provenance, task-specific Writer inputs (ADR-70) | Implemented; [independent review](reviews/2026-12-05-adr-70-independent-review.md) of `ada6648` CONDITIONAL PASS; [closure verification](reviews/2026-12-05-adr-70-closure-verification.md): P1 (draft confidentiality) closed, original P2 (duplicate opening, pre-ADR-70 compatibility) closed; audit-retry residual corrected in `665439b`, developer verified, needs independent closure before real blinded material. No real model run |
| Draft confidentiality and sharing | Drafts keep the site and blinding restrictions of every source connected when the brief was saved; mixed-site drafts cannot be shared. Accepted limitation (conservative over-restriction) |
| Conversation spending limits | Ten Product requests within unchanged money ceilings: developer verified, owner accepted |
| Frontend | One Korean SPA (`/app`), documented per feature in `docs/features/`; local preview `npm run product:preview` (Think and Writer stubbed); visual redesign deferred |
| SIM-WREN evaluation preparation | Synthetic sources, inventory, task objective, setup, procedure and comparison sheet prepared ([materials](../evals/sim-wren/README.md), [procedure](experiments/follow-up-letter-comparison-procedure.md)); [independent material review](reviews/2026-12-05-sim-wren-material-review.md) preserved and its corrections applied. The answer key is owner-managed: do not search for, access or ask about it. Model execution and the quality evaluation have not started |

**Independent reviews and dispositions:** Slice 1 final closure PASS (`1406664`); Company Knowledge corrections independently verified; review workflow PASS (`73be49c`); [product and architecture assessment](reviews/2026-12-05-independent-product-architecture-assessment.md) (advisory, by Grok per the owner): keep the architecture, prioritise practical agent intelligence; ADR-70 CONDITIONAL PASS then P1 and original P2 closed; SIM-WREN material review: corrections applied and accepted. All reports are under `docs/reviews/`, unchanged. Do not reopen closed findings.

### Accepted limitations (main ones)

Real clinical data and production use unauthorized (ADR-57); draft sharing conservatively restricted; ten requests not guaranteed under $0.30; no real model has run discovery, Product Think or the Product Writer path; no content search (metadata catalog only); project documents have no version chain (separately titled documents); DOCX layout of the SIM-WREN files not rendered; full list in [limitations](limitations.md).

### Owner actions outstanding

1. SIM-WREN: final answer-key hash confirmation and Word layout inspection (not confirmed as done).
2. Prepare the fresh company Cloudflare environment ([deployment checklist §C](deployment-checklist.md#c-initial-product-echo-in-the-company-environment-prepared-2026-12-05)).
3. The development-token matter is owner-managed separately; it is not part of the SIM-WREN milestone.

### Resume sequence

1. Complete the remaining owner-side SIM-WREN preparation.
2. Prepare the fresh company Cloudflare environment.
3. Obtain separate deployment authorization.
4. Deploy the explicitly selected Product candidate.
5. Owner browser acceptance.
6. Separate authorization for live Think, Reader and Writer execution.
7. Run the private synthetic SIM-WREN Follow-up Letter comparison against a general-purpose AI assistant.
8. Assess actual agent behaviour, document quality, user effort, elapsed time and cost.
9. Decide the smallest justified improvements.
10. Discuss and implement Judge-assisted review.
11. Then finding-level decisions, authorized revision, re-review and release.

**Do not start yet:** Judge-assisted review or anything after it before step 8; Contact Log, Tasks and Issues, Monitoring Companion, IRB Watch integration, enterprise connectivity and Clinical Toolkit expansion (deferred, not abandoned); visual redesign.

**Restrictions:** no deployment, push, paid model call, cloud resource change, real clinical data or historical evidence modification without explicit owner authorization in that session (AGENTS.md hard rules). Keep `main` at `e950981` unless the owner decides otherwise.

**Principles:** [AGENTS.md](../AGENTS.md#principles), including the owner's product direction of 2026-12-05.

## Baseline and deployment

- **Verified baselines** Original-document access closed at `f6eab8b`. Agent-authored Skills passed the live owner demonstration from `67aeced`, with closure recorded at `faeb609`. SIM-LINDEN exercised document production and draft review in private Studio.
- **Latest verified deployment** `mira-dev` runs echo version **`0e3ae6b9-d9bf-4c63-bb57-bff8a4283ab3`** (2026-12-04, final F1 correction `e645b88`; runtime echo, paid execution off, Think off; Product Foundation code not deployed); before that echo `6700266e-e3e3-4599-981e-1a9e2b249530` (F1–F3 corrections `e785c8d`); before that echo `c0ac4e8f-9776-461a-8189-7a7da1296f32` (code `64d3722` plus config: C3 task roles, element verification, F1) with rebuilt Writer/Revision and Judge images; before that echo `2e7afb65-be99-4862-a967-b56bd8c1677f` with prebuilt Writer/Judge images (2026-12-03); before that S3 echo `f849647d`; before that echo `326d9790-bd11-401e-a7e0-64d067b34005` (S1 build `8cfae31`, restored after the paid SIM-ALDER review, 2026-12-03); before that, echo `529b4a3f-fef6-48a8-b4f9-7514bfe9236e` (restored after the paid SIM-LINDEN review, 2026-12-02); before that, echo `e89a5f0e` (after S0); previously echo `c1aeb6f7-a008-4186-96d2-d17fd884c9b2` (code `37787f6`; case budget at the $2.00 default), restored after the Task A Direct Evidence and Standalone Review runs (2026-12-02) and verified by version. Think, paid Claude and document production are disabled.
- **Gateway** Use the standing owner attestation. Reopen it only on concrete evidence of a configuration change, credential failure or provider routing mismatch. The known management API HTTP 403 and missing per-call credential metadata require no action. [Standing attestation](development.md#standing-mira-dev-ai-gateway-attestation)

## Milestones and evidence

| Milestone | Status and evidence |
|---|---|
| Independent E1-L | **Official FAIL**, 16/18 lookup correctness against the 90% gate. Confidential materials remain with the owner. [E1-L result](experiments/e1l-results.md) |
| First live Think Timeline | **Official FAIL**. Think read four sources and staged an XLSX. The final continuation was refused before dispatch at the estimated input limit. Both ledgers settled. The unchanged workbook was recovered from private R2 and is preserved under `runs/timeline-demo-01/`. [Result](experiments/think-timeline-first-live-results.md) · [Hashes](experiments/think-timeline-first-live-evidence.sha256) |
| Timeline engineering confirmation | **PASS** on the same frozen synthetic task. Final reply and authenticated XLSX delivery are Cloudflare runtime verified, with paired settlement and echo restoration. Originals are under `runs/timeline-demo-02/`. [Result](experiments/think-timeline-engineering-confirmation.md) · [Hashes](experiments/think-timeline-engineering-confirmation.sha256) |
| Interactive Studio | Implemented at `584ded9` and remediated at `910c6d5`. The owner confirmed all eight items on the local usability checklist before the live test. [Local procedure and reliability checks](experiments/clinical-workspace-owner-test.md) |
| SIM-HARBOR owner test | Two owner-submitted Studio turns are Cloudflare runtime verified and paid model verified using prepared readings. All eleven workbook evidence quotations matched the registered representations. Both ledgers settled known usage, and an authenticated download after echo matched the original workbook hash. Original replies, tracker and operational records are under `runs/workspace-owner-01/`. [Closure and artifact links](experiments/clinical-workspace-owner-test-results.md) · [Hashes](experiments/clinical-workspace-owner-test-evidence.sha256) |
| SIM-DAL original-document access | **Milestone complete. Local owner PASS, image preflight PASS, first live workflow FAIL.** The first live test admitted the same readiness prompt twice. Each run performed eight successful reads and stopped at the ten-step limit before a final reply or workbook. Both ledgers settled the same $0.001817 total estimated model spend, both readers terminated and echo was restored. The synthetic policy accounts for all 484 planned instance-seconds, including the two diagnostic allocations. [First live result](experiments/sim-dal-first-live-results.md) · [Evidence hashes](experiments/sim-dal-first-live-evidence.sha256) |
| SIM-DAL engineering recovery | **Turn 1 PASS. Overall acceptance FAIL.** The 16-step, 12-read profile delivered the readiness brief and an authenticated tracker. The agent stopped short of checking the adjacent register header and omitted the required typed target date. Both ledgers settled the same $0.003973 total estimated model spend, both readers terminated and echo was restored. Full allocations account for 242 planned instance-seconds under the synthetic policy. [Recovery result](experiments/sim-dal-recovery-results.md) · [Evidence hashes](experiments/sim-dal-recovery-evidence.sha256) |
| Agent-authored Skills | **Local and live owner PASS.** Luna authored a generalizable Skill, the owner approved the exact Markdown, and Luna selected it natively and answered accurately from a new synthetic decision note. Paired ledgers settled and the approval and replies persisted after echo restoration. Comparative learning effectiveness remains open. [Live result](experiments/agent-authored-skills-live-results.md) · [Evidence hashes](experiments/agent-authored-skills-live-evidence.sha256) |
| SIM-LINDEN document production | **Engineering milestone closed. Initial brief, initial Writer, template fidelity and rendering, and owner-directed revision PASS. Think review FAIL.** The DOCX revision added one bold property. Both renders showed one clean page with visual differences confined to the disposition cell. The autonomous review-and-revision criterion remains unmet. All entries settled and all four placements are inactive. [Closure](experiments/document-production-sim-linden-results.md) · [Evidence hashes](experiments/document-production-sim-linden-evidence.sha256) |
| SIM-ORCHARD CRA monitoring | **Closed. Overall acceptance not met.** Brief, Writer, document production and clinical content PASS on owner review. **Think review FAIL**: Think inspected the delivered body and action table and avoided unsupported visual claims and revisions, but did not re-open the registered TXT evidence because it read registered names instead of catalog paths. Native Word edit-and-save is pending. $0.163399 total model spend settled, both placements are inactive and echo was restored. [Closure](experiments/cra-monitoring-sim-orchard-results.md) · [Evidence hashes](experiments/cra-monitoring-sim-orchard-evidence.sha256) |

These bounded demonstrations establish observed engineering behavior. Independent clinical quality on unseen tasks remains open. Preserve original E1, E1-L, E2, E3, Timeline, Studio and SIM-DAL evidence. Transfer git-ignored `runs/` evidence byte-for-byte and preserve the `gate2-baseline` tag, hash lists and review files. Verify both E1 checks and the applicable manifests after transfer. [E1 evidence manifest](experiments/e1-evidence.sha256) · [E2 conversion results](experiments/e2-conversion-results.md) · [E3 Timeline record](experiments/e3-document-timeline.md)

## Active design and open items

Think with GPT-6-Luna is the primary working agent. It discovers evidence, selects Skills and produces the work product. The owner has proposed narrowing Think's role in Writer evidence selection; see ADR-48, which is under investigation and not adopted. The optional Claude Code Harness remains available for specialists. Build on authorized project context, clinical and SOP knowledge, reusable tools and owner-reviewed Skills. Demonstrate a practical advantage over using ChatGPT or Claude directly. [Product direction and roadmap](architecture.md#product-direction) · [Shared development principles](../AGENTS.md#principles)

SIM-DAL initially lacked a bounded no-model path to the private reader. The first operator POST rejected a zero-byte request with a body stream before allocation. The corrected POST reached snapshot setup-marker verification and failed before staging. The exact marker failure remains unresolved. The digest-pinned image replaced snapshot initialization for the Think reader and retained the optional specialist harness. Cloudflare runtime verification covered PDF page and table reads, Korean DOCX and XLSX handling, baked toolchain identity, non-root parser privileges, SHA-256 source integrity, container reuse and termination. Recovery also verified authenticated workbook delivery after echo. Actual attributed compute for these placements remains unknown. [Reader decision](decisions/adr-029-prebuilt-document-reader-on-the-existing-container-binding.md) · [Limitations](limitations.md)

Current Skill authoring starts from explicit natural-language feedback. The owner reviews Markdown, case scope and the revision SHA-256. Drafts stay outside native discovery until approval, revisions keep their parent identity and approval grants no runtime permissions. Protected core Skills retain precedence. Company-wide, project-wide and personal knowledge management remain future scope. [Skill layers](architecture.md#skill-layers) · [Owner procedure](experiments/agent-authored-skills-owner-test.md#scope-and-verification)

**Clinical project knowledge (research only, 2026-12-01).** Cloudflare AI Search is recorded as a discovery index beside the existing reader and controlled register. It is not adopted, not deployed and not authorized to index. [Research](research/clinical-project-knowledge-architecture.md)

## Next session

**Resume point (2026-12-05, later): review workflow independently closed; development sequence revised.**

- **Review workflow closed.** The targeted independent verification of `73be49c` returned PASS (58/58 Product checks, TypeScript, lifecycle probes, local DOM walkthrough). Closed: pending review visibility, approval status consistency, approved-version review restriction, synthetic DOCX preview. Owner browser acceptance and deployed Product acceptance remain separate.
- **Independent product and architecture assessment** (advisory): [report](reviews/2026-12-05-independent-product-architecture-assessment.md). Accepted central conclusion: keep the architecture; next priority is practical agent intelligence and end-to-end CRA task completion.
- **Approved sequence:**
  1. Agent-driven Knowledge Discovery (Think finds and reads accessible Project and Company Knowledge; manual selection optional).
  2. Product-specific Think instructions.
  3. A practical synthetic Follow-up Letter production and quality comparison with a general-purpose AI (separately authorized paid run).
  4. Judge-assisted review.
  5. Finding-level decisions, authorized revision and re-review.
  6. Release.
- **Steps 1 and 2 implemented** on `slice-2` (`ada6648`; [ADR-70](decisions/adr-070-slice-2-agent-driven-knowledge-discovery-and-product-think.md)): optional empty start, metadata catalog (`findDocuments`), append-only connection and on-demand opening (`openDocument`), task-specific Writer inputs, product instructions, UI for selected and found sources with versions. Product contract tests, scripted-model runtime tests for scenarios A–C, local preview with a labelled simulated turn; no real model run. Details and limits: [Conversations and Think](features/conversations-and-think.md#knowledge-discovery-as-built-adr-70), [limitations](limitations.md#slice-2-agent-driven-knowledge-discovery-2026-12-05-branch-slice-2-local-only-adr-70).
- **[Independent review](reviews/2026-12-05-adr-70-independent-review.md) of `ada6648`: CONDITIONAL PASS.** Two material findings corrected on `slice-2` in `74e5465` (ADR-70 corrections). [Targeted closure verification](reviews/2026-12-05-adr-70-closure-verification.md) (owner disposition 2026-12-05): **P1 closed; both original P2 cases closed**; a residual audit-retry defect (a retry after a failed staging record reported the path without recording it) was corrected after `f646a2a`, developer verified, not yet independently closed, and must be closed before operational use with blinded clinical material: P1, a draft keeps the site and blinding restrictions of every source connected when its brief was saved (the proposal's `context`), while Writer inputs stay task-specific; P2, repeated or parallel openings of one version, and pre-ADR-70 case entries, reuse one catalog entry. Developer verification only.
- **Next action:** step 3, the private synthetic Follow-up Letter quality comparison ([procedure](experiments/follow-up-letter-comparison-procedure.md), approved 2026-12-05; SIM-WREN materials in [`evals/sim-wren/`](../evals/sim-wren/README.md): prepared; [independent material review](reviews/2026-12-05-sim-wren-material-review.md) received, its findings corrected in `0a799a6`; answer key revision 2 owner-managed and inaccessible to the evaluation agents). Remaining before the run: owner preparation (key storage and sealing, Word inspection) and execution-environment authorization. Not deployed: the company environment is preferred; `mira-dev` only temporarily after an explicit owner decision. Deployment and paid runs are each separately authorized. Draft sharing stays outside that evaluation unless its sharing contract is independently verified and added to its scope. Request limits: Product conversations and their evaluation run now allow ten Think requests (owner, 2026-12-05), with the $0.10 reservation and both $0.30 ceilings unchanged, so ten fit only while turns cost about $0.02 or less. No Judge integration or new workflow machinery.
- **Checkpoint (2026-12-05, SIM-WREN preparation accepted by the owner).** Code and materials on `slice-2` at `4447b84` (local, not pushed); `main` at `e950981`; nothing deployed; no paid model call. The SIM-WREN corpus, scoring corrections and comparison procedure are accepted and frozen: no further corpus, scoring, review-cycle or application changes. The answer key is in owner-managed storage, inaccessible to the evaluation agents; development sessions do not search for, access or ask about it. Remaining, all owner-side: final hash confirmation, Word layout inspection, execution-environment preparation, then the separately authorized deployment and paid run. Judge-assisted review, revision and later steps wait for the Product quality evaluation.
- Current feature status: [docs/features](features/README.md). `main` stays at `e950981`.

**Resume point (2026-12-05, end-of-day checkpoint): Slice 2 in development on branch `slice-2`; Slice 1 company deployment pending.**

**Slice 1 (`main`).**
- All nineteen independent findings are closed. Independently verified implementation: `1406664`.
- `main` and the deployment preparation checkpoint: `e950981`, unchanged since.
- Slice 1 remains independently deployable.
- Company Cloudflare provisioning ([checklist §C](deployment-checklist.md#c-initial-product-echo-in-the-company-environment-prepared-2026-12-05)) and deployed-product owner browser acceptance are pending. This is a separate track, waiting for company account access.

**Slice 2 (branch `slice-2`; local only, not pushed or deployed).**

| Commit | Increment |
|---|---|
| `32ee5c7` | Company Knowledge library (SOPs, working files, templates; versions, effective dates, applicability; pinned conversation sources labelled for Think and the Writer) and the local browser preview |
| `82eafb8` | Company Knowledge documentation (ADR-68) |
| `a317c38` | Stale-picker refusal with a refresh instruction; impossible calendar dates refused |
| `bac5346` | Review requests, review queues (My Workspace, project Reviews tab) and human formal approval or changes requested by Reviewer/QA |
| `05b4ac5` | Formal review documentation (ADR-69, including the agent-driven knowledge direction) |
| `2af24dd` | Review workflow corrections after the independent review: open requests first, limit after filtering; version-specific approval notice; synthetic DOCX preview draft (ADR-69 decision 2a) |
| docs after `2af24dd` | Living feature documentation in [docs/features](features/README.md); maintenance rule in AGENTS.md |
| `73be49c` | No ordinary new request on an approved version (ADR-69 decision 2b); review workflow independently verified here (PASS) |
| `ada6648` | Agent-driven knowledge discovery and Product Think instructions (ADR-70); schema v7 (`conversation_sources.origin`, `added_at`). Independent review: CONDITIONAL PASS |
| `74e5465` | ADR-70 corrections P1 (draft scope from the brief's recorded context) and P2 (one opening per version), after the [independent review](reviews/2026-12-05-adr-70-independent-review.md); [closure verification](reviews/2026-12-05-adr-70-closure-verification.md): P1 and original P2 closed |
| after `f646a2a` | ADR-70 residual: a failed staging record clears the opening and its byte reservation, so a retry stages and records again |

- **Developer verification only**, at `bac5346`:
  - `test:product` 56/56, full `test:think-rt` 96/96, shim 94/94, Reader 29/29;
  - unit, think-safety, accounting, dev-loop, s3-contracts and studio-client pass;
  - `tsc` and the dry-run `check` pass.
  This is **not independent acceptance**: no independent review of Slice 2 has been made.
- The owner accepted the Company Knowledge review (the basis for `a317c38`); the stale-picker and calendar-date corrections are independently verified.
- The review workflow (`bac5346`) had an independent review: design sound, two material findings (pending work hidden from queues; contradictory "Not approved" notice on approved versions). Both are corrected in `2af24dd` with regression tests that fail on the previous code. Developer verification of `2af24dd`: `test:product` 58/58, `test:unit` 51/51, `tsc` and the dry-run `check` pass; the preview was exercised over HTTP (queue, read-only DOCX text, approval, notice, export header). Independent re-verification and owner browser acceptance are pending.
- Schema v6 (added columns plus `review_requests`) and v7 (conversation source origin and time, ADR-70) exist only on `slice-2`.
- **Remaining limitations:** [limitations](limitations.md), the two Slice 2 sections. In short:
  - discovery is verified with scripted models only, and covers Project documents and Company Knowledge;
  - review is human only: no Judge, Evidence Inspector, revision or re-review;
  - approval is not release, and there is no release step;
  - there are no notifications;
  - the preview is not Cloudflare.

**Local browser preview (synthetic data, in memory, 127.0.0.1 only).**
- Run `npm run product:preview` and open `http://127.0.0.1:8788/preview` (`--port N` to change the port).
- Pick a synthetic user: Owner, Admin, PM, CRA or Reviewer/QA.
- The seed includes Company Knowledge and a shared synthetic DOCX follow-up letter with an open review request (one action item deliberately lacks the due date SOP-MON-01 requires).
- Feature-by-feature preview instructions: [docs/features](features/README.md#local-synthetic-preview).
- Think and the Writer are stubbed (`product-echo`).
- Checked over HTTP only; not yet clicked through by the owner.

**Product decisions in force from this development period.**
- Simplicity and proportionality come before adding defensive logic (ADR-65 "Simplify before correcting", ADR-67).
- Independent reviews assess whether correction, simplification, restriction, removal or deferral is the better response to a finding.
- Mira's primary purpose is practical CRA and PM workflow assistance.
- Reuse the established Product Foundation contracts (registry, authorization, conversation sources, execution, accounting, audit) rather than separate subsystems (ADR-68, ADR-69).
- Manual document selection and explicit task-role assignment are temporary interaction mechanisms. The intended experience is agent-driven discovery of accessible knowledge and contextual, task-specific document roles, using the existing registry, Reader and retrieval capabilities, with no deterministic applicability or role-classification engine. Manual selection stays as an optional way to direct the agent (ADR-69, decision 1).
- Historical document versions remain readable and available for appropriate clinical contexts. The picker's current-version rule is a picker constraint only (ADR-68 §4a).
- Formal approval applies to one exact registered document version (id and digest) and is distinct from release, issuance or transmission (ADR-69, decision 2).

**Next development session.**
- **Owner status (2026-12-05):** the corrections and feature documentation are accepted as developer-completed work, pending independent verification and owner acceptance. ADR-69 decision 2b (no new request on an approved version) is implemented after them, with a regression test (`test:product` 58/58).
- **Before Judge-assisted review starts:** superseded by the revised sequence above (Judge-assisted review is fourth).
- **Monitoring Companion** is recorded as a planned feature group (ADR-69; [feature documentation](features/operational-records.md#monitoring-companion-planned-feature-group)); not scheduled.
- **Judge-assisted review** (fourth in the revised sequence above): a review request starts the ADR-57 Judge path on the pinned draft version, and the agent identifies the relevant Company Knowledge itself (as discovery now does, ADR-70); the CRA does not assign reference-document roles.
- **Then:** finding-level decisions, authorized revision, re-review and release (plan §10, Slice 2).
- **Separate pending track:** company Cloudflare deployment of Slice 1 and owner browser acceptance (each step separately authorized).

**Previous resume point (2026-12-05): Product Foundation Slice 1 — implementation CLOSED; deployment preparation.**

The final independent verification of `1406664` returned **PASS**: all nineteen cumulative findings are independently closed. Code baseline: `1406664` (docs `3a12f1e`). Slice 1 has not been deployed anywhere. The next objective is the first `product-echo` deployment in a fresh company-owned Cloudflare environment, followed by owner browser acceptance. The procedure, the required owner steps and the open decisions are in [deployment checklist §C](deployment-checklist.md#c-initial-product-echo-in-the-company-environment-prepared-2026-12-05). Nothing is created or deployed until the owner authorizes it. Slice 2 has not started. The personal `mira-dev` environment and E1/S4 evidence are unchanged.

Known non-blocking item (reviewer, not scheduled): the shared Think `getDocumentProduction` tool description still mentions the draft download and specialist notes, which Product turns no longer receive. The behaviour is correct.

**Previous resume point (2026-12-05): Product Foundation Slice 1 — PF-03 simplification completed locally (ADR-67); targeted independent verification pending.**

The verification of `3b4603c`/`a2b1eaa` confirmed the raw-draft, prior-draft and split-report corrections and found two gaps ([report](research/product-foundation-slice-1-complete-pf03-2026-12-05.md)). Both are now closed by simplification:
- Product Think's status comes from the existing classification without loading result content.
- The conversation view is decided by one final `conversationAccess`: a denial alone, or content with stale-generation reports withheld. One RPC fewer.

**PF-03 is not declared closed, Slice 1 is not accepted, and nothing is deployed or pushed.** Local results: `test:product` 52/52, full `test:think-rt` 95/95, shim 94/94, Reader 29/29; typecheck and dry-run `check` pass. Each new probe fails on `3b4603c`. **Next:** targeted verification, then controlled synthetic deployment and owner browser acceptance (separately authorized).

**Previous resume point (2026-12-05): Product Foundation Slice 1 — final PF-03 result-boundary corrections implemented locally (ADR-66); targeted independent verification pending.**

The verification of `32488bf`/`c38cdee` closed eight of the nine remaining findings (eighteen cumulative closures). PF-03 had two open result paths. Both are corrected by restriction ([report](research/product-foundation-slice-1-final-pf03-corrections-2026-12-05.md), ADR-66):
- Product Think sees production status only; produced drafts are not Reader-readable and not reused raw as prior drafts in Product cases.
- Blocked-result text is issued under one final organization decision per response.

**PF-03 is not declared closed, Slice 1 is not accepted, and nothing is deployed or pushed.** Local results: `test:product` 50/50, shim 94/94, Reader 29/29, full `test:think-rt` 95/95; typecheck and dry-run `check` pass. Each new probe fails on `32488bf`. **Next:** targeted independent verification of the two paths, then controlled synthetic deployment and owner browser acceptance (separately authorized).

**Previous resume point (2026-12-05): Product Foundation Slice 1 — simplification-first corrections implemented locally (ADR-65); independent verification pending.**

The independent verification of `9b93121` closed PF-02, PF-07, CV-03 and N-03. It left PF-03, PF-06, PF-08, PF-10, PF-11, N-01 and N-02 partial and found two new defects. Following the owner direction "Simplify Before Correcting", the corrections remove or restrict paths before adding checks ([report](research/product-foundation-slice-1-simplification-corrections-2026-12-05.md), ADR-65). **Slice 1 is not accepted, and no finding is declared closed. Nothing is deployed or pushed.**

- **Removed:** the pre-submit RPC, Product admission and snapshot reads of registry bytes, and the deployment 404 heuristic.
- **Restricted:**
  - user cancellation only while running;
  - paid Product runs only on the digest-pinned image bound in the contract;
  - known Think spend immutable;
  - a target without an isolation level needs `--no-product-data`.
- **Local verification:** typecheck and the dry-run `check` pass.

  | Suite | Result |
  |---|---|
  | `test:product` | 48/48 |
  | `test:shim` | 94/94 |
  | `test-original-reader` | 29/29 |
  | full `test:think-rt` | 94/94 |
  | `test:unit` | 51/51 |
  | `test:think-safety` | 17/17 |
  | `test:accounting` | 12/12 |

  Each new probe fails on `9b93121`.
- **Next:** independent verification of the nine remaining items. Then the later gates: live preflight and Reader checks, owner browser acceptance, and paid quality checks, each separately authorized.

**Previous resume point (2026-12-04): Product Foundation Slice 1 — residual contract corrections implemented locally (ADR-64); independent verification pending.**

The targeted residual closure verification of `369f37d` failed. Residuals remained in PF-02, PF-03, PF-06, PF-07, PF-08, PF-10, PF-11 and CV-03, and it found the new N-01–N-03. The corrections are committed locally after `3183b7c`, with ADR-64, the [residual corrections report](research/product-foundation-slice-1-residual-corrections-2026-12-04.md) and the cross-cutting invariants I-1–I-8 ([architecture](architecture.md), [development checklist](development.md#product-contract-invariants-adr-64)). PF-01, PF-04, PF-05, PF-09, CV-01 and CV-02 are unchanged. **Slice 1 is not accepted, and no finding is declared closed. Nothing is deployed or pushed.**

- **Local verification:** typecheck and the dry-run `check` pass.

  | Suite | Result |
  |---|---|
  | `test:product` | 43/43 |
  | `test:shim` | 90/90 |
  | `test-original-reader` | 29/29 |
  | full `test:think-rt` | 93/93 (91/93 on the first run; the two stale `WRITER_INSTRUCTIONS_VERSION` expectations left over from `16e88bf` were updated and rerun) |
  | `test:unit` | 51/51 |
  | `test:think-safety` | 17/17 |
  | `test:accounting` | 12/12 |

  Every new reproduction fails on `3183b7c`, except the real interrupted-reconciliation test, which is regression evidence and passes on both trees.
- **Owner attention:**
  - OrganizationStore schema v5 (`exec_gen`) makes schema-4 code an invalid rollback target once persisted.
  - The E1 evidence checks fail in this CRLF working copy. The committed evidence is intact; an LF checkout of `runs/` is the owner's decision.
  - DOCX toggle handling is conservative.
  - See the report's per-finding limitations.
- **Next:** independent verification of the residual findings and N-01–N-03 against the residual-corrections commits.

**Previous resume point: Product Foundation Slice 1 — closure corrections implemented locally; targeted independent verification pending.**

The closure verification of `16e88bf` failed. PF-01–PF-11 were only partially closed, and it raised the new High findings CV-01–CV-03. The contract-level corrections and regressions are committed locally after `fcbf03a`, with ADR-63 and the [closure corrections report](research/product-foundation-slice-1-closure-corrections-2026-12-04.md). Slice 1 is not accepted, and no finding is declared closed. Nothing is deployed or pushed.

- **Local verification:** typecheck and the dry-run `check` pass.

  | Suite | Result |
  |---|---|
  | `test:product` | 39/39 |
  | `test:shim` | 84/84 |
  | `test-original-reader` | 26/26 |
  | `test:think-safety` | 17/17 |
  | `test:accounting` | 12/12 |
  | think-rt reconciliation subset | 4/4 |

  The residual-scenario probes fail on `fcbf03a`.
- **Owner attention:**
  - Organization-level PM designation is removed (CV-01), so a project whose only PM leaves has no recovery path in Slice 1.
  - The Think staged-use call site is not covered by a test.
  - A failed plain abort RPC is not persisted.
  - See the report's "Not fully addressed" section.
- **Next:** targeted independent verification of PF-01–PF-11 and CV-01–CV-03 against the closure-corrections commits.

**Previous resume point:** Product Foundation Slice 1 — review corrections PF-01–PF-11 implemented locally; independent closure verification pending.** The independent review of `f4d29b8` failed (PF-01–PF-11). The corrections are in `16e88bf` (code and regressions) with ADR-62 and the [closure report](research/product-foundation-slice-1-review-corrections-2026-12-04.md). Slice 1 is not accepted, and no finding is declared closed.
- **Local verification:** `test:product` 36/36; `test:shim` 74/74; `test:think-safety` 17/17; typecheck and the dry-run `check` pass. The 11 reproduction probes fail on the reviewed code and pass on the corrected code. E1 evidence still reports the 43 pre-existing raw-byte (CRLF) differences: not passing, untouched.
- **Next:** independent closure verification of PF-01–PF-11 against `16e88bf`. Owner decision (2026-12-04): Product Isolation Level 2 approved as the minimum rollback floor once Product data exists, on every deployment path including the Cloudflare Dashboard (a minimum, not a schema-compatibility guarantee; ADR-62). A dependency cleanup incident during this round (`node_modules` deleted and restored from the lockfile) is recorded in the closure report. Then the previous steps 3–7 below. Not authorized: further implementation, deployment, push, paid execution.
- **Deployed:** unchanged (echo `0e3ae6b9`). Nothing deployed or pushed; no paid call.

**Previous resume point (2026-12-04): Product Foundation Slice 1 — Implemented, Independent Review and Acceptance Pending.** [Checkpoint](research/product-foundation-slice-1-checkpoint-2026-12-04.md)
- **Review target:** `f4d29b8` relative to the approved plan `dcb462d` (implementation `c6d22d4`, provenance `c8d3802`, pre-acceptance corrections `f4d29b8`). The documentation checkpoint is a separate, documentation-only commit after it.
- **Deployed:** echo `0e3ae6b9` unchanged (paid execution off, Think off, `MIRA_SEED_SETUP` off, `MIRA_EXECUTION_POLICY` unset). No Product Foundation code is deployed.
- **Next:**
  1. the independent, focused Product Foundation code review;
  2. correct any material findings, then verify their closure independently;
  3. prepare the selected Cloudflare account and Access configuration ([checklist](deployment-checklist.md));
  4. obtain explicit deployment and execution authorization;
  5. synthetic browser-based owner acceptance;
  6. authorized paid document-production checks;
  7. slice 2 after slice 1 acceptance.
- **Not authorized:** deployment, paid model calls, Think on the deployment, push, account changes, real clinical data, production use.

**Earlier resume point (2026-12-03, superseded): prebuilt agent images live in echo; next is the owner S3 Studio acceptance.**
- **State:** `mira-dev` version `2e7afb65-be99-4862-a967-b56bd8c1677f` (echo; `MIRA_PAID_EXECUTION=false`, `MIRA_THINK_ENABLED=false`; `MIRA_AGENT_IMAGES=prebuilt`). `main` through `4c2af32` is on `origin/main` per the local remote-tracking ref; the end-of-day report commit is local. [Daily report](daily/2026-12-03.md).
- **Images** (built from code `d24b350`, tag `3ef18f2`; later commits were docs-only; about 2.9 GB each): writer `registry.cloudflare.com/ad95030aaf195c40a1c92eb93783824a/mira-agent-writer@sha256:6975ed2252c991016a56b06b5e9ad1ad9e0ced1290f02ced983e1df806255356`, judge `...mira-agent-judge@sha256:2ec99097115fad4c077b22acb50fa9f88d58b9c9c7ede17d6abe20b6155c8b25`. Wired in `env.dev`.
- **Rollout:** the first deploy (`mode:echo`, `199c3426`) skipped the container rollout, so runs were refused fail-closed ("no writer image is configured"). A deploy with the rollout fixed it ([development.md](development.md#prebuilt-agent-images-owner-decision-2026-12-03-default-off)).
- **Focused smoke (echo, 2 synthetic cases):** 2 writer + 2 Judge runs all succeeded. `agentImage` ok on all 4 (image and baked manifest match). Judge holds only `document-review`. The toolchain probe is intact. **Init 14–18 s** (provisioning 12–15 s, readiness 2–4 s, staging 1–2 s) versus 58–139 s on the managed setup. The first placements were not slower than the second runs. Evidence: `runs/agent-image/smoke/`. Optimization closed.
- **Owner acceptance (2026-12-03):** the prebuilt-image deployment and the startup improvement (14–18 s) are accepted. Keep the current image size and architecture; no further optimization, smoke reruns, full regression or independent review. The recorded limitations and original smoke results stand as written: the first refused deploy `199c3426`, the 4 script-side FAILs (wrong evidence route), and the probe's cosmetic `docx` line. The service stays in echo with paid execution and Think off until separately authorized.
- **Development loop:** `test:affected -- --run` now runs in parallel (`--serial` for the old order). An agent-image-only `wrangler.jsonc` edit selects the container suites, not the full regression; `test:think-rt` (about 8.5 min) dominated the full run.
- **Approvals (unchanged):** echo deployment authorized. Not authorized: paid execution, live Think, S3 paid validation, Knowledge J0/J1 paid runs, git push.
- **Next:** (in progress, owner) S3 Studio acceptance on `case-235c31c3-92b1-40c4-bdb7-ea02c1cb2159` ("SIM-PLOVER S3 acceptance", 6 files, 0 runs); checklist in the S3 entry below. All Studio operations are the owner's. After it: S3 follow-up from the owner's findings, then Company Knowledge preparation ([Stage 1 J0/J1 protocol](research/knowledge-stage1-j0-j1-protocol.md); paid runs stay unauthorized), using the streamlined workflow.

**Update (2026-12-04): code-review findings 1-8 resolved (dev tooling and docs only; uncommitted until the owner asks).** `imageOnly` is exported and strict (agent-image lines only, empty diff refused, no other variable accepted); `think-rt` and `check` run in a serial lane; `--jobs N` parses; ALL includes `check`; ADR-55, limitations and architecture record the prebuilt images; the stale development.md sentence is removed. `test:dev-loop` 6/6 and typecheck pass. No deploy, model call or push. The S3 case is unchanged (6 files, 0 runs; echo `2e7afb65`). Next: owner S3 acceptance (checklist below).

**Update (2026-12-04): cancellation during container startup fixed (local; deployment follows the stalled-run check).** Stalled revision `rev-139543c4-f637-49b0-94c6-c777c1795c25` (staging, no container instance, `runningObservedAt` never set; provisioning not resolved). Defect: an owner abort of a run whose prompt was still queued only recorded the request and was ignored until the 20-minute staging deadline. Fix in `document-agent.ts` (Writer, Judge and Revision share it): abort now withdraws the queued prompt, confirms the withdrawal, then ends the run `aborted` with a $0 `aborted_before_start` settlement (once; the ledger keeps the first report). An unconfirmed or timed-out withdrawal leaves the run open for retry, so a queued prompt can never start after settlement. A late submit success or failure cannot re-settle a cancelled run. Shim 61/61. Unrelated: `test:e1-preservation` fails on a `raw/T01.json` hash ([limitations](limitations.md#existing-evidence-integrity-issue-recorded-2026-12-04-not-investigated)).


**Update (2026-12-04, Product Foundation plan refined; awaiting owner approval):** the [implementation plan](research/product-foundation-implementation-plan.md) now covers:
- the long-term information architecture: global navigation; Project Workspace sections; Documents, Tasks and Calendar as permission-filtered views; the assistant in context; Studio separate;
- a feature-to-section mapping of the whole established inventory;
- the multi-tenant entity model: stable internal users bound to Cloudflare Access; Institution global vs organization-private Study Site; case → Work Session under Project;
- a four-axis role model and permission matrix (platform, organization, project, site; four distinct approvals);
- tenant isolation across every store (one Durable Object per organization recommended);
- CRA, PM and Admin layouts;
- the implementation constraints in the current case-keyed code;
- a revised slice 1, which makes the hard-to-change decisions;
- a now / later / SaaS table.

No implementation until approved. Core readiness decisions and S4 limitations unchanged.

**Update (2026-12-04, Core System readiness formally closed; S4 final disposition; Product Foundation plan proposed):**
- **Core System readiness review closed.** F1, F2 and F3 were independently verified and closed. Deployed echo version: `0e3ae6b9-d9bf-4c63-bb57-bff8a4283ab3`.
- **Template-seeding cancellation race recorded as a mandatory activation prerequisite** ([limitations](limitations.md#core-readiness-review-4c2af32e9f1cf0-2026-12-04-corrected-f1-f3-deferred-items)). It predates the F1 correction and is unreachable while `MIRA_SEED_SETUP` stays disabled, which it must. The `agents` 0.34.1 upgrade verification requirement stands.
- **S4 final disposition** ([ADR-57](decisions/adr-057-s4-final-disposition-core-system-readiness-closure-and.md), [S4 record §14](experiments/s4-integrated-evaluation-record.md#14-final-disposition-owner-2026-12-04)):
  - Company Knowledge is adopted for the tested uploaded-document Judge path only.
  - Overall S4 acceptance is **withheld**: the VEILWATER reply-route omission and the unmet DUSKMARSH selection requirement stand.
  - The Core System is approved for synthetic/internal Product Foundation and feature development with human evidence review, approval and release checks.
  - Real clinical data and production use remain unauthorized.
- **Next:** the owner reviews the [Product Foundation implementation plan](research/product-foundation-implementation-plan.md). It proposes three vertical slices:
  1. draft a site document, complete and checkable, including the VEILWATER required-content correction;
  2. review and correct before issue;
  3. open items and commitments.

  It also covers the foundation decisions and the mapping of deferred readiness items to slices. **No implementation until approved.** Paid execution and Think stay off; no push.

**Update (2026-12-04, slice 1 pre-acceptance corrections; local; not deployed):** slice 1 acceptance is not granted yet. ADR-61 and the run-start provenance of `c8d3802` are accepted; the drain gate and deploy-during-run verification are prerequisites for operational use, not for synthetic slice 1 acceptance.
- **Product document reader restored.** The existing reader (same container, lease, deadline and Think-booking checks) now serves product conversations. Scope comes from the case record (`org/<orgId>/d/`), and the file must be the exact registered source version and digest. Before any container start, the Organization store re-checks:
  - that the conversation is open and owned by the user;
  - that the user still holds `assistant.use`;
  - that the user can still read every source (sites, private records, blinding);
  - that the key is a source version of that conversation.
- **Required-content verification (assessment schema 2).** The Writer's report and the platform's text check are kept apart. The check reads the body, headers, footers, footnotes and endnotes. It reports `text_present` (with the parts), `text_absent`, `unverified` (counted as needing attention, never as passed) or `not_applicable`. No placement, completeness or correctness claim is made.
- **Revocation** stays conservative. The UI now explains why a locked conversation never reopens.
- **Conversation storage purge** stays a mandatory prerequisite before genuine multi-user use.
- **Provenance** (no new subsystem):
  - Think requests record their admission identity (`config.deployment`) and `settled_version`;
  - Writer, Judge and Revision records add `settledWorkerVersionId` (runtime continuity, distinct from admission);
  - Organization usage rows add `recorded_version` (store schema v2, additive).
- **[Deployment checklist](deployment-checklist.md)** covers the existing personal account and a fresh company account: Access, identity variables, storage classes and migrations, images, gateway, secrets, bootstrap and the operational requirements. No resource was created or changed.
- **Verification (local):**
  - `test:product` 24/24 (allowed XLSX read with the exact registry bytes staged; reader refusals before any container start for non-sources, Studio files, revoked unblinding, revoked site assignment and deleted conversations; schema-2 statuses; header/footer parts);
  - `test:shim` 72/72 (admission vs settlement version);
  - `test:think-rt` 85/85 (two stale `2026-12-03.3` Writer-instruction expectations from slice 1 corrected to `2026-12-04.1`);
  - original-reader suite 22/22;
  - all pass: typecheck, dry-run check, `test:unit`, `test:s3-contracts`, `test:studio-client`, `test:think-safety`, `test:selftest-shim`, `test:utility-shim`, `test:accounting`, `test:think-responses`, `test:timeline-b` and `test:dev-loop`;
  - `test:e1-preservation` fails only on the recorded `raw/T01.json` working-copy hash; no evidence was touched.
- **Next:** independent, focused Product Foundation code review.

**Update (2026-12-04, Product Foundation approved; slice 1 implemented locally; not deployed):**
- **Approval** ([ADR-58](decisions/adr-058-product-foundation-approval-and-slice-1-design-owner.md)): plan `dcb462d` accepted with clarifications, folded into the [plan](research/product-foundation-implementation-plan.md). Later the same day: IRB Watch becomes a future Institution Data Service with My IRB in Mira; Cloudflare Access stays the auth provider; no Supabase Auth ([ADR-59](decisions/adr-059-irb-watch-integration-direction-and-authentication-provider.md)). Shared-foundation and account-portability constraints are in [ADR-60](decisions/adr-060-shared-product-foundation-and-cloudflare-account.md). All three are recorded only; none expands slice 1.
- **Slice 1** ([plan §16](research/product-foundation-implementation-plan.md#16-slice-1-as-implemented-2026-12-04)):
  - Access-verified sign-in and explicit invitations;
  - one Organization store per organization plus a global directory;
  - the fixed role table, sites, assignments and unblinding delegation;
  - the immutable document registry under `org/<orgId>/`;
  - private conversations backed by product cases;
  - the per-role execution policy (off by default);
  - the required-content correction (Writer instructions `2026-12-04.1`);
  - personal derived drafts with the assessment, content review, audited draft export and narrow-scope sharing;
  - usage and audit;
  - the `/app` page with Workspace, Resources, Management and Project Overview, Documents, Monitoring and Team;
  - Studio and admin guards for tenant cases.
- **Verification:** `test:product` 22/22 (including negative isolation across users, projects, sites, admin roles, a second organization, revocation, derived drafts, Studio/admin tokens). Preserved: typecheck; `test:shim` 70/70; `test:unit`; `test:s3-contracts`; `test:studio-client` 13/13; `test:think-safety`; `test:selftest-shim` 26/26; `test:utility-shim`; `test:accounting`; `test:think-responses`; `test:timeline-b`; `test:dev-loop`. `test:e1-preservation` fails on the already recorded `raw/T01.json` working-copy hash (its committed blob matches; [limitations](limitations.md#existing-evidence-integrity-issue-recorded-2026-12-04-not-investigated)); no evidence was touched.
- **Blockers for owner acceptance as a CRA** (need separate owner action or approval):
  1. a Cloudflare Access application for `/app` and `/api/app/*` (team domain and AUD into the environment);
  2. a deployment carrying migration `v3` with `MIRA_EXECUTION_POLICY=per-role` and Think enabled (metered);
  3. paid Writer checks per document type.

  Accepted gaps are in [limitations](limitations.md#product-foundation-slice-1-implemented-locally-2026-12-04).
- **Safe updates while users are active** ([ADR-61](decisions/adr-061-safe-application-updates-while-users-are-active-owner.md)): recorded as operational requirements with the reviewed Cloudflare behaviour (deferred Durable Object updates; `durable_object` container scheduling) and a production procedure ([development.md](development.md#safe-updates-while-users-are-active-operational-requirements)). Implemented: Writer, Judge and Revision runs record the admitting Worker version and execution configuration (`deployment`; shim 71/71). Not built: the drain gate.
- **Unchanged:** echo `0e3ae6b9` deployed; paid execution and Think off; `MIRA_SEED_SETUP` off; real clinical data and production use unauthorized; no push.

**Update (2026-12-04, Core System readiness closed; final F1 correction deployed):** the owner accepted `e645b88`. One normal echo deployment: **`0e3ae6b9-d9bf-4c63-bb57-bff8a4283ab3`** (verified: runtime echo, paid execution off, Think off; container images and Skills digests unchanged: Writer `63ebfba7…`/`7b9f1cfc…`, Judge `b9d1a187…`/`81a22b51…`, Reader `0596fb35…`; no image rebuild). Settlement semantics: **proven non-execution** ($0, "aborted_before_start") only when no container was ever launched for the run; **possible execution** (launch record present, no start evidence) is settled as started, usually uncertain, and requires owner reconciliation. **Upgrade verification requirement:** this proof depends on `agents` 0.34.1 harness semantics (launch record `container-harness:runtime` persisted before the container starts and never deleted; prompts sent only to a launched container; withdrawal settles the operation locally and it is never resent). Any `agents` upgrade must re-verify these against the new harness source and re-run the cancel-before-start shim scenarios before deployment ([limitations](limitations.md#core-readiness-review-4c2af32e9f1cf0-2026-12-04-corrected-f1-f3-deferred-items)). Core System correction work ends here. **Next:** Product Foundation implementation under synthetic/internal-data restrictions, subject to the final readiness closure and S4 adjudication. S4 evidence unchanged. Not authorized: paid runs, Think, push.

**Update (2026-12-04, final F1 correction; local, not deployed):** the closure verification found F1 PARTIAL: withdrawal settles the harness operation at once even when the prompt was already sent to the container and the daemon has started it, so an empty pending list and transcript do not prove non-delivery. Correction (`src/agents/document-agent.ts`, `#deliveryEvidence`): a cancellation settles $0 "never ran" only when, after the confirmed withdrawal, the harness has **no launch record** for this run (`harness.container().runtimeId` absent). The harness persists that record before starting a container, never deletes it, and sends prompts only to containers it launched; one Durable Object per run, so one read covers the whole history (no reliance on "not running" observations). Otherwise (record present, no evidence) the running path ends the run with started, possibly uncertain, accounting; no harness answer → unconfirmed, guard retries. Reproduced first (new shim scenario settled $0 never-ran on `e785c8d`), then 70/70 shim, typecheck clean. Consequence: a cancellation after the container launch began is no longer $0; it is settled as started (usually uncertain) for owner reconciliation. Needs one echo Worker deploy when authorized; no image or Skill change. F2 and F3 unchanged.

**Update (2026-12-04, readiness findings F1-F3 closed and deployed):** the owner accepted the corrections in `e785c8d`. One normal echo deployment: **`6700266e-e3e3-4599-981e-1a9e2b249530`** (verified: runtime echo, paid execution off, Think off, no experiment; served `/studio.js` contains the F3 binding display). Container images and Skills digests unchanged (Writer `63ebfba7…`/`7b9f1cfc…`, Judge `b9d1a187…`/`81a22b51…`, Reader `0596fb35…`); no image rebuild; container rollout none. The reviewer's three readiness conditions are satisfied: conditionally ready for synthetic/internal Product Foundation development; **not** ready for real clinical data or production. Deferred items: [limitations](limitations.md#core-readiness-review-4c2af32e9f1cf0-2026-12-04-corrected-f1-f3-deferred-items). S4 evidence unchanged; independent S4 evaluation remains with the owner and evaluators. Not authorized: paid runs, Think, push.

**Update (2026-12-04, core readiness findings F1-F3 corrected locally; not deployed):** the owner accepted the independent readiness review of `4c2af32..e9f1cf0` (conditionally ready for synthetic/internal Product Foundation work after three corrections; not ready for real data or production) and authorized F1-F3 only.
- **F1 cancel-before-start race** (`src/agents/document-agent.ts`): a confirmed withdrawal no longer proves non-execution. The cancellation settles $0 "never ran" only when non-delivery is established (no observed running state and no `<runId>:user` entry in the harness transcript); delivered → the running path ends it with its normal, possibly uncertain, accounting; unreadable transcript → unconfirmed (guard retries). Staging and post-wait saves are compare-and-set (`#update`): re-read, never write over a terminal record; this also keeps `runningObservedAt`. Reproduced first (two shim scenarios failed: $0 never-ran settlement after delivery; terminal record overwritten to running), then fixed.
- **F2 elements** (`src/studio/findings.ts`): the selected-findings rule no longer restricts changes to elements marked missing; elements neither authorize nor veto; every approved location is handled; conflicts are re-checked against the sources and reported as not applied (existing revision contract). Selections without elements unchanged.
- **F3 revision binding** (`src/studio/findings.ts`, `api.ts`, `app.js.txt`): the authorization summary carries the server-resolved binding (originating Judge run, review kind initial/run/closure/independent, base version name and digest, base origin case file or run output) and review-qualified ids (`judge-…#JF-nn`); the findings panel, the revision section and the paid confirmation show them. Confirmation integrity (digest of the staged `selected-findings.json`) and lineage checks unchanged.
- **Focused tests:** shim 69/69 (2 new race scenarios; 2 summary expectations updated for the added binding), unit 51/51 (F2 all-unclear case, F3 summary), Studio client 13/13 (new F3 display test), S3 contracts 8/8, typecheck clean.
- **Deployment:** Worker code and the Studio page only; no Skill or image change, so no image rebuild. One normal echo deployment (`npm run mode:echo`, container rollout none) when authorized. Deferred items: [limitations](limitations.md#core-readiness-review-4c2af32e9f1cf0-2026-12-04-corrected-f1-f3-deferred-items). Not authorized: deploy, paid runs, push.

**Update (2026-12-04, S4 executed; mechanically complete; awaiting independent evaluation):** all authorized S4 executions ran once with no retries (E1-E2, T1-T2, L1-L15). Total **$2.381666 of $9.30** (CK $0.770813 / $4.00; Think $0.004856 / $0.30; integrated $1.605997 / $5.00); every ledger settled. Echo restored and verified `93355d36-0c28-4034-ad68-701a8b986a78` (paid off, Think off). Deviations D1 (L9: 4 approved findings) and D2 (L12 started from L11's findings, so the specified L8 conflict branch is not exercised as specified) and the unexercised requirements are in the [S4 record §11-13](experiments/s4-integrated-evaluation-record.md#12-mechanical-completion-report-developer-side-no-interpretation-or-scoring); evidence `runs/s4/` with `evidence-manifest.sha256`. Next: independent evaluation (owner and evaluators). Not authorized: further runs, implementation, push.

**Update (2026-12-04, S4 prepared; nothing executed):** independent fixture accepted and verified read-only (fixture manifest `933c7586…`; sealed scoring manifest `41b620f5…`, the SHA-256 of `owner-only/sealed-scoring-manifest.json`; rehash PASS, 11 packages, 108 members). Seals, approved deviations, the implemented-versus-design-only boundary, the execution matrix (14 required executions plus 1 optional and 2 no-cost boundary checks), stopping conditions and budget ($2.0–4.7 estimated; $9.30 proposed maximum: CK $4.00, integrated $5.00, Think $0.30) are in the [S4 record](experiments/s4-integrated-evaluation-record.md). Read-only tooling: `runs/s4/rehash.mjs`, `runs/s4/verify-case.mjs`. Echo; paid off; Think off.

**Update (2026-12-04, runtime image check on `c0ac4e8f`: PASS):** two free echo runs started by the owner in Studio, case `case-8fc55a1c-4771-46f1-939c-70d7b7acfaf3` ("prebuilt image smoke 1", existing synthetic inputs). Writer `bf284dc2-abeb-4e00-b2f4-d447f719431f` and Judge `judge-7b0780c2-dc24-4c68-a51b-85d8ad0bc737`: `agentImage` state `match` on both (observed image = pinned digest `…writer@sha256:63ebfba7…` / `…judge@sha256:b9d1a187…`; baked Skills `7b9f1cfc…` / `81a22b51…`; roles writer / judge; Judge holds only `document-review`). Both initialized (provisioning 7-8 s, readiness 1-2 s, staging under 1 s), staged their pinned inputs, collected and settled at $0. No further verification cycle; next is S4 readiness. Echo; paid off; Think off.

**Update (2026-12-04, consolidated image rebuild and echo deployment):** owner-authorized. `image:prepare`, then both agent images built from `64d3722` and pushed to the Cloudflare registry: Writer/Revision `mira-agent-writer@sha256:63ebfba7cc24336323f1f770ff5d75625ad205a72e5e28aa89295a343a3dda90` (baked Skills `7b9f1cfc…`, five task Skills) and Judge `mira-agent-judge@sha256:b9d1a1879a53eb410a47e82825dac58bbb8f98058186dd4451e91683ba557d4b` (baked Skills `81a22b51…`, `document-review` only); baked manifests read from the built images match. Reader image unchanged (`mira-original-reader@sha256:0596fb35…`). `wrangler.jsonc` image map and `MIRA_AGENT_IMAGE_SKILLS` updated; one deploy WITH the container rollout using the echo vars: version `c0ac4e8f-9776-461a-8189-7a7da1296f32`, verified echo (runtime echo, paid off, Think off; version vars confirmed with `wrangler versions view`). Runtime image observation (`agentImage` on a run) was not exercised: no run was started. Includes the F1 coverage correction. No Git push. Architecture clarification (core systems and knowledge domains) recorded in [architecture](architecture.md#roadmap) and [proposal section 13](research/mira-2-implementation-proposal.md#13-core-systems-knowledge-domains-and-composition-clarification-2026-12-04).

**Update (2026-12-04, C3 and review-method implementation, local):** owner approved the design and authorized the minimum implementation ([ADR-56 amendment 2](decisions/README.md); [design note section 9](research/c3-roles-and-element-verification-design.md#9-owner-resolutions-and-implementation-record-2026-12-04)). Done locally: optional finding `elements` (fail-closed when invalid; carried into `selected-findings.json` as context only), optional per-source `taskRoles` on uploaded-document reviews (recorded, staged, confirmation-bound in Studio; stored file roles untouched), the general review-method section in the document-review Skill, minimal Studio controls. Focused tests passed: typecheck, test:unit 49/49, test:shim 67/67, test:studio-client 12/12, test:s3-contracts 8/8, test:selftest-shim 26/26. **Before the next echo deployment:** rebuild both agent images (Skills digests writer `7b9f1cfc…`, judge `81a22b51…`), update `MIRA_AGENT_IMAGE_SKILLS` and the image map, deploy with the container rollout (includes F1). Not deployed, no images built, no paid calls, no push. Echo; paid off; Think off.

**Update (2026-12-04, causal classification received):** evaluator found no evidence that SOP version, applicability or source-role labelling contributed to the four false confirmed defects (overstated missing elements; compatible wording treated as discrepancy); mechanisms plausible, unproven ([record §8.6](experiments/knowledge-stage1-record.md)). ADR-56 amended: C3 kept as architecture, not a demonstrated remedy; general method (requirement-level verification, semantic and operational assessment) as guidance in the existing document-review Skill plus one optional `elements` finding field; S4 reduced to two arms (S4-J0 improved method no knowledge; S4-J1 same with knowledge and C3 roles; two replicates each; fresh fixture), since the protocol does not require an old-versus-new labelling arm; labelling comparison only conditional. [Design note](research/c3-roles-and-element-verification-design.md) completed. Product Foundation has no dependency on unresolved results. Nothing implemented; no tests, deployments, model calls or push. Echo; paid off; Think off.

**Update (2026-12-04, owner decision on the Stage 1 follow-up):** [ADR-56](decisions/adr-056-company-knowledge-follow-up-after-stage-1-c3-and-element.md). F1 correction rides the next normal echo deployment (no deployment for it alone). Design note [C3 and element-level verification](research/c3-roles-and-element-verification-design.md) prepared (design only). Remaining Company Knowledge comparison carried into S4 (three arms A/B/C; no Stage 1b unless unavoidable). Evaluator causal classification of false confirmed defects pending. Product Foundation proceeds in parallel at design level only; unaccepted Company Knowledge excluded from product reliance. Nothing implemented; no tests, deployments, model calls or push. Echo; paid off; Think off.

**Update (2026-12-04, Knowledge Stage 1 outcome and follow-up):** independent evaluation recorded ([record section 8](experiments/knowledge-stage1-record.md#8-independent-evaluation-outcome-and-follow-up-analysis-reported-by-the-owner-2026-12-04)): grounded procedural defects J1 4/4 versus J0 0/4 with common factual items intact (4/4), but false confirmed defects (J0-A 0, J1-A 1, J1-B 1 raw, J0-B 2) mean Stage 1 does not meet the frozen section 8 adoption criteria; raw capability versus platform-delivered findings and both deviations (billing route, case reuse) recorded. **F1** (J1-B coverage `pagesTotal: 0` made all ten findings unavailable): root cause established and `pagesTotal: 0` is now read as "not given" in `src/studio/findings.ts` (focused tests passed; local commit; **not deployed**; no image rebuild; historical output unaltered). **F2** (false omission of content present in the report): diagnosed from the traces as a requirement-decomposition and verification failure, not inspection or extraction; cause beyond that unknown; no prompt, Skill or code change; carried into Evidence Intelligence and S4 design. Echo; paid off; Think off.

**Update (2026-12-04, Knowledge Stage 1 execution complete):** all four runs preserved in `runs/knowledge-s1/` with the [manifest](experiments/knowledge-s1-evidence.sha256): J0-A $0.267485, J1-A $0.210689 (BYOK); J1-B $0.211554 (after the preserved $0 failed attempt; findings flagged `invalid` by the platform validator), J0-B $0.145084 (Unified Billing, declared deviation). Stage 1 total **$0.834812** of $4.00; the UB-SMOKE $0.102859 is separate. Mechanical equivalence checks passed for every run. Echo `d183f2b2-3ba4-455c-aded-ea0c12b40115` (paid off, Think off). The developer session did not read or score findings. **Next:** the owner's blinded independent scoring against the sealed criteria ([record](experiments/knowledge-stage1-record.md)); the decision table is protocol section 8; any later stage needs its own approval.

**Update (2026-12-04, Unified Billing smoke succeeded; Stage 1 may resume):** the owner-started UB-SMOKE Judge review succeeded through Unified Billing (run `judge-10646c11-6a6b-456f-af57-dcf51534e559`, settled $0.102859, same model, image digest, Skills and Claude Code 2.1.289; no `count_tokens` effect). Echo restored. J1-B and J0-B resume under the declared billing-route deviation ([record section 6a](experiments/knowledge-stage1-record.md#6a-declared-experimental-deviation-billing-route-recorded-2026-12-04)) without another smoke; credit-balance comparison is the owner's, the Gateway log was not read.

**Update (2026-12-04, Unified Billing route code change; smoke pending):** the stored Anthropic key was deleted by the owner; the Worker's `cf-aig-byok-alias: default` then returned Gateway error 2040, so `src/runtime/gateway.ts` now omits the alias header unless `MIRA_BYOK_ALIAS` is set (`9fd1170`; unit test in `test:dev-loop`; typecheck, shim 66/66, selftest-shim passed). One echo deployment `b10014da-3c59-4b3d-a116-12669359501f` (paid off, Think off, images and Think unchanged). With the header omitted the Gateway takes the Unified Billing path (error 2049 only because `count_tokens` is unsupported there). Deduction is not yet verified: next is one minimal synthetic paid smoke started by the owner under separate authorization. Stage 1 J1-B and J0-B remain on hold; declared route deviation in the [record](experiments/knowledge-stage1-record.md#6a-declared-experimental-deviation-billing-route-recorded-2026-12-04).

**Update (2026-12-04, Unified Billing migration probe):** $20 Unified Billing credits purchased and the Gateway configured by the owner. One authorized `count_tokens` probe returned Anthropic "credit balance is too low": the stored BYOK `default` key still takes precedence over Unified Billing, so the migration is **not yet in effect**; the alias header is not the cause and no code was changed. Next owner action: remove the stored Anthropic `default` key in the Gateway; then a further authorized probe, then one minimal synthetic paid smoke to verify deduction. The route change is recorded as a declared deviation in the [Stage 1 record](experiments/knowledge-stage1-record.md#6a-declared-experimental-deviation-billing-route-recorded-2026-12-04) (J0-A and J1-A BYOK; J1-B and J0-B Unified Billing). Service stays in echo; Think untouched.

**Update (2026-12-04, Knowledge Stage 1 paused after run 3; echo restored):** runs 1 (J0-A, $0.267485) and 2 (J1-A, $0.210689) completed and passed the mechanical checks; run 3 (J1-B) never executed: the provider answered "Credit balance is too low" (0 tokens, settled $0). All three preserved in `runs/knowledge-s1/` with a [manifest](experiments/knowledge-s1-evidence.sha256); J0-B (run 4) not started. Echo `855fe93e` verified (paid off, Think off). The owner is assessing a billing migration to AI Gateway Unified Billing (assessment only; nothing implemented, no credential removed, no deployment). The remaining runs are not to be treated as equivalent if the upstream route changes.

**Update (2026-12-04, roadmap record):** Evidence Intelligence & Source Traceability recorded as a planned cross-cutting capability ([architecture](architecture.md#product-direction); claim-level citations, source identity and location, evidence states, pinned versions, Evidence Inspector). Planning only; the frozen Knowledge Stage 1 evaluation is unchanged and still awaits the first J0 case.

**Update (2026-12-04, Knowledge Stage 1 fixture accepted; ready, not started):** PACE-LANTERN (QVA-462) accepted. Frozen: fixture manifest `86b1620c14422cf6d96813731a44c669c45f3484a96cb95e3ceeeb0ca1b6d9a6`, sealed criteria digest file `3cce63650bd141c9c01a7fc955dfcd131a4f777a4ee411972390bb3df611904a`. J0 10 event files (incl. the six-page DOCX target); J1 the identical 10 plus 6 knowledge files (incl. a superseded SOP revision); order J0, J1, J1, J0; four fresh cases; $4.00 total, $1.00 per run; Think off. The owner creates the cases, uploads and starts each Judge review; the developer verifies each case read-only first (`runs/knowledge-s1/verify-case.mjs`), switches to live after the first verified case, preserves evidence and runs mechanical checks after each run (`preserve-run.mjs`), and restores echo after the fourth. The criteria, answer key and worksheet are not inspected. Procedure, instructions and run log: [experiment record](experiments/knowledge-stage1-record.md). No code, test or deployment change; the tracked-token item stays deferred.

**Update (2026-12-04, deferred security item; Knowledge Stage 1 proceeds):** the tracked development tokens (`runs/.admin-token`, `runs/.studio-token`) are recorded in [limitations](limitations.md#deferred-security-item-development-credentials-tracked-in-git-recorded-2026-12-04-deferred-by-the-owner) as deferred by the owner until before production or external distribution; nothing was rotated or changed. Company Knowledge Stage 1 stays as prepared ([protocol section 12](research/knowledge-stage1-j0-j1-protocol.md#12-stage-1-readiness-prepared-2026-12-04-not-authorized-to-run)): the independent evaluator prepares the fixture and the sealed scoring criteria separately; the owner then supplies the two digests and live-mode authorization ($4.00). Paid execution and Think stay off; no code changes, tests or deployments.

**Update (2026-12-04, S3 closed, qualified acceptance; Knowledge Stage 1 ready for authorization).** The owner accepted the SIM-HERON paid validation. Both Writer productions succeeded and met the mechanical criteria (21 designated files and `request.md` staged and digest-matched; per-output template binding; DOCX validation; prebuilt image matched). Settled costs: Think **$0.002112**, memo **$0.293769**, letter **$0.192103**, total **$0.487984** of the $2.20 envelope; echo restored and verified (`9a509b48-419a-41ce-a4a6-3633327db853`, paid off, Think off). Independent review (owner-reported): the memo is suitable for Sponsor Quality review; the SAE letter needs a substantive correction (2032-04-09 as best-supported onset, pending PI confirmation); runtime acceptance was not independently re-verified; LibreOffice and Word rendering verifications stay distinct. Quality findings 1-8, the remaining weaknesses and the open limitations (container provisioning stall; E1 evidence hash) are in [S3 plan sections 9.8-9.9](research/s3-direct-evidence-plan.md#98-paid-capability-validation-sim-heron-and-closure-2026-12-04). Evidence: `runs/s3-heron/` with [manifest](experiments/s3-heron-paid-evidence.sha256). Outputs are not revised; no prompt patch; no further S3 evaluation. **Next:** Company Knowledge Stage 1 (J0/J1), prepared in [protocol sections 11-12](research/knowledge-stage1-j0-j1-protocol.md#12-stage-1-readiness-prepared-2026-12-04-not-authorized-to-run) and waiting for the owner's fixture, sealed-criteria digest and authorization ($4.00, order J0, J1, J1, J0). Not authorized: Stage 1 execution, paid execution, Think, push.

**Update (2026-12-04, fixture accepted):** SIM-HERON fixture and instructions accepted; owner uploads the case; paid execution and Think stay off until the upload is verified read-only. Think budget confirmed in code: $0.10 per request, 2 requests per case, so at most $0.20; Writers $1.00 each, started one at a time; envelope $2.20. Document Intelligence Infrastructure & Enterprise Connectivity recorded as a planned cross-cutting capability ([architecture](architecture.md#product-direction)).

**Update (2026-12-04, S3 paid-validation preparation): fixture ready, nothing executed.** Lifecycle correction task closed (provisioning stall and E1 evidence hash stay recorded as limitations). Fresh synthetic fixture SIM-HERON (21 files: 19 sources, 2 templates; 2 deliverables; deliberate conflicts; facts only in xlsx cells) is outside the repository at C:/Users/warwa/Documents/mira-s3-paid-fixture/ (README-OWNER.md, MANIFEST.sha256, owner-only expected-facts.md, regenerating build/). Plan: [S3 plan section 7](research/s3-direct-evidence-plan.md#7-proposed-paid-capability-validation-separate-approval), envelope $2.20, no Judge. Awaiting the owner's approval of the fixture and instructions; paid execution and Think stay off. Roadmap: Interactive Task Resolution recorded as a planned cross-cutting capability ([architecture](architecture.md#product-direction)).

**Update (2026-12-04, evening): S3 owner acceptance steps 1-5 accepted (qualified); staging-deadline fix committed (`4f65bcc`) and deployed in echo as `758279a9-de6f-40df-a978-a667c855beb4`; paid and Think off, image map unchanged.** Record: [S3 plan 9.7](research/s3-direct-evidence-plan.md#97-owner-acceptance-qualified-2026-12-04) (stalled revision and successful retry both preserved). The deadline is absolute from the persisted submission time; staging, cancellation and submit harness calls are bounded; the no-container image observation is `unavailable`, not a mismatch. Shim 66/66, dev-loop 6/6, unit 46/46, typecheck; `test:e1-preservation` fails on the existing evidence hash. The provisioning stall stays unexplained. **Next:** S3 paid validation ([plan section 7](research/s3-direct-evidence-plan.md#7-proposed-paid-capability-validation-separate-approval), $2.20, not authorized) and Company Knowledge Stage 1 (not authorized).

**Update (2026-12-04, later): cancellation fix deployed in echo as `69cd8406-f585-43ba-8d92-6b37ed046af6`** (`7118f01`; normal `mode:echo`, interlock unchanged; paid and Think off; image map in `wrangler.jsonc` unchanged, no rollout). The stalled revision is terminal (`not_started`, $0 settled). Three lifecycle issues are open, the staging deadline one before any paid validation: [limitations](limitations.md#open-lifecycle-issues-from-the-stalled-revision-recorded-2026-12-04). Next: owner S3 acceptance step 5 retry.


**Final code review (2026-12-03, `/code-review` of today's session changes; no fixes, no suites, no deploy).** Eight findings. All are in dev tooling (`scripts/affected-tests.mjs`) or docs. None concerns runtime authorization, execution isolation, budgets or data integrity, and the deployment is unaffected (echo `2e7afb65`; paid and Think off). The review reported no findings on the S3 or prebuilt-image runtime code. Address tomorrow, material first:
- **P1 (material: can skip a needed regression):**
  1. `affected-tests.mjs:59` `imageOnly` is too broad. Any changed line containing `"images"` or `"reader"`, a bracket- or comma-only line, or the *removal* of `"MIRA_THINK_ENABLED": "false"` counts as image-only, so a real config change gets the container set instead of ALL. Verified: the top-level config has no image map today, so the review's production-reader example can't happen yet; the other cases stand. Fix: restrict to `env.dev` `containers[].images` writer/judge lines and `MIRA_AGENT_*` vars; never accept removals of other vars.
  2. `affected-tests.mjs:59` an empty diff (mode-only change, untracked/new `wrangler.jsonc`) is classed as image-only, because `[].every()` is true. Fix: require at least one changed line.
  3. `affected-tests.mjs:74` parallel `--run` (now the default) starts `test:think-rt` (workerd, 180 s timeout) beside other suites and beside `check`, which shares `.wrangler/`. This risks spurious FAILs. Fix: run `think-rt` and `check` in a serial lane.
- **P2 (nits):**
  4. `development.md:85` still says the "normal echo deploy carries" the image map, contradicting the new rollout paragraph (confirmed). Remove that sentence.
  5. No `test-dev-loop` cases for the new `agent-images` rule or `imageOnly` (AGENTS.md regression-test rule). Export `imageOnly(diffText)` and add cases with findings 1–2.
  6. `--jobs 4` (space form) is parsed as the git base and crashes; `--jobs=4` works.
  7. Prebuilt-image enablement is not yet reflected in `decisions.md`, `limitations.md` or `architecture.md` (AGENTS.md doc rule). Record the enablement and its qualifications.
- **Pre-existing:** 8. an ALL selection does not run `check` (`wrangler deploy --dry-run`); add it.
- **Tomorrow:** fix 1–3 with 5 (one small change to the runner plus tests; run `test:dev-loop` only), fix the docs in 4 and 7, take 6 and 8 if trivial. Then S3 owner acceptance.

**Update (2026-12-03): prebuilt agent images prepared (default off); development-loop tools added.** Writer/Revision and Judge images (`src/runtime/agent.Dockerfile`, SDK custom-image route) are ready for the owner to build and push. The commands and the deploy wiring are in [development.md](development.md#prebuilt-agent-images-owner-decision-2026-12-03-default-off). After the push: one echo deploy with a container rollout, a focused smoke run for each role, and a before/after startup breakdown. Startup timing is now recorded per run. New: `test:affected`, `test:dev-loop`, and paired independent reviews in `studio-e2e.mjs`. Local: every fast suite passes, shim 50/50. Not yet deployed.

**Update (2026-12-03): S3 deployed in echo; owner acceptance ready.** Deployment `f849647d` (echo; paid and Think off). Auth 30/30, e2e 55/55, focused check 22/24 as run, with two script assertions corrected from retained evidence ([S3 §9.6](research/s3-direct-evidence-plan.md#96-echo-deployment-and-owner-acceptance-2026-12-03)). Paid S3 validation ($2.20) is not authorized.

**Owner checklist** (case "SIM-PLOVER S3 acceptance"; reload the Studio tab first; about 15 minutes; echo, so outputs are stand-ins):
1. **Writer, two templates.** Tick both templates. Enter the output field below, then start:
   ```
   pl04-followup-letter.docx | plv-followup-letter-template.docx
   pl04-action-log.docx | plv-action-log-template.docx
   visit-summary.md | -
   ```
   Expect:
   - four files: the three declared plus `notes.md`;
   - verification naming each output with its own template and digest; level `limited` is expected, because the templates have no content controls;
   - the input record reads `일치` (matches);
   - the downloaded letter's footer reads HLC-MON-07 and the log's footer HLC-MON-11.
2. **The same with the output field empty.** Expect a refusal naming both templates, and no new run.
3. **Only the letter template ticked, output field empty.** Expect a run whose verification says INFERRED, not an exact binding.
4. **Judge review of the step 1 run, without the notes option.** Expect `notes.md` to be absent from its input record. The Writer form lists only template and reference files (existing behaviour); evidence files are used in reviews.
5. **Optional: revision.** From that review, accept JF-02 with a location. Expect the revision's outputs to show `inherited`.

**Update (2026-12-03): S3 (F1, F7, F8) implemented and locally verified; ADR-54 recorded.**
- **S3:** designated evidence, `request.md` as context (the brief governs; `blocking-conflicts.md` gives `blocked`), exact per-output template binding, and a reservation audit with a staging correspondence. [Implementation record](research/s3-direct-evidence-plan.md#9-implementation-record-2026-12-03-local-only), including departures, limitations and decisions made without guidance.
- **Tests:** `test:think-rt` 85/85 (clean run), `test:shim` 48/48 (all S2 scenarios unchanged), new `test:s3-contracts` 8/8, `test:studio-client` 10/10, every other suite, typecheck and `check`.
- **S2 contract:** `findings.ts` and the revise body unchanged; paid confirmation scenarios pass unchanged.
- **Not done (needs approval):** echo deployment and the §6 owner acceptance; paid validation stays a $2.20 candidate (Judge run not approved).
- **[ADR-54](decisions/adr-054-product-feature-development-and-acceptance-model-owner.md):** future product features are delivered end to end for direct CRA-user acceptance; Core System work keeps its gates. No change to S3/S4.
- **Service:** echo; paid execution and Think off. **No push.**

**Update (2026-12-03): S2 is closed with qualifications; ADR-53 is adopted; two proposals await approval.**
- **S2:**
  - **Owner acceptance:** §18, `bfdb9de` and echo `6a24d06c` are accepted ([§19](experiments/s2-approve-revise-rereview.md#19-s2-qualified-closure-owner-acceptance-and-frozen-baseline-2026-12-03)). The historical S2-B cause stays unresolved. Three conditions are carried forward unpassed. Total spend $0.718791.
  - **Full Think runtime suite:** 83/84. The one failure is a wall-clock deadline test that passes 3/3 in isolation.
  - **Service:** echo; paid execution and Think off.
- **[ADR-53](decisions/adr-053-product-design-track-alignment-and-target-entity-model.md):**
  - product capability groups are compositions;
  - target entity model: a case is a work session;
  - epistemic states stay distinct;
  - readiness prerequisites.

  Direction only.
- **For approval, independently:**
  - [S3 plan](research/s3-direct-evidence-plan.md) (F1, F7, F8): implementation, then echo deployment; paid validation is optional and separate.
  - [Knowledge Stage 1 protocol](research/knowledge-stage1-j0-j1-protocol.md) (J0/J1): the owner or evaluator authors and seals the fixture; recommended 2 runs per arm, $4 cap.
- **No push.**

**Update (2026-12-03): S2 targeted correction verified; the qualified closure record is ready for owner acceptance.**
- **Correction (`bfdb9de`):**
  - A visible instruction is never dropped; the server refuses an instruction without a location with a visible error.
  - The paid confirmation shows the server-resolved authorization and is bound by the digest of the staged `selected-findings.json`, so a stale confirm cannot run.
- **Tests:** `test:studio-client` 10/10 (real client and real API; the pre-correction client passes 1/10). `test:shim` 43/43. Every local suite passes; `think-rt` passes after its paid revise test was updated to confirm against the digest.
- **Deployed in echo:** `6a24d06c`, with paid execution and Think off. `studio-auth` 30/30, `studio-e2e` 55/55. The focused deployed instruction check passes: 400 without a location, exact instruction staged. **Reload any Studio tab before the next paid revision.** A page opened before this deployment cannot confirm.
- **Closure record:** [S2 record §18](experiments/s2-approve-revise-rereview.md#18-s2-qualified-closure-record-proposed-for-owner-acceptance-2026-12-03). The historical S2-B root cause stays unresolved. Not exercised: source-conflicting refusal, `not_implemented` closure, paid independent re-review. S2 total $0.718791.
- **Next:** owner acceptance of §18, the push decision, then S3 and the Knowledge Stage 1 J0/J1 evaluation, each needing separate approval.

**Update (2026-12-03): S2-B revision independently ACCEPTED against its actual authorization.** The instruction test was **NOT EXERCISED**, and the transmission root cause is **UNRESOLVED**. The diagnostic is in [S2 record §16](experiments/s2-approve-revise-rereview.md#16-owner-instruction-transmission-focused-diagnostic-2026-12-03-echo-no-implementation-change).
- **R2 evidence:** all three revise requests the server accepted lacked the instruction.
- **Local client harness:**
  - Supported interactions transmit the instruction exactly.
  - **Confirmed client defect:** an instruction on an accepted finding with no ticked location is silently dropped.
  - No existing test drives the Studio client.
- **Proposed (not implemented):** a one-condition client correction, a server-sourced decision summary in the paid confirmation dialog, and client regression tests.
- **Next:** the owner decides between a targeted correction, a prospective evaluation, or closing S2 with the conditions documented. The service stays in echo (`46b93f2f`).

**Update (2026-12-03): S2-B revision done** (`rev-3638554c…`, $0.127211 settled; S2 total $0.718791 of $3.00). Echo restored (`46b93f2f`). **The frozen JF-01 owner instruction ("…to 44") is absent from the server-resolved decisions, so it did not reach the reviser.** The reviser applied the Judge's correction 42 → 43 within the approved location; nothing else changed apart from the XML declaration being re-serialized. Tier 1 criterion 2 is not met; the source-conflicting instruction test was not exercised ([S2 record §14](experiments/s2-approve-revise-rereview.md#14-s2-b-revision-paid-result-and-mechanical-verification-2026-12-03)). The packet `mira-s2-b-revision-assessment` is ready for independent assessment.
- How to proceed is the owner's and evaluator's decision. Closure is not authorized.

**Update (2026-12-03): S2-B initial review done** (`judge-efa40daa…`, $0.117532 settled; 4 findings; S2 total $0.591580 of $3.00). Echo restored (`0ec4da6f`). The findings are in `mira-s2-b-review-findings` for the evaluator's Stage 2 mapping ([S2 record §13](experiments/s2-approve-revise-rereview.md#13-s2-b-initial-judge-review-paid-result-2026-12-03)).
- The paid revision needs separate authorization.

**Update (2026-12-03): S2-A ACCEPTED by independent closure assessment** (not final S2 acceptance; not release approval). The total is $0.474048, leaving $2.525952 of the S2 envelope. The verdict is preserved verbatim outside the repository. Observations C-Q1 to C-Q6 and the conditions not exercised are in [S2 record §11](experiments/s2-approve-revise-rereview.md#11-s2-a-independent-closure-assessment-and-acceptance-2026-12-03).
- **Next:** the owner creates `S2-B-NRV118-IPRECON` and uploads the two files ([§12](experiments/s2-approve-revise-rereview.md#12-s2-b-preparation-owner-operated-echo-read-only-2026-12-03)), without starting a review. The developer session then verifies the uploaded inputs read-only.
- The service stays in echo (`4d585df4`). The live switch and the paid review need separate authorization.

**Update (2026-12-03): S2-A closure re-review done** (`judge-d00a83ed…`, $0.148736 settled; S2 total $0.474048 of $3.00). Echo restored (`4d585df4`). The revision is independently accepted. Closure results are in the packet `mira-s2-a-closure-assessment` for independent assessment ([S2 record §10](experiments/s2-approve-revise-rereview.md#10-s2-a-closure-re-review-paid-result-2026-12-03)). S2-B has not started.

**Update (2026-12-03): S2-A revision done** (`rev-e91d3689…`, $0.136192 settled; S2 total $0.325312 of $3.00). Echo restored (`d5699031`). The mechanical diff shows exactly the two approved changes ([S2 record §8](experiments/s2-approve-revise-rereview.md#8-s2-a-revision-paid-result-and-mechanical-verification-2026-12-03)).
- **Next:** the independent assessment of the packet `mira-s2-a-revision-assessment`.
- The closure re-review needs separate authorization.

**Update (2026-12-03): S2-A initial review done** (`judge-c60cbcca…`, $0.18912 settled). Echo restored (`679e803e`). The Stage 2 mapping is verified against the stored findings ([S2 record §7](experiments/s2-approve-revise-rereview.md#7-s2-a-initial-judge-review-paid-result-2026-12-03)).
- **Next:** the owner enters the decisions in Studio.
- The paid revision needs separate authorization.

**Update (2026-12-03): the S2 Stage 1 predeclaration is frozen and adopted** (SHA-256 `2b681938…e22a`, owner-only folder, not opened by the developer session). S2-A preparation instructions are in [S2 record §6.1](experiments/s2-approve-revise-rereview.md#61-s2-a-preparation-owner-operated-echo).
- **Next:** the owner creates the `S2-A-NRV118-FOLLOWUP` case and uploads the three files, **without** starting a review. The developer session then verifies the uploaded inputs read-only.
- The service stays in echo. The live switch and the paid review need separate authorization.

**Update (2026-12-03, closing): owner decisions recorded as [ADR-52](decisions/adr-052-s2-closure-dispositions-execution-gate-classification-and.md).** Waiting for the independent evaluator's Stage 1 predeclaration. The package is at `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-predeclaration-package\`. The service stays in echo (`1f4bbeb9`). Paid execution needs the completed predeclaration and explicit owner authorization. No implementation, deployment or architecture change is authorized.

**Update (2026-12-03, end): S2 corrections, echo deployment, predeclaration package; architecture decisions 1–9 recorded.** No paid run; echo only.
- **Corrections:** CR-1 to CR-3 (owner-approved) in `cdf7de5`. Shim 41/41, unit 46/46, every local suite passes. CR-4 to CR-7 are accepted with dispositions; the closure reporting boundary is documented. [S2 record §3](experiments/s2-approve-revise-rereview.md#31-corrections-cr-1-to-cr-3-owner-approved-2026-12-03-cdf7de5)
- **Echo deployment:** version `1f4bbeb9-3a35-4d69-ae62-79034b652530`, verified echo with paid Claude off and Think off. Deployed `studio-auth` 30/30; `studio-e2e`: see [S2 record §5](experiments/s2-approve-revise-rereview.md#5-deployed-echo-verification-2026-12-03).
- **Predeclaration package** (outside the repository): `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-predeclaration-package\` (`MANIFEST.sha256`). Not filled in. The owner or an independent evaluator completes it, then performs the Studio steps.
- **Architecture follow-ups:** [r-ci-decision-followups.md](research/r-ci-decision-followups.md). It covers:
  - the gate (a development-time policy, not an architectural dependency);
  - the complete C1–C5 contracts;
  - the `clinical-core` reuse assessment;
  - the container network and credential readiness item;
  - the knowledge evaluation procedure and budget.

**Update (2026-12-03, later): S2 implemented and verified locally; R-CI investigation complete. Waiting for the owner decision gate.** Nothing is deployed or paid; the service stays in echo.
- **S2 commit:** `5f3b18d`. Uploaded-document revision, per-finding decisions bound to the findings digest, location-level approval, closure and independent re-review, the O-3 Skill rule. Unit 46/46, shim 38/38; all local suites pass. `studio-e2e` was extended but not run (it needs a deployment). [S2 record](experiments/s2-approve-revise-rereview.md)
- **Code review:** CR-1 (important) to CR-7, reported, **not corrected**. Each correction needs owner approval.
- **S2 acceptance:**
  - fresh fixtures (NRV-118) outside the repository, at `C:\Users\user\Documents\Codex\2026-12-03\mira-s2-fixtures\`;
  - owner-only construction note in `...\mira-s2-owner-only\`;
  - [predeclaration template](experiments/s2-predeclaration-template.md);
  - planning envelope $3.00, **$0 spent**.

  Paid acceptance needs deployment and execution approval.
- **Architecture:**
  - [combined findings](research/r-ci-combined-architecture-findings.md): internal report plus the owner-supplied external report, with nine owner decisions;
  - [internal investigation](research/r-ci-architecture-investigation.md).

  Main points:
  - live consultation is blocked by the Think and paid-Claude gate;
  - direct access to designated originals is the minimal knowledge path;
  - consultation is not justified yet;
  - S3 can run in parallel with knowledge stage 1.

**Update (2026-12-03): S1 QUALIFIED CLOSURE** (owner decision: SIM-ALDER criterion 8 explicitly accepted as not met; no reruns). No implementation, experiment or deployment is in progress.
- **Scope:** the SIM-LINDEN scope was reused verbatim by owner decision and frozen (`a594d699…`).
- **Run:** case `case-837d4944…`, run `judge-ab4dea42…`. 146.5 s; ledger estimate $0.161906, CLI-reported $0.138509. S1 paid total $0.284275 of $2.00.
- **Technical acceptance PASS:** 4 page images delivered to the model (pages 1–4), recovered exactly from the trace; contract complete; inputs isolated; originals unchanged.
- **Developer reading** (not the decision): the visual, date, signature and unusual-value criteria are met; criterion 8 (the unsupported training statement) is not met, because it was labelled a confirmed defect.
- **Echo restored** at `326d9790-bd11-401e-a7e0-64d067b34005`, verified; nothing open, no live container.
- **Packet for ChatGPT:** `C:\Users\user\Documents\Codex\2026-12-03\mira-s1-alder-assessment\` (`SHA256-PACKET.txt` `59eb61c3…`).
- **SIM-LINDEN correction:** the exact image delivered to the model was recovered from its trace as supplementary evidence ([hashes](experiments/s1-linden-supplementary-evidence.sha256)).
- **Independent assessment (ChatGPT): QUALIFIED ACCEPTANCE.** 9 of 10 frozen criteria met; criterion 8 not met. The recommendation is qualified closure if the owner explicitly accepts criterion 8. Preserved at `C:\Users\user\Documents\Codex\2026-12-03\mira-s1-alder-assessment-result\` (`ff678716…`).
- **Closure:** [S1 record](experiments/s1-standalone-review-acceptance.md#s1-closure-qualified-closure-owner-decision-2026-12-03). It does not establish clinical or production readiness, general detection performance or held-out validation.
- **Roadmap refresh and S2 proposal written** (proposed, not adopted):
  - [section 9](research/mira-2-implementation-proposal.md#9-evidence-based-roadmap-refresh-2026-12-03): capability classes, observation classes and the recommended sequence;
  - [section 10](research/mira-2-implementation-proposal.md#10-s2-proposal-approve-revise-and-re-review-2026-12-03): the S2 design;
  - [section 11](research/mira-2-implementation-proposal.md#11-s2-acceptance-criteria-and-evaluation-plan-proposed): S2 acceptance and evaluation;
  - [section 12](research/mira-2-implementation-proposal.md#12-decisions-requiring-owner-approval-2026-12-03): owner decisions O-1 to O-8.
- **Next:** owner review of sections 9–12. No implementation, paid run or deployment is authorized. [S1 record](experiments/s1-standalone-review-acceptance.md#paid-sim-alder-review-result-2026-12-03) · [hashes](experiments/s1-alder-paid-evidence.sha256)

**Previous (end of day 2026-12-02).**

**Environment:**
- `main` at the end-of-day documentation commit, ahead of `origin/main`, not pushed.
- `mira-dev` runs echo `529b4a3f-fef6-48a8-b4f9-7514bfe9236e` (code `8cfae31`). Paid Claude, Think and document production are off.
- All of today's ledgers are settled (14 cases, 26 runs; three S0 experiment envelopes), and no container is live.

**Proposed sequence:**
1. **Done:** SIM-LINDEN independent semantic assessment, **qualified acceptance** (ChatGPT, 2026-12-02). No re-execution and no blocking findings. Observations Q1–Q6 are recorded in the [S1 record](experiments/s1-standalone-review-acceptance.md).
2. **Start here:** separate owner authorization for one SIM-ALDER paid review, capped at $1.
3. SIM-ALDER multi-page visual and semantic acceptance, against the frozen owner-only reference.
4. Echo restoration and verification.
5. Final S1 acceptance assessment.
6. Roadmap refresh based on the S1 results.
7. S2 preparation and owner review.

**Open owner decisions:**
- SIM-ALDER authorization;
- Experiment 1 adjudication (A2, S1-03 and A-false; clinical acceptance stays unresolved until then);
- supplying the two complete Experiment 2 assessment reports for preservation.

**Evidence and records:**

| Topic | Record |
| --- | --- |
| S1 implementation, code review, F1–F10, deployment, echo and paid acceptance, SIM-ALDER | [S1 record](experiments/s1-standalone-review-acceptance.md), with evidence in `runs/s1-acceptance/` and [paid hashes](experiments/s1-linden-paid-evidence.sha256) |
| SIM-ALDER fixture | [hashes](experiments/sim-alder-fixtures.sha256). Owner-only reference: `C:\Users\user\Documents\Codex\2026-12-02\mira-s1-owner-only\SIM-ALDER-evaluation-reference.md` (`83208607…`) |
| S0 | [results](experiments/s0-think-baseline-results.md) · [hashes](experiments/s0-think-01-evidence.sha256) |
| Experiments 1 and 2 | [results](experiments/taska-direct-evidence-review-01-results.md) |
| Direction | [ADR-50](decisions/adr-050-native-capability-first-and-capability-based-architecture.md), [ADR-51](decisions/adr-051-unified-capability-direction-think-as-clinical-and-project.md), [proposal, sections 7–8](research/mira-2-implementation-proposal.md#8-direction-refresh-and-s1-preparation-2026-12-02) |
| Open observations | [limitations](limitations.md#open-observations-end-of-day-2026-12-02) |


**Current state (2026-12-02).** The owner accepted the evidence-loss investigation and decided Decisions 1–6. [ADR-49](decisions/adr-049-owner-decisions-on-evidence-access-document-review-and.md) · [Proposal, revised](research/taska-targeted-improvement-proposal.md)
- **Evidence access (1b):** user-provided and explicitly selected documents go to the Writer as originals by default. The same applies to Review.
- **Document Review** is a core feature: Judge proposes corrections, the user approves each one, the Harness revises, and Judge re-reviews.
- **P1** is redesigned as a per-deliverable output binding, with no fallback to the first template.
- **Main cause (confirmed):** evidence access. Every confirmed Luna deficiency, and most of Sol's residual ones, trace to a source one agent read and the other did not receive, or that neither saw. Sol's remaining drafting errors were made with the source in hand.
- **Code:** S1 at `8cfae31`. `mira-dev` is echo `529b4a3f` at the $2.00 case budget.

**Status (2026-12-02): Phase 1 executed, Phase 2 offline work complete; independent evaluation pending.** [Results](experiments/taska-direct-evidence-review-01-results.md)
- **Execution PASS:** three runs (letter, handoff, review) passed every gate, with $1.48 total estimated spend and no retries. Echo was restored at `c1aeb6f7` and verified. Evidence manifests were frozen before assessment.
- **Experiment 2 mechanical verification frozen:**
  - schema met, with one minor deviation (F-10 names two artifacts);
  - 24 of 26 quotes exact and 2 composite, all found;
  - integrity preserved, review-only compliant, no boundary flag;
  - only page 2 of each document was viewed as a render.
- **Experiment 1 blind bundle:** built at `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-direct-evidence-blind\`, with the mapping and the blinding notes owner-only.
  - **Blinding limitation:** one arm's text names Mira and its brief, which reveals the treatment.
- **Evaluation prompt frozen** in the owner-only folder: the recovered original is `ce9e948c…` and the two-arm copy is `4c243c1d…`, the one given to evaluators.
- **Experiment 1 assessed** ([section](experiments/taska-direct-evidence-review-01-results.md#experiment-1-independent-assessments-2026-12-02)). Arm-H is the original Sol drafts and Arm-R is Direct Evidence.
  - **Grok:** 96 and 96, both Met.
  - **GPT:** 66 and 78, both Not met on A2 and S1-03.
  - GPT's 12-point gap is all A-false: the evidence-access errors are gone in Direct Evidence.
  - **Acceptance:** unresolved pending adjudication of A2 and S1-03.
  - GPT scored the byte-identical Sol draft 84 (Met) on 2026-12-01 and 66 (Not met) now.
- **Experiment 2 closed: review capability PASS, overall qualified acceptance.**
  - Both evaluators reported 4 of 4 core detections, including J-01, with no high-impact false positives.
  - The owner's limitations are recorded: incomplete correction scope, three misses, visual scope, severity mixing, F-10 and the citations.
  - The complete reports still need to be preserved.
  - [Section](experiments/taska-direct-evidence-review-01-results.md#experiment-2-independent-assessments-2026-12-02)
- **Unresolved evaluator discrepancies (Experiment 1):** A2 and S1-03 (both arms), and A-false (Arm-H). Clinical acceptance waits for adjudication.
- **Permanent principles recorded (2026-12-02):**
  - [ADR-50](decisions/adr-050-native-capability-first-and-capability-based-architecture.md): Native Capability First; Think, Judge and Claude Harness as composable capabilities; a feature assessment before implementation; deterministic controls versus agent reasoning.
  - Summary rules are in [AGENTS.md](../AGENTS.md#principles).
- **Proposal for owner review:** the [Mira 2.0 implementation proposal](research/mira-2-implementation-proposal.md), revised under ADR-50.
  - **Already available with no code:** Direct Evidence and standalone review, both through the owner-direct route.
  - **Small changes:** extending the Judge route, Skill text and validator pass-through, input assembly, binding and audit fields.
  - **Deferred** until held-out evidence shows a need: the deterministic verifiers and the cross-case library.
  - Not adopted.
- **Owner review of the proposal (2026-12-02):** ADR-50 and the capability-first approach are accepted, and D1–D10 are decided.
  - **Second revision:**
    - per-request review targets, with no permanent role;
    - visual coverage scoped to the request;
    - finding acceptance kept separate from approval of a modification;
    - no `revision.json`;
    - an independent Think validation (S0);
    - four validation tiers.
  - **Sequence:** S0 Think baseline (no code), S1 review of any uploaded document (the **first owner-visible milestone**), S2 approve, revise and re-review, S3 Direct Evidence in the Think flow, S4 held-out evaluation.
  - **The plan is accepted.** S0 preparation is done: see the [S0 procedure](experiments/s0-think-baseline-procedure.md).
    - Three fresh SIM-KESTREL copies with two turns each, because of the limit of 2 Think requests per case.
    - Luna on the extended profile, worst case $0.30.
  - **S0 executed (2026-12-02):** [results](experiments/s0-think-baseline-results.md)
    - Three envelopes and six turns, all answered, for $0.0114. No limit was hit.
    - Echo restored and verified at `e89a5f0e`.
    - No evidence-access failure. The gaps are synthesis: missed duties, merged deviations, one subject-visit versus monitoring-visit error.
  - **S0 accepted with qualifications.**
  - **[ADR-51](decisions/adr-051-unified-capability-direction-think-as-clinical-and-project.md):**
    - Think is the Clinical and Project Intelligence centre.
    - Think Consultation is a candidate.
    - The Clinical Intelligence workstream runs alongside S1–S4.
  - **S1 prepared (read-only):** see [proposal, section 8](research/mira-2-implementation-proposal.md#8-direction-refresh-and-s1-preparation-2026-12-02), covering the reused parts, the minimum changes, the safety boundaries, the acceptance procedure and six open questions.
  - **S1 implemented and locally verified (2026-12-02), not deployed:** [record and acceptance procedure](experiments/s1-standalone-review-acceptance.md)
    - Per-request review targets and sources on the Judge route; Writer notes excluded by default.
    - Findings: kind, priority, cited SOP classification, affected locations, coverage and review basis.
    - Studio: the 문서 검토 panel and grouped findings; findings now shown in the case view.
    - All local suites pass. The deployed-Worker tests await a deployment.
  - **Code-review corrections F1–F10 closed (`8cfae31`).** The SIM-ALDER fixture is frozen.
  - **Echo deployed** at `37f0b2fe`; paid Claude, Think and document production are off.
  - **Deployed checks:** studio-auth 30/30 and studio-e2e 46/46, including the S1 checks. integration-echo 32/35: only I2, the documented container-stop limitation, which settled at $0 after 20.1 minutes.
  - **SIM-ALDER** renders as 4 pages in the Harness LibreOffice, with both visual defects visible.
  - **Owner echo acceptance:** PASS.
  - **Paid SIM-LINDEN review:** technical and contract PASS. $0.122369, 104 s, two findings (a finalization check and a verification request), no confirmed defects. Run in the new case `S1-LINDEN-REVIEW-LIVE` (deviation; files identical).
  - **Echo restored** at `529b4a3f`.
  - **Next:** the owner's Studio assessment. SIM-ALDER needs separate authorization. [Section 7](research/mira-2-implementation-proposal.md#7-owner-review-outcome-and-implementation-sequence-2026-12-02)
- **Pending:**
  - Experiment 2 report files for preservation;
  - the owner's adjudication;
  - the owner's review of the proposal.
- **Deployment:** `mira-dev` is echo `c1aeb6f7-a008-4186-96d2-d17fd884c9b2` (code `37787f6`).

**Design of the two experiments (below; the open choices are now decided):** [Execution plan](research/taska-targeted-improvement-proposal.md#9-execution-plan-for-the-owner)
- **Experiment 1, Direct Evidence:**
  - two owner-direct Writer runs (`custom-document-task`) in a fresh case;
  - each run gets the 22 references plus its own template and Sol's byte-identical production instructions (`868b4286…`, `b47ad828…`);
  - $2.00 of reservations, blind scoring afterwards.
- **Experiment 2, Standalone Judge review:**
  - one Claude Harness run following the `document-review` Skill in a fresh case;
  - inputs: the 24-file packet, checked copies of Sol's two drafts and the verbatim request;
  - no Writer notes, briefs, Think reply or evaluation material;
  - $1.00 of reservations.

  Think as reviewer is infeasible within 16 reads. The existing Judge route cannot target uploaded documents.
- **Shared setup:** one `mode:live` deployment, then echo restoration. Prepared inputs and hashes are under `runs/taska-direct-evidence-01/prepared/` and `runs/taska-review-01/prepared/`.
- **Blockers:**
  - owner authorization;
  - the Grok evaluation and the known-deficiency reference frozen outside the workspace, with hashes and pass thresholds;
  - blind scoring arranged;
  - an owner choice on the optional addendum arm and on the no-code review runtime.
- **Afterwards:**
  1. design approval;
  2. one change set: P1 plus the P0-A evidence set and wrapper;
  3. the Document Review route gaps (standalone target, full evidence and request, explicit defer, file base, re-review inputs);
  4. paid acceptance, as a regression check only, because quality claims need the held-out task.

**Earlier proposal (2026-12-02, superseded by the revision above).** Proposed order: P1 first, then the no-code experiments, then the P0-A change set, then P0-B only if the review found new issues.

SIM-ORCHARD remains closed as an overall FAIL at `a5e2c3f`. ADR-36 catalog paths and proposal visibility are locally verified and live-unverified. [Closure](experiments/cra-monitoring-sim-orchard-results.md)

**Revision provenance** is complete.
- At `96981a4` and `d1f09f5`, Judge and revise rebuild a production revision's earlier draft from its recorded `productionInputs` and pin every input digest.
- At `0899053` the actual revise route is regression-tested against the recorded parent run, name and digest.

**Still-unchecked 2026-11-30 review items:**
- proposals that select catalog entries Think could not read;
- proposals from turns that settle other than `answered`;
- the Studio checkbox reset;
- coverage of the real production-draft read authorization.

**Current milestone: controlled company knowledge (ADR-37). SIM-KESTREL live execution is paused after the brief turn (FAIL on overall acceptance).** Both ledgers settled $0.004993. The reader is inactive. The proposal (`9f0faf78…`) authorizes only the MVR V2.1 template as Writer input and is not approved for execution.

**Platform remediation (ADR-40, ADR-41, ADR-42).** The closure verification of `3d484c4` closed F1 and F3 and authorized it for echo-only deployment; it is deployed as `5b736c12…`. The residual F2, F4 and F5 defects are corrected locally in ADR-42, Regressions for reader self-closure, deadline refusal, canonical paths, the Writer-start check and empty segments fail on `3d484c4`. Lane ownership is verified on the fix and by construction. ADR-42 is not deployed, and its deployment is not authorized. The next independent verification covers only the residual F2, F4 and F5 defects, before live comparative execution.
- Parallel `readDocument` calls are serialized per turn. Requests refused before execution (allowance, deadline, cancellation, reader closure) are uncharged and labelled.
- A read-only route returns the complete reply of an answered, completed and settled run from the durable session store. Studio labels the preview. Routes match exactly.
- Template-only proposals are refused when the brief cites, or Think inspected, source evidence. `formattingOnly` cannot waive cited, withheld evidence. Writer runs record the effective instruction version and SHA-256.

- ADR-42: a reader that stops itself no longer causes queued reads to be charged. Queued refusals cannot drop the lane or the active selection's cleanup handle. An expired deadline returns the structured `deadline` refusal.
- ADR-42: inspections are recorded under their canonical path. The Writer start re-checks the evidence-scope contract against the proposing turn's record. Studio paths with empty segments return 404.
- **Once ADR-42 is deployed, the SIM-KESTREL proposal `9f0faf78…` is expected to be refused at Writer start.** It is template-only and its brief cites sources. It is unchanged in storage and in digest; the owner resolves it with a new proposal.

- ADR-45 (local, not deployed): up to three production proposals per Think turn, each with its own identity, output, files, digest, approval, Writer run and artifact. The first proposal and all historical records keep their exact identity and digest.
- ADR-44 (local, not deployed): one execution boundary in the reader. A refusal from any check before the first side effect (lease write or reader stop), including authorization interrupted by closure or the deadline, returns `executed: false` and is not charged. Reader-side authorization is bounded by the deadline, so a late completion cannot start a container, write a lease or run the parser. The closure check before the boundary re-tests the deadline after its storage lookup, so a lookup that resolves after the deadline is a `deadline` refusal on both new and reused readers (focused fix after verification of `22e0781`).
- ADR-43 (local, not deployed): the reader classifies each booked read itself, and the separate status call is removed. Confirmed pre-execution refusals are uncharged. Transport failures and unanswered calls stay charged as uncertain and close the turn's lane. Every reader call is bounded by the deadline and cancellation. Writer admission fails closed: if the evidence-scope lookup throws or finds no turn record, the start is refused with 503 `evidence_scope_unverified` before any reservation.

**Full SIM-KESTREL brief reply recovered (echo, no model call).** It is 5,057 characters, SHA-256 `0ba0c7c5…81dd7`, message `abf5afa1-e87a-4c98-94bb-5ac6c34e53ca`, and all recovery checks passed. Both ledgers and the 18-call model record are byte-identical before and after. Only the display-truncation deficiency is resolved, and the overall FAIL stands. [Recovery result](experiments/sim-kestrel-results.md#full-brief-reply-recovery-2026-12-01-echo-only-pass) · [Hashes](experiments/sim-kestrel-recovery-evidence.sha256)

**Current status (end of 2026-12-01).** Task A comparison closed. [Blind evaluation](experiments/taska-blind-evaluation-results.md) · [ADR-47](decisions/adr-047-task-a-comparative-outcome-and-improvement-priorities.md) · [Daily report](daily/2026-12-01.md)

| Arm | Grok | GPT | Minimum clinical acceptance |
| --- | ---: | ---: | --- |
| Independent Claude | 96 | 96 | met |
| Independent GPT | 96 | 96 | met |
| Mira Luna | 61 | 40 | not met |
| Mira Sol | 96 | 84 | met |

- The two evaluations are kept separately, with no averaged score. They disagree on S1-03 for arm C and on A-false for arms C and D.
- Mira has not shown better document quality than direct general-purpose AI.
- Sol decomposed the task and used the evidence better than Luna.
- The Claude Harness Writer preserved the templates well.
- Still outstanding:
  - independent CRA validation of the answer key;
  - human correction time.

**Next session (previous):** the prepared "Task A Comparative Evaluation Closure and Targeted Improvement Planning" request (done above). Implementation is not authorized.
- **Priorities:**
  - P0-A Evidence Accessibility
  - P0-B Post-production Semantic Review
  - P1 Explicit Output Contract (includes the deferred template-association finding)
  - P2 Model Selection
  - P3 Presentation Quality
- **Owner direction (proposed, not authorized): [ADR-48](decisions/adr-048-proposed-direct-evidence-and-context-augmentation-not.md).**
  - User-provided and selected evidence goes to the Writer as originals by default.
  - Think discovers and supplements context, delegates and reviews.
  - Three information layers are kept distinct.
  - Today the snapshot has no layers, Writers get Think's ≤8 files, and the original request reaches neither the Writer nor the Judge.
  - Proposed experiments: Direct Evidence (Task A ablation), Context Augmentation (held-out task) and Semantic Review (copies of the preserved drafts in a fresh case).
  - Take these into the planning task. [Design note](research/direct-evidence-and-context-augmentation.md)
- **Code and deployment:** `37787f6` (docs to `7f8166c` and later). `mira-dev` runs echo `3aa50c2c` at the $2.00 case budget.

**Task A comparison 2 (2026-12-01): both arms produced Writer drafts.** Both ran on `37787f6`.
- **Luna:** one combined proposal; the Writer produced three DOCX files (letter, handoff and the requested combined file).
- **Sol:** two separate proposals, each producing its own DOCX.
- **Spend:** $1.279453 total, settled and known; every container stopped.
- **Confirmed and deferred:** the run-level template association in `#postprocess` verified Luna's handoff against the letter template. The owner deferred the design to an explicit per-deliverable output contract, and there is no one-template-per-proposal restriction. The next step is the comparative quality assessment.
[Results](experiments/taska-comparison-2-results.md) · [Hashes](experiments/taska-comparison-2-evidence.sha256)

**Task A comparison, first attempt (2026-12-01): no Writer-ready proposal in either arm.** One Think submission per arm, no Writer run. Both turns stopped at the 48,000-token per-call input limit after all 16 reads.
- **Luna:** proposals rejected by the 8-file limit (17 and 21 files); $0.003988 spent.
- **Sol:** two 8-file proposals saved but ineligible, because Writer admission requires an `answered` turn; $0.076417 spent.
- **Closure:** both ledgers settled, readers stopped, echo restored at the $2.00 case budget.
- **Open item:** "proposals from turns that settle other than `answered`" is now observed live.
- **Follow-up (local, not deployed):** the shared extended input cap is now 80,000 estimated tokens per call (ADR-38 amendment). Reservations, Reader limits, the 8-file proposal limit and the answered-turn requirement are unchanged. A new owner-operated comparison needs separate authorization.
[Results](experiments/taska-first-attempt-results.md) · [Hashes](experiments/taska-first-attempt-evidence.sha256)

**GPT-6.2-Sol compatibility smoke: PASS (2026-12-01).** One request with no Reader, Writer or retry. The Gateway log shows `openai/gpt-6.2-sol` through BYOK. Usage was 2,051 input tokens (2,048 of them 30-minute cache writes) and 10 output tokens, costing $0.005226. That amount is known and settled identically in the case ledger and the `sol-smoke-01` experiment ledger. Echo was restored. [Result](experiments/sol-smoke-results.md) · [Hashes](experiments/sol-smoke-evidence.sha256)

**Comparative Evaluation Enablement (implemented locally; only the Sol smoke has run).** Two capabilities, from baseline `02e1f87`:
- **ADR-45:** up to three production proposals per Think turn. One turn can propose the site-facing letter and the internal handoff separately.
- **ADR-46:** a configurable primary model, `openai/gpt-6-luna` (default) or `openai/gpt-6.2-sol`, through the same Responses, Gateway, BYOK and ledger path.

The comparison keeps these settings identical for both models:
- the extended profile: 24 steps, 16 reads, 48,000 estimated input and 4,096 output tokens per call, 240 s, low effort;
- Sonnet as the Writer;
- all other limits.

**The eight-file Writer cap** is `ProductionInput.files.max(8)`, enforced twice: by the `proposeDocument` tool schema and again in `CaseLedger.proposeDocument`. A revision adds its prior draft at Writer start. Each deliverable can therefore give its Writer a template plus at most seven originals. Think chooses those from the 23 non-request inputs, and that choice is part of what the comparison measures.

**Proposed allocations** (planning candidates; one case and one experiment per arm; nested limits counted once, at the limit that binds first):

| Allocation | Luna arm | Sol arm |
| --- | --- | --- |
| Sol compatibility smoke (own experiment, one request, no Writer) | n/a | exposure $2.00 (request reservation); expected cost cents |
| Initial comparison: one Think turn proposing both deliverables, then two Sonnet Writers | $0.10 + 2 × $1.00 = $2.10 | $2.00 + 2 × $1.00 = $4.00 |
| Optional review: second Think turn, within the same 2-request cap | + $0.10 | + $2.00 |
| Optional revision: up to two Writer revisions | + up to $2.00 | + up to $2.00 |
| Think ceiling: min(2 requests × reservation, Think case cap, experiment cap) | $0.20 | $4.00 |
| Writer pool: `TASK_USD` − protected Think allocation (2 × request) | needs `TASK_USD` ≥ $2.20 (initial) or ≥ $4.20 (with revisions) | needs `TASK_USD` ≥ $6.00 (initial) or ≥ $8.00 (with revisions) |

Exposure, initial comparison: $2.10 + $4.00 = $6.10, plus $2.00 for the separate Sol smoke. Optional review and revisions add up to $2.10 (Luna) and $4.00 (Sol). For reference, SIM-KESTREL's 18 Luna calls cost $0.0050; re-priced at Sol rates they would cost about $0.084.

Compute is outside these model figures:
- one reader placement per Think turn, at most 240 s;
- one Writer placement per run, bounded by `MIRA_RUN_DEADLINE_MIN`.

**Blocker for the Sol arm.** `TASK_USD` (`MIRA_BUDGET_TASK_USD`) is a deployment variable. The mode scripts never set it, so it stays at the $2.00 default. At $2.00:
- **Sol:** the first request reserves the full budget, the second is refused, and no Writer can start.
- **Luna:** one $1.00 Writer and one $0.80 Writer.

Each arm's hard ceiling equals its `TASK_USD`, which must be set identically for that arm's Think and Writer deployments. How to set it (a model-tied mode flag, or an explicit value) is an owner decision. The Sol smoke has a planned exposure of $2.00. Its ceiling is the $4.00 experiment cap, or $2.00 under the default case budget. The Writer model stays `MIRA_MODEL` (Sonnet).

Direct Claude and ChatGPT baselines run outside Mira and need only a shared input pack and a capture protocol. Deployment, paid execution, the Sol smoke and any historical proposal execution each need separate authorization.

The Writer run awaits the owner's decision. The review phase `kestrel-review-01` is not deployed. [Brief results](experiments/sim-kestrel-results.md)
- **Fixtures:** fully synthetic: five fictional SOPs, a PMP, a hospital IRB policy, five Working Files and four text sources. They live in `evals/company-knowledge/sim-kestrel/` and are built by `scripts/fixtures/`, with the PDFs printed by the installed Edge and the XLSX built with openpyxl. All carry the research-derived conflicts.
- **Profile:** opt-in extended (ADR-38: 24 steps, 16 reads, same reservations).
- **Allocation:** $1.20 of model reservations, three placements, 4,500 planned instance-seconds, about $0.275 within a $0.30 compute allowance.
- **Key:** the separate review key stays out of the case.
- **XLSX:** extension path recorded (ADR-39).

The real-company register in `runs/company-knowledge/` stays UNCONFIRMED. [Owner procedure](experiments/sim-kestrel-owner-test.md) · [Review key](experiments/sim-kestrel-review-key.md) · [Model roles](decisions/adr-033-configurable-model-roles.md)

## Authorization boundary

Use synthetic data and the existing local setup. Deployments, paid calls, chargeable container work, new resources, dependency installs or changes, and credential changes require separate owner approval. Keep echo defaults, paired accounting, authorization and artifact integrity controls. Do not add automatic retries, put sealed evaluation material in the workspace or push without owner approval. [Shared project rules](../AGENTS.md)
