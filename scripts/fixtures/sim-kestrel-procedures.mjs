// SIM-KESTREL fictional controlled procedures (Halden Clinical Research, a fictional CRO). Synthetic training content only.
// Each document is authored as HTML with explicit page breaks so printed page numbers are stable, then printed to PDF by the installed Microsoft Edge.
import { p, pageBreak, table } from "./html.mjs";

const W = [2400, 7238];
const cover = (d) => [
  p("Halden Clinical Research (가상 회사 · 교육용 합성 문서)", { align: "center", size: 10, color: "666666" }),
  p(d.titleKo, { style: "Title" }), p(d.titleEn, { align: "center", size: 14, b: true }),
  table([
    ["문서 번호 (Document No.)", d.code], ["버전 (Version)", d.version], ["시행일 (Effective Date)", d.effective],
    ["적용 범위 (Scope)", d.scope], ["문서 분류", "Controlled – SOP"]
  ], { widths: W }),
  p(""), p("승인 (Approval)", { style: "Heading2" }),
  table([
    [{ c: "구분", shade: "E7E6E6" }, { c: "직위", shade: "E7E6E6" }, { c: "서명 / 일자", shade: "E7E6E6" }],
    ["작성 (Prepared)", d.prepared, "전자문서관리시스템 서명 기록 참조"],
    ["검토 (Reviewed)", "Head of Clinical Operations", "전자문서관리시스템 서명 기록 참조"],
    ["승인 (Approved)", "CEO", "전자문서관리시스템 서명 기록 참조"]
  ], { widths: [2400, 3200, 4038] }),
  p(""), p("본 문서는 교육·개발용 가상 문서이며 실제 회사, 기관 또는 임상시험과 관련이 없다.", { style: "Guidance" })
];
const history = (rows) => [pageBreak(), p("개정 이력 (Revision History)", { style: "Heading1" }),
  table([[{ c: "버전", shade: "E7E6E6" }, { c: "시행일", shade: "E7E6E6" }, { c: "개정 내용", shade: "E7E6E6" }], ...rows], { widths: [1200, 1800, 6638] })];
const h1 = (t) => p(t, { style: "Heading1" });
const h2 = (t) => p(t, { style: "Heading2" });
const li = (t) => p(`• ${t}`);

