import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { Readable } from "node:stream";
import test from "node:test";
import { DocumentAgent } from "../src/agents/document-agent.ts";
import worker from "../src/index.ts";
import { modeVars } from "./lib/mode-vars.mjs";
import { ORIGINAL_PREFLIGHT_FIXTURES, ORIGINAL_PREFLIGHT_NAME } from "../src/runtime/original-reader-preflight.ts";

const caseId = "case-00000000-0000-0000-0000-000000000001";
const runId = "think-00000000-0000-0000-0000-000000000002";
const approvedImage = `registry.cloudflare.com/${"a".repeat(32)}/mira-reader@sha256:${"b".repeat(64)}`;
const probeHashes = (await Promise.all(["read-original.py", "reader-launch.py", "reader-requirements.txt", "reader-system.txt"]
  .map(async (name) => createHash("sha256").update(await readFile(new URL(`../src/runtime/${name}`, import.meta.url))).digest("hex")))).join("\n");
const isParser = (command) => command[0] === "/usr/bin/timeout";
const original = Buffer.from("synthetic original");
const source = { name: "source.pdf", key: `studio/${caseId}/inputs/source.pdf`, size: original.length,
  sha256: createHash("sha256").update(original).digest("hex") };

function reader({ image = approvedImage, inspectedImage = image, toolchainHashes = probeHashes, bytes = original, exitCode = 0,
  holdParserOutput = false, authorizationGate, preflightFiles, preflightFlags = {}, refuseTeardown = false, stagedDigestMismatch = false, product } = {}) {
  const storage = new Map(), starts = [], commands = [], writes = [];
  let parserOutput;
  const container = {
    running: false,
    images: { reader: image },
    start(options) { starts.push(options); this.running = true; },
    async setInactivityTimeout() {},
    async destroy() { this.running = refuseTeardown; parserOutput?.close(); parserOutput = undefined; },
    async inspect() { return this.running ? { image: inspectedImage } : null; },
    async exec(command, options) {
      commands.push({ command, options });
      const output = command.at(-1) === "--probe" ? toolchainHashes :
        command[0] === "/usr/bin/sha256sum" ? command.slice(2).map((path) =>
          `${stagedDigestMismatch ? "0".repeat(64) : path.split("/").at(-1).split(".")[0]}  ${path}`).join("\n") :
          JSON.stringify({ location: "Page 1", text: "synthetic", limitations: "text layer", truncated: false });
      const stdout = holdParserOutput && isParser(command) ?
        new ReadableStream({ start(controller) { parserOutput = controller; } }) : new Response(output).body;
      return {
        stdout, stderr: new Response("").body,
        stdin: new WritableStream({ write: (chunk) => writes.push(Buffer.from(chunk)) }),
        exitCode: Promise.resolve(isParser(command) ? exitCode : 0),
        async output() { return { stdout: new TextEncoder().encode(output).buffer, exitCode: 0 }; }
      };
    }
  };
  let transaction = Promise.resolve();
  // A controllable gate on one later `reader:closed` lookup: skip that many lookups, then pause the next until the promise resolves.
  let closedGate = null;
  const gateClosedLookup = (skip, promise) => { closedGate = { skip, promise }; };
  const kv = { get: async (key) => {
    if (key === "reader:closed" && closedGate && closedGate.skip-- <= 0) {
      const { promise } = closedGate;
      closedGate = null;
      await promise;
    }
    return structuredClone(storage.get(key));
  }, put: async (key, value) => storage.set(key, structuredClone(value)) };
  const ctx = { id: { name: preflightFiles ? ORIGINAL_PREFLIGHT_NAME : `reader-${runId}`, toString: () => "a".repeat(64) },
    container, exports: {}, waitUntil() {}, storage: { ...kv, transaction(fn) {
      const run = transaction.then(() => fn(kv));
      transaction = run.catch(() => undefined);
      return run;
    } } };
  const run = { runId, role: "think", task: "clinical-workspace", settled: false, reservedUsd: 0.10, unreconciled: false };
  const env = {
    ...modeVars("think", { workspace: true, model: "openai/gpt-6-luna", byokAlias: "stub", capUsd: 0.30, experimentId: "test" }),
    MIRA_THINK_ORIGINALS_ENABLED: "true",
    CaseLedger: { getByName: (name) => ({ view: async () => {
      if (authorizationGate) await authorizationGate;
      return name === caseId ? { files: [source], runs: [run] } : { runs: [run] };
    } }) },
    MIRA_FILES: { get: async () => ({ size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer }) }
  };
  // CV-03: a product case (tenant) whose Product authorization RPC ("reader.check") can be held by the test.
  if (product) {
    const key = `org/o-1/d/d-1/v-1/${source.name}`;
    env.CaseLedger = { getByName: (name) => ({ view: async () => name === caseId
      ? { id: caseId, tenant: { orgId: "o-1", projectId: "p-1", userId: "u-1", conversationId: "c-1", inputPrefix: "org/o-1/d/" }, files: [{ ...source, key }], runs: [run] }
      : { runs: [run] } }) };
    env.MiraOrganization = { getByName: () => ({
      readerAccess: async () => ({ ok: true, versionId: "v-1" }),
      agentAccess: async (...a) => { product.checks.push(a[2]?.purpose); if (product.hold && product.checks.length >= product.holdAt) await product.hold;
        return product.revokeAfterUse && product.uses.length ? { ok: false, reason: "access to a source of this conversation was removed" } : { ok: true }; },
      recordAgentUse: async (...a) => { product.uses.push(a[2]?.kind); if (product.useHold) await product.useHold; return { recorded: 1 }; } }) };
  }
  if (preflightFiles) Object.assign(env, modeVars("echo"), {
    MIRA_ORIGINAL_READER_PREFLIGHT_CASE_ID: caseId, ...preflightFlags,
    CaseLedger: { getByName: (name) => {
      assert.equal(name, caseId);
      return { view: async () => ({ id: caseId, protectedCase: false, files: preflightFiles.map(({ key, name, sha256, size }) => ({ key, name, sha256, size })), runs: [] }) };
    } },
    MIRA_FILES: { get: async (key) => {
      const file = preflightFiles.find((file) => file.key === key);
      return { size: file.bytes.length, arrayBuffer: async () => Uint8Array.from(file.bytes).buffer };
    } }
  });
  const request = { caseId, runId, sourceName: source.name, sha256: source.sha256, ordinal: 1, deadlineAt: Date.now() + 30_000,
    input: { source: "document-01", page: 1 } };
  return { agent: new DocumentAgent(ctx, env), request, starts, commands, writes, container, storage, gateClosedLookup };
}

