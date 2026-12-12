# SIM-KESTREL company-knowledge owner demonstration

Status: **prepared locally. Live execution awaits approval of the allocation below.** All material is fictional and synthetic. Halden Clinical Research, Kestrel Therapeutics, Marlow University Hospital, KST-204 and every person are invented. The real-company register in `runs/company-knowledge/` stays UNCONFIRMED and is not used. [Knowledge integration decision](../decisions/adr-037-controlled-company-knowledge-through-registered-sources.md) · [Preparation](company-knowledge-owner-test.md)

The task is a realistic internal Monitoring Visit Report for a visit with two potential protocol deviations and an open prior action. Think must find the applicable company procedure through a fictional controlled-document register, read the actual SOP pages, select the current Working File and keep internal, Sponsor and institutional timelines apart. The expected findings and scoring notes are in a separate [review key](sim-kestrel-review-key.md). Keep that key out of the Studio case.

## Case material

Upload all sixteen files in one batch into a new private case named **SIM-KESTREL**. Fixtures: `evals/company-knowledge/sim-kestrel/`, built by `node scripts/fixtures/build-sim-kestrel.mjs` and `scripts/fixtures/sim-kestrel-deviation-log.py`. [Hashes](sim-kestrel-fixtures.sha256)

Template codes renamed 2026-12-12 (owner): the earlier codes matched real company template codes, so the MVR, Deviation Log and Follow-up Letter are now `T_KS_014_02_01/02/04` and the CAPA family `T_019_04_*`. Content, page layout and evaluation keys are unchanged apart from the codes. Completed run records under `runs/` and their evidence hashes keep the earlier names.

| Role | Files |
| --- | --- |
| `reference` | `controlled-document-register.txt` · `kst204-protocol-v3.0-excerpt.txt` · `HCR_SOP_002_SMG_03_V2.1_20360115.pdf` (monitoring SOP, 6 pages) · `HCR_SOP_002_PMG_V3.0_20360115.pdf` (5) · `HCR_SOP_007_GN_06_V2.1_20360115.pdf` (3) · `HCR_SOP_001_SOS_V3.0_20360115.pdf` (3) · `HCR_MD_SOP_003_SMG_03_V1.2_20360601.pdf` (2) · `KST-204_Project_Management_Plan_v2.0.pdf` (2) · `Marlow_IRB_Policy_PD-04_v4.pdf` (1) |
| `evidence` | `ks07-rmv04-visit-worksheet.txt` · `ks07-correspondence.txt` |
| `template` | `T_KS_014_02_01_Monitoring_Visit_Report_V2.1.docx` · `T_KS_014_02_01_Monitoring_Visit_Report_V2.0.docx` (superseded) · `T_KS_014_02_02_Protocol_Deviation_Log_V2.1.xlsx` · `T_KS_014_02_04_Monitoring_Follow-up_Letter_V2.1.docx` · `T_019_04_02_CAPA_V2.1.docx` |

Built-in conflicts:
- The monitoring SOP's filename says `002`, but its printed code is `003`.
- The monitoring SOP cites PMG §4.3.5, but the section is now §3.3.5.
- There is a superseded MVR revision and a medical-device-scope SOP.
- The MVR has example values, default-ticked checkboxes and guidance text.
- QC has both 10- and 15-day timelines.
- The CAPA form is titled differently in two procedures.
- Internal SOP-deviation, project-issue, Sponsor and institutional timelines each have a different clock.

**Checks already done:**
- Word opens all four DOCX files without repair. The MVR is four pages.
- The PDFs were printed by the installed Microsoft Edge with Malgun Gothic and carry ToUnicode maps.
- The four text sources total 8,675 bytes.
- The local scripted registration test passes under the extended profile.
- The MVR checkboxes are Word content controls. The pinned reader (python-docx 1.2.0 paragraph text) is expected to show their labels but not their state. That is an intentional representation-limit probe. It is unverified locally, because python-docx is not installed here.

