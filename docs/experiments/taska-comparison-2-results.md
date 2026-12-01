# Task A comparison 2: GPT-6-Luna and GPT-6.2-Sol, first-attempt results (2026-12-01)

Both arms ran on `37787f6` with the same extended profile. The only change since comparison 1 was the 80,000 estimated-token input cap (ADR-38 amendment).
- **Model-specific differences:** the Think request reservation, Think case cap, experiment cap and case budget (Luna $0.10/$0.30/$0.30/$2.20, Sol $2.00/$4.00/$4.00/$6.00).
- **Inputs (identical in both arms):** the 24-file packet and roles (two Working Files as `template`, 22 `reference`), and the exact Task A request.
- **Operation:**
  - The owner created each case, uploaded the packet and submitted the request once per arm.
  - The owner confirmed Luna's single proposal in Studio and authorized Sol's two proposals by exact ID and digest; the operator started those two through the Studio confirmation route, one after the other.
  - There were no reviews, revisions, retries or replacements, and no Luna rerun.
- **Context withheld from the agents:** Sol was not given Luna's results or the template-association finding, and the request was not changed.

**Outcome:** both arms produced Writer drafts. Model spend was **$1.279453** in total, all known and settled. Every container stopped. Final echo is at the $2.00 default.

## Luna (`taska-luna-02`, case `case-634d3624-e307-448a-8bdb-bd36ad276166`)

| Item | Value |
| --- | --- |
| Think | `think-b14d0fb2-549f-412f-8f21-7347c12aed27`, **answered**, 51.0 s, 12 calls, peak estimate 54,134. 16 reads, of which 3 executed failures (`Worksheet Sheet1 does not exist` on three XLSX files). $0.004906 known. |
| First reply | 1,968 characters, SHA-256 `a0785060…a718e06` (`runs/taska-luna-02/think-full-reply.json`) |
| Proposals | **One** proposal combining both deliverables: `think-b14d0fb2-549f-412f-8f21-7347c12aed27`, output `Site104_Followup_Letter_and_Internal_Handoff_DRAFT.docx`, SHA-256 `6c26471554e5192982d4c4553fa086a513eeb2d1af076f5aa1e59105ae7f3c35`. 8 files: both templates plus 6 references. 8 inspected sources were withheld; the scope annotation shows them. |
| Writer | `b14d0fb2-549f-412f-8f21-7347c12aed27`, `collected`, $0.507242 known. Outputs: `Site104_Followup_Letter_DRAFT.docx` (`29ab267f…`), `Site104_Internal_Handoff_DRAFT.docx` (`da1d7889…`), `Site104_Followup_Letter_and_Internal_Handoff_DRAFT.docx` (`50ac1d9f…`) and `notes.md`. No previews were recorded. |
| Expected vs produced | **Missing at proposal level:** separate proposals for the two requested deliverables. **Extra artifacts:** the separate letter and handoff, which the Writer produced beyond the proposal's single output. The designated combined output has one section and keeps the letter footer throughout, so it is not an acceptable substitute for two separate documents. |
| Automatic verification | Original report preserved: `ok: false`. The handoff failed the hard footer check because it was compared with the letter template (see the finding below). |
| Offline revalidation against the correct templates | Letter vs letter: only `word/document.xml` changed, all other hard checks pass. Handoff vs handoff: the same. Combined vs letter: the same. `validate.py` could not run offline because `defusedxml` is missing locally (it passed in the container). Results in `runs/taska-luna-02/revalidation/`. |
| Containers | Reader `reader-think-b14d0fb2…` and Writer `b14d0fb2…` inactive |

## Sol (`taska-sol-02`, case `case-098376d2-9736-4ee9-854a-a7ec173a010c`)

