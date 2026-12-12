# Release v2.0.0-pilot.5: the pre-IRB Watch baseline (2026-12-12)

The owner authorized this Production release before IRB Watch integration starts. The owner had already accepted the weekend refactoring and the shared clinical writing Skills.

**Production moves from pilot.1 to pilot.5.** Production (`mira-company-dev`) ran `v2.0.0-pilot.1` code, version `8934b7c8`: deploy `b2d6e17e` plus the 2026-12-10 secret rotation. pilot.2–pilot.4 were never deployed there, so this release brings everything since pilot.1:
- pilot.2: Document Workspace, container release and sizing;
- pilot.3: Project Intelligence;
- pilot.4: Audio, My Actions, Notes, Q&A, Monitoring and calendars;
- since pilot.4: planner, review panel, exports, collaboration, the refactoring and the Skills.

## Contents since v2.0.0-pilot.4

56 non-merge commits, plus the merge of `main`'s housekeeping (`cc36f98`).
- **Product**
  - CRA/PM collaboration: Q&A on My Work (답변 필요 / 새 답변 / 새 글), with the badge linking to it.
  - Project Workbook (XLSX) and per-list CSVs: complete or refused (413 with how to narrow), filtered by site and period with the 범위 dialog.
  - A Protocol Deviation Report started from an approved issue (idempotent per page visit, schema 18 `start_requests`).
  - Overview Q&A counts from a server summary.
  - Korean calendar dates in Think outputs.
- **Document planner and review**
  - Exact fixed values stay `specified`; narrative facts are `to_resolve_from_sources`.
  - The review panel groups items as 값 불일치 / 근거·포함 확인 필요 / 사람의 결정·완료 필요 / 표시 없음, with 문서에서 보기 and 근거 자료 보기.
- **Shared clinical writing Skills:** `mvr-writing`, `follow-up-letter-writing`, `deviation-report-writing` and `capa-writing`, on `clinical-core`.
  - The Think Planner sets `documentType`.
  - The Writer and Revision brief lines and the Judge criteria name the Skill and its SHA-256.
  - The run records `documentSkill`.
  - [Comparison](experiments/clinical-skills-compare-results.md).
- **Weekend refactoring (behavior-preserving):** OrganizationStore, Product API, Studio API, Project Agent and Document Agent split into 34 modules. The emitted class declarations are identical ([handoff](handoff.md)).
- **Access:** a key missing from the cache forces one JWKS refresh.
- **Housekeeping**
  - The real-derived register draft is removed from `main`.
  - The sim-kestrel template codes are renamed.
  - `a7e759f` corrects that rename's missed register digest in the retrieval manifest and the fixture checksums (evaluation tooling only).

## Final company-test walkthrough (company-test `5c0c3b03`, owner signed in, synthetic KST-204)

One Follow-up Letter workflow from the Site 02 MV0 visit page (visit 2026-11-24). Evidence: [`runs/release-pilot5/`](../runs/release-pilot5/).

| Step | Result |
| --- | --- |
| Think Planner selects the Skill | The proposal carries **`documentType: "follow-up-letter"`**: the Planner choice not yet seen live is now confirmed. It cites 4 inspected sources, keeps the CRC's original commitment ("이번 주 금요일까지", 12-09 call), and marks MV1 2027-02-02 as planned. The template is used for structure only, because its registered effective date is 2036. Signing and sending are reserved for the owner. Think $0.162. |
| Writer uses the Skill | One-page DOCX, "[검토용 초안 – 발송 금지]". Keeps the original commitment without inventing a date, states completion evidence ("완료 확인 자료: PI 서명 갱신본 및 ISF 비치 확인"), and leaves the PI name and signature as placeholders. Writer $0.224. |
| Judge reviews | Succeeded, 5 findings, all grounded in the sources: template applicability, single-source facts (call date from the file name, "파이 서명" read as PI), trial number from one source, an unsupported scheduling sentence and the PI's responsibility, and the owner placeholders. Judge $0.168. |
| Revision keeps the guidance | v2 (parent v1) applies exactly the three requested changes: header draft mark, scheduling clause removed, PI signature responsibility stated. It keeps the original commitment, the "확정 일자 미기재" note, the completion evidence and "MV1 계획일이며 확정 아님". Its notes separate what rests only on the owner's instruction. Cost not itemized in this view. |
| Export filters | The 범위 dialog (sites, period, date basis explained). Issues CSV with Site 02 only: Gaon rows only. With Site 02 plus December 2026: narrowed to the header. Full workbook: XLSX, 200. |
| Review panel | All four groups render, with evidence links and the owner-reserved signature shown as a human decision. |
| Collaboration | My Work shows Q&A "답변 필요 0 · 내 질문에 새 답변 1" and the new draft under 확인할 일. |