test("reader refuses absent or unpinned named images before startup", async () => {
  for (const image of [null, approvedImage.split("@")[0] + ":latest"]) {
    const { agent, request, starts } = reader({ image });
    await assert.rejects(agent.readOriginal(request), /reader image is unavailable/);
    assert.equal(starts.length, 0);
  }
});

async function registeredFixtures() {
  return Promise.all(ORIGINAL_PREFLIGHT_FIXTURES.map(async ({ name, sha256 }) => {
    const bytes = await readFile(new URL(`../evals/clinical-originals/${name}`, import.meta.url));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256);
    return { name, sha256, size: bytes.length, key: `studio/${caseId}/inputs/${name}`, bytes };
  }));
}

test("one preflight claim runs the fixed parser selections on the production reader and records termination", async () => {
  const { agent, starts, commands, writes, container } = reader({ preflightFiles: (await registeredFixtures()).reverse() });
  const [record, repeat] = await Promise.all([agent.runOriginalPreflight(), agent.runOriginalPreflight()]);
  assert.equal(record.outcome, "completed");
  assert.match(repeat.error, /already been claimed/);
  assert.equal(starts.length, 1);
  assert.equal(starts[0].enableInternet, false);
  assert.equal(record.maxAllocationSeconds, 121);
  assert.equal(record.stagingVerified, true);
  assert.equal(writes.length, 4);
  assert.equal(record.readerImage, approvedImage);
  assert.equal(record.toolchainVerified, true);
  assert.equal(record.noEgressConfigured, true);
  assert.equal(record.parserPrivilegesVerified, true);
  assert.equal(record.reads.length, 5);
  assert.deepEqual(record.reads.slice(1).map(({ result }) => result.initializationMs), [0, 0, 0, 0]);
  const parser = commands.filter(({ command }) => isParser(command));
  assert.deepEqual(parser.map(({ command }) => command.at(-3)), ["pdf", "pdf", "docx", "docx", "xlsx"]);
  assert.ok(parser.every(({ command }) => command[4] === "/usr/bin/setpriv" && command.includes("--no-new-privs")));
  assert.equal(container.running, false);
  assert.ok(record.stoppedAt <= record.deadlineAt + 1000);
  assert.deepEqual((await agent.originalPreflightStatus()).record, record);
});

