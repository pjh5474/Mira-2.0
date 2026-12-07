# ADR-2 Execution candidates (docs read 2026-11-26)

- **A ContainerHarness + Claude Code + document Skills** (`agents@0.34.1`, `agents/harness/container`, experimental; Claude Code `@anthropic-ai/claude-code` 2.1.332 on npm; default model claude-sonnet-5-5; local dev needs Docker; no Dockerfile needed, image `cloudflare/debian-trixie`; secrets stay in `ContainerEgress`). Doc toolchain (LibreOffice, CJK fonts) must be added via `setup` and verified.
- **B Claude API Skills + code execution** (`code_execution_20250825`, Skills `docx`/`pdf`/`xlsx` via `container.skills`, Files API in/out, `container_upload`, `pause_turn` loop; no beta header; container: 1 CPU, 5 GiB RAM, 5 GiB disk, no network, python-docx/openpyxl/pdfplumber/pypdf preinstalled, LibreOffice NOT listed; container data kept up to 30 days; Skills NOT covered by ZDR; 1,550 free hours/month then $0.05/h).
- **C Think + Linux environment**: deferred until A/B evidence says model independence or runtime control is needed.