**Findings**
- **Review-panel noise (important, deferred).** An exact `specified` value is compared whole with the Writer's *reported* value. "실제 MV0 방문일" is flagged 승인된 값과 다름 because the Writer reported the cell as written ("2026-11-24 (Site 02 MV0, 0차 모니터링 방문)"), although the platform document check finds `2026-11-24` in the body. This is the open item from ux-live-1. Changing the review semantics is a product decision.
- **Minor.** The revision left the intro sentence ending "…계획되어 있으며(…).", a dangling connective. Row 2 of the template table stays as a spare row.
- **Not externally visible.** By design, a tenant run's `documentSkill` is not exposed to the Product API or the operator token; `test:clinical-documents` covers it. Live, its effect shows in the Writer and Judge output.
- **Revision decision path.** Accepting Judge findings that carry no correction location is refused ("accepting a finding does not authorize a document change"), so the revision used the instruction path. This is intended behavior.

## Consolidated regression (once, on the release candidate)

Parallel run with one log per suite: think-rt, Product 91/91, browser check 315/315, the two type checks and app build, the wrangler dry-run `check`, unit, utilities, selftest-shim, think-safety, utility-shim, shim, accounting, e1r, e1-preservation, e1-evidence, think-responses, luna-compat, timeline-b, recover-reply, studio-client, s3-contracts, dev-loop, clinical-documents and knowledge-eval.
- **First run (`9188079`): 25/26.** `test:knowledge-eval` failed on the stale K11 register digest left by `d2a483d`. Fixed in `a7e759f`, after which the suite passes 16/16.
- **Re-run on the release-candidate code `a7e759f`: 26/26 passed.** think-rt 143/143, Product 91/91, browser 315/315, knowledge-eval 16/16, clinical-documents, the type checks, the app build, the dry-run `check`, and every other suite listed above. The release documentation commit changes only docs and `runs/release-pilot5/`.
- **Not run:** suites that need a deployment or the network (studio-auth, studio-e2e, integration-echo, integration-utility). No independent review cycle was run, by the owner's instruction.

## Production deployment preparation (verified 2026-12-12)

| Item | Finding |
| --- | --- |
| Environment and version | `mira-company-dev`, account `3f56ec33…`, 100% on `8934b7c8`, `product-pilot`. Sol via Unified Billing, envelope `pilot-2026-12` at $60, $2/$4 for Think. Writer Sonnet 5.5 at $1/$6, Judge on, turn cap 30, lean tools, Product isolation level 2. |
| Schema | 1 organization at OrganizationStore **schema 7** (pilot.1). The target code reads up to 18. |
| Migration 7 → 18 | Steps 1–7 are byte-identical in pilot.1 and HEAD. Steps 8–18 are CREATE TABLE/INDEX, ADD COLUMN and INSERT backfills only: no DROP, no DELETE, no rewrite. Each step commits in its own transaction, and a failed step rolls back and retries on the next request. A local dry run (`node:sqlite`) over representative schema-7 rows (org, members, invitations, projects, sites, documents in every scope, versions with meta and an audio file, conversations, sources, reviews, review requests, audit) left **15/15 existing tables with identical original-column content**. It added 20 tables; the only backfill over existing data indexes audio file versions into `recordings`. |
| Other Durable Objects | CaseLedger and Directory have no schema changes since pilot.1. `agents` 0.34.1, `@cloudflare/think` 0.24.0, `ai` 7.0.183 and wrangler 4.168.0 are unchanged since pilot.1. company-test ran the same path incrementally (provisioned at pilot.1-era code). |
| Backup and recovery | **Logical export before migration:** owner export (`GET /api/app/orgs/<org>/export`, schema 7: 3 projects, 16 documents, 17 versions, 4 conversations, 12 conversation sources, 1 review request, 83 audit rows), saved outside the repository at `%USERPROFILE%\.mira\company-dev\backup-2026-12-12-pre-pilot5-export.json`. **Point-in-time recovery:** every Mira Durable Object is SQLite-backed (migrations v1–v3 `new_sqlite_classes`), so the platform keeps 30 days of PITR. The pre-deploy UTC time is recorded below as the bookmark anchor (`getBookmarkForTime`). No restore route exists: a restore would be an operator hotfix calling `onNextSessionRestoreBookmark` and then `ctx.abort()`. **R2** is untouched by the migration. **Rollback:** redeploying pilot.1 code after the migration is not valid. mode.mjs's compatibility check refuses code that reads below the persisted schema, so recovery means rolling forward. |
| Documents, conversations, workspace | Additive columns default to the pilot.1 meaning (for example `parent_version_id` NULL, `origin` NULL means user-selected, `excluded` 0). Existing conversations keep their case ledgers; Think SDK and package versions are unchanged. |
| Secrets, authentication, access | The secret names on Production equal company-test's and what the code reads: `AI_GATEWAY_ID`, `AI_GATEWAY_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `MIRA_API_TOKEN`, `MIRA_STUDIO_TOKEN`. Access team and AUD (`5db50062…`) are unchanged. Operator tokens are in `%USERPROFILE%\.mira\company-dev\`. |
| Environment-specific features | Unchanged policy. Test-only (company-test identity checks in code): Operational Records' model-backed parts (Think record tools, audio transcription, AI titles and summaries), the procedure specialist, large-document reading, Knowledge RAG (no `ai_search_namespaces` binding in company-dev), conversation-limit removal, unknown-spend admission and the synthetic as-of date. The project pages (records lists, Q&A, notes, visits, timeline, workbook and exports) are served in every environment, with direct Q&A and notes needing no model call. |
| Active runs, reservations, containers | Product inventory complete: 4 cases, 0 active. The `pilot-2026-12` ledger does not exist yet (no Think use since activation), so it is quiescent. `mira-company-dev-documentagent`: 0 active and 0 starting. |
| Images | Writer `d2977077…` and Judge `84bb9e4a…` (built from `e093be0`, run on company-test since `5c0c3b03`). `npm run image:prepare` at HEAD gives Skills `b83421de…`/`5a260991…`, equal to company-test's. `setup.ts`, `agent.Dockerfile` and the image script are unchanged since `e093be0`. The Reader is unchanged (`0596fb35…`). The previous `63ebfba7…`/`b9d1a187…` with Skills `7b9f1cfc…`/`81a22b51…` match only pilot.1-era code and would be refused by the image check. Pinned in `bb0fda1` (company-dev block only). |
| Mode preset | `product-config product-pilot` with exactly the current values (Sol, `pilot-2026-12`, $60, Writer $1/$6) gives the same variables Production reports, with the specialist off. Dry run against Production passed. |

