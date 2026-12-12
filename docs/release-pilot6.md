# v2.0.0-pilot.6 to pilot.8: capabilities available in Production (2026-12-13)

## Current state: all six capabilities in Production (pilot.8)

**Owner decision (2026-12-13), after the pilot.6/7 assessment below: enable all six in Production.** This supersedes the test-only dispositions recorded below for audio, the Procedure Specialist and Knowledge RAG.

- Tag `v2.0.0-pilot.8` on `9cd53a1`. company-test `d2e38c1c`, **Production `44c66ccc`**; both deployed with their previous settings. No schema change (18).
- **Code:**
  - `audioEnabled` and `specialistEnabled` use `releasedCapability` (company-test TEST or company-dev);
  - `knowledgeSearchEnabled` requires the binding, in company-test TEST or company-dev;
  - `mode.mjs` deploys the specialist by default on company-dev too (`--no-specialist` turns it off) and verifies audio, the specialist and RAG on both environments.
- **Production Knowledge RAG:**
  - its own private namespace `mira-company-dev`, instance `mira-knowledge`, with the kr-sol-1 settings (hybrid; no rerank, rewrite or cache; public endpoint off; read back and verified);
  - the binding is in `env.company-dev`;
  - the backfill queued all 15 Production versions (15 queued, 0 failed; indexing in progress at the check);
  - new uploads are indexed on registration.
- **Status after deploy:** both environments report records, large documents, audio, the specialist and RAG all on. Production keeps `case-budget` limits, blocks new work on unknown spend, keeps its $60 envelope and has no TEST indicator. Production activity: schema 18, 0 active, no 5xx.
- **Tests:** Product 92/92, think-rt 143/143, knowledge-eval 16/16, typecheck. Other targets (mira-dev, personal, local) still admit none of the six.
- **Accepted with this decision** (the gaps named below stay open):
  - audio recordings go to xAI Grok STT;
  - retired and deleted versions stay in the search index; the registry still filters them at discovery, open and read;
  - AI Search usage is billed outside the Mira ledger (read it from Billable Usage);
  - specialist consultations add cost inside the same per-request reservation;
  - an unknown-cost utility or transcription run blocks new Think turns until `utility-recovery`.
- **Not exercised in Production:** a Think turn, a title or summary run, a transcription, a specialist consultation, a hybrid search. The code paths are the ones validated on company-test.
- Real clinical data: [ADR-57](decisions/adr-057-s4-final-disposition-core-system-readiness-closure-and.md) still applies. This release changes availability, not data policy.

## Assessment and pilot.6/7 (superseded where noted above)

**Owner direction.** Completed and validated product capabilities belong in Production. Production should not keep historical rollout restrictions. Experimental or unfinished capabilities stay test-only, each with a concrete reason.

**Release.**
- `v2.0.0-pilot.6` on `997e9cb` (the gates) was deployed to company-test as `e439e3c0` and to Production as `33fd68ad`.
- `v2.0.0-pilot.7` on `9decf12` adds one fix: recording uploads are refused where audio is off. It was deployed to company-test as `68de206e` and to **Production as `0e0e9ab8`**. Both deploys used each environment's previous settings, unchanged.
- There is no schema change (still 18), so redeploying `8d4dfad9`, the pilot.5 Production version, is a real rollback.

## The gates before this release

All six capabilities were gated on the trusted company-test identity: `MIRA_ENV=company-test` and `MIRA_ENV_INDICATOR=TEST`, both from that environment's own `wrangler.jsonc` block. `recordsEnabled` was the same function as `largeDocumentsEnabled`, and audio and automatic organization reused it.

| Capability | Control | Why it was off in Production | Kind of restriction |
|---|---|---|---|
| Record proposals from conversations (Think `proposeContactLog`, `proposeIssue`/`Action`/`Decision`/`Milestone`, `findRecords`, `findNotes`, `findProjectQa`, `citeText`) | `recordsEnabled` → `workspaceTools(…, records)` and `recordTools` in `ProjectAgent` | "company TEST only until the owner adopts them elsewhere" (2026-12-11) | Historical rollout |
| Audio transcription | `audioProblem`, which used `recordsEnabled` | Rollout, plus [ADR-86](decisions/adr-086-audio-as-a-communication-source.md): real recordings need a recording, processing and retention authorization, and xAI Grok STT (through the AI Gateway) was used only for synthetic audio | **Unresolved authorization** |
| Automatic titles and summaries (Clef-flash, Mistral Small 3.1) | `utilityProblem`, which used `recordsEnabled` | Same rollout clause | Historical rollout |
| Procedure Specialist (`consultProcedure`) | `MIRA_THINK_SPECIALIST_ENABLED` and `specialistEnabled` (F6: switch and company-test identity) | Evaluation-only by design (ADR-84, F6) | Unvalidated capability |
| Large-document reading (`extractDocument`, the 40-step / 300 s profile) | `largeDocumentsEnabled` | Gated to company-TEST when built; the owner accepted it on 2026-12-11 | Historical rollout |
| Knowledge Search (RAG) | `knowledgeSearchEnabled`: the `MIRA_KNOWLEDGE_INDEX` binding (company-test only) and the identity | [ADR-88](decisions/adr-088-knowledge-rag-default-on-in-development-and-testing.md): on for development, never in Production | Unresolved technical and operational gaps |

