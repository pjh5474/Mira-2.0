# Known limitations

## Original-document workspace

- Original PDF, DOCX and XLSX reading is implemented. The owner-confirmed standalone preview passed all seven local acceptance items. The prebuilt reader's image, parser privilege drop, staged hashes, real selections, reuse and termination are Cloudflare runtime verified on SIM-DAL. Recovery verified Luna usage, a source-linked brief and authenticated workbook delivery. The workbook omitted the required typed target date and failed clinical acceptance. [Originals owner procedure](experiments/original-document-owner-test.md) · [Recovery result](experiments/sim-dal-recovery-results.md)
- The snapshot diagnostic failed at setup-marker verification before staging. The exact cause of the marker failure remains unresolved. Cloudflare verified termination of the failed snapshot placement and the successful image placement. Actual attributed usage remains unknown. The full-allocation accounting exception applies only to synthetic SIM-DAL. [Reader decision](decisions.md#adr-29-prebuilt-document-reader-on-the-existing-container-binding)
- PDF coverage is limited to text-layer pages and detected tables. DOCX coverage is limited to main body structure. Excel reads return stored values and do not recalculate formulas. Recovery exercised the revised response capacity and showed the normalized uncached formula and explicit blank. OCR, complex layout handling, advanced editing and rendering, and native Office rendering or edit-and-save behavior remain deferred or unverified. [Synthetic originals](../evals/clinical-originals/README.md) · [Recovery result](experiments/sim-dal-recovery-results.md)
- Think follows up using one eligible previous exchange, including a verified partial artifact reference where available. Broader conversation history and direct CSV, JSON and HTML reading are deferred. The original source snapshot stays associated with each booked turn. Full removal of Think conversation state during case purge is still open.

## Delegated document production

Production runs in a separate operator-controlled Claude phase. A subsequent Think review uses a separately enabled Think phase and the existing request slots. The bounded reader covers DOCX body content and tables. The specialist's PDF rendering, structural report and independent visual inspection cover layout and protected template regions. The live SIM-LINDEN brief, initial Writer draft and owner-directed formatting revision passed. Think review failed after it inferred visible clipping from an outline excerpt. The local remediation marks the outline as incomplete and gives selection and review guidance. Autonomous review and revision remain unproven. [SIM-LINDEN closure](experiments/document-production-sim-linden-results.md) · [Reader coverage decision](decisions.md#adr-34-explicit-docx-outline-coverage)

## Agent-authored Skills

- Luna drafting, exact approval, native reuse and answer quality passed on one synthetic live task. Comparative learning effectiveness and performance on unseen clinical tasks remain unmeasured. [Live result](experiments/agent-authored-skills-live-results.md)
- Approved Skills are scoped to the case under the existing two-slot workspace limit. Review uses the shared Studio owner role, and confidentiality relies on source isolation and human review. Cross-case publication and company-wide, project-wide or personal knowledge management are future work. Broader CRA knowledge, company SOP integration and independent evaluation on unseen clinical tasks remain open. [Roadmap](architecture.md#roadmap)

## CRA Clinical Skills

The accepted monitoring and issue-management Skills cover general CRA methods for synthetic evaluation. Company-specific procedures require review of the applicable controlled sources. SIM-ORCHARD passed brief, Writer, document production and clinical content on owner review. Its Think review failed because Think did not re-open the registered evidence. Catalog-path guidance and same-turn proposal state are locally exercised only. Live review accuracy, native Word edit-and-save of the produced letter and performance on unseen tasks remain unverified. [Research register](research/cra-knowledge-integration.md) · [SIM-ORCHARD closure](experiments/cra-monitoring-sim-orchard-results.md)

## Company knowledge

Company procedures enter Mira only as registered case sources (ADR-37). A shared company library does not exist. SIM-KESTREL uses fictional documents only. The pinned DOCX reader is expected to omit content-control checkbox states, so Think cannot verify checkbox selections from text reads. Document production outputs DOCX only. XLSX Working Files stay in Think's handoff until ADR-39 is implemented. [SIM-KESTREL procedure](experiments/sim-kestrel-owner-test.md)

## Timeline demonstrations

The first live Timeline run on short synthetic TXT and MD sources staged a workbook and then hit the input cap. The recovered workbook had a study-versus-site scope ambiguity. The engineering confirmation on the same case exercised successful artifact delivery and opened the workbook in Excel. Local licensing blocked an edit-and-save check. Partial publication after a known pre-dispatch capacity refusal is locally exercised. Unclassified failures still withhold the workbook. [First live result](experiments/think-timeline-first-live-results.md) · [Engineering confirmation](experiments/think-timeline-engineering-confirmation.md)

## Foundation closure (owner acceptance 2026-11-27)

The owner accepted the deployed integration results (ADR-14, commit `7d013d0`). The table preserves the specialist foundation's scope and limitations at closure. Its setup-snapshot and cold-start observations concern the optional Claude Code Harness. The Think reader now uses a prebuilt image. Evaluation baselines (`gate2-baseline`, `runs/judge-eval`, `runs/rev-eval`, the protected blind case) and existing Studio functionality are preserved.

| # | Limitation | Evidence | Impact | Disposition |
|---|---|---|---|---|
| 1 | **Delayed detection of container loss during initialization.** A container stopped while the run is still initializing leaves the run `staging` (reservation held, guard ticking) until the 20-minute stage deadline, then it ends `not_started` with the ledger settled at $0. A container lost while RUNNING is classified `lost` (spend uncertain, operator reconciliation) but was never reproduced on a real container. | ADR-14, integration test I2 (elapsed 1206 s) | up to 20 minutes of a stuck-looking run and a held reservation; bounded, no spend or integrity defect | **Deferred to a future runtime-improvement milestone.** Do not shorten the stage deadline or add container-loss heuristics without evidence. |
| 2 | **Word pagination differences and defects.** LibreOffice previews (labelled as such) do not show Word layout. The original S01 draft renders 2 pages in LibreOffice and 3 in Word with a nearly empty page 2; the revision shifted but did not remove that defect. Word pagination is observable only by a human in Word. | ADR-9, ADR-12 | forms with fixed page capacity can overflow in Word unnoticed by every automated step | open; the Judge reports it as "not observable"; fix only with a Word-fidelity method or per-form capacity rules |
| 3 | **Live-provider cancellation and gateway-side spending limits are UNVERIFIED.** Abort and the deadline stop are requests; the escalation container stop is untested live; AI Gateway spend limits and `byok_only` were never exercised. Budgets are estimates priced from the session log, not provider billing; the Anthropic credit balance is the only hard cap. Container compute is not in the ledger. | ADR-5, ADR-10, ADR-13, ADR-14 | an in-flight provider request can overshoot a per-run estimate | open; never claimed as verified |
| 4 | **Container initialization latency.** Cold setup 66-172 s per run (apt, pip, npm, Skills); seeding from a setup snapshot (2-14 s, one 131 s outlier) relies on harness internals and is off by default. | ADR-8, ADR-9 | the dominant share of a short run's wall time | open; a custom image and a supported snapshot mechanism are deferred; utilities should avoid a container where a lighter path suffices (see `phase2-proposal.md`) |
| 5 | **Limited verification for unsupported document structures.** Deterministic verification covers DOCX against its template; forms without content controls, nested tables, XLSX, PDF and Markdown deliverables report `limited` or `not performed`. Verification is structure, never meaning. | ADR-13, `verify-docx.py` | protected fields in plain-table forms are not machine-checkable | open; Studio labels it; a general engine is explicitly out of scope |
| 6 | **Single-tenant development authentication.** One shared Studio token (browser) and one admin token; no per-user identity, roles or audit by person; no token rate limiting; the synthetic-data acknowledgement is a record, not a control; uploads are size/name checked, not content-type validated. | ADR-10, review report | acceptable for the private synthetic development environment only | open; Cloudflare Access or per-user authentication is required before broader CRA testing or any non-synthetic data |
| 7 | **Limited clinical evaluation coverage.** One synthetic study family (COMET), one scenario (S01) run through Writer, Judge and Revision, one paid run each; the study is exposed to development (not held-out); no real CRA review of output quality; Judge reliability unproven (two known defects found, one case). | ADR-9, ADR-11, ADR-12 | evidence of usefulness, not of reliability or generality | addressed by the Phase 2 evaluation design (new cases, held-out set, CRA review) |

Other carried items (from the review and ADRs, unchanged): Studio case list capped at 200 R2 index objects; the DO end path is verified by echo containers and unit/shim tests but not by a paid run after the remediation; a Judge setup differs from the writer's (seeding would not apply); `runs/` evidence is git-ignored (local only); no per-run compute-cost accounting.

## Historical E1 routing limits
- **Workspace tool exposure in E1.** The original v0 profile exposed read and mutation tools on the agent's own virtual workspace in 4 of 40 requests. The later private workspace gives Think only scoped, allowlisted read access for case sources.
- **Think's v0 routing configuration is not tuned:** default 256 output-token limit truncated replies, step budget too tight; routing accuracy 60% on the development set (`docs/experiments/e1-report.md`).
- **Think agent state is not purged by the case-purge route** (the E1 cases' Think transcripts remain in the dev environment).
- **A new deployment can take up to about a minute to serve every request;** status read immediately after a deploy may show the previous configuration (the mode scripts now re-check for up to two minutes).


## Added by the Luna route (2026-11-28; ADR-21)

The tested Responses path is Cloudflare runtime verified and paid model verified by the three-request smoke (ADR-23). Live cancellation, eviction, retention terms and behaviour beyond this synthetic sample remain unverified.
- **Credential-source audit.** The owner confirmed the configured `default` OpenAI BYOK alias and provider-only setting. The observed Gateway log omitted credential source and alias. Programmatic metadata reads returned HTTP 403. No repeat smoke is required.
- **Emergency shutdown.** The shutdown sequence was locally exercised. The emergency deployment path remains unexercised. Runtime shutdown verification does not settle in-flight spend.
- **Routing acceptance remains open.** Independent E1-L lookup correctness was 16/18, below the 90% gate. Follow-up wording is locally exercised only. Held-out behaviour and any reduction in five-call turns require a fresh independent confirmation.
- **List-price estimates, not billing:** prices come from OpenAI's model page read 2026-11-28 (Standard processing, input up to 272K tokens). Input above that is unknown spend; Batch/Flex/Fast are never requested and the boundary refuses a service tier. The owner-inspected Gateway record confirmed cache-read and cache-write pricing for one call. Provider invoice reconciliation remains unverified.
- **`strict` function schemas are off** (an optional field in `startUtility` cannot be expressed in strict mode); Mira's closed zod validation and `authorizeAction` are the gate.
- **The boundary depends on SDK internals:** `createAI` calling `binding.fetch("https://workers-binding.ai/ai-gateway/gateways/<id>/openai/v1/responses")` and Think calling `getAIBinding()` for string models. Re-run `npm run test:think-rt` and `npm run test:luna-compat` after any `agents`, `@cloudflare/think`, `ai` or `@ai-sdk/openai` change.
- **Windows development:** a real Python 3 is required (`python3` may be the Store stub); LF-pinned paths are enforced by `.gitattributes`, a pre-existing Windows checkout needs its tracked files refreshed once (see `docs/development.md`). `runs/` evidence is git-ignored and must be copied; `npm run verify:e1-evidence` proves the copy.

## Open Phase 2 items
- **Approval execution is disabled** (P2-05 open): approvals are not yet bound to immutable source versions, actor, expiry and execution identity. Required before any execution-capable Think test.
- **Shared Studio trust domain and Think state retention** (P2-09): no per-actor access; purge does not clear Think messages/approvals; the case list now hides internal ledgers.
- **Legacy deterministic Timeline utility.** Study separation refuses mixed studies. Quote grounding is syntactic and document-level metadata is ungrounded. The utility lacks span/hash references and staged verification, paired settlement and download re-hashing used by the later Think artifact flow.

## Added by the SIM-KESTREL remediation (2026-12-01; ADR-40)

All three changes are locally exercised in the real Think SDK test worker. None is deployed or live verified.
- **Read serialization is per Durable Object instance.** The lane is in memory and lives as long as the turn. Queued reads run one after another, so many parallel reads in one step can use more of the turn deadline. A read refused at the deadline is reported as not executed.
- **Follow-up context still truncates.** The next workspace turn receives at most 4,000 characters of the previous reply. Only the Studio retrieval route returns the complete text.
- **Scope classification is lexical.** A source counts as cited only when the brief names its registered name, `source-NN.txt` path or `document-NN` identifier. Paraphrased references are not detected. Only template-only proposals are refused. Whether the selected originals are sufficient remains the agent's and the owner's judgement.
- **Model-level SIM-KESTREL deficiencies are not addressed by platform changes.** Merged deviations, cross-applied awareness dates and missing deadline calculations need separate evaluation on the recovered full response.