## Release

`develop` was reconciled with `main` by an ordinary merge commit (`9188079`). The tree is identical to pre-merge `develop`, since both sides had removed the register draft. `main` is fast-forwarded to the release documentation commit and tagged `v2.0.0-pilot.5` (annotated). Earlier tags are untouched, and there was no force push.

## Final result: Production deployment (2026-12-12)

- **Deployment.** From a clean checkout at the tag (`a9e18d7`), with `app:build` at the tag, then:

  ```
  node scripts/mode.mjs product-pilot --confirm --experiment pilot-2026-12 --cap-usd 60 --model openai/gpt-6.2-sol --unified-billing --writer-run-usd 1.00 --writer-case-usd 6.00 --env company-dev --profile company
  ```

  `product-pilot` deploys with the container rollout, so the new image map was registered. The PITR anchor was **2026-12-12T14:20:08Z** (just before the upload).
- **Production version:** **`8d4dfad9-9870-42a5-9b6b-7c4a2167154f`**, 100%, created 14:21:09Z. mode.mjs verified it twice: runtime claude, paid Writer on, Think on.
- **Status equals the pre-deploy settings:**
  - Think: Sol via Unified Billing, $2/$4, envelope `pilot-2026-12` at $60;
  - Writer and Judge: Sonnet 5.5, Writer $1/$6, Judge on, turn cap 30, lean tools;
  - per-role policy, isolation level 2; Knowledge RAG off (no binding).
- **Schema 7 → 18.** The inventory reports `persistedSchema.organizationStore: 18` for the one organization; 4 cases, 0 active.
- **Data preserved.** Post-migration owner export (saved beside the pre-migration one): 13/14 pre-existing tables are identical row for row on their pre-migration fields. Audit is 83 → 84: every earlier row is unchanged, and the only addition is the `org.export` entry of the pre-migration export (13:38:48Z).
- **Images:** Writer `d2977077…`, Judge `84bb9e4a…`, Reader `0596fb35…`; Skills `b83421de…`/`5a260991…`.
- **Execution readiness: one synthetic Studio Writer run** (operator case, SIM-KESTREL KS-07 Follow-up Letter, `documentType: follow-up-letter`; no Product data touched).
  - Succeeded, $0.2857 settled (estimate), not unreconciled.
  - The case ledger records `documentSkill` `follow-up-letter-writing` (`25fa2ed6…`).
  - Startup `setupS: null`, so it ran on the prebuilt image, which the image check admitted.
  - **Judge on the same case:** succeeded on the prebuilt Judge image (`setupS: null`), 2 findings (a submission blocker and a format defect), $0.2278 settled, not unreconciled. Both per-role image checks admit the new pins.
  - Think was not exercised on Production: an execution test there would need a new Product conversation. Its configuration and envelope are unchanged and verified by status.
