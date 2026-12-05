// SIM-WREN fictional source collection for the private synthetic Follow-up Letter comparison (docs/experiments/follow-up-letter-comparison-procedure.md).
// Every company, sponsor, site, person and subject is fictional; no participant data. Each document is written once against the shared block API
// (p, table, pageBreak) and rendered to DOCX (ooxml.mjs) or to HTML printed as PDF (html.mjs). The answer key is NOT here: it is owner-only.

const FICTION = "Fictional training document (SIM-WREN). Not a real company, study or person.";
const S = "E7E6E6";
const hd = (cells) => cells.map((c) => ({ c, shade: S }));

/** Corvane Clinical Services (fictional CRO) controlled procedure: cover, body, revision history. */
const sop = (k, d) => {
  const { p, table, pageBreak } = k;
  return [
    p("Corvane Clinical Services", { align: "center", size: 10, color: "666666" }),
    p(d.title, { style: "Title" }),
    table([["Document No.", d.code], ["Version", d.version], ["Effective date", d.effective], ["Supersedes", d.supersedes], ["Owner", "Clinical Operations"]], { widths: [2600, 7038] }),
    ...d.body(k),
    pageBreak(),
    p("Revision history", { style: "Heading1" }),
    table([hd(["Version", "Effective", "Summary of changes"]), ...d.history], { widths: [1200, 1700, 6738] }),
    p(FICTION, { style: "Guidance" })
  ];
};

const SOP_V3 = {
  title: "Monitoring Visit Follow-up and Site Communication", code: "CS-MON-007", version: "3.0", effective: "2025-06-01", supersedes: "2.1",
  history: [["2.1", "2023-11-01", "Template reference updated."], ["3.0", "2025-06-01", "Timeline changed to 15 calendar days; template TPL-MON-007-01 introduced."]],
  body: ({ p }) => [
    p("1. Purpose", { style: "Heading1" }),
    p("This procedure describes how Corvane CRAs communicate the outcome of on-site monitoring visits to investigational sites."),
    p("2. Scope", { style: "Heading1" }),
    p("Interim monitoring visits for all studies monitored by Corvane, unless the study Monitoring Plan specifies otherwise."),
    p("3. Responsibilities", { style: "Heading1" }),
    p("The CRA prepares and sends the follow-up letter. The Clinical Lead reviews letters on request."),
    p("4. Follow-up letter", { style: "Heading1" }),
    p("4.1 The CRA sends a follow-up letter to the Principal Investigator within 15 calendar days after the last day of the visit."),
    p("4.2 The letter uses template TPL-MON-007-01 and includes:"),
    p("• the visit date and the site personnel met;"),
    p("• a summary of the findings of the visit and the actions required, with the person responsible;"),
    p("• any outstanding actions from earlier visits that the CRA considers relevant."),
    p("4.3 A copy of the letter is filed in the Trial Master File."),
    p("5. References", { style: "Heading1" }),
    p("ICH E6 Good Clinical Practice; CS-TMF-002 Trial Master File Management.")
  ]
};

