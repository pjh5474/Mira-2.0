# Original documents in Studio

## Local owner procedure

From the repository root using the existing Node installation and lockfile dependencies, run:

```powershell
node scripts/think-rt/workspace-preview.mjs --originals
```

Open the newly printed loopback URL and sign in with the preview login. Create **SIM-DAL**, select the [three originals](../../evals/clinical-originals/README.md) together in the upload picker, confirm the synthetic-data acknowledgement and upload. The file list should show **원본 직접 읽기** for each file. The preview accepts any upload order and uses this turn's IDs from `sources.txt`. Send these requests in **Think 대화**, waiting for each response before sending the next.

1. “Summarize SIM-DAL readiness and cite the original sponsor memo, site handover and register.”
2. “Create an editable tracker for the items in your previous brief. Include a typed target date and evidence IDs.”

After turn 1, expand **도구 활동** and confirm three successful original reads and **읽은 문서 3/3**. After turn 2, confirm the register read and workbook generation succeeded. Use **XLSX 다운로드** in the second turn and check `workbook.xlsx` for the editable date `2036-06-17` and evidence `E1` linked to the register. Reload and reopen SIM-DAL to confirm both turns and the second download are still present. In **실행 이력**, subsecond durations appear in milliseconds. The two-execution limit disables another request.

The preview uses a fake provider and scripted reader. Fixture identity is checked against the registered name and SHA-256. The script reports missing reads and stages a workbook only when the register read supplies an evidence reference. **응답 완료** describes the model reply. Studio verifies settlement and workbook integrity before offering the authenticated download. Stop the local preview with Ctrl+C and start a fresh process to repeat both turns.

## Local acceptance

**PASS.** The owner personally replayed the corrected standalone Studio preview and confirmed all seven items.

1. PDF, DOCX and XLSX registration without companion JSON.
2. Successful reads of all three originals through the scripted reader.
3. Successful tracker generation.
4. Authenticated XLSX download.
5. Editable typed date and evidence ID.
6. Correct execution status and elapsed time.
7. Persistence after browser reload.

The standalone feature is locally exercised. The engineering replay also retrieved the workbook and matched the published SHA-256, then checked the date cell and register evidence. Real parser and container execution and Luna usage are awaiting live verification.

## Owner preview discrepancy

The browser registered the three matching fixtures as DOCX, XLSX, PDF in one batch. The earlier preview assumed PDF, DOCX, XLSX IDs. All four read calls failed format selection before a reader invocation, and workbook generation rejected the nonexistent evidence reference. Its fixed replies still claimed success. The integration test had used a separate script and uploaded in the assumed order. The corrected preview reads the catalog on both turns and uses the returned evidence reference. The original reader and format validation continue to use the booked snapshot.

## Verify a provisioned reader

An existing Linux development environment with Poppler, pdfplumber, python-docx 1.2 and openpyxl 3.1 can run the fixed reader directly. The commands below are smoke checks for the three libraries. They make no model calls.

```sh
python3 -I src/runtime/read-original.py pdf evals/clinical-originals/dal-release-memo.pdf '{"page":1}'
python3 -I src/runtime/read-original.py pdf evals/clinical-originals/dal-sponsor-release-table.pdf '{"page":1,"table":1}'
python3 -I src/runtime/read-original.py docx evals/clinical-originals/dal-handover.docx '{"block":1}'
python3 -I src/runtime/read-original.py docx evals/clinical-originals/dal-handover.docx '{"table":1}'
python3 -I src/runtime/read-original.py xlsx evals/clinical-originals/dal-register.xlsx '{"sheet":"개시대장","range":"A2:G2"}'
```

Expected observations include the release requirement in the memo and `DAL-021 | Written sponsor release` in the appendix table, Korean DOCX body text and the merged heading with its origin cell, and an XLSX typed date, a formula with a missing stored result, and a distinct blank. Python syntax was statically verified. This Windows workspace lacks the document libraries and Poppler, so a real parser and container-start smoke test remains blocked locally. The appendix is a separate live fixture because the accepted preview memo has no table.

## Capabilities and limits

The feature is implemented and its fake-provider Studio flow is locally exercised. It is disabled by default and requires the existing metered workspace profile and the separate `MIRA_THINK_ORIGINALS_ENABLED` flag. An original must belong to the booked case snapshot and match its registered SHA-256. TXT and MD continue to use the lightweight workspace and legacy prepared representations still work. The technical Skills instruct Think how to use the tools. Originals are staged read-only for one turn and retrieved by the host. No store credentials enter the reader container.

The internal reader uses the existing DocumentAgent container binding and a toolchain template less than seven days old. It checks the restored setup marker before writing any files. The reader-only entry point has internet disabled and does not invoke Claude Code. It reuses one container within the turn and refuses a restart. The root-owned parser and original files are read by the unprivileged `agent` user. It allows eight selections and up to 8 MiB per original, with a 30-second initialization budget and up to eight seconds each for staging and processing a selection, all subject to the booked 120-second turn. The entry point calculates its remaining lifetime after restore against the booked deadline. A processing timeout or oversized output closes the reader and requests immediate destruction. The operator Think record tracks initialization, staging and processing separately from Luna usage. The local RPC regression command uses a stub container.

