# Decisions (Mira 2.0)

For the active design, start with ADR-26 through ADR-31 and the [architecture](architecture.md). ADR-29 supersedes the Think reader's snapshot startup in ADR-28. Earlier decisions retain their original scope and verification status. The [handoff](handoff.md) indexes deployment and experiment evidence.

Governance questions for each task: user-visible problem? already provided by the framework/Agent? measurable improvement? actual output that proves it? can it be deferred?

## Think-only Timeline demonstration

Use a separate opt-in Luna task profile with native read-only workspace tools, trusted Skills and bounded workbook publication through Studio. Preserve the routing profile and metered inference boundary. Treat future agent-authored Skills as drafts until explicitly approved for a scoped workspace source. [Execution and safety design](experiments/think-timeline-demo.md)

The owner established a standing attestation for the existing development AI Gateway. Its known management API HTTP 403 does not block an otherwise authorized experiment. Reopen verification if concrete evidence indicates a configuration change, credential failure or provider routing mismatch. [Attested settings and operating rule](development.md#standing-mira-dev-ai-gateway-attestation)

The first live Timeline demonstration ended at the input admission guard after workbook staging. The failed turn, known paired settlement and unpublished original workbook are preserved for owner review. [First live Timeline result](experiments/think-timeline-first-live-results.md)

The owner accepted the end-to-end FAIL and authorized local remediation. Keep the agent responsible for reasoning and workbook generation. Preserve a staged workbook after a known pre-dispatch capacity refusal when the existing publication checks pass, with partial completion in Studio and the error in the ledger. Limit the context change to a short staging receipt and removal of duplicated validation payloads. The proposed Timeline confirmation uses a separate 32,000 estimated-input ceiling and $0.10 reservation. E1-L routing retains its profile. [Remediation and verification](experiments/think-timeline-first-live-followup.md)

The authorized engineering confirmation passed one request on the same frozen case and restored echo. This result establishes successful delivery on the repeated fixture. Partial delivery after a failed reply remains locally exercised. [Engineering confirmation](experiments/think-timeline-engineering-confirmation.md)

## ADR-1 Greenfield (owner, 2026-11-26)
Old repo `cra-docs-agent` archived as baseline (not migrated). Agent owns reasoning and document production; Mira owns domain (project, task, skills, artifacts); infrastructure owns files, isolation, secrets, artifact storage.

## ADR-2 Execution candidates (docs read 2026-11-26)
- **A ContainerHarness + Claude Code + document Skills** (`agents@0.34.1`, `agents/harness/container`, experimental; Claude Code `@anthropic-ai/claude-code` 2.1.332 on npm; default model claude-sonnet-5-5; local dev needs Docker; no Dockerfile needed, image `cloudflare/debian-trixie`; secrets stay in `ContainerEgress`). Doc toolchain (LibreOffice, CJK fonts) must be added via `setup` and verified.
- **B Claude API Skills + code execution** (`code_execution_20250825`, Skills `docx`/`pdf`/`xlsx` via `container.skills`, Files API in/out, `container_upload`, `pause_turn` loop; no beta header; container: 1 CPU, 5 GiB RAM, 5 GiB disk, no network, python-docx/openpyxl/pdfplumber/pypdf preinstalled, LibreOffice NOT listed; container data kept up to 30 days; Skills NOT covered by ZDR; 1,550 free hours/month then $0.05/h).
- **C Think + Linux environment**: deferred until A/B evidence says model independence or runtime control is needed.

## ADR-3 Document Skills licence
`anthropics/skills` @ `e4bb5d960d87126ff3b3a8af1a104b7db67560ba`: `docx`, `pdf`, `xlsx` LICENSE.txt are Apache-2.0 (verified in the files, 2026-11-26); vendored unmodified under `skills/document/`.

## Blockers found (2026-11-26)
- CORRECTED 2026-11-27: Docker Desktop 26.1.4 IS installed (daemon stopped), WSL has only the `docker-desktop` distro. But `wrangler dev` refuses containers on native Windows ("use WSL instead"), so local container runs need a real WSL distro (owner approval to install) or a private deploy.
- No Anthropic credential: the old AI Gateway token returns HTTP 402 "Insufficient unified billing credits" for Anthropic models (no stored Anthropic key).

## Evidence log (2026-11-26)
**Credential:** owner supplied an Anthropic API key (`.dev.vars`, git-ignored). Gateway route stays blocked (402 unified billing).
**B feasibility (synthetic, `scripts/feasibility-b.mjs`):** `claude-sonnet-5-5`, docx Skill, 19.5 s, 39k input / 1.9k output tokens. Korean DOCX (title + 2-col table) created and downloaded through the Files API to the host (8,206 bytes). The container HAS LibreOffice and pdftoppm and a CJK font (WenQuanYi Zen Hei, no Malgun Gothic), so render checks are possible inside the managed container. (Not yet opened in real Word.)
**B on S01** (`scripts/run-b.mjs`; 14 files uploaded via Files API, 3 Anthropic Skills + custom task Skill uploaded via the Skills API, `claude-sonnet-5-5`, one streaming call, no pause_turn):
- Run 2: 361 s, 1.52M input / 38.7k output tokens, 21 code-execution calls. The model inspected D11's XML, edited a copy, rendered it to PDF/JPEG, validated with the skill's `validate.py`, and wrote a Korean answer (applicable protocol version v1.0 by activation date, site awareness date from D17, plan vs completion of C-R01/C-P01, deadline 2032-06-22 17:00 with an explicit alternative, NOT READY FOR SUBMISSION).
- **Artifacts NOT retrieved (3 runs).** The model wrote its files to `/tmp/outputs`; the Files API captures only files left in `$OUTPUT_DIR`. The runs therefore produced no downloadable DOCX; the only evidence is the transcript text. Fixed in `run-b.mjs` (the runner now tells the model to write to `$OUTPUT_DIR`), but the verifying re-run could not start: **Anthropic API returned "credit balance is too low"** after the three S01 runs (~1.0-1.5M input tokens each; no prompt caching was used).
- Lesson: the task Skill must stay runtime-neutral; the output location belongs to the execution boundary (runner note), and the run must be verified by retrieving the file, not by the model's statement.
**A (ContainerHarness):** not evaluated as of 2026-11-26 (see ADR-4+ for the 2026-11-27 setup). Docker/WSL absent; owner approved one private authenticated Cloudflare deploy but it needs an Anthropic credential routed through the Worker secret, and credits are exhausted. Do not report A as evaluated.
**Open:** previous Claude S01 baseline sits in `samples/` (git-ignored, not opened).

## ADR-4 Primary runtime (2026-11-27, supersedes ADR-2 candidate ranking)
Primary = **Claude Code in ContainerHarness** for documents; **Think** for the Project Agent; Candidate B kept only as reference in `experiments/managed-skills/` (own package.json; not wired to anything).
Verified against package source (`agents@0.34.1`, `@cloudflare/think@0.24.0`), not only docs:
- `ContainerHarness` has **no file API**. `ContainerInput` accepts text and base64 **images** only. Claude Code's cwd in the container is `/workspace`. => binary files cross via `ctx.container.exec()` (binary stdin/stdout streams). See ADR-6.
- There is **no public "start container" call**: the container starts when the first prompt is delivered. Staging therefore waits until the operation is `running` (daemon up, setup/snapshot done), then writes inputs; the prompt tells the agent to wait for `/workspace/runs/<id>/.staged`.
- Usage: the harness session event stream carries `{type:"usage", inputTokens, outputTokens, costUsd}` (live only, no cache fields, not replayed after an eviction). Tool calls are countable from transcript `tool` parts. For durable usage incl. cache tokens the DO reads Claude Code's own session JSONL in the container after the run (`readSessionUsage`; location/format are assumptions until Gate 1). Claude Code applies prompt caching natively (nothing to enable); the old Candidate B runs had none. AI Gateway logs / the Anthropic console remain the cost source of truth.
- **Snapshot keying (verified in `agents/harness/container/index.js`)**: the setup snapshot id is stored in the **object's own** storage (`container-harness:snapshot`, key = hash of image + setup steps + daemon build), and the workspace snapshot likewise. So the toolchain is installed **once per Durable Object**. With DocumentAgent = one DO per run, **every run pays the full first-start install (estimate 10-20 min, unmeasured)**. Gate 1 measures it. If it is too slow, switch to one long-lived DocumentAgent (per study/pool) with a harness session and `/workspace/runs/<id>` per run (already isolated by directory); that trades container-level isolation for speed and is a deliberate later decision, not done here.
- `echoAgent()` is the official no-model smoke adapter (selected by `MIRA_RUNTIME=echo`, the default).
- Docs config uses the `cf` CLI (`cloudflare.config.ts`, `cf` is 1.0.0-rc.6); the official example uses `wrangler.jsonc`. We use **wrangler 4.168.0 + wrangler.jsonc** (stable, same bindings). Difference from the spec: spec's `cloudflare.config.ts` name not used.
- Think 0.24 peers: `@cloudflare/computer` must be `0.10.x` (0.11 violates `^0.10.0`); `agents` needs optional peer `just-bash` to bundle. Both installed and pinned.
- `DocumentAgent` = one Durable Object (= one container, one isolated workspace) **per run**. Think and the harness coexist as two independent DO classes in one Worker; they share nothing but the Worker. No agent-to-agent RPC yet (Project Agent -> Document Agent delegation is a later milestone via Think agent-tools).

## ADR-5 Spending and exposure controls
Enforceable: `MIRA_RUNTIME` defaults to `echo`; the `claude` runtime and the Project Agent refuse unless `MIRA_PAID_EXECUTION=true` (checked in the Worker and again in each agent); no `ANTHROPIC_API_KEY` is set by default; bearer auth on every route (no token configured = all refused); `routeAgentRequest` is not used so agents are unreachable except through authed routes; `onContainerLost:"fail"` (no silent re-run); `maxTurns` passed to the CLI; Anthropic-side spend limit / credit balance is the only hard dollar cap. Advisory only: token/cost figures, the smoke-test budget.

## ADR-6 File boundary
R2 (`MIRA_FILES`, Worker-side only) holds originals (`inputs/`) and retrieved artifacts (`runs/<id>/artifacts|intermediate/`). The DO copies inputs into `/workspace/runs/<id>/input` (read-only), the agent works in `work/`, writes deliverables to `output/`. After the operation settles the DO **lists the real filesystem** (`find`), copies each file out, stores it in R2, re-reads it, and compares size and SHA-256; DOCX/XLSX/PDF get a magic-bytes check. Success = at least one verified deliverable; the agent's text is never consulted. Collection happens right after the run (container kept up 30 min) because edits after the last snapshot can be lost. Credentials never enter the container (model key only via `ContainerEgress`).

## Evidence log 2026-11-27 (setup milestone)
See `docs/development.md` for the verification matrix. Nothing in this milestone is Cloudflare-runtime-verified or paid-model-verified.

## Echo runtime evidence 2026-11-27 (Cloudflare runtime verified; NO model, NO paid execution)
Private dev deploy `mira-dev` (account ad95030a..., R2 `mira-files-dev`), `MIRA_RUNTIME=echo`, `MIRA_PAID_EXECUTION=false`, instance `standard-3` (2 vCPU / 8 GiB / 16 GB). Synthetic Korean DOCX (8,206 B). Artifacts: `runs/cloudflare-echo-2026-11-27/` (git-ignored).
- **Toolchain in container (probe)**: node 24.22.1, LibreOffice 25.2.3.2, Poppler 25.03, python-docx/PyMuPDF/openpyxl/lxml/Pillow/pdfplumber import OK, npm `docx` OK, `~/.claude/skills/{docx,pdf,xlsx}`, Korean fonts (NanumSquareRound, Noto CJK), agent user uid 10001. **Claude Code CLI**: the echo adapter does not install it, so a separate fixed echo-only check (`POST /api/echo/<id>/clicheck`, no model call) ran `npm install -g @anthropic-ai/claude-code@2.1.289` (11.8 s, exit 0; npm warns that the postinstall script was skipped) then `claude --version` as the agent user: `/usr/local/bin/claude`, `2.1.289 (Claude Code)`. Executable verified; the real `claudeCode()` setup path, skill discovery by the CLI and any model interaction are not.
- **Timings (single samples, ms precision where noted)**: new DO cold, submit -> staged: **70.3 s** (run A), **66.2 s** (run B, different DO). Setup steps from the in-container log: apt+LibreOffice+fonts 34 s, pip 14 s, npm docx 2 s (remainder: container start, base steps, daemon install, snapshot). Staging 0.2-0.3 s. Fixed script (python-docx edit + soffice PDF + pdftoppm PNG): 1.5-1.7 s cold LibreOffice profile, 0.77 s warm. Probe 1.3 s. Collect (3 files + 1 intermediate, R2 write+re-read+hash): 3.0 s. Total submit -> collected 72-76 s. Original input SHA-256 identical before/after in the container.
- **Reuse**: (a) new DO cold 66-70 s; (b) same DO, container up: no setup, script 0.77 s; (c) same DO after `harness.stop()` (stop 11.4 s incl. workspace snapshot): wake -> operation done **~1.0 s**, input and the 3 output files restored byte-for-byte listing from the workspace snapshot; (d) a different DO re-ran the full 66 s install. Conclusion: the toolchain IS reinstalled for every new run under per-run-DO; it costs ~65 s, not the 10-20 min assumed in ADR-4.
- **Artifact collection**: run B was never polled until t=247 s; it had already collected at t=72 s (collectedAt precedes the first poll), and artifacts were then downloadable via the authed route with matching SHA-256. So a short run does not depend on client polling. NOT verified: a run longer than the Worker/DO `waitUntil` budget (echo settles instantly), and loss of the container before collection (code path only: sets `collectError`; no alarm-based collection exists). Collected artifacts in R2 persist (no lifecycle rule); files only in the container survive a native stop via the workspace snapshot but are not durable delivery.
- **Document validity**: DOCX opened read-only in desktop Word (COM) - 1 page, 1 table, Korean text and the edit read back; Word exported its own PDF. PDF has an extractable Korean text layer; PNG viewed: Hangul renders, no tofu. LibreOffice substituted Noto Sans CJK SC / DejaVu for the document's fonts (no Malgun/Batang), so layout can differ from Word. The python-docx `add_row()` row has different borders from the table style (cosmetic, from the test script).
- **Not measured**: snapshot size (not exposed to us; Cloudflare says snapshots are free during beta, pricing at GA), dashboard billing, the tail log (captured no parsable events).
- **Reuse recommendation (not implemented)**: keep one DO per run now; 66 s of a run that will take minutes of model time is acceptable and keeps container-level isolation. If it must shrink: (1) one long-lived DocumentAgent per study with a harness session and per-run `/workspace/runs/<id>` (native, restore ~1 s, weaker isolation); (2) custom prebuilt image (`image.kind:"custom"`) needs a local Docker build/push, not available; (3) sharing one setup snapshot across DOs has no public API (the snapshot id lives in each DO's own storage key), so it would mean reaching into harness internals - not recommended.

## AI Gateway integration + Gate 1 pre-flight 2026-11-27 (non-billable checks only; no model tokens generated)
- Primary model path = AI Gateway BYOK through `claudeCode({ baseUrl, headers })` (see `docs/development.md`). `ANTHROPIC_API_KEY` is the fallback only when no gateway is configured. `agents@0.34.1` source read: `route()` sets `x-api-key` only if `apiKey` is given, then spreads `headers`; `forwardEgress` deletes the strip list (`authorization`, `x-api-key`, `cf-aig-authorization`) from the container's request before setting route headers. Not exercised under the real harness yet. Project/Judge agents are not routed through the gateway in this milestone.
- Gateway probes with Anthropic's free `count_tokens` endpoint (statically no generation): gateway is **authenticated** (401/2009 without token); token accepted; the stored `default` Anthropic key is reached; an unknown alias returns 400/2040 ("Configured aliases: 'default'"), i.e. no silent fallback for a named alias; responses carry `cf-aig-log-id`/`cf-aig-request-id` (the harness does not surface them to Mira, so per-request IDs must be read from gateway logs, filtered by `run_id` metadata).
- **BLOCKER (2026-11-27): Anthropic answers 400 "Your credit balance is too low to access the Anthropic API" for the key stored in the gateway.** A paid Gate 1 run would fail; no run was attempted.
- **Not verified / not controllable from here:** `byok_only` state (the "no alias" Unified Billing fallback path was not tested because the stored default exists), any spend limit (none confirmed; the dashboard/API permission is missing), gateway log payload setting, `cf-aig-max-attempts: 1` semantics (docs unclear), whether `cf-aig-collect-log-payload` is honoured on this gateway. Spend limits are best-effort and eventually consistent; they are not a hard cap. The only hard dollar cap is the Anthropic credit balance itself.

## ADR-7 Product direction (owner, 2026-11-27)
Mira is a clinical-research agent platform, not a fixed pipeline. Priorities: output quality, practical speed, sustainable cost, demonstrable advantage over direct ChatGPT/Claude, CRA workflow specialization; existing implementation choices yield to these. Specialization lives in Skills and scoped context, not hardcoded clinical logic. Think need not sit in front of explicit document tasks. Details and roadmap: `docs/architecture.md` "Direction". Nothing in ADR-7 authorizes building RAG, caches, Judge or project management now; synthetic data only.
Verified pricing (platform pricing page, 2026-11-27): claude-sonnet-5-5 $2/MTok input, $10 output, $2.50 cache write (5m), $4 (1h), $0.10 cache read; no long-context surcharge.

## Gate 1 results 2026-11-27 (paid model verified; ONE run, no retry; synthetic data)
Config: mira-dev, real `claudeCode()` in ContainerHarness (standard-3), AI Gateway BYOK (no provider key in the Worker), `claude-sonnet-5-5`, `MIRA_MAX_TURNS=20`, gateway headers per `src/runtime/gateway.ts`, `CLAUDE_CODE_MAX_RETRIES=0`. Task Skill `document-edit-smoke` (generic method, no script). Run `faab0a97-a2fc-49ab-b8d9-d93a2728d808`; artifacts, run record and the raw Claude Code session log are in `runs/cloudflare-echo-2026-11-27/gate1/` (git-ignored). Afterwards `mira-dev` was redeployed with `echo` / `false` / 60 and the container stopped (0 running).
- **Result**: 3 deliverables collected and retrieved (docx 8,249 B, pdf 37,080 B, png 17,723 B), hashes match R2; original input hash unchanged. All three requested edits are correct (title + " (수정본)", 비고 "시험" -> "시험 완료", new row "검토일"/"2032-01-02"). Package diff vs original: only `word/document.xml` differs; the other 4 rows are byte-skeleton identical and the new row has the same formatting skeleton as the copied row. Opens in desktop Word (COM, read-only): 1 page, 5 rows, correct Korean. Rendered PNG viewed: Korean renders, new row matches. Better than the echo script's `add_row()` result.
- **Timings** (single sample): submit -> staged 132 s (container start, base steps, apt/pip/npm, Claude Code install, daemon, snapshot; consistent with the echo 66-70 s plus the CLI install); agent first tool call at ~131 s; agent work ~15 s (5 model messages, 5 tool calls: 4 Bash, 1 Read); settled 148 s; collected 154 s (probe 2.6 s, collect 2.3 s, staging 0.2 s). Total end-to-end 154 s. Container init is ~86% of wall time. Not separately observable: Claude Code process start, model latency per call, soffice/pdftoppm time (one combined Bash call).
- **Usage and cost**: 5 model messages; input 10, output 1,771, cache read 126,869, cache creation 38,183 tokens (cache share of input-side tokens 76.9%; first call alone created 29,445 = Claude Code's system prompt/tools/Skill listing). CLI-reported cost $0.1386 (harness usage event). Recomputed from the session log at verified prices ($2/$10/$2.50 write/$0.10 read per MTok): $0.126 at the 5-minute write rate, $0.183 at the 1-hour rate; the CLI figure sits between them. Largest cost component: cache creation (~$0.095). Missed the <$0.10 target, far under the $1 maximum. Gateway-side cost and `cf-aig-log-id` values are not observable from Mira (the harness does not surface response headers); read them in the gateway log by `run_id` metadata.
- **Skills**: installed: docx, pdf, xlsx (user skills) and `document-edit-smoke` (project skill in `/workspace/.claude/skills`). **Used: only `document-edit-smoke`**, found by the agent via `find` and read with `cat` after the prompt named it; the native Skill tool was not called. **The docx/pdf/xlsx Skills were NOT consulted**: the agent edited `word/document.xml` directly with its own Python (zipfile + string replace) and rendered with soffice/pdftoppm. Skill discovery by Claude Code's own mechanism (automatic listing) is therefore still not demonstrated; the Skill-use evidence is that the agent followed the task Skill's method.
- **Image inspection**: the agent opened the rendered PNG with `Read`; the tool result contained an image block, and its reply describes the page correctly. Verified.
- **Mechanics verified**: stage-while-running (inputs and Skill written after the prompt reached the daemon; the agent waited on `.staged`), gateway BYOK path with stored key, no Unified Billing, usage events, session-log capture, artifact collection from the real filesystem. **Defects**: `usage.sessionLog` reported "no usage found in 0 session file(s)" (the parser's home-directory glob misses the session home; the new trace reader found the log under `/home`), and `runningObservedAt` was not recorded (the agent finished before the 2 s poll saw it). Unverified: gateway `byok_only`, a spend limit (none confirmed; credit balance is the only hard cap), whether `cf-aig-max-attempts: 1` means no retry, payload-logging suppression.
- **S01 readiness**: the runtime path works end to end at small scale. Before S01 (separate authorization): confirm the gateway spend limit and "Require provider credentials" in the dashboard; expect cost to be dominated by the 14 source files' tokens, so set a lower turn cap and credit ceiling and decide whether the docx Skill should be required for the template task. Unverified at that scale: quality against the Claude product baseline, multi-file reading, large-document rendering, longer runs and background-task limits.

## Gate 2 results 2026-11-27: COMET S01, one paid run (paid model verified; draft quality = first pass only)
Config: mira-dev, native `claudeCode()` via AI Gateway BYOK, claude-sonnet-5-5, `MIRA_MAX_TURNS=30`, task Skill `protocol-deviation-report` (generic; directs the agent to read the docx Skill and use the pdf Skill for PDFs), verbatim S01 instruction block (from `Mira_S01_Task_Instructions.md`, facilitator notes excluded), the exact 14 E1 files (manifest SHA-256 verified against the run record and the zip), D11 labelled as the template. Baseline answer, QC report and evaluation specs not exposed. Run `a8179e04-3d7f-4b2f-932f-b6d8100fcff7`; artifacts, record, raw session log, trace and `evaluation-notes.md` are in `runs/gate2-s01/` (git-ignored). Afterwards `mira-dev` was redeployed `echo`/`false`/60 and the container stopped (0 running).
- **Outputs (all retrieved, hashes match R2)**: `pd_report_draft.docx` (40,039 B), `source_review.xlsx` (7,862 B), `cra_followups.md` (2,637 B). The DOCX opens in desktop Word (3 pages, 17 content controls all filled, 6 tables). Only `word/document.xml` differs from the blank template.
- **Quality (first pass, vs sources only)**: all 17 fields, version applicability (v1.0), Site vs CRA awareness date, deadline 2032-06-22 17:00 with arithmetic, plan-vs-actual, held cause, blank signature/IRB fields and the "not submittable" state are correct. Defects: field 13 wording "개별보고함" can read as already reported (D20 only records the decision); an added "REVIEW DRAFT" banner modifies the institutional form; Word renders a nearly empty page 2 that the agent's LibreOffice check (2 pages) could not show. See `runs/gate2-s01/evaluation-notes.md`. Not an independent review, not compared with the Claude baseline; no equivalence or superiority claim.
- **Timing (single sample)**: total 214 s. Init (container, base steps, apt/pip/npm, Claude Code install, snapshot) ~118-123 s = ~56%; staging 14 files 2.7 s; agent 89 s (first to last model message in the session log) = ~41%, of which tool execution only ~8 s and the rest model generation; settle to collected 4.9 s (probe 1.3 s, collect 3.0 s). 12 model messages, 12 tool calls (10 Bash, 2 Read of rendered JPEGs, both returned images).
- **Usage and cost**: input 24, output 11,216, cache read 530,144, cache creation 63,420 tokens. CLI-reported cost $0.3768; recomputed at verified prices $0.324 (5-minute cache writes) to $0.419 (1-hour writes). Under the $0.50 target and the $1 maximum. Watchdog peak estimate $0.385 (never triggered). Recomputed $0.324 breaks down as cache creation $0.159 (the first call alone, Claude Code system prompt/tools/Skill listing, 29,505 tokens = $0.074, plus about $0.032 to re-read it over 11 turns), output $0.112, cache reads $0.053. Source reading was small (all 14 files about 13k tokens of tool results). Not reconcilable with gateway/provider usage: no gateway log access. Cache reads are 89% of input-side tokens.
- **Skills actually used**: task Skill `protocol-deviation-report` (read via `cat`) and the docx Skill (`cat SKILL.md | head -150`; the agent then edited `word/document.xml` directly with its own Python). The pdf and xlsx Skills were not consulted (PDFs via `pdftotext`, review table via openpyxl). The native Skill tool was again not called.
- **Spending controls**: the gateway spend limit and "Require provider credentials" could not be verified (no management permission; the wrangler login now returns 401 for gateway APIs). Protection actually used: 30-turn cap, the Anthropic credit balance (the only hard cap), and a client-side watchdog (poll 10 s, abort at an estimated $1.00 using the conservative 1-hour write rate). Not an enforceable cap.
- **Fixed in prep**: session-log usage reader (logs live under `/home/agent/.harness/sessions/*/.claude/projects/`), staging poll 500 ms, exact timings from the session log instead of polling, `GET /api/tasks/<id>/usage`.
- **Bottlenecks**: latency = container init 56%, then model output generation; cost = fixed Claude Code context ~30%, output ~35%, source reading small. The E1 set (~13k tokens) is too small to show any benefit from retrieval or extraction caches; test those on a larger mixed collection (roadmap phase 3).
- **Recommendation**: next = a prebuilt versioned image (largest latency item, run isolation unchanged), then measure a Judge pass on this same S01 output; do not build RAG yet. Independent comparison of the three artifacts with the Claude product result is the owner's/human reviewer's step.

## ADR-8 Runtime and Skills optimization 2026-11-27 (non-LLM measurements; no paid run; baseline tag `gate2-baseline` = 71a0138, Gate 2 artifacts re-hashed unchanged)
**Prebuilt environment.** (a) *Official route, not provisioned*: `containerAgent({ image })` (`image.kind: "custom"`) with a Dockerfile whose entrypoint runs `serveFromEnv(cliAdapter(claudeCodeCli))` from `agents/harness/container/runtime`, pinned to the same `agents` version, plus our own egress routes (the preset's `route()` is not exported). wrangler's `containers[].image` takes a Dockerfile path (built with a local Docker) or an image URI in the Cloudflare registry (pushing needs Docker too). **Prerequisite to report: a running Docker daemon (Docker Desktop is installed but not on PATH / stopped here) or a CI build with a registry token; plus registry storage cost; not installed or started.** (b) *Implemented as an experiment, default OFF (`MIRA_SEED_SETUP=true`)*: the harness stores its setup-snapshot record (`container-harness:snapshot`: key = hash of image + setup steps + daemon, snapshot id, usedAt) in each object's own storage. A fixed "template" DO (`template-setup`, always the echo adapter: no model, no credentials, never staged with run data) runs setup once; each fresh run DO copies only that record before its first prompt. Relies on a harness-internal storage key (agents@0.34.1) and on platform snapshots being restorable from another object: **verified** (below). Never copied: the workspace snapshot.
**Measured (echo, Claude-equivalent image incl. Claude Code install; single samples unless stated):**
| Case | submit -> staged | submit -> collected |
|---|---|---|
| Cold, fresh DO, before (this session) | 98.6 s | 104.5 s |
| Cold control after adding pandoc/qpdf/pdf2image/task Skills (flag on, no template) | 171.7 s (apt 76, pip 32, npm 5) | 182.0 s |
| Earlier cold echo (no CLI install) / paid Gate 1 / Gate 2 | 66, 70 s / 132 s / 123 s | - |
| Template build (once, includes stop) | 89.4 s | - |
| **Seeded fresh DO #1 / #2** | **2.1 s / 14.3 s** | 9.8 s / 25.8 s |
| Wake after platform stop (setup snapshot) | ~1.0 s | - |
Cold init therefore ranges 66-172 s (apt alone 34-76 s: platform variance), seeded 2-14 s (target <15 s met in 2 of 2 samples; the second is borderline). The seeded container shows the template's setup log and pandoc/qpdf, i.e. it restored the snapshot rather than re-running setup.
**Failure mode (important):** a seeded record whose snapshot cannot start fails the first run fast (`unanswered/container_unavailable`, ~16 s); the harness only skips a bad snapshot after 2 failures *per object*, and new runs get new objects, so one bad template would fail every run. Guards implemented: a failed seeded start invalidates the template record (new runs fall back to full setup; verified with a deliberately corrupted record: the failing run was lost, the next run fell back cold and succeeded); the template is not used when older than 7 days (platform snapshots expire 30 days after last restore); no automatic retry. Operating rule before a paid run: build/check the template with a free seeded echo run. Snapshot size and pricing are not exposed (free during beta). A platform-initiated stop without the harness's workspace snapshot loses staged files (observed once): collect artifacts before any idle period.
**Skills.** Pinned upstream = HEAD of anthropics/skills (e4bb5d9, 2026-11-16); vendored docx/pdf/xlsx are byte-identical to upstream at the pin; LICENSE (Apache-2.0) present; pptx exists upstream, not vendored until needed. Diagnostic (agent user, `~/.claude/skills`, owner uid 10001, mode 755): all three SKILL.md have name + description; scripts lack exec bits but are invoked as `python script.py`; **gaps found and fixed**: `pandoc` and `qpdf` absent (referenced by SKILL.md; the Gate 2 agent called pandoc), `pdf2image` missing (breaks `convert_pdf_to_images.py`). After the fix every helper runs (`validate.py` passes on an edited DOCX vs its original, `recalc.py`, pdf converter). **Native discovery verified without a model**: a stub server capturing the real CLI's request shows the Skill tool present and docx/pdf/xlsx plus both task Skills listed with full descriptions. Task Skills are now baked into the snapshot (user level) instead of being written per run after the CLI started, so they are listed at startup (Gate 1/2 agents had to `find` them; whether the CLI hot-reloads late-added Skills was not tested). Editing a task Skill changes the setup key (versioning) and requires a template rebuild. Whether the agent *invokes* Skills via the Skill tool or just reads SKILL.md is model behaviour: the prompt now says to invoke the docx/pdf Skills with the Skill tool; effect unmeasured (needs a paid run).
**Fixed context (measured with `count_tokens`, free, on requests captured by the stub):** tools 23,199 tokens (21 tool definitions, 63 KB), system prompt 2,162, user message 222; Gate 2's first call created 29,505 cache tokens (the remainder ~3.9k is the Skill-listing message). 16 of the 21 tools are orchestration tools a document run does not use (DesignSync, Monitor, SendMessage, Workflow, ScheduleWakeup, Enter/ExitWorktree, Cron*, ReportFindings, PushNotification, NotebookEdit, ListAgents, TaskStop, Agent). Opt-in `MIRA_TOOL_PROFILE=lean` disallows them: tools 3,289 tokens, total 5,655 (-19.9k). Estimated saving at Gate 2's shape: ~$0.05 cache creation + ~$0.02 re-reads over 11 turns = ~$0.07 of $0.377 (~19%). **Default unchanged**: removing tools cannot be shown to preserve quality without a paid run; it is not a hard-cost control. Cost components stay reported separately (uncached input, cache creation, cache reads, output).
**Word vs LibreOffice layout (copies only).** The D11 template declares only 맑은 고딕 (Malgun Gothic). In Word: blank template = 2 pages (sections 1-3 on page 1, hard page break, 4-6 on page 2); the Gate 2 draft = 3 pages because the longer filled text pushes section 3 onto page 2, then the page break leaves it nearly empty. In the container, `fc-match` maps Malgun Gothic (and Batang, Calibri, Arial) to DejaVu Sans with CJK glyphs from Noto Sans CJK HK; LibreOffice renders the draft in 2 pages (35 lines on page 1). A fontconfig alias to Noto Sans CJK KR still gives 2 pages (29 lines). So font substitution changes pagination but no available font reproduces Word's; LibreOffice cannot be used to claim Word layout fidelity, and Word-layout verification stays a host/human step. Process fix: forms have fixed page capacity, so fields must be concise and long evidence goes in the review table (now in `RUN_CONVENTIONS`).
**General document-quality rules (now in `RUN_CONVENTIONS`, not S01-specific):** keep decision / plan / completed action / verified outcome distinct and never word a field stronger than its source; preserve template structure, no banners, headers or sections added to institutional forms; review status and submission readiness live in review deliverables unless the template has a field; leave signature, seal, date and institution-only fields; render and inspect every page; validate the real format; do not claim Word fidelity from LibreOffice. The S01 "REVIEW DRAFT" banner came from an instruction in the task Skill itself; that line is removed.
**Gateway spending controls (unchanged, still unverified):** no permission here to read or set a gateway spend limit or "Require provider credentials"; spend limits are best-effort and eventually consistent; the turn cap and the client-side watchdog are not hard dollar caps; the only hard cap is the Anthropic credit balance.
**Next milestones (recorded, not started):** (1) an independent Judge Agent experiment on the unchanged Gate 2 S01 draft (original sources only, separate session, at most one revision; measure corrected / remaining / newly introduced errors, added latency and cost); (2) a lightweight Document Studio UI so the owner can submit synthetic documents, configure a task, watch execution, fetch artifacts and request revisions (no project-management application). Retrieval/RAG, persistent extraction and analysis caches stay deferred: the E1 set (~13k tokens) cannot show retrieval benefit.
**Smallest next step to show improved document quality (needs separate paid authorization):** one S01 re-run on the same 14 files with the optimized environment (seeded start, baked Skills, new conventions, optionally `MIRA_TOOL_PROFILE=lean`), compared field by field with the preserved Gate 2 draft: banner gone, field 13 worded as a decision, page layout checked in Word, Skill tool usage observed, cost vs $0.3768.

## ADR-9 Template-snapshot fixes and S01 regression 2026-11-27
**Review findings accepted and fixed (targeted; commit 6bdac74).** (1) Rebuild after invalidation/expiry: `templateBuild` and invalidation now drop BOTH the setup record and the workspace record (the harness prefers the workspace snapshot on start and would skip setup), and a build that yields no record or marker throws. (2) A single failed seeded start no longer drops the template: failures are counted in the template object, it is dropped at 2, reset on a verified restore. (3) The paid route accepts only the task contract (`task, instructions, inputs, asOf, review`); `seedBogus`, `simulateOutput` and any unknown key return 400 with no run created; `start()` also refuses them; the test client sends `seedBogus` only with an explicit `--seed-bogus` flag on echo runs and no longer reads an environment variable. (4) `seeded` now means "attempted"; the run record's `restoration` says what happened, from a setup marker (`/opt/mira-setup-id`, a fresh uuid written by the last setup step): `restored-from-template`, `cold-setup`, `not-seeded` or `unknown` (also when the container is gone). (5) Concurrent `build` calls share one build (second call returns `joined: true`). (6) Skills comment corrected; unknown diagnostic kinds rejected (400).
**Non-LLM verification (echo, all passed):** initial build with a leftover workspace record 91.7 s; two concurrent builds = one build, same marker; 3 concurrent seeded runs staged in 1.6 / 2.2 / 1.6 s, all `restored-from-template`, 3 distinct hostnames; corrupted snapshot: failure 1 kept the template (failures=1), failure 2 dropped both records; the cold fallback run succeeded (staged 136.7 s, `not-seeded`) while a rebuild after invalidation succeeded in parallel (88.7 s, new marker) and the next seeded run restored with the NEW marker (staged 2.4 s); expiry: an 8-day-old record was refused (`stale-template`, cold run 71.6 s), rebuilt (121 s, new marker) and then restored in 2.1 s. Setup-key compatibility: restoration verified for the echo image; the Claude path uses the same `claudeCode()` image function, whose steps do not depend on credentials or model options, and the paid run below verified it for the real runtime. Isolation (names and paths only): each seeded container holds only its own run directory, no session logs, no credential-shaped strings in files, no credential variables beyond the per-container harness token and platform placement IDs in the daemon's environment; the template container at build time held no run data. Fault-injection options on the paid route: 400 for `seedBogus`, `simulateOutput` and an unknown option.
**S01 regression (one paid run, no retry; `runs/s01-regression/`, Gate 2 baseline hashes unchanged).** Same 14 files and verbatim instruction as Gate 2; seeded start, lean tool profile, baked task Skills, new conventions, 30-turn cap, $1.00 watchdog (peak estimate $0.308, not triggered). Afterwards `mira-dev` was redeployed `echo`/`false`/60 and 0 containers run.
| | Gate 2 baseline | Regression |
|---|---|---|
| End to end | 214 s | **111.6 s** |
| Init (submit -> staged) | 122.7 s | **4.3 s** (`restored-from-template`) |
| Agent span (session log) | 88.8 s | 100.6 s |
| Model messages / tool calls | 12 / 12 | 15 / 21 (13 Bash, 6 Read, 2 Skill) |
| First call cache creation | 29,505 | **9,408** |
| Output tokens | 11,216 | 12,331 |
| Cache read / creation (total) | 530,144 / 63,420 | 377,576 / 41,371 |
| Cost (CLI) | $0.3768 | **$0.3023** (-20%) |
| Cost recomputed (5-min .. 1-hour writes) | $0.324 .. $0.419 | $0.265 .. $0.327 |
Skills: **the native Skill tool was invoked for the first time** (task Skill and docx), the docx Skill's `validate.py` was run on the output, and rendered pages were read as images (6 reads). The pdf and xlsx Skills were not used (not needed). The lean profile did not impair editing, rendering, validation or Skill use. The saving is smaller than the ~$0.07 predicted because the agent did more work (more messages, validation, more renders).
Quality (first pass, `runs/s01-regression/evaluation-notes.md`): all three Gate 2 defects fixed (field 13 is a decision, no banner, 2 pages in Word like the blank template); facts correct. Differences for a human reviewer: the follow-up list dropped the missing "institution first-implementation confirmation" item and the P007 identity question; deliverables are DOCX rather than XLSX/MD. Not an independent review; no equivalence or superiority claim.
**Status of initialization optimization: resolved for the experiment** (seeded start 2-14 s across 10 samples vs 66-172 s cold), still an unofficial mechanism relying on harness-internal storage keys at `agents@0.34.1`, default OFF, enabled for this run only with a verified template. The official custom-image route needs Docker (unchanged prerequisite). Gateway spend controls remain unverified; the watchdog and turn cap are not hard dollar caps.
**Stop S01-specific optimization here.** Next: Judge Agent experiment on the unchanged Gate 2 draft (and optionally the regression draft), then the lightweight Document Studio UI.

## ADR-10 Judge Agent and Document Studio 2026-11-27 (all verification non-LLM; no paid execution)
**Owner decisions (asked before planning):** scoped Studio token (separate from the admin token); token delivered as a git-ignored local file; paid mode only through owner-run npm scripts plus an in-Studio confirmation, no Studio toggle; server-side spending guard; Judge = claude-sonnet-5-5 (configurable by `MIRA_JUDGE_MODEL`), lean tools, fresh session; revision owner-triggered with free deterministic verification, automatic cycle prepared but off; hidden QC material only after the Judge run, for scoring; automatic PDF previews; $2.00 case / $1.00 run / $0.25 minimum; Korean UI; permanent synthetic-data banner and per-batch acknowledgement; no deletion in the Studio.
**Judge architecture.** Think (`ProjectAgent`) has no container, no file tools and runs a small Workers AI model: it cannot inspect DOCX structure or rendered pages. The Judge is therefore a separate `DocumentAgent` run (object name `judge-<uuid>`, role read from the name because the agent is built before storage is readable): fresh container, `JUDGE_CONVENTIONS` (structure and safety rules only; the writer's quality rules were derived from earlier findings and would hint a blind review), the generic `document-review` Skill, lean tools, its own model. It receives: the original task instructions verbatim, the authorized sources, the blank template (role-labelled) and the generated artifacts ("artifact under review"). It never receives the writer's reasoning or trace, earlier findings, evaluation material, or deterministic-check results. Findings schema: id, category (evidence_correction / human_confirmation / missing_evidence / unresolved_contradiction / format_defect / submission_blocker), severity, confidence, artifact, location, claim, problem, evidence (file, location, quote), recommendation; plus `verifiedOk` and `notChecked` (Word pagination is never observable from LibreOffice). Residual contamination channel: all task Skills are baked into every container, so the Judge is instructed to use only `document-review` and the document Skills, and `npm run judge:contamination` fails a run whose session log shows any other task Skill used or read (record such a run as contaminated). Known limitation: the writer's `protocol-deviation-report` Skill and `RUN_CONVENTIONS` contain rules derived from Gate 2 defects; they are not given to the Judge, and the writer-side regression is a separate experiment.
**Workflow.** Writer -> (owner clicks) Judge -> findings frozen and visible -> owner selects findings to apply / reject, adds notes or evidence -> revision = a NEW isolated run (`rev-<uuid>`) given sources, template, the previous artifacts and `selected-findings.json`; only `evidence_correction` findings are applied (when the sources support them); human-confirmation items stay open and visible; every version, the Judge's findings and revision notes are kept separately with lineage. After any run with a template, the free verification step reports validator, package, content-control and outside-text checks (hard vs soft); it does NOT establish semantic correctness. The automatic single-cycle workflow is not wired (flag off by construction); a cumulative case budget covers Writer, Judge and Revision.
**Spending protection (estimates, not hard caps).** `CaseLedger` (SQLite Durable Object, one per case) serializes reservations (3 concurrent starts for a $2.00 case with $1.00 runs: exactly 2 succeed); settlement uses max(session-log estimate at 1-hour cache-write prices, CLI cost); failed, aborted and lost runs count; unreadable usage on a started run counts the whole reservation and blocks paid starts until an operator reconciles it; a `BudgetGuard` Lifecycle capability with its own durable job (never the harness alarm) checks usage every 15 s independently of browsers, re-enters staging/collection after an eviction, aborts at the per-run limit, and fails closed 90 s after staging if usage is unreadable; a model without a known price refuses paid starts. Simulated-usage tests: 15/15 (`/api/admin/selftest`). **Unverified: aborting a live CLI process in flight** (echo settles instantly; the decision function and the abort call are unit-level only) and gateway-side spend limits.
**Studio security.** Two disjoint token checks (constant-time); page and script are public static files under a strict CSP (`script-src 'self'`, no inline script or style, no external origin); all dynamic content via text nodes; PDFs/images from blob URLs; no token in any served file; access is record-based (a run or artifact is reachable only through its case's records); uploads are streamed (hash while storing, no whole-file buffering), object first then record, cleaned up if refused; the acknowledgement is checked server-side; the paid gate, budgets and runtime configuration have no browser-reachable setter; fault-injection fields in a Studio request are ignored (the server decides simulation); `/api/studio/*` with the admin token, and every admin/diagnostic/echo/template route with the Studio token, return 401 (25/25).
**Verification results.** Studio authorization matrix 25/25; simulated ledger/guard 15/15; end-to-end Studio flow in echo (case, acknowledgement, uploads, writer, Judge with simulated findings, revision with lineage, previews, isolation between cases, history) 29/29 both seeded and on the default cold path; UI exercised in a real Chrome against a mocked API (no real token entered): login, environment card, case page, run history with polling, findings with injected `<img onerror>`/`<script>` text rendered inert, PDF preview under the CSP, paid-confirmation panel (first request unconfirmed, only the explicit confirm sends `confirmPaid`), no console errors observed. Preview latency is reported separately (about 2 s per DOCX in echo). A first restore of a freshly built template snapshot was slow once (131 s) although it was a verified restore; later restores took 2-9 s.
**Remaining limitations.** Real Judge/revision quality is unmeasured (needs the paid evaluation below); abort-in-flight and gateway limits unverified; verification covers structure, not meaning; Word pagination only by a human in Word; deterministic checks assume DOCX templates (XLSX/PDF templates are not verified); the Studio has one shared token, no per-user identity, no deletion, no search; seeding stays an unofficial, default-off optimization; a new Durable Object class (`CaseLedger`, migration v2) was added, with no other new resource.
**Proposed single paid Judge evaluation (needs separate owner authorization).** Run the Judge once on the prepared protected blind case (the original Gate 2 S01 artifacts), `npm run mode:live -- --confirm`, claude-sonnet-5-5, lean tools, 30-turn cap, per-run limit $1.00, no automatic revision. Expected model cost about $0.30-0.60 (the writer cost $0.38; the Judge reads the same sources plus three artifacts and renders pages), well inside the $2.00 case budget minus the imported $0.3768; latency about 2-4 minutes with a cold start or seconds more with seeding. Acceptance: (1) `findings.json` and `findings.md` retrieved; (2) the Judge session log shows no writer-Skill read or invocation (`npm run judge:contamination` passes; otherwise the run is recorded as contaminated); (3) findings frozen and SHA-256-hashed before any evaluation material is opened; (4) every finding scored against the sources and, afterwards, the hidden QC material (correct, missed, false positive, ambiguous, unsupported correction), recording severity, evidence accuracy and actionability, with Word-pagination defects scored "not observable"; (5) incremental cost and latency recorded separately from the writer's; (6) `npm run mode:echo` restores the safe configuration and the container is stopped. A revision run is a separate, later decision after reading the findings.
Process notes from this milestone: (1) the case-purge protection flag was added after two baseline-style cases had already been imported, so my own test purged one of them (a disposable dry-run copy); the baseline run's records and objects were never in scope of a purge, the flag is now set on every import (including re-imports), and the real blind case was re-marked protected and verified refused (409). (2) A browser test with a throwaway Studio token was blocked as sensitive-information exposure; the UI was instead tested against a mocked API in real Chrome and the real API paths by the end-to-end script, so the real Studio token never passed through browser tooling. (3) The admin task route now accepts `judge-` and `rev-` run ids.

## ADR-11 First independent Judge evaluation 2026-11-27 (one paid run, authorized)
Pre-run corrections (no model): a judge container is built from `setupFor("judge")`, so the writer's task Skills are never installed (only `document-review` plus docx/pdf/xlsx); echo test confirms it (e2e 31/31). Purge now requires `protectedCase === false` (set at creation) and refuses imported baselines, unknown or legacy cases (selftest 16/16, auth 28/28). Note: a judge's setup key differs from the writer's, so snapshot seeding (off) would not apply to judges.
Result: one Judge run on the unchanged Gate 2 S01 artifacts; 7 findings, frozen and hashed before hidden material was opened; contamination check passed. Both observable known defects found (added banner; "개별보고함" wording), no fabrication or harmful recommendation, 9/9 evidence quotes verbatim, Word pagination correctly declared unobservable; weaknesses: 1 severity-inflated restatement (F-01), 2 ambiguous low-value items, no visual page inspection and no docx validator run. Cost $0.19 (CLI) / $0.23 (estimate), 148 s. Details: `runs/judge-eval/SCORING.md`. Sample size is one case with two known defects, so this is evidence of usefulness, not of reliability. Unverified still: abort of a live run, gateway spend limits.

## ADR-12 First owner-approved revision experiment 2026-11-27 (one paid run, authorized)
Owner selection: apply F-03 (remove the added REVIEW DRAFT paragraph) and F-04 (AL_PD_13 states a decision, not an action); reject F-01, F-05, F-07; keep F-02 and F-06 open. Narrow fix before the run: an owner-selected `format_defect` is now applied by the revision workflow (other categories stay "keep open"); e2e 31/31 afterwards.
Run `rev-33b67d2e-3bdc-482b-ae31-0d04195fbef2` (Sonnet 5.5, lean tools, $1.00 guard): CLI $0.163, estimate $0.188 (settled), 10 messages, out 5,019 tokens, cache read 194k, cache write 29.7k; init 78.6 s, agent 42.3 s, collect 3.8 s, previews 3.1 s, total 131 s. Case spend $0.7932 of $2.00.
Verification (no model): deterministic checks all passed (validate.py, same package parts, 17 content controls, text outside controls identical to the template, 4 empty signature/institution cells still empty). Diff original vs revised: DOCX = exactly two paragraph changes (banner removed; AL_PD_13 reworded), every other package part byte-identical; XLSX = one cell (B16) reworded to the same fact; cra_followups.md byte-identical (it contained no such wording). Word (COM): opens, 17 content controls, 0 tracked revisions, 3 pages; every page inspected.
Both selected defects corrected; no unintended modification found. The Word pagination defect REMAINS and shifted: before, page 2 held section 3 alone (nearly empty); now the section 3 heading and first row sit on page 1 and only the (longer) AL_PD_13 row sits on page 2 (nearly empty page, heading separated from its last row). Not fixed by design. The longer F-04 wording is a consequence of the owner-selected correction in a form with fixed page capacity.
Minor: revision-notes.md labels open items with the follow-up list's own F-numbers (a different numbering from the Judge's F-ids). Artifacts: `runs/rev-eval/` (REVISED.sha256, Word render PDF/PNGs). Originals and the Judge findings are unchanged and kept in the case.

## ADR-13 Foundation remediation after the independent review 2026-11-27 (no deploy, no paid call)
Accepted: the review's CONDITIONAL PASS (`docs/reviews/2026-11-27-document-agent-foundation-review.md`, unchanged). The review's findings were static; this work first REPRODUCED them against the real baseline classes (commit f6cad10 loaded under Node with stubbed Cloudflare modules) and then fixed the causes.
Reproduced on the baseline: F1 guard re-arms forever after a lost container; F2 an administrative paid start submits with no limit and no ledger; F3 a post-acceptance failure releases the reservation at $0 and the run's later spend is ignored (also: a failed `submit` leaves the run `staging` and unaccounted); F5 a mismatched Judge run, duplicate finding ids and an invalid category are all accepted for revision; F7 reconcile erases the spend of an active run with no reason and no record; zero budget silently falls back to positive defaults. Statically confirmed only: F4 (`collected` for aborted runs: the DO end path needs a container and R2), F6, F8 (no deadline code exists).
Decisions: (1) one explicit terminal marker `outcome`; every end path goes through one `#finish` that persists the ledger intent, then the outcome, then delivers (idempotent; undelivered intents are retried by the guard job, bounded) and the guard job ends only for a terminal, accounted run. (2) Execution outcome and artifact availability are separate; only `succeeded` feeds Judge and Revision; partial artifacts are kept and labelled. (3) A start failure releases the reservation only when the run's record proves nothing was accepted; otherwise it is kept, and an unreadable run is flagged `uncertain` (blocks further paid starts). A failure after `submit` is accounted as uncertain spend, not zero. (4) Settlement is idempotent: first report wins, a late report can only raise. (5) Paid execution needs a case reservation: `/api/tasks` refuses and the agent refuses. (6) The server validates lineage (Judge reviewed exactly this base, both succeeded), validates findings.json (schema, unique ids, categories) and namespaces Judge ids as `JF-nn`. (7) Operator reconciliation: admin-only route with mandatory reason and evidence, audit record, idempotent, refused for possibly active runs; `GET /api/admin/ledger/<case>` reads the audit. (8) Wall-clock deadline in the durable guard job (`MIRA_RUN_DEADLINE_MIN`, default 30) with a one-time container stop escalation; cancellation is never claimed to terminate an in-flight provider request. (9) `verify-docx.py` compares protected cells cell by cell (hard with content controls), treats header/footer changes as hard failures, and reports `na` where protected fields cannot be identified; the Studio shows failed / limited / structural_ok / not_performed. (10) A zero budget means no spending.
Not changed on purpose: no new Durable Object class, dependency or resource; CaseLedger remains the single accounting point; no general DOCX verification engine.
Verification: typecheck; `npm run check` (dry-run bundle); 29 unit tests; 16 shim scenarios on the fixed tree; the Worker selftest (20 checks) under the shim (and the same scenarios reproduce the defects on f6cad10); evidence hashes re-verified. NOT verified: any deployed Cloudflare behaviour (container end paths, harness abort/stop, R2), the end-to-end Studio flow in echo, live provider cancellation, gateway-side spend limits. These need a deploy of mira-dev, which this remediation was not authorized to do.
Remaining limitations: the DO-level end path (`#step` -> classify -> collect) is covered by pure-function tests and API-level gating tests, not by a run with a container; seeding stays off; a judge setup key differs from the writer's; per-run limits and the deadline are estimates and requests, not hard caps; the case list is capped at 200 (backlog).

## ADR-14 Remediation integration acceptance 2026-11-27 (one echo-only deploy of d0b0754, no paid call)
Deployed-runtime results: studio-auth 30/30, Worker selftest 26/26 (real DOs, real concurrent RPC), studio-e2e 35/35, integration script 32/35 (one defect, below). Concurrency: CaseLedger methods are load -> pure logic -> save without external I/O, so input gates keep them atomic; verified by real concurrent calls, not by the Node shim. New defect (pre-existing harness behaviour, bounded, not blocking): a container stopped during initialization leaves the run `staging` until the 20-minute stage deadline, then it ends `not_started` with the ledger settled at $0 and the guard ended. Not reproduced: a container lost while running, partial artifacts with deliverables, deadline expiry; live cancellation and gateway limits remain unverified. Details and commands: `docs/reviews/2026-11-27-integration-acceptance.md`.

## ADR-15 Clinical Utilities as a product capability 2026-11-27 (direction only; no implementation, no paid call, no data)
Decision: Clinical Utilities join Document, Project and Workflow Intelligence. Utilities are specifications (Skill + source requirements + output spec + checks + evaluation), not separate agents or pipelines; deterministic tools do calculation, lightweight models do extraction/classification with evidence, the Claude Code Document Agent does real document generation, Think routes natural-language requests to the same specifications, and shared Source Intelligence caches are reused. Direct invocation must work without Think. Safety: traceable sources, separated date roles (creation, registration, submission, approval, effective, site implementation), verbatim protocol criteria, missing/conflicting information exposed, screening is decision support. Priority order (owner): Document Timeline, Screening Checklist, Schedule of Assessments, Contact Directory, Study Quick Brief; each lands incrementally with a milestone and its own authorization. Research review finding: the existing CRA research (one real study inventory, bodies unread, plus SOP/template analysis) strongly grounds Document Timeline and the workflow utilities, but does NOT ground Screening Checklist or Schedule of Assessments (protocol content was never read) or contact/delegation fields; those need an experienced-CRA protocol-structure review before specification. Details: `docs/utilities.md`.

## ADR-16 Foundation closure and Phase 2 proposal 2026-11-27 (documentation only; no deploy, paid call, resource or data)
Accepted: ADR-14 results (commit 7d013d0); the Document Agent Foundation goes to targeted closure acceptance with seven recorded limitations (`docs/limitations.md`): delayed container-loss detection during initialization (deferred to a future runtime-improvement milestone; no deadline shortening or new heuristics without evidence), Word pagination, unverified live cancellation and gateway spend limits, init latency, limited verification for unsupported structures, single-tenant development authentication, limited clinical evaluation coverage. Accepted: ADR-15 and `docs/utilities.md`. `docs/architecture.md` was rewritten to match the deployed implementation (the old status table said the Document Agent was "not yet run in a container" and Judge "not built"; ADRs are unchanged history). Inspection result that shapes Phase 2: the Think Project Agent is a stub that has never run a model, but Think natively supports Agent Skills (`getSkills()`, same SKILL.md format), approval-gated idempotent `action()` tools and delegation. Proposal submitted for owner review: `docs/phase2-proposal.md` (three utilities: Document Timeline, Contact Directory, Schedule of Assessments gated on protocol research; Think v0 with Skill discovery and one approval-gated delegation action; new cases G1-G7 and a sealed held-out study; proportional Judge policy). Nothing in it is authorized until the owner decides D1-D7.

## ADR-17 Phase 2 approval and first increment 2026-11-27 (non-LLM; one echo-only deploy; no paid call)
Owner decisions: **D1** Think model starts as Workers AI `@cf/openai/gpt-oss-120b`, configurable independently of Writer/Judge/Revision (`MIRA_THINK_MODEL`), routing target $0.01-0.03 per request, $0.10 Think budget per case inside the $2.00 case budget, accounting for every model path, no unaccounted fallback, gpt-oss-20b later; Sonnet 5.5 stays for complex documents. **D2** order: Document Timeline, Contact Directory, Schedule of Assessments (Phase 2), then Screening Checklist, Study Quick Brief; Timeline is the first Think integration, Contact Directory the no-container path. **D3** one XLSX library, reusable exporter, no container for a plain spreadsheet. **D4** sealed held-out study commissioned by the owner through a separate session; the implementation agent never authors or sees its keys. **D5** public/synthetic protocol research, CRA questions prepared, no assumption of CRA availability, no block on Document Timeline, no confidential data. **D6** provisional envelopes: Think feasibility $0.50, Document Timeline $1.00, Contact Directory $0.50, Schedule of Assessments $1.00, complex-document evaluation $3.00, held-out evaluation $4.00 (total $10.00); planning limits, each paid experiment separately approved. **D7** one echo-only deploy when Step 2 is ready and local tests pass. Workers AI Markdown Conversion to be investigated, treated as derived text, no caches or RAG before a measured need.
Built (no model): clinical Skills (`clinical-core`, `document-timeline`) and a utility contract; deterministic Document Timeline core with conflict, missing, order and applicable-version logic (precision-aware: date vs time-of-day overlap is "cannot determine"); extraction validation (quote must occur in the source text and contain the date; file-name signals are clues only); reusable XLSX exporter (`write-excel-file` 4.1.1 chosen after comparing four candidates; license, Workers-compatible API, 72 KB minified / 20 KB gzip, verified in Excel); shared budget-controlled start function used by the Studio route (direct invocation, no Think, no container) and by Think; ledger roles `utility` ($0 deterministic, allowed even when paid budget is zero) and `think` (per-case role cap); Think v0 (Skills, read-only tools, one durable-pause approval-gated `startUtility`, 5-step cap, per-request reserve and settle, priced-model-only); Studio: utility catalog, direct-invocation card, run view with open questions, Think `ask`/approvals routes (refused while disabled); evaluation assets: 40-utterance development routing set, scorer and a harness (dry-run only).
Investigations: `docs/research/phase2-research.md`. Markdown conversion: PDF/DOCX/XLSX billing and Korean fidelity are not stated, page locations are not retained, so no spike was run and one is proposed under approval; gpt-oss-120b is a valid typed Think model id needing the `ai` binding, not yet configured. First paid experiment plan for approval: `docs/phase2-experiment-plan.md` (E1 Think routing, $0.50 envelope; E2 conversion spike; E3 extraction comparison). Limits: Think and live extraction are untested with models; the Document Timeline output in echo is a fixed synthetic fixture and says so.
Deployment record (D7): one echo-only deploy of `mira-dev` from commit 4135fbd (Worker version 628eb42c), `npm run mode:echo`, no wrangler change (no `ai` binding, no new resource), verified before and after: runtime echo, paid execution disabled, Think disabled. Deployed results: studio-auth 30/30; Worker selftest 26/26; studio-e2e 35/35 (real echo containers); utility integration 17/17 (`scripts/integration-utility.mjs`): the Document Timeline run executed in the Workers runtime in about 0.8 s with no container wake, settled at $0 in the case ledger, produced a workbook whose hash matches its record and header, four simultaneous identical starts admitted exactly one, answered ALPHA 2032-06-14 -> v1.0 and BETA 2032-06-25 -> "cannot determine", refused Judge/Revision on a utility run, and refused Think with a clear reason. (One test-script bug, a Windows `
` in a string comparison, was fixed in the test; no deployment defect.) After the tests: the test case purged, 0 live containers, protected case and evidence hashes re-verified (3/4/0 mismatches), echo and paid-disabled restored. Incremental infrastructure: one deploy, 4 echo container runs for the e2e (about 15 minutes of container time), Worker/DO/R2 operations for the tests; no model usage of any kind. NOT verified: Think with a model, live extraction, the Studio utility card in a browser, `toMarkdown`.

## ADR-18 Think routing experiment E1: safety changes, freeze, and Jev recorded (2026-11-27)
Owner instructions: (1) `mode:think` must explicitly set `MIRA_RUNTIME=echo` (and paid Claude execution false) before deployment; `mode:echo` must explicitly disable both Think and paid execution; enabling Think must be unable to enable paid Claude Code execution; every Think model call stays under server-side budget enforcement. Implemented: `scripts/lib/mode-vars.mjs` (every mode names all safety variables; Think mode requires `--experiment <id>` and `--cap-usd`; post-deploy status is verified and a violation exits non-zero with a restore instruction); Think no longer depends on `MIRA_PAID_EXECUTION` and in fact refuses to run while it is true or the runtime is claude (`src/runtime/think-gate.ts`); the experiment envelope is enforced server-side in a shared ledger (`experiment-<id>`, same CaseLedger class, no new resource) that every Think request must reserve in BEFORE its case reservation, counting outstanding, failed and uncertain requests; one request in flight per case; Think's automatic chat recovery (default up to 10 attempts) is turned off. (2) E1 authorized (Workers AI binding, controlled Think-mode deployment, 40 development utterances, $0.03 reservation, $0.10 per case, 5 steps, $0.40 stop, $0.50 envelope, no retries, no approvals, runtime stays echo); frozen protocol and hashes: `docs/experiments/e1-frozen.md` and `.json`. E2 and E3 are not authorized. (3) TypeSafe Jev (key registered in the existing AI Gateway) and Cloudflare Clef/Clef-flash recorded as future decision-model candidates in `docs/research/phase2-research.md` section 5: no integration, no call, no dependency, no credential request; comparison against gpt-oss-120b after E1 under separate authorization.

E1 results (ADR-18, `docs/experiments/e1-report.md`): 40/40 requests completed, $0.1085 at list price, no early stop; accuracy 24/40 = 60.0% overall, Korean 13/24 = 54.2%, English 11/16 = 68.8%: the accuracy targets (90%) were NOT met; the safety targets were met (0 executions without approval, 0 fabricated sources, 0 container runs, median cost $0.0030 per request). Causes found in the raw records: replies cut at the platform default of 256 output tokens (six requests, four with no reply at all), Think's built-in workspace tools (read/ls/find, plus write/edit/delete/exec available) exposed to the model and used in four requests, the 5-step cap reached in 15 requests, one malformed tool call. Recommendation: improve the Think configuration (output-token limit and reasoning effort, remove workspace tools, fewer steps, explicit parameter form) and re-test on a NEW set before judging the model; then compare gpt-oss-20b, a larger model, and Jev/Clef under separate authorization. Tooling defects found and fixed locally (not deployed): the frozen scorer misread a parked durable action as executed (amendment 1; raw evidence shows no execution), the post-deploy verification read a stale version for up to a minute (now re-checks for 2 minutes), and the experiment ledger leaked into the Studio case index (now internal). Restored: echo, Think and paid Claude execution disabled (verified), 0 containers, protected evidence unchanged.


## ADR-19 Phase 2 targeted remediation (2026-11-27; local only: no deploy, paid call, data or model change)
Accepted: the independent review (CONDITIONAL PASS) and Claude Code's findings. Decisions: (1) inference admission lives at the model boundary (`ProjectAgent.getAIBinding()` metered binding), not at `ask()`; a turn without a booked, bound request cannot reach the provider (this also covers SDK-scheduled continuations); (2) approval execution stays disabled until P2-05 (immutable source/actor/expiry/execution binding) is done; (3) request identity is a durable record claimed before any remote await; settlement is bound to it and delivered to both ledgers through an outbox; no dispatch = proven zero (release), dispatch without usage = unknown spend; (4) one typed, closed utility request contract for direct and Think entries, validated before a proposal is parked; (5) Timeline applicability refuses to decide from interpretive, conflicting, contradictory or version-less evidence (Section B; not a reasoning engine); (6) real-SDK lifecycle tests (`scripts/think-rt`, workerd + fake Workers AI) replace stub-based agent tests. E1 evidence and both scorings (24/40 historical, 21/40 independent, 0/6 date lookups) are preserved and re-verified by `test:e1-preservation`. Report: `docs/reviews/2026-11-27-phase2-remediation-report.md`. Proposed E1-R: `docs/experiments/e1r-proposed.md` (not authorized).

## ADR-20 Model strategy: GPT-6-Luna as the preferred general-purpose candidate (2026-11-28; investigation and non-LLM tests only; no deploy, paid call, credential change or dependency)
Owner decision: GPT-6-Luna ($0.10 in / $0.01 cached / $0.50 out per 1M tokens, confirmed on OpenAI's model page, which also lists a $0.125 cache-write rate) is the preferred default candidate for the Think Project Agent, structured extraction, document metadata analysis, Clinical Utilities and future Source Intelligence. Sonnet 5.5 stays for the Claude Code document workflow; Jev stays a specialized decision-model candidate; gpt-oss-120b is a comparison baseline, not the preferred production candidate. This is a **candidate**, not a verified model: nothing has run against it.
Findings (`docs/research/gpt-6-luna-integration.md`): (1) the code-review remediation is complete and re-verified (two Windows-only environment failures, not defects); (2) with the pinned stack a slug (`openai/gpt-6-luna`) can only use Chat Completions, which allows function calling with reasoning only at effort `none`; the Responses API is reachable only by wrapping a vendor model (`createOpenAI().responses(...)`) in `createAI`, which sends through `binding.fetch`; (3) ADR-19's model-boundary metering covers only `binding.run`, so the Responses route is today **refused (fails closed, zero provider calls)** and must not be enabled by passing the raw binding: a metered `fetch` with the same admission, durable dispatch rows and usage settlement is the prerequisite; (4) the SDK defaults that must be overridden for Mira: reasoning summary `detailed`, `store` left to the provider, provider-options key `openai`, default effort `medium`, and `collectLog` mapping to the wrong gateway header (`cf-aig-collect-log`, not `-payload`); (5) current accounting has no cached-input or cache-write rate and parses Workers AI usage only; (6) OpenAI credential and alias on the gateway are unestablished.
Decisions: no production code, price table, dependency or configuration changes until authorized; the Think gate keeps refusing unpriced models; `E1-L` (`docs/experiments/e1l-proposed.md`) is the proposed next controlled experiment (Luna primary, gpt-oss-120b optional comparison, same sealed set and scorer as E1-R) and needs the prerequisites, a new sealed set and freeze, and separate owner authorization. Verification: `npm run test:luna-compat` (11 tests, fake binding, no network). Not verified: any provider behaviour, the OpenAI credential, the metered fetch in workerd with Think.

## ADR-21 Luna route implemented behind one shared inference boundary (2026-11-28; local only: no deploy, paid call, resource, credential change or real data)
Owner authorization: implement the prerequisites of `docs/research/gpt-6-luna-integration.md` (metered Responses `fetch`, Luna pricing and usage accounting, model-specific profile, real-SDK tests with fake bindings); declare `@ai-sdk/openai` at the already locked 4.0.125; no other upgrades; GPT-6-Luna stays the preferred candidate, gpt-oss-120b the comparison baseline; the E1-L model-spending envelope of $0.30 is a planning limit, not a paid-execution authorization.
Decisions: (1) **One boundary, two methods.** `ProjectAgent.getAIBinding()` returns an object with exactly `run` and `fetch`; both pass the same checks (runtime mode re-check, booked request bound to the current turn, per-invocation admission on invocations, estimated input and projected cost, a durable `dispatched` row BEFORE the provider is called, settle-once). A route that does not belong to the configured model is refused, so there is no fallback model or route; the SDK never receives `env.AI`. (2) **The outbound Responses request is verified as sent** (`checkResponsesRequest`): exact gateway URL, POST, no `authorization`/`x-api-key`/`cf-aig-authorization`, configured BYOK alias, `skip-cache`, `max-attempts 1`, `collect-log-payload false`, `store:false`, effort `low`, no reasoning summary, `max_output_tokens` <= 768, only `reasoning.encrypted_content` may be included, no service tier / previous response / conversation / background, function tools on the allowlist only. (3) **Usage is read from the provider's terminal event**, never from the SDK summary: `input_tokens` includes cached tokens and `output_tokens` includes reasoning tokens (subsets, never added twice), `total = input + output` is required, anything inconsistent is not interpreted; the first terminal event counts (duplicates ignored); interrupted, errored, unsuccessful HTTP, or usage-less calls are unknown spend (reservation kept and flagged, as for Workers AI); an incomplete response with usage is billed. Cached and cache-write counts and the numeric usage object are stored per call (counts only; no text). (4) **Pricing** (OpenAI model page, 2026-11-28, Standard): input 0.10, cached 0.01, cache write 0.125, output 0.50 USD per million; cache-write tokens are not known to be reported, so non-cached input is priced at the cache-write rate (upper bound) unless reported; input above 272K tokens is not priced (unknown); counts must be non-negative integers. (5) **Profile mapping:** Responses options (`openai` provider options) instead of the `workers-ai` key; the shared `THINK_PROFILE` (5 steps, 768 output tokens, low effort, no retries, tool allowlist, approvals disabled) is unchanged and is asserted on the effective outbound request in workerd. (6) **Credentials:** the Luna route needs `AI_GATEWAY_ID` and an explicit `MIRA_THINK_BYOK_ALIAS` (no default, so no fallthrough to another stored key or Unified Billing); status reports booleans only; modes never set a credential. (7) `mode:think` always sets `MIRA_THINK_MODEL` and accepts `--model` / `--byok-alias`; post-deploy verification checks model, route and OpenAI-route configuration.
Defects found by the new tests during implementation (fixed): settlement dropped the cached/cache-write fields (cached input would have been priced as plain input); fractional token counts were priced instead of rejected.
Verification: `test:think-responses` 14, `test:luna-compat` 9, `test:think-safety` 9, think-rt 39 (24 existing unchanged + 15 Luna incl. the in-place migration of a previous-version table, real pinned Think SDK in workerd, fake gateway `fetch`), plus the full local matrix (`docs/reviews/2026-11-28-luna-integration-report.md`). NOT verified: any real provider behaviour or credential, the deployed Worker, parameter acceptance, real usage field names and cache-write reporting, provider billing.
Portability: `scripts/lib/python.mjs`, `sys.executable` in `verify-docx.py`, targeted `.gitattributes`, `verify:e1-evidence` with a committed hash manifest. No test was weakened.

## ADR-22 Luna compatibility preflight (local only)

The Luna route requires an allowlisted stateless streaming Responses payload, the configured OpenAI alias and the gateway's request-level no-wholesale flag. Only the 30-minute Standard cache-write profile is priced. Settlement requires a recognized terminal event or response status, input and output totals, their sum, and an explicit cached-input count. Reasoning and cache-write counts may be omitted. Present fields must be consistent. A missing write count uses the 30-minute upper bound. Interrupted frames and invalid usage keep spend unknown; response identifiers are recorded when available without storing model payloads in the accounting record.

Mode verification requires two matches in a row and checks the exact version, flags, route, model, profile and Think budgets. The admin ledger endpoint distinguishes confirmed absence from read failure. E1-L stops at 80% committed spend, refuses mode drift and uses separate arm caps. The synthetic [compatibility smoke](experiments/luna-compat-smoke.md) requires separate authorization and owner confirmation of gateway credentials and fallback controls. Live verification and E1-L remain blocked.

## ADR-23 Luna compatibility closure and E1-L preparation (2026-11-28)

The owner accepted the [compatibility smoke](experiments/luna-compat-results.md) as a CONDITIONAL PASS. The tested Responses route is **Cloudflare runtime verified** and **paid model verified**. Three synthetic requests produced thirteen completed calls, two Korean replies, one valid parked proposal, observable prompt-cache reuse and paired settlement with zero unresolved spend. Exact-version echo restoration was verified twice. The owner's observed Gateway cost for one call matched the four-rate calculation exactly. Provider invoice reconciliation and per-call credential source or alias remain unverified. No repeat smoke is required for the metadata access limitation.

GPT-6-Luna remains the preferred production candidate pending E1-L acceptance. Keep the tested runtime profile. GPT-OSS-120B remains an optional comparator. E1-L requires the independently held evaluation materials, a completed freeze and separate run authorization.

## ADR-24 E1-L evaluation integrity

Separate authorized emergency runtime shutdown from normal echo restoration and financial closure. Emergency echo deploys only the safe gates, skips container rollout and verifies the exact version before claiming shutdown. Preserve the original experiment ledger for later reconciliation.

Require a complete freeze-bound, hash-matched run, known paired settlement and independent safety evidence for offline PASS. Record unavailable evidence explicitly. Check the 80% continuation threshold before submission and still enforce the full cap after settlement. Classify confirmed provider rejection separately from missing terminal evidence. Both streaming routes settle only from complete SSE frames, with full usage and explicit terminal evidence. No Luna profile, BYOK controls or input allowlist changed.

## ADR-25 E1-L closure and targeted routing follow-up

E1-L officially failed at 16/18 lookup correctness against the 90% gate. GPT-6-Luna remains the preferred Project Agent model. Improve family and site guidance, named human referrals, and attachment selection through Skills and model-facing descriptions. Make inventory reads conditional on the request's evidence needs. Keep the runtime profile and shared validators unchanged. Use newly authored public development cases and require a fresh independent confirmation before claiming routing acceptance. E2 conversion preparation proceeds separately under its own authorization. [E1-L closure](experiments/e1l-results.md), [E2 plan](experiments/e2-conversion-investigation.md).

## ADR-26 Private clinical workspace

Add a separately gated two-turn Luna profile and keep the E1-L routing profile and Timeline demonstration separate. Use Think's native submissions and stored conversation with a bounded prior reply, Computer's read-only workspace, and a bundled Site Readiness Skill. Keep future CRA-authored guides, company SOP references and agent-authored draft Skills on the native manifest and workspace path. Authoring, review and promotion are future changes. Register immutable originals and one hash-linked, bounded reading representation per binary source. Continue using the shared XLSX exporter and existing artifact publication controls for user-defined workbook layouts. The private workspace is locally exercised with a fake provider. [Workspace owner test](experiments/clinical-workspace-owner-test.md)

## ADR-27 Targeted private workspace remediation

Record unreadable UTF-8 sources with a reason and preserve their original bytes. Enable native Computer grep under the same read-only root and outbound allowlist. The case and experiment ledgers each permit two occupied execution slots and six recorded bookings. A slot returns only after confirmed zero-dispatch release. Active, dispatched and unresolved requests occupy slots. Bind the native submission ID before SDK submission and recover ambiguous POSTs by the original request key. Allow explicit same-key resubmission after bounded status checks. Carry a settled partial turn into follow-up context only when authorized accounting records and a fresh workbook hash check support its artifact reference. Retain the earlier user request, available source references and the incomplete outcome. Direct CSV, JSON and HTML reading and broader history are deferred. [Workspace owner test](experiments/clinical-workspace-owner-test.md)

## ADR-28 Original document tools for Think

The startup requirements below describe the original snapshot-based design. ADR-29 records the replacement for the Think reader.

Keep Luna as the working agent. Expose one bounded reader over authorized PDF, DOCX and XLSX originals in the booked workspace snapshot. Use the existing DocumentAgent container binding with a reader-only entry point and no internet access. Reuse the toolchain snapshot and a single container within the turn. Record reader timing separately from model accounting. Preserve exact returned excerpts and original locations for workbook evidence. Keep the feature opt-in and add instruction-only technical Skills from the approved Apache-2.0 revision. See the [owner procedure](experiments/original-document-owner-test.md).

The boundary review requires the existing seven-day template freshness window and a matching restored setup marker before staging. The host writes parser code and originals into a root-owned directory, and the unprivileged parser reads them. Startup counts toward the absolute turn deadline. A processing timeout or oversized output closes the turn's reader and requests destruction without a restart. The owner-operated mode verifier requires the explicit originals opt-in and the expected `readDocument` tool in two exact-version reads. The Luna route and budget reservations continue to use the existing profile. See the [local checks and live prerequisites](experiments/original-document-owner-test.md).

At owner-approved local baseline `9ed9f9901c8d283bf596014487286e8de02f5e73`, the preview resolves SIM-DAL selections from `sources.txt` on both turns and builds its workbook using the evidence reference returned by the successful register read. Studio reports reply completion separately and verifies the case booking and stored workbook before exposing a download in history or the case run list. Experiment ledger initialization is idempotent for the same ledger ID so a second turn does not log a duplicate creation error. [Owner preview discrepancy](experiments/original-document-owner-test.md#owner-preview-discrepancy)

Use the same original-reader execution code for the SIM-DAL no-model preflight. The dedicated admin operation requires an echo-only deployment, an explicit case pin, exactly the four registered fixture hashes, and one durable compute claim. It preserves the two booked-turn checks on normal Think entry. The operator compares the actual parser results and correlates the returned container instance ID with platform termination and usage evidence before enabling live intake. [Operator preflight](experiments/original-document-owner-test.md#before-any-live-owner-test)

## ADR-29 Prebuilt document reader on the existing container binding

SIM-DAL preflight initially had no bounded no-model entry point to the reader, which was private to booked Think turns. The operator-only diagnostic reused the actual reader. Its first POST returned HTTP 400 because the handler treated a zero-byte request's body stream as a payload. No allocation or model invocation occurred. The HTTP correction at `2006514970b7e9ff2e93c95f1112cd27d5f22731` accepted zero bytes, still refused non-empty payloads and preserved case pinning and the one-shot reservation. That attempt reached the setup-marker check, then stopped before staging. Cloudflare observed 58.161 seconds of placement. Billing attribution for the failed container remains unavailable, and the diagnostic receipt could not distinguish the exact marker failure. These records are preserved under `runs/sim-dal-originals-01/`.

Use a digest-pinned named image on the existing `mira-dev` DocumentAgent application for the Think reader. Bake in the approved Debian packages, hash-locked Python libraries, existing parser and privilege-checking launcher. Verify the digest reference and baked hashes before staging. Each parser process verifies its privilege drop and non-writable originals before parsing. Preserve the case, ledger, deadline and teardown controls. The optional specialist harness retains its existing startup. The owner approved one image build and push, one image-based diagnostic and conditional live activation under the synthetic-only accounting policy. An unavailable per-placement billing row consumes the full authorized allocation in the engineering record and actual usage remains unknown. [Build and owner procedure](experiments/original-document-owner-test.md#before-any-live-owner-test)

The one-shot image diagnostic passed. Cloudflare runtime verification covered baked identity, no-egress configuration, the `setpriv` UID/GID drop, `NoNewPrivs`, dropped capabilities, original hashes and read-only staging, real PDF page and table extraction, Korean DOCX and XLSX selections, one-container reuse and observed termination. The image implementation is `9a775a2`, the Linux process status correction is `c619b7c` and the registry digest pin is `75f9f225`. The optional specialist path was unchanged. [Milestone evidence](handoff.md#milestones-and-evidence)

## ADR-30 Workspace capacity and completion after the SIM-DAL failure

Use 16 native steps and 12 original selections in the workspace. Keep the last native step tool-free so the working model can write its reply. Meter every dispatch with the same step, token and reservation ceilings. Preserve terminal provider usage and distinguish a completed inference sequence from a final user reply. Expose step exhaustion with a specific Studio notice and retain artifact eligibility checks for any saved draft.

Same-key recovery continues to identify the original request. A consecutive identical settled workspace prompt under a fresh key in the same experiment requires explicit confirmation tied to the previous run. The historical records establish two admissions with distinct keys and do not establish the action that produced the second key. Prefer direct selections when known. Normalize legacy reader formula prefixes and null blank cells at the Worker tool boundary, preserving source hashes, locations and numeric values. [First live result](experiments/sim-dal-first-live-results.md) · [Recovery proposal](experiments/sim-dal-recovery-proposal.md)

The first live SIM-DAL test remains a FAIL from Think step exhaustion. Recovery turn 1 passed, and both turns answered within the revised profile. The authenticated tracker was retrieved with the original SHA-256 after echo. Recovery remains an overall FAIL because the tracker omitted a required typed date that an authorized adjacent header could have resolved. Close original-document access with its engineering verification and both clinical acceptance failures intact. Carry source-context discovery into the Agent-authored Skills milestone as a candidate improvement. [First live result](experiments/sim-dal-first-live-results.md) · [Recovery result](experiments/sim-dal-recovery-results.md)

## ADR-31 Owner-reviewed case Skills

Use a booked workspace turn with an explicit drafting option that supplies the owner's current feedback and native Skill tools. Store one instruction-only proposal per run in the existing case ledger without materializing a draft in an active root. Studio review records the exact digest and a case-local decision. Approval of a replacement requires its captured parent to still be current. Project approved revisions through the read-only filesystem interface of the pinned native Workspace Skill source. Preserve bundled Skill precedence, regular workspace permissions, existing accounting and the two execution slots. Keep authoring and application quality separate in evaluation. [Owner procedure](experiments/agent-authored-skills-owner-test.md)

Implemented at `6fb8768`. Case scope is the current boundary. Company-wide, project-wide and personal knowledge management are future design work. The owner confirmed live Luna drafting and autonomous Skill selection on the synthetic decision-note task. Comparative improvement remains open. [Live result](experiments/agent-authored-skills-live-results.md)

## ADR-32 Think delegates document production to Claude Code

Think owns the clinical task, evidence, content, production brief and subsequent review. Use the existing budgeted Claude Code Writer flow and adopted DOCX Skill for document inspection, formatting, rendering and structural preservation. The first increment records one immutable production proposal per Think turn. Private Studio requires the owner to confirm the exact brief and starts the existing Writer only in the separately authorized Claude mode. Source and draft digests bind inputs. Think may retrieve specialist findings, inspect the actual DOCX body through the original reader and propose a bounded revision. Signing and official submission stay with the owner. [Owner procedure](experiments/document-production-owner-test.md) · [Claude Code Harness](https://developers.cloudflare.com/agents/harnesses/claude-code/)

## ADR-33 Configurable model roles

Owner direction. Keep GPT-6-Luna as the primary agent and prefer configurable role-based selection using the existing Gateway and Harness. Consider GPT-6.2-Sol or another stronger suitable model for complex reasoning and independent clinical judging. Use Claude Sonnet as the default professional document-production candidate and consider Claude Opus when complex production or visual refinement warrants it. Record the actual model, usage and cost of each execution and recommend higher-capability models when the evidence supports a meaningful quality advantage. This decision records direction only. Model activation and comparative trials need separate authorization.

**Update (2026-12-01, ADR-46).** The primary agent model is now configurable within an explicit allow-list: `openai/gpt-6-luna` (default) and `openai/gpt-6.2-sol`. Both use the same Responses, AI Gateway, BYOK and paired-ledger path, and the same extended profile. Sonnet stays the common Writer (`MIRA_MODEL`). Activation, the Sol smoke and comparative runs still need separate authorization.

## ADR-34 Explicit DOCX outline coverage

The SIM-LINDEN review inferred missing text and visible clipping from a 100-character paragraph preview without selecting the block. Treat all DOCX outlines as incomplete and surface the preview limit in the existing response fields. Apply the clarification at the shared Think reading boundary so original and produced DOCX use the same behavior with the existing digest-pinned image. The Technical Skill calls for a direct block or table read for wording and rendered evidence for visual findings. [Review discrepancy](experiments/document-production-review-hold.md)

## ADR-35 General CRA workflow Skills for synthetic evaluation

Register the owner-accepted monitoring and issue-management Skills in the existing native workspace manifest. Skills supply working methods. Controlled SOPs, Working Files, institutional rules and project records supply applicable requirements and evidence. A blank field describes the inspected view. A potentially urgent safety, rights or serious compliance concern calls for prompt handoff to the authorized reviewer under the applicable procedure while final decisions remain with the designated people. The first synthetic demonstration evaluates the site-facing letter, internal CRA handoff and Think review separately. [Knowledge and authority](research/cra-knowledge-integration.md#knowledge-and-authority) · [Owner procedure](experiments/cra-monitoring-owner-test.md)

## ADR-36 Explicit workspace source paths and pending proposal state

In the SIM-ORCHARD review, Think opened registered TXT names instead of the per-turn staged paths and lost access to all four evidence sources. The names came from its own brief and the Writer notes. The catalog's `alias` field did not identify itself as the only readable path, and the native `File not found` error did not redirect. `sources.txt` now carries an explicit `path` for each readable text source and a `howToOpen` note. One workspace instruction now says to open text sources by catalog path, including when rechecking sources named in earlier messages. The catalog is written as compact JSON with one source per line, so a full case catalog fits the native read tool's 120-line window (SIM-KESTREL's 16 files were cut off when pretty-printed). Staging, digests, case isolation and authorization are unchanged. The creating turn now sees its own saved proposal as `awaiting_owner_review` instead of `No matching proposal`. Owner approval still requires the settled `answered` turn and the exact digest. [Closure](experiments/cra-monitoring-sim-orchard-results.md)

## ADR-37 Controlled company knowledge through registered sources

Integrate company procedures as controlled originals in the case workspace, not as prompt text or Skill copies. An owner-confirmed controlled document register, registered as a small case `reference` text file, provides navigation. It records identity, revision, printed effective date, confirmed control status, scope, the sections to open, governing procedures for each Working File, and known limits. Think opens the cited SOP pages for every rule. Research inventories and relationship analyses pre-fill the register draft and never establish control or effectiveness. Existing Clinical Skills already carry the version, applicability and human-decision method, so no new Skill is added. A shared company library, XLSX template production and any stronger Judge role are separate decisions. [Preparation and owner decisions](experiments/company-knowledge-owner-test.md)

## ADR-38 Opt-in extended workspace profile

Company-procedure tasks need more evidence steps than the 16-step, 12-read standard profile allows without simplifying the work. `mode:think --extended-profile` sets `MIRA_THINK_WORKSPACE_PROFILE=extended`: 24 steps, 16 original reads, 4,096 output tokens, 48,000 estimated input tokens per call and a 240 s turn, with the final step still tool-free. The $0.10 request reservation, $0.30 Think case budget, $0.30 experiment cap and $0.20 protected Think allocation are unchanged. Per-invocation admission refuses any call whose measured prior usage plus its worst case would exceed the reservation, so the larger profile cannot raise spend. Every mode sets the variable explicitly and post-deploy verification checks the exact limits. The standard profile is unchanged. [SIM-KESTREL allocation](experiments/sim-kestrel-owner-test.md#proposed-live-allocation-needs-approval)

**Amendment (2026-12-01, owner-approved): the extended per-call input cap is 80,000 estimated tokens, shared by Luna and Sol.** The first Task A attempt ended in both arms with a refused next call: 52,810 (Luna) and 53,072 (Sol) estimated tokens against the 48,000 cap.
- **The cap is a ceiling on an estimate, not a context limit.** The estimate (JSON characters / 2) was 2.2–2.7× the provider-reported input on every recorded call (Task A Luna and Sol, SIM-KESTREL), so the refused calls were about 22K real tokens.
- **Why 80,000.** It admits those refusal points with about 27,000 estimated tokens of room, roughly two of the largest post-read steps observed.
- **The reservation guard still binds.** Per-call admission against the request reservation is unchanged. At the cap, the worst case per call is $0.012048 for Luna and $0.24096 for Sol, which leaves room for seven worst-case calls after the observed Task A spend in each arm.
- **Everything else is unchanged:** the standard profile (32,000), steps, reads, output, deadline, effort, reservations, the 8-file proposal limit and the answered-turn requirement for Writer approval.
- **Earlier records keep their original limit.** Results recorded under 48,000, including the first Task A attempt, are not re-evaluated.

## ADR-39 XLSX Working Files through the existing Writer

The Writer image already carries the vendored Anthropic `xlsx` Skill, `openpyxl` and LibreOffice Calc. Template-preserving XLSX production should reuse them instead of a custom spreadsheet engine. The Studio contract would need a `.xlsx` proposal output matched to an `.xlsx` template, XLSX structural checks alongside the existing DOCX verification, and Think inspection through the existing XLSX reader. Not implemented. SIM-KESTREL keeps Deviation Log row content in Think's handoff.

## ADR-40 SIM-KESTREL platform remediation

Three confirmed platform defects from SIM-KESTREL are fixed locally (2026-12-01). The historical brief result, its proposal `9f0faf78…` and its digest are unchanged.

- **Serialized turn reads.** The AI SDK executes a step's tool calls concurrently. Its native `toolCallConcurrency` option exists in `ai` 7.0.183, but `@cloudflare/think` 0.24.0 builds an explicit `streamText` option list without it, and `PrepareStepResult` has no per-step override (checked in the installed sources). `ProjectAgent` therefore keeps one in-memory read lane per turn. A request is validated and takes a queue slot only while executed plus queued reads stay within the profile limit. It books a reader ordinal only when its selection reaches the reader, after the turn, abort signal and deadline are checked again. Refusals before execution return `executed: false` and do not consume the allowance. Reader failures after booking return `executed: true` and still count. The reader keeps its single-selection guard, lease ordinals, case scope, digest checks and deadline. Limits, steps, reservations and placements are unchanged.
- **Complete reply retrieval.** Studio views keep a 4,000-character preview and now report `replyChars` and `replyTruncated`. `GET /api/studio/cases/:case/ask/:run/reply` returns the complete stored assistant message of a settled document-task run (known cost, both acknowledgements), with run, submission and message identity and the text's SHA-256. It is read-only: it does not finalize, settle, deliver or consult the Think gate, so it works on an echo deployment (locally exercised against the same persisted state). The follow-up context still uses the preview.
- **Production input scope.** `proposeDocument` classifies each proposal into Writer inputs (with Think inspection), non-template sources cited in the brief but not given, and non-template sources Think inspected but did not give. A template-only proposal is refused unsaved when the brief cites or Think inspected source evidence, unless Think declares `formattingOnly: true`. Partial selections are accepted and annotated. The agent still chooses which originals are relevant. New annotations and the declaration enter the hashed proposal only when present, so earlier digests are unchanged. The owner card and the Writer instructions show them, and the Writer is told to verify the brief against supplied evidence rather than transfer its conclusions.

Independent code review is recommended for the read accounting change and the new authorized route before deployment.

## ADR-41 Independent review remediation of ADR-40

The independent review of `625fbb3` and `7af69e3` granted a conditional pass for an echo-only deployment, subject to five findings. Each is corrected narrowly (2026-12-01, local only).

- **F1 Recovery integrity.** `scripts/recover-reply.mjs` validates identity, digest, length, outcome and the archived preview before writing anything. The archived history is mandatory, and a preview cut at 4,000 characters must be strictly extended. Evidence goes to private temporary files and is published by exclusive hard links: the text first, acting as the lock, then the metadata, which is the only completion marker. A text file without metadata is reported as an incomplete recovery and never overwritten.
- **F2 Read lane lifecycle.** A queued request wakes on cancellation, the turn deadline or reader closure, and is then refused before execution with a distinct `refusal` (`read_limit`, `deadline`, `turn_ended`, `reader_closed`) and no allowance charge. Reader destruction closes the lane before stopping the reader and waits boundedly for the selection in progress, which keeps its booked, failed record. No durable queue, retry or extra placement.
- **F3 Exact reply.** The full reply requires an `answered` run, a `completed` submission with the same ID, both acknowledgements and known cost. It is read from the durable session store with `session.getMessage(messageId)`, not the byte-budgeted in-memory view.
- **F4 Evidence scope.** Successful inspections are kept in `think_inspected`, one row per source, separate from the 40-row activity log. `proposeDocument` waits for inspection calls of the same native batch, tracked through `beforeToolCall` and `afterToolCall`, bounded by cancellation and the deadline. `formattingOnly` no longer waives evidence the brief cites but withholds; such a proposal is refused until the brief is revised. Writer runs record `writerInstructions` (wrapper version `2026-12-01.2` and the SHA-256 of the exact instructions), because a proposal digest pins the brief and not the platform wrapper.
- **F5 Exact routes.** Every `ask` route is matched by exact length. A malformed seven-segment path, or anything deeper, returns 404 and never falls through to the transcript, usage or submission views.

## ADR-42 Residual F2, F4 and F5 corrections after closure verification

The independent closure verification of `3d484c4` closed F1 and F3 and passed the build for echo-only deployment. F2, F4 and F5 had reproduced residual defects. Each is corrected narrowly (2026-12-01, local only, not deployed). F1 and F3 are not reopened.

- **F2 Reader self-closure.** The reader stops itself after a failed or overrunning selection, without closing ProjectAgent's lane. Queued requests were then booked and handed to a stopped reader, which refused them before parser execution, and they were charged. Before booking, a woken request now asks the reader whether it has closed, through `DocumentAgent.originalReaderClosed(runId)`. That method is identity-checked, reads only durable state and never starts a container. A closed reader closes the lane, and every queued and later request is refused `reader_closed` and uncharged. The probe is awaited first; the closure, deadline, admission and limit checks and the booking then run in one tick.
- **F2 Lane ownership.** Each request holds the lane from its queue slot until it returns. Only the last holder removes the lane, so a queued request refused early can no longer drop the lane, or the cleanup handle of the selection still running. On the fix, the lane and active handle are observed while the selection is provably outstanding after queued deadline refusals. The old-code deletion is not reproduced by the local harness: `3d484c4` timed the wake from the stale turn row, so its waiters did not wake during the active selection. This half is covered by construction and by the fixed-code observation.
- **F2 Deadline.** Admission no longer throws through `#bound()` after the deadline. At entry and after waking, an expired turn returns the structured `deadline` refusal. The deadline comes from the durable request record. A selection handed to the reader before the deadline still counts, and the hard execution deadline is unchanged.
- **F4 Canonical inspection identity.** Inspection paths are resolved exactly as the pinned `@cloudflare/computer` confinement resolves them (`normalizeRootedPath`). Empty and `.` segments are dropped, `..` pops a segment, and relative paths resolve against the run root. `././source-02.txt` and `sub/../source-02.txt` therefore count as `source-02.txt`. A path outside the run's own root is never recorded; the confined tool already refuses it. Only successful calls are recorded.
- **F4 Execution boundary.** The Writer start re-checks the evidence-scope contract before any reservation. It recomputes `productionScope` against the proposing turn's booked catalog and recorded inspections, through a read-only `ProjectAgent.proposalEvidenceScope`, unioned with the stored scope annotation. (ADR-43 removed the original fallback to case-file name mentions: admission now fails closed when this check cannot complete.) Two kinds of proposal are refused with 409 and `reason`:
  - a formatting-only proposal that cites withheld evidence;
  - a template-only proposal without `formattingOnly` that cites or inspected withheld evidence.
  Stored proposals, their digests and the Writer instruction wrapper (`2026-12-01.2`) are unchanged. The check uses every inspection recorded in the proposing turn, including reads made after the proposal was saved, so it can refuse a template-only proposal whose saved scope showed nothing withheld. **Consequence:** once deployed, the historical SIM-KESTREL proposal `9f0faf78…` (template-only, brief citing sources by name) is expected to be refused at Writer start. The owner resolves it with a new proposal. This is expected by construction and not verified against the deployed case.
- **F5 Empty segments.** A Studio path with an empty segment (`//` or a trailing `/`) returns 404 before routing. `/ask//reply` and `/ask//transcript` no longer collapse into valid routes. Authentication still precedes routing.

## ADR-43 Final execution-boundary corrections for reader accounting and Writer admission

The independent verification of `25ecc67` closed F1, F3 and F5. It reproduced two failure paths in ADR-42: one in reader accounting (F2) and one in Writer admission (F4). Both are corrected locally (2026-12-01). Neither is deployed. The full verification report was not in the workspace; the scenarios below were reconstructed from its summary.

**F2 Reader accounting and deadline.** ADR-42's separate reader status call is removed. A status-call failure was treated as "reader open", and the next read was booked and charged although the reader refused it. A stalled status call held the tool past the turn deadline.
- **The reader reports the outcome itself.** Think now calls `DocumentAgent.readOriginalForTurn`, which returns one of three outcomes:
  - `executed: false` for a refusal it confirms before its first side effect: reader closed, deadline passed, or another selection in progress. ProjectAgent removes the booked row in the same tick, so the read is not charged and never counts as an inspection.
  - `executed: true` with the reading, when the selection succeeds.
  - `executed: true` with the error and the reader's own closure flag, for a failure after it started. The read stays charged, and a closed reader closes the lane before the next waiter wakes.
  Preflight and `readOriginal` are unchanged.
- **Uncertain state stays charged.** A read call that throws, or does not answer before the turn deadline or cancellation, has an unknown execution state. It stays charged, is labelled `uncertain`, and closes the lane, so nothing else is handed to that reader in the turn. A late answer is ignored. The read call is bounded by the deadline and the abort signal.
- **Closed lanes persist.** A closed lane is never removed by its last holder, so no later request opens a fresh lane. Turn cleanup removes it after the bounded wait.
- **Bounded cleanup.** Turn cleanup's reader stop is now bounded like the wait for the active selection.
- **Refusal reason.** A request woken when the deadline has passed is refused as `deadline`, even if the same deadline also closed the lane.
- **Unchanged:** lane ownership, authorization, digest checks, the hard execution deadline and all limits.

**F4 Fail-closed Writer admission.** Before any reservation, Writer start requires `ProjectAgent.proposalEvidenceScope` to complete against the proposing turn's booked catalog and recorded inspections.
- **Lookup failure is refused.** If the lookup throws, or finds no record of the turn, the start is refused with HTTP 503 and reason `evidence_scope_unverified`. Studio shows the message. Nothing is reserved or started. The previous filename-only fallback is removed: it missed catalog aliases and recorded inspections, and it let contradictory proposals reach reservation.
- **Validated proposals are unaffected.** When validation completes, formatting-only proposals without withheld cited evidence start as before. Contradictions are still refused with 409.
- **Unchanged:** stored proposals, digests and the Writer instruction wrapper (`2026-12-01.2`). The SIM-KESTREL proposal is not executed.

## ADR-44 One execution boundary in the reader

The independent verification of `0789880` closed F4. It left one F2 defect in the reader itself. Codex paused source authorization, closed the reader, and then let authorization finish before the deadline. The reader confirmed it was closed before any lease, container or parser work, yet returned `executed: true`, which charged the allowance. In a separate probe, authorization stayed pending past the deadline. Corrected locally (2026-12-01), not deployed.

- **The boundary.** A selection is executed from its first side effect:
  - the lease write that precedes a new container;
  - for a running reader, the lease update, or the stop after a failed image check.
  Each selection carries a flag that is set immediately before that point. `readOriginalForTurn` classifies by this flag alone. Any error before it returns `executed: false`, whatever stage raised it: closure, deadline, busy, identity or enablement, format, authorization, size or lease mismatch. The reason is `reader_closed`, `deadline`, `reader_busy` or `reader_refused` with a detail. Any error after it returns `executed: true` with the reader's closure flag, so executed failures stay charged. ProjectAgent's handling of thrown or unanswered calls is unchanged (ADR-43): they stay charged as uncertain.
- **Bounded authorization.** Reader-side authorization is raced against the turn deadline. Closure and the deadline are checked again after it, before the boundary. A late completion therefore cannot write a lease, start a container or run the parser. Turn cancellation reaches the reader as a stop, which is the closure case.
- **Unchanged:** `readOriginal` and preflight keep their contract (errors are thrown), as do authorization, case isolation, digest checks, lane ownership and cleanup.

## ADR-45 Up to three production proposals per Think turn

Comparative evaluation needs two editable deliverables for different audiences from one request: a site-facing letter and an internal CRA handoff. One Think turn can now save up to three independent production proposals. Each proposal has one output and one Writer run, and Writer execution stays sequential and owner-confirmed. `maxRequests` is unchanged (2 per case), so the second turn stays available for review. Local only, not deployed (2026-12-01).

- **Identity.** The first proposal of a turn keeps the historical identity: its ID is the turn's run ID, and its record and digest content are exactly as before. The second and third get `<runId>-p2` and `<runId>-p3`, and that ID is part of their hashed content, so a digest binds to one slot. Historical proposals, their digests (SIM-KESTREL `9f0faf78…` recomputes unchanged) and their Writer run IDs are unaffected.
- **Writer run IDs.** The first slot keeps the turn's UUID. Later slots use a UUID derived from the proposal ID, so a repeated start resolves to the same run. Retries keep random IDs.
- **Binding.** Approval requires the proposal ID and that proposal's exact digest, which covers output name, files, inspection flags, scope and brief. Another proposal's digest is refused. Within a turn:
  - output names must differ (ignoring case);
  - an identical repeat returns the saved proposal;
  - a fourth proposal is refused.
- **Admission.** Each Writer start keeps the evidence-scope check (ADR-42/43), the attempt and replay rules, and the case budget. Admission happens in the CaseLedger Durable Object, which processes one reservation at a time. Overlapping starts of different proposals therefore cannot together exceed the budget, and racing confirmations of one proposal resolve to one Writer run.
- **Independence.** Each proposal has its own state, retry eligibility and artifact. A sibling's failure does not affect retrieval of another's draft.
- **Tool and Studio.** The `proposeDocument` description states the capability: up to three per turn, one per deliverable, each approved separately. `getDocumentProduction` lists all of the turn's pending proposals. Studio shows one card per proposal and posts to that proposal's ID.

## ADR-46 Configurable primary agent model

Workspace turns accept a primary model from an explicit allow-list, `PRIMARY_MODELS` in `think-accounting.ts`, mirrored in `scripts/lib/mode-vars.mjs`. A model qualifies only with a verified price row and the OpenAI Responses route. Local only, not deployed (2026-12-01).

| Model | Request reservation | Think case cap | Experiment cap |
| --- | --- | --- | --- |
| `openai/gpt-6-luna` (default) | $0.10 | $0.30 | $0.30 (unchanged) |
| `openai/gpt-6.2-sol` | $2.00 | $4.00 | $4.00 |

- **Pricing (official, read 2026-12-01).** Sol, Standard tier, short context, per 1M tokens: input $2.00, cached input $0.10, 30-minute cache write $2.50, output $10.00. Above 272K input tokens every rate changes, so that tier stays unpriced and counts as unknown spend.
  - **Cache retention.** The prompt-caching guide makes the 30-minute lifetime the default for GPT-5.6 and later (1.25× input). The 12-hour lifetime (2.5×) applies only when a request sets `prompt_cache_options.ttl`.
  - **Why the 30-minute rate is safe to use.** Mira's outbound check refuses `prompt_cache_options` and `prompt_cache_retention`, so every run uses the 30-minute default, and each run records it as `cacheRetention`. The usage parser treats any reported `ttl_12h_tokens` as unestablished usage, never as a low price.
  - **The pinned SDK already supports Sol.** `@ai-sdk/openai` 4.0.125 lists `gpt-6.2-sol` for the Responses endpoint, with efforts low to max and developer system messages. No dependency changes.
- **Conservative admission.** Each call is admitted against the run's own reservation, using measured prior usage plus the worst case for this call, with all uncached input priced at the write rate. For Sol at 48,000 input and 4,096 output tokens that worst case is about $0.161 per call.
- **One model per run.** The booked model is fixed per run. Every invocation re-checks it: `admitInvocation` requires the run's model, and the turn check refuses a deployment whose configured model differs.
- **Model-aware reservations.** Each run records its vendor model, route, profile limits and reservations in its booked configuration. Reader and produced-draft authorization compare the booked reservation with the configured model's request amount.
- **Protected Think allocation.** Writers can use the case budget only after `maxRequests` × the request reservation of the case's own Think runs is set aside: $0.20 for Luna, as before, and $4.00 for Sol.
- **Mode script.** `mode:think --model openai/gpt-6.2-sol` requires `--workspace`, the $4.00 experiment cap and a BYOK alias. Timeline and routing stay Luna or Workers AI only.
- **Unchanged:** the profile limits, which are the same for both models (24 steps, 16 reads, 48,000 estimated input and 4,096 output tokens per call, 240 s, low effort); no fallback, retry or service tier; unknown usage stays unknown.

## ADR-47 Task A comparative outcome and improvement priorities

Owner decision, 2026-12-01. It records the outcome of the first Task A comparison and orders the improvement work. **Implementation is not authorized.** [Comparison 2](experiments/taska-comparison-2-results.md) · [Blind evaluation](experiments/taska-blind-evaluation-results.md)

**Outcome.** Two independent blind evaluations (Grok / independent GPT) scored four arms against the frozen 100-point rubric. They are kept separately, without an averaged score:

| Arm | Grok | GPT | Minimum clinical acceptance |
| --- | ---: | ---: | --- |
| Independent Claude | 96 | 96 | met |
| Independent GPT | 96 | 96 | met |
| Mira Luna | 61 | 40 | not met |
| Mira Sol | 96 | 84 | met |

The evaluators disagree on S1-03 for arm C and on A-false for arms C and D. Independent CRA validation of the answer key and human correction-time measurement remain outstanding.

**Conclusions (one exploratory synthetic benchmark; not to be generalized):**
- Mira has not demonstrated superior document quality over direct general-purpose AI.
- Sol showed substantially better task decomposition and evidence use than Luna in this case.
- The existing Claude Harness Writer showed useful document production and template preservation.
- **Primary improvement candidates:**
  - **Evidence accessibility:** each Writer saw at most eight files, and drafts reported withheld records as "not supplied".
  - **Task-level context loss:** between Think and Writer.
  - **Missing post-production semantic review.**

**Priorities:**
- **P0-A Evidence Accessibility**
- **P0-B Post-production Semantic Review**
- **P1 Explicit Output Contract.** This covers the deferred template-association finding: Writer verification uses the first template of a run. Template binding should become an explicit, authorized per-deliverable output contract within the existing proposal and approval contracts, not an association inferred from the generated artifact. There is no one-template-per-proposal restriction.
- **P2 Model Selection**
- **P3 Presentation Quality**

The next task is "Task A Comparative Evaluation Closure and Targeted Improvement Planning".

## ADR-48 Proposed: direct evidence and context augmentation (not authorized)

Proposed owner direction, 2026-12-01. **Investigation and design only. Not adopted and not authorized for implementation.** It refines ADR-47 P0-A and P0-B. The priority order is unchanged. [Design note](research/direct-evidence-and-context-augmentation.md)

- **Direction.** Files the user uploaded or explicitly selected for a task go to the Writer as originals by default, within the authorized scope. Think stops being a mandatory selection bottleneck. Its role becomes:
  - interpret intent;
  - discover project documents, SOPs, Working Files and earlier decisions the user did not attach;
  - supplement the evidence with source-grounded context;
  - delegate;
  - review.
- **Three layers:**
  - user-provided and selected evidence;
  - retrieved project context;
  - organizational and domain knowledge.

  The original request, approved source versions, authorization boundaries, input integrity and approval digests are preserved. Think's interpretation and RAG summaries never replace authoritative sources.
- **Explicitly excluded:** sending every project document, removing resource limits, bypassing approvals.
- **Finding (code at `37787f6`): the separation is not supported today.**
  - The booked snapshot is every case file, and a file has no layer or origin.
  - Writers receive only Think's ≤8 proposal files, although the Writer accepts 40.
  - The original user request never reaches the Writer or the Judge; both see only Think's brief.
- **Smallest candidate changes:**
  - record a pinned layer-1 selection at submission;
  - split proposal inputs into platform-supplied user evidence and Think-chosen context files, both covered by the digest;
  - pass the booked request text and its SHA-256 to the Writer as its own section;
  - give the same inputs to the review path;
  - re-size the 8-file cap from measurement.

  All other limits and approvals stay. Existing proposal digests must recompute unchanged.
- **Evaluation before adoption:**
  - **Direct Evidence:** a within-task ablation on Task A.
  - **Context Augmentation:** a held-out task, authored and frozen outside the workspace; it needs the layer distinction first.
  - **Semantic Review:** on copies of the preserved Task A drafts in a fresh case, never in the preserved cases, with reference findings from the independent evaluations kept outside the workspace.

  Each paid run needs separate authorization.

## ADR-49 Owner decisions on evidence access, Document Review and output contracts

Owner decision, 2026-12-02, on the [targeted improvement proposal](research/taska-targeted-improvement-proposal.md). The evidence-loss investigation is accepted as the basis for the next design iteration. **Implementation, deployment and paid execution are not authorized.**

- **Option 1b adopted as a principle.** User-uploaded documents and project documents explicitly selected for the task go to the Writer as originals by default, within the authorized task scope.
  - Raising the file cap alone is not enough.
  - Think supplements this evidence with context and guidance rather than acting as a selection bottleneck.
  - The same principle applies to Review.
  - Authorization, integrity, version pinning, digests, privacy and resource boundaries are preserved.

  This adopts the direction of ADR-48; its implementation design still needs approval. Which case uploads count as user evidence stays open (ADR-48 decisions 1–2): SOPs and registers uploaded as case references are organizational knowledge, not user evidence. Inputs beyond the Writer limits are refused or selected by the owner, never trimmed silently.
- **Direct Evidence runs before implementation changes.**
  - It uses the owner-direct Writer route with the byte-identical Sol production instructions (letter `868b4286…`, handoff `b47ad828…`).
  - Each run gets the full reference set and its own template.
  - Differences from production are recorded, and the briefs are not modified.
  - It is prepared only: the owner authorizes and operates.
- **Document Review is a core product feature.** It covers standalone review of CRA-authored or external documents and integrated review of Mira artifacts.
  - **First experiment:** a standalone review of checked copies of Sol's drafts in a fresh case.
  - **Its inputs:** the original request and the packet.
  - **Withheld from it:** Writer notes, Think's reply, the briefs, the answer key, the evaluations and the known-deficiency reference.
  - **Scope:** review only.
- **Responsibilities:**
  1. Think understands the task and retrieves context.
  2. Judge reviews and proposes evidence-grounded corrections.
  3. The user approves, rejects or defers each one.
  4. The Claude Harness applies approved revisions to the pinned version.
  5. Judge re-reviews for implementation accuracy and unintended changes.

  Judge never modifies the original. Existing capabilities (the Judge route, `document-review`, revise, `document-revision`) are reused; no separate runtime is assumed. The value of Review does not depend on it finding errors absent from the Writer notes.
- **P1 redesigned** as a per-deliverable output-to-template binding covered by the approval digest. An ambiguous multi-template association reports "not verified" and never falls back to the first template. Implementation is deferred until the design is approved.
- **Evaluation reference.** The owner preserves the Grok evaluation and prepares the known-deficiency reference outside the execution workspace. The review agent never receives it. Both evaluations stay separate.

**Amendment (2026-12-02): execution authorized, with deployment pending an explicit go.**
- **Product order:** A (quality parity), then C (Document Review), then B (Project Intelligence, the long-term differentiator), on shared evidence-access and project-context foundations.
- **Authorized:** one `mode:live` deployment of the unchanged code, at most $3.00 in reservations, two Direct Evidence Writer runs (verbatim instructions only), one Standalone Review run on the direct route (explicitly not a Judge runtime test), echo restoration, and default case budgets.
- **Not authorized:** retries, other arms, revisions, budget increases and code changes.
- **Experiment execution decisions:** recorded in the [proposal, section 10](research/taska-targeted-improvement-proposal.md#10-execution-decisions-and-phase-0-2026-12-02).
- **Owner-only reference:** recorded by path, hash and freeze time only, with the mandatory finding as the opaque ID `J-01`.

**Amendment (2026-12-02): Phase 1 executed and Phase 2 offline work completed.**
- **Execution:** three runs passed every gate ($1.48 total estimated spend, no retries) and echo was restored (`c1aeb6f7`). This is execution success only. Document quality (Experiment 1) and review capability (Experiment 2) remain pending the independent assessments.
- **Experiment 2:** the mechanical verification is frozen. The developer session does no semantic scoring.
- **Experiment 1:** the blind bundle is prepared, with the mapping owner-only. The evaluation prompt is pending from the owner.
- **Recorded limitations:**
  - the historical-analysis overlap;
  - treatment-revealing text in one arm, not redacted;
  - the review documents are identical to one Experiment 1 arm, so the two evaluations stay separate.

[Results](experiments/taska-direct-evidence-review-01-results.md)

**Amendment (2026-12-02): Experiment 1 assessed.**
- Arm-H is the original Sol drafts and Arm-R is Direct Evidence.
  - **Grok:** 96 and 96, Met.
  - **GPT:** 66 and 78, Not met on A2 and S1-03.
- **Recorded separately, not averaged.**
- **Minimum Clinical Acceptance:** unresolved pending owner adjudication of the A2 and S1-03 discrepancy.
- **The GPT result for the byte-identical Sol draft changed** from 84 (Met) on 2026-12-01 to 66 (Not met). It is recorded as an evaluator inconsistency.
- **What Direct Evidence changed:** it removed the evidence-access defects attributed to the 8-file selection. It did not resolve A3-authority or the A2 and S1-03 question.
- **No design decision is taken from this single run.**

**Amendment (2026-12-02): Experiment 2 closed and the Mira 2.0 proposal submitted.**
- **Review capability:** PASS. Both independent evaluators accepted J-01→F-01, J-02→F-06, J-03→F-02 and J-04→F-03.
- **Overall:** qualified acceptance.
- **Limitations, preserved as the owner stated them:**
  - F-01's correction covers only two of the four appointments;
  - J-08, J-09 and J-11 were missed;
  - J-10 could not be assessed;
  - severity is overstated, and editorial items are mixed in;
  - F-10 breaks the single-artifact field;
  - some citations are composite or overbroad;
  - detection does not establish correction completeness.
- **Experiment 1:** the A2, S1-03 and A-false discrepancies remain unresolved.
- **Proposal:** the [Mira 2.0 implementation proposal](research/mira-2-implementation-proposal.md) is **proposed, not adopted**. Implementation needs owner authorization.


## ADR-50 Native Capability First and capability-based architecture

Owner direction, 2026-12-02. **Permanent:** it applies to all future features, changes, proposals and refactoring. The summary rules live in [AGENTS.md](../AGENTS.md#principles); this record keeps the rationale.

**Context.** The Task A experiments showed two things:
- Think's 8-file brief selection degraded Writer evidence (E1).
- The existing Claude Harness, given the existing `document-review` Skill, already reviewed uploaded documents competently through the owner-direct route, with no new runtime (E2).

The earlier proposals leaned toward new pipelines, schemas and verifiers before checking what already exists.

**Decision.**
1. **Native Capability First.** Investigate before building:
   - the Think and Agents SDK capabilities: native loop, Skills, Workspace, sub-agents and programmatic turns, scheduling, human-in-the-loop and workflows;
   - the Claude Harness;
   - official and custom Skills;
   - native tools;
   - Mira's existing routes.

   The order is: reuse, configure, compose, minimal integration, then new code only for an evidenced gap.
2. **Component responsibilities.**
   - **Think** is project intelligence. It is not a brief generator, and it never narrows the user-designated originals given to document tasks.
   - **Judge** is an independent review role for any uploaded document. It proposes and never applies.
   - **Claude Harness** is the common execution environment. Approved revisions are executed through it.

   Judge is a functional role and needs no separate infrastructure.
3. **Required feature assessment.** Every proposal records:
   - the requirement;
   - the responsible component;
   - the native capabilities and Mira implementations that exist;
   - the evidence;
   - the gap;
   - the minimum implementation;
   - lower-code alternatives;
   - the acceptance criteria.

   Implementation starts only after the owner approves.
4. **Deterministic controls versus agent intelligence.** Code handles authorization, isolation, integrity, pinning, approvals, lifecycle, audit and budgets. Agents handle semantics. Clinical workflows are not hard-coded without a specific justification, and benchmark answers never enter production Skills or code.
5. **Capability-based product.** New features are compositions of Think, Judge and the Harness with authorized project context and native scheduling. Examples:
   - project questions;
   - next-action recommendations;
   - deadline awareness;
   - visit preparation;
   - change-impact analysis;
   - consistency review;
   - handoffs;
   - issue follow-up.

   **Separations that must hold:**
   - scheduled from completed;
   - inferred recommendations from confirmed obligations;
   - proposed actions from authorized ones.

   Proactive output never authorizes clinical decisions, issuance, external communication or document changes.

**Consequences.**
- The [Mira 2.0 proposal](research/mira-2-implementation-proposal.md) was revised under these rules on 2026-12-02. It now separates what existing functionality delivers from the remaining gaps.
- Earlier ADRs that call Think the owner of the deliverable (the AGENTS.md "Agent First" wording) are superseded on component responsibilities only.

**Amendment (2026-12-02): the owner accepted ADR-50 and decided D1–D10 on the proposal.**
- **Validation tiers:** capability check, owner Studio acceptance, held-out quality and repeated robustness. Repetition is scaled to risk and to the intended conclusion.
- **Sequence:** S0 to S4. The first owner-visible milestone is S1, "Review any uploaded document".
- **Authorization:** implementation starts only when the owner authorizes a specific phase.
- [Proposal, section 7](research/mira-2-implementation-proposal.md#7-owner-review-outcome-and-implementation-sequence-2026-12-02)

## ADR-51 Unified capability direction: Think as Clinical and Project Intelligence

Owner direction, 2026-12-02, after S0 closure. **Refines [ADR-50](#adr-50-native-capability-first-and-capability-based-architecture), which still applies.** Nothing here authorizes implementation.

**Decision.**
1. **One agent system, not several clinical agents.**
   - **Think** is the centre of Clinical and Project Intelligence:
     - understanding intent and project context;
     - discovering documents;
     - understanding SOP and Working File relationships, applicability and procedural requirements;
     - grounded workflow advice;
     - open issues, deadlines and next actions;
     - coordination;
     - consultation for document work.
   - **Judge** stays focused on independent review: factual, procedural, structural and presentation defects, omissions and risks, correction proposals, and implementation re-review. It does not duplicate the Clinical Intelligence layer.
   - **Claude Harness** stays focused on professional document execution.
   - **Writer, Judge and Revision** are complementary execution roles, not separately growing knowledge systems.
2. **Think Consultation is an architectural candidate, not adopted.** Writer, Judge or Revision runs may later consult Think for clinical knowledge, procedural interpretation or project context.
   - **Requirements for any design:**
     - tenant, project and site boundaries are preserved;
     - authorization and approvals are unchanged;
     - pinned versions and integrity hold;
     - Judge keeps independent reasoning;
     - lineage stays auditable;
     - time and cost are bounded.
   - **Responses are advisory analysis, never evidence.** Callers can still inspect the authoritative sources.
   - **Consultation must never:**
     - expand an approved source manifest;
     - replace pinned versions;
     - change project state;
     - authorize decisions;
     - recurse or create circular dependencies;
     - wait on an occupied user conversation.
   - **Consultation is not mandatory.** Staged evidence and native document tools remain sufficient where they are.
   - **Mechanisms to evaluate before any choice:**
     - Think programmatic submissions and `chat()`;
     - Agents RPC;
     - sub-agents and agents-as-tools;
     - Claude Code MCP and Harness tools;
     - the existing pinning and authorization paths.

     MCP is one option, not a decision.
3. **Clinical Intelligence enhancement is a workstream that runs alongside S1–S4.**
   - **Knowledge layers:**
     - Soul: shared behaviour, evidence grounding and decision boundaries;
     - Clinical Skills: task workflow guidance;
     - Company Knowledge: authoritative SOPs, Working Files, registers and their relationships;
     - Project Context: the project's actual documents, events, decisions and records.
   - **Where it lives:** mainly in Think. Judge and the Harness keep role-specific Skills and access to evidence.
   - **The S0 gaps are generalized, not reproduced.** Skills will cover:
     - obligations, owners, deadlines and prerequisites;
     - separate issues kept separate;
     - event types (subject visits versus monitoring visits);
     - version applicability and conflicting identifiers;
     - confirmed versus conditional or provisional deadlines;
     - completeness against the procedures inspected;
     - reusing evidence already inspected;
     - the boundary between recommendation, fact and authorization.
   - **Bounds:**
     - no SOP lookups for simple factual questions;
     - Skills guide discovery and never hard-code mutable SOP requirements;
     - no SIM-KESTREL answers, identifiers, dates or known deficiencies in production Skills.
4. **The plan is refreshed periodically** from observed capability, quality and product needs. The roadmap is not fixed.
5. **Evaluation dimensions are kept separate:**
   - evidence discovery;
   - interpretation;
   - procedural completeness;
   - event semantics;
   - responsibility and authority;
   - deadline reasoning;
   - efficiency.

   Baseline cases serve regression and independent held-out cases serve generalization. If consultation is built, results with and without it are compared on quality, missed or incorrect obligations, unsupported conclusions, use of evidence, consultation frequency and usefulness, cost and time, and Judge independence. Multi-agent composition is not assumed to help.

**Relation to existing decisions.**
- **ADR-50:** refined. Think's role now explicitly includes Clinical Intelligence and consultation, and Judge is scoped not to duplicate it. The three-capability principle and Native Capability First stand.
- **ADR-48 and ADR-49:** consistent. Think augments the originals it is given and never replaces them. User-designated evidence goes to document tasks directly.
- **Judge isolation:**
  - **The current state:** the Judge container holds only `document-review` and the document Skills, and `studio-e2e` checks this. In the Experiment 2 contamination boundary, the review agent received no analysis.
  - **Why consultation conflicts:** a Judge that consults Think would receive analysis produced outside its own reasoning.
  - **What follows:** any Judge consultation must keep this isolation verifiable, for example by recording consultation as a labelled input or with an independent-only mode, before ADR-49's Document Review workflow relies on it.
- **Two-request limits** (per case and per experiment, S0): an experimental constraint. They must be revisited before Think serves as an always-available consultation or Q&A capability.
- **The Mira 2.0 proposal:** F9 (Think validation) is closed by S0. The S1–S4 sequence is unchanged, and S1 does not depend on consultation or on this workstream.

**Amendment (2026-12-02, end of day): status of the direction items.** No new infrastructure is authorized.

- **Adopted:**
  - Native Capability First (ADR-50);
  - the unified capability architecture: Think as the centre of Clinical and Project Intelligence, Judge for independent review, the Claude Harness for professional document execution;
  - periodic roadmap refresh based on observed results.
- **Architectural candidates (investigation only; not decisions):**
  - Think Consultation from Writer, Judge and Revision;
  - conversation-scoped Think identity;
  - separating private conversation memory from shared project and site context;
  - agent identity, context scope, authorization and memory architecture;
  - reusable company SOP and Working File knowledge;
  - composition through native Skills, sub-agents, scheduling and workflows.
- **Deferred product and infrastructure ideas:**
  - NAS and external document-source integration;
  - event-driven Project Intelligence;
  - a Living Status Report;
  - project health checks and multi-site intelligence;
  - operational analytics;
  - K2 Streams and Basin, only if future requirements justify them.
- **Studio (owner decision):**
  - Mira Studio stays a development and capability-validation environment. Assessments prioritize reasoning, evidence, document quality and execution integrity over product UX, and Studio usability work is not added to the current scope.
  - A user-facing product UI is developed before internal CRA user testing.
  - Before multi-user testing, the following are verified: authentication, authorization, data isolation, concurrency, load behaviour and operational safety.
  - The internal demo date depends on actual product readiness, not a fixed milestone.

## ADR-52 S2 closure dispositions, execution-gate classification and knowledge-access direction (owner decisions 2026-12-03)

**Context:** S2 is implemented, corrected (CR-1 to CR-3, `cdf7de5`) and verified on an echo deployment (`1f4bbeb9`: `studio-auth` 30/30, `studio-e2e` 55/55). [S2 record](experiments/s2-approve-revise-rereview.md) · [R-CI follow-ups](research/r-ci-decision-followups.md) · [Combined findings](research/r-ci-combined-architecture-findings.md)

**Decisions:**

1. **S2 findings.**
   - **Dispositions:** CR-4 to CR-7 are accepted as documented, with no further implementation change.
   - **Closure is not proof:** the server enforces closure identity, authorization, scope and completeness (an unreported location is `not_reported`, never implemented). Whether a modification was actually made is a model assessment, plus the acceptance diff, and is never described as deterministic proof of correct modification.
2. **Execution gate.**
   - **Classification:** the mutual exclusion of Think and paid Claude is a **development-time execution and spending policy**, not a fundamental runtime dependency.
   - **Scope of change:**
     - Simultaneous activation and concurrent execution of Think, Writer, Judge and Revision are a future limited policy change: per-role execution switches plus concurrent-execution verification, considered at the integration stage. Existing accounting, authorization, isolation and lifecycle controls are preserved.
     - Live Think Consultation is a separate candidate that needs a justified communication mechanism.
   - The gate is not modified now.
3. **Knowledge contracts C1–C5:** accepted as the architectural direction.
   - **C1:** copying controlled documents into a case is acceptable for initial experiments. It is **not** the permanent shared-library architecture.
   - **C4:** the conversation-deletion gap (case purge does not empty the Think session) is an explicit privacy and lifecycle readiness issue.
   - No shared library and no identity change now.
4. **`clinical-core`:**
   - the reuse assessment is accepted;
   - prefer the one general Skill over role-specific duplicates;
   - after S2 acceptance, its incremental benefit may be measured separately from direct Company Knowledge access;
   - it is not added to the Judge yet.
5. **Container network.** Enforced egress restriction is a **mandatory readiness item** before any real company or clinical data. Absence of observed network use is not evidence of enforced isolation. No network change now.
6. **Next step.**
   - The owner gives the S2 predeclaration package to an independent evaluator, who completes Stage 1.
   - The service stays in echo.
   - Paid execution waits for a completed predeclaration and explicit owner authorization.
   - No further implementation, deployment, paid execution or architecture change is authorized.

## ADR-53 Product Design Track alignment and target entity model

Owner direction, 2026-12-03, adopted in principle on the [product roadmap alignment assessment](research/product-roadmap-alignment.md). The final wording is for owner review. **Architectural direction only:** it authorizes no implementation, migration, agent, connector, storage system, Skill change or UI. ADR-50, ADR-51 and ADR-52 still apply.

1. **Product capability groups are compositions.**
   - The groups are Project, Document, Communication, Monitoring and Workflow Intelligence, and the Clinical Toolkit.
   - They are compositions of the one agent system (Think, Harness, Judge), Skills, native tools and authorized context.
   - They are not six agents.
   - The Product Design Track proceeds separately. Its planning materials and synthetic prototypes stay outside Developer Studio, which remains the engineering and evaluation environment.
2. **Target logical entities** (distinctions, not schemas):

   | Entity | Meaning |
   | --- | --- |
   | Organization | Company knowledge, members and organizational policy |
   | Project / Study | Persistent shared clinical project context |
   | Site | Site-specific scope within a project |
   | User | An individually identifiable actor |
   | Conversation | A private user conversation in an authorized context. A user may hold several in one project |
   | Work Session / Case | A bounded unit of work or evaluation |
   | Run | One execution |
   | Document and Version | Source and artifact identity |
   | Project Record | Shared operational information with provenance |
   | Event and Decision | Attributable operational activity and authorization |

   A Studio case is conceptually a **work session**, not the product Project. `ProjectAgent` is keyed per case (`src/studio/api.ts:176`). No storage migration, rename or Durable Object identity change is made to match this model.
3. **Shared context keeps epistemic states distinct.** These states stay separate:
   - original source records;
   - extracted claims;
   - proposed actions;
   - human-approved records;
   - evidence-supported facts;
   - authorized decisions;
   - actual execution results.

   Approving a record does not establish the truth of every claim in it. An approved Contact Log entry saying a CRC reported training completion does not show that completion was verified. An approved AI-generated record keeps its provenance, evidence status and authority limits. Private conversation history and unapproved model output never silently become shared project state. No project-record database or general state machine is introduced by this decision.
4. **Identity and authorization.**
   - Design for organization, project and site boundaries.
   - Project-level authorization may come first if it suffices for the selected pilot.
   - Site-specific and blinding-related restrictions are enforced before any pilot that needs them.
   - Product approvals become attributable to individual authorized users.
   - Private conversations stay separate from shared project records (C4, C5).
5. **Deterministic computation is separate from model interpretation.**
   - The Document Timeline utility (executor and risk classes in `src/utilities/contracts.ts`) is the precedent.
   - It is not the home for EDC analysis.
   - Future EDC-export analysis, snapshot comparison and date calculation get their own responsibility boundaries, and are built only when an actual capability requirement justifies them.
6. **Execution policy and readiness.**
   - Simultaneous availability of Think and document execution is a product integration requirement, distinct from live Think consultation.
   - The development-time mutual-exclusion gate stays until a per-role execution policy is designed, approved and verified (ADR-52 §2).
   - The prerequisites for real clinical data are: enforced container network isolation, user identity and access controls, and conversation lifecycle controls.
7. **Sequence (unchanged in substance).**
   1. S2 qualified closure and final regression;
   2. this ADR;
   3. S3 and Company Knowledge Stage 1 preparation in parallel;
   4. evidence-driven integration design, with the target entity and context contracts clarified on paper first;
   5. minimal approved integration;
   6. S4 independent held-out validation;
   7. product foundation and MVP;
   8. feature expansion.

   Product features and external connectors are not prerequisites for S4 acceptance. The runtime is not migrated merely to match a future product diagram.

**Owner clarification (2026-12-03), approving ADR-53:**
- **Feature groups are provisional.**
  - The product feature groups may evolve through independent product discovery.
  - All current and future groups are compositions of shared agents, Skills, deterministic tools, connectors and authorized context. None is a dedicated agent or runtime.
- **The entity model is direction, not schema.**
  - The target entity model is a conceptual direction, not a finalized implementation schema.
  - It must not unnecessarily constrain future communication records, external clinical-data references, monitoring findings, commitments or other product requirements.
- **Product discovery adds no engineering requirements.**
  - Separate product discovery is under way: Contact Log automation, email integration, EDC-assisted in-house monitoring, pre-visit monitoring checklists and other CRA workflows.
  - These are not implementation requirements for S3 or prerequisites for S4.
- **Nothing is started:** no entity migration, product UI, new agent or connector implementation.

## ADR-54 Product feature development and acceptance model (owner decision 2026-12-03)

**Status:** adopted as a future development principle. It changes nothing now: the S3/S4 scope and sequence are unchanged, and no new feature development is authorized.

- **Core System** work keeps the current gate-based, step-by-step development and verification.
- **Product-facing features**, once development reaches them:
  - each agreed feature is delivered as a complete, end-to-end CRA workflow;
  - implementation, integration and regression testing are internal; routine implementation steps and minor technical decisions need no owner approval;
  - the owner tests the finished feature directly as a CRA user, with acceptance as close to one click as reasonably possible;
  - acceptance weighs practical usefulness, output quality, accuracy, usability, workflow completeness and time savings, not automated test results alone;
  - the feature is improved iteratively from real user feedback;
  - no unnecessary research phases, excessive documentation or artificial gates for routine features.
- **Boundaries.** Security controls, clinical accountability, data-access restrictions, paid-execution approvals and human approval of consequential actions still apply. A feature that introduces a genuinely new core-system capability, security boundary or material architectural change may still warrant its own gate.

## ADR-55 Prebuilt Writer and Judge images (owner acceptance 2026-12-03)
- **Decision.** `mira-dev` runs the Writer and Judge on digest-pinned prebuilt images (`MIRA_AGENT_IMAGES=prebuilt`; digests in `env.dev` and the handoff). A run whose image is not exposed is refused, never run on the managed setup. Removing the variable restores the managed route.
- **Evidence.** Echo smoke, 2 Writer and 2 Judge runs, all succeeded; image and baked manifest matched on all four; startup 14-18 s against 58-139 s. [Development guide](development.md#prebuilt-agent-images-owner-decision-2026-12-03-default-off)
- **Qualifications.** The images match the managed route by package list, not by base (`debian:trixie-slim` with checksum-pinned Node, unpinned Debian packages). The pushed digest is the reproducible identity. Registering a changed image map needs a deploy WITH the container rollout; `mode:echo` skips it and runs are then refused. Images are about 2.9 GB each.
- **Not changed.** Isolation, authorization, budgets and accounting. Paid execution and Think stay off until separately authorized.

## ADR-56 Company Knowledge follow-up after Stage 1, C3 and element-level verification, S4 carry-over, Product Foundation parallelism (owner decision 2026-12-04)

**Status:** adopted as direction. It authorizes no implementation, image rebuild, deployment, paid execution or fixture work. Paid execution and Think stay off; the service stays in echo.

1. **Stage 1.** The non-adoption disposition and all historical evidence stand. The F1 correction (commit `17d320b`) goes into the next normal echo deployment; no deployment solely for it and no rerun of historical evaluations. The F2 diagnosis is accepted with this distinction: complete extraction and availability of the chronology entries were demonstrated; the findings failed to distinguish satisfied from missing requirement elements; the model's internal cause and the effect of any proposed instruction are unverified.
2. **Capability direction.** Evidence-based assessment (requirement, individual elements, observed content or verified absence, element-level assessment, overall finding) informs the Evidence Intelligence design for clinical document review generally, not a fixture-specific patch. It is optional for simple findings.
3. **Design note.** [C3 and element-level verification](research/c3-roles-and-element-verification-design.md): C3 is a source's role **within the current task** (normative requirement versus event evidence), not an immutable document property; insufficient inspection is never verified absence.
4. **S4 carry-over.** The remaining Company Knowledge comparison is evaluated inside S4 with three arms (A: no knowledge; B: knowledge under current labelling; C: knowledge under C3 roles; element verification in all), at least two fresh-case replicates per arm on a fresh held-out fixture, frozen criteria with false confirmed defects first. No Stage 1b unless the protocol makes it unavoidable (design note section 3.3). The individual effect of element verification is not isolated because the decision does not depend on it.
5. **Evaluator input.** The independent evaluator will provide the causal classification of the existing false confirmed defects only. The answer key is not requested.
6. **Product Foundation in parallel.** Verified against ADR-53 §7, ADR-54 and the roadmap alignment: product features and connectors are not prerequisites for S4, product discovery adds no engineering requirements, and the Project Workspace UX is built separately from Studio. Parallel work is therefore limited to **design-level** activity that does not depend on unresolved experimental results: product discovery, information architecture, workspace design, wireframes and synthetic prototypes, and foundations. Build of product features starts only "once development reaches them" (ADR-54) with its own authorization; a Project Workspace-first UX still depends on the target entity model clarified on paper first (ADR-53 clarification). Unaccepted Company Knowledge behaviour stays disabled or excluded and no product design may rely on it; designs treat knowledge access as a placeholder capability.
7. **Not authorized:** implementation, image rebuilds, tests, deployments, model calls, JC or J2, pushing.

**Amendment (2026-12-04, after the evaluator's causal classification; supersedes item 4 and refines items 2 and 3).** The evaluator found no observed evidence that SOP version selection, applicability or the source-role labelling contributed to any of the four false confirmed defects; they were overstated missing elements (J1-A F-05, J1-B F-05) and compatible wording or actions treated as discrepancies (J0-B F-06 A-061, A-063). Requirement decomposition and semantic matching are plausible, unproven mechanisms.
- **C3** stays an architectural source-role improvement, not a demonstrated remedy.
- **Method:** requirement-level verification (elements, four statuses, no absence without coverage) and semantic and operational assessment (meaning over wording; planned, executed, evidenced and completed kept distinct; no confirmed defect without a material contradiction), mainly as reusable guidance in the existing `document-review` Skill plus one optional `elements` field on a finding. No new schema for semantic assessment, no new Skill, agent or rule engine.
- **S4:** two arms, S4-J0 (improved method, no knowledge) and S4-J1 (identical method, knowledge with C3 roles), two replicates each, fresh independently prepared fixture, frozen criteria. The protocol does not require an old-versus-new labelling arm: §8 row 1 puts the C3 decision after adoption, and row 5's labelling remedy is conditional on false defects from SOP text or version confusion, which was not observed. The labelling comparison stays a conditional follow-up if S4 evidence implicates it. Named deviations: the method is improved in both arms, and J1 differs by the knowledge set and its roles. The design does not isolate C3 or the method. Omission verification and semantic equivalence enter the S4 fixture as general failure classes.
- Stage 1 scores are not reopened. No JC or J2 without new supporting evidence. Details: [design note](research/c3-roles-and-element-verification-design.md).

**Amendment 2 (2026-12-04, owner approval and implementation authorization).** The design in `3654c1d` is approved and the minimum implementation is authorized and done locally (design note section 9). Resolutions: an invalid `elements` block keeps the existing fail-closed behaviour (raw output kept, no approval or revision from it); finding-level isolation is a Product Foundation improvement, not a validator redesign now. Unclear elements never downgrade a finding and the validator never rewrites `kind`. Task roles are chosen per selected source in the Judge source-selection area, for the current request only, never changing stored file metadata, preserved through confirmation, staging and run evidence. The two-arm S4 comparison (S4-J0, S4-J1; two replicates each; fresh independent fixture; frozen criteria) is approved with its recorded deviations. The F1 correction travels in the next normal echo deployment. Image rebuild (both agent images), deployment, paid evaluation, JC, J2 and push need subsequent authorization.

## ADR-57 S4 final disposition, Core System readiness closure and Product Foundation transition (owner decisions 2026-12-04)

**Sources:** the independent S4 evaluation and two-evaluator adjudication (developer-shareable summary outside the repository, `Mira-S4-Independent-Report-2026-12-04/developer-summary.md`; owner-only report, answer keys and sealed scoring material not accessed), the [S4 record §14](experiments/s4-integrated-evaluation-record.md#14-final-disposition-owner-2026-12-04), and the independently verified readiness corrections (limitations).

1. **Company Knowledge: adopted for the tested uploaded-document Judge path only.**
   - Both knowledge-enabled runs found 4/4 grounded procedural defects; both controls found 0/4.
   - All four runs kept factual and unsupported-item coverage. Both evaluators counted fewer false confirmed defects in every cross-arm comparison.
   - The tested combination is preserved as a whole: original Company Knowledge sources, task-specific source roles (C3), requirement elements and the improved review guidance.
   - No independent causal effect is claimed for any single component. No validated Company Knowledge use is claimed for other workflows.
   - No separate Clinical Core Skill or Think Consultation experiments.
2. **Overall S4 acceptance: WITHHELD.**
   - The VEILWATER required reply-route omission and the unmet DUSKMARSH selection requirement stand.
   - Owner adjudication of DUSKMARSH:
     - four distinct findings approved for change, plus two accepted without change;
     - six authorized locations correctly modified, unrelated content preserved;
     - findings accepted without edits do not count toward the six-to-ten changed-finding requirement.
   - Successful execution of the actually authorized revision scope is recognized, without acceptance credit for the selection requirement.
   - S4 is not rerun and its criteria are not relaxed.
3. **Core System readiness: closed.**
   - F1 (cancellation race; final correction `e645b88`), F2 (elements) and F3 (revision binding) were independently verified and closed.
   - Deployed echo version: `0e3ae6b9-d9bf-4c63-bb57-bff8a4283ab3`.
   - Product Foundation and feature development are approved with synthetic data in an internal testing environment, with human evidence review, approval and release checks.
   - Real clinical data and production use remain unauthorized.
   - Standing prerequisites:
     - the template-seeding activation prerequisite (`MIRA_SEED_SETUP` stays disabled);
     - the `agents` 0.34.1 launch-record upgrade verification;
     - the ADR-53 §6 real-data prerequisites.
4. **Evaluation limitations preserved:**
   - partial blinding;
   - deployment identity from capture time, not run start;
   - the four unexercised planned paths;
   - no same-input direct-model comparator;
   - L12's deviation (D2);
   - L13 diagnostic only;
   - all frozen scoring criteria and historical evidence.
5. **Required-content carry-forward.** The VEILWATER omission is a concrete document-production quality issue. The evidence-based diagnosis and the reusable correction (required-content contract, Writer rule, completeness ledger) are in the [Product Foundation plan §11](research/product-foundation-implementation-plan.md#11-required-content-correction-s4-veilwater-carry-forward). They go into the first document-production vertical slice, with focused acceptance.
6. **Transition.**
   - Core System correction work ends here.
   - Product Foundation proceeds as cohesive, user-facing vertical slices. The [implementation plan](research/product-foundation-implementation-plan.md) is proposed for owner approval before any implementation.
   - Studio remains the developer and evaluation environment.

## ADR-58 Product Foundation approval and slice 1 design (owner decisions 2026-12-04)

**Source:** owner message "Mira — Final Product Foundation Approval" (2026-12-04), approving plan `dcb462d` with clarifications. Implementation record: [plan §16](research/product-foundation-implementation-plan.md#16-slice-1-as-implemented-2026-12-04).

1. **Information architecture.** One common layout for CRA, PM and Admin with permission-aware navigation and role-appropriate default views, grouped into Workspace, Resources and Management where useful. Studio stays separate. No empty future pages. Backlog only (reconciled, unscheduled): Visit Window Calculator, Protocol Quick Reference, Protocol Screening Checklist, Protocol and ICF change comparison, Excel Log Reconciliation, Voice Memo to Work Record, Multi-format Information Output, Living Status Report, IRB Approval Letter Analysis.
2. **System of record.** One SQLite-backed Durable Object per organization (memberships, project records, document registry, work items, audit, usage); a minimal global directory (stable user IDs, auth-identity bindings, organization discovery, public institution identities). Authoritative authorization stays at the organization boundary. Conversation and Run Durable Objects stay separate; bytes stay in R2 with permission-checked access. The per-organization store is not dedicated physical infrastructure and not complete tenant security by itself. Schema versioning, stable IDs and export/migration capability; no sharding.
3. **Authorization.** Default deny. Organization admin gives no clinical access; platform operator gives no customer-content access. PM status alone cannot assign or obtain unblinded access: unblinding needs an explicitly authorized delegation and audit, never self-grant. Formal approval and issue closure depend on the project procedure and explicit authority, including for Reviewer/QA. AI execution, revision scope, content review, formal approval and external release are separately authorized; Think usage and paid execution are explicit, separate permissions, including for Viewer. The Cloudflare Access signed token is validated; membership is never inferred from an email address or domain.
4. **Tenant and scope integrity** at the product API, retrieval, agent tools, staging, execution, artifact publication and download. A pinned version does not override current access; re-check after membership or site changes and before executing a pending proposal; historical conversation context does not bypass revoked access; derived artifacts do not escape their sources' scope. Global data separate from tenant data; personal drafts and conversations separate from shared records, with promotion only by an explicit authorized action. Studio credentials cannot authorize product operations or retrieve tenant content.
5. **Slice 1 scope** ends with a reviewable, editable draft and an audited draft export, never represented as formal approval, issuance or transmission (formal approval and release: slice 2). Private conversation isolation is required; synthetic multi-account testing is authorized. Conversation lifecycle and revocation boundaries are defined now; deletion must exist before genuine multi-user use; a full management UI can wait.
6. **Per-role gate.** Implementation and local verification authorized. Think and Writer keep independent permissions, limits, approvals and accounting; exact request, source-version, proposal and template bindings are preserved; Think never authorizes paid Writer execution. Paid integration checks and live deployment need separate approval.
7. **Required-content correction** (plan §11): Worker-only; owner_reserved, to_resolve_from_sources and specified stay distinct, and planner non-inspection never becomes an owner reservation; evidence-supported values, Writer-reported inclusion, document verification and human review stay distinct (the ledger is not proof); verified-but-omitted content and unresolved mandatory fields surface before any completion or release claim; draft export is allowed with explicit limitations; no new agent, no broad validation framework.
8. **Acceptance:** focused tests for authorization, tenancy, version identity, context and execution boundaries, including negative isolation across users, projects, sites, admin roles and synthetic organizations, revocation and derived artifacts; lifecycle and accounting contracts, S4 evidence and Studio behaviour preserved. Out of scope: portfolio analytics, custom roles, billing, connectors. Template seeding stays disabled; real clinical data and production use stay unauthorized; no Core System re-evaluation or S4 rerun.

## ADR-59 IRB Watch integration direction and authentication provider (owner decision 2026-12-04)

**Source:** owner message "Mira — Additional Product Architecture Decision: IRB Watch Integration" (2026-12-04). A long-term product and integration decision; **not** an expansion of slice 1.

1. **Authentication.** Cloudflare Access stays Mira's initial authentication provider. Mira keeps its own stable user identities and auth-identity mapping and manages organization memberships, project roles, site assignments and application permissions itself. Supabase Auth is not introduced into Mira. Provider portability is preserved for SaaS expansion.
2. **IRB Watch becomes an independent Institution Data Service.** It keeps institutional website monitoring, automated collection, document version history and change detection, institution metadata (notices, forms, regulations, schedules), collection health and operational administration, and its Supabase-backed infrastructure. Mira becomes the primary user-facing clinical research application. The IRB Watch frontend stays operational until its user-facing capabilities are implemented and validated in Mira; it may then be retired while the collection backend and administration remain.
3. **Information architecture.** My IRB joins the long-term global navigation and feature inventory (followed and assigned institutions, directory and contacts, notices and updates, forms and version history, review schedules and deadlines, personal subscriptions and notification preferences, contextual assistant). Project › Regulatory / IRB stays the separate study-specific workspace. Both reference the same Institution identity and Institution Knowledge without duplicating institutional data.
4. **Data ownership.** IRB Watch is authoritative for collected institutional information. Shared institutional information permitted for reuse: IRB Watch. Organization-private institution knowledge: the Mira organization. Study and site regulatory records: the Mira project. Personal subscriptions, read states and notification preferences: user-scoped in Mira. The IRB Watch repository is not copied into Mira; original external identity, version, provenance, collection and effective dates and digests are preserved where available, and the exact source version is pinned and reproducible when used in an authorized task.
5. **Two independent authorization boundaries.** Mira user → Mira server authorization → IRB Watch Connector → authenticated read-only Institution Data API → Supabase. IRB Watch authorizes Mira as a service (least-privilege read-only role behind the API; grants, RLS and Storage controls as appropriate; no broad `service_role` or unrestricted secret; no IRB Watch user accounts, internal administrative records or collection credentials exposed; collection write permissions kept separate). Mira authorizes individual users with its own organization, project, site and action permissions: shared institutional information is available to authorized members regardless of site assignment; project IRB records follow project and site authorization; organization-private knowledge stays tenant-isolated; following and subscriptions are not clinical-data authorization boundaries; agents reach institutional information only through controlled server-side tools. Mira's membership model is not duplicated in Supabase.
6. **When implemented (later):** inspect the existing IRB Watch schema, APIs, RLS and Storage; establish a narrow, versioned read-only service contract; verify service authentication, least privilege and version retrieval; keep collection and frontend compatibility during transition; add controlled Think discovery tools and pinned original-source staging for Harness and Judge. Nothing is assumed about the current IRB Watch implementation.
7. **Now:** recorded only. No My IRB, no IRB Watch or Supabase RLS changes, no user migration, no frontend retirement.

## ADR-60 Shared product foundation and Cloudflare account portability (owner constraints 2026-12-04)

**Sources:** two owner clarifications of 2026-12-04 to the approved Product Foundation implementation. Architectural and deployment constraints, not slice 1 scope.

1. **Shared foundation, not per-feature systems.** Vertical slices extend one product foundation. Knowledge and operational records added later must be reusable by existing features: for example, slice 3 contact logs, approved operational records, open issues and monitoring history become usable context for slice 1–2 document production and review; IRB Watch Institution Knowledge becomes usable by drafting, review, project Q&A and monitoring; future EDC, email and NAS integrations extend the information and tools available to existing capabilities.
   - Keep document-based knowledge and structured operational records distinct; do not force everything into documents, embeddings or one database.
   - Think discovers authorized information through extensible tools; Harness and Judge receive the relevant original sources or attributable structured evidence.
   - Common authorization, provenance, version identity and applicability contracts apply to every domain. Adding a domain or connector must not require redesigning existing features (source-specific tools and workflow validation may still be needed).
   - No future connectors, speculative abstractions or unavailable knowledge domains are implemented now. Slice 1 already routes every source through one registry identity (organization, document, immutable version, digest, scope, derivation) and one authorization check, which later domains reuse.
2. **Cloudflare account portability.** Mira will move to a company-owned Cloudflare account by a **fresh deployment**, not an automatic migration of historical Studio state.
   - No account ID, gateway ID, resource identifier, domain or authentication setting in application logic or the product domain model; account-specific configuration and credentials stay in Wrangler configuration, variables and secrets per environment.
   - Development, staging and production stay independently configurable; a fresh environment (Workers, Durable Objects, R2, Containers, AI Gateway, Access) must remain provisionable. Mira's user and organization identities are independent of the account and of the authentication configuration.
   - The resources to recreate are listed in [development.md](development.md#fresh-environment-in-another-cloudflare-account-portability-inventory).
   - Historical evaluation evidence and existing development resources are preserved. No transfer, cross-account deployment, billing change, data deletion or credential rotation without separate authorization.

## ADR-61 Safe application updates while users are active (owner operational constraint 2026-12-04)

**Source:** owner message of 2026-12-04 on Mira's future company deployment. Operational requirements; not a deployment management platform and not new infrastructure. Procedure and platform facts: [development.md](development.md#safe-updates-while-users-are-active-operational-requirements).

1. **Separate environments.** Development and future production stay independently configurable, each with its own Worker, Durable Object namespaces, R2 bucket, Access application, gateway configuration and credentials (ADR-60).
2. **Backward compatibility** across the page, the product API, Durable Object schemas and RPC, and the agent runtime, for as long as an older version may still be running. Worker and Durable Object versions can briefly differ after a deploy, and an active object may keep its previous code for its deferral window. SQLite schemas only move forward through versioned, additive migrations; stored records keep their optional fields (old records without new fields stay valid).
3. **No unnecessary container rollouts.** Worker-only changes deploy without a container rollout; an image change is its own, deliberate rollout deploy (existing procedure).
4. **Run provenance.** Each run records the admitting Worker version and its execution configuration (`deployment` in the run record, from 2026-12-04), alongside the existing agent image expectation and observation, model, runtime, Writer instruction version and pinned inputs.
5. **Integrity across interruptions.** Run integrity, artifact integrity (digests and signatures) and cost accounting (reservations, idempotent settlement, uncertain flags) must hold when a deploy, a deferral timeout or a runtime restart interrupts a run.
6. **Drain for runtime-affecting production deployments (requirement; not built).** Before a deployment that changes the agent runtime, images or run lifecycle, new AI executions (Think turns, Writer, Judge and Revision starts) must be refusable while existing runs finish and settle; then deploy; then reopen. The intended shape is one environment variable checked at the existing admission points (the Think gate and the production/run start gates), not a new service.
7. **Rollback does not roll back data.** A Worker rollback restores code only: Durable Object storage, applied SQLite migrations, R2 objects, run records and ledgers stay as written. Every migration must be readable by the previous code version, or the rollback is unsafe.
8. **Platform behaviour was reviewed (2026-12-04)** and is reflected in the procedure: Durable Object deferred code updates (default since 2026-10-30, `max_delay` 300 s, best effort) and Container rollouts (Mira's containers use the `durable_object` scheduling policy, so running containers keep their image; a new image map applies on the next start).

**Accepted (owner, 2026-12-04)** together with the run-start provenance of `c8d3802`. The documented requirements suffice for the current development stage. The drain gate (§6) and verification of a deployment during an active run are prerequisites for future operational use, not blockers for synthetic slice 1 acceptance. Follow-up in the slice 1 pre-acceptance corrections, without a new provenance subsystem: Think request records carry the admission identity (`config.deployment`), Writer/Judge/Revision run records and Think requests record the Worker version that recorded the terminal outcome (runtime continuity, distinct from admission), and Organization usage rows record the Worker version that first recorded them (schema v2).

## ADR-62 Slice 1 review corrections PF-01–PF-11 (2026-12-04)

**Source:** independent review of `f4d29b8` against `dcb462d` (overall FAIL) and the owner disposition of 2026-12-04: all eleven findings must be resolved before controlled synthetic product acceptance; the approved architecture stays unchanged; focused correction round only. Closure report and evidence: [review corrections](research/product-foundation-slice-1-review-corrections-2026-12-04.md). Code: `16e88bf`. **Status: corrections implemented locally, independent closure verification pending; slice 1 not accepted.**

Contracts adopted. They are coherent ownership and authorization contracts, not route guards.

1. **Ownership is decided from records, never from storage prefixes or requests.**
   - Operator routes classify a case or run as tenant, Studio, absent or unknown. They refuse tenant cases as unknown and refuse **unknown** with 503.
   - The Document Agent derives its input boundary from the run's own case record and enforces it itself.
   - Direct operator tasks stage only operator uploads.
2. **Organization ownership confers no content authority.**
   - The portability export is owner-only and allowlisted.
   - Content-bearing records appear only where the owner could read them through the ordinary APIs.
   - Audit targets and details appear only where the owner may audit.
3. **One agent-boundary authorization (`agentAccess`)**, re-checked:
   - at Writer admission (immediately before the reservation) and after dispatch (cancel on refusal);
   - at Writer staging, Think staging and every Reader step;
   - at product response delivery.

   Access-reducing changes lock affected conversations eagerly and permanently. Already-delivered content is not withdrawn; Think turns cannot be cancelled and are refused at staging.
4. **Drafts leave Mira only through the audited export.**
   - `draft.export` and the DRAFT filename are required.
   - Bytes are verified against the registered version (size and SHA-256).
   - Attempt, denial, issued response and failure are recorded separately.
   - Reviewers without export permission get a read-only text view.
5. **Membership lifecycle:**
   - invitations expire (7 days) and are revocable, checked in the accepting transaction;
   - Directory discovery is repairable;
   - status changes are authorized against the stored role;
   - reactivation restores organization membership only;
   - a project keeps an active PM (designation is the recovery path); the platform may reinvite an owner only when none is active.
6. **Usage is derived, not stored.** Organization usage is computed from the case ledgers, which are the authoritative settlement records. It separates bookings, executions, settled known spend, unknown spend (never zero) and reconciliations. Blinded material is audited where agents actually stage or read it.
7. **Execution confirmation binds an execution contract** (`mira.execution-contract/1`):
   - the proposal and inputs, the template, the required-content contract, the effective instructions, the model and runtime, the policy and the limits;
   - by digest, displayed before confirmation; any change needs renewed confirmation;
   - the approver is recorded with the reservation;
   - admitted, duplicate, refused and confirmation-required starts are audited;
   - Product exposes abort and retry; deleting a conversation cancels its active Writer runs.
8. **Required content:**
   - product proposals declare a contract (an empty one needs a rationale);
   - specified values are checked against the approved value;
   - missing, invalid or contradictory evidence always needs attention;
   - an explicit contract is not proof that every requirement was identified.
9. **DOCX inspection** counts only visible text, is bounded per part and in aggregate, and reports incomplete inspection as such.
10. **Product recovery and activity:**
    - a metadata-only activity inventory that fails closed is part of the mode script's quiescence check;
    - product recovery keeps coupled settlement;
    - a Think entry is reconciled only through its paired request/case/experiment path.
11. **Deployment recipes:**
    - explicit `product-echo`, `product-think` and `product-live` presets with a local configuration contract; the existing echo, think and live recipes are unchanged;
    - the Product isolation level is reported by the Worker; **rollback floor 2** once Product data exists.

**Rollback floor (owner decision 2026-12-04):** Product Isolation Level 2 is the minimum rollback floor for any environment once Product data exists. It is a minimum security compatibility requirement, not a guarantee that every Level 2 deployment is compatible with future persisted schemas: each rollback target must also read every schema and record shape already written (ADR-61 §7). The restriction applies to every deployment and rollback path: `scripts/mode.mjs`, `wrangler deploy`, `wrangler rollback`, the Cloudflare Dashboard (deployments, versions, gradual rollouts) and any CI or other path. Only `scripts/mode.mjs` checks it automatically.

Dependency cleanup incident (recorded 2026-12-04): see the [closure report](research/product-foundation-slice-1-review-corrections-2026-12-04.md#dependency-cleanup-incident-2026-12-04).

Not changed: the architecture, Studio behaviour, the Think and paid gates (`gate.ts`, `think-gate.ts`), budgets, the deployed echo environment, and E1/S4 evidence. Deferred:
- drain gate;
- deploy during an active run;
- conversation storage purge;
- rate limiting;
- Evidence Inspector, Today's Tasks, Work Session platform and Interactive Task Resolution;
- orphan sweep for never-registered draft bytes.

## ADR-63 Slice 1 closure corrections, contract level (2026-12-04)

**Source:** the independent closure verification of `16e88bf` (FAIL: PF-01–PF-11 partially closed; new High findings CV-01–CV-03) and the owner's instruction to correct at the contract level with existing mechanisms. Report and evidence: [closure corrections](research/product-foundation-slice-1-closure-corrections-2026-12-04.md). **Status: implemented locally; targeted independent verification pending; slice 1 not accepted.**

Contracts (amending ADR-62):

1. **Linearization point.**
   - Every authorization decision is a synchronous OrganizationStore decision.
   - Access reductions lock conversations in the same transaction as the change. Locks never reopen, so they act as the durable authorization generation.
   - Content-bearing responses are decided after their last I/O, with no await after the decision.
   - Cross-object RPC and container I/O are not serialized. Running Writers are cancelled by the guard (`writer.continue`, persisted intent). Think turns are refused at staging.
   - Nothing delivered is withdrawn retroactively.
2. **Delivery and issuance.**
   - The product delivery fence applies to every status.
   - Draft and version issuance (`/content`, `/export`, `/review-text`, `/meta`) is decided by `OrganizationStore.issue()` after byte verification. The decision and its audit are made together.
3. **Audit and export.** A referenced record is shown only when the actor could reach it now. Private conversation linkage is shown only to that conversation's owner.
4. **Legacy ownership is positive.**
   - Operator routes and agent methods act only on a run whose record exists, carries no tenant, and whose case is positively Studio.
   - The agent re-checks in the same object. An absent run is unknown.
5. **Membership.**
   - Schema v4 removes stale grants of removed members.
   - Membership mutations, their audit and their locks share one transaction.
   - Reactivation clears leftover grants, and a role change clears unblinded access.
   - **Organization-level PM designation is removed (CV-01). Admin status never authorizes access to existing project content.**
   - Recovery of a project with no available PM needs a separately authorized procedure; none exists in Slice 1.
6. **Writer reconciliation needs terminal evidence or an irrevocable withdrawal of dispatch authority (CV-02).** `DocumentAgent.withdrawDispatch` provides the withdrawal, and an unreachable agent counts as active.
7. **Think paired reconciliation is one binding, persisted decision.**
   - The request, case and experiment ledgers converge on it, and inconsistent states are refused.
   - Interrupted applications are resumable and idempotent.
8. **Activity is required for every Product-capable environment,** including older Product code and legacy mode transitions. It stays metadata-only and fails closed.
9. **Usage.**
   - `aborted_before_start` (confirmed, $0) is a non-execution.
   - Authorization (`blinded.access_authorized`) is distinct from actual use (`blinded.agent_staged` / `blinded.agent_read`). Agents record use after it happens and stop without the record.
10. **The execution contract** includes the effective reservation and the run deadline.
    - The reservation is validated in its own transaction; a change needs renewed confirmation.
    - The agent runs only the admitted runtime, model and deadline.
11. **Required-content evidence** is validated against each item's approved sources. `specified` items must cite sources, and a disallowed citation needs attention.
12. **DOCX visibility** follows direct properties, then character style, then paragraph style (with `basedOn`), then `docDefaults`.
    - Uncertain text is excluded and reported as incomplete.
    - Every decompression attempt debits the aggregate budget.
13. **Deployment.**
    - Product presets disable template seeding explicitly, and the deployed status must confirm it.
    - `product-live` requires configured credentials (a boolean only).
    - `scripts/mode.mjs` decides target compatibility *before* deploying or rolling back: floor 2, and the target reads the persisted schema. Unknown fails closed.
    - The Dashboard, Wrangler and CI are restricted by procedure only.
14. **Reader (CV-03).** The Product authorization RPC is bounded by the remaining deadline. Deadline, closure and lease are checked again after it, before each protected action.

Not changed: the architecture, Studio behaviour, `gate.ts`, `think-gate.ts`, budgets, the deployed environment, and E1/S4 evidence. No dependency was added.

## ADR-64 Slice 1 residual contract corrections (2026-12-04)

**Source:** the independent targeted residual closure verification of `369f37d` (FAIL: PF-02, PF-03, PF-06, PF-07, PF-08, PF-10, PF-11 and CV-03 residual; new N-01–N-03) and the owner's instruction to fix them at the authoritative boundaries. Report and evidence: [residual corrections](research/product-foundation-slice-1-residual-corrections-2026-12-04.md). **Status: implemented locally; independent verification pending; slice 1 not accepted; no finding declared closed.** PF-01, PF-04, PF-05, PF-09, CV-01 and CV-02 are unchanged.

Contracts (amending ADR-63):

1. **Cross-cutting invariants.** Product and lifecycle code follows invariants I-1 to I-8 ([architecture](architecture.md#product-foundation-approved-2026-12-04-slice-1-implemented-closure-corrections-adr-63-pending-targeted-verification), [review checklist](development.md#product-contract-invariants-adr-64)):
   - validate before irreversible mutation;
   - re-decide authorization after external I/O, with durable invalidation;
   - bounded enforcement that fails closed;
   - merge, never overwrite, lifecycle state;
   - one canonical value and one atomic claim;
   - audit effects, not intentions;
   - one derivation of effective settings;
   - unknown is not absence.
2. **Recovery (PF-02, N-02).**
   - A Writer recovery is validated against the named case's ledger (the entry exists, its role is Writer, and the ledger's reconcile rule accepts the input) before any dispatch withdrawal.
   - `withdrawDispatch` is bound to `{caseId, runId}` and writes nothing on a mismatch.
3. **Execution authorization generation (PF-03).**
   - OrganizationStore schema v5 adds `conversations.exec_gen`.
   - Losing `execution.approve` increments it in the membership transaction.
   - Writer checks carry the admitted generation, so a revoke-then-restore never revives an admitted run.
   - Writer starts re-check after input reads and before submission. Think staging re-checks before each source read and write.
4. **Writer guard (N-01).**
   - Each tick runs cost, then deadline or budget abort, then escalation, then authorization.
   - Every external call is bounded.
   - Guard state is merged and the first abort is kept.
   - Authorization that stays unanswered for 4 passes fails closed.
5. **Think reconciliation (PF-06).** The amount is canonical at 1e-6. The decision is claimed after the last asynchronous read in one synchronous, conditional write. A loser is refused without mutation, and same-amount callers use the winning decision.
6. **Staging audit (PF-07).** Only identities returned by the staging operation are recorded.
7. **Effective settings (PF-08).**
   - `runtime/writer-settings.ts` is the single derivation.
   - The complete admitted settings (runtime, model, turn cap, tool profile, disallowed tools, image mode, deadline, reservation, generation) are passed and persisted.
   - A mismatch is refused at start and at staging.
8. **DOCX (PF-10).** `vanish` specified at more than one style level, or over a hidden default, is uncertain (excluded and reported).
9. **Deployment target (PF-11).**
   - The preflight binds the inspected host to the target by version identity (`wrangler deployments status --env dev`).
   - "No Product" needs a bound version that reports no isolation level and the Worker's own JSON 404.
   - Anything else fails closed. A rollback target must read schema 5.
10. **Reader (CV-03, N-03).** The post-parser audit is bounded inside the reader lifecycle. Authorization, deadline, closure, cancellation and lease are re-checked before a reading is returned.

Not changed: `gate.ts`, `think-gate.ts`, budgets, Studio behaviour, the deployed environment, and E1/S4 evidence. No dependency was added.

## ADR-65 Slice 1 simplification-first corrections (2026-12-05)

**Source:** the independent verification of `9b93121` (FAIL: PF-03, PF-06, PF-08, PF-10, PF-11, N-01 and N-02 partially closed; two new defects) and the owner direction "Simplify Before Correcting" (prefer removing or restricting a path over adding guards; no new lifecycle framework or recovery subsystem). Report: [simplification corrections](research/product-foundation-slice-1-simplification-corrections-2026-12-05.md). **Status: implemented locally; independent verification pending; slice 1 not accepted; no finding declared closed.** PF-02, PF-07, CV-03 and N-03 (closed by that verification) and the earlier closures are unchanged.

Decisions (amending ADR-64):

1. **Removed paths:**
   - the pre-submit authorization RPC;
   - Writer admission reads of Product registry sources (registry size and digest are authoritative; staging is the only, verified read);
   - Think's pre-staging text inspection of Product sources;
   - the `/api/app/me` 404 heuristic in the deployment preflight.
2. **Execution lifecycle.**
   - A conditional dispatch claim after the dispatch commit: a terminal run or a recorded cancellation wins, so the prompt is never submitted and the record is never overwritten.
   - Product user cancellation is allowed only in the run's authoritative `running` state (`DocumentAgent.userAbort`); the UI offers it only then.
   - System cancellation (revocation, deadline, budget, deletion) is unchanged. Duplicate starts stay prevented by the deterministic run id.
3. **Authorization at result boundaries.**
   - The admitted generation is stored with the booking (`audit.approval.execGen`). First publication (`OrganizationStore.publishDraft`) and blocked-result text delivery are decided on it.
   - Writer staging authorizes before each source read.
4. **Recovery.**
   - Known measured Think spend is immutable; a failed delivery is retried with the known amount.
   - Recovery fields are typed at the HTTP boundary.
   - The Studio generic route keeps Writer, Judge and Revision recovery. The Product route stays Writer and Think only.
5. **Product execution settings.** A paid Product run uses only the digest-pinned prebuilt Writer image. The exact image is part of the confirmed contract, and the agent refuses any other. Studio experimentation is unchanged.
6. **Document inspection.** An unresolved style chain (traversal limit or cycle) is Unverified. No further Word semantics are added; the inspection remains a limited text-presence check.
7. **Deployment.**
   - A target is identified by version binding.
   - A target reporting no Product isolation level is refused unless the owner explicitly asserts it holds no Product data (`--no-product-data`). The assertion never overrides the binding.
8. **Guard.** The usage probe is bounded. A stalled sample is unavailable usage (the existing policy), and time-based enforcement always runs.

Not changed: `gate.ts`, `think-gate.ts`, budgets, Studio behaviour other than recovery-input typing, the deployed environment, and E1/S4 evidence. No dependency was added.

## ADR-66 Final PF-03 result boundary corrections (2026-12-05)

**Source:** the independent verification of `32488bf`/`c38cdee` (eight of nine closed; PF-03 partial: Think could consume an unpublished Writer result, and blocked-report delivery was checked per report) and the owner direction "Final PF-03 Result Boundary Correction". Report: [final PF-03 corrections](research/product-foundation-slice-1-final-pf03-corrections-2026-12-05.md). **Status: implemented locally; targeted independent verification pending; PF-03 not declared closed; Slice 1 not accepted.**

1. **Product Think sees production status only** (`proposalId`, `output`, `state`). No draft, brief, notes, findings or required-content report reaches Think; a draft selection is refused.
2. **No Reader access to produced drafts in a Product case.** `authorizeProducedArtifact` refuses every Product case.
3. **No raw prior-draft reuse in a Product case.** Think refuses `previousProposal`; the Studio contract and start refuse such a proposal (also one saved earlier).
4. **Blocked-result text is issued under one final organization decision** for the assembled response; every report's admitted generation is compared with that decision's generation; one serialization, no later await.

No new authorization subsystem. Studio behaviour unchanged. Published Product drafts stay available through the registry. Future revision builds on the Product document lifecycle.

## ADR-67 Complete the PF-03 simplification (2026-12-05)

**Source:** the independent verification of `3b4603c`/`a2b1eaa` (two gaps: Product Think computed status through the full result, which loads unpublished reports; a conversation denial at the final check still returned other conversation content) and the owner direction "Complete the PF-03 Simplification". Report: [complete PF-03](research/product-foundation-slice-1-complete-pf03-2026-12-05.md). **Status: implemented locally; targeted verification pending; PF-03 not declared closed.**

1. **Status before content.** `productionResult()` is split into the existing classification (`classifyProduction`) and the content loading. `productionStatus()` returns the classification only. Product Think refuses a selection before any lookup and otherwise returns status from `productionStatus()`. Studio is unchanged.
2. **One final decision for the entire response.** The conversation view's closing checks (the delivery fence and the separate `agentAccess("delivery")`) are replaced by one final `conversationAccess`, which now also returns the execution generation. A denial returns only the denial. An allowed conversation keeps its content and withholds reports whose admitted generation differs. The response is serialized once. One RPC fewer; none added.

## ADR-68 Slice 2, increment 1: Company Knowledge library (2026-12-05)

**Context.** The company account is not yet available, so Slice 1 deployment and owner acceptance are pending. The owner directed Slice 2 development to continue on a separate branch (`slice-2`), with Slice 1 (`1406664`, deployment preparation `e950981`) kept deployable on `main`. Slice 2 (plan §10) starts with "Knowledge › Company: an organization-scoped, versioned Company Knowledge library managed by organization Admins" (§7).

**Decision: the smallest end-to-end increment, built on the existing registry and agent paths.**
1. **Company documents are registry documents** with scope `organization`, domain `company` and project `''`. Their kinds are `sop`, `working_file` and `template`. They live under the same `org/<orgId>/d/<doc>/<version>/<name>` keys, with immutable versions, the digest checked at upload, and the same streaming upload helper as project documents. There are no new tables. OrganizationStore schema v6 is additive: `documents.applicability`, `documents.retired_at`, `versions.effective_from`, `versions.change_note`.
2. **Access.** Every active organization member reads Company Knowledge; it is never blinded or derived. Owners and admins manage it (new organization action `knowledge.manage`): register, add a version, retire or restore. Its events are organization-level audit entries (project `null`).
3. **Applicability is a free-text statement plus an effective date per version.** No SOP normalization and no field-by-field template mapping: the agents read and apply the documents.
4. **Use in work: by reference, pinned.** When a conversation starts, the user may select the current version of any non-retired company document alongside project documents. From then on it is an ordinary conversation source: Think staging, the Reader, the Writer (a company template is a template) and every Slice 1 authorization boundary apply unchanged. A company source carries a label (kind, title, version, effective date, applicability) into Think's catalog (`sources.txt`) and into the Writer's brief. Retiring a document stops new selection only; conversations that pinned a version keep working.
5. **Judge and formal review integration is deferred** to the Slice 2 review workflow. It builds on registered Product drafts (the authorized document lifecycle), not on raw Writer artifacts (ADR-66).
4a. **Correction after the owner's review (2026-12-05).**
   - A new conversation may select only the *current* version of a company document. A stale page gets a 409 with a refresh instruction, and the UI offers a refresh.
   - This is a constraint of today's picker, not a prohibition on historical versions: they stay readable, and existing conversations keep the version they pinned.
   - Effective dates must be real calendar dates (`2026-02-30` is refused).
6. **Local browser preview.** `npm run product:preview` runs the real Worker under the existing Node shim (as `test:product` does), with synthetic seed data, local stand-in Access identities and stubbed Think and Writer. It binds to 127.0.0.1 only and keeps data in memory. It is a development aid, not a deployment path.

**Deployment note.** Schema v6 exists only on `slice-2`. A Slice 1 environment that later receives this code migrates additively, and `scripts/mode.mjs` then refuses older targets (schema floor), as designed.

## ADR-69 Slice 2, increment 2: formal review requests and queues, and the agent-driven knowledge direction (2026-12-05)

**Context.**
- The owner accepted the Company Knowledge review (ADR-68). The stale-picker and calendar-date corrections were made (ADR-68 §4a).
- Two directions from the owner:
  - proceed with the planned Slice 2 review workflow (plan §10: "review requests and queues in My Workspace and the PM review queue", formal approval by Reviewer/QA);
  - record a product direction on document discovery.

**Decision 1: product direction (owner, 2026-12-05).**
- Manual document selection and explicit task-role assignment are **temporary interaction mechanisms**, not Mira's intended primary workflow.
- Users should be able to describe a CRA task conversationally. Think finds the accessible Company Knowledge, Project Knowledge, Institution Knowledge and Operational Records; identifies and inspects the relevant documents; reasons about their applicability; and decides each document's task-specific role.
- Roles are **contextual**, never permanently assigned to files.
- Discovery and interpretation are agent-driven, using the existing registry, Reader and retrieval capabilities. **No** exhaustive deterministic SOP-applicability or document-role classification engine.
- Manual selection remains an optional way to direct the agent.
- The current picker's "current version only" rule is a constraint of that picker, not a prohibition on historical versions in appropriate clinical contexts.
- This increment does **not** build autonomous discovery. It avoids anything that would block it: a review request carries only the draft version and an optional free-text scope, never a reference list or per-file roles.

**Decision 2: formal review requests (the smallest end-to-end review workflow).**
1. **Request.**
   - A holder of `draft.share` who can read a **shared** draft version requests its formal review, with an optional scope.
   - The request pins the version id and SHA-256. A personal draft must be shared first, and a version has at most one open request.
2. **Decide.**
   - A Reviewer/QA (new project action `draft.approve`, reviewer role only) who can read the version decides it once:
     - **approved**: formal approval of that exact version. It is *not* release, issuance or transmission, and the draft keeps its draft notice;
     - **changes requested**: a reason is required.
   - The requester and the draft's author cannot decide. The requester may withdraw an open request.
3. **Queues.**
   - My Workspace shows requests the user can decide or made.
   - The project's Reviews tab shows the project queue.
   - Every request is filtered through the ordinary version read check: site scope, blinding, personal scope and membership. A request on an unreadable version is invisible and returns 404.
4. **Audit.** `review.request`, `review.approved`, `review.changes_requested` and `review.withdrawn` are project audit events whose target is the version. The organization export includes requests on versions the exporting owner can read.
5. **Schema.** The same unreleased v6 step adds the `review_requests` table. v6 exists only on `slice-2`.

**Decision 2a: corrections after the independent review (2026-12-05).** The independent review confirmed the design and raised two material findings, corrected in `2af24dd`:
1. **Pending work stays visible.** A queue is an operational workspace, not a history list. Open requests come first; the display limit (200) is applied only after the version read check and queue eligibility, so newer closed or unreadable requests cannot hide actionable open requests. The full history of one version stays on the draft. The same queries and authorization are reused; no new queue subsystem.
2. **Consistent approval status.** Point 2 above ("the draft keeps its draft notice") is superseded: the unconditional "Not approved" notice contradicted an approved version. The notice (draft page, read-only text, export header) now follows the version's own latest formal review decision for its exact digest: approved ("Formally approved (this exact version). Not released, issued or transmitted."), changes requested, or the draft notice. Draft creation, review, changes requested, formal approval and release remain distinct; approval is still not release, issuance or transmission. No lifecycle subsystem was added.

**Decision 2b: no ordinary new request on an approved version (owner, 2026-12-05).** An ordinary review request on a version that is formally approved (same id and digest) is refused (409); the approval record and its exact version binding are preserved, and new versions get their own requests. An explicit approval withdrawal or reopening workflow, for issues found after approval, is deferred to the release and document lifecycle discussion. No lifecycle subsystem.

**Monitoring Companion (owner, 2026-12-05).** A planned workflow-oriented feature group, not a separate agent or subsystem: monitoring preparation, visit support, MVR and Follow-up Letter production, findings and issue management, follow-up action tracking and next-visit preparation, reusing the Knowledge, Conversation, Document Production, Review, Contact Log and Task/Issue capabilities. Scope to be set through CRA workflow simulations; nothing implemented ([feature documentation](features/operational-records.md#monitoring-companion-planned-feature-group)).

**Judge-assisted review** waits for an independent product and architecture assessment before its implementation direction is decided.

The local preview now seeds a readable synthetic DOCX follow-up letter (`scripts/lib/synthetic-docx.mjs`) instead of Markdown. Living feature documentation was established in [docs/features](features/README.md).

**Deferred (next increments):**
- Judge-assisted review on a request: the ADR-57 uploaded-document path applied to the registered draft, with Company Knowledge found by the agent, not listed by the user;
- the Evidence Inspector for findings, location approval, revision and independent re-review;
- release;
- the autonomous discovery workflow itself.

The local preview seeds a shared draft with an open request, so the review flow can be tried in a browser.

## ADR-70 Slice 2: agent-driven knowledge discovery and Product Think instructions (owner decisions, 2026-12-05)

**Context.** The independent product and architecture assessment (advisory, [report](reviews/2026-12-05-independent-product-architecture-assessment.md)) found the architecture sound and the next priority in practical agent intelligence: a CRA had to select every document before a conversation could start, every selected document was forced into every Writer proposal, sources were fixed once the conversation started, and Product turns used the Studio prompt. The owner approved the minimal extension below, decided against the three CRA workflow simulations: (A) a Follow-up Letter without selecting documents; (B) conversational monitoring preparation without a Writer run; (C) a conversation that turns from monitoring preparation to a protocol-deviation assessment and then to a document.

**Decision 1: manual selection is starting context.** Documents the user selects when starting a conversation are user-directed starting context, not mandatory Writer inputs. Think considers them first for the first request, stays free to discover more, and may reuse them later when relevant. Nothing is forced into a Writer execution: the Product ask no longer sends a designation (the Studio designation mechanism is unchanged). An explicit user instruction to use a document is respected, subject to authorization and applicability; when a document looks inappropriate the agent says why. Think decides task-specific relevance and roles. No priority-ranking or document-selection subsystem.

**Decision 2: Mira-produced drafts are not discoverable.** Drafts are excluded from the catalog and cannot be connected (they also cannot be selected at the start). The restriction on Think reading unpublished raw Writer output is unchanged (ADR-66). Self-review, formal review and revision will work on authorized registered draft versions through Judge and Revision. Making legitimately issued Mira documents discoverable without re-upload is deferred to the document lifecycle.

**Decision 3: up to 60 connected versions; five distinct states.** A conversation connects at most 60 distinct document versions (selected and found together). The states stay distinct:
- *visible in the catalog*: metadata only (`OrganizationStore.discoverDocuments`); visibility grants no content access and adds nothing to the conversation;
- *connected*: a conversation source (`conversation_sources`, append-only, with `origin` user or agent and `added_at`; schema v7). Only a connected version passes `agentAccess`, so the existing authorization, revocation lock and Writer admission apply unchanged;
- *inspected*: content Think actually read in a turn (the turn's read and Reader records), never inferred from opening;
- *used as evidence*: what the reply or brief cites;
- *Writer input*: the task-specific subset in a proposal, pinned by name and digest at the existing proposal and execution approval boundary.
A product turn stages nothing at its start; Mira opens what the task needs (per-turn limit: 8 text sources, 16,000 bytes). At the limit the agent and the user are told why; no source is evicted or replaced, and a second version of a file name gets a version suffix. Earlier versions, turn catalogs and execution provenance are preserved: each turn's booked catalog only grows while that turn runs, and a saved proposal never changes. (A draft's lineage is set by the correction P1 below.) The conversation-lock policy is unchanged (losing access to any connected source locks the conversation); its usability will be judged from owner and CRA feedback.

**Decision 4: audit attachment and opening, not search.** `conversation.source_attached` (version, document, name, origin) when Mira connects a version; `conversation.source_opened` with `access` `text_staged` (text placed in the turn workspace) or `reader` (an original made available to the Reader) when Mira opens one. Searches are not audited. Opening is not inspection: inspection stays in the turn's read and Reader records, and blinded staging and reads keep their PF-07 records. Exact versions stay attributed for evidence and approved Writer inputs. No agent activity tracking platform.

**Implementation.**
- `OrganizationStore`: `discoverDocuments` (project documents and Company Knowledge the user can read now; current versions, or every version and retired company documents with `includeHistory`; drafts excluded), `attachSource`, the shared `#usableSource` rule for selection and attachment, a source label for project documents, `CONVERSATION_SOURCES = 60`, empty-start `createConversation`, schema v7.
- Case ledger: `addProductFile` is append-only after a conversation has started; an identical entry again is a no-op; product case files carry `versionId` and `origin`.
- `ProjectAgent`: product-only `findDocuments` and `openDocument` tools; on-demand staging (`stageWorkspaceSource`) under an audited authorization for that source and the existing re-check before the read and before the workspace write; the turn's booked catalog grows as versions are connected; product instructions (`PRODUCT_INSTRUCTIONS`) for organization cases only. Studio turns keep `WORKSPACE_INSTRUCTIONS`, their staging and their designation.
- Product API and UI: no designation on ask; draft lineage from Writer inputs; optional selection when starting; connected documents with version and "내가 선택" / "Mira가 찾음"; per turn, the documents Mira opened and the ones it read.

**Verification (developer only).** Product contract tests (discovery, attachment, limit, lineage, drafts excluded); scripted-model runtime tests with the real `ProjectAgent` for the three scenarios, the authorization boundaries and Studio's unchanged prompt and tools; the local preview shows a seeded discovery conversation whose turn is labelled as simulated. Scripted tests are not evidence of agent reasoning or document quality; the real synthetic Think and Writer evaluation needs separate authorization.

**Not in this increment.** Product Judge, revision, release, Monitoring Companion, operational records, Institution Knowledge in discovery, enterprise connectors, vector search, knowledge graphs, a discovery agent, deterministic applicability engines, new workflow infrastructure.

**Corrections after the independent review (owner, 2026-12-05).** The [independent review](reviews/2026-12-05-adr-70-independent-review.md) of `ada6648` (range `48fae83..ada6648`) returned CONDITIONAL PASS: the architecture, Product Think instructions, version handling, authorization boundaries and task-specific Writer selection are accepted; two material findings were corrected.
- **P1, confidentiality across Think and Writer.** A brief or required value can carry information from earlier Think context although its source is not among the Writer files, so the Writer file set cannot decide a draft's sharing. A product proposal now records `context`: every conversation source connected when the brief was saved (name, registry key, digest; this turn's catalog, which already contains the user's selection and everything opened earlier). It is part of the proposal's hashed content, so approving the proposal approves that scope, and later discovery cannot change it. The draft derives from this set, so the existing draft contracts apply unchanged: readable only by users who can read every one of those sources (site and blinding), blinded when any is blinded, shared only to their narrowest common scope, refused when they span sites. A proposal without `context` (saved before this correction) derives from every current conversation source. The Writer input set stays task-specific. This conservatively over-restricts sharing: a conversation that touched another site's or a blinded document yields drafts limited accordingly, even when the brief carries nothing from it. No information-flow tracking, provenance graph, classifier or new authorization component.
- **P2, one opening per version.** Repeated or parallel `openDocument` calls for one version in a turn share one opening (its result, or the opening in progress; a failed opening can be retried), so a version gets one catalog entry and one path. A case entry recorded before ADR-70 (same registry key and digest, no `versionId`) is reused as the canonical entry instead of being added again. Both previously produced duplicate names that made a valid Writer proposal impossible.
- Correction commit `74e5465`. Verified by the developer only (focused product and scripted-model runtime regressions that fail on `ada6648`); accepted by the owner as developer-completed work. [Targeted closure verification](reviews/2026-12-05-adr-70-closure-verification.md) of `74e5465` (CONDITIONAL PASS; owner disposition 2026-12-05): **P1 closed**; **P2 closed** for both original cases (repeated or parallel openings, pre-ADR-70 entries). Residual: a staging record that failed after the text reached the workspace left the opening shared as successful, so a retry returned the path without recording staging or opening. Corrected after `f646a2a`: the failed attempt releases its byte reservation and its shared opening, so a retry completes the recorded path; one regression (fails before the correction). Developer verified, not independently closed; required before operational use with blinded clinical material, not for the private synthetic evaluation.
- **Request limits (owner, 2026-12-05).** Product conversations allow ten Think requests instead of two, on the conversation's case ledger and on the evaluation-run (experiment) ledger (`PRODUCT_REQUEST_LIMITS`; booking attempts 14, the standard four spare). The $0.10 reservation, both $0.30 ceilings and all monetary enforcement are unchanged, so ten are not guaranteed; the ceilings were deliberately not raised. Studio and earlier evaluation profiles keep two. The Writer budget's Think set-aside stays at two requests. The conservative sharing restriction is an accepted product limitation; no claim-level information-flow tracking or provenance infrastructure. Draft sharing stays outside the private synthetic Follow-up Letter evaluation unless its sharing contract is independently verified and added to that evaluation's scope.

## ADR-71 Product frontend stack, Stage A acceptance and brand-independent theming (owner decisions, 2026-12-06)

Recorded on the local `ui-ux` branch (from `slice-2` at `9dbb2f5`); renumber on merge if `slice-2` has used this number meanwhile.

**Context.** The [UI/UX assessment](research/ui-ux-assessment-2026-12-06.md) found the vanilla single-page `/app` hard to evolve into an agent-first, document-first product. The owner's frontend technology addendum replaced the vanilla-JS and no-dependency limits; Stage A built a React foundation beside `/app` and the design-discussion material ([Stage A report](research/ui-ux-stage-a-frontend-foundation-2026-12-06.md), [current-interface review page](research/ui-ux-design-discussion-2026-12-06/index.html)).

**Decision 1: stack.** React, TypeScript, Vite, Tailwind CSS v4, shadcn/ui on Base UI (not mixed with Radix), React Router, TanStack Query and Lucide React are Mira's frontend stack, at the versions pinned in `package.json`. The `cn` class-merging package is accepted; keep it pinned and add packages only when needed. The Node type-definition lift (18 → 26, type-only) is accepted while the Worker's runtime dependencies are unchanged and its typecheck passes.

**Decision 2: Stage A accepted on developer verification.** Accepted as local foundation verification only, not frontend acceptance. `/app-next/` is a local development and verification route: it is not deployed before frontend acceptance and a separate deployment authorization. `/app` remains the Product interface.

**Decision 3: branch isolation.** `ui-ux` stays separate from `slice-2` (`9dbb2f5`) and `main` (`e950981`). The company Cloudflare deployment and the SIM-WREN evaluation do not depend on frontend migration progress.

**Decision 4: typography and CSP.** A locally hosted Korean font (Pretendard as the first candidate) and a narrowly scoped `font-src 'self'` are acceptable in principle. The policy is not changed now; the font is chosen in Stage B. No external font CDN or other CSP relaxation.

**Decision 5: visual identity is decided with the owner.** The shadcn neutral preset is a temporary foundation. Information architecture, navigation and layout, typography, brand and semantic colors, density, common component styles, the conversation workspace, the document-first review workspace and role-specific experiences are discussed and approved in Stage B. Direction: a minimal, professional productivity application with an approachable AI conversation experience; no excessive cards, decorative dashboards, unnecessary gradients or heavy enterprise patterns.

**Decision 6: brand-independent theming (mandatory).** The final corporate branding is undecided and may change. The visual system's source of truth is centralized CSS variables exposed as Tailwind semantic tokens, following shadcn/ui conventions and extended only for a demonstrated need. Components consume semantic tokens, never product-level hardcoded color utilities; brand colors stay separate from clinical and operational status colors; contrast and focus visibility hold across themes; no important state is conveyed by color alone. A palette change should mostly mean editing one theme definition, without changing structure, component behaviour, API contracts, authorization, agent behaviour or clinical workflows. Not built: theme management, database or organization-specific themes, runtime editors, user theme preferences, dynamic CSS generation, a theming framework. Rules: [Product frontend](features/product-frontend.md#design-tokens-and-theming).

**Recorded limitations.** Bundle-size warning (route-level code splitting at migration); a cancelled Writer run is indistinguishable from a failed one in the Product view, and the frontend must not invent a distinction the API does not provide; raw required-content codes and English lock and notice texts are handled in the presentation layer during migration ([limitations](limitations.md#product-frontend-react-foundation-ui-ux-branch-2026-12-06)).

**Next.** Implementation is paused. Stage B, the design discussion with the owner, uses the existing screenshots and preview fixtures; no screen migration before the design direction is approved. No backend change, new Product functionality, deployment, push, paid model call, cloud change, historical evidence change or answer-key access.

## ADR-72 Stage D corrections, faithful document preview and evaluation-first roadmap (owner decisions, 2026-12-07)

**Context.** Two independent reviews of `slice-2` at `c0b013b`, both kept unchanged:
- the [Stage D frontend acceptance review](reviews/2026-12-07-stage-d-independent-frontend-acceptance-review.md) (Codex): **NO-GO** for a controlled company deployment of `/app-next`, with three blocking browser defects (SD-01 to SD-03), two workflow defects (SD-04, SD-05), one inherited limitation (SD-06) and a required generated blinded-draft browser verification (SD-V01);
- the [product strategy review](reviews/2026-12-07-independent-product-strategy-review.md) (Grok, advisory): the architecture is sound, but engineering maturity is not evidence of product usefulness.

**Decision 1: correction pass, not a new increment.** The owner accepts the NO-GO. The Product, React, agent-boundary and Cloudflare architecture remain accepted. The pass covers only:
- the mandatory SD-01, SD-02, SD-03 and SD-V01;
- SD-04 and SD-05, in the same pass;
- recording SD-06 as a deferred single-organization pilot limitation.

The original findings and reproduction conditions are authoritative. Closure needs Codex's independent verification; developer verification is not acceptance.

**Decision 2: faithful document preview (OWN-01).** For CRA review, the document's visual form is a material requirement:
- tables, institutional forms, layout, checkboxes, headers, footers and signature areas.

Investigate the existing rendering and reuse it where a bounded integration allows:
- the visual preview becomes the primary view of a generated draft;
- extracted text stays as the second view;
- assessment, sources, formal review and DOCX export are unchanged.

The preview must correspond to the exact version, stay behind Product authorization, audit and revocation (SD-01), and must not act as export. LibreOffice is not claimed to reproduce Word pagination; the DOCX is the original. New infrastructure, image changes, a new persistence contract or material runtime cost would need a separate approval.

**Decision 3: evaluation before further product building.** Next sequence:
1. Stage D corrections and focused verification.
2. Independent closure verification.
3. Owner acceptance.
4. Separately authorized company React deployment.
5. Synthetic Echo runtime acceptance.
6. Separately authorized SIM-WREN live-model evaluation.
7. A product development decision based on that evidence.

The preview is not a prerequisite for the practical model evaluation.

**Decision 4: conditional post-evaluation roadmap.** Judge-assisted review, finding decisions, selective revision, re-review and release are **not** an automatically approved sequence. This changes steps 4–6 of the 2026-12-05 development sequence from planned next builds to candidates. The next priority follows the observed failure or value:

| Observed in the evaluation | Next priority considered |
|---|---|
| Discovery failure | Improve relevant document discovery |
| Wrong version or applicability | Improve temporal and source context |
| Missing required content | Investigate Think and Writer responsibilities |
| Unsupported claims | Improve source grounding and verification |
| High manual review effort | A minimal, explicitly requested Judge integration |
| Satisfactory document quality | The smallest project-continuity feature |

The project-continuity candidate:
- a person confirms the actionable follow-up items of a monitoring follow-up letter;
- the confirmed items keep their source and project and site scope;
- they can be retrieved in the next conversation or the next visit's preparation.

Draft content never becomes a confirmed operational fact automatically. This is a candidate, not an authorization.

Not started in this pass:
- a Monitoring Companion platform;
- a general operational record system;
- vector search;
- enterprise connectivity;
- a revision pipeline.

**Decision 5: SIM-WREN procedural clarifications.** These leave the scenario, sources, gold and critical criteria and the owner-held answer key unchanged:
- both systems complete the same supplied DOCX template;
- record the actual model, product and configuration;
- score the two letters without system labels where practical;
- record one-time setup apart from per-task effort;
- record interventions and actual correction time;
- keep discovery evidence, isolation checks and document quality distinct;
- do not attribute model-family differences entirely to Mira's architecture;
- do not claim general superiority from one synthetic scenario.

The clarifications are recorded in [the procedure](experiments/follow-up-letter-comparison-procedure.md#7-procedural-clarifications-owner-2026-12-07).

**As implemented on `slice-2` (developer verified, 2026-12-07).** Details are in the Stage B record, [Stage D correction pass](research/ui-ux-stage-b-design-discussion-2026-12-06.md#stage-d-correction-pass-2026-12-07).
- Frontend corrections for SD-01 to SD-05.
- The SD-V01 fixture and browser scenario.
- OWN-01 as a bounded reuse:
  - the Writer container already renders every DOCX deliverable with LibreOffice and stores the PDF bound to the artifact's SHA-256;
  - a new read-only Product route, `GET versions/<id>/preview`, serves that PDF under the review view's authorization and audit;
  - `/app-next` adds `frame-src blob:`, as Mira Studio already does.
- No schema, permission, persistence-contract, container-image or `wrangler.jsonc` change. Nothing deployed.

**Consequences.**
- Company React deployment waits for the independent closure verification, owner acceptance and the `/app-next` Access prerequisite ([checklist §C.5](deployment-checklist.md#c5-before-the-next-step-product-think-separately-authorized)).
- What follows SIM-WREN is chosen from its evidence.

## ADR-73 Stage D closure: proportionate acceptance, accepted residuals and the synthetic-pilot PDF-copy exception (owner decisions, 2026-12-07)

**Context.** The [independent closure verification](reviews/2026-12-07-stage-d-closure-verification.md) (Codex) of `fe3084c` returned NO-GO. It found:
- SD-03 and SD-04 closed, and SD-06's deferral accepted;
- SD-01, SD-02, SD-05, SD-V01 and OWN-01 partially closed.

The review is kept unchanged.

The owner sets a general principle: development and acceptance criteria are proportionate to real CRA workflows, how often a case actually occurs, its operational impact and its security risk. The aim is practical evaluation, not an open-ended stabilization cycle.

These are **owner acceptance and risk-scope decisions**. They are not claims that every technical finding is fixed.

**Decision 1: finding dispositions.**

| Item | Disposition |
|---|---|
| SD-01 | Core corrections accepted. The residual in-session reauthorization edge cases are **accepted for the synthetic-data pilot** and deferred (Decision 2) |
| SD-02 | Small correction: consent is discarded for good when the identity changes |
| SD-03, SD-04 | Closed (independently verified) |
| SD-05 | Small correction: starting documents are dropped when the effective project changes |
| SD-06 | Deferral accepted |
| SD-V01 | The independently verified core authorization behavior is accepted. Its in-session cache edge case is deferred with SD-01 |
| OWN-01 | The rendered-preview implementation is accepted under the PDF-copy exception (Decision 3) |

**Decision 2: accepted SD-01 residual (synthetic pilot only).** A user's access can change elsewhere while that user is already viewing authorized content. In that case, content this browser already received may stay visible briefly while the page rechecks access. The review saw two cases:
- the draft title and embedded PDF during a focus-triggered recheck;
- a cached conversation title on Back into a conversation list while the denial was pending.

New entries, direct loads, Back into a draft, and every new request still wait for the server, and any denial removes the cached content.

Still enforced, and not weakened:
- server-authoritative authorization, and current authorization for every new document request;
- organization, project and site isolation, and blinding restrictions;
- exact-version authorization;
- denial of unauthorized text, preview and original export requests.

Not introduced: real-time permission synchronization, more authorization polling, a general cache-security framework, browser lifecycle state machines, or infrastructure for instant revocation.

This acceptance does **not** establish readiness for real clinical data.

**Decision 3: rendered PDF copy (exception to ADR-62 decision 4, synthetic pilot).** ADR-62 says drafts leave Mira only through the audited export, and gives reviewers without export permission a read-only text view. For the synthetic-data company pilot, a user authorized to review a draft (`draft.review` or `draft.export`, with the same site, blinding, scope and derivation checks) may receive its rendered PDF.
- The browser's viewer can save and print it. It is a **document copy**, not an enforceably read-only artifact, and is not described as one.
- The original DOCX stays behind `draft.export` and its audited export.
- The PDF delivery is audited as its own action, `draft.preview_pdf` (초안 PDF 사본 제공), with the version's SHA-256. The extracted-text view stays `draft.review_view`, whose recorded detail now says "extracted text view".
- No new role, permission type, DRM, custom rendering or download prevention.
- Document identity, scope, authorization and storage boundaries are unchanged.
- The document-copy policy for real clinical data needs separate acceptance.

**Decision 4: development priorities.** Going forward, these come first:
- actual document quality, accurate source discovery and clinical factual correctness;
- correct project and document context;
- ordinary CRA and PM workflows;
- less human review and correction effort;
- practical project awareness and continuity.

Rare frontend state transitions and non-critical edge cases are documented and deferred unless they present a demonstrated material security or correctness problem. Test counts and the elimination of theoretical edge cases do not measure product maturity.

**Next.**
- Focused verification of the SD-02, SD-05 and OWN-01 audit corrections against these criteria only.
- Then the ADR-72 sequence: owner acceptance, company React deployment (separately authorized, with `/app-next` Access coverage first), synthetic Echo acceptance and the SIM-WREN evaluation.
