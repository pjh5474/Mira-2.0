# V2-A owner review package (SIM-WREN follow-up letter)

Copies for the owner's clinical evaluation with the existing SIM-WREN rubric. The originals stay where they were and are not modified.
Score only stage 4. Stages 1-3 are for comparison.

| Stage | Files | What it is |
| --- | --- | --- |
| 1 | `1-armA-original.docx`, `1-armA-original-published-preview.pdf` | The historical writer-cmp-1 Arm A output and the preview the platform published for it (old image) |
| 2 | `2-armA-C1-only-rerender.pdf` | The same Arm A DOCX re-rendered with Carlito only (V1, local). This is not a published preview. |
| 3 | `3-armA-V1-scripted-combination.docx/.pdf` | Arm A with the V1 language, header and closing properties applied by script (deterministic, not a Writer output) |
| 4 | `4-V2A-output.docx`, `4-V2A-output-preview.pdf`, `4-V2A-notes.md`, `4-V2A-required-content.json` | The V2-A Writer run (`68ea7910`) on the candidate image, with its preview, notes and ledger |

What to watch for (docs/experiments/docx-quality-v2a-results.md §4):
- V2-A is about 10% shorter than Arm A (797 against 888 words).
- It omits the on-leave pharmacist and the CRA from the attendance table.
- It omits the date 2026-08-03.
- It has an escalation placeholder that its ledger does not list.

Improved layout is not evidence of unchanged clinical completeness.