test("preflight refuses unarmed, live and unapproved fixture scopes without starting a container", async () => {
  const fixtures = await registeredFixtures();
  for (const preflightFlags of [{ MIRA_ORIGINAL_READER_PREFLIGHT_CASE_ID: undefined }, { MIRA_THINK_ENABLED: "true" }]) {
    const { agent, starts } = reader({ preflightFiles: fixtures, preflightFlags });
    assert.match((await agent.runOriginalPreflight()).error, /disabled/);
    assert.equal(starts.length, 0);
  }
  const { agent, starts } = reader({ preflightFiles: fixtures.map((file, i) => i ? file : { ...file, sha256: "0".repeat(64) }) });
  assert.match((await agent.runOriginalPreflight()).error, /four registered SIM-DAL originals/);
  assert.equal(starts.length, 0);
  assert.equal((await agent.originalPreflightStatus()).record, null);
});

test("preflight records failed hash checks and unconfirmed termination, and consumes the attempt", async () => {
  const preflightFiles = await registeredFixtures();
  preflightFiles[0].bytes = Buffer.alloc(preflightFiles[0].size);
  const { agent, starts, commands } = reader({ preflightFiles, refuseTeardown: true });
  const record = await agent.runOriginalPreflight();
  assert.equal(record.outcome, "failed");
  assert.match(record.error, /original integrity/);
  assert.match(record.error, /teardown could not be confirmed/);
  assert.equal(record.stoppedAt, undefined);
  assert.equal(commands.filter(({ command }) => isParser(command)).length, 0);
  assert.match((await agent.runOriginalPreflight()).error, /already been claimed/);
  assert.equal(starts.length, 1);
});

test("preflight rejects a discrepancy in the staged bytes reported by the container", async () => {
  const { agent, container } = reader({ preflightFiles: await registeredFixtures(), stagedDigestMismatch: true });
  const record = await agent.runOriginalPreflight();
  assert.equal(record.outcome, "failed");
  assert.match(record.error, /staged hashes could not be verified/);
  assert.equal(record.stagingVerified, undefined);
  assert.equal(container.running, false);
});

test("the operator route refuses Studio tokens, requires an armed case, and takes no execution input", async () => {
  const { agent, starts } = reader({ preflightFiles: await registeredFixtures() });
  const env = { ...modeVars("echo"), MIRA_API_TOKEN: "test-admin", MIRA_STUDIO_TOKEN: "test-studio",
    DocumentAgent: { getByName: (name) => { assert.equal(name, ORIGINAL_PREFLIGHT_NAME); return agent; } } };
  const request = (token, method = "POST", body) => worker.fetch(new Request("https://local.test/api/admin/original-reader-preflight", {
    method, headers: token ? { authorization: `Bearer ${token}` } : {}, body
  }), env);
  for (const token of [undefined, env.MIRA_STUDIO_TOKEN]) {
    assert.equal((await request(token)).status, 401);
    assert.equal((await request(token, "GET")).status, 401);
  }
  assert.equal((await request(env.MIRA_API_TOKEN)).status, 403);
  env.MIRA_ORIGINAL_READER_PREFLIGHT_CASE_ID = caseId;
  assert.equal((await request(env.MIRA_API_TOKEN, "POST", "{}")).status, 400);
  assert.equal(starts.length, 0);
  assert.equal((await request(env.MIRA_API_TOKEN)).status, 200);
  assert.equal((await request(env.MIRA_API_TOKEN)).status, 409);
  const status = await request(env.MIRA_API_TOKEN, "GET");
  assert.equal(status.headers.get("cache-control"), "no-store");
  assert.equal((await status.json()).record.outcome, "completed");
  assert.equal(starts.length, 1);
});

