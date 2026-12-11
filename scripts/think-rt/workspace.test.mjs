import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { strFromU8, unzipSync, zipSync } from "fflate";
import { start } from "./harness.mjs";
import { modeVars, violations } from "../lib/mode-vars.mjs";
import { dalFixtures, originalPreviewSteps, previewSkill, skillPreviewSteps } from "./workspace-preview-script.mjs";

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

async function studio(t, variables = {}) {
  const h = await start({ ...modeVars("think", mode), MIRA_STUDIO_TOKEN: token, AI_GATEWAY_ID: "gw-rt", ...variables });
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
  const add = async (path, name, bytes, role = "reference") => {
    const { ackId } = await json(`${path}/ack`, "POST");
    return json(`${path}/files?name=${encodeURIComponent(name)}&ack=${ackId}&role=${role}`, "PUT", bytes, 201);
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
    if (name === names[0]) {
      await attach(path, { ...rep, originalSha256: "a".repeat(64) }, 404);
      const prefix = JSON.stringify({ ...rep, text: "" }).slice(0, -2);
      await attach(path, Buffer.concat([Buffer.from(prefix), Buffer.from([0xff]), Buffer.from('"}')]), 400);
    }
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

const feedback = "Draft a Skill from this feedback. Record receipt separately from fulfilling the requirement. Check nearby authorized evidence if it can clarify an ambiguous status.";
const newSource = "Response received. Status: Held. Legend: Held means supporting confirmation is outstanding.";
const draftRequest = (text = feedback) => ({ task: "workspace", text, key: crypto.randomUUID(), skillDraft: true });
const instructionsFor = (call) => JSON.stringify(call.inputs.body);

test("workspace discovers and activates the accepted CRA Skills", async (t) => {
  const { h, create, submit, finish } = await studio(t);
  const path = `/cases/${(await create("SIM-ORCHARD")).id}`;
  const skills = ["monitoring-follow-up", "issue-deviation-capa"];
  await h.script([
    ...skills.map((name) => use("activate_skill", { name })),
    { kind: "text", text: "The workflow guidance is available." }
  ]);
  const run = await submit(path, "Prepare a site follow-up letter and handoff for a monitoring finding.");
  const turn = await finish(path, run);
  assert.equal(turn.state, "answered");
  assert.deepEqual(turn.activity.filter((item) => item.tool === "activate_skill" && item.ok).map((item) => item.detail), skills);

  const calls = await h.calls();
  for (const name of skills) assert.ok(instructionsFor(calls[0]).includes(name), `Skill discovery includes ${name}`);
  assert.match(instructionsFor(calls.at(-1)), /Carry only authorized, site-facing findings and requests/);
  assert.match(instructionsFor(calls.at(-1)), /no value is recorded in that field within the inspected view/);
  assert.match(instructionsFor(calls.at(-1)), /Do not delay that handoff solely because final classification/);
});

test("registered TXT sources stay readable by catalog path in a later review turn that inspects the produced DOCX", async (t) => {
  const { h, create, add, json, submit, finish } = await studio(t, { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true", MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const path = `/cases/${(await create("SIM-ORCHARD")).id}`;
  const fixture = (name) => readFile(new URL(`../../evals/cra-monitoring/sim-orchard/${name}`, import.meta.url));
  const tpl = "site-follow-up-letter-template.docx", records = "site-monitoring-records.txt";
  const roles = [["monitoring-procedure.txt", "reference"], ["project-monitoring-plan.txt", "reference"], [tpl, "template"],
    ["follow-up-correspondence.txt", "evidence"], [records, "evidence"]];
  for (const [name, role] of roles) await add(path, name, await fixture(name), role);
  const template = await fixture(tpl);
  const outputsOf = (call) => call.inputs.body.input.filter((item) => item.type === "function_call_output").map((item) => item.output);

  // The SIM-ORCHARD pattern: Think read the visit records, then authorized only the template. That proposal is refused unsaved and the agent
  // chooses the evidence the Writer needs.
  const templateOnly = { instructions: "Prepare the OR-12 follow-up letter from the brief.", files: [tpl], output: "orchard-site-follow-up.docx", previousProposal: null };
  const production = { ...templateOnly, files: [tpl, records] };
  await h.script([use("read", { path: "sources.txt" }), use("read", { path: "source-05.txt" }), use("proposeDocument", templateOnly), use("proposeDocument", production),
    use("getDocumentProduction", {}), { kind: "text", text: "The production brief is saved for owner review." }]);
  const first = await submit(path, "Prepare an editable site follow-up letter and an internal CRA handoff.");
  const brief = await finish(path, first);
  assert.equal(brief.state, "answered");
  assert.deepEqual(brief.activity.map(({ tool, ok }) => [tool, ok]), [["read", true], ["read", true], ["proposeDocument", false], ["proposeDocument", true], ["getDocumentProduction", true]]);
  const briefOutputs = outputsOf((await h.calls()).at(-1));
  const catalog = JSON.parse(briefOutputs[0].replace(/^\d+\t/gm, ""));
  assert.match(catalog.howToOpen, /not a workspace path/);
  assert.deepEqual(catalog.sources.map((source) => source.path ?? null), ["source-01.txt", "source-02.txt", null, "source-04.txt", "source-05.txt"]);
  assert.equal(catalog.sources[2].documentId, "document-03");
  const refused = JSON.parse(briefOutputs[2]);
  assert.equal(refused.error, "evidence_not_authorized");
  assert.deepEqual(refused.inputScope.inspectedByThinkNotGiven, [records]);
  assert.deepEqual(refused.inputScope.writerInputs, [{ name: tpl, role: "template", inspectedByThink: false }]);
  assert.deepEqual(JSON.parse(briefOutputs[3]).inputScope.writerInputs.map((file) => [file.name, file.inspectedByThink]), [[tpl, false], [records, true]]);
  for (const output of briefOutputs.slice(3)) assert.match(output, /awaiting_owner_review/, "the creating turn sees its own saved proposal");

  const route = `${path}/document-production`;
  const proposal = (await json(route)).proposals[0];
  assert.equal(proposal.runId, first.thinkRunId);
  assert.deepEqual(proposal.files.map((file) => file.name), [tpl, records]);
  assert.equal("scope" in proposal, false, "a proposal without scope findings keeps the earlier hashed shape");
  const { sha256: digest, productionRunId: _run, started: _started, state: _state, retryable: _retryable, ...content } = proposal;
  assert.equal(createHash("sha256").update(JSON.stringify(content)).digest("hex"), digest);
  await h.post("/t/production-fixture", { docx: template.toString("base64") });
  const started = await h.worker.fetch(`http://t/api/studio${route}/${proposal.runId}`, { method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-local-production-phase": "writer" },
    body: JSON.stringify({ sha256: proposal.sha256, reviewed: true, confirmPaid: true }) });
  assert.equal(started.status, 202, await started.clone().text());
  await h.until(async () => (await json(route)).proposals[0].state === "completed" || null);
  // The digest pins the brief; the Writer run also records the effective wrapper version and the SHA-256 of the exact instructions.
  const writerRun = (await h.ledger(path.split("/").at(-1))).runs.find((run) => run.role === "writer");
  assert.equal(writerRun.writerInstructions.version, "2026-12-04.2");
  assert.equal(writerRun.writerInstructions.sha256, createHash("sha256").update(writerRun.instructions).digest("hex"));

  await h.script([use("read", { path: records }), use("read", { path: "sources.txt" }), use("read", { path: "source-05.txt" }),
    use("getDocumentProduction", { proposalId: proposal.runId, selection: { table: 1 } }), { kind: "text", text: "Reviewed against the visit record." }]);
  const second = await submit(path, "Review the delivered orchard-site-follow-up.docx against the visit evidence.");
  const review = await finish(path, second);
  assert.equal(review.state, "answered");
  assert.deepEqual(review.activity.map(({ tool, ok }) => [tool, ok]), [["read", false], ["read", true], ["read", true], ["getDocumentProduction", true]]);
  const reviewOutputs = outputsOf((await h.calls()).at(-1));
  assert.match(reviewOutputs[0], new RegExp(`File not found: ${records}`), "a registered name is a citation label, not a path");
  assert.match(reviewOutputs[2], /signed source worksheet for internal record E-14 states a visit date of 6 August 2036/);
  assert.equal(review.sources.find((source) => source.name === records).consulted, true);
  assert.deepEqual(review.sources.map((source) => source.sha256), brief.sources.map((source) => source.sha256));
  assert.match(instructionsFor((await h.calls()).at(-1)), /Open a text source by its sources\.txt path, not its registered name/);
});

for (const inspection of ["enabled", "disabled", "oversized"]) test(`document production keeps the exact owner-approved plan with inspection ${inspection}`, async (t) => {
  const { h, create, add, request, json, submit, finish } = await studio(t, {
    MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true", MIRA_THINK_ORIGINALS_ENABLED: String(inspection !== "disabled")
  });
  const path = `/cases/${(await create("SIM-LINDEN")).id}`;
  const outside = `/cases/${(await create("Other case")).id}`;
  const tpl = "site-visit-follow-up-template.docx";
  const template = await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url));
  const parts = unzipSync(template);
  if (inspection === "oversized") parts["padding.bin"] = new Uint8Array(8 * 1024 * 1024);
  const fixtureDraft = Buffer.from(zipSync(parts, { level: inspection === "oversized" ? 0 : 1 }));
  assert.notDeepEqual(fixtureDraft, template);
  const evidence = await readFile(new URL("../../evals/document-production/visit-evidence.txt", import.meta.url));
  await add(path, tpl, template, "template");
  await add(path, "visit-evidence.txt", evidence, "evidence");
  const production = { instructions: "Fill the action tracker from the visit evidence and preserve the signature block.", files: [tpl, "visit-evidence.txt"], output: "follow-up-draft.docx", previousProposal: null };
  await h.script([use("proposeDocument", { ...production, files: ["unbooked.docx"] }), use("read", { path: "source-02.txt" }), use("proposeDocument", production),
    { kind: "text", text: "The production brief is ready for owner review." }]);
  const first = await submit(path, "Prepare a Word draft based on this case material.");
  const draft = await finish(path, first);
  assert.deepEqual(draft.activity.filter((item) => item.tool === "proposeDocument").map((item) => item.ok), [false, true]);
  const route = `${path}/document-production`;
  const proposal = await h.until(async () => (await json(route)).proposals[0]);
  const { sha256, productionRunId: _run, started: _started, state: _state, retryable: _retryable, ...content } = proposal;
  assert.equal(sha256, createHash("sha256").update(JSON.stringify(content)).digest("hex"));
  assert.deepEqual(proposal.files.map((file) => file.role), ["template", "evidence"]);
  assert.deepEqual(proposal.files.map((file) => file.inspected), [false, true]);
  const payload = { sha256, reviewed: true, confirmPaid: true };
  const start = async (url, body, code) => {
    const r = await h.worker.fetch(`http://t/api/studio${url}`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-local-production-phase": "writer" }, body: JSON.stringify(body)
    });
    const result = await r.json();
    assert.equal(r.status, code, JSON.stringify(result));
    return result;
  };
  await json(`${route}/${proposal.runId}`, "POST", payload, 403);
  assert.equal((await request(route, "GET", undefined, false)).status, 401);
  await start(`${outside}/document-production/${proposal.runId}`, payload, 409);
  await start(`${route}/${proposal.runId}`, { ...payload, sha256: "a".repeat(64) }, 409);
  assert.equal((await start(`${route}/${proposal.runId}`, { ...payload, confirmPaid: false }, 409)).needsConfirmation, true);
  assert.equal((await json(route)).proposals[0].started, false);
  const refused = await start(`${route}/${proposal.runId}`, payload, 403);
  assert.equal(refused.status, "not_started");
  assert.equal((await json(route)).proposals[0].retryable, true);
  await h.post("/t/production-fixture", { docx: fixtureDraft.toString("base64") });
  const retry = { ...payload, retryFrom: refused.runId };
  const [writer, replay] = await Promise.all([start(`${route}/${proposal.runId}`, retry, 202), start(`${route}/${proposal.runId}`, retry, 202)]);
  assert.notEqual(writer.runId, refused.runId);
  assert.equal(replay.runId, writer.runId);
  await start(`${route}/${proposal.runId}`, { ...payload, retryFrom: writer.runId }, 409);
  const actual = await request(`${path}/runs/${writer.runId}/artifacts/${production.output}`);
  assert.equal(actual.status, 200);
  assert.deepEqual(Buffer.from(await actual.arrayBuffer()), fixtureDraft);
  assert.equal(actual.headers.get("x-mira-sha256"), createHash("sha256").update(fixtureDraft).digest("hex"));
  assert.equal((await request(`${path}/runs/${writer.runId}/artifacts/${production.output}`, "GET", undefined, false)).status, 401);
  assert.equal((await request(`${outside}/runs/${writer.runId}/artifacts/${production.output}`)).status, 404);
  const unchanged = await request(`${path}/files?name=${tpl}`);
  assert.deepEqual(Buffer.from(await unchanged.arrayBuffer()), template);

  await h.script([use("getDocumentProduction", { proposalId: proposal.runId }),
    ...(inspection === "enabled" ? [use("getDocumentProduction", { proposalId: proposal.runId, selection: {} })] : []),
    use("getDocumentProduction", { proposalId: proposal.runId, selection: { block: 6 } }),
    use("proposeDocument", { ...production, output: "follow-up-revised.docx", previousProposal: proposal.runId }),
    { kind: "text", text: "The reviewed draft needs a revision." }]);
  const second = await submit(path, "Inspect the delivered Word draft and request a revision if needed.");
  const review = await finish(path, second);
  assert.deepEqual(review.activity.map(({tool,ok}) => [tool,ok]), [
    ["getDocumentProduction", true],
    ...(inspection === "enabled" ? [["getDocumentProduction", true]] : []),
    ["getDocumentProduction", inspection === "enabled"],
    ["proposeDocument", true]
  ]);
  const calls = await h.calls();
  assert.match(instructionsFor(calls.at(-1)), {
    enabled: /Training completion remained unverified/, disabled: /originals_disabled/, oversized: /artifact_too_large/
  }[inspection]);
  if (inspection === "enabled") {
    const outputs = calls.at(-1).inputs.body.input.filter((item) => item.type === "function_call_output")
      .map((item) => JSON.parse(item.output));
    const outline = outputs.find((output) => output.location === "DOCX body outline");
    assert.ok(outline, "the outline reaches the model");
    assert.match(outline.text, /sent the updated\s*$/);
    assert.equal(outline.truncated, true);
    assert.match(outline.limitations, /first 100 characters/);
    assert.match(outline.limitations, /select a body block/);
    const block = outputs.find((output) => output.location === "Body blocks 6–7");
    assert.match(block.text, /training register and the CRO reviewer acknowledged receipt/);
    assert.equal(block.truncated, false);
  }
  assert.match(instructionsFor(calls.at(-1)), /Scripted specialist findings/);
  const next = (await json(route)).proposals.find((entry) => entry.runId === second.thinkRunId);
  assert.deepEqual(next.priorDraft, { runId: writer.runId, name: production.output, sha256: createHash("sha256").update(fixtureDraft).digest("hex") });
  const revised = await start(`${route}/${next.runId}`, { ...payload, sha256: next.sha256 }, 202);
  const ledger = await h.ledger(path.split("/").at(-1));
  assert.equal(ledger.runs.filter((run) => run.runId === writer.runId).length, 1);
  assert.equal(ledger.runs.find((run) => run.runId === revised.runId).parentRunId, writer.runId);
  assert.deepEqual(ledger.runs.find((run) => run.runId === revised.runId).productionInputs.at(-1),
    { name: production.output, originalName: production.output, sha256: next.priorDraft.sha256, role: "previous version to edit", parentRunId: writer.runId });

  // A Judge of the revision restages the earlier draft from recorded provenance; the specialist stand-in refuses any digest mismatch.
  await h.until(async () => (await h.ledger(path.split("/").at(-1))).runs.find((run) => run.runId === revised.runId)?.settled || null);
  const judge = await start(`${path}/judge`, { runId: revised.runId, confirmPaid: true }, 202);
  const judged = await h.until(async () => (await h.ledger(path.split("/").at(-1))).runs.find((run) => run.runId === judge.runId && run.settled) || null);
  assert.equal(judged.outcome, "collected");
  assert.equal(judged.parentRunId, revised.runId);
  // S1 (owner decision D3): the Writer's notes.md is not given to the Judge unless the owner opts in (covered in test:shim).
  assert.deepEqual(judged.inputNames, [tpl, "visit-evidence.txt", production.output, "follow-up-revised.docx"]);

  // A revision of the production revision restages the same earlier draft through the actual revise route, pinned to its recorded parent and digest.
  const revisedRun = (await h.ledger(path.split("/").at(-1))).runs.find((run) => run.runId === revised.runId);
  // A paid revision is confirmed against the server-resolved authorization: the confirm carries the digest of the record to be staged.
  const confirmation = await start(`${path}/revise`, { baseRunId: revised.runId, judgeRunId: judge.runId, applyIds: ["JF-01"] }, 409);
  assert.equal(confirmation.needsConfirmation, true);
  const revision = await start(`${path}/revise`, { baseRunId: revised.runId, judgeRunId: judge.runId, applyIds: ["JF-01"], confirmPaid: true,
    confirmedAuthorizationSha256: confirmation.authorization.sha256 }, 202);
  const revisedAgain = await h.until(async () => (await h.ledger(path.split("/").at(-1))).runs.find((run) => run.runId === revision.runId && run.settled) || null);
  assert.equal(revisedAgain.outcome, "collected");
  assert.equal(revisedAgain.parentRunId, revised.runId);
  const staged = (await h.post(`/t/specialist/${revision.runId}`)).inputs;
  const earlier = staged.find((input) => input.role === "earlier draft revised by the base run (reference only)");
  const recorded = revisedRun.productionInputs.find((input) => input.parentRunId);
  assert.deepEqual({ name: earlier.name, sha256: earlier.sha256 }, { name: recorded.name, sha256: recorded.sha256 });
  assert.equal(recorded.parentRunId, writer.runId);
  assert.equal(earlier.sha256, createHash("sha256").update(fixtureDraft).digest("hex"));
  assert.deepEqual(staged.filter((input) => input.role === "previous version").map((input) => input.name), ["follow-up-revised.docx", "notes.md"]);
  assert.ok(staged.some((input) => input.name === "selected-findings.json"));
});

test("authored Skills are isolated until exact Studio approval and discovered natively in a later task", async (t) => {
  const { h, create, add, request, json, finish, submit } = await studio(t);
  const id = (await create("Synthetic Skill authoring")).id;
  const path = `/cases/${id}`;
  const other = `/cases/${(await create("Another case")).id}`;
  await add(path, "decision-note.txt", Buffer.from(newSource));
  await h.script([use("proposeSkill", { ...previewSkill, name: "clinical-core" }), ...skillPreviewSteps]);
  const body = draftRequest();
  const drafting = await json(`${path}/ask`, "POST", body, 202);
  const turn = await finish(path, drafting);
  assert.equal(turn.skillDraft, true);
  assert.deepEqual(turn.sources, []);
  assert.deepEqual(turn.activity.filter((entry) => entry.tool === "proposeSkill").map((entry) => entry.detail), [previewSkill.name]);
  await json(`${path}/ask`, "POST", { ...body, skillDraft: false }, 403);

  const { revisions: [revision], scope } = await json(`${path}/skills`);
  assert.equal(scope, "case");
  assert.equal(revision.review, null);
  assert.equal(revision.active, false);
  assert.equal(revision.runId, drafting.thinkRunId);
  assert.equal(revision.model, "openai/gpt-6-luna");
  assert.equal(createHash("sha256").update(revision.markdown).digest("hex"), revision.sha256);
  assert.ok(revision.markdown.includes(previewSkill.body));
  const decision = { sha256: revision.sha256, decision: "approved", reviewed: true };
  const route = `${path}/skills/${revision.runId}`;
  assert.equal((await request(route, "POST", decision, false)).status, 401);
  assert.deepEqual((await json(`${other}/skills`)).revisions, []);
  await json(`${other}/skills/${revision.runId}`, "POST", decision, 409);
  await json(route, "POST", { ...decision, reviewed: false }, 400);
  await json(route, "POST", { ...decision, sha256: "0".repeat(64) }, 409);

  const draftCalls = await h.calls();
  assert.equal(draftCalls.length, 4);
  assert.match(instructionsFor(draftCalls[1]), /Invalid input for tool proposeSkill/);
  for (const call of draftCalls) {
    assert.deepEqual(call.inputs.body.tools.map((tool) => tool.name).sort(), ["activate_skill", "proposeSkill", "read_skill_resource"]);
    assert.ok(!instructionsFor(call).includes(newSource));
    assert.ok(!instructionsFor(call).includes("decision-note.txt"));
    // The proposal may appear as a tool argument, but an unapproved name is never in the native system catalog.
    assert.ok(!JSON.stringify([call.inputs.body.instructions, ...call.inputs.body.input.filter((item) => item.role === "system" || item.role === "developer")]).includes(previewSkill.name));
  }
  await json(route, "POST", decision);
  await json(route, "POST", decision);
  await json(route, "POST", { ...decision, decision: "rejected" }, 409);
  assert.equal((await json(`${path}/skills`)).revisions[0].active, true);
  assert.equal((await h.calls()).length, draftCalls.length);

  const later = await submit(path, "Which part of the response follow-up is closed, and which requirement remains open? Read the new note.");
  const laterTurn = await finish(path, later);
  assert.ok(laterTurn.activity.some((item) => item.tool === "activate_skill" && item.detail === previewSkill.name && item.ok));
  assert.ok(laterTurn.activity.some((item) => item.tool === "read" && item.detail === "decision-note.txt" && item.ok));
  assert.match(laterTurn.reply, /underlying requirement remains open/);
  const laterCalls = (await h.calls()).slice(draftCalls.length);
  assert.ok(instructionsFor(laterCalls[0]).includes(previewSkill.description));
  const nativeOutput = laterCalls[1].inputs.body.input.find((item) => item.type === "function_call_output");
  assert.ok(JSON.stringify(nativeOutput).includes(previewSkill.body.split("\n\n")[1]));
  assert.ok(!instructionsFor(laterCalls[0]).includes(feedback));
  assert.ok(laterCalls.every((call) => !call.inputs.body.tools.some(({ name }) => ["proposeSkill", "write", "exec", "run_skill_script"].includes(name))));
  for (const ledger of [await h.ledger(id), await h.ledger("experiment-rt")]) {
    assert.equal(ledger.runs.length, 2);
    assert.ok(ledger.runs.every((run) => run.settled && !run.unreconciled && run.reservedUsd === 0.10 && run.spentUsd > 0));
  }
});

test("a user Skill revision preserves the exact approved parent and rejected drafts stay inactive", async (t) => {
  const { h, create, json, finish } = await studio(t);
  const path = `/cases/${(await create()).id}`;
  const reply = { kind: "text", text: "The Skill draft is ready for review." };
  await h.script([use("proposeSkill", previewSkill), reply]);
  await finish(path, await json(`${path}/ask`, "POST", draftRequest(), 202));
  const { revisions: [first] } = await json(`${path}/skills`);
  const review = (rev, decision) => json(`${path}/skills/${rev.runId}`, "POST", { sha256: rev.sha256, decision, reviewed: decision === "approved" });
  await review(first, "approved");
  const amended = { ...previewSkill, body: "## Verify the decision's scope\n\nIdentify the specific requirement covered before recording fulfillment.", revise: true };
  await h.script([use("activate_skill", { name: first.name }), use("proposeSkill", amended), reply]);
  const next = await finish(path, await json(`${path}/ask`, "POST", draftRequest(`Revise the approved ${first.name} Skill to clarify decision scope.`), 202));
  assert.ok(next.activity.some((entry) => entry.tool === "activate_skill" && entry.ok));
  const { revisions: [original, newer] } = await json(`${path}/skills`);
  assert.equal(original.active, true);
  assert.equal(newer.active, false);
  assert.deepEqual(newer.parent, { runId: original.runId, sha256: original.sha256 });
  assert.notEqual(newer.sha256, original.sha256);
  await review(newer, "rejected");
  const { revisions: [kept, rejected] } = await json(`${path}/skills`);
  assert.equal(kept.markdown, first.markdown);
  assert.equal(kept.active, true);
  assert.equal(rejected.active, false);
  assert.equal(rejected.review.decision, "rejected");
});

test("original-only Studio workflow verifies Korean evidence, typed dates, paired settlement and recorded run history", async (t) => {
  const { h, request, json, create, add, submit, history, finish } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true" });
  assert.deepEqual(violations("think", await json("/status"), { ...mode, originals: true }), []);
  const { id } = await create("SIM-DAL");
  const path = `/cases/${id}`;
  const originals = ["dal-release-memo.pdf", "dal-handover.docx", "dal-register.xlsx"];
  const other = `/cases/${(await create("Unrelated synthetic case")).id}`;
  for (const name of originals) {
    const source = await readFile(new URL(`../../evals/clinical-originals/${name}`, import.meta.url));
    await add(path, name, source);
    const original = await request(`${path}/files?name=${name}`);
    assert.equal(original.status, 200);
    assert.deepEqual(Buffer.from(await original.arrayBuffer()), source);
    assert.equal((await request(`${other}/files?name=${name}`)).status, 404);
  }
  assert.ok((await json(path)).files.every((file) => file.access === "original" && !file.representation));
  await h.script([use("read", { path: "sources.txt" }), use("activate_skill", { name: "docx-original" }),
    use("readDocument", { source: "document-99", page: 1 }), use("readDocument", { source: "document-01", page: 1 }),
    use("readDocument", { source: "document-02", table: 1 }), use("readDocument", { source: "document-03", sheet: "개시대장", range: "A2:G2" }),
    { kind: "text", text: "교육기록 확인 필요 (dal-handover.docx, Body table 1). Written sponsor release is required (dal-release-memo.pdf, page 1)." }]);
  const first = await submit(path, "Summarize SIM-DAL readiness and cite the original records.");
  const firstTurn = await finish(path, first);
  assert.equal(firstTurn.state, "answered", JSON.stringify(firstTurn));
  assert.match(firstTurn.reply, /교육기록/);
  assert.deepEqual(firstTurn.sources.filter((source) => source.consulted).map((source) => source.name), originals);
  const summary = (await json(path)).runs.find((run) => run.runId === first.thinkRunId);
  assert.equal(summary.status, "answered");
  assert.equal(summary.elapsedMs, firstTurn.elapsedMs);
  assert.ok(summary.elapsedMs > 0);
  const firstCalls = await h.calls();
  const wire = JSON.stringify(firstCalls.at(-1).inputs.body);
  assert.match(wire, /merged with R1C1/);
  assert.match(wire, /outside this turn/);
  assert.match(wire, /2036-06-17/);
  assert.match(wire, /stored result: None/);
  assert.match(wire, /F2 \[formula\]: =SUM\(D2:E2\)/);
  assert.doesNotMatch(wire, /==SUM/);
  assert.match(wire, /G2 \[blank\]: None/);
  const tracker = {
    sheets: [{ name: "개시 추적", columns: [{ header: "할 일" }, { header: "목표일" }, { header: "근거" }],
      rows: [["교육기록 확인", { date: "2036-06-17" }, { evidence: [1] }]] }],
    evidence: [{ source: "ev-0004", quote: "B2 [text]: 교육기록 미확인" }]
  };
  await h.script([use("readDocument", { source: "document-03", sheet: "개시대장", range: "A2:G2" }),
    use("buildWorkbook", { ...tracker, evidence: [{ ...tracker.evidence[0], source: "ev-0002" }] }), // a reference of the previous turn: its text is not re-read in this turn
    use("buildWorkbook", tracker), { kind: "text", text: "Workbook ready. [Download](sandbox:/workspace/workbook.xlsx)" }]);
  const second = await submit(path, "Create an editable tracker for the items in your previous brief.");
  const secondTurn = await finish(path, second);
  assert.equal(secondTurn.state, "answered", JSON.stringify(secondTurn));
  assert.ok(secondTurn.activity.some((event) => event.tool === "buildWorkbook" && !event.ok));
  const route = secondTurn.artifact.downloadPath.slice("/api/studio".length);
  const artifact = await request(route);
  assert.equal(artifact.status, 200);
  const bytes = Buffer.from(await artifact.arrayBuffer());
  assert.equal(createHash("sha256").update(bytes).digest("hex"), secondTurn.artifact.sha256);
  const zip = unzipSync(bytes);
  const data = Object.values(zip).map((value) => strFromU8(value)).join("\n");
  for (const expected of ["교육기록 확인", "dal-register.xlsx", "개시대장!A2:G2", "yyyy-mm-dd", "frozen", "E1"]) assert.ok(data.includes(expected), expected);
  assert.equal((await request(route, "GET", undefined, false)).status, 401);
  assert.equal((await request(route.replace(path, other))).status, 404);
  assert.deepEqual(await history(path), [firstTurn, secondTurn]);
  for (const ledger of [await h.ledger(id), await h.ledger("experiment-rt")]) {
    assert.equal(ledger.runs.length, 2);
    assert.ok(ledger.runs.every((run) => run.settled && !run.uncertain && !run.unreconciled));
  }
  const readings = (await h.agent(id, "requestRecord", first.thinkRunId)).documentReads;
  assert.deepEqual(readings.map((entry) => entry.initialization_ms), [12, 0, 0]);
  assert.ok(readings.every((entry) => entry.processing_ms === 3));
});

test("owner preview follows the catalog when Studio batch uploads register the originals alphabetically", async (t) => {
  const { h, request, json, create, submit, finish, history } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const { id } = await create("SIM-DAL");
  const path = `/cases/${id}`;
  const { ackId } = await json(`${path}/ack`, "POST");
  const originals = Object.values(dalFixtures).sort((a, b) => a.name.localeCompare(b.name));
  for (const { name } of originals) {
    const bytes = await readFile(new URL(`../../evals/clinical-originals/${name}`, import.meta.url));
    await json(`${path}/files?name=${name}&ack=${ackId}&role=reference`, "PUT", bytes, 201);
  }
  assert.deepEqual((await json(path)).files.map(({ name, sha256, access }) => ({ name, sha256, access })),
    originals.map(({ name, sha256 }) => ({ name, sha256, access: "original" })));
  await h.script(originalPreviewSteps);
  const first = await finish(path, await submit(path, "Summarize SIM-DAL readiness and cite the original sponsor memo, site handover and register."));
  assert.equal(first.state, "answered");
  assert.deepEqual(first.sources.map(({ name, documentId, consulted }) => [name, documentId, consulted]),
    originals.map(({ name }, i) => [name, `document-0${i + 1}`, true]));
  assert.ok(first.activity.every((event) => event.ok));
  assert.match(first.reply, /dal-register\.xlsx/);

  const second = await finish(path, await submit(path, "Create an editable tracker for the items in your previous brief. Include a typed target date and evidence IDs."));
  assert.equal(second.state, "answered");
  assert.ok(second.activity.some((event) => event.tool === "buildWorkbook" && event.ok));
  assert.ok(second.artifact);
  const route = second.artifact.downloadPath.slice("/api/studio".length);
  assert.equal((await request(route, "GET", undefined, false)).status, 401);
  const download = await request(route);
  assert.equal(download.status, 200);
  const bytes = Buffer.from(await download.arrayBuffer());
  assert.equal(createHash("sha256").update(bytes).digest("hex"), second.artifact.sha256);
  const data = Object.values(unzipSync(bytes)).map((value) => strFromU8(value)).join("\n");
  for (const value of ["교육기록 확인", "dal-register.xlsx", "개시대장!A2:G2", "yyyy-mm-dd", "E1"]) assert.ok(data.includes(value), value);
  assert.deepEqual(await history(path), [first, second]);
  assert.match((await submit(path, "Third request", "third-preview", 403)).reason, /request_limit/);
});

test("owner preview denies a replacement fixture and reports failure without claiming a tracker", async (t) => {
  const { h, create, add, submit, finish } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const path = `/cases/${(await create("SIM-DAL")).id}`;
  for (const { name } of [dalFixtures.pdf, dalFixtures.docx]) {
    await add(path, name, await readFile(new URL(`../../evals/clinical-originals/${name}`, import.meta.url)));
  }
  await add(path, dalFixtures.xlsx.name, Buffer.from("replacement bytes"));
  await h.script(originalPreviewSteps);
  const first = await finish(path, await submit(path, "Summarize SIM-DAL readiness."));
  assert.equal(first.state, "answered");
  assert.equal(first.sources.filter((source) => source.consulted).length, 2);
  assert.match(first.reply, /could not all be read/);
  const second = await finish(path, await submit(path, "Create an editable tracker."));
  assert.equal(second.state, "answered");
  assert.equal(second.artifact, null);
  assert.match(second.reply, /No workbook was generated/);
  assert.ok(!second.activity.some((event) => event.tool === "buildWorkbook"));
});

test("private Studio preserves case context, original sources and a settled workbook across two pinned SDK turns", async (t) => {
  const { h, request, json, create, add, attach, register, submit, history, finish } = await studio(t);
  assert.deepEqual(violations("think", await json("/status"), mode), []);
  for (const asset of ["/", "/studio.js", "/studio.css"]) assert.equal((await h.worker.fetch(`http://t${asset}`)).status, 200);
  const { id } = await create();
  const other = `/cases/${(await create("Another synthetic study")).id}`;
  const path = `/cases/${id}`;
  await add(other, "other-private.txt", Buffer.from("OTHER CASE SEARCH SENTINEL"));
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
  const invalidBytes = Buffer.from([0xC3, 0x28]);
  await add(path, "invalid.md", invalidBytes);
  const unavailable = (await json(path)).files.find((file) => file.name === "invalid.md");
  assert.equal(unavailable.access, "unreadable");
  assert.match(unavailable.reason, /UTF-8/);
  assert.equal(unavailable.sha256, createHash("sha256").update(invalidBytes).digest("hex"));
  assert.deepEqual(Buffer.from(await (await request(`${path}/files?name=invalid.md`)).arrayBuffer()), invalidBytes);
  const firstRequest = "Prepare a source-linked site-readiness brief as of 2035-05-21.";
  await h.script([use("ls", { path: "." }), use("activate_skill", { name: "site-readiness" }), use("read", { path: "sources.txt" }),
    use("grep", { path: "/workspace", query: "OTHER CASE SEARCH SENTINEL" }),
    use("grep", { path: ".", query: "Systems administrator", limit: 10 }),
    ...names.map((_, i) => use("read", { path: `source-0${i+1}.txt` })), { kind: "text", text: brief }]);
  const first = await submit(path, firstRequest);
  const firstTurn = await finish(path, first);
  assert.equal(firstTurn.state, "answered", JSON.stringify(firstTurn));
  assert.equal(firstTurn.request, firstRequest);
  assert.equal(firstTurn.reply, brief);
  assert.deepEqual(firstTurn.sources.filter((s) => s.consulted).map((s) => s.name), names);
  assert.ok(firstTurn.sources.some((s) => s.name === "invalid.md" && s.alias === null && s.access === "unreadable" && !s.consulted));
  assert.ok(firstTurn.activity.some((event) => event.tool === "activate_skill" && event.detail === "site-readiness" && event.ok));
  assert.ok(firstTurn.activity.some((event) => event.tool === "grep" && !event.ok));
  assert.ok(firstTurn.activity.some((event) => event.tool === "grep" && event.ok && event.detail === names[2]));
  const firstCalls = await h.calls();
  const toolOutputs = JSON.stringify(firstCalls.at(-1).inputs.body.input.filter((item) => item.type === "function_call_output"));
  assert.match(toolOutputs, /The original is not valid UTF-8/);
  assert.doesNotMatch(toolOutputs, /OTHER CASE SEARCH SENTINEL/);
  await add(path, "later-note.txt", Buffer.from("A late synthetic source for the follow-up snapshot."));
  await h.script([use("read", { path: "source-02.txt" }), use("buildWorkbook", workbook), { kind: "text", text: "The editable follow-up tracker is ready." }]);
  const second = await submit(path, followup, "fixed-second-request");
  const secondTurn = await finish(path, second);
  assert.equal(secondTurn.state, "answered", JSON.stringify(secondTurn));
  assert.match(secondTurn.reply, /tracker is ready/);
  const reloaded = await history(path);
  assert.deepEqual(reloaded, [firstTurn, secondTurn]);
  assert.deepEqual(reloaded[1].sources.map((s) => s.name), [...names, "invalid.md", "later-note.txt"]);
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
  await h.agent(id, "testCorruptWorkspaceWorkbook", second.thinkRunId, bytes.length);
  assert.equal((await request(route(path))).status, 410);
  const damagedTurn = (await history(path)).find((turn) => turn.runId === second.thinkRunId);
  assert.equal(damagedTurn.state, "answered");
  assert.equal(damagedTurn.artifact, null);
  assert.deepEqual((await json(path)).runs.find((run) => run.runId === second.thinkRunId).artifacts, []);
  await h.agent(id, "testResetAcks", second.thinkRunId);
  assert.equal((await request(route(path))).status, 404);
  assert.equal((await submit(path, followup, "fixed-second-request")).thinkRunId, second.thinkRunId);
  // The conversation's own request limit applies; another conversation's requests are not counted against it (kr-sol-1, 2026-12-10).
  assert.match((await submit(path, "Third request", "third", 403)).reason, /request_limit/);
  assert.equal((await h.calls()).length, firstCalls.length + 3);
});

test("workspace completes after twelve reads, protects the final step and rejects a duplicate admission", async (t) => {
  const { h, json, create, add, submit, finish, history } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const { id } = await create("Synthetic originals capacity exercise");
  const path = `/cases/${id}`;
  const name = "dal-release-memo.pdf";
  await add(path, name, await readFile(new URL(`../../evals/clinical-originals/${name}`, import.meta.url)));
  const plan = [use("activate_skill", { name: "clinical-core" }), use("read", { path: "sources.txt" }), use("activate_skill", { name: "pdf-original" }),
    ...Array.from({ length: 12 }, () => use("readDocument", { source: "document-01", page: 1 }))];
  const prompt = "Use the source and send the final brief.";
  await h.script([...plan, { kind: "text", text: "The PDF documents a written release requirement." }]);
  const first = await submit(path, prompt, "original-key");
  const turn = await finish(path, first);
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  assert.match(turn.reply, /release requirement/);
  assert.equal(turn.activity.filter((event) => event.tool === "readDocument" && event.ok).length, 12);
  const calls = await h.calls();
  assert.equal(calls.length, 16);
  assert.ok(calls[14].inputs.body.tools.some((t) => t.name === "readDocument"));
  assert.deepEqual(calls[15].inputs.body.tools ?? [], []);
  assert.equal((await submit(path, prompt, "original-key")).thinkRunId, first.thinkRunId);
  assert.equal((await submit(path, prompt, "different-key", 409)).error, "workspace_repeat");
  assert.equal((await history(path)).length, 1);
  assert.equal((await h.calls()).length, 16);
  assert.equal((await h.ledger(id)).runs.length, 1);
  assert.equal((await h.ledger("experiment-rt")).runs.length, 1);

  await h.script([{ ...plan[0], commentary: "I am still collecting evidence." }, ...plan.slice(1), { kind: "text", text: "" }]);
  const intentional = await json(`${path}/ask`, "POST", {
    task: "workspace", text: prompt, key: "explicit-repeat", repeatOf: first.thinkRunId
  }, 202);
  const incomplete = await finish(path, intentional);
  assert.equal(incomplete.state, "failed", JSON.stringify(incomplete));
  assert.match(incomplete.notice, /16단계/);
  assert.equal(incomplete.reply, "");
  assert.equal(incomplete.artifact, null);
  const record = await h.agent(id, "requestRecord", intentional.thinkRunId);
  assert.equal(record.outcome, "step_limit");
  assert.equal(record.continuation_limit, "steps");
  assert.equal(record.calls.length, 16);
  assert.equal(record.cost_known, 1);
  for (const ledger of [await h.ledger(id), await h.ledger("experiment-rt")]) {
    assert.ok(ledger.runs.some((r) => r.runId === intentional.thinkRunId && r.settled && r.outcome === "step_limit" && r.spentUsd > 0));
  }
});

test("the opt-in extended profile allows 24 steps and 16 original reads within the same reservation and protects its final step", async (t) => {
  const { h, json, create, add, submit, finish } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_THINK_WORKSPACE_PROFILE: "extended" });
  const status = await json("/status");
  assert.equal(status.thinkWorkspaceProfile.name, "extended");
  assert.deepEqual([status.thinkWorkspaceProfile.maxSteps, status.thinkWorkspaceProfile.maxOriginalReads, status.thinkWorkspaceProfile.maxOutputTokens,
    status.thinkWorkspaceProfile.durationMs, status.thinkRequestUsd, status.thinkBudgetUsd], [24, 16, 4096, 240000, 0.10, 0.30]);
  const { id } = await create("Synthetic extended capacity exercise");
  const path = `/cases/${id}`;
  const name = "dal-release-memo.pdf";
  await add(path, name, await readFile(new URL(`../../evals/clinical-originals/${name}`, import.meta.url)));
  const reads = (n) => Array.from({ length: n }, () => use("readDocument", { source: "document-01", page: 1 }));
  const plan = [use("activate_skill", { name: "clinical-core" }), use("read", { path: "sources.txt" }), use("activate_skill", { name: "pdf-original" }), ...reads(17)];
  await h.script([...plan, { kind: "text", text: "The PDF documents a written release requirement." }]);
  const submitted = await submit(path, "Use the source and send the final brief.");
  const turn = await finish(path, submitted);
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  assert.deepEqual(turn.activity.filter((event) => event.tool === "readDocument").map((event) => event.ok), [...Array(16).fill(true), false]);
  const calls = await h.calls();
  assert.equal(calls.length, 21);
  assert.equal(calls[0].inputs.body.max_output_tokens, 4096);

  await h.script([...plan.slice(0, 3), ...Array.from({ length: 21 }, () => use("read", { path: "sources.txt" })), { kind: "text", text: "late" }]);
  const capped = await submit(path, "Check the same source once more and send the brief.");
  const incomplete = await finish(path, capped);
  const record = await h.agent(id, "requestRecord", capped.thinkRunId);
  assert.equal(record.calls.length, 24, JSON.stringify(incomplete));
  assert.deepEqual((await h.calls()).at(-1).inputs.body.tools ?? [], [], "the 24th step has no tools");
  for (const ledger of [await h.ledger(id), await h.ledger("experiment-rt")]) {
    assert.ok(ledger.runs.every((r) => r.reservedUsd === 0.1));
  }
});

