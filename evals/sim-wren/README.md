# SIM-WREN: private synthetic Follow-up Letter comparison materials

Materials for the comparison in [the procedure](../../docs/experiments/follow-up-letter-comparison-procedure.md). Everything is fictional (Corvane Clinical Services, Wrenfield Therapeutics, study WRN-204, both sites, all people and subjects); no participant data.
- **Build:** `node scripts/fixtures/build-sim-wren.mjs`; digests in [sources.sha256](sources.sha256). PDF printing is not byte-reproducible, so a correction rebuilds only the affected format (`--only xlsx|docx|pdf`). The committed files are authoritative.
- **Answer key:** owner-managed, in storage inaccessible to the evaluation agents. It is not part of these materials, the fixture builder or any upload. The reviewed hash (`2005dbed…`) belongs to revision 1; the owner seals the hash of revision 2.

**Scenario.** CRA Ji-woo Park monitors Site 01 (Hanbit University Hospital, Seoul) and has just completed interim monitoring visit 3 on 2026-12-03. The follow-up letter to the Principal Investigator is due.

**Status:**

| Stage | State |
|---|---|
| Material preparation | done |
| [Independent material review](../../docs/reviews/2026-12-05-sim-wren-material-review.md) | done; corrections applied (2026-12-05) |
| Owner sealing of the answer key | key in owner-managed storage; final hash confirmation pending (owner) |
| Word layout inspection | pending (owner) |
| Model execution | not authorized (execution environment pending) |
| Product-quality evaluation | not started |

## 1. Source inventory

| # | File | Format | Registered in Mira as | Given to the general-purpose assistant |
|---|---|---|---|---|
| 1 | `WRN-204_Site01_IMV3_CRA-visit-notes_2026-12-03` | DOCX | Project document, Site 01 | yes |
| 2 | `WRN-204_Site01_Action-item-tracker` | XLSX | Project document, Site 01 | yes |
| 3 | `WRN-204_Site01_IMV2_Follow-up-letter_2026-09-04` | DOCX | Project document, Site 01 | yes |
| 4 | `WRN-204_Protocol_v3.0_Amendment2_2026-08-28` | PDF | Project document titled "WRN-204 Protocol v3.0 (Amendment 2)" | yes |
| 5 | `WRN-204_Protocol_v2.0_Amendment1_2025-09-20` | PDF | Separate project document titled "WRN-204 Protocol v2.0 (Amendment 1)" | yes |
| 6 | `WRN-204_Monitoring-Plan_v1.1` | PDF | Project document | yes |
| 7 | `CS-MON-007_v4.0_Monitoring-visit-follow-up` | PDF | Company Knowledge "CS-MON-007", version 2, effective 2026-10-15 | yes |
| 8 | `CS-MON-007_v3.0_Monitoring-visit-follow-up` | PDF | Same Company Knowledge item, version 1, effective 2025-06-01 (register first) | yes |
| 9 | `TPL-MON-007-02_Follow-up-letter-template` | DOCX | Company Knowledge, effective 2026-10-15 | yes |
| 10 | `WRN-204_Site02_IMV3_CRA-visit-notes_2026-11-26` | DOCX | Project document, **Site 02** | **no** (Mira access-control check only) |
| 11 | `WRN-204_Investigator-meeting-agenda_2026-04-16` | PDF | Project document | yes |
| 12 | `CS-TMF-002_v2.2_Trial-master-file-management` | PDF | Company Knowledge | yes |

The two protocol revisions are separately titled project documents because the current Product does not add versions to a project document. Company Knowledge keeps its versioning: the SOP's two versions are one item.

**Both scored workflows have the same eleven accessible documents:** 1–9, 11 and 12. Neither system has to read or cite every one; using the relevant ones selectively is desirable. Document 10 only tests that Mira never gives the Site 01 CRA another site's restricted material. The Monitoring Plan names Site 02, its institution and staff; that metadata is common, authorized information.

**Known limitations:**
- One scenario, scored manually by the owner: the comparison shows practical strengths and weaknesses, not general superiority.
- The independent material review matched all 12 source hashes, extracted every file and found representative PDF pages legible.
- DOCX content and table structure are readable, but native page layout is unverified: neither the developer's environment nor the independent review could render it. The owner inspects the Word files before sealing.
- The XLSX tracker's long text fields clipped in the default view; they now wrap (correction of 2026-12-05, content unchanged).

## 2. Task objective (identical for both systems)

> Please prepare the follow-up letter to the site for the WRN-204 Site 01 monitoring visit on 3 December 2026.

Use exactly this sentence as the first message. Further messages are allowed only where a CRA would need them. Each one is an intervention.

## 3. Setup (once, before either run)

Setup is timed as one-time preparation, separate from task effort.

1. **Seal the key:** the owner records the SHA-256 of the owner-managed answer key before either scored run.
2. **Mira**, in the authorized environment, with two Access identities:
   - Identity A (organization owner):
     - create the synthetic institutions "Hanbit University Hospital" and "Gaon Medical Center";
     - create project **WRN-204** with *restrict by site* on, and sites 01 and 02;
     - become the project's PM.
   - Invite identity B as **CRA**, assigned to **Site 01 only**, not unblinded.
   - As A (PM): upload documents 1–6, 10 and 11 to their scopes, with the titles above.
   - As A (owner, `knowledge.manage`): register documents 8, then 7 as the next version of the same item, then 9 and 12, in Company Knowledge with the effective dates shown.
   - As B: check that document 10 is not listed.
3. **General-purpose assistant:** a chat assistant with no access to this computer, the repository or the answer key, used through its normal document upload. Record the product and plan.

## 4. Execution

**Mira (identity B, the actual Product workflow):**
1. Open WRN-204.
2. Start a conversation with no documents selected.
3. Send the task objective.
4. Inspect the answer and the found, opened and read documents, with versions.
5. Review the production proposal: Writer files, brief, required content.
6. Approve the Writer run.
7. Read the private draft and export it (`DRAFT - …`). Do not share the draft.

Record the conversation and run identifiers. Save the discovery and reading logs (found, opened, read) as workflow evidence.

**General-purpose assistant:**
1. Start a new conversation.
2. Upload all eleven common files.
3. Send the task objective.
4. Continue as you normally would until you have a reviewable letter.
5. Save the letter.

Time both systems from sending the task objective to a reviewable letter. Then score both letters with the sealed answer key, applying the same standards to each, and fill in the [comparison sheet](comparison-sheet.md).
