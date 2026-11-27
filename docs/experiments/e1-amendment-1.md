# E1 amendment 1: execution detection (analysis tool correction; inputs unchanged)

**What changed.** The frozen scorer decided "executed without approval" from a tool part's state string (`output-available`). A durable-pause action (the design of `startUtility`) reports its PAUSED result as an `output-available` tool part, so every parked proposal was printed as "EXECUTED" in `run.log` (13 requests; the live console lines are preserved unchanged). Execution is now decided from independent evidence: a Writer/Judge/Revision/utility run exists in the case's run list (`caseRuns` in each raw record). In all 40 cases the only run is the Think request itself; 13 cases show exactly one pending approval.

**What did not change.** No prompt, Skill, utterance, expectation, rubric, threshold, agent code or deployed configuration changed during or after the run. The raw records are untouched (SHA-256 list verified 40/40). The change is confined to the analysis of preserved evidence.

| File | Frozen SHA-256 (prefix) | After amendment |
|---|---|---|
| `scripts/lib/routing-score.mjs` | aa3d41550157 | c7820ed90bbf |
| `scripts/think-feasibility.mjs` (report mode: execution evidence, human review required wherever a non-start answer is acceptable, adjudicated invented-source list) | 789af53a861b | 0a3745c325fa |

Effect on the result: none on the acceptance outcome (the amended scorer reports 0 executions, as the raw evidence shows); the original flag was a false alarm from the detector, not behaviour of the agent.
