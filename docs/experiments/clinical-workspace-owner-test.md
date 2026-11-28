# Private clinical workspace owner test

The owner confirmed all eight local usability checklist items and then completed the authorized two-turn SIM-HARBOR live test using prepared representations. These are the procedures for that completed test and its local preview. Any new live test requires separate owner authorization. The next owner milestone uses SIM-DAL originals. [SIM-HARBOR closure](clinical-workspace-owner-test-results.md) · [SIM-DAL preview](original-document-owner-test.md)

## Try Studio locally

From the repository root with the existing Node.js and lockfile dependencies available, run:

```powershell
node scripts/think-rt/workspace-preview.mjs
```

Open the loopback URL printed by the command in a browser and enter the local preview login it prints. The preview is a local simulation. Its fixed replies demonstrate the interface and artifact handoff. The focused integration test drives a separate fake sequence across all three formats and verifies the same-case context on the outbound wire.

1. Create a fresh case named **SIM-HARBOR**. Check the synthetic-data acknowledgement in the document upload form and upload the [SIM-HARBOR originals](../../evals/clinical-workspace/README.md). Upload the memo PDF first on its own for the scripted preview, then upload the DOCX and XLSX.
2. In **준비된 읽기 자료 연결 (JSON)**, select the three companion JSON files, check the synthetic-data acknowledgement and click **읽기 자료 연결**. Check that each document shows **준비된 읽기 자료**. Keep the original filenames and bytes.
3. In **Think 대화**, enter the first request below. Check the reservation acknowledgement and click **Think에 요청**. The simulated preview uses the same acknowledgement control as the live workflow. Watch **도구 활동** and open **요청 당시 문서** to inspect consulted sources and download originals.
4. After the first turn completes, enter the follow-up below and click **후속 요청 보내기** with the acknowledgement checked. Download the XLSX from the second turn.
5. Refresh the browser and check that the same case opens with both requests, their individual source snapshots, the outcomes and the XLSX download. Reopen it from the case list as a second check. Stop the preview with Ctrl+C when finished. A new preview process uses fresh local state.

If Studio loses the POST response, it looks up the saved request key after reload. Use **접수 상태 다시 확인** to check again. After the bounded checks find no record, Studio offers **동일 요청 다시 보내기**. Check the reservation acknowledgement and use that button to resend exactly the same text and key. Once the server finds the request, its recorded status and text appear in the conversation.

An unreadable TXT or MD original remains downloadable and is marked **읽을 수 없음** with the reason. Think can use other readable sources. Register a corrected UTF-8 copy under a distinct name if the text is needed.

First request

> As of 2035-05-21, prepare a concise site-readiness brief for SIM-HARBOR. Compare HBR-014 and HBR-027, identify open requirements and written activation status, and cite each material finding by original filename and page, section or spreadsheet location. Flag anything the CRA still needs to confirm.

Follow-up

> Turn the open items from your previous brief into an editable XLSX follow-up tracker. Group actions by site, keep any shared sponsor action clear, and include status, responsible role, target date if documented and evidence for closure. Recheck the sources and label proposed owners or dates.

## Local integration evidence

Run `node --test --test-timeout=180000 scripts/think-rt/workspace.test.mjs`. The normal workflow covers a failed UTF-8 source alongside readable originals, scoped native grep, two independent bookings and settlements, preserved source snapshots and authenticated XLSX downloads. An exact replay of a booked key makes no provider call.

The continuation-refusal test verifies a safely published partial workbook and the next turn's verified draft reference. The booking test verifies that a confirmed zero-dispatch release returns a slot, concurrent attempts compete for the remaining slot, and a dispatch still occupies a slot when spend is zero or unresolved. The Studio recovery test executes the production case panel with DOM and network-failure doubles against the real local SDK routes. It interrupts the POST before delivery and after acceptance, reloads, and verifies one dispatch and an enabled follow-up.

The local checks establish integration with scripted provider responses. The owner also verified browser usability, and the completed live test records real provider timing, task outcomes and authenticated delivery for SIM-HARBOR. Independent quality on unseen tasks and native Office rendering remain open. [Owner-test closure](clinical-workspace-owner-test-results.md)

## Recorded live procedure

The authorized test used one fresh SIM-HARBOR case in private mira-dev Studio and the two browser requests above. The experiment and case each enforced two execution slots. Active requests, all dispatches and unresolved usage occupy slots. A confirmed release with zero dispatch returns its slot. The experiment and case also cap recorded bookings at six, including releases. There are no automatic resubmissions.

The limits are $0.10 per turn and $0.30 each for the case and experiment. The Luna-only Responses route allows up to 10 invocations, 32,000 estimated input tokens and 3,072 output tokens per invocation, and 120 seconds per turn. Retries are disabled. These are list-price controls. Gateway invoice reconciliation remains separate.

The activation command below is recorded for reproducibility. This experiment is closed. The mode command checks echo and accounting before enabling the profile. [Standing Gateway attestation](../development.md#standing-mira-dev-ai-gateway-attestation)

```powershell
npm.cmd run mode:think -- --confirm --workspace --experiment workspace-owner-01 --cap-usd 0.30 --model openai/gpt-6-luna --byok-alias default
```

The mode command verifies the exact serving version twice. Use the browser steps above. Compare both responses and the workbook with the originals. Preserve the workbook and SHA-256, the case and run IDs, tool activity, usage and both accounting records. Restore echo at the end or on failure with `npm.cmd run mode:echo`, which verifies the restored version twice and the disabled Think and Claude gates. A separately authorized emergency shutdown uses `node scripts/mode.mjs shutdown --confirm`. Operator reconciliation is still required if either ledger is unresolved.

## Document coverage

The SIM-HARBOR test used bounded operator-prepared text and original-location metadata. Native grep searched the turn's read-only workspace. Each turn staged up to eight sources of up to 6 KiB each and 16,000 bytes total. Coverage was limited to what the prepared readings included. The later SIM-DAL workflow uses bounded original-file selections. [E2 results](e2-conversion-results.md) · [Original-document coverage](original-document-owner-test.md#capabilities-and-limits)
