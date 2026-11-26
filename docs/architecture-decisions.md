# Architecture decisions (Mira 2.0)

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
- No Docker, no WSL on this machine -> candidate A cannot run locally.
- No Anthropic credential: the old AI Gateway token returns HTTP 402 "Insufficient unified billing credits" for Anthropic models (no stored Anthropic key).