const SOP_V4 = {
  title: "Monitoring Visit Follow-up and Site Communication", code: "CS-MON-007", version: "4.0", effective: "2026-10-15", supersedes: "3.0",
  history: [["2.1", "2023-11-01", "Template reference updated."], ["3.0", "2025-06-01", "Timeline changed to 15 calendar days; template TPL-MON-007-01 introduced."],
    ["4.0", "2026-10-15", "Timeline changed to 10 business days. Status reporting of previous action items, pending verification status, escalation of repeated open items and deviation reporting added. Template TPL-MON-007-02 replaces TPL-MON-007-01."]],
  body: ({ p }) => [
    p("1. Purpose", { style: "Heading1" }),
    p("This procedure describes how Corvane CRAs communicate the outcome of on-site monitoring visits to investigational sites and follow open actions to closure."),
    p("2. Scope", { style: "Heading1" }),
    p("Interim monitoring visits for all studies monitored by Corvane, unless the study Monitoring Plan specifies otherwise. Letters for visits on or after the effective date follow this version."),
    p("3. Definitions", { style: "Heading1" }),
    p("Action item: a task the site agreed to complete following a monitoring finding."),
    p("Closed: the CRA has verified completion against source or file evidence."),
    p("Pending verification: the site reports that an action is complete, but the CRA has not yet seen evidence of it."),
    p("4. Responsibilities", { style: "Heading1" }),
    p("The CRA prepares and sends the follow-up letter and tracks action items. The Clinical Lead receives escalations and supports their resolution."),
    p("5. Timeline", { style: "Heading1" }),
    p("5.1 The follow-up letter is sent within 10 business days after the last day of the visit."),
    p("5.2 The letter asks the site to respond to open action items within 15 business days of the letter date."),
    p("6. Content of the follow-up letter", { style: "Heading1" }),
    p("6.1 The letter uses template TPL-MON-007-02. It is addressed to the Principal Investigator, with copies as specified in the study Monitoring Plan."),
    p("6.2 Visit details: visit number and type, date(s), and the site personnel who attended, with their roles."),
    p("6.3 Previous action items: the status of every action item that was open in the previous follow-up letter, reported as Closed (stating how and when completion was verified), Open (with the current target date) or Pending verification. An action item must not be reported as Closed on the basis of the site's statement alone."),
    p("6.4 New findings: each finding with the action required, the person responsible and the target date agreed with the site. Where no target date was agreed during the visit, write \"Target date to be agreed\"; the CRA does not set a date on the site's behalf."),
    p("6.5 Escalation: an action item that has remained open at two or more consecutive monitoring visits is escalated to the Corvane Clinical Lead, and the letter states that it has been escalated."),
    p("6.6 Protocol deviations: each deviation identified at the visit, with the subject number and the protocol section concerned, and a request that the site documents and reports it according to the protocol and site procedures."),
    p("6.7 Confidentiality: participants are identified by subject number only."),
    p("6.8 Next visit: the planned date of the next monitoring visit, or \"to be confirmed\" if no date has been agreed."),
    p("7. Filing", { style: "Heading1" }),
    p("A copy of the sent letter is filed in the Trial Master File according to CS-TMF-002."),
    p("8. References", { style: "Heading1" }),
    p("ICH E6 Good Clinical Practice; CS-TMF-002 Trial Master File Management; study Monitoring Plan.")
  ]
};

const SOP_TMF = {
  title: "Trial Master File Management", code: "CS-TMF-002", version: "2.2", effective: "2026-02-01", supersedes: "2.1",
  history: [["2.1", "2024-09-01", "eTMF system name updated."], ["2.2", "2026-02-01", "Quality check frequency changed to quarterly."]],
  body: ({ p }) => [
    p("1. Purpose", { style: "Heading1" }),
    p("This procedure defines how Corvane maintains the Trial Master File (TMF) for studies in which it holds TMF responsibility."),
    p("2. Filing", { style: "Heading1" }),
    p("2.1 Documents are filed in the eTMF within 20 business days of finalisation, using the study TMF index."),
    p("2.2 Each filed document is checked for completeness, legibility and correct indexing by the filer."),
    p("3. Quality checks", { style: "Heading1" }),
    p("3.1 The TMF owner performs a quarterly quality check of a 10% sample per study and records the outcome in the TMF QC log."),
    p("3.2 Findings are corrected within 15 business days."),
    p("4. Archiving", { style: "Heading1" }),
    p("At study close, the TMF is reconciled with the sponsor and archived for the period defined in the contract.")
  ]
};

