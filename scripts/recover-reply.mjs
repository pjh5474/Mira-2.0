// Recover the complete settled reply of one earlier Think run through the authenticated Studio route. No model call, no write to Mira.
// Requires a deployment that contains GET /api/studio/cases/:case/ask/:run/reply. The route works while Think is disabled (echo).
// usage: node scripts/recover-reply.mjs <baseUrl> <caseId> <thinkRunId> <outDir> <archivedHistory.json>
// The Studio token is read from runs/.studio-token (git-ignored) and is never printed.
//
// Integrity rules:
// - Every identity, digest, length and preview check runs before anything is written.
// - The complete reply must extend the archived preview: it starts with it, and is longer when the preview was cut at 4,000 characters.
// - Evidence is written to private temporary files, then published by exclusive hard links. The text is linked first and acts as the
//   lock; the metadata file is linked last and is the only completion marker. A text file without metadata is an incomplete recovery.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, linkSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";

const PREVIEW_CHARS = 4000;
const fail = (message) => { console.error(`recover-reply: ${message}`); process.exit(1); };

const [base, caseId, runId, outDir, historyFile] = process.argv.slice(2);
if (!base || !/^case-[0-9a-f-]{36}$/.test(caseId ?? "") || !/^think-[0-9a-f-]{36}$/.test(runId ?? "") || !outDir || !historyFile) {
  console.error("usage: node scripts/recover-reply.mjs <baseUrl> <caseId> <thinkRunId> <outDir> <archivedHistory.json>");
  process.exit(2);
}
const textFile = `${outDir}/${runId}-full-reply.md`, metaFile = `${outDir}/${runId}-full-reply.json`;
if (existsSync(metaFile)) fail("a completed recovery already exists; preserved evidence is not overwritten");
if (existsSync(textFile)) fail(`an incomplete earlier recovery exists (${textFile} without metadata); inspect and remove it manually`);

// The archived preview this recovery must extend.
let archived;
try {
  archived = JSON.parse(readFileSync(historyFile, "utf8")).turns?.find((entry) => entry.runId === runId);
} catch (error) { fail(`archived history is unreadable: ${error.message}`); }
if (!archived || typeof archived.reply !== "string" || !archived.reply || typeof archived.submissionId !== "string") {
  fail("the archived history has no preview and submission for this run");
}

const token = readFileSync("runs/.studio-token", "utf8").trim();
let response, body;
try {
  response = await fetch(`${base}/api/studio/cases/${caseId}/ask/${runId}/reply`, { headers: { authorization: `Bearer ${token}` } });
  body = await response.text();
} catch (error) { fail(`recovery request failed: ${error.message}`); }
if (!response.ok) fail(`recovery route returned HTTP ${response.status}: ${body.slice(0, 200)}`);
let reply;
try { reply = JSON.parse(body); } catch { fail("recovery route returned invalid JSON"); }

const text = reply?.text;
const checks = {
  shape: typeof text === "string" && typeof reply.sha256 === "string" && /^[0-9a-f]{64}$/.test(reply.sha256) && Number.isSafeInteger(reply.chars) &&
    typeof reply.messageId === "string" && reply.messageId.length > 0,
  runId: reply?.runId === runId,
  submissionId: reply?.submissionId === archived.submissionId,
  outcome: reply?.outcome === "answered",
  sha256: typeof text === "string" && createHash("sha256").update(text, "utf8").digest("hex") === reply.sha256,
  chars: typeof text === "string" && reply.chars === text.length,
  previewPrefix: typeof text === "string" && text.startsWith(archived.reply),
  // A preview cut at the limit means the archived reply was truncated; the recovered text must be longer than it.
  extendsPreview: typeof text === "string" && (archived.reply.length >= PREVIEW_CHARS ? text.length > archived.reply.length : text.length === archived.reply.length)
};
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
if (failed.length) fail(`validation failed before writing: ${failed.join(", ")}`);

const meta = JSON.stringify({ recoveredAt: new Date().toISOString(), base, caseId, runId: reply.runId, submissionId: reply.submissionId,
  messageId: reply.messageId, outcome: reply.outcome, chars: reply.chars, sha256: reply.sha256, archivedPreviewChars: archived.reply.length,
  textFile: textFile.split(/[\\/]/).pop(), checks, complete: true }, null, 2) + "\n";
const nonce = `${process.pid}-${randomUUID()}`;
const tmpText = `${textFile}.${nonce}.partial`, tmpMeta = `${metaFile}.${nonce}.partial`;
let linkedText = false, writeError = null;
try {
  writeFileSync(tmpText, text, { flag: "wx" });
  writeFileSync(tmpMeta, meta, { flag: "wx" });
  if (createHash("sha256").update(readFileSync(tmpText, "utf8"), "utf8").digest("hex") !== reply.sha256) throw new Error("written text does not match its digest");
  linkSync(tmpText, textFile); // exclusive: fails with EEXIST if another recovery got there first
  linkedText = true;
  linkSync(tmpMeta, metaFile); // the completion marker
} catch (error) {
  writeError = error;
  // Only remove what this process published; never touch another process's files.
  if (linkedText) { try { unlinkSync(textFile); } catch { /* left for manual inspection; no metadata marks it complete */ } }
} finally {
  for (const file of [tmpText, tmpMeta]) { try { unlinkSync(file); } catch { /* already removed */ } }
}
if (writeError) fail(writeError.code === "EEXIST" ? "another recovery already published this run; nothing was overwritten" : `writing evidence failed: ${writeError.message}`);
console.log(JSON.stringify({ runId: reply.runId, chars: reply.chars, sha256: reply.sha256, checks }));
