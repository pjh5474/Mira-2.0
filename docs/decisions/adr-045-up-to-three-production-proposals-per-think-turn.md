# ADR-45 Up to three production proposals per Think turn

Comparative evaluation needs two editable deliverables for different audiences from one request: a site-facing letter and an internal CRA handoff. One Think turn can now save up to three independent production proposals. Each proposal has one output and one Writer run, and Writer execution stays sequential and owner-confirmed. `maxRequests` is unchanged (2 per case), so the second turn stays available for review. Local only, not deployed (2026-12-01).

- **Identity.** The first proposal of a turn keeps the historical identity: its ID is the turn's run ID, and its record and digest content are exactly as before. The second and third get `<runId>-p2` and `<runId>-p3`, and that ID is part of their hashed content, so a digest binds to one slot. Historical proposals, their digests (SIM-KESTREL `9f0faf78…` recomputes unchanged) and their Writer run IDs are unaffected.
- **Writer run IDs.** The first slot keeps the turn's UUID. Later slots use a UUID derived from the proposal ID, so a repeated start resolves to the same run. Retries keep random IDs.
- **Binding.** Approval requires the proposal ID and that proposal's exact digest, which covers output name, files, inspection flags, scope and brief. Another proposal's digest is refused. Within a turn:
  - output names must differ (ignoring case);
  - an identical repeat returns the saved proposal;
  - a fourth proposal is refused.
- **Admission.** Each Writer start keeps the evidence-scope check (ADR-42/43), the attempt and replay rules, and the case budget. Admission happens in the CaseLedger Durable Object, which processes one reservation at a time. Overlapping starts of different proposals therefore cannot together exceed the budget, and racing confirmations of one proposal resolve to one Writer run.
- **Independence.** Each proposal has its own state, retry eligibility and artifact. A sibling's failure does not affect retrieval of another's draft.
- **Tool and Studio.** The `proposeDocument` description states the capability: up to three per turn, one per deliverable, each approved separately. `getDocumentProduction` lists all of the turn's pending proposals. Studio shows one card per proposal and posts to that proposal's ID.
