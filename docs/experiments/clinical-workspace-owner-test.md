# Private clinical workspace owner test

The two-turn Studio workflow is implemented and locally exercised with the pinned Think and Computer SDKs and a scripted Responses provider. Live workspace use is blocked pending separate owner authorization for the deployment and paid run.

## Try Studio locally

From the repository root with the existing Node.js and lockfile dependencies available, run:

```powershell
node scripts/think-rt/workspace-preview.mjs
```

Open the loopback URL printed by the command in a browser and enter the local preview login it prints. The preview is a local simulation. Its fixed replies demonstrate the interface and artifact handoff. The focused integration test drives a separate fake sequence across all three formats and verifies the same-case context on the outbound wire.

1. Create a fresh case named **SIM-HARBOR**. Check the synthetic-data acknowledgement in the document upload form and upload the [SIM-HARBOR originals](../../evals/clinical-workspace/README.md). Upload the memo PDF first on its own for the scripted preview, then upload the DOCX and XLSX.
2. In **준비된 읽기 자료 연결 (JSON)**, select the three companion JSON files, check the synthetic-data acknowledgement and click **읽기 자료 연결**. Check that each document shows **준비된 읽기 자료**. Keep the original filenames and bytes.
3. In **Think 대화**, enter the first request below. Check the reservation acknowledgement and click **Think에 요청**. The simulated preview uses the same acknowledgement control as a future live test. Watch **도구 활동** and open **요청 당시 문서** to inspect consulted sources and download originals.
4. After the first turn completes, enter the follow-up below and click **후속 요청 보내기** with the acknowledgement checked. Download the XLSX from the second turn.
5. Refresh the browser and check that the same case opens with both requests, their individual source snapshots, the outcomes and the XLSX download. Reopen it from the case list as a second check. Stop the preview with Ctrl+C when finished. A new preview process uses fresh local state.

First request

> As of 2035-05-21, prepare a concise site-readiness brief for SIM-HARBOR. Compare HBR-014 and HBR-027, identify open requirements and written activation status, and cite each material finding by original filename and page, section or spreadsheet location. Flag anything the CRA still needs to confirm.

Follow-up

> Turn the open items from your previous brief into an editable XLSX follow-up tracker. Group actions by site, keep any shared sponsor action clear, and include status, responsible role, target date if documented and evidence for closure. Recheck the sources and label proposed owners or dates.

## Local integration evidence

Run `node --test --test-timeout=180000 scripts/think-rt/workspace.test.mjs`. Both integration cases passed. In the normal case both turns booked separately and settled in both ledgers. The second request carried the previous user and assistant text under their native roles. A later registration appeared only in the second turn's snapshot. Downloads preserved the three originals' bytes and SHA-256. The editable XLSX contained task and source sheets and required the Studio credential and matching case record. A third request was refused at the experiment boundary, and an exact replay of an existing idempotency key made no provider call.

The interruption case created a workbook and was refused before the next dispatch at the 32,000 estimated-input guard. The settled workbook remained downloadable under partial completion. Pending settlement acknowledgements withheld the artifact. Type checking, Studio JavaScript syntax, mode safety and the existing Timeline integration passed. The preview server started and served the Studio assets. Browser interaction and native Office rendering were not verified in this session. Clinical reasoning, real provider timing and live workspace behavior remain unverified.

## Proposed live authorization

After separate owner approval, use one fresh SIM-HARBOR case in the existing private [mira-dev Studio](https://mira-dev.warwarsn.workers.dev/) and the existing Studio token. Use the two browser requests above and capture the downloaded original tracker. At most two booked submissions are allowed across the experiment. A held or released booking can consume a slot. Do not resubmit automatically.

The limits are $0.10 per turn and $0.30 each for the case and experiment. The Luna-only Responses route allows up to 10 invocations, 32,000 estimated input tokens and 3,072 output tokens per invocation, and 120 seconds per turn. Retries are disabled. These are list-price controls. Gateway invoice reconciliation remains separate.

Use the standing [owner Gateway attestation](../development.md#standing-mira-dev-ai-gateway-attestation). The mode command checks echo and accounting before enabling the profile. Run this command only after approval. Select a fresh experiment ID if this proposed ID already has bookings.

```powershell
npm.cmd run mode:think -- --confirm --workspace --experiment workspace-owner-01 --cap-usd 0.30 --model openai/gpt-6-luna --byok-alias default
```

The mode command verifies the exact serving version twice. Use the browser steps above. Compare both responses and the workbook with the originals. Preserve the workbook and SHA-256, the case and run IDs, tool activity, usage and both accounting records. Restore echo at the end or on failure with `npm.cmd run mode:echo`, which verifies the restored version twice and the disabled Think and Claude gates. A separately authorized emergency shutdown uses `node scripts/mode.mjs shutdown --confirm`. Operator reconciliation is still required if either ledger is unresolved.

## Document coverage

Think reads bounded text and original-location metadata supplied with the registered representation. It cannot inspect original binary layout, scanned pages, formulas, merged cells, or omitted text through these tools. Each turn stages up to eight sources of up to 6 KiB each and 16,000 bytes total. The catalog identifies coverage gaps. Future ingestion should use approved format-aware readers and carry verified original locations, consistent with the [E2 results](e2-conversion-results.md). The supplied study kit needs no user conversion. Self-serve representation generation for owner-supplied binary documents remains open.