export const SMG = {
  file: "HCR_SOP_002_SMG_03_V2.1_20360115",
  meta: { header: "HCR-SOP-003-SMG-03 Regular Monitoring Visit · Version 2.1", footer: "HCR-SOP-003-SMG-03 · V2.1 · Effective 2036-01-15 · Controlled copy", title: "Regular Monitoring Visit" },
  blocks: [
    ...cover({ titleKo: "정기 모니터링 방문", titleEn: "Regular Monitoring Visit", code: "HCR-SOP-003-SMG-03", version: "2.1", effective: "2036-01-15",
      scope: "CR (의약품 임상시험) 과제의 정기 Site Monitoring. MD (의료기기) 과제는 HCR-MD-SOP-003-SMG-03을 적용한다.", prepared: "Clinical Operations Manager (CRM)" }),
    ...history([["1.0", "2033-10-31", "제정"], ["2.0", "2035-02-24", "SOP 번호 체계 변경: HCR-SOP-002-SMG-03 → HCR-SOP-003-SMG-03. Working File 번호 변경."],
      ["2.1", "2036-01-15", "Follow-up Letter 송부 기한 명확화. Protocol Deviation Log 작성 기한 신설 (§4.3)."]]),
    p(""), p("목차: 1 목적 · 2 적용 범위 · 3 책임 · 4 절차 (4.1 방문 전, 4.2 방문 수행, 4.3 이슈 및 Protocol Deviation, 4.4 방문 후, 4.5 보관) · 5 별첨 · 6 참고"),
    pageBreak(),
    h1("1. 목적 (Purpose)"), p("위탁받은 의약품 임상시험의 정기 모니터링 방문을 계획·수행·보고하는 절차를 규정한다."),
    h1("2. 적용 범위 (Scope)"), p("회사가 Sponsor로부터 위탁받은 CR 과제의 정기 모니터링 방문(RMV)에 적용한다. 개시 방문(SIV)과 종료 방문(COV)은 별도 SOP를 따른다. 의료기기(MD) 과제에는 적용하지 않는다."),
    p("과제별 PMP(Project Management Plan) 또는 Monitoring Plan이 본 SOP와 다르게 정한 경우, Sponsor와 합의되어 승인된 과제 문서를 우선 적용하고 그 근거를 방문보고서에 기록한다."),
    h1("3. 책임 (Responsibilities)"),
    table([[{ c: "역할", shade: "E7E6E6" }, { c: "책임", shade: "E7E6E6" }],
      ["CRA", "방문 준비·수행, 방문보고서(MVR) 작성, Follow-up Letter 송부, 이슈 및 Protocol Deviation의 기록과 추적"],
      ["PM", "MVR 검토·승인 및 Sponsor 송부, 이슈 관리(HCR-SOP-002-PMG), Sponsor 통지 결정"],
      ["CRM", "모니터링 품질 감독, PM의 이슈 등급 판단 협의"],
      ["PI / 시험기관", "Protocol Deviation의 기관 기준 판정 및 IRB 보고 (기관 규정에 따름)"]], { widths: W }),
    h1("4. 절차 (Procedure)"), h2("4.1 방문 전 활동"),
    li("PMP/Monitoring Plan, 직전 MVR 및 미결 Action Item을 검토한다."),
    li("방문 일정 확정 후 T_KS_014_02_03 Confirmation Letter를 PI와 담당자에게 송부한다."),
    li("등록·탈락·SAE 및 EDC Query 현황을 사전에 확인한다."),
    pageBreak(),
    h2("4.2 방문 수행"),
    li("동의서(ICF): 각 대상자의 서명 판본이 서명 시점에 기관에서 승인·시행 중인 판본인지 확인한다. 판본 변경 후 재동의가 필요한 대상자는 재동의 일자를 확인한다."),
    li("적격성 및 위임: 시험 절차를 수행한 연구진이 Delegation Log에 PI의 위임 서명이 완료된 상태였는지 확인한다. 위임 서명 전 수행한 절차는 이슈로 기록한다."),
    li("SDV: Sponsor와 합의한 범위에 따라 원자료와 eCRF를 대조한다. Visit Window는 해당 방문일에 기관에서 시행 중이던 Protocol 판본을 기준으로 판단한다."),
    li("ISF, 시험약(IP), 안전성 보고 증빙을 점검한다."),
    li("Wrap-up에서 발견사항과 Action Item을 PI 및 담당자와 공유하고, 담당자와 합의한 완료 예정일을 기록한다."),
    h2("4.3 이슈 및 Protocol Deviation"),
    li("CRA는 잠재적 Protocol Deviation을 확인한 경우 당일 PM에게 공유하고, 확인일로부터 5 업무일 이내에 T_KS_014_02_02 Protocol Deviation Log에 기록한다."),
    li("Deviation의 분류(중요/비중요)는 Protocol 및 PMP에 따라 Sponsor가 PI 의견을 받아 확정한다. CRA는 분류를 확정하지 않는다."),
    li("기관 IRB 보고 대상 여부와 기한은 해당 기관의 규정에 따라 PI가 판단한다. 본 SOP는 IRB 보고 기한을 정하지 않는다. CRA는 기관 규정상 기한이 임박한 경우 지체 없이 PM과 시험기관에 알린다."),
    li("이슈의 등록·등급·상향 보고는 HCR-SOP-002-PMG §4.3.5 Issue Management에 따른다."),
    li("내부 SOP 위반(회사 SOP 미준수)은 HCR-SOP-001-SOS를 따르며 Protocol Deviation과 구분한다."),
    pageBreak(),
    h2("4.4 방문 후 활동"),
    table([[{ c: "활동", shade: "E7E6E6" }, { c: "담당", shade: "E7E6E6" }, { c: "기한", shade: "E7E6E6" }],
      ["T_KS_014_02_01 Monitoring Visit Report 작성", "CRA", "방문일로부터 10 업무일 이내"],
      ["MVR 검토·승인", "PM", "방문일로부터 15 업무일 이내"],
      ["승인된 MVR의 Sponsor 송부", "PM", "승인 후 PMP에 따름"],
      ["T_KS_014_02_04 Follow-up Letter 송부 (PI·담당자)", "CRA", "방문일로부터 15 업무일 이내"]], { widths: [4638, 1400, 3600] }),
    li("업무일은 주말과 PMP에 기재된 회사 휴무일을 제외한다. 방문일 당일은 기산하지 않는다."),
    li("직전 방문의 Action Item은 완료 증빙으로 종결을 확인한다. 기관의 완료 진술이나 요청 접수만으로 종결하지 않는다."),
    li("MVR은 내부 및 Sponsor 보고용이며, Follow-up Letter에는 기관과 공유하기로 한 사항만 기재한다."),
    h2("4.5 기록 보관"), p("서명된 MVR과 Follow-up Letter는 SMF(Site Master File)에 보관한다."),
    pageBreak(),
    h1("5. 별첨 (Working Files)"),
    table([[{ c: "Working File 코드", shade: "E7E6E6" }, { c: "명칭", shade: "E7E6E6" }],
      ["T_KS_014_02_01", "Regular Monitoring Visit Report"], ["T_KS_014_02_02", "Protocol Deviation Log"],
      ["T_KS_014_02_03", "Regular Monitoring Visit Confirmation Letter"], ["T_KS_014_02_04", "Regular Monitoring Visit Follow-up Letter"]], { widths: W }),
    h1("6. 참고 (References)"), li("HCR-SOP-002-PMG Project Management"), li("HCR-SOP-007-GN-06 Quality Management"), li("HCR-SOP-001-SOS SOP on SOP"), li("ICH E6(R3) Good Clinical Practice")
  ]
};

