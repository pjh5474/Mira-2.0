// ADR-84 (Slice 4): the joined, read-only procedural specialist with the REAL ProjectAgent, the REAL Think child (runAgentTool) in
// workerd, a scripted model (FakeAI), the test organization stand-in and a scripted Reader reading. The scripts stand in for both
// models' choices; these tests verify binding, metering, read admission, limits, audit and result provenance. They are not evidence of
// specialist reasoning quality. No network, no model, no deployment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { start } from "./harness.mjs";
import { modeVars } from "../lib/mode-vars.mjs";

const mode = { workspace: true, model: "openai/gpt-6-luna", byokAlias: "default", experimentId: "rt", capUsd: 0.30 };
const tenant = { orgId: "o-1", projectId: "p-1", userId: "u-1", conversationId: "c-1", inputPrefix: "org/o-1/d/" };
const pdf = Buffer.from("%PDF-1.4 synthetic deviation SOP, not a real document").toString("base64");
const SOP = { versionId: "v-00000000-0000-4000-8000-000000000006", name: "sop-qa-04-deviations.pdf", title: "Protocol deviation SOP", domain: "company", base64: pdf };
const OTHER = { versionId: "v-00000000-0000-4000-8000-000000000007", name: "pmp-syn-101.pdf", title: "Project management plan", domain: "company", base64: pdf };
const NOTES = { versionId: "v-00000000-0000-4000-8000-000000000001", name: "visit-2-notes-site-01.md", title: "Visit 2 notes, site 01",
  text: "Visit 2 on 2026-11-18 at site 01. Finding 1: subject 0105 signed ICF version 2 after version 3 was approved." };
const CLOCK = "Section 6.2: an important deviation is reported to the sponsor within 5 working days after the CRA confirms it.";
const STUDIO = "local-specialist-fixture";
const BASE = { ...modeVars("think", mode), AI_GATEWAY_ID: "gw-rt", MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_STUDIO_TOKEN: STUDIO };
const use = (name, args) => ({ kind: "tool", name, args });
const text = (t) => ({ kind: "text", text: t });
const QUESTION = "Which reporting clock applies to the consent deviation at site 01, and from which event?";

/** F6: the specialist is effective only under the trusted company-test identity (wrangler.jsonc env.company-test). */
const TEST_IDENTITY = { MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST" };
async function conversation(t, vars = { ...BASE, ...TEST_IDENTITY, MIRA_THINK_SPECIALIST_ENABLED: "true" }) {
  const h = await start(vars);
  t.after(() => h.stop());
  const id = `case-${crypto.randomUUID()}`;
  await h.post(`/t/org-case/${id}`, { tenant });
  await h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: null, catalog: [NOTES, SOP, OTHER] }] });
  await h.agent(id, "testProductReading", SOP.name, 2, "Page 2", CLOCK);
  let n = 0;
  const turn = async (message, steps) => {
    const before = (await h.calls()).length;
    await h.script(steps);
    const a = await h.agent(id, "ask", message, `k${++n}`, "workspace");
    assert.equal(a.accepted, true, JSON.stringify(a));
    const r = await h.until(async () => { const x = await h.agent(id, "workspaceRequest", `k${n}`); return x && x.state !== "in_progress" && !x.settling ? x : null; });
    const calls = (await h.calls()).slice(before);
    const outputs = (i) => calls[i].inputs.body.input.filter((x) => x.type === "function_call_output").map((x) => x.output);
    return { runId: a.thinkRunId, key: `k${n}`, request: r, calls, outputs, tools: (i) => (calls[i].inputs.body.tools ?? []).map((x) => x.name) };
  };
  const status = async () => (await h.worker.fetch("http://t/api/studio/status", { headers: { authorization: `Bearer ${STUDIO}` } })).json();
  return { h, id, turn, status, org: () => h.post(`/t/org/o-1?m=calls`, { args: [] }) };
}

