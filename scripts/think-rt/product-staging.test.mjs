// PF-03 / PF-07 (residual closure verification of 369f37d): the REAL ProjectAgent's Product Think staging, in workerd with a fake Workers AI
// binding and a test-only organization stand-in (FakeOrganization in entry.ts). Mixed text and binary sources: only the text sources are
// staged into the workspace, so only they may be recorded as staged; the staging loop re-checks authorization around each source, and a
// revocation during staging stops it with only the sources staged before it recorded. No network, no model, no deployment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { start } from "./harness.mjs";
import { modeVars } from "../lib/mode-vars.mjs";

const mode = { workspace: true, model: "openai/gpt-6-luna", byokAlias: "default", experimentId: "rt", capUsd: 0.30 };
const tenant = { orgId: "o-1", projectId: "p-1", userId: "u-1", conversationId: "c-1", inputPrefix: "org/o-1/d/" };
const docx = Buffer.from("PK\u0003\u0004 synthetic binary template, not readable as text").toString("base64");

// ADR-70: a product turn stages nothing at its start; each source is staged when Mira opens it (openDocument), under an audited
// authorization for that source and the same re-check before its read and before its workspace write.
const V = { a: "v-00000000-0000-4000-8000-0000000000a1", b: "v-00000000-0000-4000-8000-0000000000b1", tpl: "v-00000000-0000-4000-8000-0000000000c1" };
const files = [{ name: "a-visit-note.md", text: "Visit 2026-11-02 completed at site 01.", versionId: V.a }, { name: "b-visit-note.md", text: "Monitor: synthetic monitor.", versionId: V.b },
  { name: "template.docx", base64: docx, role: "template", versionId: V.tpl }];
const use = (name, args) => ({ kind: "tool", name, args });
const outputs = async (h) => (await h.calls()).at(-1).inputs.body.input.filter((i) => i.type === "function_call_output").map((i) => i.output);

async function productTurn(t, refuseFrom, steps) {
  const h = await start({ ...modeVars("think", mode), AI_GATEWAY_ID: "gw-rt" });
  t.after(() => h.stop());
  const id = `case-${crypto.randomUUID()}`;
  await h.post(`/t/org-case/${id}`, { tenant });
  for (const f of files) assert.deepEqual(await h.post(`/t/org-file/${id}`, f), { ok: true });
  await h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: refuseFrom ?? null }] });
  await h.script([...(steps ?? [use("openDocument", { versionId: V.a }), use("openDocument", { versionId: V.b }), use("openDocument", { versionId: V.tpl })]),
    { kind: "text", text: "ok", usage: { p: 400, c: 20 } }]);
  const a = await h.agent(id, "ask", "Summarize the visit.", "k1", "workspace");
  assert.equal(a.accepted, true, JSON.stringify(a));
  const orgCalls = () => h.post(`/t/org/o-1?m=calls`, { args: [] });
  if (refuseFrom === 1) {
    // A turn refused at its start stops there; wait for the refused check, then for anything that would still follow it.
    await h.until(async () => (await orgCalls()).some((c) => c.call === "agentAccess"));
    await h.sleep(2000);
  } else await h.until(async () => { const r = (await h.ledger(id)).runs.filter((x) => x.role === "think"); return r.length > 0 && r.every((x) => x.settled); });
  return { h, id, calls: await orgCalls() };
}