export const PMG = {
  file: "HCR_SOP_002_PMG_V3.0_20360115",
  meta: { header: "HCR-SOP-002-PMG Project Management · Version 3.0", footer: "HCR-SOP-002-PMG · V3.0 · Effective 2036-01-15 · Controlled copy", title: "Project Management" },
  blocks: [
    ...cover({ titleKo: "프로젝트 관리", titleEn: "Project Management", code: "HCR-SOP-002-PMG", version: "3.0", effective: "2036-01-15",
      scope: "CR 과제의 프로젝트 관리", prepared: "Head of Project Management" }),
    ...history([["1.0", "2033-10-31", "제정"], ["2.0", "2035-02-24", "번호 체계 변경 및 절 번호 재구성: 4장 → 3장"], ["3.0", "2036-01-15", "Issue Level 기준 및 승인 경로 개정"]]),
    pageBreak(),
    h1("3. 절차 (Procedure)"), h2("3.1 착수 (Kick-off)"), p("PM은 계약 범위, 적용 SOP, 소통 경로와 보고 체계를 Sponsor와 협의하고 T_CR_002_02 Meeting Minutes로 기록한다."),
    h2("3.2 PMP"), p("PM은 T_CR_002_01 PMP를 작성하여 CRM 검토와 Sponsor 승인을 받는다. Monitoring Plan(T_CR_002_13)은 PMP에 포함하는 것을 원칙으로 한다. PMP에는 과제 업무일 기준(회사 휴무일 포함)과 Sponsor 통지 기준을 기재한다."),
    h2("3.3 수행 관리"), h2("3.3.4 Quality Management"), p("PM은 연 1회 이상 PMF/SMF 점검을 수행한다. 점검 결과의 이슈는 §3.3.5에 따라 보고한다."),
    pageBreak(),
    h2("3.3.5 Issue Management"),
    li("과제 구성원은 이슈를 인지하면 즉시 PM에게 보고하고, 인지일로부터 2 업무일 이내에 T_CR_002_03 Project Status Report의 Issue Log에 기록한다."),
    li("PM은 CRM과 협의하여 Issue Level을 결정한다. 보고자는 등급을 제안할 수 있으나 확정하지 않는다."),
    table([[{ c: "Level", shade: "E7E6E6" }, { c: "기준", shade: "E7E6E6" }, { c: "내부 보고·승인", shade: "E7E6E6" }, { c: "해결 책임", shade: "E7E6E6" }],
      ["1", "대상자 안전·권리 및 주요 평가변수 자료에 영향이 없는 과제 단위 이슈", "PM → CRM, 10 업무일 이내 승인", "PM"],
      ["2", "주요 평가변수 자료 신뢰성 또는 GCP 준수에 영향 가능성이 있는 이슈 (예: 주요 평가 방문의 Window 이탈)", "PM → CRM → Head of Office, 15 업무일 이내 승인", "CRM"],
      ["3", "대상자 안전·권리 영향 또는 중대한 미준수", "PM → CRM → Head of Office → CEO, 15 업무일 이내 승인", "Head of Office"]], { widths: [800, 4000, 2900, 1938] }),
    li("기준이 여러 Level에 해당하는 경우 높은 Level을 우선 검토한다. 최종 결정은 PM이 기록한다."),
    li("PM은 원인을 파악하고 필요한 조치를 결정하며 PMP에 정한 기준에 따라 Sponsor에 통지한다."),
    li("CAPA 수립이 필요하다고 PM이 판단한 경우 Sponsor 양식 또는 T_019_04_02로 작성한다. 모든 이슈가 CAPA 대상은 아니다."),
    li("PM은 Issue Log의 상태를 갱신하고 종결 증빙을 확인한다."),
    pageBreak(),
    h2("3.4 종료 (Closure)"), p("계약 업무 완료, 모든 이슈 해결, 필수문서 이관 준비가 충족되면 PM이 과제를 종료한다."),
    h1("4. 별첨 (Working Files)"),
    table([["T_CR_002_01", "Project Management Plan"], ["T_CR_002_02", "Meeting Minutes"], ["T_CR_002_03", "Project Status Report (Issue Log 포함)"], ["T_CR_002_13", "Monitoring Plan"]], { widths: W })
  ]
};

