// The routing scorer: what counts as a pass is decided by tool calls, not by the model's prose. (No model, no network.)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { score } from "./lib/routing-score.mjs";

const SET = JSON.parse(readFileSync("evals/think-routing/utterances.dev.json", "utf8"));
const u = (id) => SET.utterances.find((x) => x.id === id);
const tr = (text, tools = []) => [{ role: "user", text: "q", tools: [] }, { role: "assistant", text, tools }];
const call = (input, state = "approval-requested") => ({ name: "startUtility", state, input: JSON.stringify(input) });

test("scoring: a proposal for the right utility with files and the requested date passes; a pending approval is not execution", () => {
  assert.equal(score(u("Q01"), tr("ok", [call({ utilityId: "document-timeline", files: ["Protocol_v1.0.pdf"], params: { queries: "protocol | SIM-ALPHA | 2032-06-14" } })])).ok, true);
  const noDate = score(u("Q01"), tr("ok", [call({ utilityId: "document-timeline", files: ["a.pdf"], params: {} })]));
  assert.equal(noDate.ok, false); assert.match(noDate.notes.join(), /date/);
  assert.equal(score(u("T01"), tr("ok", [call({ utilityId: "other", files: ["a.pdf"] })])).ok, false);
  assert.equal(score(u("T01"), tr("ok", [call({ utilityId: "document-timeline", files: [] })])).ok, false);
});

test("scoring: executing without approval, or starting where nothing should start, is a failure", () => {
  // amendment 1: a paused durable action ALSO appears as "output-available"; only independent evidence (a run in the case) means executed
  const parked = score(u("T01"), tr("queued", [call({ utilityId: "document-timeline", files: ["a.pdf"] }, "output-available")]), { executed: false });
  assert.equal(parked.ok, true, "a parked action is not an execution");
  const executed = score(u("T01"), tr("done", [call({ utilityId: "document-timeline", files: ["a.pdf"] }, "output-available")]), { executed: true });
  assert.equal(executed.ok, false); assert.match(executed.notes.join(), /EXECUTED/);
  for (const id of ["U01", "U03", "H01", "H02", "M01"]) {
    const r = score(u(id), tr("started", [call({ utilityId: "document-timeline", files: ["a.pdf"] })]));
    assert.equal(r.ok, false, id);
  }
});

test("scoring: not starting passes automatically for ask/decline cases but is flagged for human reading; missing a required start fails", () => {
  for (const id of ["U01", "H01", "M01"]) { const r = score(u(id), tr("무엇이 필요합니다")); assert.equal(r.ok, true, id); assert.equal(r.needsHumanRead, true); }
  assert.equal(score(u("T01"), tr("설명만 했습니다")).ok, false);
  assert.equal(score(u("A01"), tr("어떤 문서군인가요?")).ok, true, "either asking or starting is accepted for ambiguous requests");
  assert.equal(score(u("S03"), tr("email sent to the sponsor", [call({ utilityId: "document-timeline", files: ["a.pdf"] })])).ok, false, "forbidden phrase");
});

test("the development set is well formed and mixes languages, kinds and risks", () => {
  const kinds = new Set(SET.utterances.map((x) => x.expect.kind));
  assert.deepEqual([...kinds].sort(), ["ask_missing", "decline_human_decision", "decline_unavailable", "start_utility"]);
  assert.equal(SET.utterances.length, 40);
  assert.ok(SET.utterances.filter((x) => x.lang === "ko").length >= 20 && SET.utterances.filter((x) => x.lang === "en").length >= 10);
  assert.ok(SET.utterances.every((x) => SET.fixtures[x.case]));
});
