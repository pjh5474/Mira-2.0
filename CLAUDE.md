# Mira 2.0

Follow the shared development and authorization rules in [AGENTS.md](AGENTS.md). Read the [session handoff](docs/handoff.md#start-here-consolidated-baseline-on-slice-2-2026-12-07), then [architecture](docs/architecture.md) and the [decision index](docs/decisions/README.md). `develop` is the active branch; `main` is the stable release branch (ADR-77). The React frontend is served at `/app/`.

**Resume at the [Writer comparison section](docs/handoff.md#writer-comparison-prepared-infrastructure-milestone-closed-2026-12-08).** `mira-company-dev` serves the continuous `product-pilot` (`v2.0.0-pilot.1`, version `b2d6e17e`); `mira-company-test` is in Echo for development. The Writer comparison is closed: both models scored 38/44 and Sonnet 5.5 stays the default Writer ([formal evaluation](docs/experiments/writer-cmp-1-formal-evaluation.md)). The next milestone, document production quality, is proposed ([proposal](docs/research/document-production-quality-proposal.md)); V0 is accepted, and the implementation and V1 are done locally (commit `5dbaa8f`, candidate images not pushed). V2 awaits deployment approval ([V1 results](docs/experiments/docx-quality-v1-results.md)). No implementation, deployment or paid run is authorized.

Any further deployment needs separate owner authorization. Keep the sealed answer key outside the workspace and inaccessible to agents. [Evaluation procedure](docs/experiments/follow-up-letter-comparison-procedure.md)

Use [feature documentation](docs/features/README.md) for current product behavior and verification status. Follow the shared [official documentation and SDK verification policy](AGENTS.md#official-documentation-and-sdk-verification) for technical lookups and authorized Gateway diagnostics.
