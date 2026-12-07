# Mira 2.0: instructions for coding agents (Codex and others)

Mira is a project-aware, Skill-driven clinical research agent platform. Read [the session handoff](docs/handoff.md) first, then [architecture](docs/architecture.md) and [decisions](docs/decisions/README.md). This file is the shared source of development instructions for Codex, Claude Code and other coding agents. If instructions differ, follow the stricter rule and report the difference to the owner.

## Principles
- **Quality First.** Judge actual task completion and inspect the retrieved artifact against the requested content, sources and template. A completed reply, a successful tool call and a passing test each support narrower claims.
- **Three capabilities, composed ([ADR-50](docs/decisions/adr-050-native-capability-first-and-capability-based-architecture.md)).** Build features by composing these with authorized project context. Don't add a dedicated agent, runtime or workflow engine per feature.
  - **Think** is project intelligence. It understands intent, discovers and examines original evidence, connects documents, versions and history, advises, finds missing information and coordinates document tasks. It runs GPT-6-Luna by default, or GPT-6.2-Sol from the priced allow-list (ADR-46). It is not a brief generator: it augments user-designated originals with context and never replaces them with summaries.
  - **Judge** is independent review of any uploaded document, whoever wrote it. Judge finds and evidences defects and proposes corrections. It never authorizes or applies changes.
  - **Claude Harness** is the shared execution environment for document creation, analysis, review and revision, through the document Skills.

  Judge is a role, not separate infrastructure.
- **Native Capability First.** Before proposing a feature, inspect the documentation, installed versions, source and actual execution paths of the Think and Agents SDKs, the Claude Harness, existing Skills, native tools and Mira's own workflows. A capability missing from the UI is not missing.
  - **Prefer, in order:**
    1. reuse;
    2. configure;
    3. extend or compose Skills and tools;
    4. minimal integration;
    5. new code, only for an evidenced gap.

    "No new implementation needed" is a valid outcome.
  - **SDK changes:** verify experimental APIs in the installed `node_modules` source and types, and run `npm run test:think-rt` after any SDK change.
- **Feature assessment before implementation.** Every proposal states:
  - the user requirement;
  - the responsible component;
  - the existing native capabilities and Mira implementations;
  - evidence that they do or don't suffice;
  - the remaining gap;
  - the minimum implementation;
  - lower-code alternatives;
  - user-facing acceptance criteria.
- **Agents reason; software controls.** Use agent intelligence for semantics, evidence interpretation, review and drafting. Use deterministic code for authorization, scope isolation, integrity, version pinning, approval enforcement, lifecycle, audit and budgets. Keep scheduled apart from completed, inferred from confirmed, and proposed from authorized. Proactive recommendations never authorize clinical decisions, issuance, external communication or document changes.
- **Skill-driven Intelligence.** Put reusable clinical research methods, company SOP guidance and practical CRA experience into appropriate Skill layers. Preserve authoritative guidance and runtime permissions. Promote an agent-authored revision only after the owner approves its exact content and scope.
- **Project Awareness.** Use authorized project context and discover relevant evidence proactively. Treat source documents as evidence. Keep case scope and provenance explicit. Mira must demonstrate a meaningful quality, convenience or project-context advantage over direct use of ChatGPT or Claude.
- **Evidence and Accountability.** Preserve source locations, artifact hashes, execution records and accounting. Use precise status labels: implemented / statically verified / locally exercised / Cloudflare runtime verified / paid model verified / blocked. Identify remaining verification gaps.
- **Human Oversight.** Keep clinical decisions, external actions and authorization changes under human control. Use synthetic data until the owner explicitly authorizes otherwise. Preserve meaningful security, resource and privacy controls.
- **Practical Evaluation.** Use focused checks and inspect owner-visible outputs. Keep engineering demonstrations separate from independent quality evaluation on unseen tasks. Preserve original failures and their criteria.
- **Product direction (owner, 2026-12-05).** Mira is a project-aware clinical research assistant for practical CRA and PM work, not a document-generation platform. Users should not have to find every source or assign document roles; agents reason about tasks and applicability while software enforces authorization, integrity and execution contracts. Weigh implementation complexity and maintenance cost alongside correctness; prefer existing mechanisms, simplification, restriction, removal or deferral to defensive engineering, and do not rebuild Mira 1.0's deterministic complexity. Validate real CRA utility (representative workflow simulations before substantial new features; growing test counts are not product progress). Keep confidentiality, blinding, evidence integrity and human decision authority. Visual redesign is deferred; keep the functional frontend documentation in `docs/features/` current. (Since 2026-12-06 the owner-authorized UI/UX redesign proceeds separately on the local `ui-ux` branch, [ADR-71](docs/decisions/adr-071-product-frontend-stack-stage-a-acceptance-and-brand.md); it is not a prerequisite for deployment or the practical evaluation.)
- **Keep It Simple.** Resolve ordinary development and environment issues autonomously within the approved milestone. Avoid repetitive approvals, preflights and investigations of resolved issues. Keep existing implementations only while they meet a concrete need. Avoid fixed clinical extraction pipelines and task-specific validators unless that need justifies them. Reuse the native agent loop and document libraries. Keep custom model frameworks, OOXML parsers and scenario-specific answers out of production. Add custom runtimes, retrieval pipelines, intermediate representations, rule engines or orchestration layers only when a demonstrated need requires them. Judge success by practical workflows and held-out cases, not by test counts.

