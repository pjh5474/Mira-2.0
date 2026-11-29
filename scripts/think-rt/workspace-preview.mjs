// Loopback-only preview of the real Studio, with scripted replies and no provider credentials.
import { modeVars } from "../lib/mode-vars.mjs";
import { start } from "./harness.mjs";
import { originalPreviewSteps, skillPreviewSteps } from "./workspace-preview-script.mjs";

const token = "local-workspace-preview";
const originals = process.argv.includes("--originals");
const authoredSkills = process.argv.includes("--skills");
const h = await start({
  ...modeVars("think", { model: "openai/gpt-6-luna", workspace: true, byokAlias: "default", experimentId: "rt", capUsd: 0.30 }),
  MIRA_STUDIO_TOKEN: token, AI_GATEWAY_ID: "gw-rt", ...(originals ? { MIRA_THINK_ORIGINALS_ENABLED: "true" } : {})
});
try {
  await h.script(authoredSkills ? skillPreviewSteps : originals ? originalPreviewSteps : [
    { kind: "tool", name: "activate_skill", args: { name: "site-readiness" } },
    { kind: "tool", name: "read", args: { path: "sources.txt" } },
    { kind: "tool", name: "read", args: { path: "source-01.txt" } },
    { kind: "text", text: "Scripted preview: The sponsor startup memorandum sets study-level release conditions (harbor-startup-memo.pdf, page 1). Review the case sources for site evidence." },
    { kind: "tool", name: "read", args: { path: "source-01.txt" } },
    { kind: "tool", name: "buildWorkbook", args: {
      sheets: [{ name: "Follow-up", columns: [{ header: "Action", width: 50 }, { header: "Evidence", width: 14 }], rows: [["Confirm written sponsor activation notice", "E1"]] }],
      evidence: [{ source: "source-01.txt", quote: "Site release requires a written sponsor activation notice." }]
    } },
    { kind: "preview", action: "tracker" }
  ]);
  console.log(`Local scripted Studio: http://127.0.0.1:${h.worker.port}/\nLocal preview login: ${token}\n${authoredSkills ? "Agent-authored Skills: fake model, real review and native Skill discovery.\n" : originals ? "SIM-DAL: scripted reader and fake model.\n" : ""}Press Ctrl+C to stop.`);
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { void h.stop(); });
  await h.worker.waitUntilExit();
} finally {
  await h.stop();
}