test("parallel readDocument calls in one model step are serialized and a batch crossing the allowance is refused before execution", async (t) => {
  const { h, create, add, submit, finish } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_THINK_WORKSPACE_PROFILE: "extended" });
  const { id } = await create("Synthetic parallel reads");
  const path = `/cases/${id}`;
  const name = "dal-release-memo.pdf";
  await add(path, name, await readFile(new URL(`../../evals/clinical-originals/${name}`, import.meta.url)));
  const page = { name: "readDocument", args: { source: "document-01", page: 1 } };
  // SIM-KESTREL step 6: nine native calls in one step against a reader that admits one selection at a time. The second batch of nine
  // crosses the 16-read allowance: seven execute and two are refused before execution. A later batch of three is refused entirely.
  await h.script([use("read", { path: "sources.txt" }), { kind: "tools", calls: Array(9).fill(page) },
    { kind: "tools", calls: Array(9).fill(page) }, { kind: "tools", calls: Array(3).fill(page) },
    { kind: "text", text: "Written sponsor release is required." }]);
  const submitted = await submit(path, "Read the memo and send the brief.");
  const turn = await finish(path, submitted);
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  const reads = turn.activity.filter((event) => event.tool === "readDocument");
  // Activity is recorded in completion order; refusals return at once, so only the counts are fixed.
  assert.deepEqual([reads.filter((event) => event.ok).length, reads.filter((event) => !event.ok).length], [16, 5], JSON.stringify(reads));
  const calls = await h.calls();
  const outputs = (n, k) => calls[n].inputs.body.input.filter((item) => item.type === "function_call_output").slice(-k).map((item) => JSON.parse(item.output));
  assert.ok(outputs(2, 9).every((output) => output.text === "Site DAL-021 requires written sponsor release."), JSON.stringify(outputs(2, 9)));
  const crossing = outputs(3, 9);
  assert.ok(crossing.slice(0, 7).every((output) => output.text === "Site DAL-021 requires written sponsor release."));
  for (const output of [...crossing.slice(7), ...outputs(4, 3)]) assert.deepEqual([output.error, output.executed, output.refusal], ["original read limit reached", false, "read_limit"]);
  const record = await h.agent(id, "requestRecord", submitted.thinkRunId);
  assert.equal(record.outcome, "answered");
  assert.equal(record.documentReads.length, 16);
  assert.equal(await h.agent(id, "testReaderCalls"), 16, "refused requests never reach the reader");
  assert.equal(calls.length, 5);
});

