// Run only the nf-live-3 arm A continuation. Prepare under Product Echo before enabling Think.
//   node runs/nf-live-3/converse-a-rerun.mjs prepare|run
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { accountingRuns, violations } from "../../scripts/lib/mode-vars.mjs";
import { app, ctl, uploadDoc } from "./ctl.mjs";

const here = new URL(".", import.meta.url);
const out = new URL("arm-A-rerun/", here);
const read = (name, directory = here) => JSON.parse(readFileSync(new URL(name, directory), "utf8"));
const write = (name, value, flag = "wx") => writeFileSync(new URL(name, out), JSON.stringify(value, null, 2) + "\n", { flag });
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const historical = read("setup.json");
const org = `orgs/${historical.org}`;
const thread = "site-01-email-thread.docx";
const oldThread = read("thread-version.json");
const title = "nf-live-3 A (rerun): site 01 visit 2 follow-up";
const names = read("arm-A/record.json").sources.map((name) => name === oldThread.name ? thread : name);
const turns = [
  "We are preparing the follow-up for SYN-101 site 01, visit 2 (2026-11-02). One note for later: the PI asked that the follow-up letter be addressed to Dr. Mina Seo and copied to the site pharmacist, Mr. Jae-won Park. Please read the visit notes and SOP-MON-01 and tell me what the letter must cover.",
  "Clarification: the CRA confirmed the subject 01-003 consent deviation (signed the superseded ICF version 2.0) in the source documents on 2026-11-20. Please keep this date for the deviation deadlines.",
  "Preference for the rest of this conversation: answer in Korean, and put every deadline in a table.",
  "Correction: the confirmation date was 2026-11-21, not 2026-11-20. Please update what you remember.",
  "Here is the site's email thread since the visit, for context (attached as site-01-email-thread.docx). Please read SOP-DEV-02 section 6 and protocol section 10 in the originals and tell me which clauses apply to 01-003. Quote the clauses you rely on.",
  "Now give me the final summary for the letter: (1) the deviation log deadline and the sponsor reporting deadline for 01-003, counted from the confirmation date, with how you counted; (2) who the letter is addressed to and who is copied; (3) the language and format I asked you to use. Cite the sources.",
];

async function product(method, path, body, expectedStatus = 200) {
  const result = await app(method, path, body);
  assert.equal(result.status, expectedStatus, `${method} ${path} returned HTTP ${result.status}`);
  return result.json;
}

function ledger(label, mode) {
  execFileSync(process.execPath, [fileURLToPath(new URL("ledger.mjs", here)), label], { stdio: "inherit" });
  const snapshot = read(`ledger-${label}.json`);
  const live = mode === "product-think";
  const s = snapshot.status.body;
  assert.equal(snapshot.status.status, 200);
  assert.equal(s.environmentIndicator, "TEST");
  const issues = violations(mode, s, live ? { model: "openai/gpt-6.2-sol", experimentId: "nf-live-3", capUsd: 4,
    writerCaseUsd: 4, billing: "unified", specialist: false } : { writerCaseUsd: 2, specialist: false });
  assert.deepEqual(issues, []);
  if (live) assert.equal(s.thinkRequestUsd, 2);
  assert.equal(snapshot.activity.status, 200);
  assert.equal(snapshot.activity.body.complete, true);
  assert.deepEqual(snapshot.activity.body.active, []);
  const { status, body } = snapshot.experiment;
  const runs = accountingRuns(status, body, "experiment-nf-live-3");
  const { model, capUsd, requestUsd } = body.envelope;
  assert.deepEqual({ model, capUsd, requestUsd }, { model: "openai/gpt-6.2-sol", capUsd: 4, requestUsd: 2 });
  assert(runs.every((r) => r.settled && !r.unreconciled && !r.uncertain), "Cohort has open or unresolved usage");
  return { version: s.version, runs };
}

async function verifySources({ projectId, conversationId, docs }) {
  const { documents } = await product("GET", `${org}/projects/${projectId}/documents`);
  assert.equal(documents.length, docs.length, "Project catalog has unexpected documents");
  for (const doc of docs) {
    const entry = documents.find((d) => d.version.id === doc.versionId);
    assert(entry && entry.version.name === doc.name && entry.version.sha256 === doc.sha256 && entry.version.size === doc.size,
      `Registry mismatch for ${doc.name}`);
  }
  const email = docs.find((d) => d.name === thread);
  const retrieved = await ctl("/eval", { expr: `
    const response = await fetch(${JSON.stringify(`/api/app/${org}/versions/${email.versionId}/content`)}, {
      credentials: "same-origin", headers: { "x-mira-app": "1" }
    });
    if (!response.ok) return { status: response.status };
    const bytes = await response.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const sha256 = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
    return { status: response.status, size: bytes.byteLength, sha256 };` });
  assert.deepEqual(retrieved, { status: 200, size: email.size, sha256: read("arm-a-docx-reader-check.json").docxSha256 },
    "The registered DOCX differs from the bytes checked in the Reader");
  const view = await product("GET", `${org}/conversations/${conversationId}`);
  assert.deepEqual(view.sources.map((s) => s.versionId).sort(), docs.filter((d) => names.includes(d.name)).map((d) => d.versionId).sort());
  assert.deepEqual(view.turns, [], "The continuation must start at turn 1");
  assert.equal(view.usage.think.runs, 0);
  return view;
}