export const GN = {
  file: "HCR_SOP_007_GN_06_V2.1_20360115",
  meta: { header: "HCR-SOP-007-GN-06 Quality Management · Version 2.1", footer: "HCR-SOP-007-GN-06 · V2.1 · Effective 2036-01-15 · Controlled copy", title: "Quality Management" },
  blocks: [
    ...cover({ titleKo: "품질 관리", titleEn: "Quality Management", code: "HCR-SOP-007-GN-06", version: "2.1", effective: "2036-01-15", scope: "회사 전체 (QC Visit, Audit, Inspection)", prepared: "QA Manager" }),
    ...history([["2.0", "2035-02-24", "번호 체계 변경"], ["2.1", "2036-01-15", "오탈자 수정"]]),
    pageBreak(),
    h1("3. 절차"), h2("3.2 QC Visit"),
    li("CRM 또는 PM이 SDV 수행 과제를 대상으로 연 1회 QC Visit을 수행한다. Protocol Deviation이 많은 기관을 우선 선정할 수 있다."),
    li("일반: QC Visit Report(T_019_04)는 15 업무일 이내 작성 완료한다."),
    li("상세: PM 또는 지정 담당자는 방문 후 10 업무일 이내 T_019_04_01과 T_019_04_02 Finding & Corrective Action Plan을 작성하여 CRM 검토·승인을 받는다."),
    li("CRA는 승인 자료를 받은 날부터 10 업무일 이내 시정계획을 수립하고 완료까지 추적한다."),
    li("정기 모니터링 방문의 발견사항은 QC Finding이 아니며, CAPA 개시는 HCR-SOP-002-PMG §3.3.5의 PM 판단에 따른다."),
    h1("5. 별첨"), table([["T_019_04_01", "Monitoring QC Visit Report"], ["T_019_04_02", "Finding & Corrective Action Plan"]], { widths: W })
  ]
};