test("F2: a revocation during the turn stops the specialist's inference before the provider, and the parent's next step as well", async (t) => {
  const c = await conversation(t);
  // Dispatch checks: 1 = openDocument step, 2 = consultProcedure step, 3 = the child's first request (refused from here on).
  await c.h.post(`/t/org/o-1?m=configure`, { args: [{ refuseDispatchFrom: 3 }] });
  const r = await c.turn("Prepare the deviation notice for site 01.", [
    use("openDocument", { versionId: SOP.versionId }),
    use("consultProcedure", { question: QUESTION, documentIds: ["document-01"] }),
    text("F2-CHILD-MUST-NOT-BE-SENT"), text("F2-PARENT-MUST-NOT-BE-SENT")]);
  assert.equal(r.calls.length, 2, "only the parent steps authorized before the revocation reached the provider");
  assert.notEqual(r.request.state, "answered");
  const grant = await c.h.agent(c.id, "testSpecialist", r.runId);
  assert.equal(grant.state, "closed");
  assert.notEqual(grant.outcome, "completed");
  assert.equal(JSON.parse(grant.reads).length, 0, "the child read nothing");
  const record = await c.h.agent(c.id, "requestRecord", r.runId);
  assert.deepEqual(record.calls.map((call) => call.state), ["usage", "usage"], "no dispatch row for any refused request");
  assert.equal(record.cost_known, 1);
  const checks = (await c.org()).filter((x) => x.call === "dispatchAccess").length;
  assert.ok(checks >= 3, "the child's request was checked live");
});

test("ADR-84: one joined consultation reads a granted original through the parent's Reader and metering, and returns a bounded finding with exact versions and locations", async (t) => {
  const c = await conversation(t);
  const r = await c.turn("Prepare the deviation notice for site 01.", [
    use("openDocument", { versionId: SOP.versionId }),
    use("consultProcedure", { question: QUESTION, documentIds: ["document-01"] }),
    use("readProcedure", { source: "document-01", page: 2 }),
    text("SPEC-FINDING: ORIGINAL [ev-0001] \"reported to the sponsor within 5 working days after the CRA confirms it\". INTERPRETATION: the clock starts at CRA confirmation. UNRESOLVED: confirmation date; the PM decides on notification."),
    use("buildWorkbook", { sheets: [{ name: "Deadlines", columns: [{ header: "Requirement" }, { header: "Evidence" }], rows: [["Sponsor report within 5 working days of CRA confirmation", { evidence: [1] }]] }],
      evidence: [{ source: "ev-0001", quote: "reported to the sponsor within 5 working days after the CRA confirms it" }] }),
    text("MAIN-ANSWER")]);
  assert.equal(r.request.state, "answered", JSON.stringify(r.request));
  assert.match(r.outputs(1)[0], /document-01/, "the SOP was opened as an original");
  assert.equal(r.calls.length, 6);
  assert.ok(r.tools(0).includes("consultProcedure") && !r.tools(0).includes("readProcedure"));
  assert.deepEqual(r.tools(2), ["readProcedure"], "the child's requests name only its read tool");
  assert.deepEqual(r.tools(3), ["readProcedure"]);
  const childInput = JSON.stringify(r.calls[2].inputs.body.input);
  assert.ok(childInput.includes(QUESTION) && childInput.includes("document-01") && childInput.includes("procedural specialist"));
  assert.ok(!childInput.includes("MIRA-") && !childInput.includes("Prepare the deviation notice"), "the child sees the question, not the conversation");
  assert.match(JSON.stringify(r.calls[3].inputs.body.input), /Section 6\.2: an important deviation/, "the child received the Reader text");

  const record = await c.h.agent(c.id, "requestRecord", r.runId);
  assert.deepEqual(record.calls.map((call) => call.state), Array(6).fill("usage"), "parent and child calls are metered on one booked request");
  assert.equal(record.cost_known, 1);
  const grant = await c.h.agent(c.id, "testSpecialist", r.runId);
  assert.equal(grant.state, "closed");
  assert.equal(grant.outcome, "completed");
  assert.equal(grant.calls, 2);
  assert.equal(grant.child_run_id, `specialist-${r.runId}`);
  const reads = JSON.parse(grant.reads);
  assert.deepEqual(reads.map((x) => [x.name, x.versionId, x.location, x.ordinal, x.evidenceReference]), [[SOP.name, SOP.versionId, "Page 2", 1, "ev-0001"]]);
  assert.match(JSON.stringify(r.calls[3].inputs.body.input), /ev-0001/, "the child receives the evidence reference to cite");
  for (const call of r.calls) assert.ok(!JSON.stringify(call.inputs).includes(grant.grant_id), "the grant never reaches a provider request");

  const result = JSON.parse(r.outputs(4).at(-1));
  assert.equal(result.status, "completed");
  assert.match(result.finding, /^SPEC-FINDING: ORIGINAL \[ev-0001\]/);
  assert.deepEqual(result.evidence, [{ evidenceReference: "ev-0001", name: SOP.name, versionId: SOP.versionId, sha256: reads[0].sha256, location: "Page 2",
    excerpt: CLOCK, excerptTruncated: false }], "the finding carries its original excerpt at an exact version and location");
  assert.match(result.note, /interpretation, not verified evidence/);
  // G4: the specialist's reading is a conversation-unique reference of its own, recorded as the specialist's on the parent's Reader record.
  const evidence = await c.h.agent(c.id, "evidence", "ev-0001");
  assert.deepEqual([evidence.origin, evidence.runId, evidence.versionId, evidence.location], ["specialist", r.runId, SOP.versionId, "Page 2"]);
  // Main Think quotes and cites the specialist's reading like its own; the workbook's quote check verifies it against the reading text.
  const built = JSON.parse(r.outputs(5).at(-1));
  assert.ok(!built.error && !/not occur|outside this request/.test(JSON.stringify(built)), JSON.stringify(built));
  assert.ok(r.request.activity.some((event) => event.tool === "buildWorkbook" && event.ok), JSON.stringify(r.request.activity));
  const audit = (await c.org()).filter((x) => x.call === "record" && x.action === "conversation.specialist_consulted");
  assert.equal(audit.length, 1);
  assert.deepEqual(audit[0].detail.reads, [{ versionId: SOP.versionId, sha256: reads[0].sha256, location: "Page 2" }]);
  assert.equal(audit[0].detail.childRunId, `specialist-${r.runId}`);
  const visible = JSON.stringify([await c.h.agent(c.id, "workspaceRequest", r.key), await c.h.agent(c.id, "workspaceHistory")]);
  assert.ok(!visible.includes(grant.grant_id), "no binding material in the Product views");

  // Late, forged and mismatched callbacks after the consultation closed.
  for (const kind of ["fetch", "read"]) {
    assert.match((await c.h.agent(c.id, "testSpecialistCallback", kind, grant.grant_id, grant.child_run_id)).refused, /consultation closed/);
    assert.match((await c.h.agent(c.id, "testSpecialistCallback", kind, crypto.randomUUID(), grant.child_run_id)).refused, /unknown consultation/);
    assert.match((await c.h.agent(c.id, "testSpecialistCallback", kind, grant.grant_id, "specialist-other")).refused, /identity mismatch/);
  }
  assert.equal((await c.h.agent(c.id, "requestRecord", r.runId)).calls.length, 6, "a refused callback dispatches nothing");
});