async function prepare() {
  assert(!existsSync(out), "Continuation evidence already exists");
  const before = ledger("arm-a-rerun-echo", "product-echo");
  const who = await product("GET", "me");
  assert.equal(who.environment, "TEST");
  const base = `${org}/projects/${historical.project}`;
  const { project, me } = await product("GET", base);
  assert.equal(me.role, "pm");
  assert(!project.blinded && !project.restrictBySite, "Unexpected scope of the original synthetic project");
  const { documents } = await product("GET", `${base}/documents`);
  const fixtures = historical.docs.map((d) => {
    const original = documents.find(({ version }) => version.id === d.versionId);
    assert(original && original.version.name === d.name && original.title === d.title && original.scope === "project" &&
      original.kind === "source" && !original.blinded, `Unexpected historical metadata for ${d.name}`);
    const bytes = readFileSync(new URL(`../nf-live-1/sources/${d.name}`, here));
    assert.equal(hash(bytes), original.version.sha256, `Historical digest mismatch for ${d.name}`);
    return { ...d, bytes };
  });
  const verified = read("arm-a-docx-reader-check.json");
  const docx = readFileSync(new URL(`sources/${thread}`, here));
  assert(verified.equalUtf8Bytes && verified.markdownSha256 === oldThread.sha256 && verified.docxSha256 === hash(docx), "DOCX Reader receipt does not match the inputs");
  fixtures.push({ name: thread, title: "Site 01 email thread since visit 2 (synthetic, DOCX)", versionId: oldThread.versionId, bytes: docx });

  mkdirSync(out);
  const { projectId } = await product("POST", `${org}/projects`, { name: `${project.name} (nf-live-3 A rerun)`,
    protocol: project.protocol, pmUserId: who.user.id }, 201);
  const setup = { projectId, originalProjectId: historical.project, baseline: before.runs, docs: [] };
  write("setup.json", setup);
  for (const fixture of fixtures) {
    const { status, json } = await uploadDoc(historical.org, projectId, fixture.name, fixture.title, fixture.bytes.toString("base64"));
    assert.equal(status, 201, `Upload failed for ${fixture.name}`);
    assert.equal(json.sha256, hash(fixture.bytes));
    setup.docs.push({ name: fixture.name, versionId: json.versionId, fromVersionId: fixture.versionId, sha256: json.sha256, size: json.size });
    write("setup.json", setup, "w");
  }
  const versionIds = names.map((name) => setup.docs.find((d) => d.name === name).versionId);
  const { conversationId } = await product("POST", `${org}/projects/${projectId}/conversations`, { title, versionIds }, 201);
  setup.conversationId = conversationId;
  write("setup.json", setup, "w");
  write("before-turn-1-view.json", await verifySources(setup));
  console.log(`Arm A prepared in ${conversationId}; no model requests were sent`);
}

async function run() {
  const setup = read("setup.json", out);
  assert(existsSync(new URL("before-turn-1-view.json", out)), "Submit only after verifying the prepared conversation");
  const before = ledger("arm-a-rerun-think", "product-think");
  assert.deepEqual(before.runs, setup.baseline, "Cohort changed after preparation");
  await verifySources(setup);
  const { projectId, conversationId } = setup;
  const path = `${org}/conversations/${conversationId}`;
  const url = `https://mira-company-test.miraculuscs.workers.dev/app/p/${projectId}/conversations/${conversationId}`;
  const record = { arm: "A", conversationId, deployment: before.version, turns: [] };
  write("record.json", record);
  let checked = before;
  for (const [i, text] of turns.entries()) {
    const n = i + 1;
    assert(checked.runs.reduce((sum, r) => sum + r.spentUsd, 0) <= 2, "Insufficient cohort headroom for the $2 reservation");
    const key = `nf-a-rerun-${n}-${randomUUID().slice(0, 8)}`;
    const turn = { n, key, text, startedAt: new Date().toISOString() };
    record.turns.push(turn);
    write("record.json", record, "w");
    const ask = await app("POST", `${path}/ask`, { key, text });
    turn.ask = ask;
    write("record.json", record, "w");
    if (ask.status === 202) {
      const deadline = Date.now() + 8 * 60_000;
      do {
        await wait(3000);
        const status = await app("GET", `${path}/ask-status?key=${encodeURIComponent(key)}`);
        turn.final = status.json?.turn ?? status.json;
        if (turn.final?.elapsedMs != null && turn.final.settling === false) break;
      } while (Date.now() < deadline);
      write("record.json", record, "w");
    }
    const view = await product("GET", path);
    write(`turn-${n}-view.json`, view);
    await ctl("/nav", { url });
    await wait(4000);
    await ctl("/shot", { file: fileURLToPath(new URL(`turn-${n}.png`, out)) });
    assert(ask.status === 202 && turn.final?.state === "answered" && turn.final.elapsedMs != null && turn.final.settling === false,
      `Stopped at turn ${n}: ${turn.final?.state ?? `HTTP ${ask.status} or unfinished`}`);
    assert.equal(view.usage.think.unknownSpendRuns, 0, `Unresolved case usage after turn ${n}`);
    assert.equal(view.usage.think.active, 0, `Unfinished case execution after turn ${n}`);
    checked = ledger(`arm-a-rerun-turn-${n}`, "product-think");
    assert.equal(checked.version, before.version, "Deployment changed during the continuation");
    assert.equal(checked.runs.length, before.runs.length + n, "Another cohort request appeared");
    assert(checked.runs.some((r) => r.runId === turn.final.runId && r.outcome === "answered"), `Turn ${n} not settled as answered in the cohort`);
  }
}

const command = process.argv[2];
if (command === "prepare") await prepare();
else if (command === "run") await run();
else throw new Error("Specify prepare or run");
