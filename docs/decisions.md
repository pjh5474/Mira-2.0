# Decisions (Mira 2.0)

Governance questions for each task: user-visible problem? already provided by the framework/Agent? measurable improvement? actual output that proves it? can it be deferred?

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