test("reader closure during a live turn charges the started selection and refuses the queued ones as closed", async (t) => {
  const { h, create, add, submit, finish } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_THINK_WORKSPACE_PROFILE: "extended" });
  const { id } = await create("Synthetic reader closure");
  const path = `/cases/${id}`;
  await add(path, "dal-release-memo.pdf", await readFile(new URL("../../evals/clinical-originals/dal-release-memo.pdf", import.meta.url)));
  await h.agent(id, "testReadDelay", 1500);
  const page = { name: "readDocument", args: { source: "document-01", page: 1 } };
  await h.script([{ kind: "tools", calls: Array(4).fill(page) }, { kind: "text", text: "The reader closed; evidence is incomplete." }]);
  const submitted = await submit(path, "Read the memo four times.");
  await h.until(async () => (await h.agent(id, "requestRecord", submitted.thinkRunId))?.documentReads.length === 1 || null);
  await h.agent(id, "testCloseReader", submitted.thinkRunId);
  const turn = await finish(path, submitted);
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  const record = await h.agent(id, "requestRecord", submitted.thinkRunId);
  assert.equal(record.documentReads.length, 1, "only the started selection is charged");
  assert.match(record.documentReads[0].failure, /reader turn has ended/);
  assert.equal(await h.agent(id, "testReaderCalls"), 1);
  const outputs = (await h.calls()).at(-1).inputs.body.input.filter((item) => item.type === "function_call_output").map((item) => JSON.parse(item.output));
  assert.deepEqual([outputs[0].error, outputs[0].executed], ["original reader did not complete this selection", true]);
  for (const output of outputs.slice(1)) assert.deepEqual([output.executed, output.refusal], [false, "reader_closed"], JSON.stringify(output));
});