## Hard rules (the owner must authorize each of these explicitly, in that session)
- No deploy, no chargeable resource, no paid model call, no installing Docker/WSL, no new cloud resource, no real clinical data.
- `MIRA_RUNTIME=echo` and `MIRA_PAID_EXECUTION=false` by default. Never weaken `src/runtime/gate.ts` or the Think gate (`src/runtime/think-gate.ts`).
- Never commit `.dev.vars`, keys, tokens or real clinical documents. Never request or print secret values (names and booleans only). Never expose an unauthenticated route. Do not enable Unified Billing.
- **No sealed answer keys or held-out evaluation sets in this workspace.** The independent evaluation set for E1-L is authored and frozen elsewhere; if one is ever handed to you, stop and tell the owner. The author of the code never sees the keys.
- `experiments/managed-skills/` (Candidate B) is reference only. No unrelated dependency upgrades; no new dependency without a demonstrated benefit and owner approval.
- Preserved evidence is read-only, including `runs/think-feasibility/` (E1), the `gate2-baseline` tag and hash lists, `docs/reviews/`, and the closed Timeline, Studio, SIM-DAL, SIM-KESTREL, Sol smoke and Task A run evidence indexed in the handoff. Original Writer artifacts and automatic verification reports are never modified; revalidate offline beside them. Verify E1 with `npm run verify:e1-evidence` and `npm run test:e1-preservation`, and the other runs with their `docs/experiments/*.sha256` manifests. Preserve original experiment results and receipts.
- Independent evaluation materials (rubrics, answer keys, evaluator reports) stay outside the workspace; reference them by path and SHA-256 only. Record independent evaluations separately and never average them into an official score.
- Push only with explicit owner approval.

## Model spending boundary (do not bypass)
Every Think model call goes through `ProjectAgent.getAIBinding()`: a metered binding with exactly two methods, `run` (Workers AI) and `fetch` (OpenAI Responses through AI Gateway). Both require the runtime gate, a booked request bound to the current turn, per-invocation admission, and a durable dispatch row before the provider is called; usage is read from the provider's own terminal event; missing or malformed usage is **unknown spend, never $0**. Never hand the SDK `env.AI` or any unmetered handle, never add a fallback model or route, never add automatic retries. Each primary model has its own reservations (`PRIMARY_MODELS`, mirrored in `scripts/lib/mode-vars.mjs`); the booked model is fixed for the run. An approved per-arm `MIRA_BUDGET_TASK_USD` uses the explicit `--writer-case-usd` override in the Product presets or a temporary `wrangler.jsonc` override in the legacy workflow. Verify it from `/api/studio/status` and restore the $2.00 default at closure. Details are in `docs/research/gpt-6-luna-integration.md`, ADR-19 through ADR-21, ADR-46, ADR-74 and ADR-75.