test("PF-07 / ADR-70: only the text sources Mira opened are staged and recorded as staged (never the binary original); nothing at turn start", async (t) => {
  const { h, calls } = await productTurn(t);
  const uses = calls.filter((c) => c.call === "recordAgentUse");
  assert.deepEqual(uses.map((u) => u.keys), [[`org/o-1/d/${V.a}/a-visit-note.md`], [`org/o-1/d/${V.b}/b-visit-note.md`]], JSON.stringify(calls));
  // PF-03: the turn's authorization (no sources staged, so none audited), then per opened text source: its audited authorization and a
  // check before its read and before its workspace write. The template is connected but has no content to stage.
  const access = calls.filter((c) => c.call === "agentAccess");
  assert.equal(access[0].purpose, "think.stage"); assert.equal(access[0].audit, false); assert.equal(access[0].keys, undefined);
  assert.deepEqual(access.filter((c) => c.audit).map((c) => c.keys), [[`org/o-1/d/${V.a}/a-visit-note.md`], [`org/o-1/d/${V.b}/b-visit-note.md`]]);
  assert.equal(access.length, 1 + 3 * 2, JSON.stringify(access));
  // Opening is audited as opening (not inspection): text staged twice; the template is not opened for reading.
  assert.deepEqual(calls.filter((c) => c.call === "record").map((c) => [c.action, c.detail.versionId, c.detail.access]),
    [["conversation.source_opened", V.a, "text_staged"], ["conversation.source_opened", V.b, "text_staged"]]);
  const [a, b, tpl] = (await outputs(h)).map((o) => JSON.parse(o));
  assert.equal(a.path, "source-01.txt"); assert.equal(b.path, "source-02.txt"); assert.equal(tpl.path, undefined); assert.match(tpl.note, /can be given to the Writer/);
  assert.equal(a.connected, "earlier", "a selected source is already connected; opening it connects nothing");
});

test("PF-03 / ADR-70: a revocation while a source is being opened stops that opening; only the sources staged before it are recorded or readable", async (t) => {
  // agentAccess calls: 1 turn, 2-4 open a (audited, before read, before write), 5 open b (audited) -> refused from here.
  const { h, calls } = await productTurn(t, 5, [use("openDocument", { versionId: V.a }), use("openDocument", { versionId: V.b }), use("read", { path: "source-02.txt" })]);
  assert.deepEqual(calls.filter((c) => c.call === "recordAgentUse").map((u) => u.keys), [[`org/o-1/d/${V.a}/a-visit-note.md`]], JSON.stringify(calls));
  const [, b, read] = await outputs(h);
  assert.equal(JSON.parse(b).error, "open_refused", b);
  assert.ok(!read.includes("Monitor: synthetic monitor."), "the refused source reached the workspace");
});

test("PF-03 / ADR-70: a revocation between a source's read and its workspace write stages nothing of it", async (t) => {
  const { h, calls } = await productTurn(t, 4, [use("openDocument", { versionId: V.a }), use("read", { path: "source-01.txt" })]); // 4 = after reading a, before writing it
  assert.equal(calls.filter((c) => c.call === "recordAgentUse").length, 0, JSON.stringify(calls));
  assert.equal(calls.filter((c) => c.call === "record").length, 0, "a refused opening was audited as opened");
  const [, read] = await outputs(h);
  assert.ok(!read.includes("Visit 2026-11-02"), read);
});

test("PF-03: a revocation before the turn starts refuses it before any model call", async (t) => {
  const { h, calls } = await productTurn(t, 1);
  assert.equal(calls.filter((c) => c.call === "recordAgentUse").length, 0);
  assert.equal((await h.calls()).length, 0, "the model was called after the turn was refused");
});

