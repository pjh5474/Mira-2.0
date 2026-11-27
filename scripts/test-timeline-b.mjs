// Section B regression tests (review P2-11..P2-14 and Claude Code findings 4-5), each reproducing the reported defect with small synthetic facts.
//   node --import ./scripts/shim/register.mjs scripts/test-timeline-b.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const imp = (p) => import(pathToFileURL(join(process.cwd(), p)).href);
const { buildTimeline, lookupApplicable, parseWhen } = await imp("src/utilities/timeline/model.ts");
const { validateExtraction, containsDate, dateForms } = await imp("src/utilities/timeline/extract.ts");
const { buildXlsx } = await imp("src/export/xlsx.ts");

const src = (file = "doc.pdf") => ({ file, location: "p1", quote: "q" });
const fact = (role, value, o = {}) => ({ family: "protocol", version: "2.0", role, value, status: "confirmed", source: src(), ...o });
const doc = (facts, o = {}) => ({ file: "doc.pdf", docType: "protocol", facts, clues: [], studyId: "S1", ...o });
const Q = { family: "protocol", siteId: "SIM-ALPHA", eventDate: "2032-06-10" };

test("P2-11: a site implementation BEFORE the effective date is a contradiction, not a determined version", () => {
  const tl = buildTimeline([doc([fact("effective", "2032-07-01"), fact("site_implemented", "2032-06-01", { siteId: "SIM-ALPHA" })])]);
  const r = lookupApplicable(tl, Q);
  assert.notEqual(r.status, "determined");
  assert.ok(r.reasons.some((x) => /precedes the effective date/.test(x)));
});

test("P2-11: an interpretation-only site implementation, or a conflicting effective date, never determines a version", () => {
  const interp = buildTimeline([doc([fact("site_implemented", "2032-06-01", { siteId: "SIM-ALPHA", status: "interpretation" })])]);
  assert.notEqual(lookupApplicable(interp, Q).status, "determined");
  const conflict = buildTimeline([doc([fact("effective", "2032-05-01"), fact("effective", "2032-05-09", { source: src("other.pdf") }), fact("site_implemented", "2032-06-01", { siteId: "SIM-ALPHA" })])]);
  assert.notEqual(lookupApplicable(conflict, Q).status, "determined");
});

test("P2-11: a confirmed, consistent site implementation still determines the version", () => {
  const tl = buildTimeline([doc([fact("effective", "2032-05-01"), fact("site_implemented", "2032-06-01", { siteId: "SIM-ALPHA" })])]);
  const r = lookupApplicable(tl, Q);
  assert.equal(r.status, "determined");
  assert.equal(r.version, "2.0");
});

test("P2-11: a missing version identifier is never reported as a determined (empty) version", () => {
  const tl = buildTimeline([doc([fact("site_implemented", "2032-06-01", { siteId: "SIM-ALPHA", version: undefined })])]);
  const r = lookupApplicable(tl, Q);
  assert.notEqual(r.status, "determined");
});

test("P2-12: facts of two studies are not silently merged and no applicable version is given across studies", () => {
  const a = doc([fact("effective", "2032-05-01", { source: src("a.pdf") }), fact("site_implemented", "2032-06-01", { siteId: "SIM-ALPHA", source: src("a.pdf") })], { file: "a.pdf", studyId: "S1" });
  const b = doc([fact("effective", "2032-05-09", { source: src("b.pdf") }), fact("site_implemented", "2032-06-04", { siteId: "SIM-ALPHA", source: src("b.pdf") })], { file: "b.pdf", studyId: "S2" });
  const tl = buildTimeline([a, b]);
  assert.ok(tl.findings.some((f) => f.subject === "study identity" && f.severity === "high"));
  assert.notEqual(lookupApplicable(tl, Q).status, "determined");
});

test("P2-12: '1' and '1.0' are ONE version (one row), not two rows that compare equal", () => {
  const tl = buildTimeline([doc([fact("effective", "2032-05-01", { version: "1" }), fact("approved", "2032-04-01", { version: "1.0" })])]);
  assert.equal(tl.rows.filter((r) => r.siteId === "*").length, 1);
  assert.equal(tl.rows[0].version, "1.0");
});

