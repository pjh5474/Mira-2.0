# Original documents in Studio

**Milestone complete.** The local owner preview and digest-pinned reader diagnostic passed. The first live test and engineering recovery remain overall FAIL. Reopen this runbook for execution only when a concrete new issue warrants it and the owner authorizes it. [First live result](sim-dal-first-live-results.md) · [Recovery result](sim-dal-recovery-results.md) · [Next session](../handoff.md#next-session)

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

The standalone feature is locally exercised. The separate local engineering replay also retrieved the workbook, matched the published SHA-256 and inspected the date and its evidence. The later image diagnostic verified real parser and container execution, and both live test records contain settled Luna usage. [Reader decision](../decisions/adr-029-prebuilt-document-reader-on-the-existing-container-binding.md)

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

Expected observations include the release requirement in the memo and `DAL-021 | Written sponsor release` in the appendix table, Korean DOCX body text and the merged heading with its origin cell, and an XLSX typed date, a formula with a missing stored result, and a distinct blank. The standalone Windows preview uses a scripted reader. The Cloudflare image diagnostic supplies the real parser and container verification. The appendix is a separate live fixture because the accepted preview memo has no table.

## Capabilities and limits

The feature is implemented and its fake-provider Studio flow is locally exercised. It is disabled by default and requires the existing metered workspace profile and the separate `MIRA_THINK_ORIGINALS_ENABLED` flag. An original must belong to the booked case snapshot and match its registered SHA-256. TXT and MD continue to use the lightweight workspace and legacy prepared representations still work. The technical Skills instruct Think how to use the tools. Originals are staged read-only for one turn and retrieved by the host. No store credentials enter the reader container.

The current Think reader uses a digest-pinned image through the existing DocumentAgent binding. It checks the image and baked toolchain hashes before staging. Internet access is disabled, and the fixed launcher uses `setpriv` to run the parser with explicit reduced privileges and verify original-file protections. The reader reuses one container per turn and refuses a restart. The current workspace profile allows 16 native Think steps and twelve original selections, up to 8 MiB per original, with 30 seconds for initialization and up to eight seconds each for staging and processing a selection within the booked 120-second turn. A processing timeout or oversized output closes the reader and requests destruction. The Think record tracks initialization, staging and processing separately from Luna usage. The local RPC regression command uses a stub container. [Current architecture](../architecture.md)

```powershell
node --import ./scripts/shim/register.mjs --test scripts/test-original-reader.mjs
```

The PDF path reads text-layer pages and tables detected by pdfplumber. DOCX locations refer to main body structure. XLSX reads bounded ranges with stored values and no recalculation. Scan OCR, exact Word pagination and layout, general rendering, external formula evaluation and persistent caching are deferred. The shared workbook tool supports typed dates, readable width defaults, wrapping, frozen headers and direct evidence IDs. Filters and validation remain deferred. Owner-reviewed Skill drafting has its own [procedure](agent-authored-skills-owner-test.md).

## Before any live owner test

The sections below preserve the original closed experiment's operating procedure, approved limits and prompts. Its 10-invocation, eight-selection profile was superseded by the 16-step, twelve-read recovery profile. Neither the original authorization nor the SIM-DAL compute exception applies to a new experiment. [Recovery scope](sim-dal-recovery-proposal.md) · [Canonical handoff](../handoff.md)

Use the existing `mira-dev` environment and standing Gateway attestation. The operator-only diagnostic shares the production image startup, privilege checks, staging, parser selections, deadlines and teardown. Its separate reservation allows one attempt under echo with Think and paid Claude disabled. The production Think path requires both ledger reservations. The historical snapshot attempt failed before staging and remains preserved under `runs/sim-dal-originals-01/` and its original reservation.

### Build, deploy and run one approved diagnostic

1. Confirm an approved Linux builder is available, verify the pinned base, Debian packages and wheel metadata, and check verified echo and the unused `sim-dal-originals-01` experiment ledger. Use the same case and its four already registered originals. Compare the registered hashes before execution.
2. On the approved Linux builder, build the reader once from the repository root for `linux/amd64`. The Dockerfile runs the production launcher with the same privilege drop and checks the baked toolchain before the build completes. Push once to the existing managed registry using the installed Wrangler. Record the pushed digest, parser hash, package lock and build receipt.

   ```powershell
   $revision = git rev-parse --short HEAD
   docker build --platform linux/amd64 --file src/runtime/reader.Dockerfile --tag "mira-original-reader:$revision" .
   npm exec -- wrangler containers push "mira-original-reader:$revision"
   ```

3. Replace the dev `containers[].images.reader` Dockerfile source in `wrangler.jsonc` with `{ "image": "registry.cloudflare.com/<account>/mira-original-reader@sha256:<digest>" }` before deployment. Deploy once with `npm exec -- wrangler deploy --env dev --var "MIRA_ORIGINAL_READER_PREFLIGHT_CASE_ID:$caseId"` to apply the image map in echo. The Dockerfile source is for development. Deploy the pushed digest so Wrangler can use it without another build. [Named images](https://developers.cloudflare.com/containers/guides/image-management/)
4. Verify the exact serving version and echo flags twice. On each check, use authenticated `GET /api/admin/original-reader-preflight` to confirm the same reader image digest, authorized case and empty image-attempt record. Send one authenticated `POST` with zero body bytes and no query parameters. If the response is lost, use `GET` to recover the original record. A claimed reservation is never reset or repeated.
5. Require `outcome: completed`, the approved `readerImage`, `toolchainVerified`, `noEgressConfigured`, `parserPrivilegesVerified`, `stagingVerified` and a `stoppedAt` within 121 seconds. Inspect all five results for PDF page and table fidelity, Korean DOCX body and table fidelity, and typed XLSX cells with source coordinates. Confirm the phase timings and first-read initialization only. Retrieve Cloudflare placement evidence independently and verify this exact instance, image, allocation and terminal timestamp. Check for unexpected or additional placements and reconcile the record under the policy below.
6. Activate the approved Luna profile after all engineering checks pass. Verify the serving version, effective limits and image digest twice and confirm `authorizedCaseId: null` on the diagnostic `GET`. Keep the restored echo version disarmed too.

### Approved limits and synthetic compute policy

| Item | Effective limit or proposed allowance |
| --- | --- |
| Runtime and tools | Existing `mira-dev`, runtime `echo`, `MIRA_PAID_EXECUTION=false`, Think workspace and originals enabled, Timeline disabled. Think uses the metered `openai/gpt-6-luna` Standard Responses route, BYOK alias `default`, low reasoning and the exact workspace tool list with `readDocument`. Use four synthetic originals and no companion JSON or Claude model call. |
| Requests and accounting | One new SIM-DAL case and two requests submitted personally by the owner. Two occupied execution slots per case and experiment, with a runtime limit of six booking records to account for confirmed zero-dispatch releases. Authorize only the two listed submissions, even after a release. Reserve $0.10 per turn, $0.20 for the two planned turns. The case and experiment each retain the $0.30 ledger ceiling. |
| Luna invocations and tokens | At most 10 invocations per request and 20 total. The local pre-dispatch estimator admits at most 32,000 input tokens per invocation. The Responses request sets `max_output_tokens=3072` per invocation. Worst configured projection at those limits is 640,000 estimated input tokens and 61,440 requested output tokens across both turns. |
| Retries | Zero automatic model retries, no fallback route, no reader restart and no replacement test request. Recover an ambiguous POST by reading the original request key and settlement records. |
| Reader execution | At most one no-egress `standard-3` container per owner turn and one approved no-model image diagnostic. The turn deadline is 120 seconds from booking. Plan up to 121 seconds per instance, including startup and one second for deadline rounding. Initialization has 30 seconds. Staging and processing each have an 8-second budget per selection within the turn. Processing requests container destruction on timeout and the process wrapper has a 1-second kill grace. Limit 8 selections per turn, 8 MiB per original and 6,500 bytes per response. |
| Container compute | $0.05 for up to 484 planned `standard-3` instance-seconds, including the failed snapshot attempt, one image diagnostic and two owner turns. At full nominal allocation this represents 968 vCPU-seconds, 3,872 GiB-seconds of memory and 7,744 GB-seconds of disk. The full-allocation projection is about $0.0296 before platform overhead and included usage. |

The allocation is **$0.25** across $0.20 in planned Luna reservations and the separate $0.05 compute allowance. Build and ancillary costs are outside this allocation. Carry the full 121 seconds for the failed historical placement. For SIM-DAL synthetic work only, prefer attributed CPU, memory and disk from `containersUsageAdaptiveGroups`. If rows remain unavailable, account for the full 121 seconds for that instance and record **actual usage unknown**. An estimate is separate from invoice reconciliation. Before proceeding, independently verify placement, approved image, configured instance allocation, termination, deadlines and lack of additional placements. Confirm no-egress configuration and actual parser-process privilege checks. Missing or unsafe runtime evidence and unresolved Luna accounting still block activation or the next turn. [Cloudflare Containers pricing](https://developers.cloudflare.com/containers/platform/pricing/) · [Containers analytics](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-container-metrics/)

### Owner turns and acceptance evidence

After authorization and preflight, deploy only the approved checkout using the owner-operated mode command. `sim-dal-originals-01` is the proposed experiment ID and must be unused. The verifier requires two exact-version status reads with the expected profile and tools.

```powershell
npm run mode:think -- --confirm --experiment sim-dal-originals-01 --cap-usd 0.30 --model openai/gpt-6-luna --byok-alias default --workspace --originals
```

Reopen the same fresh **SIM-DAL** case in Studio with the [three accepted preview originals plus the table appendix](../../evals/clinical-originals/README.md#live-test-supplement). Check the names, SHA-256 and **원본 직접 읽기** access before booking. The owner submits each request after reviewing the previous checkpoint.

1. “Summarize site DAL-021 readiness. Read the sponsor memo page and the release appendix’s table, the Korean handover body and table, and the Korean register. Read original selections one at a time. Cite filenames and exact page, table, body block or cell locations. Distinguish requirements and target dates from completion, and identify any missing evidence.” Verify separate PDF page and table results, Korean DOCX body text and merged heading, Korean XLSX values with exact cells including a typed date, a formula with no stored result and a blank, and source-linked reasoning.
2. “Create an editable follow-up tracker from that brief. Recheck the Korean handover table and register one at a time. Include a typed target date, evidence IDs and source locations. Make any unresolved status clear.” Verify both original reads and workbook generation in Studio. Download the workbook through Studio, match the downloaded SHA-256 to the published hash and inspect the typed date, evidence links and excerpts against the originals. Reload and reopen SIM-DAL and confirm the published tracker and both turns are still visible.

For each turn, record the Studio run ID, duration, terminal state, consulted sources and ordered tools. Use the admin `GET /api/admin/think/<case-id>/requests` record for `documentReads`, terminal provider usage and both settlement acknowledgements. Compare costs and uncertainty flags on the case and experiment ledgers. Check that each turn shows one initialization followed by zero initialization on subsequent successful reads. Correlate this with a single container placement per `reader-<run-id>` and observed stop in the existing Cloudflare Containers view. Record the image digest, instance allocation, initialization, staging and processing times, and start and stop times. Reconcile observed or unknown actual container usage using the approved synthetic policy. [Cloudflare Containers API](https://developers.cloudflare.com/api/resources/containers/) · [Containers analytics](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-container-metrics/)

### Stop and restore echo

Hold turn 2 if turn 1 fails any required read or evidence check, hits a limit, drifts from the approved configuration, has unresolved Luna spend or placement evidence, or its container has yet to stop. Apply the synthetic compute policy to missing attributed container usage. Stop submissions if a reader exceeds the observed lifecycle allowance or the compute allowance is at risk. Record the failure without rerunning. If still settling, use read-only recovery and the operator settlement flush as needed. Once no requests remain open, restore with `npm run mode:echo` and confirm two exact-version status reads with Think, workspace, originals, Timeline and paid Claude execution disabled. Re-download any eligible artifact through its authenticated route after echo and compare the hash. If intake must close while accounting is open, use the separately authorized `node scripts/mode.mjs shutdown --confirm`, verify echo, and retain the original ledgers for reconciliation. Confirm container termination independently of the mode change.
