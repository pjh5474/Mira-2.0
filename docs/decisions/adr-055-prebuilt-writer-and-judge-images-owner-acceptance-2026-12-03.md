# ADR-55 Prebuilt Writer and Judge images (owner acceptance 2026-12-03)

- **Decision.** `mira-dev` runs the Writer and Judge on digest-pinned prebuilt images (`MIRA_AGENT_IMAGES=prebuilt`; digests in `env.dev` and the handoff). A run whose image is not exposed is refused, never run on the managed setup. Removing the variable restores the managed route.
- **Evidence.** Echo smoke, 2 Writer and 2 Judge runs, all succeeded; image and baked manifest matched on all four; startup 14-18 s against 58-139 s. [Development guide](../development.md#prebuilt-agent-images-owner-decision-2026-12-03-default-off)
- **Qualifications.** The images match the managed route by package list, not by base (`debian:trixie-slim` with checksum-pinned Node, unpinned Debian packages). The pushed digest is the reproducible identity. Registering a changed image map needs a deploy WITH the container rollout; `mode:echo` skips it and runs are then refused. Images are about 2.9 GB each.
- **Not changed.** Isolation, authorization, budgets and accounting. Paid execution and Think stay off until separately authorized.