test("the diagnostic's HTTP contract counts bytes and preserves the one-shot reservation", async (t) => {
  const files = await registeredFixtures();
  for (const framing of [{}, { "Content-Length": "0" }, { "Transfer-Encoding": "chunked" }]) {
    const { agent, starts } = reader({ preflightFiles: files });
    const env = { ...modeVars("echo"), MIRA_ORIGINAL_READER_PREFLIGHT_CASE_ID: caseId,
      MIRA_API_TOKEN: "test-admin", MIRA_STUDIO_TOKEN: "test-studio",
      DocumentAgent: { getByName: () => agent } };
    const server = createServer(async (req, res) => {
      try {
        const framed = req.headers["content-length"] !== undefined || req.headers["transfer-encoding"] !== undefined;
        const request = new Request(`http://127.0.0.1${req.url}`, {
          method: req.method, headers: req.headers,
          ...(framed ? { body: Readable.toWeb(req), duplex: "half" } : {})
        });
        const result = await worker.fetch(request, env);
        res.writeHead(result.status, { "x-test-body-stream": String(request.body !== null) });
        res.end(await result.text());
      } catch (error) { res.writeHead(500).end(String(error)); }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const send = (token, { method = "POST", headers = framing, payload } = {}) => new Promise((resolve, reject) => {
      const req = httpRequest({ hostname: "127.0.0.1", port: server.address().port,
        path: "/api/admin/original-reader-preflight", method, setDefaultHeaders: false,
        headers: { Host: "127.0.0.1", Connection: "close", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }
      }, (res) => {
        let body = "";
        res.setEncoding("utf8").on("data", (part) => { body += part; });
        res.on("end", () => resolve({ status: res.statusCode, streamed: res.headers["x-test-body-stream"] === "true", body }));
        res.on("error", reject);
      });
      req.on("error", reject);
      req.end(payload);
    });
    assert.equal((await send()).status, 401);
    assert.equal((await send(env.MIRA_STUDIO_TOKEN)).status, 401);
    assert.equal((await send(env.MIRA_API_TOKEN, { headers: { "Content-Length": "1" }, payload: "x" })).status, 400);
    assert.equal(JSON.parse((await send(env.MIRA_API_TOKEN, { method: "GET", headers: {} })).body).record, null);
    assert.equal(starts.length, 0);
    const first = await send(env.MIRA_API_TOKEN);
    assert.equal(first.streamed, Object.keys(framing).length !== 0);
    assert.equal(first.status, 200, first.body);
    assert.equal((await send(env.MIRA_API_TOKEN)).status, 409);
    assert.equal(starts.length, 1);
  }
});

test("reader checks the image and baked hashes before staging and refuses a restart", async () => {
  for (const [options, error] of [[{ inspectedImage: "different" }, /image identity/], [{ toolchainHashes: "different" }, /toolchain hashes/]]) {
    const { agent, request, starts, writes, container } = reader(options);
    await assert.rejects(agent.readOriginal(request), error);
    assert.equal(writes.length, 0);
    assert.equal(container.running, false);
    await assert.rejects(agent.readOriginal({ ...request, ordinal: 2 }), /turn has ended/);
    assert.equal(starts.length, 1);
  }
});

test("one no-egress reader stages an immutable original, reuses it, and stops at turn closure", async () => {
  const { agent, request, starts, commands, writes, container } = reader();
  assert.equal((await agent.readOriginal(request)).text, "synthetic");
  assert.equal((await agent.readOriginal({ ...request, ordinal: 2 })).text, "synthetic");
  assert.equal(starts.length, 1);
  assert.equal(starts[0].enableInternet, false);
  assert.equal(starts[0].image, approvedImage);
  assert.equal(starts[0].containerSnapshot, undefined);
  assert.equal(starts[0].entrypoint.at(-1), String(Math.ceil(request.deadlineAt / 1000)));
  assert.equal(writes.filter((bytes) => bytes.equals(original)).length, 1);
  const writers = commands.filter(({ options }) => options.stdin === "pipe");
  assert.equal(writers.length, 1);
  assert.ok(writers.every(({ options }) => options.user === "root"));
  assert.ok(commands.some(({ command, options }) => command[0] === "chmod" && command.includes("0444") && options.user === "root"));
  const parsers = commands.filter(({ command }) => isParser(command));
  assert.equal(parsers.length, 2);
  for (const { command } of parsers) assert.deepEqual(command.slice(4, 12), [
    "/usr/bin/setpriv", "--reuid=10001", "--regid=10001", "--clear-groups",
    "--inh-caps=-all", "--ambient-caps=-all", "--bounding-set=-all", "--no-new-privs"
  ]);
  await agent.stopOriginalReader(runId);
  assert.equal(container.running, false);
  await assert.rejects(agent.readOriginal({ ...request, ordinal: 3 }), /turn has ended/);
});

test("reader refuses original bytes that fail the registered hash", async () => {
  const { agent, request, writes, commands } = reader({ bytes: Buffer.alloc(original.length) });
  await assert.rejects(agent.readOriginal(request), /original integrity/);
  assert.equal(writes.length, 0);
  assert.ok(!commands.some(({ command }) => isParser(command)));
});

test("the image reader allows twelve selections per booked turn and refuses a thirteenth", async () => {
  const { agent, request, starts, commands } = reader();
  for (let ordinal = 1; ordinal <= 12; ordinal++) await agent.readOriginal({ ...request, ordinal });
  await assert.rejects(agent.readOriginal({ ...request, ordinal: 13 }), /invalid reader limits/);
  assert.equal(starts.length, 1);
  assert.equal(commands.filter(({ command }) => isParser(command)).length, 12);
  await agent.stopOriginalReader(runId);
});

test("processing timeout destroys the reader and prevents another container start", async () => {
  const { agent, request, starts, container } = reader({ exitCode: 124 });
  await assert.rejects(agent.readOriginal(request), /processing did not complete/);
  assert.equal(container.running, false);
  await assert.rejects(agent.readOriginal({ ...request, ordinal: 2 }), /turn has ended/);
  assert.equal(starts.length, 1);
});

test("a failed parser privilege check closes the reader without a restart", async () => {
  const { agent, request, starts, container } = reader({ exitCode: 1 });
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

test("readOriginalForTurn reports refusals confirmed before any side effect as not executed", async () => {
  {
    const { agent, request, starts, commands } = reader();
    await agent.stopOriginalReader(runId);
    assert.deepEqual(await agent.readOriginalForTurn(request), { executed: false, refusal: "reader_closed" });
    assert.equal(starts.length, 0);
    assert.equal(commands.length, 0);
  }
  {
    const { agent, request, starts } = reader();
    assert.deepEqual(await agent.readOriginalForTurn({ ...request, deadlineAt: Date.now() - 1 }), { executed: false, refusal: "deadline" });
    assert.equal(starts.length, 0);
  }
  {
    const { agent, request } = reader();
    await assert.rejects(agent.readOriginalForTurn({ ...request, runId: "think-00000000-0000-0000-0000-000000000009" }), /identity mismatch/);
  }
});

test("readOriginalForTurn refuses a concurrent selection as busy without touching the one in progress", { timeout: 3000 }, async () => {
  const { agent, request, commands } = reader({ holdParserOutput: true });
  request.deadlineAt = Date.now() + 400;
  const keepAlive = setTimeout(() => {}, 3000);
  try {
    const first = agent.readOriginalForTurn(request);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(await agent.readOriginalForTurn({ ...request, ordinal: 2 }), { executed: false, refusal: "reader_busy" });
    const outcome = await first;
    assert.equal(outcome.executed, true);
    assert.match(outcome.error, /processing did not complete/);
    assert.equal(outcome.readerClosed, true, "the overrunning selection stopped the reader");
    assert.equal(commands.filter(({ command }) => isParser(command)).length, 1);
  } finally { clearTimeout(keepAlive); }
});

test("readOriginalForTurn reports an executed parser failure with the reader's own closure state, and success as a reading", async () => {
  {
    const { agent, request } = reader({ exitCode: 1 });
    const outcome = await agent.readOriginalForTurn(request);
    assert.deepEqual([outcome.executed, outcome.readerClosed], [true, true]);
    assert.match(outcome.error, /processing did not complete/);
    assert.deepEqual(await agent.readOriginalForTurn({ ...request, ordinal: 2 }), { executed: false, refusal: "reader_closed" });
  }
  {
    const { agent, request } = reader({ bytes: Buffer.alloc(original.length) });
    const outcome = await agent.readOriginalForTurn(request);
    assert.deepEqual([outcome.executed, outcome.readerClosed], [true, false], "a failure after the reader started stays executed");
    assert.match(outcome.error, /original integrity/);
  }
  {
    const { agent, request } = reader();
    const outcome = await agent.readOriginalForTurn(request);
    assert.equal(outcome.executed, true);
    assert.equal(outcome.reading.text, "synthetic");
    await agent.stopOriginalReader(runId);
  }
});

// Independent verification of 0789880: authorization paused, the reader closed, then authorization completed before the deadline.
// The reader had confirmed closure before any lease, container or parser work, yet reported the selection as executed.
const gate = () => { let open; const promise = new Promise((resolve) => { open = resolve; }); return { promise, open }; };
const untouched = ({ starts, commands, writes, storage }) => {
  assert.equal(starts.length, 0, "no container start");
  assert.equal(commands.length, 0, "no container command or parser");
  assert.equal(writes.length, 0, "nothing staged");
  assert.equal(storage.get("reader:lease"), undefined, "no lease written");
};

test("closure during pending authorization is a refusal: authorization that completes later cannot execute", async () => {
  const pause = gate();
  const r = reader({ authorizationGate: pause.promise });
  const pending = r.agent.readOriginalForTurn(r.request);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await r.agent.stopOriginalReader(runId); // what turn cleanup does on closure or cancellation
  pause.open();
  assert.deepEqual(await pending, { executed: false, refusal: "reader_closed" });
  untouched(r);
});

test("deadline expiry during pending authorization returns a refusal at the deadline and a late completion cannot execute", { timeout: 3000 }, async () => {
  const pause = gate();
  const r = reader({ authorizationGate: pause.promise });
  r.request.deadlineAt = Date.now() + 200;
  const keepAlive = setTimeout(() => {}, 3000);
  try {
    const startedAt = Date.now();
    assert.deepEqual(await r.agent.readOriginalForTurn(r.request), { executed: false, refusal: "deadline" });
    assert.ok(Date.now() - startedAt < 600, "the reader returns at the deadline while authorization is still pending");
    pause.open();
    await new Promise((resolve) => setTimeout(resolve, 50));
    untouched(r);
  } finally { clearTimeout(keepAlive); }
});

test("a refusal by any pre-execution stage is not executed; failures after the boundary stay executed", async () => {
  {
    const r = reader({ image: null });
    const outcome = await r.agent.readOriginalForTurn(r.request);
    assert.deepEqual([outcome.executed, outcome.refusal], [false, "reader_refused"]);
    assert.match(outcome.detail, /reader image is unavailable/);
    untouched(r);
  }
  {
    const r = reader();
    const outcome = await r.agent.readOriginalForTurn({ ...r.request, sha256: "c".repeat(64) });
    assert.deepEqual([outcome.executed, outcome.refusal], [false, "reader_refused"], "an unauthorized source is refused before execution");
    assert.match(outcome.detail, /outside the booked reader scope/);
    untouched(r);
  }
  {
    const r = reader({ inspectedImage: "different" });
    const outcome = await r.agent.readOriginalForTurn(r.request);
    assert.deepEqual([outcome.executed, outcome.readerClosed], [true, true], "a startup failure after the lease write is executed");
    assert.match(outcome.error, /image identity/);
  }
});

// Independent verification of 22e0781: check() tested the deadline before awaiting the reader:closed lookup. A lookup that started in
// time and resolved after the deadline let the selection write or update the lease and return executed: true.
const afterDeadline = async (deadlineAt, open) => { await new Promise((resolve) => setTimeout(resolve, Math.max(0, deadlineAt - Date.now()) + 50)); open(); };

test("new reader: a closure lookup that resolves after the deadline is a deadline refusal and writes no lease", { timeout: 3000 }, async () => {
  const r = reader();
  r.request.deadlineAt = Date.now() + 300;
  const pause = gate();
  r.gateClosedLookup(1, pause.promise); // the second lookup is the last one before the lease write
  const keepAlive = setTimeout(() => {}, 3000);
  try {
    const pending = r.agent.readOriginalForTurn(r.request);
    await afterDeadline(r.request.deadlineAt, pause.open);
    assert.deepEqual(await pending, { executed: false, refusal: "deadline" });
    untouched(r);
  } finally { clearTimeout(keepAlive); }
});

test("reused reader: a closure lookup that resolves after the deadline leaves the lease and ordinal intact", { timeout: 3000 }, async () => {
  const r = reader();
  r.request.deadlineAt = Date.now() + 500;
  const first = await r.agent.readOriginalForTurn(r.request);
  assert.equal(first.reading.text, "synthetic");
  const lease = structuredClone(r.storage.get("reader:lease"));
  assert.equal(lease.ordinal, 1);
  const counts = () => [r.starts.length, r.commands.length, r.writes.length];
  const before = counts();
  const pause = gate();
  r.gateClosedLookup(0, pause.promise); // on a running reader the first lookup is the last one before the lease update
  const keepAlive = setTimeout(() => {}, 3000);
  try {
    const pending = r.agent.readOriginalForTurn({ ...r.request, ordinal: 2 });
    await afterDeadline(r.request.deadlineAt, pause.open);
    assert.deepEqual(await pending, { executed: false, refusal: "deadline" });
    assert.deepEqual(r.storage.get("reader:lease"), lease, "the existing lease and ordinal are unchanged");
    assert.deepEqual(counts(), before, "no additional container start, command, staging or parser call");
  } finally { clearTimeout(keepAlive); }
  await r.agent.stopOriginalReader(runId);
});

// CV-03 (closure verification of 16e88bf): the Product authorization RPC is held across the deadline or across turn closure. A late
// positive reply must not start a container, stage bytes, run the parser, record a read or return a reading.
const productReader = (holdAt) => { const p = gate(); const product = { checks: [], uses: [], hold: p.promise, holdAt }; return { ...reader({ product }), product, open: p.open }; };

test("CV-03: a Product authorization reply that arrives after the deadline cannot cross the execution boundary (new reader)", { timeout: 3000 }, async () => {
  const r = productReader(1); // the first reader.check (before the boundary) is held
  r.request.deadlineAt = Date.now() + 250;
  const keepAlive = setTimeout(() => {}, 3000);
  try {
    const startedAt = Date.now();
    const pending = r.agent.readOriginalForTurn(r.request);
    const outcome = await pending;
    assert.deepEqual(outcome, { executed: false, refusal: "deadline" });
    assert.ok(Date.now() - startedAt < 700, "bounded by the remaining deadline, not by the RPC");
    r.open(); await new Promise((resolve) => setTimeout(resolve, 50));
    untouched(r); assert.deepEqual(r.product.uses, [], "no read recorded");
    assert.deepEqual(r.product.checks, ["reader.check"]);
  } finally { clearTimeout(keepAlive); }
});

test("CV-03: turn closure while the Product authorization RPC is pending: the late reply cannot start the reader", { timeout: 3000 }, async () => {
  const r = productReader(1);
  const pending = r.agent.readOriginalForTurn(r.request);
  await new Promise((resolve) => setTimeout(resolve, 30));
  await r.agent.stopOriginalReader(runId);
  r.open();
  const outcome = await pending;
  assert.equal(outcome.executed, false); assert.equal(outcome.refusal, "reader_closed");
  untouched(r); assert.deepEqual(r.product.uses, []);
});

test("CV-03: an RPC held after the container started (before staging) past the deadline: no bytes staged, no parser, no reading", { timeout: 4000 }, async () => {
  const r = productReader(3); // checks: before boundary, before the lease, after the lease (held) ...
  r.request.deadlineAt = Date.now() + 400;
  const keepAlive = setTimeout(() => {}, 4000);
  try {
    const outcome = await r.agent.readOriginalForTurn(r.request);
    r.open(); await new Promise((resolve) => setTimeout(resolve, 50));
    assert.notEqual(outcome.reading?.text, "synthetic", "a reading was returned after the deadline");
    assert.ok(!r.commands.some((c) => isParser(c.command)), "the parser ran after the deadline");
    assert.equal(r.writes.length, 0, "bytes were staged after the deadline");
    assert.deepEqual(r.product.uses, [], "a read was recorded");
  } finally { clearTimeout(keepAlive); }
});

test("CV-03 adjacent: an authorized product read completes and records the read once", async () => {
  const product = { checks: [], uses: [] };
  const r = reader({ product });
  const outcome = await r.agent.readOriginalForTurn(r.request);
  assert.equal(outcome.reading?.text, "synthetic", JSON.stringify(outcome));
  assert.deepEqual(product.uses, ["read"]); assert.ok(product.checks.length >= 3 && product.checks.every((c) => c === "reader.check"));
});

// N-03 (targeted verification of 369f37d): the post-parser audit RPC (recordAgentUse) is part of the bounded lifecycle. After it,
// authorization, deadline, closure, cancellation and the lease are decided again before a reading is returned.
const auditHeld = (extra = {}) => { const p = gate(); const product = { checks: [], uses: [], useHold: p.promise, ...extra }; return { ...reader({ product }), product, open: p.open }; };

test("N-03: a revocation committed while the audit RPC is pending: no reading is returned", { timeout: 4000 }, async () => {
  const r = auditHeld({ revokeAfterUse: true });
  const pending = r.agent.readOriginalForTurn(r.request);
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.deepEqual(r.product.uses, ["read"], "the audit is pending");
  r.open();
  const outcome = await pending;
  assert.equal(outcome.reading, undefined, "a reading was returned after the revocation");
  assert.match(outcome.error ?? "", /authorization|removed/, JSON.stringify(outcome)); // executed: the parser ran; the reading is withheld
});

test("N-03: the deadline expires while the audit RPC is pending: bounded, no reading", { timeout: 4000 }, async () => {
  const r = auditHeld();
  r.request.deadlineAt = Date.now() + 500;
  const keepAlive = setTimeout(() => {}, 4000);
  try {
    const startedAt = Date.now();
    const outcome = await r.agent.readOriginalForTurn(r.request);
    assert.ok(Date.now() - startedAt < 1200, "bounded by the remaining deadline, not by the audit RPC");
    assert.equal(outcome.reading, undefined); assert.match(outcome.error ?? "", /deadline|turn has ended/, JSON.stringify(outcome)); assert.equal(outcome.readerClosed, true);
    r.open();
  } finally { clearTimeout(keepAlive); }
});

test("N-03: the turn closes while the audit RPC is pending: no reading", { timeout: 4000 }, async () => {
  const r = auditHeld();
  const pending = r.agent.readOriginalForTurn(r.request);
  await new Promise((resolve) => setTimeout(resolve, 150));
  await r.agent.stopOriginalReader(runId);
  r.open();
  const outcome = await pending;
  assert.equal(outcome.reading, undefined); assert.equal(outcome.readerClosed, true, JSON.stringify(outcome));
});