test("ADR-84: the child cannot read outside its grant or beyond its read and call ceilings, and one consultation per message", async (t) => {
  const c = await conversation(t);
  const r = await c.turn("Check the procedure.", [
    use("openDocument", { versionId: SOP.versionId }),
    use("openDocument", { versionId: OTHER.versionId }),
    use("consultProcedure", { question: QUESTION, documentIds: ["document-01"] }),
    use("readProcedure", { source: "document-01", page: 2 }),
    use("readProcedure", { source: "document-01", page: 2 }),
    use("readProcedure", { source: "document-01", page: 2 }),
    use("consultProcedure", { question: "Again?", documentIds: ["document-01"] }),
    text("MAIN-ANSWER")]);
  assert.equal(r.request.state, "answered", JSON.stringify(r.request));
  assert.equal(r.calls.length, 8, "three parent calls, the child's three-call ceiling, then the parent continues");
  const grant = await c.h.agent(c.id, "testSpecialist", r.runId);
  assert.equal(grant.calls, 3);
  assert.equal(JSON.parse(grant.reads).length, 2, "the third selection is refused by the two-read ceiling");
  assert.equal(await c.h.agent(c.id, "testReaderCalls"), 2, "the refused selection never reached the Reader");
  const result = JSON.parse(r.outputs(6).at(-1));
  assert.equal(result.status, "incomplete", "the child hit its call ceiling without a final answer");
  assert.equal(result.evidence.length, 2);
  assert.deepEqual(result.evidence.map((x) => x.evidenceReference), ["ev-0001", "ev-0002"]);
  assert.match(r.outputs(7).at(-1), /consultation_used/);
  assert.deepEqual((await c.h.agent(c.id, "requestRecord", r.runId)).calls.map((x) => x.state), Array(8).fill("usage"));

  const next = await c.turn("Check the other plan.", [
    use("consultProcedure", { question: QUESTION, documentIds: ["document-01"] }),
    use("readProcedure", { source: "document-02", page: 2 }),
    text("SPEC: the PMP was not readable in this consultation."),
    text("MAIN-2")]);
  assert.equal(next.request.state, "answered", JSON.stringify(next.request));
  assert.match(JSON.stringify(next.calls[2].inputs.body.input), /document is outside this consultation/, "a version the parent did not grant is refused");
  const second = JSON.parse(next.outputs(3).at(-1));
  assert.equal(second.status, "completed");
  assert.deepEqual(second.evidence, [], "no reading, no evidence");
  assert.equal(await c.h.agent(c.id, "testReaderCalls"), 2);
});

