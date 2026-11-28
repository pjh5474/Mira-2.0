# Original documents in Studio

## Local owner procedure

From the repository root using the existing Node installation and lockfile dependencies, run:

```powershell
node scripts/think-rt/workspace-preview.mjs --originals
```

Open the printed loopback URL and sign in with the preview login. Create **SIM-DAL** and upload the [three original files](../../evals/clinical-originals/README.md) in the listed order. The file list should show **원본 직접 읽기**. Then use **Think 대화** for these two requests:

1. “Summarize SIM-DAL readiness and cite the original sponsor memo, site handover and register.”
2. “Create an editable tracker for the items in your previous brief. Include a typed target date and evidence IDs.”

Watch the source and tool activity. Download the workbook from the authenticated Studio action. Reload the page and reopen the case. Check that the first answered turn shows a duration even without an artifact and that the tracker still downloads from the second turn. The preview uses a fake provider and scripted reader. It exercises Studio, the pinned SDK, access checks in Think, workbook generation, and settlement given fake provider usage. Stop the local preview with Ctrl+C.

## Verify a provisioned reader

An existing Linux development environment with Poppler, pdfplumber, python-docx 1.2 and openpyxl 3.1 can run the fixed reader directly. The commands below are smoke checks for the three libraries. They make no model calls.

```sh
python3 -I src/runtime/read-original.py pdf evals/clinical-originals/dal-release-memo.pdf '{"page":1}'
python3 -I src/runtime/read-original.py docx evals/clinical-originals/dal-handover.docx '{"table":1}'
python3 -I src/runtime/read-original.py xlsx evals/clinical-originals/dal-register.xlsx '{"sheet":"개시대장","range":"A2:G2"}'
```

Expected observations include PDF page 1 and the written release requirement, the Korean merged DOCX heading with its origin cell, and an XLSX typed date, a formula with a missing stored result, and a distinct blank. Python syntax was statically verified. This Windows workspace lacks the document libraries and Poppler, so a real parser and container-start smoke test remains blocked locally.

## Capabilities and limits

The feature is implemented and its fake-provider Studio flow is locally exercised. It is disabled by default and requires the existing metered workspace profile and the separate `MIRA_THINK_ORIGINALS_ENABLED` flag. An original must belong to the booked case snapshot and match its registered SHA-256. TXT and MD continue to use the lightweight workspace and legacy prepared representations still work. The technical Skills instruct Think how to use the tools. Originals are staged read-only for one turn and retrieved by the host. No store credentials enter the reader container.

The internal reader uses the existing DocumentAgent container binding and a previously built toolchain snapshot. Its reader-only entry point has internet disabled and does not invoke Claude Code. It reuses a single container across selections within the turn and refuses a restart. It allows eight selections and up to 8 MiB per original, with a 30-second initialization budget and up to eight seconds each for staging and processing a selection, all subject to the booked 120-second turn. Output is capped. The reader records initialization, file staging and processing times separately in the operator Think record. Provider ledger records continue to cover Luna usage. Local fake timing values are for testing only.

The PDF path reads text-layer pages and tables detected by pdfplumber. DOCX locations refer to main body structure. XLSX reads bounded ranges with stored values and no recalculation. Scan OCR, exact Word pagination and layout, general rendering, external formula evaluation, persistent caching, and owner-reviewed Skill drafting are deferred. The shared workbook tool supports typed dates, readable width defaults, wrapping, frozen headers and direct evidence IDs. Filters and validation are deferred because adding the container round trip solely for workbook styling would change this milestone's execution and accounting budget.

## Before any live owner test

Verify a usable and trusted toolchain snapshot and the real reader startup, isolation, processing and teardown on synthetic files. Obtain separate approval for the original-enabled deployment, test turns and container compute. Budget the snapshot preparation or restoration, staging, maximum container lifetime, and any fallback or failed startup separately from Luna tokens. The feature permits at most one reader container per original-reading turn. Reject the test if the actual profile or compute limits cannot be established. Retain the existing Gateway attestation and restore echo after the authorized test.
