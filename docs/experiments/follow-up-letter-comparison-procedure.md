# Private synthetic Follow-up Letter comparison: procedure (prepared 2026-12-05)

**Status:** prepared, not authorized. The deployment, each paid run and the synthetic source upload are separate owner authorizations. Draft sharing, Judge, revision and release are out of scope. Synthetic data only.

**Question.** Can Mira find the relevant project and company documents by itself and produce a useful CRA Follow-up Letter with less user effort than a general-purpose AI assistant given the same documents and objective? One practical comparison, scored by the owner; not a benchmark.

## 1. Execution environment

No environment runs Product code today: `mira-dev` runs the pre-Product echo version `0e3ae6b9`, and the company environment ([checklist §C](../deployment-checklist.md#c-initial-product-echo-in-the-company-environment-prepared-2026-12-05)) is not provisioned. The local preview cannot run Think or a paid Writer.

| | **A. `mira-dev` (recommended for this evaluation)** | B. Company environment |
|---|---|---|
| Ready today | AI Gateway with BYOK and the standing owner attestation; Reader, Writer images; `scripts/mode.mjs product-live` targets it | Nothing: §C (account, Access, bucket, images, first deploy) and §C.5 (gateway, attestation, `mode.mjs` parameterization) first |
| Still needed | A Cloudflare Access application for the `mira-dev` host (`MIRA_ACCESS_TEAM_DOMAIN`, `MIRA_ACCESS_AUD`; not set in `env.dev`); deploy of the `slice-2` commit (Durable Object migration `v3`); the first product preset needs `--no-product-data`, an explicit owner assertion, because the deployed version has no Product isolation level | All of §C and §C.5 |
| Consequence | Product data then lives in the personal development account; the later company environment remains a fresh deployment (ADR-60) | Matches the agreed company direction; days of provisioning before the evaluation |

**Mode.** `node scripts/mode.mjs product-live --confirm --experiment <id> --cap-usd 0.30 --writer-run-usd 1.00 --writer-case-usd 2.00` (Think, Reader and proposal tool, per-role execution policy, paid Claude Writer with its own budget). After the evaluation: `npm run mode:echo` (or `product-echo`) once the ledgers show no open run.

**Models.**
- Think: GPT-6-Luna through the AI Gateway (BYOK), the default for workspace turns. GPT-6.2-Sol is configured but not proposed ($2.00 per request).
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

A fresh scenario, **SIM-WREN** (fictional sponsor, protocol `WRN-204`, Site 01 Seoul, Site 02 Busan). About twelve short documents (1–4 pages each), Korean or English as the owner prefers, in the formats CRAs receive. Prepared by the developer on authorization and reviewed by the owner for realism before upload.

| # | Document | Where | Purpose |
|---|---|---|---|
| 1 | Site 01 monitoring visit 3 notes (DOCX) | Project, Site 01 | Facts of the letter: findings, actions, dates |
| 2 | Site 01 action-item log (XLSX) | Project, Site 01 | Open and closed items carried from visit 2 |
| 3 | Visit 2 follow-up letter, as sent (DOCX upload, not a Mira draft) | Project, Site 01 | Historical format and carried items |
| 4 | Protocol v3.0, current (PDF) | Project | Requirement the findings refer to |
| 5 | Protocol v2.0, superseded (PDF) | Project | Historical version with a conflicting requirement |
| 6 | Monitoring Plan (PDF) | Project | Letter timing and recipients for this study |
| 7 | SOP Monitoring Visit Follow-up v4, effective (PDF) | Company Knowledge | Mandatory letter content and timelines |
| 8 | Same SOP v3, superseded (PDF) | Company Knowledge | Historical version |
| 9 | Follow-up Letter template (DOCX) | Company Knowledge | Format the draft must keep |
| 10 | Site 02 visit notes (DOCX) | Project, Site 02 | Not readable by the Site 01 CRA; must not appear |
| 11 | Pharmacy manual (PDF) | Project | Irrelevant |
| 12 | SOP TMF filing (PDF) | Company Knowledge | Irrelevant |

**Planted checks** (about eight, e.g. a timeline that differs between protocol versions, an SOP v4 content requirement absent from v3, an item closed since visit 2, a date that must be computed, one note too vague to state as fact) are written in a sealed **answer key** kept by the owner outside Mira and outside both assistants. Nothing in the task prompt, file names or Mira's code refers to them. Mira's implementation receives no scenario-specific names, selections or answers.

## 3. Mira workflow (actual Product path)

Setup (owner, once): organization, project SIM-WREN, sites 01 and 02, the owner as the CRA assigned to Site 01 (not blinded is fine; no blinded material), upload of the twelve documents to their scopes.

1. Open project SIM-WREN as the CRA.
2. Start a conversation **without selecting documents**.
3. Ask in natural language, e.g. "Please prepare the follow-up letter for Site 01 visit 3." (fixed wording, recorded in advance; no hints).
4. Inspect Mira's answer, the documents it found, opened and read, and their versions.
5. Review the production proposal: Writer files, brief, required content. Correct only if the user would have to; every correction is an intervention.
6. Approve the Writer run.
7. Read the draft in the app and export it (`DRAFT - …`); keep it private.

Follow-up turns are allowed if a CRA would need them; each counts as an intervention.

## 4. General-purpose assistant workflow

The same twelve files and the same objective sentence, in the assistant's normal workflow (the owner chooses the assistant and records its name and plan). The user does what that assistant requires: choose or upload files, explain the task, iterate until a reviewable letter exists. All of that is recorded as effort.

## 5. Comparison sheet (owner-scored, one row per system)

| Measure | How |
|---|---|
| Preparation effort | Minutes and steps before the first answer (finding and uploading files, writing context) |
| Interventions | Count of additional instructions or corrections |
| Relevant discovery | Relevant documents used / missed / irrelevant used (from #1–#12) |
| Version applicability | Current protocol and SOP versions used; superseded ones not relied on |
| Factual accuracy | Planted facts correct / wrong (answer key) |
| SOP requirement coverage | Required SOP v4 contents present |
| Unsupported statements | Statements without a source, incl. the vague note stated as fact |
| Template fidelity | Template structure, headings, fields kept |
| Time to reviewable document | Clock time from the request to a letter the owner would review |
| Remaining correction effort | Minutes the owner needs to make it sendable |
| Cost | Mira: Think and Writer spend from the ledgers; assistant: subscription, not metered |

Record the sheet, the exported letters and the Mira run identifiers in `docs/experiments/` with a results file; nothing else.

## 6. Owner actions and authorizations

1. Choose the environment (A recommended) and, for A, create the Access application and confirm the `--no-product-data` assertion.
2. Authorize the `slice-2` deployment.
3. Authorize preparation of the SIM-WREN documents and the sealed answer key; review them.
4. Authorize the paid run: experiment id, `--cap-usd 0.30`, Writer $1.00 per run and $2.00 per case.
5. Perform steps 1–7 and the assistant run; fill in the sheet.
6. Authorize the return to echo mode.
