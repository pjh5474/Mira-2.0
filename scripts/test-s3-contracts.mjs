// S3 (F1 Direct Evidence, F7 exact template binding, F8 traceability): the pure contract rules shared by the Studio routes and DocumentAgent.
//   node --test scripts/test-s3-contracts.mjs      (npm run test:s3-contracts)
// Synthetic names only. Route wiring is covered by scripts/test-agent-shim.mjs ("S3 …" scenarios).
import test from "node:test";
import assert from "node:assert/strict";
import {
  checkDesignation, checkStagedSet, mergeProposalFiles, originOfKey, resolveOutputPlan, resolveProductionBinding, revisionOutputPlan,
  stagingCorrespondence, verificationPlan
} from "../src/studio/output-binding.ts";
import { summarizeVerification } from "../src/studio/verification.ts";

const CASE = "case-00000000-0000-4000-8000-0000000000s3";
const file = (name, role = "reference", size = 1000, sha = name.padEnd(64, "0").slice(0, 64)) => ({ name, role, size, sha256: sha, key: `studio/${CASE}/inputs/x/${name}` });
const LIM = { maxFiles: 40, maxBytes: 100 * 1024 * 1024, maxFileBytes: 32 * 1024 * 1024 };
const T1 = { name: "letter-template.docx", sha256: "a".repeat(64), role: "template to complete (blank institutional form)" };
const T2 = { name: "log-template.docx", sha256: "b".repeat(64), role: "template to complete (blank institutional form)" };
const EV = { name: "visit-notes.txt", sha256: "c".repeat(64), role: "reference" };

test("F1 designation: unknown, duplicate, unusable, over-count and over-size designations are refused with the full list, never trimmed", () => {
  const files = [file("a.txt"), file("b.txt"), file("big.pdf", "reference", 40 * 1024 * 1024), { ...file("elsewhere.txt"), key: "studio/other-case/inputs/x/elsewhere.txt" }];
  assert.deepEqual(checkDesignation(undefined, files, LIM, CASE), { ok: true, designated: [] });
  assert.deepEqual(checkDesignation(["a.txt", "b.txt"], files, LIM, CASE), { ok: true, designated: ["a.txt", "b.txt"] });
  const unknown = checkDesignation(["a.txt", "nope.txt", "nope2.txt"], files, LIM, CASE);
  assert.equal(unknown.ok, false); assert.deepEqual(unknown.names, ["nope.txt", "nope2.txt"]); assert.equal(unknown.status, 400);
  assert.deepEqual(checkDesignation(["a.txt", "a.txt"], files, LIM, CASE).names, ["a.txt"]);
  assert.deepEqual(checkDesignation(["big.pdf"], files, LIM, CASE).names, ["big.pdf"]);
  assert.deepEqual(checkDesignation(["elsewhere.txt"], files, LIM, CASE).names, ["elsewhere.txt"]);
  assert.equal(checkDesignation("a.txt", files, LIM, CASE).ok, false);
  const many = Array.from({ length: 39 }, (_, i) => file(`f${i}.txt`));
  const over = checkDesignation(many.map((f) => f.name), many, LIM, CASE);
  assert.equal(over.ok, false, "room is kept for request.md and one earlier draft (40 - 2 = 38)");
  assert.deepEqual(over.names, ["f38.txt"]);
  assert.equal(checkDesignation(many.slice(0, 38).map((f) => f.name), many, LIM, CASE).ok, true);
  const heavy = Array.from({ length: 4 }, (_, i) => file(`h${i}.pdf`, "reference", 30 * 1024 * 1024));
  const size = checkDesignation(heavy.map((f) => f.name), heavy, LIM, CASE);
  assert.equal(size.ok, false); assert.equal(size.names.length, 4);
});