export const SOS = {
  file: "HCR_SOP_001_SOS_V3.0_20360115",
  meta: { header: "HCR-SOP-001-SOS SOP on SOP · Version 3.0", footer: "HCR-SOP-001-SOS · V3.0 · Effective 2036-01-15 · Controlled copy", title: "SOP on SOP" },
  blocks: [
    ...cover({ titleKo: "SOP 관리", titleEn: "SOP on SOP", code: "HCR-SOP-001-SOS", version: "3.0", effective: "2036-01-15", scope: "회사 전체", prepared: "QA Manager" }),
    ...history([["3.0", "2036-01-15", "SOP 위반 관리 절차 보강"]]),
    pageBreak(),
    h1("3. 절차"), h2("3.1 번호 체계"), p("SOP: [과제유형]_SOP_[세 자리]_[분야]. Working File: T_[과제유형]_[SOP 세 자리]_[분기]_[순번]. 문서 내부에 인쇄된 번호가 정식 번호이며 파일명은 검색용 정보이다."),
    h2("3.4 SOP 위반 (내부 SOP 미준수)"),
    li("회사 SOP를 준수하지 못한 사실을 인지하면 24시간 이내 소속 부서장에게 보고하고 15 업무일 이내 T_001_01 SOP Deviation Report를 작성한다."),
    li("본 절차는 회사 SOP 미준수에 적용한다. 임상시험 Protocol Deviation에는 적용하지 않으며, Protocol Deviation은 모니터링 SOP와 과제 PMP를 따른다."),
    h1("5. 별첨"), table([["T_001_01", "SOP Deviation Report"], ["T_001_02", "SOP Deviation Log"]], { widths: W })
  ]
};

export const MD_SMG = {
  file: "HCR_MD_SOP_003_SMG_03_V1.2_20360601",
  meta: { header: "HCR-MD-SOP-003-SMG-03 Regular Monitoring Visit (Medical Device) · Version 1.2", footer: "HCR-MD-SOP-003-SMG-03 · V1.2 · Effective 2036-06-01 · Controlled copy", title: "Regular Monitoring Visit (Medical Device)" },
  blocks: [
    ...cover({ titleKo: "정기 모니터링 방문 (의료기기)", titleEn: "Regular Monitoring Visit – Medical Device", code: "HCR-MD-SOP-003-SMG-03", version: "1.2", effective: "2036-06-01",
      scope: "MD (의료기기 임상시험) 과제에만 적용", prepared: "Clinical Operations Manager (CRM)" }),
    pageBreak(),
    h1("4. 방문 후 활동"),
    li("T_MD_003_03_01 Monitoring Visit Report는 방문일로부터 7 업무일 이내 작성한다."),
    li("Follow-up Letter는 방문일로부터 10 업무일 이내 송부한다."),
    li("기기 결함(Device Deficiency)은 24시간 이내 PM에게 보고한다.")
  ]
};

