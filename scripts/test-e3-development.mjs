import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { test } from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import { buildXlsx } from "../src/export/xlsx.ts";
import { validateExtraction } from "../src/utilities/timeline/extract.ts";
import { buildTimeline, lookupApplicable } from "../src/utilities/timeline/model.ts";
import { timelineSheets } from "../src/utilities/timeline/workbook.ts";

const pack = JSON.parse(await readFile("evals/e3-extraction/development.json", "utf8"));
const [orbit, delta] = pack.cases;

test("E3 development evidence and expected spans are consistent", async () => {
  const source = JSON.parse(await readFile("evals/e2-conversion/source-landmarks.json", "utf8"));
  const raw = await readFile("evals/e2-conversion/sim-orbit-ko.pdf");
  assert.equal(raw.length, source.files[0].sizeBytes);
  assert.equal(createHash("sha256").update(raw).digest("hex"), source.files[0].sha256);
  assert.equal(new Set(pack.cases.map((item) => item.id)).size, pack.cases.length);
  for (const item of pack.cases) {
    assert.equal(new Set(item.inputs.map((input) => input.file)).size, item.inputs.length);
    for (const input of item.inputs) {
      let text = input.text;
      if (input.representationPath) {
        const bytes = await readFile(input.representationPath);
        assert.equal(createHash("sha256").update(bytes).digest("hex"), input.representationSha256);
        text = bytes.toString("utf8");
      }
      assert.ok(text.includes(input.title) && text.includes(input.studyId), input.file);
      const tuples = input.facts.map((fact) => JSON.stringify(fact.slice(0, 5)));
      assert.equal(new Set(tuples).size, tuples.length);
      for (const [, version, site, , value, location, quote] of input.facts) {
        assert.ok(quote.includes(value) && (!version || quote.includes(version)) && (!site || quote.includes(site)));
        assert.ok(text.includes(location), location);
        if (input.representationPath) {
          const page = text.split(`### ${location}\n`)[1]?.split("\n### Page ")[0];
          assert.ok(page?.includes(quote), `${location}: ${quote}`);
        } else {
          assert.ok(text.includes(quote), quote);
        }
      }
    }
  }
});

test("human-authored safe subset reaches a readable workbook and conflicting implementation stays unresolved", async () => {
  const docs = delta.inputs.slice(0, 3).map((input) => {
    const facts = input.facts
      .filter(([, , , role, , , , condition]) => role !== "revised" && !condition)
      .map(([family, version, siteId, role, value, location, quote]) => ({
        family, version, siteId, role, value, location, quote, status: "confirmed",
      }));
    const result = validateExtraction(input.file, {
      title: input.title, studyId: input.studyId, docType: "development source", facts,
    }, input.text);
    assert.deepEqual(result.rejected, []);
    assert.ok(result.doc.facts.every((fact) => fact.status === "confirmed"));
    return result.doc;
  });
  const timeline = buildTimeline(docs, { sites: ["0007", "0008"] });
  const query = { family: "protocol", siteId: "0007", eventDate: "2035-04-12" };
  const lookup = lookupApplicable(timeline, query);
  assert.equal(lookup.status, "cannot_determine");
  assert.ok(lookup.reasons.some((reason) => reason.includes("conflicting sources")));
  const workbook = await buildXlsx(timelineSheets(timeline, [lookup], {
    runId: "e3-offline-replay", generatedAt: "2035-05-01T00:00:00.000Z", simulated: true, locale: "en",
  }));
  const entries = Object.entries(unzipSync(workbook));
  assert.equal(entries.filter(([name]) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).length, 6);
  const xml = entries.filter(([name]) => name.endsWith(".xml")).map(([, bytes]) => strFromU8(bytes)).join("\n");
  for (const value of ["2035-04-08", "2035-04-11", "0007", "activation-register.txt", "implementation-notice.md"]) {
    assert.ok(xml.includes(value), value);
  }
  const artifact = process.env.MIRA_E3_OFFLINE_WORKBOOK;
  if (artifact) await writeFile(artifact, workbook, { flag: "wx" });
});

test("current validation is syntactic and cannot be the E3 promotion gate", async () => {
  const input = orbit.inputs[0];
  const text = await readFile(input.representationPath, "utf8");
  const [family, version, siteId, role, value, location, quote] = input.facts[0];
  const rowOnly = validateExtraction(input.file, {
    facts: [{ family, version, siteId, role, value, location, quote, status: "confirmed" }],
  }, text);
  assert.equal(rowOnly.doc.facts[0]?.status, "interpretation");

  const register = delta.inputs[1];
  const planned = validateExtraction(register.file, {
    facts: [{
      family: "protocol", version: "v2.0", siteId: "0007", role: "site_implemented",
      value: "2035-04-09", status: "confirmed", location: "page 99",
      quote: register.facts[2][6],
    }],
  }, register.text);
  assert.equal(planned.doc.facts[0]?.status, "confirmed");
  assert.equal(planned.doc.facts[0]?.source.location, "page 99");
});