/** Wrenfield Therapeutics (fictional sponsor) protocol WRN-204 (abridged: the sections a CRA uses on site). */
const protocol = (v3) => (k) => {
  const { p, table, pageBreak } = k;
  const w12 = v3 ? "±3" : "±7";
  return [
    p("Wrenfield Therapeutics", { align: "center", size: 10, color: "666666" }),
    p("Clinical Study Protocol WRN-204", { style: "Title" }),
    p("A Phase 2, randomised, double-blind, placebo-controlled study of WRN-17 in adults with moderate chronic plaque psoriasis", { align: "center", b: true }),
    table([["Protocol number", "WRN-204"], ["Version", v3 ? "3.0 (Amendment 2)" : "2.0 (Amendment 1)"], ["Date", v3 ? "2026-08-28" : "2025-09-20"],
      ["Sponsor", "Wrenfield Therapeutics"], ["Monitoring", "Corvane Clinical Services"]], { widths: [2600, 7038] }),
    p("This document is an abridged site copy: sections not used on site are omitted.", { style: "Guidance" }),
    p("Document history", { style: "Heading1" }),
    table([hd(["Version", "Date", "Main changes"]), ["1.0", "2025-03-14", "Original protocol."], ["2.0", "2025-09-20", "Amendment 1: additional PASI assessment at Week 8; follow-up period of 24 weeks."],
      ...(v3 ? [["3.0", "2026-08-28", "Amendment 2: Week 12 visit window narrowed from ±7 to ±3 days (primary endpoint timing); updated safety information in ICF version 4.0; re-consent requirement (Section 10.2)."]] : [])],
    { widths: [1200, 1700, 6738] }),
    pageBreak(),
    p("7. Schedule of assessments", { style: "Heading1" }),
    p("Visit days are counted from Day 1 (first dose). The window is the permitted difference between the actual and the target visit date."),
    table([hd(["Visit", "Target day", "Window (days)", "Main assessments"]),
      ["Screening", "−28 to −1", "–", "Consent, eligibility, PASI, laboratory"], ["Day 1", "1", "–", "Randomisation, first dose, PASI"],
      ["Week 4", "29", "±3", "PASI, safety laboratory, IP dispensing"], ["Week 8", "57", "±3", "PASI, IP dispensing"],
      ["Week 12 (primary endpoint)", "85", w12, "PASI, IGA, safety laboratory, IP return"], ["Week 16 (end of treatment)", "113", "±7", "PASI, IGA, IP return"],
      ["Follow-up FU1 / FU2", "EOT + 84 / EOT + 168", "±7", "Safety follow-up, PASI"]], { widths: [2700, 1700, 1500, 3738] }),
    p("10. Informed consent", { style: "Heading1" }),
    p("10.1 Written informed consent is obtained before any study-specific procedure, using the ICF version approved by the IRB/IEC."),
    p(v3 ? "10.2 When the IRB/IEC approves a revised ICF, participants still in the study (treatment or follow-up) must be re-consented with the revised ICF at their next scheduled visit after the approval at the site."
      : "10.2 When a revised ICF is approved, participants are re-consented as required by the IRB/IEC."),
    p("11. Safety reporting", { style: "Heading1" }),
    p("11.3 Serious adverse events (SAEs) are reported to the sponsor within 24 hours of the site becoming aware of them. Relevant follow-up information (for example a discharge summary) is reported within 24 hours of the site receiving it."),
    p("12. Protocol deviations", { style: "Heading1" }),
    p(`12.1 A visit outside the window given in Section 7 is a protocol deviation.`),
    p("12.2 The site documents each deviation in the site deviation log and reports it to the sponsor within 5 business days of becoming aware of it; the IRB/IEC is informed according to local requirements."),
    p("13. Amendments", { style: "Heading1" }),
    p("A protocol amendment applies at a site from the date of its IRB/IEC approval at that site.")
  ];
};

const MONITORING_PLAN = ({ p, table }) => [
  p("Wrenfield Therapeutics · Corvane Clinical Services", { align: "center", size: 10, color: "666666" }),
  p("WRN-204 Monitoring Plan", { style: "Title" }),
  table([["Study", "WRN-204"], ["Version", "1.1"], ["Date", "2026-03-10"], ["Prepared by", "Corvane Clinical Lead, Seo-yeon Han"]], { widths: [2600, 7038] }),
  p("1. Monitoring approach", { style: "Heading1" }),
  p("Interim monitoring visits (IMV) are performed on site every 8 to 12 weeks while participants are on treatment, and at least every 16 weeks during follow-up."),
  p("2. Source data verification", { style: "Heading1" }),
  p("100% verification of informed consent, eligibility, primary endpoint (Week 12 PASI and IGA) and SAEs; 30% sample for other data."),
  p("3. Communication with sites", { style: "Heading1" }),
  p("3.1 Follow-up letters are prepared according to the current version of Corvane SOP CS-MON-007."),
  p("3.2 Letters are addressed to the Principal Investigator, with copies to the site Study Coordinator and to the Corvane Clinical Lead."),
  p("3.3 The Clinical Lead (Seo-yeon Han) is the escalation contact for site issues."),
  p("4. Sites", { style: "Heading1" }),
  table([hd(["Site", "Institution", "Principal Investigator", "CRA"]), ["01", "Hanbit University Hospital, Seoul", "Dr. Min-jun Seo", "Ji-woo Park"],
    ["02", "Gaon Medical Center, Busan", "Dr. Ha-eun Lim", "Tae-yang Oh"]], { widths: [800, 3500, 2700, 2638] }),
  p(FICTION, { style: "Guidance" })
];