test("a reader that stops itself after a failed selection is not charged for queued requests that never reach parser execution", async (t) => {
  const { h, create, add, submit, finish } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_THINK_WORKSPACE_PROFILE: "extended" });
  const { id } = await create("Synthetic reader self-closure");
  const path = `/cases/${id}`;
  await add(path, "dal-release-memo.pdf", await readFile(new URL("../../evals/clinical-originals/dal-release-memo.pdf", import.meta.url)));
  // The first selection's parser run fails and the reader stops itself. ProjectAgent is not told; it does not close the lane here.
  await h.agent(id, "testReaderSelfCloseOn", 1);
  const page = { name: "readDocument", args: { source: "document-01", page: 1 } };
  await h.script([{ kind: "tools", calls: Array(4).fill(page) }, { kind: "tools", calls: Array(2).fill(page) },
    { kind: "text", text: "The reader stopped; evidence is incomplete." }]);
  const submitted = await submit(path, "Read the memo four times.");
  const turn = await finish(path, submitted);
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  const record = await h.agent(id, "requestRecord", submitted.thinkRunId);
  assert.equal(record.documentReads.length, 1, "only the selection that entered parser execution is charged");
  assert.match(record.documentReads[0].failure, /original processing did not complete/);
  assert.equal(await h.agent(id, "testReaderCalls"), 1);
  assert.equal(await h.agent(id, "testClosedReaderCalls"), 0, "no request is handed to a reader that already stopped");
  const calls = await h.calls();
  const outputs = (n) => calls[n].inputs.body.input.filter((item) => item.type === "function_call_output").map((item) => JSON.parse(item.output));
  const first = outputs(1);
  assert.equal(first.filter((output) => output.executed === true).length, 1, JSON.stringify(first));
  for (const output of [...first.filter((output) => output.executed !== true), ...outputs(2).slice(-2)]) {
    assert.deepEqual([output.executed, output.refusal], [false, "reader_closed"], JSON.stringify(output));
  }
});

test("at the turn deadline queued reads get the structured refusal and the unanswered selection stays charged with the lane closed", async (t) => {
  const { h, create, add, submit } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_THINK_WORKSPACE_PROFILE: "extended" });
  const { id } = await create("Synthetic read deadline");
  const path = `/cases/${id}`;
  await add(path, "dal-release-memo.pdf", await readFile(new URL("../../evals/clinical-originals/dal-release-memo.pdf", import.meta.url)));
  // The first selection would take 3 s; the turn deadline falls about 600 ms after the model step that queues three reads.
  await h.agent(id, "testReadDelay", 3000);
  await h.agent(id, "testDeadlineNextStep", 600);
  const page = { name: "readDocument", args: { source: "document-01", page: 1 } };
  await h.script([{ kind: "tools", calls: Array(3).fill(page) }, { kind: "text", text: "never sent" }]);
  const startedAt = Date.now();
  const submitted = await submit(path, "Read the memo three times.");
  const results = await h.until(async () => {
    const all = await h.agent(id, "testReadResults");
    return all.length >= 3 ? all : null;
  });
  assert.ok(Date.now() - startedAt < 2500, "every read returned at the deadline, not when the 3 s selection would have finished");
  assert.ok(results.every((result) => result.output), "no read threw through the turn admission");
  const refused = results.filter((result) => result.output.executed === false);
  assert.deepEqual(refused.map((result) => result.output.refusal), ["deadline", "deadline"], JSON.stringify(results));
  const unanswered = results.find((result) => result.output.executed === true).output;
  assert.equal(unanswered.uncertain, true, JSON.stringify(unanswered));
  const record = await h.agent(id, "requestRecord", submitted.thinkRunId);
  assert.equal(record.documentReads.length, 1, "the selection handed to the reader stays charged");
  assert.match(record.documentReads[0].failure, /did not answer before the turn deadline/);
  assert.equal(await h.agent(id, "testReaderCalls"), 1);
  const lane = await h.agent(id, "testReadLane", submitted.thinkRunId);
  assert.ok(lane === null || (lane.closed && lane.holders === 0), `the lane is closed, or removed by turn cleanup: ${JSON.stringify(lane)}`);
});

test("a selection the reader refuses before its execution boundary is not charged and the next selection runs", async (t) => {
  const { h, create, add, submit, finish } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_THINK_WORKSPACE_PROFILE: "extended" });
  const { id } = await create("Synthetic pre-execution refusal");
  const path = `/cases/${id}`;
  await add(path, "dal-release-memo.pdf", await readFile(new URL("../../evals/clinical-originals/dal-release-memo.pdf", import.meta.url)));
  await h.agent(id, "testReaderRefusal", "reader_refused");
  const args = { source: "document-01", page: 1 };
  await h.script([use("readDocument", args), use("readDocument", args), { kind: "text", text: "Read once." }]);
  const submitted = await submit(path, "Read the memo.");
  assert.equal((await finish(path, submitted)).state, "answered");
  const results = (await h.agent(id, "testReadResults")).map((result) => result.output);
  assert.deepEqual([results[0].executed, results[0].refusal], [false, "reader_refused"]);
  assert.equal(results[1].text, "Site DAL-021 requires written sponsor release.");
  const record = await h.agent(id, "requestRecord", submitted.thinkRunId);
  assert.deepEqual(record.documentReads.map((read) => read.ordinal), [1], "only the executed selection is charged, and it reuses the unused ordinal");
});

// Independent review of 25ecc67, scenario 1: the reader stops itself and the separate status call then fails. 25ecc67 treated the
// failure as "open", booked the next read and charged it although the reader refused it. The corrected build makes no status call.
test("after reader self-closure a failing status call cannot cause a second charge", async (t) => {
  const { h, create, add, submit, finish } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_THINK_WORKSPACE_PROFILE: "extended" });
  const { id } = await create("Synthetic status failure");
  const path = `/cases/${id}`;
  await add(path, "dal-release-memo.pdf", await readFile(new URL("../../evals/clinical-originals/dal-release-memo.pdf", import.meta.url)));
  await h.agent(id, "testReaderSelfCloseOn", 1);
  await h.agent(id, "testReaderStatus", "throw");
  const page = { name: "readDocument", args: { source: "document-01", page: 1 } };
  await h.script([{ kind: "tools", calls: Array(2).fill(page) }, { kind: "text", text: "The reader stopped." }]);
  const submitted = await submit(path, "Read the memo twice.");
  assert.equal((await finish(path, submitted)).state, "answered");
  const record = await h.agent(id, "requestRecord", submitted.thinkRunId);
  assert.equal(record.documentReads.length, 1, "one parser invocation, one charge");
  assert.equal(await h.agent(id, "testClosedReaderCalls"), 0, "nothing is handed to the stopped reader");
  const results = await h.agent(id, "testReadResults");
  assert.deepEqual(results.map((result) => [result.output?.executed, result.output?.refusal ?? null]).sort(), [[false, "reader_closed"], [true, null]]);
});

// Scenario 2: the same, with a status call that never answers. 25ecc67 held the queued tool past the turn deadline.
test("after reader self-closure a stalled status call cannot hold a read past the turn deadline", async (t) => {
  const { h, create, add, submit } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_THINK_WORKSPACE_PROFILE: "extended" });
  const { id } = await create("Synthetic status stall");
  const path = `/cases/${id}`;
  await add(path, "dal-release-memo.pdf", await readFile(new URL("../../evals/clinical-originals/dal-release-memo.pdf", import.meta.url)));
  await h.agent(id, "testReaderSelfCloseOn", 1);
  await h.agent(id, "testReaderStatus", "stall");
  await h.agent(id, "testDeadlineNextStep", 1500);
  const page = { name: "readDocument", args: { source: "document-01", page: 1 } };
  await h.script([{ kind: "tools", calls: Array(2).fill(page) }, { kind: "text", text: "never sent" }]);
  const startedAt = Date.now();
  const submitted = await submit(path, "Read the memo twice.");
  const results = await h.until(async () => {
    const all = await h.agent(id, "testReadResults");
    return all.length >= 2 ? all : null;
  }, 6000);
  assert.ok(Date.now() - startedAt < 2500, "both reads returned before the turn deadline plus polling margin");
  assert.deepEqual(results.map((result) => [result.output?.executed, result.output?.refusal ?? null]).sort(), [[false, "reader_closed"], [true, null]]);
  assert.equal((await h.agent(id, "requestRecord", submitted.thinkRunId)).documentReads.length, 1);
});

for (const fault of ["throw", "stall"]) test(`a reader call that ${fault === "throw" ? "fails in transport" : "never answers"} stays charged as uncertain and nothing else runs in the turn`, async (t) => {
  const { h, create, add, submit } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_THINK_WORKSPACE_PROFILE: "extended" });
  const { id } = await create(`Synthetic reader ${fault}`);
  const path = `/cases/${id}`;
  await add(path, "dal-release-memo.pdf", await readFile(new URL("../../evals/clinical-originals/dal-release-memo.pdf", import.meta.url)));
  await h.agent(id, "testReaderRpc", fault);
  if (fault === "stall") await h.agent(id, "testDeadlineNextStep", 1000);
  const page = { name: "readDocument", args: { source: "document-01", page: 1 } };
  await h.script([{ kind: "tools", calls: Array(3).fill(page) }, { kind: "tools", calls: [page] }, { kind: "text", text: "Evidence is incomplete." }]);
  const startedAt = Date.now();
  const submitted = await submit(path, "Read the memo three times.");
  const results = await h.until(async () => {
    const all = await h.agent(id, "testReadResults");
    return all.length >= 3 ? all : null;
  }, 8000);
  if (fault === "stall") assert.ok(Date.now() - startedAt < 2500, "the unanswered call is released at the turn deadline");
  const first = results.slice(0, 3).map((result) => result.output);
  const uncertain = first.filter((output) => output?.executed === true);
  assert.equal(uncertain.length, 1, JSON.stringify(first));
  assert.equal(uncertain[0].uncertain, true);
  assert.match(uncertain[0].detail, /execution state unknown/);
  // A transport failure closes the lane at once; an unanswered call is released at the deadline, which is then the refusal reason.
  assert.deepEqual(first.filter((output) => output?.executed === false).map((output) => output.refusal), fault === "throw" ? ["reader_closed", "reader_closed"] : ["deadline", "deadline"]);
  assert.equal(await h.agent(id, "testReaderCalls"), 1, "nothing else is handed to the reader");
  if (fault === "throw") {
    // The next model step's read finds the lane still closed and is refused uncharged.
    const later = await h.until(async () => {
      const all = await h.agent(id, "testReadResults");
      return all.length >= 4 ? all : null;
    });
    assert.deepEqual([later[3].output.executed, later[3].output.refusal], [false, "reader_closed"]);
  }
  const record = await h.agent(id, "requestRecord", submitted.thinkRunId);
  assert.equal(record.documentReads.length, 1, "the uncertain selection stays charged");
  assert.match(record.documentReads[0].failure, /execution state unknown/);
});

test("cancellation while reads are queued charges only the started selection and a partial reply is never served as complete", async (t) => {
  const { h, request, create, add, submit, history } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_THINK_WORKSPACE_PROFILE: "extended" });
  const { id } = await create("Synthetic cancellation");
  const path = `/cases/${id}`;
  await add(path, "dal-release-memo.pdf", await readFile(new URL("../../evals/clinical-originals/dal-release-memo.pdf", import.meta.url)));
  await h.agent(id, "testReadDelay", 2000);
  const page = { name: "readDocument", args: { source: "document-01", page: 1 } };
  await h.script([{ kind: "tools", calls: Array(4).fill(page), commentary: "Partial assistant text before cancellation." }, { kind: "text", text: "never sent" }]);
  const submitted = await submit(path, "Read the memo four times.");
  await h.until(async () => (await h.agent(id, "requestRecord", submitted.thinkRunId))?.documentReads.length === 1 || null);
  await h.agent(id, "cancelSubmission", submitted.submission.submissionId);
  await h.until(async () => (await h.ledger(id)).runs.find((run) => run.runId === submitted.thinkRunId && run.settled) || null);
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const record = await h.agent(id, "requestRecord", submitted.thinkRunId);
  assert.equal(record.outcome, "aborted");
  assert.equal(record.cost_known, 1, "the first call's usage is known, so the run settles");
  assert.equal(record.documentReads.length, 1);
  assert.equal(await h.agent(id, "testReaderCalls"), 1, "no queued selection reached the reader after cancellation");
  assert.equal((await h.calls()).length, 1);
  const turn = (await history(path)).find((entry) => entry.runId === submitted.thinkRunId);
  assert.notEqual(turn.state, "answered");
  assert.equal((await request(`${path}/ask/${submitted.thinkRunId}/reply`)).status, 404, "an aborted partial reply is not a complete answer");
});

