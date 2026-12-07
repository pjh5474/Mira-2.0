# ADR-43 Final execution-boundary corrections for reader accounting and Writer admission

The independent verification of `25ecc67` closed F1, F3 and F5. It reproduced two failure paths in ADR-42: one in reader accounting (F2) and one in Writer admission (F4). Both are corrected locally (2026-12-01). Neither is deployed. The full verification report was not in the workspace; the scenarios below were reconstructed from its summary.

**F2 Reader accounting and deadline.** ADR-42's separate reader status call is removed. A status-call failure was treated as "reader open", and the next read was booked and charged although the reader refused it. A stalled status call held the tool past the turn deadline.
- **The reader reports the outcome itself.** Think now calls `DocumentAgent.readOriginalForTurn`, which returns one of three outcomes:
  - `executed: false` for a refusal it confirms before its first side effect: reader closed, deadline passed, or another selection in progress. ProjectAgent removes the booked row in the same tick, so the read is not charged and never counts as an inspection.
  - `executed: true` with the reading, when the selection succeeds.
  - `executed: true` with the error and the reader's own closure flag, for a failure after it started. The read stays charged, and a closed reader closes the lane before the next waiter wakes.
  Preflight and `readOriginal` are unchanged.
- **Uncertain state stays charged.** A read call that throws, or does not answer before the turn deadline or cancellation, has an unknown execution state. It stays charged, is labelled `uncertain`, and closes the lane, so nothing else is handed to that reader in the turn. A late answer is ignored. The read call is bounded by the deadline and the abort signal.
- **Closed lanes persist.** A closed lane is never removed by its last holder, so no later request opens a fresh lane. Turn cleanup removes it after the bounded wait.
- **Bounded cleanup.** Turn cleanup's reader stop is now bounded like the wait for the active selection.
- **Refusal reason.** A request woken when the deadline has passed is refused as `deadline`, even if the same deadline also closed the lane.
- **Unchanged:** lane ownership, authorization, digest checks, the hard execution deadline and all limits.

**F4 Fail-closed Writer admission.** Before any reservation, Writer start requires `ProjectAgent.proposalEvidenceScope` to complete against the proposing turn's booked catalog and recorded inspections.
- **Lookup failure is refused.** If the lookup throws, or finds no record of the turn, the start is refused with HTTP 503 and reason `evidence_scope_unverified`. Studio shows the message. Nothing is reserved or started. The previous filename-only fallback is removed: it missed catalog aliases and recorded inspections, and it let contradictory proposals reach reservation.
- **Validated proposals are unaffected.** When validation completes, formatting-only proposals without withheld cited evidence start as before. Contradictions are still refused with 409.
- **Unchanged:** stored proposals, digests and the Writer instruction wrapper (`2026-12-01.2`). The SIM-KESTREL proposal is not executed.