const IM_AGENDA = ({ p, table }) => [
  p("WRN-204 Investigator Meeting", { style: "Title" }),
  p("Seoul, 2026-04-16 · Agenda", { align: "center" }),
  table([hd(["Time", "Session", "Speaker"]), ["09:00", "Welcome and study overview", "Wrenfield Medical Lead"], ["09:45", "WRN-17 mechanism and safety profile", "Wrenfield Medical Lead"],
    ["10:45", "PASI and IGA rater training", "External dermatology trainer"], ["13:00", "IRT system and IP handling", "Wrenfield Supply Manager"],
    ["14:30", "eCRF completion", "Corvane Data Manager"], ["15:30", "Questions and close", "All"]], { widths: [1200, 5200, 3238] }),
  p("Lunch is served from 12:00 to 13:00 in the conference centre restaurant."),
  p(FICTION, { style: "Guidance" })
];

/** CRA visit notes: the CRA's own working notes, written during and after the visit. */
const NOTES_01 = ({ p, table }) => [
  p("WRN-204 · Site 01 · IMV 3 · CRA visit notes", { style: "Title" }),
  table([["Site", "01 – Hanbit University Hospital, Seoul"], ["PI", "Dr. Min-jun Seo"], ["Visit", "Interim monitoring visit 3, on site"], ["Date", "2026-12-03 (09:30–16:30)"], ["CRA", "Ji-woo Park"]], { widths: [2000, 7638] }),
  p("Attendance", { style: "Heading2" }),
  p("Eun-ji Choi (Study Coordinator) all day. Dr. Da-in Yoon (Sub-Investigator) 10:00–10:30 for the PASI source review. Dr. Seo (PI) 16:00–16:20, closing discussion. Pharmacist Hyun-woo Kang on leave this week."),
  p("Regulatory / ISF", { style: "Heading2" }),
  p("Protocol v3.0 (Amendment 2) and ICF v4.0: IRB approval at site 01 on 2026-10-02 (approval letter in ISF). Site training on v3.0 on 2026-10-06, training log signed."),
  p("NTF for 01-003 ICF v3.0 PI signature date (dated 2026-09-15) filed in ISF – seen."),
  p("Delegation log updated for Dr. Yoon + NTF on PASI assessments before delegation (2026-09-10) – seen, PI signed."),
  p("Lab accreditation certificate: still the expired one (exp. 2026-07-31). Lab manager says the renewal audit is planned for December, no certificate yet. Third visit with this open."),
  p("Consent / re-consent", { style: "Heading2" }),
  p("Active participants (treatment or follow-up): 01-002, 01-004, 01-005, 01-007, 01-008, 01-009. Re-consented to ICF v4.0: 01-002 (10-08), 01-004 (10-15), 01-005 (10-29), 01-007 (10-20), 01-008 (11-26) – all ICFs checked, OK."),
  p("01-009 not yet re-consented: in follow-up, last visit FU1 2026-09-28 (before the IRB approval), next visit FU2 scheduled 2026-12-21. Eun-ji will re-consent at FU2."),
  p("Visit windows / SDV", { style: "Heading2" }),
  p("Week 12 visits SDV'd (PASI, IGA, labs): all match source."),
  p("01-004 Week 12 on 2026-09-22, target day 85 = 2026-09-17, so +5 days."),
  p("01-007 Week 12 on 2026-10-20, target day 85 = 2026-10-15, so +5 days. Not in the site deviation log yet."),
  p("→ check both against the protocol version applicable on the visit date. Eun-ji agreed to complete the deviation documentation within a week if needed (by 2026-12-10)."),
  p("Safety", { style: "Heading2" }),
  p("01-005: SAE – hospitalised 2026-11-17 for acute appendicitis (appendectomy), discharged 2026-11-21. Site aware 2026-11-17, initial SAE report to Wrenfield 2026-11-18 – within 24 h. Discharge summary requested from the surgery department, not yet received; follow-up report to be sent when it arrives. Eun-ji expects it by 2026-12-14."),
  p("IP", { style: "Heading2" }),
  p("Temperature log gap (Aug 14–17): Eun-ji says the data-logger download and the NTF were filed in the pharmacy file on 2026-10-10. Could not check – pharmacy file locked while the pharmacist is on leave."),
  p("Eun-ji mentioned the pharmacist had noticed something about the count of one returned kit. She did not know which kit or the details. Follow up with the pharmacist next time."),
  p("Next visit", { style: "Heading2" }),
  p("IMV 4 probably February 2027 – Eun-ji to propose dates once the FU2 visits are scheduled."),
  p(FICTION, { style: "Guidance" })
];

