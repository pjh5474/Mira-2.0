// Recover the complete settled reply of one earlier Think run through the authenticated Studio route. No model call, no write to Mira.
// Requires a deployment that contains GET /api/studio/cases/:case/ask/:run/reply. The route works while Think is disabled (echo).
// usage: node scripts/recover-reply.mjs <baseUrl> <caseId> <thinkRunId> <outDir> [previewHistory.json]
// The Studio token is read from runs/.studio-token (git-ignored) and is never printed.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const [base, caseId, runId, outDir, historyFile] = process.argv.slice(2);
if (!base || !/^case-[0-9a-f-]{36}$/.test(caseId ?? "") || !/^think-[0-9a-f-]{36}$/.test(runId ?? "") || !outDir) {
  console.error("usage: node scripts/recover-reply.mjs <baseUrl> <caseId> <thinkRunId> <outDir> [previewHistory.json]");
  process.exit(2);
}
const textFile = `${outDir}/${runId}-full-reply.md`, metaFile = `${outDir}/${runId}-full-reply.json`;
if (existsSync(textFile) || existsSync(metaFile)) throw new Error("Recovered reply already exists; preserved evidence is not overwritten");
const token = readFileSync("runs/.studio-token", "utf8").trim();
const response = await fetch(`${base}/api/studio/cases/${caseId}/ask/${runId}/reply`, { headers: { authorization: `Bearer ${token}` } });
const body = await response.text();
if (!response.ok) throw new Error(`Recovery route returned HTTP ${response.status}: ${body.slice(0, 200)}`);
const reply = JSON.parse(body);
const digest = createHash("sha256").update(reply.text, "utf8").digest("hex");
const checks = {
  runId: reply.runId === runId,
  sha256: reply.sha256 === digest,
  chars: reply.chars === reply.text.length
};
if (historyFile) {
  const turns = JSON.parse(readFileSync(historyFile, "utf8")).turns;
  const turn = turns.find((entry) => entry.runId === runId);
  checks.submissionId = !!turn && turn.submissionId === reply.submissionId;
  checks.previewPrefix = !!turn && typeof turn.reply === "string" && reply.text.startsWith(turn.reply);
}
writeFileSync(textFile, reply.text);
writeFileSync(metaFile, JSON.stringify({ recoveredAt: new Date().toISOString(), base, caseId, runId: reply.runId, submissionId: reply.submissionId,
  messageId: reply.messageId, outcome: reply.outcome, chars: reply.chars, sha256: reply.sha256, checks }, null, 2) + "\n");
console.log(JSON.stringify({ runId: reply.runId, chars: reply.chars, sha256: reply.sha256, checks }));
if (Object.values(checks).some((ok) => !ok)) process.exit(1);
