import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";
import { start } from "./harness.mjs";

const token = "test-timeline-studio";
const approval = "SIM-ORBIT protocol v2.0 approved 2034-04-09.";
const adoption = "Site SIM-K07 implemented protocol v2.0 on 2034-04-23.";
const effective1 = "Study SIM-ORBIT. Protocol version v1.0 was effective on 2034-02-12.";
const effective2 = "Study SIM-ORBIT. Protocol version v2.0 was effective on 2034-04-20.";
const payload = {
  rows: [
    { family: "protocol", version: "v2.0", site: "study", role: "approval", date: "2034-04-09", qualification: "", evidence: { source: "source-01.txt", quote: approval } },
    { family: "protocol", version: "v2.0", site: "SIM-K07", role: "implementation", date: "2034-04-23", qualification: "", evidence: { source: "source-02.txt", quote: adoption } },
    { family: "protocol", version: "v1.0", site: "study", role: "effective", date: "2034-02-12", qualification: "", evidence: { source: "source-03.txt", quote: effective1 } },
    { family: "protocol", version: "v2.0", site: "study", role: "effective", date: "2034-04-20", qualification: "", evidence: { source: "source-04.txt", quote: effective2 } }
  ],
  questions: ["SIM-K08: implementation is not recorded. Confirm with the site activation lead."]
};
const use = (name, args, extra) => ({ kind: "tool", name, args, ...extra });
const answer = { kind: "text", text: "Workbook saved. SIM-K08 remains unresolved." };

