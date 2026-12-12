// Shared clinical writing Skills (2026-12-12): one Skill text per document type reaches Think, the Writer, the Judge and Revision; the
// selection is optional, recorded, and changes nothing when absent.
//   node --import ./scripts/shim/register.mjs scripts/test-clinical-documents.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);
const docs = await imp("src/tasks/clinical-documents.ts");
const { TASK_SKILLS, WRITER_TASKS } = await imp("src/tasks/skills.ts");
const { setupFor, JUDGE_TASK_SKILLS, JUDGE_CONVENTIONS } = await imp("src/runtime/setup.ts");
const { taskSkillsFor } = await imp("src/runtime/agent-image.ts");
const { clinicalSkillEntries } = await imp("src/utilities/skill-files.ts");
const { ProductionInput } = await imp("src/studio/document-production.ts");
const { CaseLedger } = await imp("src/studio/case.ts");
const api = await imp("src/studio/api.ts");

const NAMES = ["clinical-core", "mvr-writing", "follow-up-letter-writing", "deviation-report-writing", "capa-writing"];
const WRITER_ONLY = ["custom-document-task", "protocol-deviation-report", "document-revision", "document-edit-smoke"];

test("every role gets the same Skill texts; the Judge never gets the Writer's own task Skills", () => {
  for (const name of NAMES) assert.equal(TASK_SKILLS[name], docs.CLINICAL_DOCUMENT_SKILLS[name]);
  assert.equal(docs.CLINICAL_DOCUMENT_SKILLS["mvr-writing"], readFileSync(join(ROOT, "skills/clinical/mvr-writing/SKILL.md"), "utf8"));
  const installed = (role) => setupFor(role).map((s) => /^install task Skill (.+)$/.exec(s.name)?.[1]).filter(Boolean);
  for (const name of NAMES) {
    assert.ok(installed("writer").includes(name) && installed("revision").includes(name) && installed("judge").includes(name), name);
    assert.ok(taskSkillsFor("judge").some(([id]) => id === name) && taskSkillsFor("writer").some(([id]) => id === name), name);
  }
  for (const name of WRITER_ONLY) {
    assert.ok(!installed("judge").includes(name) && !JUDGE_TASK_SKILLS.includes(name) && !taskSkillsFor("judge").some(([id]) => id === name), name);
  }
  assert.match(JUDGE_CONVENTIONS, /when the instructions name them, clinical-core and the named clinical writing Skill/);
  assert.deepEqual([...WRITER_TASKS], ["protocol-deviation-report", "document-edit-smoke", "custom-document-task"], "no new Studio Writer task");
});

test("Think's clinical manifest carries the four document Skills with one-sentence descriptions (planner input stays small)", () => {
  const entries = clinicalSkillEntries(true);
  for (const name of NAMES.slice(1)) {
    const e = entries.find((x) => x.name === name);
    assert.ok(e, name);
    assert.ok(e.description.length < 260 && !/\.\s+\S/.test(e.description), `${name}: ${e.description.length}`);
    assert.doesNotMatch(e.body, /findDocuments|activate_skill|readDocument|proposeDocument/, "no Think tool names in a container Skill");
  }
  assert.ok(!clinicalSkillEntries(false).some((x) => x.name === "mvr-writing"), "only the workspace profile loads them");
});

test("documentType is optional: a proposal without it parses to exactly the earlier content (same digest); unknown types are refused", () => {
  const input = { instructions: "Write the letter.", files: ["a.docx"], output: "letter.docx", previousProposal: null };
  assert.equal(JSON.stringify(ProductionInput.parse(input)), JSON.stringify(input));
  assert.equal(ProductionInput.parse({ ...input, documentType: "follow-up-letter" }).documentType, "follow-up-letter");
  assert.equal(ProductionInput.safeParse({ ...input, documentType: "memo" }).success, false);
});

test("the selected Skill is named in the Writer brief, recorded on the run, and reaches the Judge with its own line", async () => {
  const store = () => { const m = new Map(); return { get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined), put: async (k, v) => { m.set(k, structuredClone(v)); },
    delete: async (k) => m.delete(k), transaction: async (f) => f({ get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async (k) => m.delete(k) }) }; };
  const ledgers = new Map();
  const sent = [];
  const rec = (id) => ({ runId: id, status: "collected", artifactsAvailable: true, outcome: "succeeded", execution: { status: "done" }, timings: {}, usage: {}, inputs: [],
    artifacts: [{ name: "letter.docx", kind: "deliverable", r2Key: "lk", size: 1, sha256: "1".repeat(64) }] });
  const env = {
    MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_JUDGE_ENABLED: "true", MIRA_BUDGET_RUN_USD: "1.00", MIRA_BUDGET_TASK_USD: "4.00", MIRA_BUDGET_MIN_START_USD: "0.25",
    CaseLedger: { getByName: (id) => ledgers.get(id) ?? (ledgers.set(id, new CaseLedger({ storage: store(), id: { name: id } }, { MIRA_FILES: { put: async () => {} } })), ledgers.get(id)) },
    DocumentAgent: { getByName: (id) => ({ startStudio: async (runId, req) => { sent.push({ runId, ...req }); return { status: "staging" }; }, status: async () => rec(id), abort: async () => false }) },
    MIRA_FILES: { get: async () => null, put: async () => {}, head: async () => null, list: async () => ({ objects: [] }) }
  };
  const call = (method, path, body) => api.handleStudio(new Request(`https://x${path}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env, new URL(`https://x${path}`));
  const id = `case-${crypto.randomUUID()}`;
  const L = env.CaseLedger.getByName(id);
  await L.create(id, "t");
  const ack = await L.ack();
  await L.addFile(ack.ackId, { name: "a.txt", key: "k", size: 1, sha256: "0", role: "reference" });

  assert.equal((await call("POST", `/api/studio/cases/${id}/runs`, { task: "custom-document-task", instructions: "Write it.", files: ["a.txt"], documentType: "memo" })).status, 400);
  const plain = await call("POST", `/api/studio/cases/${id}/runs`, { task: "custom-document-task", instructions: "Write it.", files: ["a.txt"] });
  assert.equal(plain.status, 202);
  assert.doesNotMatch(sent[0].instructions, /Skill \(SHA-256/, "no selection, no Skill line");
  assert.equal((await L.view()).runs[0].documentSkill, undefined);
  await L.settle((await L.view()).runs[0].runId, { costUsd: 0, started: true, outcome: "collected" });

  const r = await call("POST", `/api/studio/cases/${id}/runs`, { task: "custom-document-task", instructions: "Write the follow-up letter.", files: ["a.txt"], documentType: "follow-up-letter" });
  assert.equal(r.status, 202);
  const skill = await docs.documentSkill("follow-up-letter");
  assert.equal(skill.name, "follow-up-letter-writing");
  assert.ok(sent[1].instructions.includes(docs.writerSkillLine(skill)));
  const run = (await L.view()).runs.find((x) => x.runId === sent[1].runId);
  assert.deepEqual(run.documentSkill, skill);
  await L.settle(run.runId, { costUsd: 0, started: true, outcome: "collected" });

  const judged = await call("POST", `/api/studio/cases/${id}/judge`, { runId: run.runId, confirmPaid: true });
  assert.equal(judged.status, 202, JSON.stringify(await judged.clone().json()));
  const judge = sent.at(-1);
  assert.ok(judge.instructions.includes("Write the follow-up letter."), "the original instructions, verbatim (Studio records them without the platform wrapper)");
  assert.ok(judge.instructions.includes(docs.judgeSkillLine(skill)), "the Judge's own line");
});
