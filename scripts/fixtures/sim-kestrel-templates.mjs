// SIM-KESTREL fictional controlled Working Files (Halden Clinical Research). Synthetic training content only.
// The MVR deliberately keeps realistic template hazards: example values, default-ticked checkboxes and guidance text to remove.
import { choices, p, pageBreak, run, table } from "./ooxml.mjs";

const G = (t) => p(`[작성 안내] ${t}`, { style: "Guidance" });
const S = "E7E6E6";
const YNA = (tag, on = -1) => choices([["Yes", on === 0], ["No", on === 1], ["N/A", on === 2]], tag);
const label = (ko, en) => ({ c: [p(run(ko, { b: true, size: 9 }) + run(`  ${en}`, { size: 8, color: "666666" }))], shade: S });

function mvr(version) {
  const v21 = version === "2.1";
  return [
    p("Halden Clinical Research (가상 회사 · 교육용 합성 서식)", { align: "center", size: 9, color: "666666" }),
    p("정기 모니터링 방문 보고서", { style: "Title", after: 0 }), p("Regular Monitoring Visit Report", { align: "center", b: true, size: 13 }),
    G("파란색 안내 문구와 예시 값은 작성 시 삭제하거나 실제 값으로 대체한다. 고정 항목명과 표 구조는 변경하지 않는다."),
    table([
      [label("임상시험 번호", "Protocol No."), "", label("과제명", "Study Title"), ""],
      [label("의뢰자", "Sponsor"), "", label("시험약", "Investigational Product"), ""],
      [label("기관 번호/명", "Site No. / Name"), "", label("시험책임자", "Principal Investigator"), ""],
      [label("방문일", "Visit Date"), "", label("방문 차수", "Visit No."), ""]
    ], { widths: [1900, 2919, 1900, 2919] }),
    p("1. 방문 정보 (Visit Information)", { style: "Heading1" }),
    table([
      [label("방문 유형", "Visit Type"), { c: [p(choices([["SIV", false], ["RMV", true], ["COV", false]], "visit-type"))], span: 3 }],
      [label("모니터", "Monitor (CRA)"), "", label("방문 시간", "Time on site"), ""],
      [label("PMP 판본", "PMP / Monitoring Plan version"), "", label("적용 Protocol 판본", "Protocol version at site"), ""]
    ], { widths: [1900, 2919, 1900, 2919] }),
    p("기관 참석자 (Site attendees)", { style: "Heading2" }),
    table([
      [{ c: "성명 Name", shade: S }, { c: "역할 Role", shade: S }, { c: "참석 Present", shade: S }],
      ["홍길동 (예시)", "CRC", { c: [p(choices([["Yes", true], ["No", false]], "att-1"))] }],
      ["", "", { c: [p(choices([["Yes", false], ["No", false]], "att-2"))] }],
      ["", "", { c: [p(choices([["Yes", false], ["No", false]], "att-3"))] }]
    ], { widths: [3800, 3000, 2838] }),
    p("2. 대상자 현황 (Subject Status, 방문일 기준)", { style: "Heading1" }),
    table([
      [{ c: "Screened", shade: S }, { c: "Screen failed", shade: S }, { c: "Randomized", shade: S }, { c: "Withdrawn", shade: S }, { c: "Completed", shade: S }, { c: "Ongoing", shade: S }],
      ["20", "5", "15", "1", "0", "14"]
    ], { widths: [1606, 1606, 1606, 1606, 1607, 1607] }),
    G("탈락(Withdrawn) 대상자는 아래 표에 대상자 번호, 탈락일, 사유를 기재한다."),
    table([
      [{ c: "대상자 번호 Subject", shade: S }, { c: "탈락일 Date", shade: S }, { c: "사유 Reason", shade: S }],
      ["S-003", "2035-04-02", "동의 철회 (예시)"], ["", "", ""]
    ], { widths: [2800, 2400, 4438] }),
    p("3. 동의서 (Informed Consent)", { style: "Heading1" }),
    table([
      [{ c: "점검 항목 Check", shade: S }, { c: "결과 Result", shade: S }],
      ["모든 대상자가 서명 시점에 승인·시행 중인 ICF 판본으로 서명했다.", { c: [p(YNA("icf-current", 0))] }],
      ["ICF 판본 변경에 따른 재동의가 필요한 대상자의 재동의가 완료되었다.", { c: [p(YNA("icf-reconsent", 2))] }],
      ["서명된 ICF 원본이 기관에 보관되어 있다.", { c: [p(YNA("icf-original"))] }]
    ], { widths: [6638, 3000] }),
    table([
      [{ c: "대상자 Subject", shade: S }, { c: "ICF 판본 Version", shade: S }, { c: "의견 Comment", shade: S }, { c: "해결 Resolved", shade: S }],
      ["S-001", "v1.0", "서명일 기재 누락 (예시)", "Yes"], ["", "", "", ""]
    ], { widths: [1800, 1800, 4238, 1800] }),
    pageBreak(),
    p("4. 방문 점검 (Visit Checks)", { style: "Heading1" }),
    G("No 또는 N/A를 선택한 경우 의견란에 사유와 필요한 조치를 기재한다."),
    table([
      [{ c: "항목 Item", shade: S }, { c: "결과 Result", shade: S }, { c: "의견 Comment", shade: S }],
      ["4.1 지난 방문 미결 사항이 증빙으로 해결되었다.", { c: [p(YNA("prev-actions"))] }, ""],
      ["4.2 기관에서 시행 중인 Protocol 판본과 시행일을 확인했다.", { c: [p(YNA("protocol-version"))] }, ""],
      ["4.3 등록 대상자의 적격성을 확인했다.", { c: [p(YNA("eligibility"))] }, ""],
      ["4.4 원자료와 eCRF를 대조했다 (5. SDV 상세).", { c: [p(YNA("sdv"))] }, ""],
      [{ c: [p("4.5 Protocol Deviation이 확인되었다."), ...(v21 ? [G("위반 발견 시 Protocol Deviation Log(T_CR_003_03_02)를 작성하여 본 보고서에 첨부한다.")] : [])] }, { c: [p(choices([["Yes", false], ["No", true]], "deviation"))] }, ""],
      ["4.6 시험 절차를 수행한 연구진의 위임(Delegation Log)이 PI 서명으로 완료되었다.", { c: [p(YNA("delegation"))] }, ""],
      ["4.7 미해결 EDC Query를 확인했다.", { c: [p(YNA("queries"))] }, ""],
      ["4.8 시험약 수불 및 보관을 확인했다.", { c: [p(YNA("ip"))] }, ""],
      ["4.9 SAE/SUSAR 보고 증빙을 확인했다.", { c: [p(YNA("safety", 2))] }, ""],
      ["4.10 ISF 필수문서가 최신이다.", { c: [p(YNA("isf"))] }, ""]
    ], { widths: [4838, 2300, 2500] }),
    p("5. SDV 상세 (Source Data Verification)", { style: "Heading1" }),
    G("후속 조치가 필요한 경우(Follow-up = Yes) 6. Follow-up Action List에 기재한다."),
    table([
      [{ c: "대상자 Subject", shade: S }, { c: "검토 방문 Visits reviewed", shade: S }, { c: "발견사항 Findings", shade: S }, { c: "해결 Resolved", shade: S }, { c: "Follow-up", shade: S }],
      ["", "", "", "", ""], ["", "", "", "", ""], ["", "", "", "", ""]
    ], { widths: [1500, 1900, 3638, 1300, 1300] }),
    p("6. Follow-up Action List", { style: "Heading1" }),
    table([
      [{ c: "No.", shade: S }, { c: "조치 사항 Action", shade: S }, { c: "담당 Responsible", shade: S }, { c: "완료 예정일 Due", shade: S }, { c: "상태 Status", shade: S }],
      ["1", "예시: ISF 서명 누락 보완", "CRC", "2035-05-30", "Open"], ["2", "", "", "", ""], ["3", "", "", "", ""], ["4", "", "", "", ""]
    ], { widths: [700, 4338, 1700, 1600, 1300] }),
    p("7. 기타 의견 (Other Comments)", { style: "Heading1" }), table([[{ c: [p(""), p(""), p("")] }]], { widths: [9638] }),
    p("8. 서명 (Signatures)", { style: "Heading1" }),
    table([
      [{ c: "", shade: S }, { c: "성명 Name", shade: S }, { c: "서명 Signature", shade: S }, { c: "일자 Date", shade: S }],
      [label("작성 CRA", "Prepared by"), "", "", ""], [label("검토·승인 PM", "Reviewed and approved by"), "", "", ""],
      [label("Sponsor 검토", "Sponsor review (if required)"), { c: [p(choices([["Required", false], ["Not required", false]], "sponsor-review"))], span: 3 }]
    ], { widths: [2600, 2400, 2400, 2238] })
  ];
}

