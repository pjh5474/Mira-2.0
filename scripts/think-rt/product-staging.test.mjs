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

async function productTurn(t, refuseFrom) {
  const h = await start({ ...modeVars("think", mode), AI_GATEWAY_ID: "gw-rt" });
  t.after(() => h.stop());
  const id = `case-${crypto.randomUUID()}`;
  await h.post(`/t/org-case/${id}`, { tenant });
  for (const f of [{ name: "a-visit-note.md", text: "Visit 2026-11-02 completed at site 01." }, { name: "b-visit-note.md", text: "Monitor: synthetic monitor." },
    { name: "template.docx", base64: docx, role: "template" }]) assert.deepEqual(await h.post(`/t/org-file/${id}`, f), { ok: true });
  await h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: refuseFrom ?? null }] });
  await h.script([{ kind: "text", text: "ok", usage: { p: 400, c: 20 } }]);
  const a = await h.agent(id, "ask", "Summarize the visit.", "k1", "workspace");
  assert.equal(a.accepted, true, JSON.stringify(a));
  const orgCalls = () => h.post(`/t/org/o-1?m=calls`, { args: [] });
  if (refuseFrom) {
    // A refused turn stops at its staging boundary; wait for the refused check, then for anything that would still follow it.
    await h.until(async () => (await orgCalls()).some((c) => c.call === "agentAccess" && c.n >= refuseFrom));
    await h.sleep(2000);
  } else await h.until(async () => { const r = (await h.ledger(id)).runs.filter((x) => x.role === "think"); return r.length > 0 && r.every((x) => x.settled); });
  return { h, id, calls: await orgCalls() };
}

test("PF-07: mixed text and binary sources: only the text sources actually staged are recorded as staged (never the binary original)", async (t) => {
  const { calls } = await productTurn(t);
  const uses = calls.filter((c) => c.call === "recordAgentUse");
  assert.equal(uses.length, 1, JSON.stringify(calls));
  assert.deepEqual(uses[0].keys, ["org/o-1/d/a-visit-note.md", "org/o-1/d/b-visit-note.md"]);
  assert.ok(!uses[0].keys.some((k) => k.endsWith(".docx")), "the binary original was recorded as staged");
  // PF-03: the turn's authorization (audited as authorization), then a check before each source read and before each workspace write.
  const access = calls.filter((c) => c.call === "agentAccess");
  assert.equal(access[0].purpose, "think.stage"); assert.equal(access[0].audit, true);
  assert.equal(access.length, 1 + 2 * 2, JSON.stringify(access));
});

test("PF-03: a revocation committed during the staging loop stops it; only the sources staged before it are recorded", async (t) => {
  // Calls: 1 turn authorization, 2 before reading a-note, 3 before writing a-note, 4 before reading b-note -> refused from here.
  const { h, calls } = await productTurn(t, 4);
  const uses = calls.filter((c) => c.call === "recordAgentUse");
  assert.equal(uses.length, 1, JSON.stringify(calls));
  assert.deepEqual(uses[0].keys, ["org/o-1/d/a-visit-note.md"], "a source read after the revocation was staged or recorded");
  assert.equal((await h.calls()).length, 0, "the model was called after staging was refused");
});

test("PF-03: a revocation between a source's read and its workspace write stages nothing of it", async (t) => {
  const { calls } = await productTurn(t, 3); // 3 = after reading a-note, before writing it
  assert.equal(calls.filter((c) => c.call === "recordAgentUse").length, 0, JSON.stringify(calls));
});

// PF-03 (ADR-66): in a Product conversation Think sees Writer production STATUS only. It cannot read a draft through the Reader or
// receive the brief, notes or reports, and it cannot reuse a raw Writer output as a prior draft.
test("PF-03: Product Think retrieves document production status only and cannot propose raw prior-draft reuse", async (t) => {
  const h = await start({ ...modeVars("think", mode), AI_GATEWAY_ID: "gw-rt", MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true" });
  t.after(() => h.stop());
  const id = `case-${crypto.randomUUID()}`;
  await h.post(`/t/org-case/${id}`, { tenant });
  for (const f of [{ name: "a-visit-note.md", text: "Visit 2026-11-02 completed at site 01." }, { name: "template.docx", base64: docx, role: "template" }]) {
    assert.deepEqual(await h.post(`/t/org-file/${id}`, f), { ok: true });
  }
  await h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: null }] });
  const use = (name, args) => ({ kind: "tool", name, args });
  const brief = { instructions: "Complete the form as a visit confirmation letter for site 01.", output: "visit-letter.docx",
    files: ["a-visit-note.md", "template.docx"], template: "template.docx", previousProposal: null, requiredContent: [],
    requiredContentRationale: "A synthetic letter with no specific required values." };
  const settled = async () => h.until(async () => { const r = (await h.ledger(id)).runs.filter((x) => x.role === "think"); return r.length > 0 && r.every((x) => x.settled); });
  await h.script([use("read", { path: "source-01.txt" }), use("proposeDocument", brief), { kind: "text", text: "Brief saved." }]);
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
