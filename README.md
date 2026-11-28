# Mira 2.0

Cloudflare-native clinical-research Agent platform: Think Project Agent + Claude Code Document Agent (ContainerHarness) + Skills/context. Setup milestone: deployment-ready, **not yet run in a container or with a paid model**.

- `AGENTS.md` - rules for coding agents; `docs/handoff.md` - current state, setup on a new machine, evidence preservation, first review actions
- `docs/architecture.md` - what exists and how the parts fit
- `docs/decisions.md` - ADRs and evidence log
- `docs/development.md` - versions, local run, private deploy, verification matrix, blockers, first paid smoke test
- `src/` - Worker (`index.ts`), `agents/` (Project, Document), `runtime/` (gate, setup, container file boundary), `tasks/`
- `skills/tasks/` - CRA task Skills; `skills/document/` - vendored pinned Anthropic document Skills (reference/licence; the container installs the same commit)
- `experiments/managed-skills/` - Candidate B (Anthropic managed Skills), reference only
