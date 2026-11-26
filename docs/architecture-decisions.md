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

## Evidence log (2026-11-26)
**Credential:** owner supplied an Anthropic API key (`.dev.vars`, git-ignored). Gateway route stays blocked (402 unified billing).
**B feasibility (synthetic, `scripts/feasibility-b.mjs`):** `claude-sonnet-5-5`, docx Skill, 19.5 s, 39k input / 1.9k output tokens. Korean DOCX (title + 2-col table) created and downloaded through the Files API to the host (8,206 bytes). The container HAS LibreOffice and pdftoppm and a CJK font (WenQuanYi Zen Hei, no Malgun Gothic), so render checks are possible inside the managed container. (Not yet opened in real Word.)
**B on S01** (`scripts/run-b.mjs`; 14 files uploaded via Files API, 3 Anthropic Skills + custom task Skill uploaded via the Skills API, `claude-sonnet-5-5`, one streaming call, no pause_turn):
- Run 2: 361 s, 1.52M input / 38.7k output tokens, 21 code-execution calls. The model inspected D11's XML, edited a copy, rendered it to PDF/JPEG, validated with the skill's `validate.py`, and wrote a Korean answer (applicable protocol version v1.0 by activation date, site awareness date from D17, plan vs completion of C-R01/C-P01, deadline 2032-06-22 17:00 with an explicit alternative, NOT READY FOR SUBMISSION).
- **Artifacts NOT retrieved (3 runs).** The model wrote its files to `/tmp/outputs`; the Files API captures only files left in `$OUTPUT_DIR`. The runs therefore produced no downloadable DOCX; the only evidence is the transcript text. Fixed in `run-b.mjs` (the runner now tells the model to write to `$OUTPUT_DIR`), but the verifying re-run could not start: **Anthropic API returned "credit balance is too low"** after the three S01 runs (~1.0-1.5M input tokens each; no prompt caching was used).
- Lesson: the task Skill must stay runtime-neutral; the output location belongs to the execution boundary (runner note), and the run must be verified by retrieving the file, not by the model's statement.
**A (ContainerHarness):** not evaluated. Docker/WSL absent; owner approved one private authenticated Cloudflare deploy but it needs an Anthropic credential routed through the Worker secret, and credits are exhausted. Do not report A as evaluated.
**Open:** previous Claude S01 baseline sits in `samples/` (git-ignored, not opened).