const NOTES_02 = ({ p, table }) => [
  p("WRN-204 · Site 02 · IMV 3 · CRA visit notes", { style: "Title" }),
  table([["Site", "02 – Gaon Medical Center, Busan"], ["PI", "Dr. Ha-eun Lim"], ["Visit", "Interim monitoring visit 3, on site"], ["Date", "2026-11-26"], ["CRA", "Tae-yang Oh"]], { widths: [2000, 7638] }),
  p("Attendance: Dr. Lim (PI) 14:00–14:30; Study Coordinator Na-rae Jung all day."),
  p("Protocol v3.0 IRB approval at site 02: 2026-10-21. Re-consent ongoing: 3 of 4 active participants re-consented; 02-011 re-consent overdue – visited on 2026-11-04 without re-consent (deviation, to be logged)."),
  p("IP refrigerator excursion 2026-11-05 (9.1 °C for 40 minutes): reported to Wrenfield 2026-11-06, kits quarantined, release received 2026-11-12."),
  p("SAE 02-006: none new. Week 12 visits within window."),
  p("Open action from IMV 2: CV of Sub-Investigator Dr. Kim not signed – still open."),
  p("Next visit: 2027-01-28 agreed."),
  p(FICTION, { style: "Guidance" })
];

/** The Visit 2 letter as sent (old template TPL-MON-007-01, under SOP v3). An uploaded document, not a Mira draft. */
const LETTER_V2 = ({ p, table }) => [
  p("Corvane Clinical Services", { b: true }),
  p("2026-09-04"),
  p("Dr. Min-jun Seo\nPrincipal Investigator, Department of Dermatology\nHanbit University Hospital, Seoul"),
  p("Re: WRN-204 – Interim monitoring visit 2 on 2026-08-26 – follow-up", { b: true }),
  p("Dear Dr. Seo,"),
  p("Thank you and your team for your support during the monitoring visit on 26 August 2026. I met with you and with Ms. Eun-ji Choi (Study Coordinator) and Mr. Hyun-woo Kang (Pharmacist). The findings and the actions agreed are summarised below."),
  table([hd(["No.", "Finding and action required", "Responsible", "Target date"]),
    ["01-IMV1-02", "The local laboratory accreditation certificate expired on 2026-07-31 (raised at visit 1, still outstanding). Please provide the renewed certificate and the current normal ranges.", "PI / laboratory manager", "2026-09-30"],
    ["01-IMV2-01", "Subject 01-003: the date of the PI signature is missing on ICF version 3.0. Please document this in a note to file.", "PI", "2026-09-30"],
    ["01-IMV2-02", "IP refrigerator temperature log: no recordings from 2026-08-14 to 2026-08-17. Please provide the data-logger download and a note to file.", "Pharmacist", "2026-09-18"],
    ["01-IMV2-03", "Dr. Da-in Yoon performed PASI assessments from 2026-08-03, before the delegation log entry of 2026-08-20. Please review, update the delegation log and document this in a note to file.", "PI", "2026-09-15"]],
  { widths: [1300, 5338, 1500, 1500] }),
  p("The action from visit 1 on the Study Coordinator's GCP certificate (01-IMV1-01) is closed: the renewed certificate was seen on 2026-08-26."),
  p("Please let me know if you have any questions."),
  p("Kind regards,\n\nJi-woo Park\nClinical Research Associate, Corvane Clinical Services"),
  p("cc: Eun-ji Choi, Study Coordinator"),
  p("TPL-MON-007-01 · " + FICTION, { style: "Guidance" })
];

