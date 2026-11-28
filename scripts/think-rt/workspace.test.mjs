import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import { start } from "./harness.mjs";
import { modeVars, violations } from "../lib/mode-vars.mjs";

const token = "local-workspace-fixture";
const mode = { workspace: true, model: "openai/gpt-6-luna", byokAlias: "default", experimentId: "rt", capUsd: 0.30 };
const names = ["harbor-startup-memo.pdf", "harbor-startup-handover.docx", "harbor-readiness-register.xlsx"];
const brief = "HBR-014 still needs backup access validation and written release (harbor-startup-handover.docx, Site HBR-014).";
const quote = "System access validation remains open for the backup coordinator; the systems administrator will confirm by 2035-05-23.";
const followup = "Turn the unresolved items in your previous brief into an editable follow-up tracker.";
const workbook = {
  sheets: [{ name: "Follow-up", columns: [{ header: "Site", width: 15 }, { header: "Follow-up action", width: 44 }, { header: "Evidence", width: 12 }],
    rows: [["HBR-014", "Validate backup coordinator access", "E1"]] }],
  evidence: [{ source: "source-02.txt", quote }]
};
const use = (name, args, extra) => ({ kind: "tool", name, args, ...extra });

async function studio(t) {
  const h = await start({ ...modeVars("think", mode), MIRA_STUDIO_TOKEN: token, AI_GATEWAY_ID: "gw-rt" });
  t.after(() => h.stop());
  const request = (path, method = "GET", body, auth = true) => {
    const raw = Buffer.isBuffer(body);
    const payload = raw || body === undefined ? body : JSON.stringify(body);
    return h.worker.fetch(`http://t/api/studio${path}`, { method, headers: {
      ...(auth ? { authorization: `Bearer ${token}` } : {}),
      ...(payload === undefined ? {} : { "content-length": String(Buffer.byteLength(payload)) }),
      ...(raw ? {} : { "content-type": "application/json" })
    }, body: payload });
  };
  const json = async (path, method, body, code = 200) => {
    const r = await request(path, method, body);
    const value = await r.json();
    assert.equal(r.status, code, JSON.stringify(value));
    return value;
  };
  const create = (title = "SIM-HARBOR") => json("/cases", "POST", { title }, 201);
  const add = async (path, name, bytes) => {
    const { ackId } = await json(`${path}/ack`, "POST");
    return json(`${path}/files?name=${encodeURIComponent(name)}&ack=${ackId}`, "PUT", bytes, 201);
  };
  const attach = async (path, representation, code = 201) => {
    const { ackId } = await json(`${path}/ack`, "POST");
    return json(`${path}/representations?ack=${ackId}`, "PUT", representation, code);
  };
  const source = (name) => readFile(new URL(`../../evals/clinical-workspace/${name}`, import.meta.url));
  const register = async (path, name) => {
    const bytes = await source(name);
    const rep = JSON.parse(await source(`${name}.reading.json`));
    await add(path, name, bytes);
    assert.equal(rep.originalSha256, createHash("sha256").update(bytes).digest("hex"));
    if (name === names[0]) await attach(path, { ...rep, originalSha256: "a".repeat(64) }, 404);
    const prepared = await attach(path, rep);
    assert.equal(prepared.access, "prepared");
    assert.equal(prepared.sha256, rep.originalSha256);
    assert.equal(prepared.representation.sha256, createHash("sha256").update(rep.text).digest("hex"));
    return { bytes, rep };
  };
  const submit = (path, text, key = crypto.randomUUID(), code = 202) => json(`${path}/ask`, "POST", { task: "workspace", text, key }, code);
  const history = (path) => json(`${path}/ask/history`).then((data) => data.turns);
  const finish = (path, run) => h.until(async () => {
    const found = (await history(path)).find((r) => r.runId === run.thinkRunId && r.state !== "in_progress");
    return found || null;
  });
  return { h, request, json, create, add, attach, register, submit, history, finish };
}

