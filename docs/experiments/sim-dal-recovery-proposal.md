# SIM-DAL engineering recovery proposal

**Closed.** This document preserves the approved proposal and acceptance criteria. Turn 1 passed and overall acceptance failed on the omitted typed date. Recovery is complete and echo was restored. [Result](sim-dal-recovery-results.md) · [Current handoff](../handoff.md)

This is a synthetic engineering recovery with the same four accepted originals. The first live attempt remains an official end-to-end FAIL with its receipts intact. The pinned reader and its no-model evidence already establish the container boundary and parser capability. The new test exercises Think through a source-linked brief and an authenticated editable workbook. [First live result](sim-dal-first-live-results.md) · [Evidence hashes](sim-dal-first-live-evidence.sha256)

## Fresh authorization requested

| Item | Proposed limit |
| --- | --- |
| Serving environment | Existing `mira-dev`. The same reader image at `sha256:0596fb35093ec046aad4ffa197375036c91bb25227eed7a7073c6c4e939eeaee`. Runtime echo with the Luna workspace and originals enabled. Paid Claude, Timeline and the one-shot diagnostic disabled. |
| Case and experiment | One fresh synthetic Studio case named **SIM-DAL recovery** and unused ledger `experiment-sim-dal-recovery-01`. Copy the same four accepted original files into the new case and verify the registered SHA-256 hashes. The prior case and its exhausted ledger stay available as evidence. |
| Owner turns | Two submissions by the owner. At most 16 Luna invocations per turn and 32 total. Up to 12 original selections per turn. The 16th native step has no tools and uses the evidence already collected. |
| Model limits | GPT-6-Luna Standard Responses, BYOK alias `default`, low reasoning, 32,000 estimated input tokens and 3,072 configured output tokens per call, 120 seconds per turn, zero retries. |
| Fresh model allocation | $0.10 reserved per turn and $0.20 total planned reservations. Keep both $0.30 ledger ceilings. The existing conservative policy charges the full estimated input at the cache-write rate when planning a dispatch. At both token caps the projection is $0.005536 per call, $0.088576 per turn and $0.177152 for 32 calls. Actual usage still settles from provider terminal events. |
| Fresh container allocation | Separate $0.05 allowance and at most 242 planned instance-seconds. One no-egress `standard-3` container per turn and up to 121 planned seconds each, including existing rounding. Keep 30 seconds for initialization, 8 seconds each for staging and parsing per selection, all existing per-file and result bounds, and observed termination. Nominal full-allocation compute projects to $0.01479104 before platform overhead and included usage. |

The requested fresh allocation is **$0.25**. The combined projection at the configured caps is about **$0.19194** before container platform overhead. Container estimates are separate from billing attribution. Keep the approved SIM-DAL synthetic policy. Collect attributed CPU, memory and disk when available. If attribution remains unavailable, account for the full 121 seconds for the affected instance and record actual usage as unknown. Require independent placement, digest, instance allocation and termination evidence, verified deadline and no-egress controls, the parser privilege boundary, and no additional placements. An unsafe or unresolved runtime condition and any unresolved Luna spend are blocking. [Owner accounting procedure](original-document-owner-test.md#approved-limits-and-synthetic-compute-policy) · [Container pricing](https://developers.cloudflare.com/containers/platform/pricing/)

## Execution after approval

Deploy the reviewed checkout through the existing Luna workspace mode command using `sim-dal-recovery-01`, the pinned image and the existing Studio and accounting checks. Verify the exact serving version, digest and effective profile twice. Use the owner test procedure for case registration and closure. The previous image diagnostic supplies the engineering preflight evidence. [Accepted original files](../../evals/clinical-originals/README.md#live-test-supplement) · [Owner procedure](original-document-owner-test.md#owner-turns-and-acceptance-evidence)

```powershell
npm run mode:think -- --confirm --experiment sim-dal-recovery-01 --cap-usd 0.30 --model openai/gpt-6-luna --byok-alias default --workspace --originals
```

1. **Readiness brief.** “Summarize site DAL-021 readiness. Read `dal-release-memo.pdf` page 1, `dal-sponsor-release-table.pdf` page 1 table 1, `dal-handover.docx` body block 1 and body table 1, and `dal-register.xlsx` sheet `개시대장`, range `A2:G2`. Read selections one at a time. Cite filenames and exact locations. Distinguish requirements and target dates from completion, and identify missing evidence.”
2. **Editable tracker, after turn 1 is cleared.** “Create an editable follow-up tracker from that brief. Recheck `dal-handover.docx` body table 1 and `dal-register.xlsx` sheet `개시대장`, range `A2:G2`, one at a time. Include a typed target date, evidence IDs and source locations. Make any unresolved status clear.”

Before turn 2, require a visible final brief, source-linked facts with authentic excerpts, the PDF page and table, Korean Word body and table, typed date at C2, F2 without a stored result and G2 explicitly blank. Confirm no duplicate booking, both ledger settlements, the one placement and its termination. After turn 2, verify the workbook tool completed and retrieve the actual XLSX through Studio's authenticated download route. Verify file hash, typed date, evidence links, unresolved status and persistence after reload. Preserve the replies, artifact, source snapshots, request and activity records, both ledgers and container evidence. Restore echo and verify the exact serving version twice. [Hold and closure procedure](original-document-owner-test.md#stop-and-restore-echo)