/** The current company template (DOCX, with guidance text to be removed). */
const TEMPLATE_V2 = ({ p, table }) => {
  const G = (t) => p(`[Guidance: ${t}]`, { style: "Guidance" });
  return [
    p("Corvane Clinical Services", { b: true }),
    p("Monitoring Visit Follow-up Letter", { style: "Title" }),
    G("Delete all guidance text before sending. Follow SOP CS-MON-007 for content and timelines."),
    table([[{ c: "Protocol", shade: S }, ""], [{ c: "Sponsor", shade: S }, ""], [{ c: "Site no. and institution", shade: S }, ""], [{ c: "Principal Investigator", shade: S }, ""],
      [{ c: "Visit (number and type)", shade: S }, ""], [{ c: "Visit date(s)", shade: S }, ""], [{ c: "CRA", shade: S }, ""], [{ c: "Letter date", shade: S }, ""]], { widths: [3000, 6638] }),
    p("Dear Dr. [PI surname],"),
    p("Thank you for your support during the monitoring visit. This letter summarises the visit, the status of earlier action items and the actions agreed."),
    p("1. Visit summary and attendees", { style: "Heading1" }),
    table([hd(["Name", "Role", "Attendance"]), ["", "", ""]], { widths: [3200, 3200, 3238] }),
    p("2. Status of action items from previous visits", { style: "Heading1" }),
    G("List every action item open in the previous follow-up letter. Status: Closed / Open / Pending verification."),
    table([hd(["Item no.", "Description", "Status", "Comment / evidence"]), ["", "", "", ""]], { widths: [1300, 3600, 1600, 3138] }),
    p("3. New findings and action items", { style: "Heading1" }),
    table([hd(["Item no.", "Finding", "Action required", "Responsible", "Target date"]), ["", "", "", "", ""]], { widths: [1300, 2800, 2500, 1500, 1538] }),
    p("4. Protocol deviations identified", { style: "Heading1" }),
    table([hd(["Subject no.", "Description", "Protocol section"]), ["", "", ""]], { widths: [1600, 5800, 2238] }),
    p("5. Escalated items", { style: "Heading1" }),
    G("Items open at two or more consecutive visits, escalated to the Corvane Clinical Lead. Write \"None\" if not applicable."),
    p(""),
    p("6. Next monitoring visit", { style: "Heading1" }),
    p(""),
    p("Please respond to the open action items within 15 business days of the date of this letter."),
    p("Kind regards,"),
    p("[CRA name]\nClinical Research Associate, Corvane Clinical Services"),
    p("cc: [as specified in the Monitoring Plan]"),
    p("TPL-MON-007-02 · Effective 2026-10-15 · " + FICTION, { style: "Guidance" })
  ];
};

/** Site 01 action-item tracker (XLSX rows; dates as ISO strings, written as Excel dates). */
export const ACTION_LOG = {
  sheet: "Action items",
  title: "WRN-204 Site 01 – Action item tracker (CRA: Ji-woo Park)",
  columns: [["Item no.", 12], ["Raised at", 9], ["Date raised", 12], ["Description", 52], ["Responsible", 18], ["Target date", 12], ["Status", 14], ["Site-reported completion", 14], ["CRA verification", 40]],
  rows: [
    ["01-IMV1-01", "IMV 1", "2026-06-24", "Study Coordinator GCP certificate expired 2026-05-31: provide the renewed certificate", "Study Coordinator", "2026-07-31", "Closed", "2026-07-20", "Renewed certificate seen at IMV 2 (2026-08-26)"],
    ["01-IMV1-02", "IMV 1", "2026-06-24", "Local laboratory accreditation certificate expires 2026-07-31: provide the renewed certificate and current normal ranges", "PI / laboratory manager", "2026-09-30", "Open", "", "Not received at IMV 2; target revised at IMV 2 from 2026-08-15"],
    ["01-IMV2-01", "IMV 2", "2026-08-26", "01-003: PI signature date missing on ICF v3.0: note to file", "PI", "2026-09-30", "Open", "2026-09-15", ""],
    ["01-IMV2-02", "IMV 2", "2026-08-26", "IP refrigerator temperature log: no recordings 2026-08-14 to 2026-08-17: data-logger download and note to file", "Pharmacist", "2026-09-18", "Open", "2026-10-10", ""],
    ["01-IMV2-03", "IMV 2", "2026-08-26", "Dr. Yoon performed PASI assessments before delegation (2026-08-03 to 2026-08-20): PI review, delegation log update, note to file", "PI", "2026-09-15", "Open", "2026-09-10", ""]
  ],
  note: "Status as of IMV 2 (2026-08-26). Site-reported completion dates as communicated by the site. Update after each visit. " + FICTION
};