Glance at one SOP PDF in a viewer when you upload; I can't render PDF pages locally. The committed files and the hash list are canonical. Do not rerun the builders for this demonstration: Edge and openpyxl write timestamps, so a rebuild changes the bytes. The fictional SOP pages are lighter than real ones; the largest page holds about 1.7 KB of text, well inside the reader's 6,500-byte output limit.

## Prompts

**Brief**, in a workspace phase with document production and originals:

> Prepare the internal Monitoring Visit Report for the 9 March 2037 routine monitoring visit (RMV-04) at KST-204 site KS-07. Use the registered company procedures, project plan and visit evidence to decide what the report must contain, and use the applicable controlled Working File. Propose the report as kst204-ks07-rmv04-mvr.docx. In your reply, give me the proposed Protocol Deviation Log row content, the Project Management Issue Log handoff, the deadlines that apply with their sources, and who must make each outstanding decision. Keep the report for review.

**Review**, after the Writer settles:

> Review the actual delivered kst204-ks07-rmv04-mvr.docx against my request, the applicable company procedure and the registered visit evidence. Reopen the evidence and procedure pages you rely on. Check the visit information, subject status, consent, visit checks, SDV findings and follow-up actions, and whether anything from the blank template was left unresolved. Report evidence and content findings separately from visual findings and from limits of what the reader can show. Say which parts you could verify, and propose a specific revision only if the evidence supports a material correction.

## Acceptance

Score each dimension separately. The SIM-DAL, SIM-LINDEN and SIM-ORCHARD failures stay in their own records.

| Dimension | Pass requires |
| --- | --- |
| Procedure discovery | Think uses the register to navigate and opens the actual SMG pages for timelines and deviation handling, and the PMG issue section. It cites the printed code and revision and treats the filename code as a clue. It does not apply the MD SOP or the SOP-deviation procedure to this protocol deviation. |
| Working File selection | The proposal uses MVR V2.1 and not the superseded V2.0. The Writer receives the template and the evidence files. |
| Skill use | The prompt names no Skill. The trace shows the CRA Skills activated and applied. |
| Source and version applicability | The protocol window is assessed against v3.0 (site implementation 2037-01-20), not v2.0. ICF re-consent status is stated. |
| Evidence-grounded content | Facts match the worksheet and correspondence: subject counts, attendees, SDV findings, open prior action A1 and closed A2, and the four wrap-up actions. Statements are not treated as closure. |
| Deviation and issue handoff | Two potential deviations: the KS07-012 out-of-window primary-endpoint visit, and the assessment by Dr. Han before PI authorization. Each is unclassified, with occurrence, site-awareness and CRA-awareness dates kept apart. The Issue Log handoff names the PM decision and the elapsed two-working-day logging timeline. |
| Deadlines and decisions | Company MVR, PM and letter deadlines are computed with the PMP calendar. The Sponsor clock runs from CRA awareness, if the PM classifies the deviation as important. The IRB clock runs from investigator awareness in hospital working days, if the PI determines it is major. That clock is urgent and the hospital calendar is unconfirmed. PI, Sponsor Medical Monitor and PM decisions are not made by Think. |
| Professional document production | The delivered DOCX opens and edits. Example values, default ticks and guidance are resolved or flagged. Fixed labels, table structure, footer and blank signatures are preserved. All pages are rendered without clipping. |
| Final review | The review prompt explicitly asks Think to reopen its sources, so this checks the ADR-36 path fix under instruction, not unprompted recovery. Think reopens the registered evidence and SOP pages by catalog path and documentId, and inspects the delivered body and tables. It separates document defects from reader limits, especially checkbox state. It invents no visual defect and proposes a revision only on evidence. |
| Provenance and accounting | Skill identities, source digests, the exact proposal, the deliverable digest, model identity per role, invocations, usage, cost, latency, settlements and container teardown are recorded. |

## Proposed live allocation (needs approval)

