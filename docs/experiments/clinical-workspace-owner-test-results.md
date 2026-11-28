# SIM-HARBOR owner test closure and development priorities

## Closure

Both owner-submitted Studio turns answered in one fresh synthetic case. The brief distinguished documented prerequisites, unresolved items, planned milestones and written sponsor activation. The tracker has four follow-up rows and eleven evidence records. All eleven quotations matched the registered representations. All three original files and their representation hashes matched. [Original brief](../../runs/workspace-owner-01/turn-1-response.txt) · [Second reply](../../runs/workspace-owner-01/turn-2-response.txt) · [Original tracker](../../runs/workspace-owner-01/turn-2-workbook.xlsx) · [Evidence manifest](clinical-workspace-owner-test-evidence.sha256)

| Turn | Luna invocations | Duration | Input / output tokens | Estimated cost |
|---|---:|---:|---:|---:|
| Readiness brief | 6 | 14.007 s | 17,625 / 967 | $0.001193475 |
| Follow-up tracker | 8 | 22.464 s | 36,329 / 2,676 | $0.002397130 |
| Total | 14 | | 53,954 / 3,643 | $0.003590605 |

Each turn reserved $0.10. Both ledgers settled known usage, with $0.003590 total at ledger precision and no open or unmatched entries. Both turns activated Clinical Core and Site Readiness and read all three sources. [Ordered activity and settlement](../../runs/workspace-owner-01/capture-summary.json) · [Model records](../../runs/workspace-owner-01/think-requests.json)

Workspace version `0b14e09a-f643-4e79-8a20-fc31095d5e3c` served the test. Echo version `82a936d1-3678-47ad-ba6a-48b7ba734ea3` was verified twice with Think, Workspace, Timeline and paid Claude execution disabled. An authenticated download after restoration returned the same 6,467 bytes and SHA-256 `2c765a70a09190b5f79dcdda5a2819cab9c78ec3329a15afa3c56836c186bfff`. Both ledgers were unchanged. The E1 and two prior Timeline evidence manifests still match. The official E1-L FAIL, first-live Timeline FAIL and engineering confirmation PASS remain preserved. [Post-echo check](../../runs/workspace-owner-01/artifact-after-echo.json)

## Reusable clinical learning

- Track action closure separately from fulfillment of the underlying clinical requirement.
- Receipt of an ethics decision leaves applicable acceptance unverified until the decision documents acceptance for the relevant version and scope.
- A shared sponsor responsibility can require separate site-level completion statuses and closure evidence.
- Prefer direct evidence IDs on tracker rows with a corresponding Sources entry.
- Distinguish documented requirements from proposed administrative tracking steps, such as updating a release log.

Carry these principles into a future approved Skill revision. Keep clinical reasoning with the agent. The original outputs remain unchanged.

## Observed Studio and tool behavior

The case run list inferred Think status from artifact presence, so the answered brief appeared as Unknown. The Think branch omitted elapsed time, and the generic renderer showed zero. The model-generated `sandbox:/workspace/workbook.xlsx` path was invalid in Studio. The authenticated workbook download worked. [Case run projection](../../src/studio/api.ts) · [Studio rendering](../../src/studio/app.js.txt)

The failed native `ls` and `find` calls targeted the global root. Confinement refused them, and both turns recovered at their scoped root. The first workbook call failed the exact-quote guard and the corrected attempt succeeded. The captured arguments were truncated, so the exact rejected quote could not be identified. [Tool transcript](../../runs/workspace-owner-01/transcript.json)

The [consolidated adoption proposal](document-tool-adoption-proposal.md) carries these findings into the next Studio milestone, including original-file reading, shared workbook improvements and native Skill authoring.