test("pinned Think produces, settles and downloads one authorized Timeline workbook", async (t) => {
  const h = await start({
    MIRA_STUDIO_TOKEN: token, MIRA_API_TOKEN: "test-admin", MIRA_THINK_TIMELINE_ENABLED: "true",
    MIRA_THINK_MODEL: "openai/gpt-6-luna", AI_GATEWAY_ID: "gw-rt", MIRA_THINK_BYOK_ALIAS: "default"
  });
  t.after(() => h.stop());
  const studio = (path, { method = "GET", body, raw, auth = true } = {}) => h.worker.fetch(`http://t/api/studio${path}`, {
    method,
    headers: { ...(auth ? { authorization: `Bearer ${token}` } : {}), ...(raw ? { "content-length": String(Buffer.byteLength(body)) } : { "content-type": "application/json" }) },
    body: raw ? body : body === undefined ? undefined : JSON.stringify(body)
  });
  const json = async (path, options, status = 200) => {
    const r = await studio(path, options);
    const body = await r.json();
    assert.equal(r.status, status, JSON.stringify(body));
    return body;
  };
  const create = async (title, files) => {
    const { id } = await json("/cases", { method: "POST", body: { title } }, 201);
    for (const [name, text] of files) {
      const { ackId } = await json(`/cases/${id}/ack`, { method: "POST" });
      const r = await studio(`/cases/${id}/files?name=${name}&ack=${ackId}&role=evidence`, { method: "PUT", raw: true, body: text });
      assert.equal(r.status, 201, await r.text());
    }
    return id;
  };
  const submit = (id) => json(`/cases/${id}/ask`, { method: "POST", body: { text: "Prepare a Document Timeline workbook for SIM-ORBIT.", task: "timeline" } }, 202);
  const finish = (id, started) => h.until(async () => {
    const s = await json(`/cases/${id}/ask/${started.submission.submissionId}`);
    return s.outcome?.state !== "in_progress" && s.outcome ? s : null;
  });
  const route = (id, run) => `/cases/${id}/runs/${run.thinkRunId}/artifacts/document-timeline.xlsx`;
  const names = ["approval.txt", "implementation.md", "protocol-v1.md", "protocol-v2.md"];
  const files = await Promise.all(names.map(async (name) => [name, await readFile(new URL(`../../evals/think-timeline/${name}`, import.meta.url), "utf8")]));
  files[0][1] = files[0][1].replace(/\r?\n/g, "\r\n");
  const id = await create("SIM-ORBIT", files);
  const other = await create("different case", [["private.txt", "OTHER CASE SECRET SENTINEL"]]);
  await h.script([
    use("ls", { path: "." }),
    use("activate_skill", { name: "document-timeline" }),
    use("read_skill_resource", { name: "document-timeline", path: "references/extraction-schema.md" }),
    use("read", { path: "source-01.txt" }),
    use("read", { path: "source-02.txt" }),
    use("read", { path: "source-03.txt" }),
    use("read", { path: "source-04.txt" }),
    use("buildTimelineWorkbook", { questions: payload.questions, rows: payload.rows.map((row, i) => {
      const evidence = i === 0 ? { quote: `Synthetic study SIM-ORBIT\n${approval}`, source: row.evidence.source } : row.evidence;
      return { evidence, ...Object.fromEntries(Object.entries(row).filter(([key]) => key !== "evidence").reverse()) };
    }) }),
    use("buildTimelineWorkbook", { ...payload, rows: [{ ...payload.rows[0], evidence: { ...payload.rows[0].evidence, quote: `Synthetic study SIM-ORBIT\r\n${approval}` } }, ...payload.rows.slice(1)] }),
    answer
  ]);
  const run = await submit(id);
  const done = await finish(id, run);
  assert.equal(done.outcome.state, "answered", JSON.stringify(done));
  const calls = await h.calls();
  assert.equal(calls.length, 10);
  const body = calls.at(-1).inputs.body;
  const estimates = calls.map(({ inputs }) => Math.ceil(JSON.stringify(inputs.body).length / 2));
  const ceilingCost = estimates.reduce((total, estimate) => total + (estimate * 0.125 + 3072 * 0.50) / 1e6, 0);
  assert.ok(Math.max(...estimates) <= 16000 && ceilingCost < 0.03);
  t.diagnostic(`body-estimates=${estimates.join(",")} conservative-serialized-projection-usd=${ceilingCost.toFixed(6)}`);
  const outputs = body.input.filter((item) => item.type === "function_call_output").map((item) => JSON.stringify(item.output));
  const wire = JSON.stringify(outputs);
  assert.ok([approval, adoption, effective1, effective2].every((quote) => outputs.some((o) => o.includes(quote))));
  assert.ok(outputs.some((o) => o.includes("Extraction schema")));
  assert.ok(!wire.includes("OTHER CASE SECRET SENTINEL"));
  assert.ok(calls.every(({ inputs }) => inputs.body.max_output_tokens === 3072 &&
    !inputs.body.tools.some(({ name }) => ["write", "delete", "startUtility", "exec", "publish"].includes(name))));
  for (const ledger of [await h.ledger(id), await h.ledger("experiment-rt")]) {
    const entry = ledger.runs.find((x) => x.runId === run.thinkRunId);
    assert.ok(entry?.settled && !entry.uncertain && !entry.unreconciled && entry.spentUsd > 0);
  }
  const download = await studio(route(id, run));
  assert.equal(download.status, 200, `${await download.clone().text()} ${JSON.stringify(outputs.slice(-2))}`);
  const bytes = Buffer.from(await download.arrayBuffer());
  assert.equal(createHash("sha256").update(bytes).digest("hex"), download.headers.get("x-mira-sha256"));
  assert.equal(outputs.filter((o) => o.includes("document-timeline.xlsx") && o.includes("staged")).length, 2);
  assert.ok(!wire.includes(download.headers.get("x-mira-sha256")), "the model receipt needs no workbook hash");
  const xml = Object.entries(unzipSync(bytes)).filter(([name]) => name.endsWith(".xml")).map(([, data]) => strFromU8(data)).join("\n");
  for (const value of [approval, adoption, effective1, effective2, "Open questions", "SIM-K08", "approval.txt", "Lines 1–2"]) assert.ok(xml.includes(value), value);
  assert.equal((await studio(route(id, run), { auth: false })).status, 401);
  assert.equal((await studio(route(other, run))).status, 404);
  await h.agent(id, "testResetAcks", run.thinkRunId);
  const readOnly = await json(`/cases/${id}`);
  assert.deepEqual(readOnly.runs.find((r) => r.runId === run.thinkRunId)?.artifacts, []);
  assert.equal((await studio(route(id, run))).status, 404);
  await h.agent(id, "flushSettlements");
  assert.equal((await studio(route(id, run))).status, 200);
  const routing = await json(`/cases/${other}/ask`, { method: "POST", body: { text: "Route this request." } }, 403);
  assert.match(routing.reason, /enabled Think profile/);
  if (process.env.MIRA_THINK_FIXTURE_WORKBOOK) await writeFile(process.env.MIRA_THINK_FIXTURE_WORKBOOK, bytes, { flag: "wx" });

  await h.reset();
  await h.agent(other, "testExpireTimelineNextStep");
  const expired = await submit(other);
  assert.equal((await finish(other, expired)).outcome.state, "failed");
  assert.equal((await h.calls()).length, 0);
  await h.until(async () => !(await h.agent(other, "testTimelineStageExists", expired.thinkRunId)));

  await h.reset();
  await h.script([use("ls", { path: "." }, { usage: { p: 229000, c: 0 } })]);
  const over = await submit(other);
  assert.equal((await finish(other, over)).outcome.state, "failed");
  assert.equal((await h.calls()).length, 1);

  await h.reset();
  await h.script([use("write", { path: "source-01.txt", content: "overwrite" })]);
  const denied = await submit(other);
  const deniedResult = await finish(other, denied);
  assert.equal(deniedResult.outcome.state, "failed");
  assert.equal((await h.calls()).length, 1);
  assert.equal((await studio(route(other, denied))).status, 404);

  await h.reset();
  const invalid = { ...payload, rows: [{ ...payload.rows[0], date: "", qualification: "invalid-workbook-argument" }] };
  await h.script([
    use("buildTimelineWorkbook", invalid),
    use("buildTimelineWorkbook", payload, { commentary: "synthetic context ".repeat(4000) }),
    answer
  ]);
  const limited = await submit(id);
  const limitedResult = await finish(id, limited);
  assert.equal(limitedResult.status, "error");
  assert.match(limitedResult.error, /input too large.*limit 32000/);
  assert.equal(limitedResult.outcome.state, "partial_completion");
  const limitedCalls = await h.calls();
  assert.equal(limitedCalls.length, 2, "the refused continuation never reached the provider");
  const record = await h.agent(id, "requestRecord", limited.thinkRunId);
  assert.equal(record.calls.length, 2, "the refused continuation has no durable dispatch row");
  assert.equal(record.continuation_limit, "input");
  const retryInput = limitedCalls[1].inputs.body.input;
  assert.ok(retryInput.some((item) => item.type === "function_call" && item.arguments.includes("invalid-workbook-argument")));
  const validationOutput = retryInput.find((item) => item.type === "function_call_output");
  assert.match(JSON.stringify(validationOutput?.output), /workbook arguments did not match/i);
  assert.doesNotMatch(JSON.stringify(validationOutput.output), /invalid-workbook-argument/);
  for (const ledger of [await h.ledger(id), await h.ledger("experiment-rt")]) {
    const entry = ledger.runs.find((r) => r.runId === limited.thinkRunId);
    assert.ok(entry?.settled && !entry.uncertain && !entry.unreconciled && entry.spentUsd > 0);
    assert.equal(entry.outcome, "error");
  }
  const partialHistory = await json(`/cases/${id}`);
  const partialRun = partialHistory.runs.find((r) => r.runId === limited.thinkRunId);
  assert.equal(partialRun.status, "partial_completion");
  assert.equal(limitedResult.artifact.downloadPath, "/api/studio" + route(id, limited));
  const partialDownload = await studio(route(id, limited));
  assert.equal(partialDownload.status, 200);
  assert.equal(createHash("sha256").update(Buffer.from(await partialDownload.arrayBuffer())).digest("hex"), limitedResult.artifact.sha256);
  assert.equal((await studio(route(id, limited), { auth: false })).status, 401);
  assert.equal((await studio(route(other, limited))).status, 404);
  await h.agent(id, "testResetAcks", limited.thinkRunId);
  assert.equal((await studio(route(id, limited))).status, 404);
  await h.agent(id, "flushSettlements");
  assert.equal((await studio(route(id, limited))).status, 200);

  await h.reset();
  await h.script([
    use("read", { path: "/workspace/other/private.txt" }),
    use("buildTimelineWorkbook", { ...payload, rows: [{ ...payload.rows[0], evidence: { source: "source-99.txt", quote: approval } }] }),
    use("buildTimelineWorkbook", payload),
    { ...answer, usage: null }
  ]);
  const incomplete = await submit(id);
  const incompleteResult = await finish(id, incomplete);
  assert.equal(incompleteResult.outcome.state, "uncertain_usage");
  assert.equal(incompleteResult.artifact, null);
  const failureWire = JSON.stringify(await h.calls());
  assert.match(failureWire, /outside/);
  assert.match(failureWire, /evidence source is outside/);
  assert.match(failureWire, /staged/, "the workbook was staged before the usage-less continuation");
  assert.equal((await studio(route(id, incomplete))).status, 404);
  for (const ledger of [await h.ledger(id), await h.ledger("experiment-rt")]) {
    assert.ok(ledger.runs.find((x) => x.runId === incomplete.thinkRunId)?.unreconciled);
  }

  const blocked = await json(`/cases/${other}/ask`, { method: "POST", body: { task: "timeline", text: "Prepare a new timeline." } }, 403);
  assert.match(blocked.reason, /unreconciled_usage/);
}, { timeout: 180000 });
