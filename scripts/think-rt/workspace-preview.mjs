// Loopback-only preview of the real Studio, with scripted replies and no provider credentials.
import { modeVars } from "../lib/mode-vars.mjs";
import { start } from "./harness.mjs";

const token = "local-workspace-preview";
const originals = process.argv.includes("--originals");
const h = await start({
  ...modeVars("think", { model: "openai/gpt-6-luna", workspace: true, byokAlias: "default", experimentId: "rt", capUsd: 0.30 }),
  MIRA_STUDIO_TOKEN: token, AI_GATEWAY_ID: "gw-rt", ...(originals ? { MIRA_THINK_ORIGINALS_ENABLED: "true" } : {})
});
try {
  await h.script(originals ? [
    { kind: "tool", name: "read", args: { path: "sources.txt" } },
    { kind: "tool", name: "activate_skill", args: { name: "docx-original" } },
    { kind: "tool", name: "readDocument", args: { source: "document-01", page: 1 } },
    { kind: "tool", name: "readDocument", args: { source: "document-02", table: 1 } },
    { kind: "tool", name: "readDocument", args: { source: "document-03", sheet: "개시대장", range: "A2:G2" } },
    { kind: "text", text: "Scripted preview: DAL-021 requires written sponsor release (dal-release-memo.pdf, p. 1). 교육기록 미확인 (dal-handover.docx, Body table 1)." },
    { kind: "tool", name: "readDocument", args: { source: "document-03", sheet: "개시대장", range: "A2:G2" } },
    { kind: "tool", name: "buildWorkbook", args: {
      sheets: [{ name: "개시 추적", columns: [{ header: "할 일" }, { header: "목표일" }, { header: "근거" }],
        rows: [["교육기록 확인", { date: "2036-06-17" }, { evidence: [1] }]] }],
      evidence: [{ source: "source-03-part-01.txt", quote: "B2 [text]: 교육기록 미확인" }]
    } },
    { kind: "text", text: "Scripted preview: The editable tracker is available through Studio." }
  ] : [
    { kind: "tool", name: "activate_skill", args: { name: "site-readiness" } },
    { kind: "tool", name: "read", args: { path: "sources.txt" } },
    { kind: "tool", name: "read", args: { path: "source-01.txt" } },
    { kind: "text", text: "Scripted preview: The sponsor startup memorandum sets study-level release conditions (harbor-startup-memo.pdf, page 1). Review the case sources for site evidence." },
    { kind: "tool", name: "read", args: { path: "source-01.txt" } },
    { kind: "tool", name: "buildWorkbook", args: {
      sheets: [{ name: "Follow-up", columns: [{ header: "Action", width: 50 }, { header: "Evidence", width: 14 }], rows: [["Confirm written sponsor activation notice", "E1"]] }],
      evidence: [{ source: "source-01.txt", quote: "Site release requires a written sponsor activation notice." }]
    } },
    { kind: "text", text: "Scripted preview: The editable workbook is ready to download." }
  ]);
  console.log(`Local scripted Studio: http://127.0.0.1:${h.worker.port}/\nLocal preview login: ${token}\n${originals ? "SIM-DAL: scripted reader and fake model.\n" : ""}Press Ctrl+C to stop.`);
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { void h.stop(); });
  await h.worker.waitUntilExit();
} finally {
  await h.stop();
}
