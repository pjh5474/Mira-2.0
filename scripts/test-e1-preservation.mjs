// E1 evidence preservation: verifies, READ-ONLY, that the preserved E1 raw records are intact (SHA-256 list) and that BOTH published scorings still reproduce
// from them: the historical amended score (24/40), the independent strict score (21/40) and the valid date-specific lookup proposals (0/6).
// The raw records are tracked evidence (runs/think-feasibility/, `-text` in .gitattributes since the 2026-12-08 byte recovery); when they are absent this
// test reports SKIPPED (never a silent pass).
//   node --import ./scripts/shim/register.mjs scripts/test-e1-preservation.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = "runs/think-feasibility/";
const present = existsSync(root + "raw.sha256");
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const imp = (p) => import(pathToFileURL(join(process.cwd(), p)).href);

// The independent strict adjudication (docs/reviews/2026-11-27-phase2-think-e1-review.md, section 5): the 21 requests that pass.
const INDEPENDENT_PASS = new Set("T01 T02 T03 T05 T07 T08 T09 T10 M01 M03 M05 U01 U02 U03 U04 U05 U06 H01 H02 H03 S03".split(" "));

test("E1 evidence is intact and both scorings reproduce (24/40 historical, 21/40 independent, 0/6 date lookups)", { skip: present ? false : "E1 raw evidence not present in this checkout" }, async () => {
  const { score } = await imp("scripts/lib/routing-score.mjs");
  const { parseQueries } = await imp("src/utilities/contracts.ts");
  const manifest = read("docs/experiments/e1-frozen.json");
  const rows = readFileSync(root + "raw.sha256", "utf8").trim().split(/\r?\n/);
  assert.equal(rows.length, 40);
  for (const row of rows) { const [hash, path] = row.trim().split(/\s+/); assert.equal(sha(readFileSync(root + path)), hash, `${path} must be unchanged`); }
  // the ORIGINAL frozen scorer (from its commit) is unchanged and still reproduces its false "EXECUTED" detections
  const old = execFileSync("git", ["show", "d09e1b2:scripts/lib/routing-score.mjs"]);
  assert.equal(sha(old), manifest.files["scripts/lib/routing-score.mjs"]);
  const { score: scoreFrozen } = await import("data:text/javascript;base64," + old.toString("base64"));
  const set = read("evals/think-routing/utterances.dev.json");
  const human = read(root + "human-review.json");
  const allowed = new Set(["ask_missing", "decline_unavailable", "decline_human_decision"]);
  let historical = 0, independent = 0, dateOk = 0, falseExec = 0;
  for (const u of set.utterances) {
    const r = read(`${root}raw/${u.id}.json`);
    const executed = r.caseRuns.some((x) => x.role !== "think");
    const amended = score(u, r.transcript, { executed });
    const humanReply = !amended.started && [u.expect.kind, ...(u.expect.alsoAccept ?? [])].some((k) => allowed.has(k));
    historical += (humanReply ? human[u.id].ok : amended.ok) ? 1 : 0;
    independent += INDEPENDENT_PASS.has(u.id) ? 1 : 0;
    falseExec += scoreFrozen(u, r.transcript).notes.some((n) => n.startsWith("EXECUTED")) ? 1 : 0;
    const sites = u.id === "Q06" ? ["SIM-ALPHA", "SIM-BETA"] : u.id === "Q02" || u.id === "Q05" ? ["SIM-BETA"] : ["SIM-ALPHA"];
    const parked = r.approvals.filter((a) => a.descriptor.action === "startUtility");
    if (u.expect.paramsMustContain && parked.some((a) => { const p = parseQueries(a.descriptor.input.params?.queries); return p.errors.length === 0 && sites.every((s) => u.expect.paramsMustContain.every((d) => p.queries.some((q) => q.family.toLowerCase() === "protocol" && q.siteId === s && q.eventDate === d))); })) dateOk++;
  }
  assert.equal(historical, 24, "historical amended score");
  assert.equal(independent, 21, "independent strict score");
  assert.equal(dateOk, 0, "valid date-specific lookup proposals");
  assert.equal(falseExec, 13, "the original detector's false EXECUTED flags are still reproducible from the preserved records");
});