test("F6: the specialist switch alone admits nothing outside company-test (TEST) and Production (company-dev), and status reports the effective state", async (t) => {
  for (const identity of [{}, { MIRA_ENV: "mira-dev" }, { MIRA_ENV: "company-test" }, { MIRA_ENV: "personal", MIRA_ENV_INDICATOR: "TEST" }]) {
    const c = await conversation(t, { ...BASE, ...identity, MIRA_THINK_SPECIALIST_ENABLED: "true" });
    const r = await c.turn("Which clock applies?", [text("ok")]);
    assert.ok(!r.tools(0).includes("consultProcedure"), `not offered with ${JSON.stringify(identity)}`);
    const status = await c.status();
    assert.equal(status.thinkSpecialistEnabled, false, "effective: off");
    assert.equal(status.thinkSpecialistConfigured, true, "the switch itself is reported separately");
    await c.h.stop();
  }
  const on = await conversation(t);
  assert.equal((await on.status()).thinkSpecialistEnabled, true);
  assert.ok((await on.turn("Which clock applies?", [text("ok")])).tools(0).includes("consultProcedure"));
});

test("ADR-84: a closed grant ends the consultation, the parent request stays bounded, and the specialist is offered only when enabled", async (t) => {
  const off = await conversation(t, BASE);
  const plain = await off.turn("Simple question.", [text("ok")]);
  assert.ok(!plain.tools(0).includes("consultProcedure"), "not offered unless MIRA_THINK_SPECIALIST_ENABLED");
  const on = await conversation(t);
  const simple = await on.turn("Fully specified simple question.", [text("ok")]);
  assert.equal(simple.calls.length, 1, "a simple turn completes without the child");
  assert.equal(await on.h.agent(on.id, "testSpecialist", simple.runId), null);
  const unopened = await on.turn("Ask about an unopened document.", [use("consultProcedure", { question: QUESTION, documentIds: ["document-05"] }), text("ok")]);
  assert.match(unopened.outputs(1)[0], /document_not_open/, "the specialist cannot widen the scope");
  assert.equal(unopened.calls.length, 2);
});

test("ADR-84: cancelling the parent while the child's read is in flight ends the consultation, closes the grant and dispatches nothing more", async (t) => {
  const c = await conversation(t);
  await c.h.agent(c.id, "testReadDelay", 3000);
  await c.h.script([use("openDocument", { versionId: SOP.versionId }), use("consultProcedure", { question: QUESTION, documentIds: ["document-01"] }),
    use("readProcedure", { source: "document-01", page: 2 }), text("never sent"), text("never sent either")]);
  const a = await c.h.agent(c.id, "ask", "Prepare the notice.", "kc", "workspace");
  assert.equal(a.accepted, true);
  await c.h.until(async () => (await c.h.agent(c.id, "requestRecord", a.thinkRunId))?.documentReads.length === 1 || null);
  await c.h.agent(c.id, "cancelSubmission", a.thinkRunId.replace(/^think-/, ""));
  await c.h.until(async () => (await c.h.ledger(c.id)).runs.find((run) => run.runId === a.thinkRunId && run.settled) || null);
  await new Promise((resolve) => setTimeout(resolve, 3500));
  const record = await c.h.agent(c.id, "requestRecord", a.thinkRunId);
  assert.equal(record.outcome, "aborted");
  assert.equal(record.calls.length, 3, "two parent calls and the child's first; nothing after cancellation");
  assert.equal(record.cost_known, 1);
  const grant = await c.h.agent(c.id, "testSpecialist", a.thinkRunId);
  assert.equal(grant.state, "closed");
  assert.match((await c.h.agent(c.id, "testSpecialistCallback", "fetch", grant.grant_id, grant.child_run_id)).refused, /closed/);
  assert.equal((await c.h.calls()).length, 3);
});