// PF-03 (ADR-66): in a Product conversation Think sees Writer production STATUS only. It cannot read a draft through the Reader or
// receive the brief, notes or reports, and it cannot reuse a raw Writer output as a prior draft.
test("PF-03: Product Think retrieves document production status only and cannot propose raw prior-draft reuse", async (t) => {
  const h = await start({ ...modeVars("think", mode), AI_GATEWAY_ID: "gw-rt", MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true" });
  t.after(() => h.stop());
  const id = `case-${crypto.randomUUID()}`;
  await h.post(`/t/org-case/${id}`, { tenant });
  for (const f of [files[0], files[2]]) assert.deepEqual(await h.post(`/t/org-file/${id}`, f), { ok: true });
  await h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: null }] });
  const brief = { instructions: "Complete the form as a visit confirmation letter for site 01.", output: "visit-letter.docx",
    files: ["a-visit-note.md", "template.docx"], template: "template.docx", previousProposal: null, requiredContent: [],
    requiredContentRationale: "A synthetic letter with no specific required values." };
  const settled = async () => h.until(async () => { const r = (await h.ledger(id)).runs.filter((x) => x.role === "think"); return r.length > 0 && r.every((x) => x.settled); });
  await h.script([use("openDocument", { versionId: V.a }), use("read", { path: "source-01.txt" }), use("proposeDocument", brief), { kind: "text", text: "Brief saved." }]);
  assert.equal((await h.agent(id, "ask", "Prepare the visit letter.", "k1", "workspace")).accepted, true);
  await settled();
  const first = (await h.calls()).at(-1).inputs.body.input.filter((i) => i.type === "function_call_output").map((i) => i.output);
  const proposalId = (await h.post(`/t/ledger-proposals/${id}`, {}))?.[0]?.runId;
  assert.ok(proposalId, `the first brief was not saved: ${JSON.stringify(first).slice(0, 600)}`);
  await h.script([use("getDocumentProduction", { proposalId }), use("getDocumentProduction", { proposalId, selection: { block: 1 } }),
    use("proposeDocument", { ...brief, output: "visit-letter-2.docx", previousProposal: proposalId }), { kind: "text", text: "Done." }]);
  assert.equal((await h.agent(id, "ask", "Check the letter and revise it.", "k2", "workspace")).accepted, true);
  await h.until(async () => (await h.ledger(id)).runs.filter((x) => x.role === "think").length === 2 && (await h.ledger(id)).runs.every((x) => x.role !== "think" || x.settled));
  const outputs = (await h.calls()).at(-1).inputs.body.input.filter((i) => i.type === "function_call_output").map((i) => JSON.parse(i.output));
  const [status, selected, reuse] = outputs.slice(-3);
  assert.deepEqual(Object.keys(status).sort(), ["output", "proposalId", "state"], JSON.stringify(status));
  assert.equal(selected.error, "draft_not_inspectable", JSON.stringify(selected));
  assert.equal(reuse.error, "prior_draft_unavailable", JSON.stringify(reuse));
  assert.equal((await h.post(`/t/ledger-proposals/${id}`, {})).length, 1, "a prior-draft proposal was saved");
});

// Slice 2: a Company Knowledge source reaches Think's catalog with its label (kind, title, version, effective date, applicability), so the
// agent can understand and apply it; nothing interprets the SOP deterministically.
test("Company Knowledge: the company label is in the catalog Think reads (sources.txt)", async (t) => {
  const h = await start({ ...modeVars("think", mode), AI_GATEWAY_ID: "gw-rt" });
  t.after(() => h.stop());
  const id = `case-${crypto.randomUUID()}`;
  await h.post(`/t/org-case/${id}`, { tenant });
  const label = "Company SOP: Monitoring follow-up SOP; version 2; effective 2026-12-01; applies to: all monitoring visits";
  assert.deepEqual(await h.post(`/t/org-file/${id}`, { name: "sop-mon-01.md", text: "Follow-up letters within 7 working days.", knowledge: label }), { ok: true });
  assert.deepEqual(await h.post(`/t/org-file/${id}`, { name: "visit-note.md", text: "Visit 2026-11-02 completed." }), { ok: true });
  await h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: null }] });
  await h.script([{ kind: "tool", name: "read", args: { path: "sources.txt" } }, { kind: "text", text: "ok" }]);
  assert.equal((await h.agent(id, "ask", "Which SOP applies?", "k1", "workspace")).accepted, true);
  await h.until(async () => { const r = (await h.ledger(id)).runs.filter((x) => x.role === "think"); return r.length > 0 && r.every((x) => x.settled); });
  const out = (await h.calls()).at(-1).inputs.body.input.filter((i) => i.type === "function_call_output").map((i) => i.output).join(" ");
  assert.ok(out.includes(label), out.slice(0, 800));
  assert.equal((out.match(/Company SOP/g) ?? []).length, 1, "only the company source carries a company label");
});
