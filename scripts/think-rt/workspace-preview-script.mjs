const tool = (name, args) => ({ kind: "tool", name, args });
const text = (reply) => ({ kind: "text", text: `Scripted preview: ${reply}` });
const preview = (action) => ({ kind: "preview", action });
const catalog = tool("read", { path: "sources.txt" });

export const dalFixtures = {
  pdf: { name: "dal-release-memo.pdf", sha256: "0f3d34213f586d9e321ccecf2bf5e05b9b781cdcfe3e7eaf353221544f601f85", selection: { page: 1 } },
  docx: { name: "dal-handover.docx", sha256: "c3896c30fb7487d4c13db9caceae3c5548a7fe3764b6f5e40272ceeaad1d7324", selection: { table: 1 } },
  xlsx: { name: "dal-register.xlsx", sha256: "6ed0341994dae6804fa22352477312ca3143ee57bd6645c71cc1a5a3b158e209", selection: { sheet: "개시대장", range: "A2:G2" } }
};

export const originalPreviewSteps = [
  catalog, tool("activate_skill", { name: "docx-original" }), preview("pdf"), preview("docx"), preview("xlsx"), preview("brief"),
  catalog, preview("xlsx"), preview("workbook"), preview("tracker")
];

function parseJson(value) {
  try { return JSON.parse(value); } catch { return null; }
}

// The preview emits one Responses tool call per step. Follow the actual catalog and receipts of this turn.
export function resolvePreviewStep(action, input = []) {
  const results = input.flatMap((item, i) => {
    const result = input[i + 1];
    return item.type === "function_call" && result?.type === "function_call_output" && item.call_id === result.call_id
      ? [{ name: item.name, output: result.output }] : [];
  });
  if (action === "skill-draft") {
    const draft = parseJson(results.findLast((result) => result.name === "proposeSkill")?.output);
    return text(draft?.revisionId ? "I drafted a case Skill about separating receipt from requirement fulfillment and checking nearby context. Review the revision in the Skills panel."
      : "No Skill draft was saved. Select the Skill drafting option before submitting feedback.");
  }
  if (action === "skill-followup") {
    const activation = results.findLast((result) => result.name === "activate_skill")?.output;
    const reading = results.findLast((result) => result.name === "read")?.output;
    if (!activation?.includes("Record receipt separately from the substantive decision.")) return text("The approved Skill could not be activated. Check the case review panel.");
    if (!reading?.includes("Held means supporting confirmation is outstanding.")) return text("The synthetic decision note or its legend could not be read.");
    return text("The response was received. The legend says ‘Held’ means that supporting confirmation remains outstanding (decision-note.txt). Receipt closes the request for a reply. The underlying requirement remains open.");
  }
  if (Object.hasOwn(dalFixtures, action)) {
    const fixture = dalFixtures[action];
    const reading = results.findLast((result) => result.name === "read")?.output;
    const files = parseJson(reading?.replace(/^\d+\t/gm, ""))?.sources;
    const source = files?.find(({ name, sha256, documentId }) => name === fixture.name && sha256 === fixture.sha256 && documentId);
    return tool("readDocument", { source: source?.documentId ?? "document-00", ...fixture.selection });
  }
  if (action === "tracker") {
    const staged = parseJson(results.findLast((result) => result.name === "buildWorkbook")?.output)?.staged === true;
    return text(staged ? "Workbook generated. Studio displays its verified download status." : "Workbook generation failed. No workbook was staged.");
  }
  const reads = results.filter((result) => result.name === "readDocument").map((result) => parseJson(result.output));
  const receipt = (fixture) => reads.find((result) => result?.name === fixture.name && result.evidenceReference);
  if (action === "brief") {
    if (!Object.values(dalFixtures).every(receipt)) return text("The three SIM-DAL originals could not all be read. Check the uploaded fixtures and tool activity.");
    return text("DAL-021 requires written sponsor release (dal-release-memo.pdf, p. 1). 교육기록 미확인 (dal-handover.docx, Body table 1; dal-register.xlsx, 개시대장!A2:G2).");
  }
  const evidence = receipt(dalFixtures.xlsx);
  if (!evidence) return text("The register read failed. No workbook was generated.");
  return tool("buildWorkbook", {
    sheets: [{ name: "개시 추적", columns: [{ header: "할 일" }, { header: "목표일" }, { header: "근거" }],
      rows: [["교육기록 확인", { date: "2036-06-17" }, { evidence: [1] }]] }],
    evidence: [{ source: evidence.evidenceReference, quote: "B2 [text]: 교육기록 미확인" }]
  });
}
export const previewSkill = {
  name: "user-decision-follow-up",
  description: "Use when checking whether a response closes a follow-up and satisfies its underlying requirement.",
  body: "## Review a decision receipt\n\nRecord receipt separately from the substantive decision. Confirm which requirement the decision addresses. If the selected excerpt is ambiguous, check nearby authorized evidence such as a status heading or a legend before handing the question to the reviewer.",
  revise: false
};

export const skillPreviewSteps = [
  tool("activate_skill", { name: "clinical-core" }), tool("proposeSkill", previewSkill), preview("skill-draft"),
  tool("activate_skill", { name: previewSkill.name }), tool("read", { path: "source-01.txt" }), preview("skill-followup")
];
