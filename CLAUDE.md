# Mira 2.0

Follow the shared development and authorization rules in [AGENTS.md](AGENTS.md). Read the [session handoff](docs/handoff.md#start-here-consolidated-baseline-on-slice-2-2026-12-07), then [architecture](docs/architecture.md) and the [decision index](docs/decisions/README.md). `develop` is the active branch; `main` is the stable release branch (ADR-77). The React frontend is served at `/app/`.

**Resume at the [Writer comparison section](docs/handoff.md#writer-comparison-prepared-infrastructure-milestone-closed-2026-12-08).** `mira-company-dev` serves the continuous `product-pilot` (`v2.0.0-pilot.1`, version `b2d6e17e`); `mira-company-test` is in Echo for development. The Sonnet 5.5 versus Opus 5.5 Writer-only comparison has run (both arms completed; company-test restored to Echo) ; the owner's preliminary blind evaluation is recorded, and formal scoring is pending with the mapping sealed ([results](docs/experiments/writer-cmp-1-results.md)). No further run is authorized.

Any further deployment needs separate owner authorization. Keep the sealed answer key outside the workspace and inaccessible to agents. [Evaluation procedure](docs/experiments/follow-up-letter-comparison-procedure.md)

Use [feature documentation](docs/features/README.md) for current product behavior and verification status. Follow the shared [official documentation and SDK verification policy](AGENTS.md#official-documentation-and-sdk-verification) for technical lookups and authorized Gateway diagnostics.