## Decisions

**Enabled in Production:**
- **Record proposals.** Built and tested: Product suite, think-rt Product tests, live cl-live-1 and ia-live-1, and the pilot.4 findings closed. They use the same Think provider path Production already uses. Every proposal waits for the user's approval.
- **Automatic titles and summaries.** Both models are Cloudflare-hosted (`@cf/…`). On the company-test pilot ledger, 22 utility runs and 2 transcriptions all settled from reported usage, with none unknown. The owner's automatic-organization principle applies: results are applied without approval and stay editable.
- **Large-document reading.** Accepted by the owner on 2026-12-11 and checked live on a 93-page protocol. Those turns cost $0.04–0.09, within Production's $2 per request and $4 per conversation. The PDF conversion (`toMarkdown`) is free for text PDFs (Cloudflare pricing). The Reader image is unchanged.

**Kept test-only:**
- **Audio.** ADR-86's authorization for real recordings is still outstanding (recording, processing, retention), and xAI is a processor Production does not otherwise use. Since pilot.7, Production refuses a recording upload (Communications › 녹음, or an audio attachment in a conversation) with 409 "audio recordings are not enabled in this environment", before anything is stored. Under pilot.6 the recording was stored and then marked failed; no recording was uploaded to Production in that window. An audio file uploaded as an ordinary project document is still stored as a document and is never transcribed.
- **Procedure Specialist.** It adds no measured value now:
  - Main Think never chose it when it was offered (nf-live-2, nf-live-3); delegation is unverified;
  - its method is the monitoring-follow-up and issue-deviation Skills, which Think now loads directly as shared clinical Skills;
  - it can read only documents Think has already opened (at most two reads, three calls) and adds a sub-agent's cost.
  
  It is a candidate for removal. It was not removed in this release.
- **Knowledge Search (RAG).** These are open technical and operational gaps, not the kr-sol-1 result, which ADR-88 already set aside as a reason:
  - retired, superseded and deleted versions are never removed from the index, a retention problem for Production documents;
  - AI Search usage is billed outside the Mira ledger, against the requirement to preserve accounting;
  - Production has no instance: it would need a private `mira-knowledge` instance in a Production namespace, the `MIRA_KNOWLEDGE_INDEX` binding in `env.company-dev`, the exposure check, and a backfill of Production documents.

  To enable it: index deletion on retire and delete, a usage record for search, then provisioning. The gate (`knowledgeSearchEnabled`) also needs the Production identity.

**Unchanged in Production:**
- authentication, authorization, data isolation and blinding;
- per-conversation limits (`case-budget`), unknown spend blocks new work, and the pilot envelope ($60, $2 per request, $4 per conversation);
- the trace route, the $5 Sol evaluation cap and the internal failure reason shown in a failed turn's notice. These stay company TEST (`turnDiagnostics`).

## Code (`997e9cb`)

- `src/runtime/think-accounting.ts`:
  - `companyTest` (the trusted TEST identity);
  - `releasedCapability`: company-test or `company-dev`, named environments only, so mira-dev, personal and local targets stay off;
  - `largeDocumentsEnabled` and `recordsEnabled` now use `releasedCapability`;
  - `audioEnabled` and `turnDiagnostics` use `companyTest`.
- `src/product/audio.ts`: audio has its own gate.
- `src/agents/project-agent.ts`: the failed-turn diagnostic uses `turnDiagnostics`.
- `src/studio/http.ts`: the status route reports `thinkRecords` and `audioTranscription`.
- `scripts/mode.mjs` and `scripts/lib/mode-vars.mjs` (`releasedExpect`): deploy verification checks all three gates for the target.
- `scripts/test-product.mjs`: the gate matrix across company-test, Production, Production claiming TEST, and other targets.

## Verification

- Product 92/92 (including the new gate test), think-rt 143/143, typecheck.
- All four deploys passed `mode.mjs` verification, which now includes the gate expectations. Production after pilot.7: activity complete, schema 18, 4 cases, 0 active. No pilot-ledger entries yet this month. No 5xx in Workers Observability in the 90 minutes after the pilot.6 deploy.
- Product 92/92 and the typecheck again after the upload fix; the gate test also checks that Production refuses a recording before anything is stored or registered.
- Status after deploy:

| | company-test `68de206e` | Production `0e0e9ab8` |
|---|---|---|
| Record proposals, automatic organization | on | **on** |
| Large-document reading | on | **on** |
| Audio recordings and transcription | on | off (upload refused) |
| Procedure Specialist | on | off |
| Knowledge RAG | on | off |
| Conversation limits | none | case-budget |
| Pilot envelope | $15 | $60 |

- **Not exercised in Production:** a Think turn using the record tools, `extractDocument`, or a title or summary run. Signing in to Production would have been needed. The code paths are the ones validated on company-test, and only their environment gate changed.

## Production notes

- **Automatic organization and unknown spend.** Utility runs book on the pilot envelope, where unknown spend blocks new work. An unknown-cost utility run, which company-test has not seen, would stop new Think turns until it is resolved with `POST /api/admin/product/utility-recovery`. Whether Production should admit unknown utility spend is a Production spending decision for the owner.
- **Real clinical data** is still not authorized for any feature ([ADR-57](decisions/adr-057-s4-final-disposition-core-system-readiness-closure-and.md)). This release changes availability, not data policy.