test("P2-12: invalid clock values, offsets and seconds are refused instead of silently accepted or collapsed", () => {
  for (const bad of ["2032-06-01T25:65", "2032-06-01T24:00", "2032-06-01T10:60", "2032-06-01T10:00+99:99", "2032-06-01T10:00+15:00", "2032-06-01T10:00:30", "2032-06-01Z", "2032-02-30", "2032-6-1"]) assert.equal(parseWhen(bad), null, bad);
  for (const ok of ["2032-06-01", "2032-06-01T10:00", "2032-06-01T10:00+09:00", "2032-06-01 10:00Z"]) assert.notEqual(parseWhen(ok), null, ok);
  assert.equal(parseWhen("2032-06-01").precision, "day");
  assert.equal(parseWhen("2032-06-01T10:00").precision, "minute");
});

test("CC-4: an unpadded date form no longer matches inside a longer date", () => {
  assert.equal(containsDate("approved 2032.6.21", dateForms("2032-06-02")), false, "2032.6.2 is not 2032.6.21");
  assert.equal(containsDate("approved 2032.6.2.", dateForms("2032-06-02")), true);
  assert.equal(containsDate("12032.6.2", dateForms("2032-06-02")), false);
  assert.equal(containsDate("2032년 6월 2일 승인", dateForms("2032-06-02")), true);
  assert.equal(containsDate("2032년 6월 21일", dateForms("2032-06-02")), false);
  const text = "Protocol approved 2032.6.21 by the IRB.";
  const { doc: d, rejected } = validateExtraction("p.pdf", { docType: "protocol", facts: [{ family: "protocol", version: "1.0", role: "approved", value: "2032-06-02", status: "confirmed", quote: "approved 2032.6.21" }] }, text);
  assert.equal(d.facts.length, 0);
  assert.match(rejected[0].reason, /does not contain the date/);
});

test("CC-5: 시행 alone does not confirm a SITE implementation; it stays an interpretation", () => {
  const text = "기관 시행일 2032-06-12";
  const { doc: d } = validateExtraction("r.pdf", { docType: "register", facts: [{ family: "protocol", version: "2.0", siteId: "SIM-ALPHA", role: "site_implemented", value: "2032-06-12", status: "confirmed", quote: "기관 시행일 2032-06-12" }] }, text);
  assert.equal(d.facts[0].status, "interpretation");
  const t2 = "기관 적용일 2032-06-12";
  const { doc: d2 } = validateExtraction("r.pdf", { docType: "register", facts: [{ family: "protocol", version: "2.0", siteId: "SIM-ALPHA", role: "site_implemented", value: "2032-06-12", status: "confirmed", quote: "기관 적용일 2032-06-12" }] }, t2);
  assert.equal(d2.facts[0].status, "confirmed");
});

test("P2-13: facts beyond the first 200 are reported as truncated, not silently dropped", () => {
  const facts = Array.from({ length: 205 }, () => ({ family: "protocol", version: "1.0", role: "approved", value: "2032-06-02", status: "confirmed", quote: "approved 2032-06-02" }));
  const { doc: d, rejected } = validateExtraction("p.pdf", { docType: "protocol", facts }, "approved 2032-06-02");
  assert.equal(d.facts.length, 200);
  assert.ok(rejected.some((r) => /5 facts beyond the first 200/.test(r.reason)));
});

test("P2-14: aggregate workbook limits are enforced before allocation", async () => {
  const cols = (n) => Array.from({ length: n }, (_, i) => ({ header: `c${i}` }));
  await assert.rejects(buildXlsx([{ name: "wide", columns: cols(61), rows: [] }]), /columns/);
  await assert.rejects(buildXlsx([{ name: "many", columns: cols(30), rows: Array.from({ length: 10000 }, () => Array(30).fill("x")) }]), /aggregate limit/);
  await assert.rejects(buildXlsx([{ name: "text", columns: cols(1), rows: Array.from({ length: 200 }, () => ["x".repeat(30000)]) }]), /aggregate limit/);
  const ok = await buildXlsx([{ name: "ok", columns: cols(2), rows: [["a", "b"]] }]);
  assert.equal(String.fromCharCode(ok[0], ok[1]), "PK");
});
