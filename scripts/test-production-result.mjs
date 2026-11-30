import test from "node:test";
import assert from "node:assert/strict";
import { productionResult } from "../src/studio/document-production.ts";

const caseId = "case-owner";
const runId = "writer-run";
const proposal = { runId: "think-proposal", output: "draft.docx", sha256: "proposal-digest" };
const entry = {
  runId, role: "writer", productionProposalId: proposal.runId, productionSha256: proposal.sha256,
  outcome: "collected", settled: true, unreconciled: false, uncertain: false
};
const output = {
  name: proposal.output, kind: "deliverable", verifiedInR2: true, signatureOk: true,
  r2Key: `runs/${runId}/artifacts/${proposal.output}`, size: 8, sha256: "artifact-digest"
};
const writer = { caseId, status: "collected", outcome: "succeeded", artifactsAvailable: true, artifacts: [output] };
const stored = { size: output.size, customMetadata: { sha256: output.sha256 } };

async function result(ledger = entry, record = writer, object = stored) {
  const env = {
    DocumentAgent: { getByName: (id) => {
      assert.equal(id, runId);
      return { status: async () => record };
    } },
    MIRA_FILES: { head: async (key) => {
      assert.equal(key, output.r2Key);
      return object;
    } }
  };
  return productionResult(env, { id: caseId, runs: [ledger] }, proposal);
}

test("a collected settlement can expose a separately verified successful Writer artifact", async () => {
  const found = await result();
  assert.equal(found.state, "succeeded");
  assert.equal(found.file.sha256, output.sha256);
});

test("a collected settlement alone does not authorize artifact reuse", async () => {
  for (const [label, ledger, record, object, expected] of [
    ["failed execution", entry, { ...writer, outcome: "failed" }, stored, "unavailable"],
    ["incomplete execution", entry, { ...writer, outcome: "partial" }, stored, "unavailable"],
    ["unsettled", { ...entry, settled: false }, writer, stored, "running"],
    ["uncertain dispatch", { ...entry, uncertain: true }, writer, stored, "uncertain"],
    ["unknown usage", { ...entry, unreconciled: true }, writer, stored, "uncertain"],
    ["cross-case Writer", entry, { ...writer, caseId: "case-other" }, stored, "unavailable"],
    ["different approval digest", { ...entry, productionSha256: "different" }, writer, stored, "pending"],
    ["unverified artifact", entry, { ...writer, artifacts: [{ ...output, verifiedInR2: false }] }, stored, "missing_output"],
    ["different stored digest", entry, writer, { ...stored, customMetadata: { sha256: "different" } }, "missing_output"]
  ]) assert.equal((await result(ledger, record, object)).state, expected, label);
});