```powershell
node --import ./scripts/shim/register.mjs --test scripts/test-original-reader.mjs
```

The PDF path reads text-layer pages and tables detected by pdfplumber. DOCX locations refer to main body structure. XLSX reads bounded ranges with stored values and no recalculation. Scan OCR, exact Word pagination and layout, general rendering, external formula evaluation, persistent caching, and owner-reviewed Skill drafting are deferred. The shared workbook tool supports typed dates, readable width defaults, wrapping, frozen headers and direct evidence IDs. Filters and validation are deferred because adding the container round trip solely for workbook styling would change this milestone's execution and accounting budget.

## Before any live owner test

Use the existing `mira-dev` environment and standing Gateway attestation. The original preflight was blocked because the production reader required a booked Think turn and the echo diagnostics used another container path. The operator-only diagnostic now shares the production restore, marker check, staging, integrity check, parser selection, deadlines and teardown. Its separate compute reservation allows one attempt under echo with Think and paid Claude disabled. The production Think path still requires both ledger reservations.

### Run the operator-only diagnostic after approval

1. Confirm verified echo, the unused `sim-dal-originals-01` experiment ledger, and access to the existing Containers instance and usage views. Use `POST /api/admin/template/state` to check the trusted snapshot record and marker. Require a snapshot less than seven days old. Stop if any of these prerequisites fail. Template preparation requires separate approval.
2. Have the owner create the fresh SIM-DAL case and upload the four approved originals through Studio under the synthetic-data acknowledgement. Check the registered hashes. Record the case ID and use the same case for the owner turns. Echo may show the documents as needing representations until originals mode is enabled.
3. After approval of the revised checkout and the diagnostic deployment, set `$caseId` to that case ID and deploy to existing `mira-dev` in echo with container rollout skipped. The case pin arms the one-shot diagnostic for those four fixture identities only.

   ```powershell
   npm exec -- wrangler deploy --env dev --containers-rollout=none --var "MIRA_ORIGINAL_READER_PREFLIGHT_CASE_ID:$caseId"
   ```

