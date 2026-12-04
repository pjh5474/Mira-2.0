// Task A comparison operator helper (read-only). usage: node runs/taska-status.mjs <outFile> — saves /api/studio/status and prints the checked fields.
import { readFileSync, writeFileSync } from "node:fs";
const B = "https://mira-dev.warwarsn.workers.dev";
const st = readFileSync("runs/.studio-token", "utf8").trim();
const out = process.argv[2];
const r = await fetch(B + "/api/studio/status", { headers: { authorization: "Bearer " + st } });
const text = await r.text();
if (out) writeFileSync(out, text);
const s = JSON.parse(text), p = s.thinkWorkspaceProfile ?? {};
console.log(JSON.stringify({
  version: s.version, runtime: s.runtime, paidExecution: s.paidExecution, think: s.thinkEnabled, model: s.thinkModel, route: s.thinkRoute,
  experiment: s.thinkExperiment, requestUsd: s.thinkRequestUsd, thinkCaseUsd: s.thinkBudgetUsd, caseBudget: s.budget,
  workspace: s.thinkWorkspaceEnabled, reader: s.thinkOriginalsEnabled, proposals: s.thinkDocumentProductionEnabled,
  writerModel: s.writerModel, maxTurns: s.maxTurns, toolProfile: s.toolProfile,
  profile: { name: p.name, maxSteps: p.maxSteps, maxOriginalReads: p.maxOriginalReads, maxOutputTokens: p.maxOutputTokens, maxInputTokensPerCall: p.maxInputTokensPerCall,
    durationMs: p.durationMs, reasoningEffort: p.reasoningEffort, maxRetries: p.maxRetries, requestUsd: p.requestUsd, tools: p.activeTools }
}, null, 1));
