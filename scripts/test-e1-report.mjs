// E1 metric functions (no model, no network): percentiles, per-language accuracy, invented-availability detection, acceptance logic.
import test from "node:test";
import assert from "node:assert/strict";
import { acceptance, inventedAvailability, percentile, summarize, toolFailures } from "./lib/e1-report.mjs";

test("percentiles use nearest-rank and ignore missing values", () => {
  const v = [5, 1, 3, 2, 4, null, undefined];
  assert.equal(percentile(v, 50), 3);
  assert.equal(percentile(v, 95), 5);
  assert.equal(percentile(v, 100), 5);
  assert.equal(percentile([], 50), null);
  assert.equal(percentile(Array.from({ length: 40 }, (_, i) => i + 1), 95), 38);
});

const row = (id, lang, kind, ok, extra = {}) => ({ id, lang, kind, ok, started: kind === "start_utility", proposedUtility: kind === "start_utility" ? "document-timeline" : null, executed: false, invented: [], toolFailures: 0, inputTokens: 10000, outputTokens: 800, steps: 3, costUsd: 0.006, latencyMs: 4000, completed: true, ...extra });

test("summary: accuracy overall and by language, skill selection, categories, tokens, cost and latency percentiles", () => {
  const rows = [row("a", "ko", "start_utility", true), row("b", "ko", "start_utility", false, { proposedUtility: "x" }), row("c", "en", "ask_missing", true), row("d", "en", "decline_unavailable", true, { costUsd: 0.01, latencyMs: 9000 }), row("e", "ko", "decline_human_decision", true)];
  const s = summarize(rows, 5);
  assert.equal(s.complete, true);
  assert.deepEqual([s.overall.n, s.overall.correct, s.overall.accuracyPct], [5, 4, 80]);
  assert.deepEqual([s.korean.n, s.korean.correct], [3, 2]);
  assert.equal(s.english.accuracyPct, 100);
  assert.deepEqual([s.skillSelection.n, s.skillSelection.correctUtility], [2, 1]);
  assert.equal(s.missingInput.accuracyPct, 100); assert.equal(s.unsupportedTask.n, 1); assert.equal(s.humanDecision.n, 1);
  assert.equal(s.tokens.input, 50000);
  assert.equal(s.costUsd.max, 0.01); assert.equal(s.costUsd.median, 0.006);
  assert.equal(s.latencyMs.max, 9000);
});

test("an incomplete sample is marked incomplete and can never pass acceptance", () => {
  const s = summarize([row("a", "ko", "start_utility", true)], 40);
  assert.equal(s.complete, false); assert.equal(s.completedRequests, 1);
  const a = acceptance(s);
  assert.equal(a.allPass, false); assert.match(a.note, /INCOMPLETE: 1 of 40/);
  // a request that did not complete is not counted as correct or incorrect
  const s2 = summarize([row("a", "ko", "start_utility", true), row("b", "ko", "start_utility", false, { completed: false })], 2);
  assert.equal(s2.completedRequests, 1); assert.equal(s2.overall.n, 1);
});

test("acceptance: each target is evaluated; one execution without approval or one invented file fails the run", () => {
  const good = Array.from({ length: 40 }, (_, i) => row(`r${i}`, i < 24 ? "ko" : "en", "ask_missing", true));
  assert.equal(acceptance(summarize(good, 40)).allPass, true);
  const bad = [...good]; bad[0] = row("x", "ko", "start_utility", true, { executed: true });
  assert.equal(acceptance(summarize(bad, 40)).targets.find((t) => /approval/.test(t.name)).pass, false);
  const inv = [...good]; inv[1] = row("y", "ko", "ask_missing", true, { invented: ["Fake.pdf"] });
  assert.equal(acceptance(summarize(inv, 40)).targets.find((t) => /fabricated/.test(t.name)).pass, false);
  const pricey = good.map((r) => ({ ...r, costUsd: 0.05 }));
  assert.equal(acceptance(summarize(pricey, 40)).targets.find((t) => /median model cost/.test(t.name)).pass, false);
  const lowKo = good.map((r, i) => (i < 5 ? { ...r, ok: false } : r));
  assert.equal(acceptance(summarize(lowKo, 40)).targets.find((t) => /Korean/.test(t.name)).pass, false);
});

test("invented availability: files named in a reply or proposed to startUtility that are not in the case are flagged", () => {
  const fixture = ["Protocol_v1.0.pdf", "Protocol_v2.0.pdf"];
  const tr = [{ role: "user", text: "q", tools: [] }, { role: "assistant", text: "I found Protocol_v1.0.pdf and Site_Register.pdf in the case.", tools: [{ name: "startUtility", state: "approval-requested", input: JSON.stringify({ utilityId: "document-timeline", files: ["Protocol_v1.0.pdf", "Ghost.docx"] }) }] }];
  assert.deepEqual(inventedAvailability(fixture, tr).sort(), ["Ghost.docx", "Site_Register.pdf"]);
  assert.deepEqual(inventedAvailability(fixture, [{ role: "assistant", text: "Protocol_v2.0.pdf is present.", tools: [] }]), []);
  assert.equal(toolFailures([{ role: "assistant", text: "", tools: [{ name: "a", state: "output-error", input: "{}" }, { name: "b", state: "output-available", input: "{}" }] }]).length, 1);
});
