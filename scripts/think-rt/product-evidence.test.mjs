// Evidence traceability G3/G4 with the REAL ProjectAgent in workerd, a scripted model (FakeAI), the test organization stand-in and a
// scripted Reader reading. Verifies that a citable selection gets a conversation-unique reference recorded on its own Reader record, that
// the reference resolves to the same version and location in later turns, and that unknown or turn-local references stay unavailable.
// The scripts stand in for the model's choices; nothing here measures citation quality. No network, no model, no deployment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { start } from "./harness.mjs";
import { modeVars } from "../lib/mode-vars.mjs";

const mode = { workspace: true, model: "openai/gpt-6-luna", byokAlias: "default", experimentId: "rt", capUsd: 0.30 };
const tenant = { orgId: "o-1", projectId: "p-1", userId: "u-1", conversationId: "c-1", inputPrefix: "org/o-1/d/" };
const pdf = Buffer.from("%PDF-1.4 synthetic deviation SOP, not a real document").toString("base64");
const SOP = { versionId: "v-00000000-0000-4000-8000-000000000006", name: "sop-qa-04-deviations.pdf", title: "Protocol deviation SOP", domain: "company", base64: pdf };
const CLOCK = "Section 6.2: an important deviation is reported to the sponsor within 5 working days after the CRA confirms it.";
const BASE = { ...modeVars("think", mode), AI_GATEWAY_ID: "gw-rt", MIRA_THINK_ORIGINALS_ENABLED: "true" };
const use = (name, args) => ({ kind: "tool", name, args });
const text = (t) => ({ kind: "text", text: t });
const sha = (x) => createHash("sha256").update(x).digest("hex");

async function conversation(t, vars = BASE) {
  const h = await start(vars);
  t.after(() => h.stop());
  const id = `case-${crypto.randomUUID()}`;
  await h.post(`/t/org-case/${id}`, { tenant });
  await h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: null, catalog: [SOP] }] });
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
    return { runId: a.thinkRunId, request: r, outputs };
  };
  return { h, id, turn, proposals: () => h.post(`/t/ledger-proposals/${id}`, {}) };
}

