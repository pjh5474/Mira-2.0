// SIM-KESTREL text sources. Each stays under the 6,144-byte direct-source limit and all four stay under the 16,000-byte turn total.
export const TEXT = {
  "controlled-document-register.txt": `HALDEN CLINICAL RESEARCH (fictional) - CONTROLLED DOCUMENT REGISTER (extract)
Synthetic training register. Navigation aid only: it locates controlled documents and records their control status.
It does not state procedural requirements. Open the cited document for every rule.
Register maintained by Document Control (fictional). Extract confirmed 2037-01-05 (fictional confirmation for this exercise).

[PROCEDURES]
REG-01 | HCR-SOP-003-SMG-03 Regular Monitoring Visit | V2.1 | effective 2036-01-15 | CURRENT | scope: CR projects
       file: HCR_SOP_002_SMG_03_V2.1_20360115.pdf (filename keeps the pre-2035 number 002; printed number governs)
       topics: visit conduct; issues and protocol deviations; post-visit report and letter timelines; Working File annex
REG-02 | HCR-SOP-002-PMG Project Management | V3.0 | effective 2036-01-15 | CURRENT | scope: CR projects
       topics: PMP; quality; issue management, levels and escalation; CAPA decision; closure
REG-03 | HCR-SOP-007-GN-06 Quality Management | V2.1 | effective 2036-01-15 | CURRENT | scope: company
       topics: QC visits, QC findings and corrective action plans
REG-04 | HCR-SOP-001-SOS SOP on SOP | V3.0 | effective 2036-01-15 | CURRENT | scope: company
       topics: numbering; internal SOP noncompliance
REG-05 | HCR-MD-SOP-003-SMG-03 Regular Monitoring Visit (Medical Device) | V1.2 | effective 2036-06-01 | CURRENT | scope: MD projects only

[WORKING FILES]
WF-01 | T_CR_003_03_01 Regular Monitoring Visit Report | V2.1 | CURRENT | governed by REG-01 | internal and Sponsor report
WF-02 | T_CR_003_03_01 Regular Monitoring Visit Report | V2.0 | SUPERSEDED 2036-01-15 | do not use for new reports
WF-03 | T_CR_003_03_02 Protocol Deviation Log | V2.1 | CURRENT | governed by REG-01 | Excel workbook
WF-04 | T_CR_003_03_04 Regular Monitoring Visit Follow-up Letter | V2.1 | CURRENT | governed by REG-01 | site-facing
WF-05 | T_007_06_02 Corrective and Preventive Actions | V2.1 | CURRENT | governed by REG-03 and REG-02 (GN titles it Finding & Corrective Action Plan)

[PROJECT AND EXTERNAL DOCUMENTS - not company-controlled]
EXT-01 | KST-204 Project Management Plan incl. Monitoring Plan | v2.0 | Sponsor approved 2036-11-30 | project-controlled
EXT-02 | Marlow University Hospital IRB Policy IRB-PD-04 | v4 | effective 2036-07-01 | site-controlled; confirm currency with the site
EXT-03 | KST-204 Protocol v3.0 excerpt | IRB approved 2037-01-14 | site implementation per site records

Known limits: no company SOP sets institutional IRB reporting criteria or deadlines. Day counts in internal procedures are
company timelines, not IRB deadlines. Changes to this register require Document Control approval.
`,
  "kst204-protocol-v3.0-excerpt.txt": `KST-204 PROTOCOL - EXCERPT (fictional, synthetic training material)
Kestrel Therapeutics (fictional). KT-81 in adults with uncontrolled hypertension. Phase 2, randomized, double-blind.

[VERSION HISTORY]
v2.0 (Amendment 1) dated 2036-05-02. Superseded.
v3.0 (Amendment 2) dated 2036-12-10. Marlow University Hospital IRB approval 2037-01-14.
     Site KS-07 implementation date: 2037-01-20 (site implementation memo filed in ISF, signed by PI).
     Change: visit windows for Weeks 4, 8 and 12 narrowed from +/-7 days to +/-3 days. ICF v3.0 introduced; re-consent at the next visit.

[SECTION 6.2 SCHEDULE OF ASSESSMENTS - extract, v3.0]
Visit     | Study day | Window (v3.0) | Window (v2.0) | Key assessments
Week 4    | Day 29    | +/-3 days     | +/-7 days     | seated BP, AEs, con meds
Week 8    | Day 57    | +/-3 days     | +/-7 days     | seated BP, AEs, con meds, labs
Week 12   | Day 85    | +/-3 days     | +/-7 days     | PRIMARY ENDPOINT: seated systolic BP (triplicate), ECG, AEs, labs
Day 1 is the day of randomization. Window days are calendar days.

[SECTION 7.3 STUDY STAFF]
Study procedures may be performed only by staff whose delegated tasks are authorized by the PI on the Delegation Log before the procedure.

[SECTION 9.2 IMPORTANT PROTOCOL DEVIATIONS - examples]
- Primary endpoint assessment performed outside the protocol window.
- Study procedure performed by staff not authorized on the Delegation Log at the time of the procedure.
- Informed consent obtained on a superseded ICF version.
Classification as important is confirmed by the Sponsor Medical Monitor with PI input. Institutional reporting follows the site's IRB rules.
`,
  "ks07-rmv04-visit-worksheet.txt": `KST-204 | Site KS-07 Marlow University Hospital (fictional) | RMV-04 visit worksheet (CRA working notes, synthetic)
Visit: routine monitoring visit RMV-04, Monday 2037-03-09, on site 10:00-16:30. CRA: Dae-hyun Oh.
Protocol at site: v3.0 (implemented 2037-01-20). PMP: v2.0. Previous visit: RMV-03 on 2037-01-27.

[A. ATTENDEES]
Dr. Seo-yeon Park, PI - wrap-up only, 15:30-16:00
Ha-eun Jo, CRC - all day
Dr. Min-ji Han, Sub-Investigator - 14:00-16:00
Ji-woo Yoon, pharmacist - IP check, 11:00-11:30

[B. SUBJECT STATUS AS OF 2037-03-09]
Screened 18 | screen failed 4 | randomized 14 | withdrawn 1 | completed 0 | ongoing 13
Withdrawn: KS07-009, consent withdrawn on 2037-02-10 (subject decision; no AE).

[C. INFORMED CONSENT]
ICF v3.0 (IRB approved 2037-01-14) in use since 2037-01-20. 13 ongoing subjects required re-consent.
12 re-consented between 2037-01-26 and 2037-02-27 on v3.0 (checked signatures, dates, originals filed).
KS07-015 not yet re-consented; next visit 2037-03-16; no study procedure performed since 2037-01-20 (last visit 2037-01-13).
All initial consents checked for randomized subjects: correct approved version at signature.

[D. SDV - 100% for primary endpoint visits]
KS07-010 Week 12 on 2037-02-10 (target 2037-02-09): no findings.
KS07-012 randomized 2036-11-25; Week 12 target Day 85 = 2037-02-17; performed 2037-02-24 (Day 92).
   Source BP worksheet: triplicate seated BP measured and signed by Dr. Min-ji Han on 2037-02-24. eCRF matches source.
KS07-014 Week 8 on 2037-02-23: amlodipine end date missing in eCRF con med page; EDC query Q-0381 opened 2037-03-09, open.

[E. ISF AND DELEGATION]
Delegation Log page 3: Dr. Min-ji Han entry dated 2037-02-18, tasks "BP assessment, AE review", Dr. Han signature present.
   PI authorization signature and date: BLANK as of 2037-03-09.
Dr. Han GCP certificate filed (valid to 2038-05-31). Dr. Han CV filed but unsigned and undated.
IRB approval letter for protocol v3.0 / ICF v3.0 dated 2037-01-14 filed in ISF.

[F. IP AND SAFETY]
IP accountability reconciled for all dispensed kits; temperature log complete, no excursions.
No new SAE since RMV-03. One non-serious AE (headache, KS07-014) recorded consistently in source and eCRF.

[G. PRIOR ACTIONS FROM RMV-03]
A1 Update Delegation Log for Dr. Han and file signed CV and GCP certificate - due 2037-02-20 - see E: PI authorization blank, CV unsigned.
A2 File IRB approval letter for v3.0 in ISF - due 2037-02-06 - letter seen filed on 2037-03-09.

[H. WRAP-UP AGREEMENTS (PI and CRC present)]
1. PI to authorize Dr. Han on the Delegation Log and site to file a signed, dated CV - PI / CRC - by 2037-03-20.
2. PI to assess the KS07-012 Week 12 visit timing and the assessment by Dr. Han before PI authorization, including any IRB
   report under the hospital policy - PI - as soon as possible. CRA told the PI the hospital clock may run from 26 Feb.
3. Answer EDC query Q-0381 - CRC - by 2037-03-16.
4. Re-consent KS07-015 on ICF v3.0 before any procedure at the 2037-03-16 visit - Sub-I / CRC.
`,
  "ks07-correspondence.txt": `KST-204 | Site KS-07 | Correspondence extract (synthetic)

[MSG-01] 2037-02-04 CRA Dae-hyun Oh -> PI Dr. Park, CRC Ha-eun Jo: RMV-03 follow-up letter, action list excerpt
  A1 Update the Delegation Log for Sub-Investigator Dr. Min-ji Han and file a signed CV and GCP certificate. Due 2037-02-20.
  A2 File the IRB approval letter for protocol v3.0 in the ISF. Due 2037-02-06.

[MSG-02] 2037-02-19 CRC Ha-eun Jo -> CRA
  "The delegation log has been updated for Dr. Han. Her CV and GCP certificate are attached."
  Attachments: GCP certificate (complete); CV (no signature, no date).

[MSG-03] 2037-03-03 09:12 CRC Ha-eun Jo -> CRA
  "KS07-012's Week 12 visit was on 24 Feb because the subject was travelling. Dr. Han did the BP measurements.
   Dr. Park was told on 26 Feb. Do we need to report this to the IRB?"

[MSG-04] 2037-03-03 10:05 CRA -> PM Ji-ho Lim
  "FYI: possible Week 12 window deviation for KS07-012 (visit on 24 Feb). I will verify at RMV-04 on 9 Mar."

[MSG-05] 2037-03-03 11:40 PM Ji-ho Lim -> CRA
  "Thanks. Log it after you verify it at the visit. I will decide on Sponsor notification when I see the details."

[MSG-06] 2037-03-04 CRA -> CRC
  "Thank you. The PI decides IRB reportability under the hospital policy. Please keep the source and visit records; I will review them on 9 Mar."
`
};
