import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { DocumentAgent } from "../src/agents/document-agent.ts";
import { modeVars } from "./lib/mode-vars.mjs";

const caseId = "case-00000000-0000-0000-0000-000000000001";
const runId = "think-00000000-0000-0000-0000-000000000002";
const marker = "00000000-0000-0000-0000-000000000003";
const original = Buffer.from("synthetic original");
const source = { name: "source.pdf", key: `studio/${caseId}/inputs/source.pdf`, size: original.length,
  sha256: createHash("sha256").update(original).digest("hex") };

function reader({ restoredMarker = marker, bytes = original, exitCode = 0, usedAt = Date.now(), holdParserOutput = false } = {}) {
  const storage = new Map(), starts = [], commands = [], writes = [];
  let parserOutput;
  const container = {
    running: false,
    start(options) { starts.push(options); this.running = true; },
    async setInactivityTimeout() {},
    async destroy() { this.running = false; parserOutput?.close(); parserOutput = undefined; },
    async exec(command, options) {
      commands.push({ command, options });
      const output = command.includes("/opt/mira-setup-id") ? restoredMarker + "\n" :
        JSON.stringify({ location: "Page 1", text: "synthetic", limitations: "text layer", truncated: false });
      const stdout = holdParserOutput && command[0] === "timeout" ?
        new ReadableStream({ start(controller) { parserOutput = controller; } }) : new Response(output).body;
      return {
        stdout, stderr: new Response("").body,
        stdin: new WritableStream({ write: (chunk) => writes.push(Buffer.from(chunk)) }),
        exitCode: Promise.resolve(command[0] === "timeout" ? exitCode : 0)
      };
    }
  };
  const ctx = { id: { name: `reader-${runId}` }, container, exports: {}, waitUntil() {}, storage: {
    get: async (key) => storage.get(key), put: async (key, value) => storage.set(key, value)
  } };
  const run = { runId, role: "think", task: "clinical-workspace", settled: false, reservedUsd: 0.10, unreconciled: false };
  const env = {
    ...modeVars("think", { workspace: true, model: "openai/gpt-6-luna", byokAlias: "stub", capUsd: 0.30, experimentId: "test" }),
    MIRA_THINK_ORIGINALS_ENABLED: "true",
    CaseLedger: { getByName: (name) => ({ view: async () => name === caseId ? { files: [source], runs: [run] } : { runs: [run] } }) },
    DocumentAgent: { getByName: () => ({ templateSeed: async () => ({ record: { snapshot: { id: "snapshot" }, usedAt }, marker }) }) },
    MIRA_FILES: { get: async () => ({ size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer }) }
  };
  const request = { caseId, runId, sourceName: source.name, sha256: source.sha256, ordinal: 1, deadlineAt: Date.now() + 30_000,
    input: { source: "document-01", page: 1 } };
  return { agent: new DocumentAgent(ctx, env), request, starts, commands, writes, container };
}

test("reader refuses a stale toolchain snapshot before startup", async () => {
  const { agent, request, starts } = reader({ usedAt: Date.now() - 8 * 86_400_000 });
  await assert.rejects(agent.readOriginal(request), /snapshot is unavailable/);
  assert.equal(starts.length, 0);
});

test("reader checks the restored setup marker before any file write and refuses a restart", async () => {
  const { agent, request, starts, writes, container } = reader({ restoredMarker: "different-marker" });
  await assert.rejects(agent.readOriginal(request), /restored toolchain marker/);
  assert.equal(writes.length, 0);
  assert.equal(container.running, false);
  await assert.rejects(agent.readOriginal({ ...request, ordinal: 2 }), /turn has ended/);
  assert.equal(starts.length, 1);
});

test("one no-egress reader stages an immutable original, reuses it, and stops at turn closure", async () => {
  const { agent, request, starts, commands, writes, container } = reader();
  assert.equal((await agent.readOriginal(request)).text, "synthetic");
  assert.equal((await agent.readOriginal({ ...request, ordinal: 2 })).text, "synthetic");
  assert.equal(starts.length, 1);
  assert.equal(starts[0].enableInternet, false);
  assert.deepEqual(starts[0].containerSnapshot, { id: "snapshot" });
  assert.equal(starts[0].entrypoint.at(-1), String(Math.ceil(request.deadlineAt / 1000)));
  assert.equal(writes.filter((bytes) => bytes.equals(original)).length, 1);
  const installs = commands.filter(({ command }) => command[0] === "install");
  assert.ok(installs.some(({ command, options }) => command.includes("0755") && options.user === "root"));
  const writers = commands.filter(({ options }) => options.stdin === "pipe");
  assert.equal(writers.length, 2);
  assert.ok(writers.every(({ options }) => options.user === "root"));
  assert.ok(commands.some(({ command, options }) => command[0] === "chmod" && command.includes("0444") && options.user === "root"));
  assert.equal(commands.filter(({ command, options }) => command[0] === "timeout" && options.user === "agent").length, 2);
  await agent.stopOriginalReader(runId);
  assert.equal(container.running, false);
  await assert.rejects(agent.readOriginal({ ...request, ordinal: 3 }), /turn has ended/);
});

test("reader refuses original bytes that fail the registered hash", async () => {
  const { agent, request, writes, commands } = reader({ bytes: Buffer.alloc(original.length) });
  await assert.rejects(agent.readOriginal(request), /original integrity/);
  assert.equal(writes.length, 1); // reader code only
  assert.ok(!commands.some(({ command }) => command[0] === "timeout"));
});

test("processing timeout destroys the reader and prevents another container start", async () => {
  const { agent, request, starts, container } = reader({ exitCode: 124 });
  await assert.rejects(agent.readOriginal(request), /processing did not complete/);
  assert.equal(container.running, false);
  await assert.rejects(agent.readOriginal({ ...request, ordinal: 2 }), /turn has ended/);
  assert.equal(starts.length, 1);
});

test("the processing deadline closes the container even if a parser child holds stdout open", { timeout: 1500 }, async () => {
  const { agent, request, container } = reader({ holdParserOutput: true });
  request.deadlineAt = Date.now() + 300;
  const keepAlive = setTimeout(() => {}, 1500);
  try {
    await assert.rejects(agent.readOriginal(request), /processing did not complete/);
    assert.equal(container.running, false);
  } finally {
    clearTimeout(keepAlive);
  }
});
