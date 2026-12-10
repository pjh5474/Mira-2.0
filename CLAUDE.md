# Mira 2.0

Follow the shared development and authorization rules in [AGENTS.md](AGENTS.md). Read the [session handoff](docs/handoff.md), then [architecture](docs/architecture.md) and the [decision index](docs/decisions/README.md). `develop` is the active branch and `main` is the stable release branch (ADR-77). The React frontend is served at `/app/`.

**Resume at the [session handoff](docs/handoff.md)**: N1–N3 (ADR-81 to ADR-83) , the Slice 4 specialist adapter (ADR-84, disabled by flag) and evidence citations (ADR-85) are implemented on local `develop` and await the owner's checkpoint review. Retrieval evaluation is prepared offline in `evals/knowledge-retrieval/`. Follow the [agent modularity assessment](docs/research/agent-modularity-assessment.md) for new capabilities. Then the [Clinical Intelligence checkpoint](docs/research/clinical-intelligence-handoff-2026-12-08.md#slice-2-and-native-capability-checkpoint). Slices 1 and 3 are owner-accepted within their offline scope. Slice 2's controlled-template verification is exercised offline under [ADR-80](docs/decisions/adr-080-controlled-template-verification-applicability.md). The historical DOCX verdicts stand. Deployment, paid evaluation, dependency upgrades and cross-conversation memory require separate approval.

Any further deployment needs separate owner authorization. Keep the sealed answer key outside the workspace and inaccessible to agents. [Evaluation procedure](docs/experiments/follow-up-letter-comparison-procedure.md)

Use [feature documentation](docs/features/README.md) for current product behavior and verification status. Follow the shared [official documentation and SDK verification policy](AGENTS.md#official-documentation-and-sdk-verification) for technical lookups and authorized Gateway diagnostics.
