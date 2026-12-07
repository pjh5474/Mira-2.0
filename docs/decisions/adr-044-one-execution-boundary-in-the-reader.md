# ADR-44 One execution boundary in the reader

The independent verification of `0789880` closed F4. It left one F2 defect in the reader itself. Codex paused source authorization, closed the reader, and then let authorization finish before the deadline. The reader confirmed it was closed before any lease, container or parser work, yet returned `executed: true`, which charged the allowance. In a separate probe, authorization stayed pending past the deadline. Corrected locally (2026-12-01), not deployed.

- **The boundary.** A selection is executed from its first side effect:
  - the lease write that precedes a new container;
  - for a running reader, the lease update, or the stop after a failed image check.
  Each selection carries a flag that is set immediately before that point. `readOriginalForTurn` classifies by this flag alone. Any error before it returns `executed: false`, whatever stage raised it: closure, deadline, busy, identity or enablement, format, authorization, size or lease mismatch. The reason is `reader_closed`, `deadline`, `reader_busy` or `reader_refused` with a detail. Any error after it returns `executed: true` with the reader's closure flag, so executed failures stay charged. ProjectAgent's handling of thrown or unanswered calls is unchanged (ADR-43): they stay charged as uncertain.
- **Bounded authorization.** Reader-side authorization is raced against the turn deadline. Closure and the deadline are checked again after it, before the boundary. A late completion therefore cannot write a lease, start a container or run the parser. Turn cancellation reaches the reader as a stop, which is the closure case.
- **Unchanged:** `readOriginal` and preflight keep their contract (errors are thrown), as do authorization, case isolation, digest checks, lane ownership and cleanup.