4. Verify the exact serving version and echo flags twice. With the existing admin credential, use `GET /api/admin/original-reader-preflight` to confirm the authorized case and an empty record. Send one `POST` to that same path with zero body bytes and no query parameters. Empty HTTP body framing is accepted. A non-empty payload is rejected before claiming the reservation. If the response is lost, retrieve the durable record with `GET`. A claimed reservation is never reset or repeated. This diagnostic holds one 120-second deadline with the existing one-second allocation rounding, and has no path to either provider.
5. Require `outcome: completed`, five expected selections with faithful PDF, DOCX and XLSX results, `stagingVerified: true`, and a `stoppedAt` within the 121-second allocation. The first read initializes the reader and subsequent reads reuse it. Preserve the record, including outputs, phase timings, instance ID and time window. Correlate `instanceId` with one Cloudflare placement and observed termination. Use the existing `containersUsageAdaptiveGroups` view to collect CPU time, allocated memory and disk for that instance and window. A fee projection from elapsed time is separate from observed usage. Hold live activation on failed or missing evidence, an unconfirmed stop, or an exceeded allowance. [Cloudflare Containers API](https://developers.cloudflare.com/api/resources/containers/) · [Containers analytics](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-container-metrics/)
6. Activate the approved Luna profile only after preflight acceptance. Follow the exact-version verifier below and confirm the diagnostic `GET` now reports `authorizedCaseId: null`. Keep the restored echo version disarmed too. Any earlier failed or ambiguous preflight stays in the operator record.

### Proposed separate authorization

| Item | Effective limit or proposed allowance |
| --- | --- |
| Runtime and tools | Existing `mira-dev`, runtime `echo`, `MIRA_PAID_EXECUTION=false`, Think workspace and originals enabled, Timeline disabled. Think uses the metered `openai/gpt-6-luna` Standard Responses route, BYOK alias `default`, low reasoning and the exact workspace tool list with `readDocument`. Use four synthetic originals and no companion JSON or Claude model call. |
| Requests and accounting | One new SIM-DAL case and two requests submitted personally by the owner. Two occupied execution slots per case and experiment, with a runtime limit of six booking records to account for confirmed zero-dispatch releases. Authorize only the two listed submissions, even after a release. Reserve $0.10 per turn, $0.20 for the two planned turns. The case and experiment each retain the $0.30 ledger ceiling. |
| Luna invocations and tokens | At most 10 invocations per request and 20 total. The local pre-dispatch estimator admits at most 32,000 input tokens per invocation. The Responses request sets `max_output_tokens=3072` per invocation. Worst configured projection at those limits is 640,000 estimated input tokens and 61,440 requested output tokens across both turns. |
| Retries | Zero automatic model retries, no fallback route, no reader restart and no replacement test request. Recover an ambiguous POST by reading the original request key and settlement records. |
| Reader execution | At most one no-egress `standard-3` container per owner turn and one separately authorized no-model restore check with the same envelope. The turn deadline is 120 seconds from booking. Plan up to 121 seconds per instance, including startup and one second for deadline rounding. Initialization has 30 seconds. Staging and processing each have an 8-second budget per selection within the turn. Processing requests container destruction on timeout and the process wrapper has a 1-second kill grace. Limit 8 selections per turn, 8 MiB per original and 6,500 bytes per response. |
| Container compute | Proposed allowance of $0.05 for up to 363 `standard-3` instance-seconds across the preflight and two turns. At full nominal allocation this represents 726 vCPU-seconds, 2,904 GiB-seconds of memory and 5,808 GB-seconds of disk. Expected billing estimate at full CPU and before included usage is $0.02219. |

At the Standard short-context rates used by Mira, the full-limit Luna projection is $0.11072 at $0.125 per million estimated input tokens and $0.50 per million output tokens. Together with the container estimate, the proposed total is about **$0.133**. The requested allowance is **$0.25** across the $0.20 of planned model reservations and separate $0.05 container allowance. The runtime ledger limits local admission using estimated cost. Estimation error, platform teardown and actual billed usage can differ from the projection. The container allowance is an operator stop condition, and the plan excludes Workers, Durable Objects, logs, other service charges and template rebuilding. [OpenAI pricing](https://platform.openai.com/pricing/) · [Cloudflare Containers pricing](https://developers.cloudflare.com/containers/platform/pricing/)

### Owner turns and acceptance evidence

After authorization and preflight, deploy only the approved checkout using the owner-operated mode command. `sim-dal-originals-01` is the proposed experiment ID and must be unused. The verifier requires two exact-version status reads with the expected profile and tools.

```powershell
npm run mode:think -- --confirm --experiment sim-dal-originals-01 --cap-usd 0.30 --model openai/gpt-6-luna --byok-alias default --workspace --originals
```

Reopen the same fresh **SIM-DAL** case in Studio with the [three accepted preview originals plus the table appendix](../../evals/clinical-originals/README.md#live-test-supplement). Check the names, SHA-256 and **원본 직접 읽기** access before booking. The owner submits each request after reviewing the previous checkpoint.

1. “Summarize site DAL-021 readiness. Read the sponsor memo page and the release appendix’s table, the Korean handover body and table, and the Korean register. Read original selections one at a time. Cite filenames and exact page, table, body block or cell locations. Distinguish requirements and target dates from completion, and identify any missing evidence.” Verify separate PDF page and table results, Korean DOCX body text and merged heading, Korean XLSX values with exact cells including a typed date, a formula with no stored result and a blank, and source-linked reasoning.
2. “Create an editable follow-up tracker from that brief. Recheck the Korean handover table and register one at a time. Include a typed target date, evidence IDs and source locations. Make any unresolved status clear.” Verify both original reads and workbook generation in Studio. Download the workbook through Studio, match the downloaded SHA-256 to the published hash and inspect the typed date, evidence links and excerpts against the originals. Reload and reopen SIM-DAL and confirm the published tracker and both turns are still visible.

For each turn, record the Studio run ID, duration, terminal state, consulted sources and ordered tools. Use the admin `GET /api/admin/think/<case-id>/requests` record for `documentReads`, terminal provider usage and both settlement acknowledgements. Compare costs and uncertainty flags on the case and experiment ledgers. Check that each turn shows one initialization followed by zero initialization on subsequent successful reads. Correlate this with a single container placement per `reader-<run-id>` and observed stop in the existing Cloudflare Containers view. Record initialization, staging and processing separately. Collect `cpuTimeSec`, `allocatedMemory` and `allocatedDisk` from `containersUsageAdaptiveGroups`, filtered to the instance IDs and observation window. Record the instance start and stop times alongside the cost projection. Treat unavailable or unattributable billing metrics as unresolved. [Cloudflare Containers API](https://developers.cloudflare.com/api/resources/containers/) · [Containers analytics](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-container-metrics/)

### Stop and restore echo

Hold turn 2 if turn 1 fails any required read or evidence check, hits a limit, drifts from the approved configuration, has unknown or mismatched spend, or its container has yet to stop. Stop submissions if a reader exceeds the observed lifecycle allowance or the compute allowance is at risk. Record the failure without rerunning. If still settling, use read-only recovery and the operator settlement flush as needed. Once no requests remain open, restore with `npm run mode:echo` and confirm two exact-version status reads with Think, workspace, originals, Timeline and paid Claude execution disabled. Re-download any eligible artifact through its authenticated route after echo and compare the hash. If intake must close while accounting is open, use the separately authorized `node scripts/mode.mjs shutdown --confirm`, verify echo, and retain the original ledgers for reconciliation. Confirm container termination independently of the mode change.
