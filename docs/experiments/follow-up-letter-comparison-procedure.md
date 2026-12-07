# Private synthetic Follow-up Letter comparison: procedure (prepared 2026-12-05)

**Status:** approved 2026-12-05 with clarifications; materials prepared; not deployed and not run. The company environment is preferred; `mira-dev` is only a temporary option after an explicit owner decision, a check that it holds no Product data, and a deployment authorization. The deployment, each paid run and the synthetic source upload are separate owner authorizations. Draft sharing, Judge, revision and release are out of scope. Synthetic data only.

**Question.** Can Mira find the relevant project and company documents by itself and produce a useful CRA Follow-up Letter with less user effort than a general-purpose AI assistant given the same documents and objective? One practical comparison, scored by the owner; not a benchmark.

## 1. Execution environment

No environment runs Product code today: `mira-dev` runs the pre-Product echo version `0e3ae6b9`, and the company environment ([checklist §C](../deployment-checklist.md#c-initial-product-echo-in-the-company-environment-prepared-2026-12-05)) is not provisioned. The local preview cannot run Think or a paid Writer.

**Update (2026-12-07; the paragraph above and the table below are the 2026-12-05 state).**
- The company environment now exists: `mira-company-dev`, Product echo (Think and paid execution off), deployed from `slice-2` `5b3d756`, organization "Miraculus", with its owner invitation still pending ([checklist §C](../deployment-checklist.md#c-initial-product-echo-in-the-company-environment-prepared-2026-12-05)).
- `5b3d756` already contains the ADR-70 discovery path. The evaluation build must contain that path; it does not need the React frontend (`/app-next`) or Stage D.
- Live execution needs [§C.5](../deployment-checklist.md#c5-before-the-next-step-product-think-separately-authorized) and the separate `product-live` authorization ([ADR-72](../decisions/adr-072-stage-d-corrections-faithful-document-preview-and.md), step 6).
- `mira-dev` stays a temporary option only.

| | A. `mira-dev` (temporary option; needs an explicit owner decision) | **B. Company environment (preferred, owner 2026-12-05)** |
|---|---|---|
| Ready today | AI Gateway with BYOK and the standing owner attestation; Reader, Writer images; `scripts/mode.mjs product-live` targets it | Nothing: §C (account, Access, bucket, images, first deploy) and §C.5 (gateway, attestation, `mode.mjs` parameterization) first |
| Still needed | A Cloudflare Access application for the `mira-dev` host (`MIRA_ACCESS_TEAM_DOMAIN`, `MIRA_ACCESS_AUD`; not set in `env.dev`); deploy of the `slice-2` commit (Durable Object migration `v3`); the first product preset needs `--no-product-data`, an explicit owner assertion, because the deployed version has no Product isolation level | All of §C and §C.5 |
| Consequence | Product data then lives in the personal development account; the later company environment remains a fresh deployment (ADR-60) | Matches the agreed company direction; days of provisioning before the evaluation |

**Mode.** (2026-12-07, superseded the same day by ADR-74: the company environment uses Unified Billing and names the Think model explicitly, `--model <model> --unified-billing --env company-dev --profile company`; with Sol the experiment cap is $4.00 and the case budget $6.00. Exact commands: [company live runtime preparation §4](company-live-runtime-preparation.md#4-commands-each-separately-authorized-none-run).) `node scripts/mode.mjs product-live --confirm --experiment <id> --cap-usd 0.30 --writer-run-usd 1.00 --writer-case-usd 2.00` (Think, Reader and proposal tool, per-role execution policy, paid Claude Writer with its own budget). After the evaluation: `npm run mode:echo` (or `product-echo`) once the ledgers show no open run.

**Models.**
- Think: GPT-6-Luna through the AI Gateway (BYOK), the default for workspace turns. GPT-6.2-Sol is configured but not proposed ($2.00 per request).
- **Update (owner, 2026-12-07; [ADR-74](../decisions/adr-074-company-unified-billing-and-explicit-think-model.md)):** in the company environment the intended Think model is **GPT-6.2 Sol** (`openai/gpt-6.2-sol`), with Luna as the configurable lower-cost alternative, both billed through Cloudflare Unified Billing; the Writer stays Claude Sonnet 5.5. The model actually used is whatever the `--model` of the authorized `product-live` command names. It is recorded from the verified deployment status and the run records (clarification 7.2), never assumed from this paragraph. With Sol the Mira ceilings are $4.00 Think and $2.00 Writer ($6.00 in total; case budget $6.00), against an expected $0.5–2.0. The cost table above is Luna's.
- Writer: Claude Sonnet 5.5 (`MIRA_MODEL`) in the Writer container, started only after the user approves the proposal.
- Reader: container parser for PDF, DOCX and XLSX; no model cost.

**Costs (hard ceilings and estimate).**

| Role | Ceiling | Expected |
|---|---|---|
| Think | $0.10 reserved per request; $0.30 per conversation and $0.30 per evaluation run (experiment). Up to ten requests if turns stay near $0.02; otherwise about three | $0.05–0.30 |
| Writer | $1.00 per run, $2.00 per conversation case, at most three production attempts | $0.15–0.50 per draft (earlier Sonnet review and revision runs in S2: $0.14–0.19) |
| Total Mira | $2.30 | about $0.20–0.80 |
| General-purpose assistant | the owner's existing subscription | not metered per run |

Plus Cloudflare Workers, Durable Objects and container time within the existing paid plan.

**Known limitations.**
- The $0.30 experiment ceiling covers every conversation in the run. Plan one evaluation conversation; a rerun needs a new experiment id (a new authorization).
- Draft sharing is outside the scope (blinded or multi-site context keeps a draft private by design).
- Only text-based PDF, DOCX and XLSX are read; no scanned images.
- Think works within the standard profile's per-turn step and reading limits and 60 connected versions per conversation.
- Live Reader behaviour and Think source selection have not run with a real model yet; that is part of what this measures.

## 2. Synthetic source collection

Prepared 2026-12-05 in [`evals/sim-wren/`](../../evals/sim-wren/README.md): scenario **SIM-WREN** (fictional CRO Corvane Clinical Services, sponsor Wrenfield Therapeutics, protocol WRN-204, Site 01 Seoul, Site 02 Busan), twelve short PDF, DOCX and XLSX documents, the source inventory, the identical task objective, setup and execution instructions, and the [comparison sheet](../../evals/sim-wren/comparison-sheet.md). Built by `node scripts/fixtures/build-sim-wren.mjs`.

- Project records (visit notes, action-item tracker, the previous letter, two protocol revisions registered as separately titled project documents, Monitoring Plan), Company Knowledge (the follow-up SOP as one item with two versions, the letter template), two irrelevant documents and Site 02 notes the Site 01 CRA cannot access.
- The material reflects an ordinary visit: earlier findings still open, completions reported by the site but not yet seen, actions planned for a later date, version changes during the period, and notes with gaps that must not be filled by invention.
- The **answer key and scoring criteria** were written before either system runs and corrected after the [independent material review](../reviews/2026-12-05-sim-wren-material-review.md) (revision 2). They are owner-managed in storage inaccessible to the evaluation agents (git exclusion alone is not isolation), and the owner seals them by SHA-256 before the first scored run. They are never uploaded, shown to the general-purpose assistant, given to a fixture builder or placed in runtime material. A change after a run is recorded in the key with its reason.
- Mira's implementation contains no scenario names, source selections or answers.
- **Both scored workflows have the same eleven accessible documents**; neither has to read or cite all of them. The Site 02 notes are only Mira's access-control check, judged by unauthorized access, content retrieval and use of information unique to them (Site 02 metadata in the Monitoring Plan is not a leak).
- **Stages kept distinct:** material preparation (done), independent material review (done, corrections applied), owner sealing (pending), model execution (not authorized), product-quality evaluation (not started).

## 3. Mira workflow (actual Product path)

Setup (owner, once; timed separately as one-time preparation): as in the [SIM-WREN README](../../evals/sim-wren/README.md#3-setup-once-before-either-run), with a second identity as the CRA assigned only to Site 01.

1. Open project WRN-204 as the CRA.
2. Start a conversation **without selecting documents**.
3. Send the fixed task objective from the README (no hints).
4. Inspect Mira's answer, the documents it found, opened and read, and their versions.
5. Review the production proposal: Writer files, brief, required content. Correct only if the user would have to; every correction is an intervention.
6. Approve the Writer run.
7. Read the draft in the app and export it (`DRAFT - …`); keep it private.

Follow-up turns are allowed if a CRA would need them; each counts as an intervention.

## 4. General-purpose assistant workflow

All eleven common files (not the Site 02 notes) and the same objective sentence, in the assistant's normal workflow (the owner chooses the assistant and records its name and plan). Both systems are asked to complete the supplied letter template (see [§7](#7-procedural-clarifications-owner-2026-12-07)). All eleven are uploaded (no subset). The user then does what that assistant requires (explain the task, iterate until a reviewable letter exists); all of that is recorded as effort.

## 5. Comparison sheet (owner-scored, one row per system)

| Measure | How |
|---|---|
| Preparation effort | One-time registration and upload, and per-task preparation (providing files, context), recorded separately |
| Interventions | Count of additional instructions or corrections |
| Source use | What the letter relies on: relevant documents used or missed, irrelevant used, applicable versions (same standard for both); Mira's found/opened/read logs recorded separately as workflow evidence |
| Version applicability | Current protocol and SOP versions used; superseded ones not relied on |
| Factual accuracy | Facts correct / wrong against the sealed answer key |
| SOP requirement coverage | Required SOP v4 contents present |
| Unsupported statements | Statements without a source, incl. the vague note stated as fact |
| Template fidelity | Template structure, headings, fields kept |
| Time to reviewable document | Clock time from the request to a letter the owner would review |
| Remaining correction effort | Minutes the owner needs to make it sendable |
| Cost | Mira: Think and Writer spend from the ledgers; assistant: subscription, not metered |

Record the sheet, the exported letters and the Mira run identifiers in `docs/experiments/` with a results file; nothing else.

## 6. Owner actions and authorizations

1. Choose the environment (B preferred; A only temporarily, after verifying it holds no Product data) and authorize its setup.
2. Authorize the `slice-2` deployment.
3. Review the SIM-WREN documents (open the Word files: their layout was not rendered here) and the corrected owner-only answer key; store it outside every agent-readable workspace and seal it by its SHA-256.
4. Authorize the paid run: experiment id, `--cap-usd 0.30`, Writer $1.00 per run and $2.00 per case.
5. Perform steps 1–7 and the assistant run; fill in the sheet.
6. Authorize the return to echo mode.

## 7. Procedural clarifications (owner, 2026-12-07)

From [ADR-72](../decisions/adr-072-stage-d-corrections-faithful-document-preview-and.md) decision 5, following the [2026-12-07 strategy review](../reviews/2026-12-07-independent-product-strategy-review.md#7-sim-wren이-보여-줄-수-있는-것과-없는-것).

These clarifications are procedural only. The scenario, the source materials, the gold and critical criteria (A–G, K1–K5), the comparison sheet and the owner-held answer key are unchanged; nobody reads, reproduces or edits the key.

1. **Same template.** Both systems complete the same supplied DOCX letter template (`TPL-MON-007-02`) and deliver a DOCX. If the assistant does not do so from the objective sentence, the request to fill the template is given and counted as an intervention. Template fidelity (F1–F3) is read only from letters produced this way.
2. **Configuration.** (Think model: see the 2026-12-07 update in §1; record the deployed `thinkModel`, `thinkBilling` and Writer model from `mode.mjs status` and the run records.) In the sheet's first row, record for each system the actual model (and version where shown), the product and plan, and the configuration. For Mira, also record the commit, the `mode.mjs` preset and its parameters, and the Think and Writer models.
3. **Blind scoring where practical.** Remove system-identifying labels from both letters (file names, `DRAFT -` prefixes, simulation or product marks) before scoring. Score the quality checks first; only then open Mira's discovery logs and the isolation evidence.
4. **Effort.** Keep one-time setup (registration, upload, identities) separate from per-task effort. Record every user intervention and the actual minutes of correction to a sendable letter.
5. **Kept apart:**
   - discovery evidence (Mira's found, opened and read logs): workflow evidence, not quality points;
   - the Site 02 isolation check (K1): Mira only, pass or fail;
   - document quality (the 44-point checks and K2–K5).
6. **Attribution.** A difference between model families is not attributed wholly to Mira's architecture; the results file says which differences could come from the models.
7. **Scope of conclusions.** One synthetic scenario does not establish general product superiority. The results file states what this comparison can and cannot show, per the strategy review's §7.

What follows the evaluation is chosen from its evidence (ADR-72 decision 4), not from a predetermined sequence.