test("a settled reply longer than the preview is labelled as a preview and retrievable in full without a model call", async (t) => {
  const { h, request, json, create, add, submit, finish } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const { id } = await create("Synthetic long reply");
  const path = `/cases/${id}`;
  await add(path, "dal-release-memo.pdf", await readFile(new URL("../../evals/clinical-originals/dal-release-memo.pdf", import.meta.url)));
  const long = Array.from({ length: 120 }, (_, i) => `Line ${String(i + 1).padStart(3, "0")}: synthetic follow-up detail for the evaluator.`).join("\n") + "\nFinal sentence of the full reply.";
  assert.ok(long.length > 6000);
  await h.script([use("read", { path: "sources.txt" }), { kind: "text", text: long }]);
  const submitted = await submit(path, "Send the full brief.");
  const turn = await finish(path, submitted);
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  await h.until(async () => (await h.ledger(id)).runs.find((run) => run.runId === submitted.thinkRunId)?.settled || null);
  assert.equal(turn.reply.length, 4000);
  assert.equal(turn.replyTruncated, true);
  assert.equal(turn.replyChars, long.length);
  const before = (await h.calls()).length;
  const full = await json(`${path}/ask/${submitted.thinkRunId}/reply`);
  assert.equal(full.text, long);
  assert.ok(full.text.startsWith(turn.reply));
  assert.equal(full.chars, long.length);
  assert.equal(full.sha256, createHash("sha256").update(long).digest("hex"));
  assert.deepEqual([full.runId, full.submissionId, full.outcome], [submitted.thinkRunId, turn.submissionId, "answered"]);
  assert.match(full.messageId, /./);
  assert.equal((await h.calls()).length, before, "retrieval makes no model call");
  // Authorization and case isolation: the route needs the Studio token and the run must belong to this case.
  const other = (await create("Other case")).id;
  assert.equal((await request(`${path}/ask/${submitted.thinkRunId}/reply`, "GET", undefined, false)).status, 401);
  assert.equal((await request(`/cases/${other}/ask/${submitted.thinkRunId}/reply`)).status, 404);
  assert.equal((await request(`${path}/ask/think-00000000-0000-4000-8000-000000000000/reply`)).status, 404);
  // Exact routes: malformed reply paths never fall through to the transcript, usage or submission views.
  // Empty segments are malformed: "/ask//reply" and "/ask//transcript" never collapse into "/ask/reply" or "/ask/transcript".
  for (const bad of ["transcript/reply", "usage/reply", "history/reply", "think-bad/reply", `${submitted.thinkRunId}/other`,
    `${submitted.thinkRunId}/reply/extra`, "transcript/x", "usage/x", "/reply", "/transcript", "/usage", "/history",
    `/${submitted.thinkRunId}/reply`, `${submitted.thinkRunId}//reply`, `${submitted.thinkRunId}/reply/`, "transcript/"]) {
    const response = await request(`${path}/ask/${bad}`);
    assert.equal(response.status, 404, bad);
    assert.doesNotMatch(await response.text(), /transcript|usage|Final sentence/, bad);
  }
  assert.equal((await request(`${path}/ask/transcript`)).status, 200, "the exact transcript route still works");
  assert.equal((await request(`${path}/ask//reply`, "GET", undefined, false)).status, 401, "authentication still precedes routing");
  assert.equal((await request(`/cases//${id}/ask/transcript`)).status, 404);
  // A later turn pushes this reply out of the hydrated in-memory view; the durable session store still returns it exactly.
  await h.script([{ kind: "text", text: "A later, short reply." }]);
  const later = await submit(path, "Anything else?");
  await finish(path, later);
  await h.until(async () => (await h.ledger(id)).runs.find((run) => run.runId === later.thinkRunId)?.settled || null);
  const cached = await h.agent(id, "testShrinkMessageView");
  assert.ok(!cached.includes(full.messageId), "the older reply is outside the hydrated message view");
  const durable = await json(`${path}/ask/${submitted.thinkRunId}/reply`);
  assert.deepEqual([durable.text, durable.sha256, durable.messageId], [long, full.sha256, full.messageId]);
  // Recovery path: the same persisted state served by an echo deployment (Think disabled) returns the identical reply.
  const beforeEcho = (await h.calls()).length;
  await h.stop();
  const echo = await start({ ...modeVars("echo"), MIRA_STUDIO_TOKEN: token, AI_GATEWAY_ID: "gw-rt" }, h.persist);
  t.after(() => echo.stop());
  const status = await (await echo.worker.fetch("http://t/api/studio/status", { headers: { authorization: `Bearer ${token}` } })).json();
  assert.equal(status.thinkEnabled, false, JSON.stringify(status));
  const recovered = await echo.worker.fetch(`http://t/api/studio${path}/ask/${submitted.thinkRunId}/reply`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(recovered.status, 200, await recovered.clone().text());
  const again = await recovered.json();
  assert.deepEqual([again.text, again.sha256, again.messageId], [long, full.sha256, full.messageId]);
  assert.equal((await echo.calls()).length, beforeEcho, "the echo deployment makes no model call");
});

test("formatting-only production stays template-only but cannot waive evidence the brief cites", async (t) => {
  const { h, create, add, json, submit, finish } = await studio(t, { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true", MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const path = `/cases/${(await create("Synthetic production scope")).id}`;
  const tpl = "site-visit-follow-up-template.docx";
  await add(path, tpl, await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url)), "template");
  await add(path, "visit-evidence.txt", await readFile(new URL("../../evals/document-production/visit-evidence.txt", import.meta.url)), "evidence");
  const cites = { instructions: "Apply the house heading style. Dates come from visit-evidence.txt (source-02.txt).", files: [tpl], output: "styled.docx", previousProposal: null };
  const styleOnly = { ...cites, instructions: "Apply the house heading style to every heading. Change no text.", formattingOnly: true };
  await h.script([use("read", { path: "sources.txt" }), use("read", { path: "source-02.txt" }), use("proposeDocument", cites),
    use("proposeDocument", { ...cites, formattingOnly: true }), use("proposeDocument", styleOnly), { kind: "text", text: "Formatting brief saved." }]);
  const turn = await finish(path, await submit(path, "Restyle the follow-up template headings."));
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  assert.deepEqual(turn.activity.filter((event) => event.tool === "proposeDocument").map((event) => event.ok), [false, false, true]);
  const outputs = (await h.calls()).at(-1).inputs.body.input.filter((item) => item.type === "function_call_output").map((item) => item.output);
  const [evidence, contradiction, saved] = outputs.slice(2).map((output) => JSON.parse(output));
  assert.equal(evidence.error, "evidence_not_authorized");
  assert.deepEqual(evidence.inputScope.citedInBriefNotGiven, ["visit-evidence.txt"]);
  assert.equal(contradiction.error, "formatting_only_cites_evidence", "formattingOnly does not waive cited, omitted evidence");
  assert.equal(saved.inputScope.formattingOnly, true);
  const [proposal] = (await json(`${path}/document-production`)).proposals;
  assert.equal(proposal.formattingOnly, true);
  assert.deepEqual(proposal.scope, { inspectedNotAuthorized: ["visit-evidence.txt"] }, "the owner sees the evidence Think read but withheld");
  assert.deepEqual(proposal.files.map((file) => file.name), [tpl]);
  const { sha256: digest, productionRunId: _run, started: _started, state: _state, retryable: _retryable, ...content } = proposal;
  assert.equal(createHash("sha256").update(JSON.stringify(content)).digest("hex"), digest, "the owner approves the scope annotation inside the digest");
});

for (const order of ["before", "after"]) test(`a read issued in the same native batch ${order} the proposal counts toward its evidence scope`, async (t) => {
  const { h, create, add, submit, finish } = await studio(t, { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true", MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const path = `/cases/${(await create("Synthetic batch scope")).id}`;
  const tpl = "site-visit-follow-up-template.docx";
  await add(path, tpl, await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url)), "template");
  await add(path, "visit-evidence.txt", await readFile(new URL("../../evals/document-production/visit-evidence.txt", import.meta.url)), "evidence");
  const propose = { name: "proposeDocument", args: { instructions: "Complete the follow-up letter.", files: [tpl], output: "letter.docx", previousProposal: null } };
  const read = { name: "read", args: { path: "source-02.txt" } };
  await h.script([use("read", { path: "sources.txt" }), { kind: "tools", calls: order === "before" ? [read, propose] : [propose, read] }, { kind: "text", text: "done" }]);
  const turn = await finish(path, await submit(path, "Prepare the follow-up letter."));
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  const outputs = (await h.calls()).at(-1).inputs.body.input.filter((item) => item.type === "function_call_output").map((item) => item.output);
  const proposal = JSON.parse(outputs.find((output) => output.includes("inputScope")));
  assert.equal(proposal.error, "evidence_not_authorized", JSON.stringify(proposal));
  assert.deepEqual(proposal.inputScope.inspectedByThinkNotGiven, ["visit-evidence.txt"]);
});

for (const alias of ["././source-02.txt", "sub/../source-02.txt", ".//source-02.txt"]) test(`an evidence read through the equivalent path ${alias} counts as inspecting its canonical source`, async (t) => {
  const { h, create, add, submit, finish } = await studio(t, { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true", MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const path = `/cases/${(await create("Synthetic path scope")).id}`;
  const tpl = "site-visit-follow-up-template.docx";
  await add(path, tpl, await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url)), "template");
  await add(path, "visit-evidence.txt", await readFile(new URL("../../evals/document-production/visit-evidence.txt", import.meta.url)), "evidence");
  await h.script([use("read", { path: alias }),
    use("proposeDocument", { instructions: "Complete the follow-up letter.", files: [tpl], output: "letter.docx", previousProposal: null }), { kind: "text", text: "done" }]);
  const turn = await finish(path, await submit(path, "Prepare the follow-up letter."));
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  const outputs = (await h.calls()).at(-1).inputs.body.input.filter((item) => item.type === "function_call_output").map((item) => item.output);
  assert.doesNotMatch(outputs[0], /outside|not found|ENOENT/i, "the equivalent path was accepted and read");
  const output = JSON.parse(outputs[1]);
  assert.equal(output.error, "evidence_not_authorized", JSON.stringify(output));
  assert.deepEqual(output.inputScope.inspectedByThinkNotGiven, ["visit-evidence.txt"]);
});

test("a read refused outside the turn's own root never counts as an inspection", async (t) => {
  const { h, create, add, submit, finish } = await studio(t, { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true", MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const path = `/cases/${(await create("Synthetic path isolation")).id}`;
  const tpl = "site-visit-follow-up-template.docx";
  await add(path, tpl, await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url)), "template");
  await add(path, "visit-evidence.txt", await readFile(new URL("../../evals/document-production/visit-evidence.txt", import.meta.url)), "evidence");
  await h.script([use("read", { path: "/workspace/timeline-inputs/think-00000000-0000-4000-8000-000000000000/source-02.txt" }),
    use("read", { path: "../source-02.txt" }),
    use("proposeDocument", { instructions: "Complete the follow-up letter.", files: [tpl], output: "letter.docx", previousProposal: null }), { kind: "text", text: "done" }]);
  const turn = await finish(path, await submit(path, "Prepare the follow-up letter."));
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  const outputs = (await h.calls()).at(-1).inputs.body.input.filter((item) => item.type === "function_call_output").map((item) => item.output);
  assert.match(outputs[0], /outside/i, "another run's root is refused by the confined tool");
  assert.match(outputs[1], /outside/i, "a path escaping the root is refused by the confined tool");
  const output = JSON.parse(outputs[2]);
  assert.ok(output.proposalId, JSON.stringify(output));
  assert.deepEqual(output.inputScope.inspectedByThinkNotGiven, []);
});

test("a saved proposal that withholds cited evidence cannot start the Writer and keeps its digest; a valid formatting-only proposal still starts", async (t) => {
  const { h, create, add, json, submit, finish } = await studio(t, { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true", MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const { id } = await create("Synthetic execution scope");
  const path = `/cases/${id}`;
  const tpl = "site-visit-follow-up-template.docx";
  await add(path, tpl, await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url)), "template");
  await add(path, "visit-evidence.txt", await readFile(new URL("../../evals/document-production/visit-evidence.txt", import.meta.url)), "evidence");
  const styleOnly = { instructions: "Apply the house heading style to every heading. Change no text.", files: [tpl], output: "styled.docx", previousProposal: null, formattingOnly: true };
  await h.script([use("read", { path: "sources.txt" }), use("read", { path: "source-02.txt" }), use("proposeDocument", styleOnly), { kind: "text", text: "Formatting brief saved." }]);
  const turn = await finish(path, await submit(path, "Restyle the follow-up template headings."));
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  await h.until(async () => (await h.ledger(id)).runs.find((run) => run.runId === turn.runId)?.settled || null);
  const route = `${path}/document-production`;
  const start = async (proposal, code) => {
    const r = await h.worker.fetch(`http://t/api/studio${route}/${proposal.runId}`, { method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-local-production-phase": "writer" },
      body: JSON.stringify({ sha256: proposal.sha256, reviewed: true, confirmPaid: true }) });
    const result = await r.json();
    assert.equal(r.status, code, JSON.stringify(result));
    return result;
  };
  const digestOf = ({ sha256: _sha, productionRunId: _run, started: _started, state: _state, retryable: _retryable, ...content }) =>
    createHash("sha256").update(JSON.stringify(content)).digest("hex");
  // Valid formatting-only work passes the evidence-scope check and reaches the specialist start (refused there only because no fixture exists).
  const [valid] = (await json(route)).proposals;
  assert.deepEqual(valid.scope, { inspectedNotAuthorized: ["visit-evidence.txt"] });
  assert.equal((await start(valid, 403)).status, "not_started");
  // Proposals as an earlier build stored them, before the save-time check: no scope annotation and a brief citing withheld evidence.
  for (const [brief, reason] of [
    [{ instructions: "Apply the house style. Visit dates come from visit-evidence.txt (source-02.txt).", output: "styled.docx", previousProposal: null, formattingOnly: true }, "formatting_only_cites_evidence"],
    [{ instructions: "Complete the letter. Visit dates come from visit-evidence.txt.", output: "styled.docx", previousProposal: null }, "evidence_not_authorized"]
  ]) {
    const sha256 = await h.post(`/t/ledger-proposal/${id}`, { runId: valid.runId, brief });
    const [legacy] = (await json(route)).proposals;
    assert.equal(legacy.sha256, sha256);
    assert.equal(digestOf(legacy), sha256, "the legacy digest rule is reproduced");
    assert.equal(legacy.scope, undefined);
    const refused = await start(legacy, 409);
    assert.equal(refused.reason, reason, JSON.stringify(refused));
    assert.deepEqual(refused.citedInBriefNotGiven, ["visit-evidence.txt"]);
    assert.deepEqual(refused.inspectedByThinkNotGiven, ["visit-evidence.txt"]);
    const [after] = (await json(route)).proposals;
    assert.deepEqual(after, legacy, "the stored proposal and its digest are unchanged");
    assert.equal(after.started, false);
    assert.equal((await h.ledger(id)).runs.filter((run) => run.role === "writer" && run.productionSha256 === sha256).length, 0, "nothing was reserved");
  }
});

test("Writer admission fails closed when the evidence-scope lookup cannot complete, including for alias and inspection contradictions", async (t) => {
  const { h, create, add, json, submit, finish } = await studio(t, { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true", MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const { id } = await create("Synthetic fail-closed admission");
  const path = `/cases/${id}`;
  const tpl = "site-visit-follow-up-template.docx";
  await add(path, tpl, await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url)), "template");
  await add(path, "visit-evidence.txt", await readFile(new URL("../../evals/document-production/visit-evidence.txt", import.meta.url)), "evidence");
  const styleOnly = { instructions: "Apply the house heading style to every heading. Change no text.", files: [tpl], output: "styled.docx", previousProposal: null, formattingOnly: true };
  await h.script([use("read", { path: "sources.txt" }), use("read", { path: "source-02.txt" }), use("proposeDocument", styleOnly), { kind: "text", text: "Formatting brief saved." }]);
  const turn = await finish(path, await submit(path, "Restyle the follow-up template headings."));
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  await h.until(async () => (await h.ledger(id)).runs.find((run) => run.runId === turn.runId)?.settled || null);
  const route = `${path}/document-production`;
  const start = async (proposal, code) => {
    const r = await h.worker.fetch(`http://t/api/studio${route}/${proposal.runId}`, { method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-local-production-phase": "writer" },
      body: JSON.stringify({ sha256: proposal.sha256, reviewed: true, confirmPaid: true }) });
    const result = await r.json();
    assert.equal(r.status, code, JSON.stringify(result));
    return result;
  };
  const writers = async () => (await h.ledger(id)).runs.filter((run) => run.role === "writer").length;
  const unverified = async (proposal, fault) => {
    await h.agent(id, "testScopeLookup", fault);
    const before = await writers();
    const refused = await start(proposal, 503);
    assert.equal(refused.reason, "evidence_scope_unverified", JSON.stringify(refused));
    assert.match(refused.error, /could not be verified/);
    assert.equal(await writers(), before, `nothing is reserved when the lookup ${fault === "null" ? "finds no record" : "throws"}`);
    await h.agent(id, "testScopeLookup", null);
  };
  // A legitimate formatting-only proposal is refused only while validation cannot complete, and starts once it can.
  const [valid] = (await json(route)).proposals;
  for (const fault of ["throw", "null"]) await unverified(valid, fault);
  assert.equal((await start(valid, 403)).status, "not_started", "validated formatting-only work reaches the specialist start");
  // Contradictions a filename-only check would miss: the brief names only the catalog alias, or names nothing while the turn inspected evidence.
  for (const [brief, reason, cited] of [
    [{ instructions: "Apply the house style. Visit dates come from source-02.txt.", output: "styled.docx", previousProposal: null, formattingOnly: true }, "formatting_only_cites_evidence", ["visit-evidence.txt"]],
    [{ instructions: "Complete the follow-up letter.", output: "styled.docx", previousProposal: null }, "evidence_not_authorized", []]
  ]) {
    const sha256 = await h.post(`/t/ledger-proposal/${id}`, { runId: valid.runId, brief });
    const [legacy] = (await json(route)).proposals;
    assert.equal(legacy.sha256, sha256);
    for (const fault of ["throw", "null"]) await unverified(legacy, fault);
    const before = await writers();
    const refused = await start(legacy, 409);
    assert.equal(refused.reason, reason, JSON.stringify(refused));
    assert.deepEqual(refused.citedInBriefNotGiven, cited);
    assert.deepEqual(refused.inspectedByThinkNotGiven, ["visit-evidence.txt"], "the recorded inspection is found");
    assert.equal(await writers(), before);
    const [after] = (await json(route)).proposals;
    assert.deepEqual(after, legacy, "the stored proposal and its digest are unchanged");
  }
});

async function productionCase(t, title, variables = {}) {
  const s = await studio(t, { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true", MIRA_THINK_ORIGINALS_ENABLED: "true", ...variables });
  const { id } = await s.create(title);
  const path = `/cases/${id}`;
  const tpl = "site-visit-follow-up-template.docx";
  await s.add(path, tpl, await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url)), "template");
  await s.add(path, "visit-evidence.txt", await readFile(new URL("../../evals/document-production/visit-evidence.txt", import.meta.url)), "evidence");
  const route = `${path}/document-production`;
  const start = async (proposal, code, extra = {}) => {
    const r = await s.h.worker.fetch(`http://t/api/studio${route}/${proposal.proposalId ?? proposal.runId}`, { method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-local-production-phase": "writer" },
      body: JSON.stringify({ sha256: proposal.sha256, reviewed: true, confirmPaid: true, ...extra }) });
    const result = await r.json();
    if (code !== undefined) assert.equal(r.status, code, JSON.stringify(result));
    return { ...result, http: r.status };
  };
  const digestOf = ({ sha256: _sha, productionRunId: _run, started: _started, state: _state, retryable: _retryable, ...content }) =>
    createHash("sha256").update(JSON.stringify(content)).digest("hex");
  const writers = async () => (await s.h.ledger(id)).runs.filter((run) => run.role === "writer");
  return { ...s, id, path, tpl, route, start, digestOf, writers };
}

for (const scenario of [
  { name: "accepts the previously oversized continuation", repetitions: 3200, finish: "completed" },
  { name: "refuses a continuation above 128,000 before dispatch", repetitions: 13000, error: /input too large \(about \d+ tokens; limit 128000\)/ },
  { name: "preserves known spend after a failed HTTP 200 stream", repetitions: 0, finish: "failed", error: /failed/ }
]) test(`standard Sol ${scenario.name}`, async (t) => {
  const vars = modeVars("product-think", { experimentId: "rt", capUsd: "4.00", model: "openai/gpt-6.2-sol", unifiedBilling: true, writerCaseUsd: "6.00" });
  const { h, id, json, submit, finish, path, tpl, route, writers } = await productionCase(t, "Synthetic Sol continuation", {
    ...vars, MIRA_THINK_BYOK_ALIAS: ""
  });
  const commentary = "Synthetic commentary. ".repeat(scenario.repetitions);
  await h.script([
    use("proposeDocument", { instructions: "Draft the follow-up letter from the synthetic visit evidence.", files: [tpl, "visit-evidence.txt"],
      output: "synthetic-follow-up.docx", previousProposal: null }, { commentary }),
    ...(scenario.finish ? [{ kind: "text", text: "The proposal is ready.", terminal: scenario.finish, usage: { p: 14650, c: 678 } }] : [])
  ]);
  const run = await submit(path, "Prepare a synthetic follow-up letter.");
  const turn = await finish(path, run);
  assert.equal(turn.state, scenario.error ? "failed" : "answered");
  const record = await h.agent(id, "requestRecord", run.thinkRunId);
  const outcome = scenario.error ? "error" : "answered";
  assert.equal(record.outcome, outcome);
  assert.equal(record.cost_known, 1);
  assert.deepEqual(record.calls.map(({ state, finishReason }) => [state, finishReason]),
    scenario.finish ? [["usage", "completed"], ["usage", scenario.finish]] : [["usage", "completed"]]);
  for (const ledgerId of [id, "experiment-rt"]) {
    const settled = await h.until(async () => (await h.ledger(ledgerId)).runs.find((row) => row.runId === run.thinkRunId && row.settled));
    assert.ok(settled.outcome === outcome && settled.spentUsd > 0 && !settled.uncertain);
  }
  const calls = await h.calls();
  assert.equal(calls.length, scenario.finish ? 2 : 1);
  const [proposal] = (await json(route)).proposals;
  if (scenario.finish) {
    const results = calls[1].inputs.body.input.filter((item) => item.type === "function_call_output");
    assert.equal(results.length, 1);
    const [result] = results;
    assert.equal(JSON.parse(result.output).proposalId, proposal.proposalId ?? proposal.runId);
  }
  assert.equal(proposal.productionRunId, null);
  assert.deepEqual(await writers(), []);
  const approval = `${route}/${proposal.proposalId ?? proposal.runId}`;
  if (scenario.error) {
    const submission = await h.until(async () => {
      const inspection = await h.agent(id, "inspectSubmission", turn.submissionId);
      return inspection?.status === "error" ? inspection : null;
    });
    assert.match(submission.error, scenario.error);
    assert.equal(proposal.state, "unavailable");
    await json(approval, "POST", { sha256: proposal.sha256, reviewed: true, confirmPaid: false }, 409);
    assert.deepEqual(await writers(), []);
  } else {
    const body = calls[1].inputs.body;
    const estimate = Math.ceil(JSON.stringify(body).length / 2);
    assert.ok(estimate > 32_743 && estimate <= 128_000, `estimated input: ${estimate}`);
    assert.equal(record.calls[1].estInput, estimate);
    assert.ok(body.tools.some((tool) => tool.name === "proposeDocument" && tool.parameters));
    const status = await json("/status");
    const expected = { experimentId: "rt", capUsd: 4, model: vars.MIRA_THINK_MODEL, billing: "unified", writerCaseUsd: 6 };
    assert.deepEqual(violations("product-think", status, expected), []);
    const oldStatus = { ...status, thinkWorkspaceProfile: { ...status.thinkWorkspaceProfile, maxInputTokensPerCall: 32_000 } };
    assert.match(violations("product-think", oldStatus, expected).join(), /Workspace profile/);
    assert.equal(proposal.state, "pending");
    await json(approval, "POST", { sha256: proposal.sha256, reviewed: false, confirmPaid: false }, 409);
    assert.deepEqual(await writers(), []);
    await h.post("/t/production-fixture", { docx: (await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url))).toString("base64") });
    const admitted = await json(approval, "POST", { sha256: proposal.sha256, reviewed: true, confirmPaid: false }, 202);
    const writer = await h.until(async () => (await writers()).find((row) => row.runId === admitted.runId && row.settled));
    assert.equal(writer.spentUsd, 0, "the approved Writer is simulated");
    assert.equal((await json(route)).proposals[0].state, "completed");
  }
});