export const TEMPLATES = [
  { file: "T_CR_003_03_01_Monitoring_Visit_Report_V2.1.docx", blocks: mvr("2.1"),
    meta: { title: "Regular Monitoring Visit Report", subject: "T_CR_003_03_01 V2.1", header: "Halden Clinical Research · Regular Monitoring Visit Report", footer: "T_CR_003_03_01 · V2.1 · Internal – not for site distribution" } },
  { file: "T_CR_003_03_01_Monitoring_Visit_Report_V2.0.docx", blocks: mvr("2.0"),
    meta: { title: "Regular Monitoring Visit Report", subject: "T_CR_003_03_01 V2.0", header: "Halden Clinical Research · Regular Monitoring Visit Report", footer: "T_CR_003_03_01 · V2.0 · Internal – not for site distribution" } },
  { file: "T_CR_003_03_04_Monitoring_Follow-up_Letter_V2.1.docx",
    meta: { title: "Regular Monitoring Visit Follow-up Letter", subject: "T_CR_003_03_04 V2.1", header: "Halden Clinical Research · Follow-up Letter", footer: "T_CR_003_03_04 · V2.1" },
    blocks: [p("Halden Clinical Research (가상 회사)", { size: 9, color: "666666" }), p("정기 모니터링 방문 후속 서신", { style: "Title" }),
      table([["수신 To", "[시험책임자 성명] 교수님 / [기관명]"], ["임상시험 번호", ""], ["방문일", ""]], { widths: [2400, 7238] }),
      p("안녕하십니까. [방문일]에 실시한 정기 모니터링 방문에 협조해 주셔서 감사드립니다. 방문 중 확인된 사항과 요청 사항을 아래와 같이 알려드립니다. (예시 문구)"),
      table([[{ c: "No.", shade: S }, { c: "요청 사항", shade: S }, { c: "담당", shade: S }, { c: "완료 예정일", shade: S }], ["1", "", "", ""], ["2", "", "", ""]], { widths: [700, 5138, 1900, 1900] }),
      p("CRA: ____________  일자: ________")] },
  { file: "T_007_06_02_CAPA_V2.1.docx",
    meta: { title: "Corrective and Preventive Actions", subject: "T_007_06_02 V2.1", header: "Halden Clinical Research · Corrective and Preventive Actions", footer: "T_007_06_02 · V2.1" },
    blocks: [p("Corrective and Preventive Actions (CAPA)", { style: "Title" }),
      table([["관련 이슈/Finding", ""], ["등급 (Critical / Major / Minor / 권고)", ""], ["근본 원인", ""], ["시정 조치", ""], ["예방 조치", ""], ["담당 / 예정일 / 완료일", ""], ["효과 확인", ""], ["승인 (CRM)", ""]], { widths: [3400, 6238] })] }
];
