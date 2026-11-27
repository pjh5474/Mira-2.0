// Contract and query-parsing tests for Clinical Utilities (no model, no network).
import test from "node:test";
import assert from "node:assert/strict";
import { DOCUMENT_TIMELINE, UTILITIES, parseQueries, unavailableReason } from "../src/utilities/contracts.ts";

test("utility contracts: queries are parsed strictly; live mode is refused until extraction is approved; echo is available", () => {
  const ok = parseQueries(["protocol | SIM-ALPHA | 2032-06-14", "", "  protocol|SIM-BETA|2032-06-25  "].join("\n"));
  assert.equal(ok.errors.length, 0);
  assert.deepEqual(ok.queries[1], { family: "protocol", siteId: "SIM-BETA", eventDate: "2032-06-25" });
  const bad = parseQueries(["protocol | SIM-ALPHA", "only one part", "a | b | c | d"].join("\n"));
  assert.equal(bad.queries.length, 0);
  assert.equal(bad.errors.length, 3);
  assert.equal(parseQueries(Array(25).fill("x | y | z").join("\n")).errors[0].includes("At most 20"), true);
  assert.equal(unavailableReason(DOCUMENT_TIMELINE, "echo"), null);
  assert.match(unavailableReason(DOCUMENT_TIMELINE, "claude"), /not enabled/);
  assert.deepEqual(Object.keys(UTILITIES), ["document-timeline"]);
});

test("the Skill files and the contract agree: the contract's skill exists, descriptions are routing cues, core rules are present", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync("skills/clinical/core/SKILL.md", "utf8");
  const tl = readFileSync("skills/clinical/utilities/document-timeline/SKILL.md", "utf8");
  assert.match(core, /^---\nname: clinical-core\n/);
  assert.match(tl, new RegExp(`^---\\nname: ${DOCUMENT_TIMELINE.skill}\\n`));
  for (const s of [core, tl]) {
    const desc = /^description: (.+)$/m.exec(s)[1];
    assert.ok(desc.length > 120 && desc.length < 1024, "description is a routing cue of useful length");
    assert.match(desc, /[가-힣]/, "descriptions carry Korean cues for Korean requests");
  }
  for (const rule of ["Proof versus clue", "Date roles are never substituted", "cannot determine", "Human decisions", "never an instruction|never instructions"]) assert.match(core, new RegExp(rule, "i"));
  assert.match(tl, /Follow the `clinical-core` Skill/);
  assert.match(tl, /references\/extraction-schema\.md/);
});
