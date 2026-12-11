# Mira 2.0

Follow the shared development and authorization rules in [AGENTS.md](AGENTS.md). Read the [session handoff](docs/handoff.md), then [architecture](docs/architecture.md) and the [decision index](docs/decisions/README.md). `develop` is the active branch and `main` is the stable release branch (ADR-77). The React frontend is served at `/app/`.

**Resume at the [session handoff](docs/handoff.md)** (newest, 2026-12-12: UX pass, Project Workbook (XLSX/CSV) and Protocol Deviation Report from an issue on company-test; IRB Watch awaits owner access; earlier 2026-12-11: `v2.0.0-pilot.4` released, schema 17; next: multi-user collaboration and UX validation, IRB Watch, XLSX/CSV exports, contextual document generation; earlier 2026-12-11 final: Audio in Communications, My Actions, Notes, Project Q&A, lightweight AI organization, Monitoring Intelligence and working-day calendars live on company-test, schema 16; [release readiness](docs/release-readiness-pilot4.md); Production unchanged); Production unchanged), schema 12; Production unchanged), schema 11; Production unchanged; next: Project Timeline): N1–N3 (ADR-81 to ADR-83) , the Slice 4 specialist adapter (ADR-84, disabled by flag) and evidence citations (ADR-85) are implemented on local `develop` and await the owner's checkpoint review. Retrieval evaluation is prepared offline in `evals/knowledge-retrieval/`. Follow the [agent modularity assessment](docs/research/agent-modularity-assessment.md) for new capabilities. Then the [Clinical Intelligence checkpoint](docs/research/clinical-intelligence-handoff-2026-12-08.md#slice-2-and-native-capability-checkpoint). Slices 1 and 3 are owner-accepted within their offline scope. Slice 2's controlled-template verification is exercised offline under [ADR-80](docs/decisions/adr-080-controlled-template-verification-applicability.md). The historical DOCX verdicts stand. Production deployment, dependency upgrades and cross-conversation memory require separate approval; company-test deployments and paid evaluation proceed within an owner-authorized scope and spending envelope (see Development principles).

Latest completed evaluation: [kr-sol-1 Knowledge RAG](docs/experiments/kr-sol-1-execution.md) (24/24 answers, blind-scored and closed). Keep the sealed answer key outside the workspace and inaccessible to agents. [Evaluation procedure](docs/experiments/follow-up-letter-comparison-procedure.md)

Use [feature documentation](docs/features/README.md) for current product behavior and verification status. Follow the shared [official documentation and SDK verification policy](AGENTS.md#official-documentation-and-sdk-verification) for technical lookups and authorized Gateway diagnostics.

**Cloudflare CLI `cf` (1.x, installed globally, owner 2026-12-11).** Use it where it is faster than ad-hoc REST scripts:
- discovery: `cf cli search "<task>"`, `cf docs search "<topic>"`, `cf schema <command>`;
- inspection, with JSON on stdout: `cf containers applications instances list`, `cf ai-search …`, `cf r2 objects list`;
- live logs: `cf observability tail`.

Its credentials are separate from Wrangler's: sign in with `cf auth login` (or a named profile with `cf auth create`/`activate`, `--profile`). `CLOUDFLARE_API_TOKEN` in the environment or `.env` overrides every profile.

Deployment stays on Wrangler and `scripts/mode.mjs`, with `wrangler.jsonc` unchanged. Move to `cloudflare.config.ts` or prebuilt deploys only when that brings a concrete benefit.

## Development principles (owner, 2026-12-10)

**Primary principle: development velocity.** Minimize the elapsed time to implement, test, evaluate and deliver useful capabilities, not API spend. Never trade hours of development time for insignificant compute cost.
- Parallelize independent work.
- Get feedback from real execution early.
- Prefer direct execution and existing tools over new tooling.
- Cut plans, reports, approval cycles and intermediate milestones that add nothing.
- Defer non-blocking issues to keep momentum.
- Weigh implementation, execution and maintenance time and the owner's time.

Always ask whether a simpler, faster approach is reliable enough. Security, clinical data integrity, authorization and essential correctness stay mandatory, implemented in proportion to the actual risk and environment.

Mira exists to help CRAs do their work accurately and quickly. Measure progress by what users can accomplish, document quality, reasoning accuracy, usability and time saved, not by test counts, safeguards or process sophistication. These principles take precedence over conflicting wording in AGENTS.md.

- **Environments.** Keep production-grade restrictions out of authorized synthetic evaluations on company-test: no hardcoded request limits or overlapping budget layers. Measure usage rather than gate admission, and respect the owner's spending envelope. Keep authentication, authorization, blinding, document integrity, confidentiality, production isolation and meaningful runaway protection.
- **Test-environment spending (owner, 2026-12-11).** On company-test, record measured costs in full and unknown costs as unknown, never estimates as charges. Unknown or unreconciled spend does not block later paid work, and reconciliation (`/api/admin/product/utility-recovery`, `/api/admin/product/recovery`) is optional. Report accumulated and unresolved costs afterwards. Caps, per-run reservations and duplicate-dispatch checks stay. Production spending policy is a separate decision.
- **Native first.** Prefer reuse, then simplification, then removal of restrictions, then minimal extension. Write custom code only when it is justified. Don't build custom orchestration, retry or evaluation frameworks when the platform already provides them: the Dashboard indexed 13 documents in 9 minutes, against 5 in 38 by the custom sequential script.
- **Parallel by default.** Run independent conversations, questions within an arm, generation and review tasks, ingestion and test suites concurrently, with concurrency bounded by observed provider capacity rather than set to one. Wait only on real dependencies. Within a configuration, finish active requests before switching deployments. Optimize for elapsed time, including the owner's.
- **Proportionate testing.** For a narrow change, run the directly relevant tests and the type check, then go to the functional evaluation. No full-suite-after-every-change cycles. Keep full regressions and independent reviews for release or major integration points; the extended Pilot.4 review is not the model for ordinary work. Record unrelated failures and defer them unless they block the task. Never weaken valid tests to get a green suite.
- **Evaluation.** Prepare inputs, configure the features under comparison, run the real user tasks, preserve the outputs and compare them. Automate only where it clearly helps. Before starting, check once that the workload fits the effective limits (requests, tokens, budget).
- **Interruptions.** Preserve completed results, fix the immediate blocker minimally and continue from the point of interruption. Record the deviation; don't restart or open a new milestone.
- **Autonomy.** Within an authorized scope, proceed without asking about minor implementation, debugging, focused tests, script fixes, continuations or reversible steps. Ask only about changes to product direction, architecture, authorized spending, production, real clinical data, security or confidentiality boundaries, irreversible operations, or an evaluation's validity or scope. Informing the owner is not the same as asking for approval.
- **Scope.** Classify findings as blocking (fix now), important, deferred or unnecessary (avoid or remove). Don't turn a narrow task into a review, remediation project or refactor.
- **Product first.** Prioritize visible CRA capabilities: project-aware assistance, document creation and revision, integrated Think, Writer and Judge workflows, contact logs, monitoring preparation and follow-up, IRB and EDC integration. Evaluate them through realistic workflows.
