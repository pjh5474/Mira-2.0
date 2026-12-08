# Mira 2.0

Follow the shared development and authorization rules in [AGENTS.md](AGENTS.md). Read the [session handoff](docs/handoff.md#start-here-consolidated-baseline-on-slice-2-2026-12-07), then [architecture](docs/architecture.md) and the [decision index](docs/decisions/README.md). `develop` is the active branch; `main` is the stable release branch (ADR-77). The React frontend is served at `/app/`.

**Resume at the [production/test separation section](docs/handoff.md#productiontest-separation-implemented-locally-on-develop-2026-12-08-paused-before-any-cloud-change).** The separation and the continuous `product-pilot` preset are implemented locally on `develop` and verified; nothing is deployed. Next is the `company-test` provisioning sequence ([checklist §D.11](docs/deployment-checklist.md#d11-implementation-record-local-develop-2026-12-08)); every cloud step is separately authorized. Do not promote to `main` before test verification. `mira-company-dev` is on `product-echo` (`42cf4aba`). After that: the Sonnet 5.5 versus Opus 5.5 Writer-only comparison, preceded by a read-only skill and prompt audit ([Round 1 findings](docs/experiments/sim-wren-eval-1-results.md)); not yet authorized.

Any further deployment needs separate owner authorization. Keep the sealed answer key outside the workspace and inaccessible to agents. [Evaluation procedure](docs/experiments/follow-up-letter-comparison-procedure.md)

Use [feature documentation](docs/features/README.md) for current product behavior and verification status. Follow the shared [official documentation and SDK verification policy](AGENTS.md#official-documentation-and-sdk-verification) for technical lookups and authorized Gateway diagnostics.