## Commands (see `docs/development.md` for the full matrix and environment notes)
`npm ci` (from the lockfile) · `npm run typecheck` · `npm run check` (dry-run build, no upload) · `npm run types` (after editing `wrangler.jsonc`) · `npm run dev -- --enable-containers=false` (containers need WSL/Linux).
Tests (all local, no model, no network, no cost): `test:unit` `test:shim` `test:selftest-shim` `test:think-safety` `test:accounting` `test:think-responses` `test:luna-compat` `test:e1r` `test:e1-preservation` `test:timeline-b` `test:utilities` `test:utility-shim` `test:think-rt` (real Think SDK in workerd, ~4 min), `test:recover-reply` and `verify:e1-evidence`. The real reader DO is tested directly: `node --import ./scripts/shim/register.mjs --test scripts/test-original-reader.mjs`.
Python: a real Python 3 is required on PATH or in `MIRA_PYTHON` (standard library only). On Windows `python3` is often the Microsoft Store stub; the test helper `scripts/lib/python.mjs` finds the real one and fails loudly if there is none.

## Working conventions
- **Branches (owner, 2026-12-07).** `slice-2` is the single active development branch: Product, the deployment configuration and the React frontend (`frontend/`, served at `/app`; `/app-next` redirects there since 2026-12-07). `ui-ux` (`60800b5`) is a read-only historical reference. `main` (`e950981`) changes only at a separate release decision. The former Track A/B split is gone for branch management. Frontend increments, any deployment (including putting `/app-next` behind Access in the company environment) and live-model evaluation are still separately authorized activities.
- Line endings: files under `skills/`, `src/`, `scripts/`, `evals/` and `docs/experiments|reviews/` are pinned to LF by `.gitattributes` (parsing and freeze hashes depend on it). Do not reformat files you are not changing; no repository-wide normalization.
- Use the installed Cloudflare development Skills (`.claude/skills/*`, pinned by `skills-lock.json`) and Cloudflare documentation for Workers, Durable Objects and Agents work. Keep development Skills and MCP tools separate from Mira's runtime Skills and execution tools. Never expose credentials or clinical data through tools.
- Prove behaviour that matters with a test that fails on the old code (reproduce, fix, regression test); do not weaken a test to fit a broken environment.
- Commits: small, factual messages; never commit ignored files. Add or update an ADR in `docs/decisions/` (one file per ADR, `adr-NNN-<short-slug>.md`, with a row in its `README.md`), `docs/limitations.md` and `docs/architecture.md` when behaviour or claims change.
- **Independent reviews are kept as written.** Save each substantive independent review report unchanged under `docs/reviews/` (one file per review, dated) and link it from the affected ADR, the handoff and the feature pages, so developers and reviewers work from the same findings, not from summaries. A finding is recorded as independently closed only when the closure verification is received.
- **Feature documentation is part of every feature change.** [`docs/features/`](docs/features/README.md) is the living reference for each product capability: CRA workflow, as-built behaviour, frontend integration (routes, actions, API calls, states, role-dependent visibility), code references, preview usage and redesign requirements, with implementation status kept separate from verification and acceptance status. Update the relevant page (and the index) in the same change whenever a feature is implemented, extended, restricted, removed or deferred, a frontend interaction or API contract changes, a product workflow decision is made, or verification or acceptance status changes. An increment is not complete until its feature page matches the implementation. Link ADRs, plans and the handoff instead of duplicating them; Markdown only; never describe planned behaviour as built or developer verification as acceptance.

## Official documentation and SDK verification

- Use OpenAI Developer Docs MCP for OpenAI API and Responses API questions, including model configuration, reasoning settings, token accounting and prompt caching.
- Use Cloudflare Docs MCP for Think, Agents SDK, AI Gateway, Containers, Workflows and related Cloudflare infrastructure.
- Use Claude Docs when available for the Claude Agent SDK, Claude Code Harness, Skills and Claude model configuration. Use the provider's official documentation when its documentation MCP server is unavailable.
- Verify documented behavior against the actual pinned SDK versions and runtime configuration. Distinguish documented capabilities from experimentally verified behavior. Prefer existing official capabilities and mature libraries over unnecessary custom implementations.
- Reuse previously verified findings. Reopen them only when a dependency, configuration or relevant requirement changes, or when new evidence calls the finding into question.
- Never send credentials, confidential clinical information or private project documents to public documentation services.
- Use Cloudflare AI Gateway MCP selectively for concrete operational diagnostics within existing authorization and access. Preserve the [standing Gateway attestation](docs/development.md#standing-mira-dev-ai-gateway-attestation), including required provider credentials through BYOK and disabled payload logging, response caching and Gateway retries. Do not change infrastructure settings merely to enable MCP-based diagnostics.