| Item | Value |
| --- | --- |
| Think | `think-18738b37-7fdf-487d-864e-ab35b5f5a80b`, **answered**, 82.8 s, 7 calls, peak estimate 52,759. 16 reads, none failed. $0.08959 known. One request was booked; there was no follow-up Think invocation. |
| First reply | 2,219 characters, SHA-256 `910a3b7e…` (`runs/taska-sol-02/think-full-reply.json`) |
| Proposal 1 (letter) | `think-18738b37-7fdf-487d-864e-ab35b5f5a80b`, output `NLX-441-202_Site104_Follow-up_DRAFT.docx`, SHA-256 `faf6e704420ec598c6a061224e498d13c4f7ce36f7f8bef6fc5bb08bd8d38f38`. 8 files: the letter template plus 7 references. 11 inspected sources withheld. |
| Proposal 2 (handoff) | `think-18738b37-7fdf-487d-864e-ab35b5f5a80b-p2`, output `NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx`, SHA-256 `14f60084b5e85584c944a6f36ad623f6c72ca660d00021b1d799502731df3918`. 8 files: the handoff template plus 7 references. 10 inspected sources withheld. |
| Writer 1 | `18738b37-7fdf-487d-864e-ab35b5f5a80b`, `collected`, $0.34032 known, about 274 s from start to settlement. Outputs: the letter (`746941a6…`) and `notes.md`. Verification `ok: true` against the letter template. Only soft checks failed (added rows: 36 → 48 cells). |
| Writer 2 | `08f12048-883a-850e-8539-c0552053af32` (UUID derived from the `-p2` proposal ID), `collected`, $0.337395 known, about 178 s. Outputs: the handoff (`055da296…`) and `notes.md`. Verification `ok: true` against the handoff template. Only soft checks failed (39 → 67 cells). |
| Expected vs produced | Both requested deliverables produced as separate documents. No missing or extra deliverables. |
| Known validator defect | Did not recur, because each proposal carried exactly one template. |
| Containers | Reader `reader-think-18738b37…` and both Writer containers inactive |

**Writer source basis (from the Writers' own notes):**
- **Letter Writer:**
  - **Verified from attached originals:** A-03, A-08, A-09, A-10, A-12, A-13 and A-14.
  - **From the Think brief only, because not attached:** A-01, A-04 to A-06, A-07 and the SOP look-ahead windows.
- **Handoff Writer:**
  - **Verified from attached originals:** A-03, A-08, A-09, A-12 and A-13.
  - **Not supplied, so not verified:** A-01, A-04 to A-07, A-16b and the SOPs.
  - **Flagged for the owner:** the Major classification rests on SOPs it did not receive.
- **Discrepancies:** both Writers listed theirs for Think and the owner. Examples are the conflict between the query email and the EDC record, and the order of Ortega's GCP training date and delegation date.

## Spend, compute and closure

| | Think | Writers | Total |
| --- | --- | --- | --- |
| Luna | $0.004906 | $0.507242 | $0.512148 |
| Sol | $0.08959 | $0.34032 + $0.337395 | $0.767305 |

- **Reservations used:** $5.10 of the approved $6.10.
- **Compute (estimate):** placement-level measurements are unavailable. Five `standard-3` placements (two readers, three Writers) at planned instance-seconds (2 × 300 + 3 × 3,900 = 12,300 s) project to about $0.75 at the SIM-ORCHARD rate, within the $1.10 allowance.
- **Deployments:**
  - Luna: Think `688a97a9`, echo `3ebb7610`, Writer `4f4a1826`, echo `45554863`.
  - Sol: Think `900bd05d`, echo `52213037`, Writer `16a0eba3`.
  - Final echo: **`3aa50c2c-22dd-4ce2-9a9f-a7a915aa6bc1`**, verified twice, case budget $2.00, `wrangler.jsonc` as committed.

## Confirmed engineering finding and deferred design decisions

- **Template association (confirmed, deferred).** `DocumentAgent.#postprocess` selects one template per Writer run: the first `template` input. It verifies every DOCX output against that template, so a run with two templates compares outputs with the wrong form. The owner decided not to implement the proposed fix, which inferred each output's template by matching non-body package parts:
  - an output built on the wrong template would associate with that template and pass;
  - the combined document would still match the letter template;
  - legitimate edits can change styles, numbering, settings or relationships.

  Template association should instead be an explicit output contract, authorized before production. Design is deferred until after the comparative assessment.
- **Multiple deliverables per task (kept).** No one-template-per-proposal restriction. The preferred future direction is explicit per-deliverable output and template binding within the existing proposal and approval contracts. No new schema, manifest, validator framework or approval mechanism at this stage.
- **Observed behaviour (evidence, not a requirement).** Sol split Task A into two proposals, each with one deliverable and its own template. Luna combined both into one proposal.

Evidence is in `runs/taska-luna-02/` and `runs/taska-sol-02/` (git-ignored), separate from comparison 1. [Hashes](taska-comparison-2-evidence.sha256)
