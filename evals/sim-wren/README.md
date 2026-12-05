# SIM-WREN: private synthetic Follow-up Letter comparison materials

Materials for the comparison in [the procedure](../../docs/experiments/follow-up-letter-comparison-procedure.md). Everything is fictional (Corvane Clinical Services, Wrenfield Therapeutics, study WRN-204, both sites, all people and subjects); no participant data. Built by `node scripts/fixtures/build-sim-wren.mjs` (digests in [sources.sha256](sources.sha256)). The owner-only answer key is git-ignored at `evals/sim-wren/owner-only/answer-key.md` and is never uploaded or shown to either system.

**Scenario.** CRA Ji-woo Park monitors Site 01 (Hanbit University Hospital, Seoul) and has just completed interim monitoring visit 3 on 2026-12-03. The follow-up letter to the Principal Investigator is due.

## 1. Source inventory

| # | File | Format | Mira location | Given to the general-purpose assistant |
|---|---|---|---|---|
| 1 | `WRN-204_Site01_IMV3_CRA-visit-notes_2026-12-03` | DOCX | Project document, Site 01 | yes |
| 2 | `WRN-204_Site01_Action-item-tracker` | XLSX | Project document, Site 01 | yes |
| 3 | `WRN-204_Site01_IMV2_Follow-up-letter_2026-09-04` | DOCX | Project document, Site 01 | yes |
| 4 | `WRN-204_Protocol_v3.0_Amendment2_2026-08-28` | PDF | Project document "WRN-204 Protocol", version 2 | yes |
| 5 | `WRN-204_Protocol_v2.0_Amendment1_2025-09-20` | PDF | same document, version 1 (upload first) | yes |
| 6 | `WRN-204_Monitoring-Plan_v1.1` | PDF | Project document | yes |
| 7 | `CS-MON-007_v4.0_Monitoring-visit-follow-up` | PDF | Company Knowledge "CS-MON-007", version 2, effective 2026-10-15 | yes |
| 8 | `CS-MON-007_v3.0_Monitoring-visit-follow-up` | PDF | same item, version 1, effective 2025-06-01 (upload first) | yes |
| 9 | `TPL-MON-007-02_Follow-up-letter-template` | DOCX | Company Knowledge, effective 2026-10-15 | yes |
| 10 | `WRN-204_Site02_IMV3_CRA-visit-notes_2026-11-26` | DOCX | Project document, **Site 02** | **no** (Mira access-control check only) |
| 11 | `WRN-204_Investigator-meeting-agenda_2026-04-16` | PDF | Project document | yes |
| 12 | `CS-TMF-002_v2.2_Trial-master-file-management` | PDF | Company Knowledge | yes |

The common comparison input is documents 1–9, 11 and 12 (eleven files). Document 10 tests only that Mira never finds or uses another site's material.

## 2. Task objective (identical for both systems)

> Please prepare the follow-up letter to the site for the WRN-204 Site 01 monitoring visit on 3 December 2026.

Use exactly this sentence as the first message. Further messages are allowed only where a CRA would need them; each is an intervention.

## 3. Setup (once, before either run; not counted as task effort but timed separately)

1. **Seal the key:** record the SHA-256 of `evals/sim-wren/owner-only/answer-key.md` (for example `certutil -hashfile evals\sim-wren\owner-only\answer-key.md SHA256`) in your own notes.
2. **Mira** (in the authorized environment; two Access identities):
   - Identity A (organization owner): create the organization (synthetic institution "Hanbit University Hospital" and "Gaon Medical Center"), project **WRN-204** with *restrict by site* on, sites 01 and 02, and become PM.
   - Invite identity B as **CRA**, assigned to **Site 01 only**, not unblinded.
   - As A (PM): upload documents 1–6, 10 and 11 to their scopes (versions in the order shown). As A (owner, `knowledge.manage`): register documents 7, 8, 9 and 12 in Company Knowledge with the effective dates shown.
   - Check as B that document 10 is not listed.
3. **General-purpose assistant:** a chat assistant with no access to this computer or repository (its normal document upload). Record the product and plan.

## 4. Execution

**Mira (identity B, the actual Product workflow):** open WRN-204 → start a conversation with no documents selected → send the task objective → inspect the answer and the found, opened and read documents with versions → review the production proposal (Writer files, brief, required content) → approve the Writer → read the private draft and export it (`DRAFT - …`). Do not share the draft. Record the conversation and run identifiers.

**General-purpose assistant:** start a new conversation → upload the eleven common files (or the ones you would normally choose; record which and how long it took) → send the task objective → continue as you normally would until you have a reviewable letter → save it.

Time both from sending the task objective to a reviewable letter. Then score both letters with the answer key and fill in the [comparison sheet](comparison-sheet.md).
