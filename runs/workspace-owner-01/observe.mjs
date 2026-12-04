import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { violations, accountingRuns } from "../../scripts/lib/mode-vars.mjs";

const base = "https://mira-dev.warwarsn.workers.dev";
const studio = "/api/studio";
const admin = "/api/admin";
const experimentId = "workspace-owner-01";
const envelope = "experiment-" + experimentId;
const dir = new URL("./", import.meta.url);
const file = (name) => new URL(name, dir);
const load = (name) => JSON.parse(readFileSync(file(name), "utf8"));
const save = (name, value) => writeFileSync(file(name), JSON.stringify(value, null, 2) + "\n");
const key = (route) => readFileSync(route.startsWith(admin) ? "runs/.admin-token" : "runs/.studio-token", "utf8").trim();
const fetchOwned = (route) => fetch(base + route, { headers: { authorization: "Bearer " + key(route) }, redirect: "error", signal: AbortSignal.timeout(15000) });
const json = async (route, allowed = [200]) => {
  const response = await fetchOwned(route);
  if (!allowed.includes(response.status)) throw Error(`${route}: HTTP ${response.status}`);
  return { http: response.status, body: await response.json() };
};
const take = async (name, route, allowed) => {
  const details = await json(route, allowed);
  save(name, { observedUtc: new Date().toISOString(), ...details });
  return details;
};
const options = { experimentId, capUsd: 0.30, model: "openai/gpt-6-luna", workspace: true };
const [phase, arg] = process.argv.slice(2);