test("F3: cancelling the parent while the child's provider request is in flight aborts that request and closes the grant", async (t) => {
  const c = await conversation(t);
  await c.h.script([use("openDocument", { versionId: SOP.versionId }), use("consultProcedure", { question: QUESTION, documentIds: ["document-01"] }),
    { kind: "hold" }, text("never sent"), text("never sent either")]);
  const a = await c.h.agent(c.id, "ask", "Prepare the notice.", "kf3", "workspace");
  assert.equal(a.accepted, true);
  await c.h.until(async () => (await c.h.calls()).length === 3 || null);
  const t0 = Date.now();
  await c.h.agent(c.id, "cancelSubmission", a.thinkRunId.replace(/^think-/, ""));
  await c.h.until(async () => (await c.h.ledger(c.id)).runs.find((run) => run.runId === a.thinkRunId && run.settled) || null);
  assert.ok(Date.now() - t0 < 20_000, "the cancellation ends the turn promptly");
  await c.h.sleep(1500);
  assert.equal((await c.h.calls()).length, 3, "nothing is dispatched after the cancellation");
  const record = await c.h.agent(c.id, "requestRecord", a.thinkRunId);
  assert.deepEqual(record.calls.slice(0, 2).map((call) => call.state), ["usage", "usage"]);
  assert.equal(record.calls[2].state, "error", "the held child request was rejected by the abort; no terminal usage");
  assert.equal(record.cost_known, 0, "conservative unknown spend");
  const grant = await c.h.agent(c.id, "testSpecialist", a.thinkRunId);
  assert.equal(grant.state, "closed");
  assert.match((await c.h.agent(c.id, "testSpecialistCallback", "fetch", grant.grant_id, grant.child_run_id)).refused, /closed/);
});

test("F3: a child provider request still in flight at the absolute deadline is aborted, and no later call is dispatched", async (t) => {
  const c = await conversation(t);
  await c.h.agent(c.id, "testDeadlineNextStep", 4000);
  await c.h.script([use("openDocument", { versionId: SOP.versionId }), use("consultProcedure", { question: QUESTION, documentIds: ["document-01"] }),
    { kind: "hold" }, text("never sent"), text("never sent either")]);
  const t0 = Date.now();
  const a = await c.h.agent(c.id, "ask", "Prepare the notice.", "kf3d", "workspace");
  assert.equal(a.accepted, true);
  await c.h.until(async () => { const r = await c.h.agent(c.id, "workspaceRequest", "kf3d"); return r && r.elapsedMs !== null && !r.settling ? r : null; });
  await c.h.until(async () => (await c.h.ledger(c.id)).runs.find((run) => run.runId === a.thinkRunId && run.settled) || null);
  assert.ok(Date.now() - t0 < 25_000, "the absolute deadline ended the held child request");
  await c.h.sleep(1500);
  assert.equal((await c.h.calls()).length, 3, "nothing after the expired child request");
  const record = await c.h.agent(c.id, "requestRecord", a.thinkRunId);
  assert.equal(record.calls[2].state, "error", "the held child request was rejected at the deadline");
  assert.equal(record.cost_known, 0);
  assert.equal((await c.h.agent(c.id, "testSpecialist", a.thinkRunId)).state, "closed");
});

test("ADR-84: a child call without terminal usage stays unknown on the parent request and blocks further inference", async (t) => {
  const c = await conversation(t);
  await c.h.script([use("openDocument", { versionId: SOP.versionId }), use("consultProcedure", { question: QUESTION, documentIds: ["document-01"] }),
    { kind: "text", text: "SPEC without usage", usage: null }, text("must not be dispatched")]);
  const a = await c.h.agent(c.id, "ask", "Prepare the notice.", "ku", "workspace");
  assert.equal(a.accepted, true);
  const r = await c.h.until(async () => { const x = await c.h.agent(c.id, "workspaceRequest", "ku"); return x && x.state !== "in_progress" && !x.settling ? x : null; });
  assert.notEqual(r.state, "answered");
  const record = await c.h.agent(c.id, "requestRecord", a.thinkRunId);
  assert.deepEqual(record.calls.map((call) => call.state), ["usage", "usage", "nousage"], "the child's unknown usage is recorded on the parent request");
  assert.equal(record.cost_known, 0, "it stays unknown until operator reconciliation");
  assert.equal((await c.h.calls()).length, 3, "no further call, from the parent or the child");
});