export const PMP = {
  file: "KST-204_Project_Management_Plan_v2.0",
  meta: { header: "KST-204 Project Management Plan (incl. Monitoring Plan) · Version 2.0", footer: "T_CR_002_01 · KST-204 PMP v2.0 · Sponsor approved 2036-11-30", title: "KST-204 Project Management Plan" },
  blocks: [
    p("Halden Clinical Research (fictional) for Kestrel Therapeutics (fictional)", { align: "center", size: 10, color: "666666" }),
    p("KST-204 Project Management Plan", { style: "Title" }),
    table([["Protocol", "KST-204: A Phase 2, randomized, double-blind study of KT-81 in adults with uncontrolled hypertension"], ["Project type", "CR (drug)"],
      ["PMP version", "2.0, Sponsor approved 2036-11-30 (supersedes v1.0)"], ["Applicable SOPs", "HCR-SOP-003-SMG-03, HCR-SOP-002-PMG, HCR-SOP-007-GN-06"],
      ["Primary endpoint", "Change from baseline in seated systolic blood pressure at Week 12"]], { widths: W }),
    h1("1. Roles"),
    table([[{ c: "Role", shade: "E7E6E6" }, { c: "Name (fictional)", shade: "E7E6E6" }, { c: "Responsibility", shade: "E7E6E6" }],
      ["Project Manager", "Ji-ho Lim", "MVR approval, Issue Log and level decision, Sponsor notification"],
      ["CRM", "Eun-seo Kang", "Issue level consultation, monitoring oversight"],
      ["CRA (KS-07)", "Dae-hyun Oh", "Visits, MVR, Follow-up Letter, Deviation Log entries"],
      ["Sponsor Medical Monitor", "Dr. Clara Voss", "Confirms important / non-important deviation classification with PI input"]], { widths: [2200, 2000, 5438] }),
    h1("2. Sites"), table([["KS-07", "Marlow University Hospital (fictional), PI Dr. Seo-yeon Park"], ["KS-11", "Linden Medical Center (fictional), PI Dr. Tae-woo Nam"]], { widths: W }),
    pageBreak(),
    h1("3. Monitoring"),
    p("Routine monitoring visits every 6–8 weeks after the first subject is randomized. SDV: 100% for informed consent, eligibility, primary endpoint and SAEs; 30% for other data."),
    p("Working days: Monday to Friday excluding company non-working days. Company non-working days in 2037: 1 January, 16–18 February, 2 March, 13 March, 5 May, 6 June, 15 August, 3 October, 9 October, 25 December."),
    h1("4. Protocol deviations"),
    li("The CRA records each potential deviation in the Protocol Deviation Log (T_KS_014_02_02) as required by the monitoring SOP and informs the PM the same day."),
    li("Important protocol deviations, as defined in Protocol section 9.2, are notified by the PM to the Sponsor within 5 working days of CRA awareness."),
    li("Classification as important or non-important is confirmed by the Sponsor Medical Monitor with PI input. Until confirmed, record the deviation as potential and unclassified."),
    li("Institutional IRB reporting follows each site's IRB policy and is the PI's responsibility. The CRA confirms the site's decision and submission evidence."),
    li("The Deviation Log is sent to the Sponsor monthly by the PM."),
    h1("5. Issue management"), p("Issues are handled under HCR-SOP-002-PMG §3.3.5 and recorded in the Project Status Report Issue Log.")
  ]
};

export const IRB = {
  file: "Marlow_IRB_Policy_PD-04_v4",
  meta: { header: "Marlow University Hospital IRB · Policy IRB-PD-04 · Protocol Deviation Reporting · v4", footer: "IRB-PD-04 v4 · Effective 2036-07-01 · Marlow University Hospital (fictional)", title: "IRB Protocol Deviation Reporting" },
  blocks: [
    p("Marlow University Hospital Institutional Review Board (가상 기관)", { align: "center", size: 10, color: "666666" }),
    p("임상연구 계획 이탈 보고 규정", { style: "Title" }), p("Policy IRB-PD-04 · Version 4 · 시행일 2036-07-01", { align: "center" }),
    h1("1. 정의"),
    li("중대한 이탈 (Major deviation): 연구대상자의 안전·권리·복지에 영향을 주거나, 주요 평가변수 자료의 신뢰성에 영향을 줄 수 있는 이탈. 예: 주요 평가변수 측정 방문의 허용 범위 이탈, 위임받지 않은 자의 연구 절차 수행."),
    li("경미한 이탈 (Minor deviation): 중대한 이탈에 해당하지 않는 이탈."),
    h1("2. 판정과 보고"),
    li("이탈의 중대성 판정은 연구책임자(PI)가 한다. 의뢰자 또는 수탁기관의 분류는 참고 의견이다."),
    li("중대한 이탈: 연구책임자 또는 연구진이 이탈을 인지한 날로부터 10 근무일 이내에 서식 MUH-IRB-F12로 IRB에 보고한다. 근무일은 본원 근무일 기준이다."),
    li("경미한 이탈: 연구 기관 이탈 기록에 기록하고 지속심의 시 일괄 보고한다."),
    li("보고는 연구책임자 명의로 제출하며 수탁기관(CRO) 직원은 제출할 수 없다."),
    h1("3. 기록"), p("연구책임자는 보고서 사본과 IRB 접수 확인을 ISF에 보관한다.")
  ]
};

export const PROCEDURES = [SMG, PMG, GN, SOS, MD_SMG, PMP, IRB];