if (phase === "ready" || phase === "restored") {
  if (!/^[0-9a-f-]{36}$/.test(arg ?? "")) throw Error("Expected the exact Wrangler deployment version");
  const mode = phase === "ready" ? "think" : "echo";
  for (let i = 1; i <= 2; i++) {
    const { body } = await take(`${phase}-status-${i}.json`, studio + "/status");
    const problems = violations(mode, body, { version: arg, ...(phase === "ready" ? options : {}) });
    if (phase === "restored" && body.thinkExperiment !== null) problems.push("restored version retained an experiment");
    if (problems.length) throw Error(problems.join(", "));
  }
  if (phase === "ready") {
    const ledger = await take("experiment-before.json", admin + "/ledger/" + envelope, [200, 404]);
    if (accountingRuns(ledger.http, ledger.body, envelope, true).length) throw Error("Experiment already has bookings");
  }
  console.log(`${phase}: exact version ${arg} verified twice`);
} else if (phase === "after-echo") {
  const { caseId, turns } = load("capture-summary.json");
  const turn = turns.find((row) => row.workbook);
  if (!turn) throw Error("No collected workbook is available");
  const route = `${studio}/cases/${caseId}/runs/${turn.runId}/artifacts/workbook.xlsx`;
  const response = await fetchOwned(route);
  const bytes = Buffer.from(await response.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (!response.ok || sha256 !== turn.workbook.sha256 || sha256 !== response.headers.get("x-mira-sha256") ||
    !bytes.equals(readFileSync(file(turn.workbook.name)))) throw Error("Post-echo download differs from the preserved workbook");
  for (const [name, ledgerId] of [["case", caseId], ["experiment", envelope]]) {
    const ledger = await take(`${name}-accounting-after-echo.json`, admin + "/ledger/" + ledgerId);
    if (JSON.stringify(ledger.body) !== JSON.stringify(load(`${name}-accounting.json`).body)) throw Error(`${name} ledger changed during restoration`);
  }
  save("artifact-after-echo.json", { http: response.status, sha256, size: bytes.length, identical: true });
  console.log(`Post-echo workbook is byte-identical (${bytes.length} bytes, SHA-256 ${sha256}). Both ledgers are unchanged.`);
} else if (phase === "progress") {
  const ledger = await take("experiment-progress.json", admin + "/ledger/" + envelope, [200, 404]);
  const runs = accountingRuns(ledger.http, ledger.body, envelope, true);
  console.log(JSON.stringify({ bookings: runs.length, settled: runs.filter((run) => run.settled).length,
    unresolved: runs.filter((run) => run.uncertain || run.unreconciled).length }));
} else if (phase === "collect") {
  const led = await take("experiment-accounting.json", admin + "/ledger/" + envelope, [200, 404]);
  const experimentRuns = accountingRuns(led.http, led.body, envelope, true);
  const caseList = (await json(studio + "/cases")).body.cases;
  const ready = Date.parse(load("ready-status-1.json").observedUtc);
  const cases = caseList.filter((c) => /^case-[0-9a-f-]{36}$/.test(c.id) && (arg ? c.id === arg : c.title === "SIM-HARBOR" && c.createdAt >= ready));
  if (cases.length !== 1) throw Error(`Expected one fresh owner test case, found ${cases.length}. Specify the owner-confirmed case ID.`);
  const caseId = cases[0].id;
  const root = studio + "/cases/" + caseId;
  const { body: view } = await take("case.json", root);
  const { body: history } = await take("history.json", root + "/ask/history");
  await take("transcript.json", root + "/ask/transcript?last=20");
  const { body: work } = await take("think-requests.json", admin + "/think/" + caseId + "/requests");
  const { body: caseLedger } = await take("case-accounting.json", admin + "/ledger/" + caseId);
  const match = new Set(experimentRuns.map((run) => run.runId));
  const requests = work.requests.filter((request) => request.exp_name === envelope);
  const expectedNames = ["harbor-startup-memo.pdf", "harbor-startup-handover.docx", "harbor-readiness-register.xlsx"];
  const records = [];
  const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
  for (const name of expectedNames) {
    if (!view.files.some((source) => source.name === name)) continue;
    const r = await fetchOwned(root + "/files?" + new URLSearchParams({ name }));
    if (!r.ok) throw Error(`Original ${name}: HTTP ${r.status}`);
    const bytes = Buffer.from(await r.arrayBuffer());
    const metadata = view.files.find((source) => source.name === name);
    const rep = readFileSync(`evals/clinical-workspace/${name}.reading.json`);
    const local = JSON.parse(rep);
    const sha256 = hash(bytes);
    if (sha256 !== r.headers.get("x-mira-sha256") || sha256 !== metadata.sha256 || sha256 !== local.originalSha256 ||
      !bytes.equals(readFileSync(`evals/clinical-workspace/${name}`))) throw Error(`Source hash mismatch for ${name}`);
    writeFileSync(file(name), bytes);
    writeFileSync(file(name + ".reading.json"), rep);
    records.push({ name, sha256, representationVerified: metadata.representation?.sha256 === hash(local.text) });
  }
  const turns = [];
  for (const [index, turn] of history.turns.entries()) {
    const request = requests.find((r) => r.run_id === turn.runId);
    if (!request) continue;
    const casing = caseLedger.runs.find((r) => r.runId === turn.runId);
    const experiment = experimentRuns.find((r) => r.runId === turn.runId);
    const paired = !!casing && !!experiment && casing.settled && experiment.settled && !casing.uncertain && !experiment.uncertain &&
      !casing.unreconciled && !experiment.unreconciled && casing.spentUsd === experiment.spentUsd && request.exp_ack === 1 && request.case_ack === 1;
    writeFileSync(file(`turn-${index + 1}-request.txt`), turn.request);
    if (turn.reply !== undefined) writeFileSync(file(`turn-${index + 1}-response.txt`), turn.reply);
    let workbook;
    if (turn.artifact && paired) {
      const route = root + "/runs/" + turn.runId + "/artifacts/workbook.xlsx";
      const r = await fetchOwned(route);
      if (!r.ok) throw Error(`Workbook: HTTP ${r.status}`);
      const bytes = Buffer.from(await r.arrayBuffer());
      const sha256 = hash(bytes);
      if (sha256 !== turn.artifact.sha256 || sha256 !== r.headers.get("x-mira-sha256") || bytes.length !== turn.artifact.size) throw Error("Workbook mismatch");
      const name = `turn-${index + 1}-workbook.xlsx`;
      writeFileSync(file(name), bytes);
      workbook = { name, http: r.status, sha256, size: bytes.length };
    }
    turns.push({ index: index + 1, runId: turn.runId, state: turn.state, notice: turn.notice, paired, workbook,
      calls: request.calls.length, latencyMs: request.terminal_at == null ? null : request.terminal_at - request.created_at,
      inputTokens: request.in_tok, outputTokens: request.out_tok, costUsd: request.cost_usd, activity: turn.activity, consulted: turn.sources.filter((s) => s.consulted).map((s) => s.name) });
  }
  const summary = { caseId, records, turns, unmatchedExperimentRuns: [...match].filter((runId) => !requests.some((request) => request.run_id === runId)) };
  save("capture-summary.json", summary);
  console.log(JSON.stringify(summary, null, 2));
} else throw Error("Use ready <version>, restored <version>, progress or collect [case id]");