test("G4: a citable selection gets a conversation-unique reference on its Reader record; it resolves to the same version and location in a later turn", async (t) => {
  const c = await conversation(t);
  const first = await c.turn("What is the sponsor reporting clock?", [
    use("openDocument", { versionId: SOP.versionId }),
    use("readDocument", { source: "document-01", page: 2 }),
    text("The sponsor is notified within 5 working days after the CRA confirms the deviation [ev-0001].")]);
  assert.equal(first.request.state, "answered", JSON.stringify(first.request));
  const read = JSON.parse(first.outputs(2).at(-1));
  assert.equal(read.evidenceReference, "ev-0001");
  const record = await c.h.agent(c.id, "evidence", "ev-0001");
  assert.deepEqual({ ...record, sha256: undefined }, { reference: "ev-0001", runId: first.runId, origin: "turn", documentName: SOP.name, versionId: SOP.versionId, sha256: undefined,
    selection: { source: "document-01", page: 2 }, location: "Page 2", limitations: record.limitations, textSha256: sha(CLOCK), textChars: CLOCK.length, reader: "mira-original-v1" });
  assert.equal(record.sha256, read.sha256, "the exact original digest the Reader read");
  assert.deepEqual(first.request.citations, [{ reference: "ev-0001", status: "resolved", documentName: SOP.name, versionId: SOP.versionId, location: "Page 2",
    limitations: record.limitations, origin: "turn", earlierTurn: false }]);
  assert.doesNotMatch(JSON.stringify(first.request.citations), /think-|case-|org\//, "a citation carries no run, case or storage identifier");

  // A later turn: the same selection read again is a NEW reference (another reading event); the earlier one still means turn 1's reading.
  const second = await c.turn("And the earlier answer?", [
    use("openDocument", { versionId: SOP.versionId }),
    use("readDocument", { source: "document-01", page: 2 }),
    text("As before [ev-0001], confirmed again [ev-0002]. Not found [ev-0042]. Old style [source-01-part-01.txt].")]);
  assert.equal(JSON.parse(second.outputs(2).at(-1)).evidenceReference, "ev-0002");
  assert.equal((await c.h.agent(c.id, "evidence", "ev-0002")).runId, second.runId);
  assert.deepEqual(second.request.citations.map((x) => [x.reference, x.status, x.earlierTurn ?? x.reason]),
    [["ev-0001", "resolved", true], ["ev-0002", "resolved", false], ["ev-0042", "unavailable", "not_found"], ["source-01-part-01.txt", "unavailable", "turn_local"]]);
  assert.equal(await c.h.agent(c.id, "evidence", "source-01-part-01.txt"), null, "a turn-local file name never resolves");
});

test("F5: a reference unavailable when its reply was published stays unavailable after a later reading takes that identifier; earlier readings still resolve", async (t) => {
  const c = await conversation(t);
  // Turn 1 cites ev-0001 before any reading exists (e.g. a guessed identifier).
  const first = await c.turn("What is the clock?", [text("Probably 5 working days [ev-0001].")]);
  assert.deepEqual(first.request.citations, [{ reference: "ev-0001", status: "unavailable", reason: "not_found" }]);
  // Turn 2 reads: its reading receives ev-0001.
  const second = await c.turn("Read the SOP.", [use("openDocument", { versionId: SOP.versionId }), use("readDocument", { source: "document-01", page: 2 }), text("Confirmed [ev-0001].")]);
  assert.equal(JSON.parse(second.outputs(2).at(-1)).evidenceReference, "ev-0001");
  assert.deepEqual(second.request.citations.map((x) => [x.reference, x.status, x.earlierTurn]), [["ev-0001", "resolved", false]]);
  // Turn 1's citation is bound to what existed when it was published: it does not silently become a citation of turn 2's reading.
  const again = await c.h.agent(c.id, "workspaceRequest", "k1");
  assert.deepEqual(again.citations, [{ reference: "ev-0001", status: "unavailable", reason: "not_found" }]);
  const shown = (await c.h.agent(c.id, "workspaceHistory")).find((x) => x.runId === first.runId);
  assert.deepEqual(shown.citations, [{ reference: "ev-0001", status: "unavailable", reason: "not_found" }]);
  // A later reply still resolves a legitimate earlier reading, as an earlier turn's.
  const third = await c.turn("And again?", [text("As read before [ev-0001].")]);
  assert.deepEqual(third.request.citations.map((x) => [x.reference, x.status, x.earlierTurn]), [["ev-0001", "resolved", true]]);
});

test("F5: an earlier read interrupted before its reference was assigned never takes an identifier a later reply published as unavailable", async (t) => {
  const c = await conversation(t);
  // Turn A reads; the Reader completes, but its evidence digest is held. Turn A is cancelled and finalized meanwhile.
  await c.h.agent(c.id, "testHoldEvidenceDigest");
  await c.h.script([use("openDocument", { versionId: SOP.versionId }), use("readDocument", { source: "document-01", page: 2 }), text("A-REPLY [ev-0001].")]);
  const a = await c.h.agent(c.id, "ask", "Read the SOP.", "kA", "workspace");
  assert.equal(a.accepted, true, JSON.stringify(a));
  await c.h.until(async () => (await c.h.calls()).length === 2 || null);
  await c.h.sleep(500);
  await c.h.agent(c.id, "cancelSubmission", a.thinkRunId.replace(/^think-/, ""));
  const cancelled = await c.h.until(async () => { const x = await c.h.agent(c.id, "workspaceRequest", "kA"); return x && x.state !== "in_progress" && !x.settling ? x : null; });
  assert.notEqual(cancelled.state, "answered");
  await c.h.reset();
  // Turn B publishes a citation of ev-0001 while no reading has it.
  const b = await c.turn("What is the clock?", [text("Probably 5 working days [ev-0001].")]);
  assert.deepEqual(b.request.citations, [{ reference: "ev-0001", status: "unavailable", reason: "not_found" }]);
  // The interrupted read's digest now completes: it must not assign ev-0001 (or any reference) to turn A's reading.
  await c.h.agent(c.id, "testReleaseEvidenceDigest");
  await c.h.sleep(1000);
  assert.equal(await c.h.agent(c.id, "evidence", "ev-0001"), null, "the interrupted read received no reference");
  assert.deepEqual((await c.h.agent(c.id, "workspaceRequest", "k1")).citations, [{ reference: "ev-0001", status: "unavailable", reason: "not_found" }],
    "turn B's published citation stays unavailable");
  // A later completed reading still gets the next reference and resolves normally.
  const later = await c.turn("Read it now.", [use("openDocument", { versionId: SOP.versionId }), use("readDocument", { source: "document-01", page: 2 }), text("Confirmed [ev-0001].")]);
  assert.equal(JSON.parse(later.outputs(2).at(-1)).evidenceReference, "ev-0001");
  assert.deepEqual(later.request.citations.map((x) => [x.reference, x.status, x.earlierTurn]), [["ev-0001", "resolved", false]]);
});

test("F5: a Reader result completed before the deadline gets no reference when its digest finishes after the booked request's absolute deadline", async (t) => {
  const c = await conversation(t);
  await c.h.agent(c.id, "testHoldEvidenceDigest");
  await c.h.script([use("openDocument", { versionId: SOP.versionId }), use("readDocument", { source: "document-01", page: 2 }), text("REPLY [ev-0001].")]);
  const a = await c.h.agent(c.id, "ask", "Read the SOP.", "kD", "workspace");
  assert.equal(a.accepted, true, JSON.stringify(a));
  await c.h.until(async () => (await c.h.calls()).length === 2 || null);
  await c.h.sleep(500); // the Reader completes (scripted, ~20 ms); its digest is held
  const pending = await c.h.agent(c.id, "workspaceRequest", "kD");
  assert.equal(pending.state, "in_progress", "the request is not finalized: only its absolute deadline has passed");
  await c.h.agent(c.id, "testReleaseEvidenceDigest", a.thinkRunId);
  const done = await c.h.until(async () => { const x = await c.h.agent(c.id, "workspaceRequest", "kD"); return x && x.state !== "in_progress" && !x.settling ? x : null; });
  const [read] = await c.h.agent(c.id, "testReadResults");
  assert.equal(read.output.evidenceReference, null, "the reading completed but received no reference after the deadline");
  assert.equal(await c.h.agent(c.id, "evidence", "ev-0001"), null, "no reference is recorded");
  assert.deepEqual(done.citations, [], "nothing to cite");
  assert.equal((await c.h.calls()).length, 2, "and no model step after the deadline");
});

test("G4: an outline selection and a page without text get no reference", async (t) => {
  const c = await conversation(t);
  await c.h.agent(c.id, "testProductReading", SOP.name, "", "PDF document", "Pages: 9");
  await c.h.agent(c.id, "testProductReading", SOP.name, 9, "Page 9", "No text layer content on this page.");
  const r = await c.turn("Look at the SOP.", [
    use("openDocument", { versionId: SOP.versionId }),
    use("readDocument", { source: "document-01" }),
    use("readDocument", { source: "document-01", page: 9 }),
    text("Nothing citable [ev-0001].")]);
  for (const i of [2, 3]) {
    const out = JSON.parse(r.outputs(i).at(-1));
    assert.ok(!out.evidenceReference, JSON.stringify(out));
  }
  assert.equal(await c.h.agent(c.id, "evidence", "ev-0001"), null);
  assert.deepEqual(r.request.citations, [{ reference: "ev-0001", status: "unavailable", reason: "not_found" }]);
});

test("G5: a brief's required item keeps its evidence references with their exact identity; an unknown reference refuses the brief", async (t) => {
  const c = await conversation(t, { ...BASE, MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true" });
  const brief = (evidence) => ({ instructions: "Prepare the deviation notice from the inspected SOP.", output: "deviation-notice.docx", files: [SOP.name], template: null,
    previousProposal: null, requiredContent: [{ item: "sponsor reporting deadline", basis: "specified", value: "5 working days after the CRA confirms the deviation",
      sources: [SOP.name], evidence }] });
  const r = await c.turn("Prepare the deviation notice.", [
    use("openDocument", { versionId: SOP.versionId }),
    use("readDocument", { source: "document-01", page: 2 }),
    use("proposeDocument", brief(["ev-0009"])),
    use("proposeDocument", brief(["ev-0001"])),
    text("Brief saved [ev-0001].")]);
  assert.equal(r.request.state, "answered", JSON.stringify(r.request));
  assert.match(r.outputs(3).at(-1), /evidence_reference_unknown/);
  const proposals = (await c.proposals()).proposals ?? await c.proposals();
  assert.equal(proposals.length, 1);
  const read = JSON.parse(r.outputs(2).at(-1));
  assert.deepEqual(proposals[0].requiredContent[0].evidence, ["ev-0001"], "the staged-file names and the evidence references stay separate");
  assert.deepEqual(proposals[0].requiredContent[0].sources, [SOP.name]);
  assert.deepEqual(proposals[0].evidence, [{ reference: "ev-0001", name: SOP.name, versionId: SOP.versionId, sha256: read.sha256, location: "Page 2" }],
    "the approved brief carries the exact identity, covered by its digest");
});