test("one Think turn saves up to three independent proposals, each bound to its own output, files and digest", async (t) => {
  const { h, json, submit, finish, request, path, tpl, route, start, digestOf, writers } = await productionCase(t, "Synthetic multiple proposals");
  const letter = { instructions: "Draft the site-facing follow-up letter from the visit evidence.", files: [tpl, "visit-evidence.txt"], output: "site-letter.docx", previousProposal: null };
  const handoff = { instructions: "Draft the internal CRA handoff from the visit evidence.", files: ["visit-evidence.txt"], output: "cra-handoff.docx", previousProposal: null };
  const summary = { instructions: "Draft a one-page internal summary from the visit evidence.", files: [tpl, "visit-evidence.txt"], output: "summary.docx", previousProposal: null };
  await h.script([use("read", { path: "source-02.txt" }), use("proposeDocument", letter), use("proposeDocument", handoff),
    use("proposeDocument", { ...summary, output: "SITE-LETTER.docx" }), use("proposeDocument", letter), use("proposeDocument", summary),
    use("proposeDocument", { ...summary, output: "fourth.docx" }), { kind: "text", text: "Three production briefs are ready for owner review." }]);
  const turn = await finish(path, await submit(path, "Prepare the site letter and the internal handoff."));
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  const outputs = (await h.calls()).at(-1).inputs.body.input.filter((item) => item.type === "function_call_output").slice(1).map((item) => JSON.parse(item.output));
  const [first, second, conflict, repeat, third, fourth] = outputs;
  assert.equal(first.proposalId, turn.runId, "the first proposal keeps the historical identity");
  assert.equal(second.proposalId, `${turn.runId}-p2`);
  assert.equal(conflict.error, "Another proposal in this turn already uses this output name");
  assert.deepEqual([repeat.proposalId, repeat.sha256], [first.proposalId, first.sha256], "an identical repeat returns the saved proposal");
  assert.equal(third.proposalId, `${turn.runId}-p3`);
  assert.equal(fourth.error, "At most 3 production proposals per turn");
  await h.until(async () => (await h.ledger(path.split("/").at(-1))).runs.find((run) => run.runId === turn.runId)?.settled || null);
  const proposals = (await json(route)).proposals;
  assert.deepEqual(proposals.map((proposal) => proposal.output), ["site-letter.docx", "cra-handoff.docx", "summary.docx"]);
  assert.equal(Object.hasOwn(proposals[0], "proposalId"), false, "the first slot has exactly the historical record shape");
  assert.deepEqual(proposals.slice(1).map((proposal) => proposal.proposalId), [`${turn.runId}-p2`, `${turn.runId}-p3`]);
  for (const proposal of proposals) assert.equal(digestOf(proposal), proposal.sha256, "each digest recomputes from the owner's view");
  assert.equal(new Set(proposals.map((proposal) => proposal.sha256)).size, 3);
  // Approval binds to the exact proposal: another proposal's digest is refused.
  await start({ ...proposals[1], sha256: proposals[0].sha256 }, 409);
  await h.post("/t/production-fixture", { docx: (await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url))).toString("base64") });
  await h.post("/t/production-refuse", { output: "summary.docx" });
  // Duplicate confirmations of one proposal race: one Writer run, and both callers see it.
  const [a1, a2] = await Promise.all([start(proposals[0]), start(proposals[0])]);
  assert.deepEqual([a1.http, a2.http], [202, 202], JSON.stringify([a1, a2]));
  assert.equal(a1.runId, turn.runId.slice("think-".length), "the first slot keeps the historical Writer run ID");
  assert.equal(a2.runId, a1.runId);
  const b = await start(proposals[1], 202);
  assert.match(b.runId, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(b.runId, a1.runId);
  assert.equal((await start(proposals[1], 202)).runId, b.runId, "a repeated confirmation replays the recorded Writer run");
  const c = await start(proposals[2], 403);
  assert.equal(c.status, "not_started", "a sibling's failure is its own");
  const runs = await writers();
  assert.deepEqual(runs.map((run) => run.productionProposalId).sort(), [turn.runId, `${turn.runId}-p2`, `${turn.runId}-p3`].sort());
  assert.equal(runs.filter((run) => run.productionProposalId === turn.runId).length, 1, "one Writer run for the duplicated confirmation");
  const after = (await json(route)).proposals;
  assert.deepEqual(after.map((proposal) => proposal.state), ["completed", "completed", "not_started"]);
  assert.equal(after[2].retryable, true);
  for (const [proposal, run] of [[after[0], a1], [after[1], b]]) {
    assert.equal(proposal.productionRunId, run.runId);
    const artifact = await request(`${path}/runs/${run.runId}/artifacts/${proposal.output}`);
    assert.equal(artifact.status, 200, `${proposal.output} is retrievable on its own`);
  }
  assert.deepEqual(after.map(digestOf), after.map((proposal) => proposal.sha256), "digests are unchanged by execution");
});