test("private Studio preserves case context, original sources and a settled workbook across two pinned SDK turns", async (t) => {
  const { h, request, json, create, add, attach, register, submit, history, finish } = await studio(t);
  assert.deepEqual(violations("think", await json("/status"), mode), []);
  for (const asset of ["/", "/studio.js", "/studio.css"]) assert.equal((await h.worker.fetch(`http://t${asset}`)).status, 200);
  const { id } = await create();
  const other = `/cases/${(await create("Another synthetic study")).id}`;
  const path = `/cases/${id}`;
  for (const name of names) {
    const { bytes, rep } = await register(path, name);
    const original = await request(`${path}/files?name=${name}`);
    assert.equal(original.status, 200);
    assert.equal(original.headers.get("x-mira-sha256"), rep.originalSha256);
    assert.deepEqual(Buffer.from(await original.arrayBuffer()), bytes);
    assert.equal((await request(`${other}/files?name=${name}`)).status, 404);
    assert.equal((await request(`${path}/files?name=${name}`, "GET", undefined, false)).status, 401);
    if (name === names[0]) await attach(path, rep, 409);
  }
  const firstRequest = "Prepare a source-linked site-readiness brief as of 2035-05-21.";
  await h.script([use("ls", { path: "." }), use("activate_skill", { name: "site-readiness" }),
    ...names.map((_, i) => use("read", { path: `source-0${i+1}.txt` })), { kind: "text", text: brief }]);
  const first = await submit(path, firstRequest);
  const firstTurn = await finish(path, first);
  assert.equal(firstTurn.state, "answered", JSON.stringify(firstTurn));
  assert.equal(firstTurn.request, firstRequest);
  assert.equal(firstTurn.reply, brief);
  assert.deepEqual(firstTurn.sources.filter((s) => s.consulted).map((s) => s.name), names);
  assert.ok(firstTurn.activity.some((event) => event.tool === "activate_skill" && event.detail === "site-readiness" && event.ok));
  const firstCalls = await h.calls();
  await add(path, "later-note.txt", Buffer.from("A late synthetic source for the follow-up snapshot."));
  await h.script([use("read", { path: "source-02.txt" }), use("buildWorkbook", workbook), { kind: "text", text: "The editable follow-up tracker is ready." }]);
  const second = await submit(path, followup, "fixed-second-request");
  const secondTurn = await finish(path, second);
  assert.equal(secondTurn.state, "answered", JSON.stringify(secondTurn));
  assert.match(secondTurn.reply, /tracker is ready/);
  const reloaded = await history(path);
  assert.deepEqual(reloaded, [firstTurn, secondTurn]);
  assert.deepEqual(reloaded[1].sources.map((s) => s.name), [...names, "later-note.txt"]);
  assert.equal((await history(other)).length, 0);
  assert.equal((await request(`${path}/ask/history`, "GET", undefined, false)).status, 401);
  const wire = (await h.calls()).slice(firstCalls.length);
  assert.equal(wire.length, 3);
  assert.ok(wire[0].inputs.body.input.some((item) => item.role === "assistant" && JSON.stringify(item).includes(brief)));
  assert.ok(wire[0].inputs.body.input.some((item) => item.role === "user" && JSON.stringify(item).includes(followup)));
  assert.ok((await h.calls()).every(({ inputs }) => inputs.body.model === "gpt-6-luna" && inputs.body.max_output_tokens === 3072 &&
    !inputs.body.tools.some(({ name }) => ["write", "startUtility", "exec", "buildTimelineWorkbook"].includes(name))));
  for (const ledger of [await h.ledger(id), await h.ledger("experiment-rt")]) {
    const runs = ledger.runs.filter((r) => r.role === "think");
    assert.deepEqual(runs.map((r) => r.runId), [first.thinkRunId, second.thinkRunId]);
    assert.ok(runs.every((r) => r.settled && !r.uncertain && !r.unreconciled && r.reservedUsd === 0.10 && r.spentUsd > 0));
  }
  const route = (base) => `${base}/runs/${second.thinkRunId}/artifacts/workbook.xlsx`;
  const downloaded = await request(route(path));
  assert.equal(downloaded.status, 200);
  const bytes = Buffer.from(await downloaded.arrayBuffer());
  assert.equal(createHash("sha256").update(bytes).digest("hex"), downloaded.headers.get("x-mira-sha256"));
  const contents = Object.values(unzipSync(bytes)).map(strFromU8).join("\n");
  for (const value of ["Follow-up", "Sources", names[1], quote]) assert.ok(contents.includes(value), value);
  assert.ok(!JSON.stringify(wire.at(-1)).includes(downloaded.headers.get("x-mira-sha256")));
  assert.equal((await request(route(other))).status, 404);
  assert.equal((await request(route(path), "GET", undefined, false)).status, 401);
  await h.agent(id, "testResetAcks", second.thinkRunId);
  assert.equal((await request(route(path))).status, 404);
  assert.equal((await submit(path, followup, "fixed-second-request")).thinkRunId, second.thinkRunId);
  assert.match((await submit(other, "Third request", "third", 403)).reason, /request_limit/);
  assert.equal((await h.calls()).length, firstCalls.length + 3);
});

test("a pre-dispatch continuation refusal leaves the completed workbook available after paired settlement", async (t) => {
  const { h, request, create, add, register, submit, finish } = await studio(t);
  const { id } = await create();
  const path = `/cases/${id}`;
  await add(path, "case-note.txt", Buffer.from("Synthetic test case"));
  await register(path, names[1]);
  await h.script([use("read", { path: "source-02.txt" }), use("buildWorkbook", workbook, { commentary: "x".repeat(65000) })]);
  const run = await submit(path, "Create a tracker for the outstanding access action.");
  const turn = await finish(path, run);
  assert.equal(turn.state, "partial_completion", JSON.stringify({ ...turn, reply: turn.reply?.slice(0, 150) }));
  assert.equal((await h.calls()).length, 2);
  assert.ok(turn.artifact?.partial);
  for (const ledger of [await h.ledger(id), await h.ledger("experiment-rt")]) {
    assert.ok(ledger.runs.some((r) => r.runId === run.thinkRunId && r.settled && !r.uncertain && !r.unreconciled));
  }
  assert.equal((await request(`${path}/runs/${run.thinkRunId}/artifacts/workbook.xlsx`)).status, 200);
});
