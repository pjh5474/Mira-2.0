# Mira 2.0

Follow the shared development and authorization rules in [AGENTS.md](AGENTS.md). Read the [session handoff](docs/handoff.md#start-here-consolidated-baseline-on-slice-2-2026-12-07), then [architecture](docs/architecture.md) and the [decision index](docs/decisions/README.md). `develop` is the active branch; `main` is the stable release branch (ADR-77). The React frontend is served at `/app/`.

**Resume at the [Clinical Intelligence handoff](docs/research/clinical-intelligence-handoff-2026-12-08.md)** (phase 1, an assessment and proposal only; the owner's verbatim brief is linked there). The DOCX Production Quality milestone is recorded (V2-A accepted; V2-B a formal FAIL, kept as history). `mira-company-dev` serves the continuous `product-pilot` (`b2d6e17e`); `mira-company-test` is in Echo (`81b56b5a`) with the candidate images bound. Sonnet 5.5 stays the default Writer. No implementation, deployment or paid run is authorized.

Any further deployment needs separate owner authorization. Keep the sealed answer key outside the workspace and inaccessible to agents. [Evaluation procedure](docs/experiments/follow-up-letter-comparison-procedure.md)

Use [feature documentation](docs/features/README.md) for current product behavior and verification status. Follow the shared [official documentation and SDK verification policy](AGENTS.md#official-documentation-and-sdk-verification) for technical lookups and authorized Gateway diagnostics.