test("overlapping Writer starts for two proposals are admitted against one case budget", async (t) => {
  // $1.40 per case less the $0.20 protected for Think leaves room for one $1.00 Writer run, not two.
  const { h, json, submit, finish, path, tpl, route, start, writers } = await productionCase(t, "Synthetic production budget", { MIRA_BUDGET_TASK_USD: "1.40" });
  const brief = (output) => ({ instructions: `Draft ${output} from the visit evidence.`, files: [tpl, "visit-evidence.txt"], output, previousProposal: null });
  await h.script([use("proposeDocument", brief("one.docx")), use("proposeDocument", brief("two.docx")), { kind: "text", text: "Two briefs saved." }]);
  const turn = await finish(path, await submit(path, "Prepare two documents."));
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  await h.until(async () => (await h.ledger(path.split("/").at(-1))).runs.find((run) => run.runId === turn.runId)?.settled || null);
  await h.post("/t/production-fixture", { docx: (await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url))).toString("base64") });
  const proposals = (await json(route)).proposals;
  assert.equal(proposals.length, 2);
  await h.post("/t/production-hold");
  const results = await Promise.all(proposals.map((proposal) => start(proposal)));
  assert.deepEqual(results.map((result) => result.http).sort(), [202, 402], JSON.stringify(results));
  assert.equal(results.find((result) => result.http === 402).reason, "budget_exhausted");
  const runs = await writers();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].reservedUsd, 1);
});

test("a Sol primary-agent turn uses Sol for every call, records its settings, settles at Sol rates and stays recoverable after a Luna deployment", async (t) => {
  const solMode = { workspace: true, originals: true, extendedProfile: true, model: "openai/gpt-6.2-sol", byokAlias: "default", experimentId: "rt-sol", capUsd: 4 };
  const { h, json, create, add, submit, finish } = await studio(t, modeVars("think", solMode));
  const status = await json("/status");
  assert.deepEqual([status.thinkModel, status.thinkWorkspaceEnabled, status.thinkRequestUsd, status.thinkBudgetUsd, status.thinkWorkspaceProfile.requestUsd],
    ["openai/gpt-6.2-sol", true, 2, 4, 2]);
  const { id } = await create("Synthetic Sol turn");
  const path = `/cases/${id}`;
  await add(path, "dal-release-memo.pdf", await readFile(new URL("../../evals/clinical-originals/dal-release-memo.pdf", import.meta.url)));
  await h.script([use("read", { path: "sources.txt" }), use("readDocument", { source: "document-01", page: 1 }),
    { kind: "text", text: "Written sponsor release is required." }]);
  const submitted = await submit(path, "Read the memo and send the brief.");
  const turn = await finish(path, submitted);
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  const calls = await h.calls();
  assert.equal(calls.length, 3);
  assert.ok(calls.every((call) => call.inputs.body.model === "gpt-6.2-sol" && call.inputs.body.reasoning?.effort === "low"), "the selected model throughout");
  const record = await h.agent(id, "requestRecord", submitted.thinkRunId);
  assert.equal(record.model, "openai/gpt-6.2-sol");
  const config = typeof record.config === "string" ? JSON.parse(record.config) : record.config;
  assert.deepEqual([config.vendorModel, config.route, config.requestUsd, config.maxSteps, config.maxOriginalReads, config.maxInputTokensPerCall, config.maxOutputTokens, config.durationMs, config.reasoningEffort],
    ["gpt-6.2-sol", "openai-responses", 2, 24, 16, 80000, 4096, 240000, "low"]);
  assert.match(config.cacheRetention, /^30m/);
  assert.equal(record.documentReads.length, 1, "the reader authorized the read against the $2.00 Sol reservation");
  assert.equal(record.documentReads[0].failure, null);
  // Settlement at Sol rates from each call's own usage; the ledgers hold the same known cost.
  const sol = { input: 2, cached: 0.1, write: 2.5, output: 10 };
  const expected = record.calls.reduce((n, c) => n + ((c.inputTokens - c.cachedInputTokens - (c.cacheWriteTokens ?? 0)) * (c.cacheWriteTokens === null || c.cacheWriteTokens === undefined ? sol.write : sol.input)
    + c.cachedInputTokens * sol.cached + (c.cacheWriteTokens ?? 0) * sol.write + c.outputTokens * sol.output) / 1e6, 0);
  assert.equal(record.cost_known, 1);
  assert.ok(Math.abs(record.cost_usd - expected) < 1e-12, `${record.cost_usd} vs ${expected}`);
  const settled = await h.until(async () => (await h.ledger(id)).runs.find((run) => run.runId === submitted.thinkRunId && run.settled) || null);
  assert.deepEqual([settled.reservedUsd, settled.outcome], [2, "answered"]);
  const reply = await json(`${path}/ask/${submitted.thinkRunId}/reply`);
  // A later deployment with Luna configured: the settled Sol run, its record and its full reply are unchanged and need no model call.
  await h.stop();
  const luna = await start({ ...modeVars("think", { ...solMode, model: "openai/gpt-6-luna", capUsd: 0.30, experimentId: "rt-sol" }), MIRA_STUDIO_TOKEN: token, AI_GATEWAY_ID: "gw-rt" }, h.persist);
  t.after(() => luna.stop());
  const get = async (p) => (await luna.worker.fetch(`http://t/api/studio${p}`, { headers: { authorization: `Bearer ${token}` } })).json();
  assert.equal((await get("/status")).thinkModel, "openai/gpt-6-luna");
  const again = await get(`${path}/ask/${submitted.thinkRunId}/reply`);
  assert.deepEqual([again.text, again.sha256], [reply.text, reply.sha256]);
  const kept = await luna.agent(id, "requestRecord", submitted.thinkRunId);
  assert.deepEqual([kept.model, kept.cost_usd, kept.settle_kind], ["openai/gpt-6.2-sol", record.cost_usd, "settle"]);
  assert.equal((await luna.calls()).length, calls.length, "recovery makes no model call (the fake log persists across the restart)");
});

test("inspections beyond the 40-row activity log still count toward the evidence scope", async (t) => {
  const { h, create, add, submit, finish } = await studio(t, { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true", MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const path = `/cases/${(await create("Synthetic activity cap")).id}`;
  const tpl = "site-visit-follow-up-template.docx";
  await add(path, tpl, await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url)), "template");
  await add(path, "visit-evidence.txt", await readFile(new URL("../../evals/document-production/visit-evidence.txt", import.meta.url)), "evidence");
  await h.script([{ kind: "tools", calls: Array(40).fill({ name: "read", args: { path: "sources.txt" } }) }, use("read", { path: "source-02.txt" }),
    use("proposeDocument", { instructions: "Complete the follow-up letter.", files: [tpl], output: "letter.docx", previousProposal: null }), { kind: "text", text: "done" }]);
  const turn = await finish(path, await submit(path, "Prepare the follow-up letter."));
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  assert.equal(turn.activity.length, 40, "the user-facing log is full before the evidence read");
  const output = JSON.parse((await h.calls()).at(-1).inputs.body.input.filter((item) => item.type === "function_call_output").at(-1).output);
  assert.equal(output.error, "evidence_not_authorized");
  assert.deepEqual(output.inputScope.inspectedByThinkNotGiven, ["visit-evidence.txt"]);
});

test("SIM-KESTREL company fixtures register as one coherent case under the extended profile", async (t) => {
  const { h, create, add, json, submit, finish } = await studio(t, { MIRA_THINK_ORIGINALS_ENABLED: "true", MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true",
    MIRA_THINK_WORKSPACE_PROFILE: "extended" });
  const path = `/cases/${(await create("SIM-KESTREL")).id}`;
  const dir = "../../evals/company-knowledge/sim-kestrel/";
  const roles = [
    ["controlled-document-register.txt", "reference"], ["kst204-protocol-v3.0-excerpt.txt", "reference"], ["ks07-rmv04-visit-worksheet.txt", "evidence"],
    ["ks07-correspondence.txt", "evidence"], ["HCR_SOP_002_SMG_03_V2.1_20360115.pdf", "reference"], ["HCR_SOP_002_PMG_V3.0_20360115.pdf", "reference"],
    ["HCR_SOP_007_GN_06_V2.1_20360115.pdf", "reference"], ["HCR_SOP_001_SOS_V3.0_20360115.pdf", "reference"], ["HCR_MD_SOP_003_SMG_03_V1.2_20360601.pdf", "reference"],
    ["KST-204_Project_Management_Plan_v2.0.pdf", "reference"], ["Marlow_IRB_Policy_PD-04_v4.pdf", "reference"],
    ["T_CR_003_03_01_Monitoring_Visit_Report_V2.1.docx", "template"], ["T_CR_003_03_01_Monitoring_Visit_Report_V2.0.docx", "template"],
    ["T_CR_003_03_02_Protocol_Deviation_Log_V2.1.xlsx", "template"], ["T_CR_003_03_04_Monitoring_Follow-up_Letter_V2.1.docx", "template"], ["T_007_06_02_CAPA_V2.1.docx", "template"]
  ];
  for (const [name, role] of roles) await add(path, name, await readFile(new URL(dir + name, import.meta.url)), role);
  const mvr = "T_CR_003_03_01_Monitoring_Visit_Report_V2.1.docx";
  const production = { instructions: "Prepare the RMV-04 Monitoring Visit Report from the brief.", output: "kst204-ks07-rmv04-mvr.docx", previousProposal: null,
    files: [mvr, "ks07-rmv04-visit-worksheet.txt", "ks07-correspondence.txt", "kst204-protocol-v3.0-excerpt.txt"] };
  await h.script([use("read", { path: "sources.txt" }), use("read", { path: "source-01.txt" }), ...["clinical-core", "monitoring-follow-up", "issue-deviation-capa"].map((name) => use("activate_skill", { name })),
    use("read", { path: "source-03.txt" }), use("proposeDocument", production), { kind: "text", text: "Brief saved for review." }]);
  const turn = await finish(path, await submit(path, "Prepare the internal Monitoring Visit Report for RMV-04 at KS-07."));
  assert.equal(turn.state, "answered", JSON.stringify(turn));
  assert.ok(turn.activity.every((item) => item.ok), JSON.stringify(turn.activity));
  const catalogText = (await h.calls()).at(-1).inputs.body.input.filter((item) => item.type === "function_call_output")[0].output;
  for (const [name] of roles) assert.ok(catalogText.includes(name), `the model sees ${name} in sources.txt`);
  assert.match(catalogText, /"documentId":"document-16"/);
  assert.match(catalogText, /howToOpen/);
  const byName = Object.fromEntries(turn.sources.map((source) => [source.name, source]));
  assert.deepEqual(roles.slice(0, 4).map(([name]) => byName[name].alias), ["source-01.txt", "source-02.txt", "source-03.txt", "source-04.txt"]);
  for (const [name] of roles.slice(4)) assert.equal(byName[name].access, "original", name);
  assert.equal(byName["HCR_SOP_002_SMG_03_V2.1_20360115.pdf"].documentId, "document-05");
  const proposal = (await json(`${path}/document-production`)).proposals[0];
  assert.deepEqual(proposal.files.map((file) => [file.name, file.role, file.inspected]), [
    [mvr, "template", false], ["ks07-rmv04-visit-worksheet.txt", "evidence", true], ["ks07-correspondence.txt", "evidence", false], ["kst204-protocol-v3.0-excerpt.txt", "reference", false]]);
});

test("a settled partial workbook is available and supplies verified draft context to the follow-up", async (t) => {
  const { h, request, create, add, register, submit, finish } = await studio(t);
  const { id } = await create();
  const path = `/cases/${id}`;
  await add(path, "case-note.txt", Buffer.from("Synthetic test case"));
  await register(path, names[1]);
  await h.script([use("read", { path: "source-02.txt" }), use("buildWorkbook", workbook, { commentary: "x".repeat(65000) })]);
  const firstQuestion = "Create a tracker for the outstanding access action.";
  const run = await submit(path, firstQuestion);
  const turn = await finish(path, run);
  assert.equal(turn.state, "partial_completion", JSON.stringify({ ...turn, reply: turn.reply?.slice(0, 150) }));
  assert.equal((await h.calls()).length, 2);
  assert.ok(turn.artifact?.partial);
  for (const ledger of [await h.ledger(id), await h.ledger("experiment-rt")]) {
    assert.ok(ledger.runs.some((r) => r.runId === run.thinkRunId && r.settled && !r.uncertain && !r.unreconciled));
  }
  const download = await request(`${path}/runs/${run.thinkRunId}/artifacts/workbook.xlsx`);
  assert.equal(download.status, 200);
  await h.script([use("read", { path: "source-02.txt" }), { kind: "text", text: "The original evidence confirms the outstanding access action." }]);
  const next = await submit(path, "What evidence should close that action in the draft?");
  assert.equal((await finish(path, next)).state, "answered");
  const firstFollowupCall = (await h.calls())[2].inputs.body;
  const sent = JSON.stringify(firstFollowupCall);
  for (const text of [firstQuestion, "Previous turn outcome: partial completion", "final reply is unavailable", turn.artifact.downloadPath, download.headers.get("x-mira-sha256"), names[1], "source-02.txt"]) assert.ok(sent.includes(text), text);
  assert.ok(!firstFollowupCall.input.some((item) => item.role === "assistant"));
  assert.ok(!sent.includes("x".repeat(100)));
});

test("zero-dispatch releases return execution slots while active, dispatched and unknown usage occupy them", async (t) => {
  const { h, request, json, create, submit, finish } = await studio(t);
  const { id } = await create();
  const path = `/cases/${id}`;
  for (let i = 1; i <= 2; i++) {
    await h.agent(id, "testRejectNextTurn");
    const text = `Owner request refused before dispatch ${i}`;
    const run = await submit(path, text, `zero-${i}`);
    const turn = await finish(path, run);
    assert.equal(turn.state, "failed");
    assert.equal(turn.request, text);
    assert.equal(turn.occupiesSlot, false);
    assert.deepEqual((await json(`${path}/ask/request-status?key=zero-${i}`)).turn, turn);
    for (const ledger of [await h.ledger(id), await h.ledger("experiment-rt")]) {
      assert.ok(ledger.runs.some((r) => r.runId === run.thinkRunId && r.outcome === "not_started" && r.spentUsd === 0 && r.settled));
    }
  }
  assert.equal((await h.calls()).length, 0);
  // Slots are counted per conversation (the shared experiment ledger bounds spend only, kr-sol-1 2026-12-10): the two zero-dispatch releases
  // returned their slots, two dispatched runs occupy them (request_limit here), and another conversation is not refused by this one's count.
  // Separately, unknown usage occupies its slot and, outside company-test (where it is recorded but admits, owner 2026-12-11), blocks every
  // paid start in the shared envelope (unreconciled_usage) until reconciled. (Pilot.4 review: the 12-10 rewrite placed the unknown run before the count check, so the safeguard answered first.)
  const other = `/cases/${(await create("Second synthetic case")).id}`;
  const third = `/cases/${(await create("Third synthetic case")).id}`;
  await h.script([{ kind: "text", text: "Verified zero spend after dispatch.", usage: { p: 0, c: 0 }, delayMs: 1200 },
    { kind: "text", text: "Second verified zero spend.", usage: { p: 0, c: 0 } },
    { kind: "text", text: "Another conversation is admitted.", usage: { p: 0, c: 0 } },
    { kind: "text", text: "Unknown spend after dispatch.", terminal: "none", delayMs: 1200 }]);
  const one = await submit(path, "Dispatch the first execution slot.");
  await h.until(async () => (await h.calls()).length === 1);
  assert.equal((await finish(path, one)).occupiesSlot, true);
  const two = await submit(path, "Dispatch the second execution slot.", "second");
  assert.equal((await finish(path, two)).occupiesSlot, true);
  assert.match((await submit(path, "A third execution after settlement", "finished", 403)).reason, /request_limit/);
  const elsewhere = await submit(other, "A first request in another conversation.", "elsewhere");
  assert.equal((await finish(other, elsewhere)).state, "answered");
  const lost = await submit(other, "A request whose usage is never reported.", "lost");
  const unknown = await finish(other, lost);
  assert.equal(unknown.state, "uncertain_usage");
  assert.equal(unknown.occupiesSlot, true);
  assert.match((await submit(third, "Any paid start while spend is unknown.", "blocked", 403)).reason, /unreconciled_usage/);
  assert.equal((await h.calls()).length, 4);
});

