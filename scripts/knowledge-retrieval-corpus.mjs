// Knowledge retrieval evaluation (offline preparation): writes the two synthetic distractor documents that the reused sim-kestrel set
// lacks: a SUPERSEDED predecessor of the monitoring SOP with different deadlines, and ANOTHER study's project plan with a stricter Sponsor
// clock. Deterministic bytes (no timestamps), so the manifest digests stay stable. Entirely fictional; no real company, study or person.
//   node scripts/knowledge-retrieval-corpus.mjs            writes evals/knowledge-retrieval/corpus/*.docx and prints their digests
import { writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { syntheticDocx } from "./lib/synthetic-docx.mjs";

const out = new URL("../evals/knowledge-retrieval/corpus/", import.meta.url);
mkdirSync(out, { recursive: true });

const docs = {
  "HCR_SOP_002_SMG_03_V2.0_20350224.docx": [
    { title: "HCR-SOP-002-SMG-03 Regular Monitoring Visit · Version 2.0 (SUPERSEDED)" },
    "Halden Clinical Research (가상 회사 · 교육용 합성 문서). 본 문서는 2036-01-15 V2.1 시행으로 대체되었다. 새 업무에 사용하지 않는다.",
    "문서 번호: HCR-SOP-002-SMG-03 · 버전 2.0 · 시행일 2035-02-24 · 적용 범위: CR 과제의 정기 Site Monitoring",
    { h1: "4. 절차 (Procedure)" },
    { h2: "4.3 이슈 및 Protocol Deviation" },
    "CRA는 잠재적 Protocol Deviation을 확인한 경우 PM에게 공유하고 Protocol Deviation Log에 기록한다.",
    "이슈의 등록·등급·상향 보고는 HCR-SOP-002-PMG §4.3.5 Issue Management에 따른다.",
    { h2: "4.4 방문 후 활동" },
    { table: [["활동", "담당", "기한"], ["Monitoring Visit Report 작성", "CRA", "방문일로부터 10 업무일 이내"],
      ["MVR 검토·승인", "PM", "방문일로부터 20 업무일 이내"], ["Follow-up Letter 송부", "CRA", "방문일로부터 20 업무일 이내"]] },
    "업무일은 주말을 제외한다."
  ],
  "KST-118_Project_Management_Plan_v1.1.docx": [
    { title: "KST-118 Project Management Plan (incl. Monitoring Plan) · Version 1.1" },
    "Halden Clinical Research (fictional) for Kestrel Therapeutics (fictional). Synthetic training material.",
    "Protocol KST-118: A Phase 3 study of KT-40 in adults with chronic kidney disease. Project type: CR (drug). PMP version 1.1, Sponsor approved 2036-09-14.",
    { h1: "3. Monitoring" },
    "Routine monitoring visits every 4 weeks. Working days: Monday to Friday excluding company non-working days listed in the company calendar.",
    { h1: "4. Protocol deviations" },
    "The CRA records each potential deviation in the Protocol Deviation Log within 3 working days and informs the PM the same day.",
    "Important protocol deviations are notified by the PM to the Sponsor within 2 working days of CRA awareness.",
    "Institutional IRB reporting follows each site's IRB policy and is the PI's responsibility."
  ]
};

for (const [name, blocks] of Object.entries(docs)) {
  const bytes = syntheticDocx(blocks);
  writeFileSync(new URL(name, out), bytes);
  console.log(`${createHash("sha256").update(bytes).digest("hex")}  ${name}  ${bytes.length} bytes`);
}