test("F1 merge: a designated file is never dropped; also selected by Think it keeps origin designated; without a designation the historical shape is kept", () => {
  const d = [{ name: "a.txt", sha256: "1", role: "evidence", inspected: false }, { name: "t.docx", sha256: "2", role: "template", inspected: false }];
  const t = [{ name: "a.txt", sha256: "1", role: "evidence", inspected: true }, { name: "c.txt", sha256: "3", role: "reference", inspected: true }];
  const merged = mergeProposalFiles(d, t);
  assert.deepEqual(merged.map((f) => [f.name, f.origin, f.thinkSelected ?? false]), [["a.txt", "designated", true], ["t.docx", "designated", false], ["c.txt", "think-added", false]]);
  assert.equal(merged.find((f) => f.name === "t.docx").role, "template", "designation does not change a role");
  assert.deepEqual(mergeProposalFiles([], t), t, "no designation: no origin fields, so the proposal digest is the historical one");
  assert.deepEqual(mergeProposalFiles(d, []).map((f) => f.name), ["a.txt", "t.docx"]);
});

test("F1 staged set: name collisions (case-insensitive), count and size are checked on the complete final set", () => {
  assert.equal(checkStagedSet([{ name: "a.txt", size: 1 }, { name: "request.md", size: 1 }], { maxFiles: 40, maxBytes: 10 }).ok, true);
  const clash = checkStagedSet([{ name: "Request.MD", size: 1 }, { name: "request.md", size: 1 }], { maxFiles: 40, maxBytes: 10 });
  assert.equal(clash.ok, false); assert.deepEqual(clash.names, ["Request.MD", "request.md"]);
  assert.equal(checkStagedSet(Array.from({ length: 41 }, (_, i) => ({ name: `f${i}`, size: 0 })), { maxFiles: 40, maxBytes: 10 }).ok, false);
  assert.equal(checkStagedSet([{ name: "a", size: 6 }, { name: "b", size: 5 }], { maxFiles: 40, maxBytes: 10 }).ok, false);
});