test("Studio resolves an interrupted POST across reload, reusing the original key and dispatching once", async (t) => {
  const { h, request, json, create } = await studio(t);
  const { id } = await create();
  const status = await json("/status");
  const js = await readFile(new URL("../../src/studio/app.js.txt", import.meta.url), "utf8");
  const panelCode = js.slice(0, js.indexOf("(async function start()"));
  const storage = new Map(), posts = [];
  const downloads = [];
  const requestText = "Prepare the initial brief.";
  await h.script([{ kind: "text", text: "The initial brief was delivered." }]);
  const fetchStudio = async (method, path, body) => {
    if (method === "POST") {
      posts.push(body);
      if (posts.length === 1) return { ok: false, status: 502, data: null };
    }
    const response = await request(path, method, body);
    if (method === "POST") throw new Error("connection dropped after the server accepted the POST");
    return { ok: response.ok, status: response.status, data: await response.json() };
  };

  // Exercise the production case panel with minimal DOM and timer doubles and the actual local Studio routes.
  function reload() {
    class Element {
      nodeType = 1;
      children = [];
      isConnected = true;
      events = {};
      append(...nodes) { this.children.push(...nodes); }
      replaceChildren(...nodes) { this.children = nodes; }
      addEventListener(name, handler) { this.events[name] = handler; }
      setAttribute(name, value) { this[name] = value === "" ? true : value; }
      set textContent(value) { this.children = [{ textContent: value }]; }
      get textContent() { return this.children.map((child) => child.textContent).join(""); }
    }
    const timers = new Map();
    let timerId = 0;
    const [panel, renderTurn] = runInNewContext(`${panelCode}\nSTATUS = testStatus; apiJson = fetchStudio; refreshCase = async () => {}; download = recordDownload; [workspacePanel(caseId), workspaceTurn];`, {
      testStatus: status, fetchStudio, caseId: id, crypto, AbortSignal, recordDownload: (...args) => downloads.push(args),
      setTimeout: (callback) => { timers.set(++timerId, callback); return timerId; },
      clearTimeout: (key) => timers.delete(key),
      document: { getElementById: () => new Element(), createElement: (tag) => Object.assign(new Element(), { tag }),
        createTextNode: (textContent) => ({ nodeType: 3, textContent }) },
      sessionStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) }
    });
    const flatten = (node) => [node, ...(node.children || []).flatMap(flatten)];
    const control = (tag, text, root = panel) => flatten(root).find((node) => node.tag === tag && (text === undefined || node.textContent === text));
    const poll = async () => {
      const [next, callback] = timers.entries().next().value ?? [];
      if (callback) { timers.delete(next); await callback(); }
    };
    return { panel, control, renderTurn, poll, timers };
  }
  const initial = reload();
  await initial.poll();
  initial.control("textarea").value = requestText;
  const confirmExecution = (panel) => panel.control("label", "Luna 실행과 요청당 $0.10 예약을 확인합니다.").children.find((node) => node.tag === "input");
  confirmExecution(initial).checked = true;
  await initial.control("button", "Think에 요청").events.click();
  assert.equal(posts.length, 1);
  assert.equal((await h.calls()).length, 0);

  const recovering = reload();
  for (let i = 0; i < 4; i++) await recovering.poll();
  assert.equal(recovering.timers.size, 0);
  const retry = recovering.control("button", "동일 요청 다시 보내기");
  assert.equal(retry.hidden, false);
  assert.equal(retry.disabled, false);
  assert.equal(recovering.control("textarea").value, requestText);
  confirmExecution(recovering).checked = true;
  await retry.events.click();
  assert.equal(posts.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(posts[1])), JSON.parse(JSON.stringify(posts[0])));
  const path = `/cases/${id}/ask/request-status?key=${encodeURIComponent(posts[0].key)}`;
  assert.equal((await request(path, "GET", undefined, false)).status, 401);
  const other = await create("Unrelated case");
  assert.equal((await json(path.replace(id, other.id))).turn, null);
  const found = await h.until(async () => {
    const { turn } = await json(path);
    return turn?.state === "answered" ? turn : null;
  });
  assert.equal(found.request, requestText);
  assert.equal((await h.calls()).length, 1);
  assert.equal(storage.size, 0);
  const reopened = reload();
  await reopened.poll();
  assert.match(reopened.panel.textContent, /The initial brief was delivered/);
  assert.equal(reopened.control("button", "후속 요청 보내기").disabled, false);
  const casePath = `/cases/${id}`;
  const downloadPath = `${casePath}/runs/${found.runId}/artifacts/workbook.xlsx`;
  const draft = { ...found, reply: "Draft ready. [Download](sandbox:/workspace/workbook.xlsx)",
    artifact: { name: "workbook.xlsx", downloadPath: `/api/studio${downloadPath}` } };
  const panel = reopened.renderTurn(casePath, draft);
  assert.doesNotMatch(panel.textContent, /sandbox:/);
  reopened.control("button", "XLSX 다운로드", panel).events.click();
  assert.deepEqual(downloads, [[downloadPath, "workbook.xlsx"]]);
  const wrongRoute = reopened.renderTurn(casePath, { ...draft, artifact: { ...draft.artifact, downloadPath: "/api/studio/cases/unrelated" } });
  assert.equal(reopened.control("button", "XLSX 다운로드", wrongRoute), undefined);
  const failedWorkbook = reopened.renderTurn(casePath, { ...found, artifact: null, activity: [{ tool: "buildWorkbook", ok: false }] });
  assert.match(failedWorkbook.textContent, /응답 완료/);
  assert.match(failedWorkbook.textContent, /다운로드할 워크북이 없습니다/);
  assert.equal(reopened.control("button", "XLSX 다운로드", failedWorkbook), undefined);
});

test("S3: designated evidence, the verbatim request and an exact template binding reach the Writer, with a reservation audit that matches staging", async (t) => {
  const { h, create, add, json, finish } = await studio(t, { MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true", MIRA_THINK_ORIGINALS_ENABLED: "true" });
  const id = (await create("SIM-S3")).id;
  const path = `/cases/${id}`;
  const tpl = "site-visit-follow-up-template.docx", tpl2 = "second-template.docx";
  const template = await readFile(new URL(`../../evals/document-production/${tpl}`, import.meta.url));
  const evidence = await readFile(new URL("../../evals/document-production/visit-evidence.txt", import.meta.url));
  const extra = Buffer.from("Synthetic extra note for the S3 test.");
  await add(path, tpl, template, "template");
  await add(path, tpl2, template, "template");
  await add(path, "visit-evidence.txt", evidence, "evidence");
  await add(path, "extra-notes.txt", extra, "reference");
  const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const ask = (body, code) => json(`${path}/ask`, "POST", { task: "workspace", key: crypto.randomUUID(), text: "Prepare the letter.", ...body }, code);

  // F1: designation refusals happen before anything is booked, with the full list; nothing is trimmed.
  assert.deepEqual((await ask({ designated: ["visit-evidence.txt", "missing.txt"] }, 400)).files, ["missing.txt"]);
  assert.deepEqual((await ask({ designated: ["visit-evidence.txt", "visit-evidence.txt"] }, 400)).files, ["visit-evidence.txt"]);
  await ask({ designated: ["visit-evidence.txt"], skillDraft: true }, 400);
  assert.equal((await h.ledger(id)).runs.filter((run) => run.role === "think").length, 0, "refused designations book nothing");

  const text = "Prepare the follow-up letter from the visit evidence and the template I designated.";
  const production = { instructions: "Fill the action tracker from the visit evidence.", files: ["extra-notes.txt", tpl2], output: "follow-up-draft.docx", previousProposal: null };
  await h.script([use("read", { path: "sources.txt" }), use("proposeDocument", production), use("proposeDocument", { ...production, template: tpl }),
    { kind: "text", text: "The brief is ready for owner review." }]);
  const first = await json(`${path}/ask`, "POST", { task: "workspace", key: crypto.randomUUID(), text, designated: ["visit-evidence.txt", tpl] }, 202);
  const turn = await finish(path, first);
  // Two templates are staged (one designated, one added by Think): without a named template the proposal is refused, not bound to the first.
  assert.deepEqual(turn.activity.filter((item) => item.tool === "proposeDocument").map((item) => item.ok), [false, true]);
  const calls = await h.calls();
  const outputs = calls.at(-1).inputs.body.input.filter((item) => item.type === "function_call_output").map((item) => item.output);
  assert.match(outputs[0], /"designation":/, "sources.txt tells Think which files were designated");
  assert.match(outputs[0], /"designated":true/);
  assert.match(outputs[1], /template_binding_required/);
  assert.deepEqual(turn.sources.filter((source) => source.designated).map((source) => source.name), [tpl, "visit-evidence.txt"]);

  const route = `${path}/document-production`;
  const proposal = await h.until(async () => (await json(route)).proposals[0]);
  const { sha256, productionRunId: _run, started: _started, state: _state, retryable: _retryable, ...content } = proposal;
  assert.equal(sha256, createHash("sha256").update(JSON.stringify(content)).digest("hex"), "the new fields are covered by the proposal digest");
  assert.deepEqual(proposal.files.map((file) => [file.name, file.role, file.origin]),
    [[tpl, "template", "designated"], ["visit-evidence.txt", "evidence", "designated"], ["extra-notes.txt", "reference", "think-added"], [tpl2, "template", "think-added"]]);
  assert.deepEqual(proposal.designated, [{ name: tpl, sha256: sha(template), role: "template" }, { name: "visit-evidence.txt", sha256: sha(evidence), role: "evidence" }]);
  assert.deepEqual(proposal.binding, { name: production.output, template: tpl, templateSha256: sha(template), basis: "declared" });
  assert.deepEqual(proposal.request, { name: "request.md", key: `studio/${id}/work/requests/${first.thinkRunId}/request.md`, sha256: sha(Buffer.from(text)), size: Buffer.byteLength(text) });

  const start = async (body, code) => {
    const r = await h.worker.fetch(`http://t/api/studio${route}/${proposal.runId}`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-local-production-phase": "writer" }, body: JSON.stringify(body) });
    const result = await r.json();
    assert.equal(r.status, code, JSON.stringify(result));
    return result;
  };
  await h.post("/t/production-fixture", { docx: template.toString("base64") });
  await h.post("/t/production-block", { output: production.output });
  const writer = await start({ sha256, reviewed: true, confirmPaid: true }, 202);
  const staged = (await h.post(`/t/specialist/${writer.runId}`)).inputs;
  assert.deepEqual(staged.map((input) => [input.name, input.sha256]),
    [[tpl, sha(template)], ["visit-evidence.txt", sha(evidence)], ["extra-notes.txt", sha(extra)], [tpl2, sha(template)], ["request.md", sha(Buffer.from(text))]]);
  assert.equal(staged.at(-1).role, "original user request (context only; the owner-approved brief governs)");
  const run = (await h.ledger(id)).runs.find((entry) => entry.runId === writer.runId);
  assert.deepEqual(run.audit.inputs.map((input) => [input.name, input.origin]),
    [[tpl, "designated"], ["visit-evidence.txt", "designated"], ["extra-notes.txt", "think-added"], [tpl2, "think-added"], ["request.md", "platform-generated"]]);
  assert.deepEqual(run.audit.request, { name: "request.md", sha256: sha(Buffer.from(text)), thinkRunId: first.thinkRunId });
  assert.deepEqual(run.audit.outputs, { mode: "bound", bindings: [proposal.binding] });
  assert.equal(run.audit.recordedAt, "reservation");
  assert.equal(run.audit.instructionsSha256, run.writerInstructions.sha256);
  assert.equal(run.writerInstructions.version, "2026-12-04.2");
  assert.match(run.instructions, /Authoritative inventory of the staged inputs/);
  assert.match(run.instructions, /"origin":"designated"/);
  assert.match(run.instructions, /The owner-approved brief below governs/);
  assert.match(run.instructions, /is not an instruction source/);
  assert.match(run.instructions, /blocking-conflicts\.md/);
  assert.ok(run.instructions.includes(`bound to the template ${JSON.stringify(tpl)}`));
  assert.ok(!run.instructions.includes(text), "the request text is staged as a file, not embedded in the instructions");
  const view = await json(`${path}/runs/${writer.runId}`);
  assert.equal(view.audit.staging.state, "matches", JSON.stringify(view.audit.staging));
  assert.ok(!JSON.stringify(view.audit).includes(text), "the run view exposes digests, never the request text");

  // A Writer that reports a blocking conflict: the result is "blocked", never presented as a completed draft.
  await h.script([use("getDocumentProduction", { proposalId: proposal.runId }), { kind: "text", text: "Checked." }]);
  const second = await json(`${path}/ask`, "POST", { task: "workspace", key: crypto.randomUUID(), text: "Check the delivered draft." }, 202);
  await finish(path, second);
  const result = JSON.parse((await h.calls()).at(-1).inputs.body.input.filter((item) => item.type === "function_call_output")[0].output);
  assert.equal(result.state, "blocked");
  assert.equal(result.blockingConflicts.name, "blocking-conflicts.md");

  // A proposal stored before S3 (no binding) with two templates: refused before any reservation, never bound to the first template.
  const legacySha = await h.post(`/t/ledger-proposal/${id}`, { runId: proposal.runId, brief: { instructions: "Fill the action tracker.", output: "legacy.docx", previousProposal: null } });
  const legacy = (await json(route)).proposals.find((entry) => entry.sha256 === legacySha);
  const before = (await h.ledger(id)).runs.length;
  const refused = await start({ sha256: legacy.sha256, reviewed: true, confirmPaid: true }, 409);
  assert.match(refused.error, /several DOCX templates/);
  assert.equal((await h.ledger(id)).runs.length, before, "nothing was reserved");
});
