import type { DocumentReadRequest, Reading } from "../../src/runtime/document-reader";
import { dalFixtures } from "./workspace-preview-script.mjs";

/** Scripted reader results for the loopback test only. They do not exercise the container or Python libraries. */
export function dalReading(request: DocumentReadRequest): Reading {
  if (!Object.values(dalFixtures).some((file) => file.name === request.sourceName && file.sha256 === request.sha256)) {
    throw new Error("the uploaded file is not a scripted SIM-DAL fixture");
  }
  const limitations = "Scripted preview output; no live document parser was invoked.";
  const fixture = (location: string, text: string): Reading => ({ location, text, limitations, truncated: false });
  if (request.sourceName === "dal-release-memo.pdf" && request.input.page === 1) {
    return fixture("Page 1", "Site DAL-021 requires written sponsor release.");
  }
  if (request.sourceName === "dal-handover.docx" && request.input.table === 1) {
    return fixture("Body table 1", "R1C1: 개시 준비 상태 | R1C2: merged with R1C1\nR2C1: 교육 기록 | R2C2: 미확인");
  }
  if (request.sourceName === "dal-register.xlsx" && request.input.sheet === "개시대장" && request.input.range === "A2:G2") {
    return {
      ...fixture("개시대장!A2:G2", "A2 [text]: DAL-021\nB2 [text]: 교육기록 미확인\nC2 [date/time]: 2036-06-17\nF2 [formula]: ==SUM(D2:E2) | stored result: None\nG2 [number]: None"),
      cells: [{ cell: "A2", type: "text", value: "DAL-021" }, { cell: "B2", type: "text", value: "교육기록 미확인" },
        { cell: "C2", type: "date/time", value: "2036-06-17" }, { cell: "F2", type: "formula", value: null, formula: "==SUM(D2:E2)", cached: null },
        { cell: "G2", type: "number", value: null }]
    };
  }
  throw new Error("selection is not in the scripted SIM-DAL preview");
}
