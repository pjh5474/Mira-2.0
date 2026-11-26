# Mira 2.0 (greenfield)

Clinical research Agent platform: project context + task reference requirements + task Skill + authorized files + user instructions -> Agent invocation -> real document artifacts and review results.
The previous implementation (`../cra-docs-agent`) is archived as a historical baseline. Nothing is migrated from it.

- `docs/architecture-decisions.md` - decisions, candidates, evidence
- `docs/run-contract.md` - minimal run request and result
- `skills/document/` - Anthropic document Skills (docx, pdf, xlsx), Apache-2.0, pinned (`PINNED_COMMIT.txt`)
- `skills/tasks/` - CRA task Skills (no clinical facts, no study-specific answers)
- `prompts/` - verbatim task prompts
- `scripts/stage-run.mjs` - builds a fresh, isolated run directory from the source ZIP
- `runs/` - per-run directories and artifacts (git-ignored)
