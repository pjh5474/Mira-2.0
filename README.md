# Mira 2.0

Mira is a project-aware, Skill-driven CRA Agent Platform on Cloudflare. Think with GPT-6-Luna discovers case sources, interprets evidence, selects Skills, invokes tools and produces source-linked replies and editable artifacts. Claude Code Harness is available as an optional specialist for document workflows.

Private Studio has completed a two-turn synthetic owner test. Bounded reading of uploaded PDF, DOCX and XLSX originals is implemented and locally exercised with a scripted reader and fake provider. The real reader backend still needs verification. Live use requires separate owner authorization.

- [Session handoff](docs/handoff.md) for the current baseline, milestone evidence and the next review.
- [Architecture](docs/architecture.md), [decisions](docs/decisions.md) and [limitations](docs/limitations.md) for product and runtime boundaries.
- [Development](docs/development.md) and the [SIM-DAL local preview](docs/experiments/original-document-owner-test.md) for setup and verification.
- [Project rules for coding agents](AGENTS.md).