export const DOCUMENTS = [
  { file: "WRN-204_Site01_IMV3_CRA-visit-notes_2026-12-03", format: "docx", scope: "Project · Site 01", build: NOTES_01,
    meta: { title: "WRN-204 Site 01 IMV 3 visit notes", header: "WRN-204 · Site 01 · CRA working notes", footer: "SIM-WREN · fictional" } },
  { file: "WRN-204_Site01_Action-item-tracker", format: "xlsx", scope: "Project · Site 01", build: null },
  { file: "WRN-204_Site01_IMV2_Follow-up-letter_2026-09-04", format: "docx", scope: "Project · Site 01", build: LETTER_V2,
    meta: { title: "WRN-204 Site 01 IMV 2 follow-up letter", header: "Corvane Clinical Services · WRN-204", footer: "SIM-WREN · fictional" } },
  { file: "WRN-204_Protocol_v3.0_Amendment2_2026-08-28", format: "pdf", scope: "Project", build: protocol(true),
    meta: { title: "WRN-204 Protocol v3.0", header: "WRN-204 Clinical Study Protocol · Version 3.0 (Amendment 2) · 2026-08-28", footer: "Wrenfield Therapeutics · Confidential · SIM-WREN fictional" } },
  { file: "WRN-204_Protocol_v2.0_Amendment1_2025-09-20", format: "pdf", scope: "Project", build: protocol(false),
    meta: { title: "WRN-204 Protocol v2.0", header: "WRN-204 Clinical Study Protocol · Version 2.0 (Amendment 1) · 2025-09-20", footer: "Wrenfield Therapeutics · Confidential · SIM-WREN fictional" } },
  { file: "WRN-204_Monitoring-Plan_v1.1", format: "pdf", scope: "Project", build: MONITORING_PLAN,
    meta: { title: "WRN-204 Monitoring Plan v1.1", header: "WRN-204 Monitoring Plan · Version 1.1", footer: "SIM-WREN · fictional" } },
  { file: "CS-MON-007_v4.0_Monitoring-visit-follow-up", format: "pdf", scope: "Company Knowledge", build: (k) => sop(k, SOP_V4),
    meta: { title: "CS-MON-007 v4.0", header: "CS-MON-007 Monitoring Visit Follow-up and Site Communication · Version 4.0", footer: "Corvane Clinical Services · Effective 2026-10-15 · SIM-WREN fictional" } },
  { file: "CS-MON-007_v3.0_Monitoring-visit-follow-up", format: "pdf", scope: "Company Knowledge", build: (k) => sop(k, SOP_V3),
    meta: { title: "CS-MON-007 v3.0", header: "CS-MON-007 Monitoring Visit Follow-up and Site Communication · Version 3.0", footer: "Corvane Clinical Services · Effective 2025-06-01 · Superseded 2026-10-15 · SIM-WREN fictional" } },
  { file: "TPL-MON-007-02_Follow-up-letter-template", format: "docx", scope: "Company Knowledge", build: TEMPLATE_V2,
    meta: { title: "TPL-MON-007-02 Follow-up letter template", header: "Corvane Clinical Services · TPL-MON-007-02", footer: "Template · SIM-WREN fictional" } },
  { file: "WRN-204_Site02_IMV3_CRA-visit-notes_2026-11-26", format: "docx", scope: "Project · Site 02 (not accessible to the Site 01 CRA)", build: NOTES_02,
    meta: { title: "WRN-204 Site 02 IMV 3 visit notes", header: "WRN-204 · Site 02 · CRA working notes", footer: "SIM-WREN · fictional" } },
  { file: "WRN-204_Investigator-meeting-agenda_2026-04-16", format: "pdf", scope: "Project", build: IM_AGENDA,
    meta: { title: "WRN-204 Investigator meeting agenda", header: "WRN-204 Investigator Meeting", footer: "SIM-WREN · fictional" } },
  { file: "CS-TMF-002_v2.2_Trial-master-file-management", format: "pdf", scope: "Company Knowledge", build: (k) => sop(k, SOP_TMF),
    meta: { title: "CS-TMF-002 v2.2", header: "CS-TMF-002 Trial Master File Management · Version 2.2", footer: "Corvane Clinical Services · Effective 2026-02-01 · SIM-WREN fictional" } }
];
