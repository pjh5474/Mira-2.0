// Local tests for scripts/recover-reply.mjs (no deploy, no network beyond 127.0.0.1, no model). npm run test:recover-reply
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./recover-reply.mjs", import.meta.url));
const caseId = "case-6d3845dd-a1ba-489f-b80f-7d8bd4962bb3", runId = "think-bae21a72-ea2e-44cc-9b75-98c9dfe22d1a";
const submissionId = "bae21a72-ea2e-44cc-9b75-98c9dfe22d1a";
const full = "Synthetic recovered brief line.\n".repeat(200) + "Final sentence.";
const preview = full.slice(0, 4000);
const sha = (text) => createHash("sha256").update(text, "utf8").digest("hex");
const valid = (text = full) => ({ runId, submissionId, messageId: "msg-1", outcome: "answered", chars: text.length, previewChars: 4000, sha256: sha(text), text });

async function serve(t, respond, delayMs = 0) {
  const server = createServer((req, res) => setTimeout(() => {
    const ok = req.headers.authorization === "Bearer local-token" && req.url === `/api/studio/cases/${caseId}/ask/${runId}/reply`;
    const [status, body] = ok ? respond() : [404, "{}"];
    res.writeHead(status, { "content-type": "application/json" }).end(typeof body === "string" ? body : JSON.stringify(body));
  }, delayMs));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

function workspace() {
  const dir = mkdtempSync(join(tmpdir(), "recover-reply-"));
  mkdirSync(join(dir, "runs", "out"), { recursive: true });
  writeFileSync(join(dir, "runs", ".studio-token"), "local-token\n");
  writeFileSync(join(dir, "runs", "history.json"), JSON.stringify({ turns: [{ runId, submissionId, state: "answered", reply: preview }] }));
  return dir;
}

const run = (dir, base) => new Promise((resolve) => {
  const child = spawn(process.execPath, [script, base, caseId, runId, "runs/out", "runs/history.json"], { cwd: dir });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.on("close", (code) => resolve({ code, stderr }));
});
const files = (dir) => readdirSync(join(dir, "runs", "out")).sort();
const names = [`${runId}-full-reply.json`, `${runId}-full-reply.md`];

test("a valid complete reply is written with its metadata marker", async (t) => {
  const dir = workspace();
  const result = await run(dir, await serve(t, () => [200, valid()]));
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(files(dir), names);
  assert.equal(readFileSync(join(dir, "runs", "out", names[1]), "utf8"), full);
  const meta = JSON.parse(readFileSync(join(dir, "runs", "out", names[0]), "utf8"));
  assert.equal(meta.complete, true);
  assert.equal(meta.sha256, sha(full));
  assert.ok(Object.values(meta.checks).every(Boolean));
});

for (const [label, respond, reason] of [
  ["a digest that does not match the text", () => [200, { ...valid(), sha256: "0".repeat(64) }], /sha256/],
  ["a different run identity", () => [200, { ...valid(), runId: "think-00000000-0000-4000-8000-000000000000" }], /runId/],
  ["a different submission identity", () => [200, { ...valid(), submissionId: "other" }], /submissionId/],
  ["an aborted outcome", () => [200, { ...valid(), outcome: "aborted" }], /outcome/],
  ["a wrong length", () => [200, { ...valid(), chars: 12 }], /chars/],
  ["text that does not extend the archived preview", () => [200, valid("Different text.".repeat(400))], /previewPrefix/],
  ["a reply truncated at the preview", () => [200, valid(preview)], /extendsPreview/],
  ["a reply shorter than the preview", () => [200, valid(preview.slice(0, 3000))], /previewPrefix|extendsPreview/],
  ["a malformed body", () => [200, "{not json"], /invalid JSON/],
  ["a missing text field", () => [200, { ...valid(), text: undefined }], /shape/],
  ["an HTTP error", () => [404, { error: "No settled reply" }], /HTTP 404/]
]) test(`${label} is rejected before anything is written`, async (t) => {
  const dir = workspace();
  const result = await run(dir, await serve(t, respond));
  assert.equal(result.code, 1);
  assert.match(result.stderr, reason);
  assert.deepEqual(files(dir), [], "no evidence file, not even a partial one");
});

test("concurrent recoveries publish exactly one consistent result and never overwrite", async (t) => {
  const dir = workspace();
  const base = await serve(t, () => [200, valid()], 300);
  const results = await Promise.all(Array.from({ length: 4 }, () => run(dir, base)));
  assert.equal(results.filter((r) => r.code === 0).length, 1, JSON.stringify(results));
  for (const r of results.filter((r) => r.code !== 0)) assert.match(r.stderr, /already/);
  assert.deepEqual(files(dir), names, "no partial or duplicate files remain");
  const meta = JSON.parse(readFileSync(join(dir, "runs", "out", names[0]), "utf8"));
  assert.equal(sha(readFileSync(join(dir, "runs", "out", names[1]), "utf8")), meta.sha256);
});

test("an incomplete earlier recovery is reported, not mistaken for success or overwritten", async (t) => {
  const dir = workspace();
  writeFileSync(join(dir, "runs", "out", names[1]), "partial text from an interrupted run");
  const result = await run(dir, await serve(t, () => [200, valid()]));
  assert.equal(result.code, 1);
  assert.match(result.stderr, /incomplete earlier recovery/);
  assert.deepEqual(files(dir), [names[1]]);
  assert.equal(readFileSync(join(dir, "runs", "out", names[1]), "utf8"), "partial text from an interrupted run");
});

test("a completed recovery is never overwritten", async (t) => {
  const dir = workspace();
  const base = await serve(t, () => [200, valid()]);
  assert.equal((await run(dir, base)).code, 0);
  const before = readFileSync(join(dir, "runs", "out", names[0]), "utf8");
  const again = await run(dir, base);
  assert.equal(again.code, 1);
  assert.match(again.stderr, /already exists/);
  assert.equal(readFileSync(join(dir, "runs", "out", names[0]), "utf8"), before);
});