- **Product checks** (owner session, load-only, no model calls):
  - three existing projects: overview, team and sites, documents, conversations, issues, timeline, monitoring, communications, recordings, usage and audit;
  - Q&A and notes lists, My Work with `?focus=questions`;
  - workbook XLSX and CSV (200 each).
- **Existing conversations:** all 4 pilot.1 conversations open (200) with their turns, proposals, sources and settled ledgers (Think $0.063 / $0.047 / $0.090, Writer $0.370), and no unknown spend. The ProjectAgent's added tables and columns are created on demand (`IF NOT EXISTS`, `ADD COLUMN` when missing). One conversation still shows the 2026-12 turn that was refused before dispatch (input too large; proposal saved, never run), as recorded before the release. Pre-Skills proposals carry no `documentType`, so `custom-document-task` applies alone, as designed.
- **Existing pilot.1 drafts** open with metadata, the Document Workspace lifecycle (new since pilot.2), the extracted text and the rendered 3-page preview. No TEST badge, which is correct for Production.
- **Errors after deploy.** Workers Observability from 14:20Z: no 5xx, and one error-level event. That event is the Writer container's Claude Code CLI sending a `HEAD …/anthropic/api/hello` connectivity probe to the AI Gateway (404) during the smoke run. It is harmless, and the run succeeded. The `wrangler tail` session itself failed to start (Wrangler internal error); the Observability query replaced it.
- **After the checks:** 0 active runs, both container applications at 0 instances.

### Capabilities now in Production

- **Live:**
  - Think with Workspace, the original Reader and document proposals, plus the Planner's clinical Skill selection;
  - the paid Writer with the four shared clinical writing Skills;
  - the Judge with Skill-specific criteria;
  - revision of any version;
  - the Document Workspace (versions, comparison, final selection, source and template controls);
  - the required-content review panel; DOCX export;
  - the Project and Site Timeline;
  - project pages for records, monitoring, communications, Q&A (direct questions), notes, the workbook and CSV exports with scope filters;
  - My Work with Q&A; Company Knowledge; review requests; team and sites.
- **Test-only, unchanged by policy** (company-test identity checks in code):
  - Think's operational-record tools (proposing Contact Logs, Issues, Actions and Decisions from conversations);
  - audio transcription;
  - AI titles, summaries and organization of notes and Q&A;
  - the procedure specialist; large-document reading; Knowledge RAG;
  - removed conversation limits; unknown-spend admission.

  In Production, records and visits can exist only through paths that need no model call, so those pages are mostly empty.

### Remaining limitations and operational notes

- **Review-panel noise:** an exact value the Writer reports with a label is flagged 승인된 값과 다름. pilot.1 drafts also show this against their older contracts. Deferred, as a product decision.
- **The export comparison shows preservation as the owner sees it.** The owner export holds only what the owner can reach through the ordinary APIs (its own boundary statement). It leaves out other members' private items, R2 object bytes, and ProjectAgent and CaseLedger state. Full recovery is PITR.
- **Recovery is roll-forward.** pilot.1 code cannot read schema 18, and mode.mjs refuses it. A data restore would need an operator PITR hotfix (no restore route exists; anchor above, 30-day window).
- **Writer spend:** the 2026-12-12 Production smoke run is $0.2857 (estimate). The provider charge is visible only to the owner.
- **Envelope rotation:** month change to `pilot-2027-01` is a manual `product-pilot` deploy (ADR-77).
- **Real clinical data:** not authorized by this release.
- **Not exercised in Production:** a Think turn, a revision run and multi-user collaboration (they were exercised on company-test).
- **Spend in this release (case-ledger estimates, not provider charges):**
  - company-test walkthrough: Think $0.162, Writer $0.224, Judge $0.168, revision **unknown** (not itemized in the views read);
  - Production smoke: Writer $0.286, Judge $0.228.
  - Left in place: the Production Studio smoke case (synthetic SIM-KESTREL); the company-test Follow-up Letter conversation with its two draft versions; and the pre- and post-migration owner exports in `%USERPROFILE%\.mira\company-dev\`, which hold Production organization data on the local disk.
- **IRB Watch** is the next step. It still needs repository, Supabase and test-institution access (ADR-59 §6).