test("F7 owner-direct: declared outputs bind exactly; without outputs one template is an inference and several are refused", () => {
  assert.deepEqual(resolveOutputPlan(undefined, [EV]), { ok: true, plan: { mode: "none" } });
  assert.deepEqual(resolveOutputPlan(undefined, [EV, T1]), { ok: true, plan: { mode: "inferred", template: T1.name, templateSha256: T1.sha256, basis: "single-template" } });
  const amb = resolveOutputPlan(undefined, [EV, T1, T2]);
  assert.equal(amb.ok, false); assert.equal(amb.status, 400); assert.deepEqual(amb.names, [T1.name, T2.name]);
  const ok = resolveOutputPlan([{ name: "letter.docx", template: T1.name }, { name: "log.docx", template: T2.name }, { name: "summary.md", template: null }], [EV, T1, T2]);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.plan.bindings.map((b) => [b.name, b.template, b.templateSha256, b.basis]),
    [["letter.docx", T1.name, T1.sha256, "declared"], ["log.docx", T2.name, T2.sha256, "declared"], ["summary.md", null, null, "declared"]]);
  for (const [bad, why] of [
    [[{ name: "x.docx", template: T1.name }, { name: "X.DOCX", template: T2.name }], "unique"],
    [[{ name: "notes.md", template: null }], "reserved"],
    [[{ name: "x.docx", template: "missing.docx" }], "staged DOCX template"],
    [[{ name: "x.docx", template: EV.name }], "staged DOCX template"],
    [[{ name: "x.xlsx", template: T1.name }], "only a DOCX output"],
    [[{ name: T1.name, template: T1.name }], "differ from every staged input"],
    [[{ name: "../x.docx", template: null }], "invalid output name"],
    [[{ name: "x.docx" }], "a name and a template"],
    [[], "1 to"]
  ]) {
    const r = resolveOutputPlan(bad, [EV, T1, T2]);
    assert.equal(r.ok, false, why); assert.match(r.error, new RegExp(why.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("F7 production: Think's explicit template or null binds; omitted binds only when unambiguous; several templates without a choice are refused", () => {
  assert.deepEqual(resolveProductionBinding("out.docx", T2.name, [EV, T1, T2]).binding, { name: "out.docx", template: T2.name, templateSha256: T2.sha256, basis: "declared" });
  assert.deepEqual(resolveProductionBinding("out.docx", null, [EV, T1, T2]).binding, { name: "out.docx", template: null, templateSha256: null, basis: "declared" });
  assert.deepEqual(resolveProductionBinding("out.docx", undefined, [EV, T1]).binding, { name: "out.docx", template: T1.name, templateSha256: T1.sha256, basis: "single-template" });
  assert.deepEqual(resolveProductionBinding("out.docx", undefined, [EV]).binding.template, null);
  assert.equal(resolveProductionBinding("out.docx", undefined, [EV, T1, T2]).ok, false);
  assert.equal(resolveProductionBinding("out.docx", "other.docx", [EV, T1]).ok, false);
});

test("F7 revision: inherited bindings re-checked against the pinned staged template; stale and ambiguous associations refused; resolution labelled", () => {
  const base = { mode: "bound", bindings: [{ name: "letter.docx", template: T1.name, templateSha256: T1.sha256, basis: "declared" }, { name: "log.docx", template: T2.name, templateSha256: T2.sha256, basis: "declared" }] };
  const inh = revisionOutputPlan(base, [EV, T1, T2], ["letter.docx"]);
  assert.deepEqual(inh.plan, { mode: "bound", bindings: [{ name: "letter.docx", template: T1.name, templateSha256: T1.sha256, basis: "inherited" }] }, "only the revised documents");
  const stale = revisionOutputPlan(base, [EV, { ...T1, sha256: "f".repeat(64) }, T2], ["letter.docx"]);
  assert.equal(stale.ok, false); assert.equal(stale.status, 409); assert.deepEqual(stale.names, [T1.name]);
  assert.equal(revisionOutputPlan(base, [EV, T2], ["letter.docx"]).ok, false, "the bound template is no longer staged");
  assert.equal(revisionOutputPlan(undefined, [EV, T1, T2], ["letter.docx"]).ok, false, "no recorded binding, several templates: ambiguous");
  assert.deepEqual(revisionOutputPlan(undefined, [EV, T1], ["letter.docx"]).plan, { mode: "inferred", template: T1.name, templateSha256: T1.sha256, basis: "resolved-at-revision" });
  assert.deepEqual(revisionOutputPlan({ mode: "inferred", template: T1.name, templateSha256: T1.sha256, basis: "single-template" }, [EV, T1], ["x.docx"]).plan.basis, "resolved-at-revision",
    "an inference is never upgraded to history");
  assert.deepEqual(revisionOutputPlan(undefined, [EV], ["x.docx"]).plan, { mode: "none" });
});

test("F7 verification plan: each output only against its own template; missing, unexpected and digest mismatches reported; no first-template fallback", () => {
  const staged = [EV, T1, T2];
  const bound = { mode: "bound", bindings: [{ name: "letter.docx", template: T1.name, templateSha256: T1.sha256, basis: "declared" },
    { name: "log.docx", template: T2.name, templateSha256: T2.sha256, basis: "declared" }, { name: "memo.docx", template: null, templateSha256: null, basis: "declared" }] };
  const p = verificationPlan(bound, staged, [{ name: "log.docx" }, { name: "letter.docx" }, { name: "memo.docx" }, { name: "notes.md" }, { name: "extra.docx" }]);
  assert.deepEqual(p.steps, [{ artifact: "letter.docx", template: T1.name }, { artifact: "log.docx", template: T2.name }]);
  assert.ok(p.checks.some((c) => c.artifact === "memo.docx" && c.name === "binding: no template bound" && c.na && !c.hard));
  assert.ok(p.checks.some((c) => c.artifact === "extra.docx" && c.name === "binding: unexpected output" && !c.pass && !c.hard));
  assert.ok(!p.checks.some((c) => c.artifact === "notes.md"), "notes.md is a platform-defined supplementary output");
  assert.match(p.scope, /letter\.docx → letter-template\.docx/);
  const summary = summarizeVerification({ checks: [...p.checks, { artifact: "letter.docx", name: "footer", pass: true, hard: true }, { artifact: "log.docx", name: "footer", pass: true, hard: true }], scope: p.scope },
    ["letter.docx", "log.docx", "memo.docx", "extra.docx", "notes.md"]);
  assert.equal(summary.level, "limited", "an unbound or unexpected DOCX never reads as structurally verified");
  assert.deepEqual(summary.limitedBecause, ["memo.docx: binding: no template bound", "extra.docx: binding: unexpected output (soft check failed)"]);
  const missing = verificationPlan(bound, staged, [{ name: "letter.docx" }]);
  assert.ok(missing.checks.some((c) => c.artifact === "log.docx" && c.name === "binding: declared output present" && !c.pass && c.hard));
  const changed = verificationPlan(bound, [EV, { ...T1, sha256: "e".repeat(64) }, T2], [{ name: "letter.docx" }, { name: "log.docx" }]);
  assert.deepEqual(changed.steps, [{ artifact: "log.docx", template: T2.name }]);
  assert.ok(changed.checks.some((c) => c.artifact === "letter.docx" && c.name === "binding: template digest" && c.hard && !c.pass));
  const inferred = verificationPlan({ mode: "inferred", template: T1.name, templateSha256: T1.sha256, basis: "single-template" }, [EV, T1], [{ name: "a.docx" }, { name: "b.docx" }]);
  assert.deepEqual(inferred.steps.map((s) => s.template), [T1.name, T1.name]);
  assert.match(inferred.scope, /INFERRED/); assert.match(inferred.scope, /not an exact binding/);
  const legacyOne = verificationPlan(undefined, [EV, T1], [{ name: "a.docx" }]);
  assert.deepEqual(legacyOne.steps, [{ artifact: "a.docx", template: T1.name }]);
  const legacyTwo = verificationPlan(undefined, staged, [{ name: "a.docx" }]);
  assert.deepEqual(legacyTwo.steps, [], "several templates and no plan: never the first template");
  assert.ok(legacyTwo.checks.some((c) => c.name === "binding: not verified"));
  assert.deepEqual(verificationPlan({ mode: "none" }, [EV], [{ name: "a.docx" }]).steps, []);
});

test("F8 correspondence: planned inputs (reservation) versus staged inputs (DocumentAgent); a plan alone never reads as staged", () => {
  const planned = [{ name: "a.txt", sha256: "1", role: "reference", origin: "designated" }, { name: "request.md", sha256: "2", role: "original user request", origin: "platform-generated" }];
  assert.equal(stagingCorrespondence(undefined, []), null);
  assert.deepEqual(stagingCorrespondence(planned, []), { state: "not_staged" });
  assert.deepEqual(stagingCorrespondence(planned, [{ name: "a.txt", sha256: "1", role: "reference" }, { name: "request.md", sha256: "2", role: "original user request" }]), { state: "matches", inputs: 2 });
  assert.deepEqual(stagingCorrespondence(planned, [{ name: "a.txt", sha256: "9", role: "evidence" }, { name: "z.txt", sha256: "3" }]),
    { state: "mismatch", missing: ["request.md"], unexpected: ["z.txt"], digest: ["a.txt"], role: ["a.txt"] });
  assert.deepEqual(stagingCorrespondence(planned, [{ name: "a.txt", sha256: "1" }, { name: "request.md", sha256: "2" }]), { state: "matches", inputs: 2 },
    "a record without staged roles (before S3) is compared on names and digests only");
  assert.equal(originOfKey(`studio/${CASE}/inputs/u/a.txt`, CASE), "case-file");
  assert.equal(originOfKey("runs/abc/artifacts/x.docx", CASE), "run-artifact");
  assert.equal(originOfKey(`studio/${CASE}/work/u/selected-findings.json`, CASE), "platform-generated");
});