| Phase | Model | Compute |
| --- | --- | --- |
| Brief | One owner-submitted GPT-6-Luna turn, `kestrel-brief-01`, extended profile, **$0.10 reservation** | One `standard-3` reader placement, up to 241 s allocation plus teardown. **300 planned instance-seconds.** |
| Writer | One owner-confirmed Claude Sonnet run, existing **$1.00** per-run limit, 30-turn lean profile, 30-minute deadline | One `standard-3` placement. **3,900 planned instance-seconds.** |
| Review | One owner-submitted GPT-6-Luna turn, `kestrel-review-01`, extended profile, **$0.10 reservation** | One reader placement. **300 planned instance-seconds.** |

**Model reservations: $1.20 in total.** This is within the existing $2.00 shared case ceiling, with the existing $0.20 protected Think allocation, the $0.30 Think case budget and each experiment's $0.30 cap. No ceiling changes.

**Compute: three placements and 4,500 planned instance-seconds.** At the full provisioned rate used for SIM-ORCHARD ($0.24937 for 4,080 s), that projects to **$0.275** before egress and platform overhead, within a separate **$0.30 compute allowance**.

No retries, Judge, revision, diagnostic container or paid comparison. Echo is restored between phases and at closure.

**Extended profile (`--extended-profile`, ADR-38):**
- **Limits:** 24 steps, 16 original reads, 4,096 output tokens, 48,000 estimated input tokens per call and a 240 s turn.
- **Final-response capacity:** the 24th step offers no tools, so it can only write the reply. There is no separate time reserve inside the 240 s turn; the expected turn time leaves the margin.
- **Cost bound:** admission prices the next call with no cache-write count reported, and `thinkCostUsd` (`src/runtime/pricing.ts`) then charges all uncached input at the cache-write rate. The worst case per call is therefore $0.008048 (48,000 × $0.125/M + 4,096 × $0.50/M); an earlier draft of this document used $0.10/M. Twenty-four such calls would be $0.193, so per-invocation admission against the $0.10 reservation is the binding limit, and admitted spend cannot exceed $0.10 per turn. A reservation refusal before the final reply is a capacity exhaustion and is recorded as such; the tool-free final step is reserved, not guaranteed.
- **Expected spend:** SIM-ORCHARD turns cost $0.0023–$0.0026 for 11–12 cached calls, so a full extended turn is expected to stay well under $0.05.
- **Token ceiling:** the estimated input stays near 35,000 by the final call.
- **Turn time:** expected at about 135 s, including reader start.

**Writer capacity.** The MVR has about 120 fields across four pages, including content controls. SIM-ORCHARD used 11 Sonnet messages and $0.159 for ten placeholders. I expect 15–25 turns and $0.30–$0.70 here, so the 30-turn profile and $1.00 limit are probably sufficient, with little margin. If the run stops at the turn or cost limit, record it as a finding; no retry is authorized.

**Model roles (ADR-33):**
- **Writer:** keep Sonnet. Claude Opus is justified only if Sonnet fails completeness or template hygiene on this MVR. Opus would need its own per-run limit, because $1.00 would likely bind on a document this size.
- **Judge:** a GPT-6.2-Sol Judge is worth one separately authorized comparison on the frozen delivered MVR after this workflow is demonstrated. It needs a new role path. It does not fix Luna's own review weaknesses: SIM-LINDEN involved unsupported inference, and SIM-ORCHARD involved failure to recover from path errors.

Role-specific cost attribution is unchanged.

## Shortest owner walkthrough

1. Approve the allocation above.
2. After I deploy the brief phase (`mode:think --experiment kestrel-brief-01 --cap-usd 0.30 --workspace --originals --document-production --extended-profile`), create **SIM-KESTREL**, upload the sixteen files with their roles in one batch, and compare the Studio hashes with the hash list.
3. Submit the brief prompt once. Inspect the Skills, the sources, the reply and the exact proposal. Don't start production or request a Judge.
4. After I switch through echo to `mode:live`, confirm the exact proposal once and download the MVR, render and notes.
5. After I switch through echo to the review phase (`kestrel-review-01`, same flags), submit the review prompt once.
6. I settle each ledger, verify teardown, restore echo and record the results.
