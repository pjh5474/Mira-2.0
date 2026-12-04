import { randomUUID, createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { violations } from "../../scripts/lib/mode-vars.mjs";

const dir = new URL("./", import.meta.url);
const path = (name) => new URL(name, dir);
const load = (name) => JSON.parse(readFileSync(path(name), "utf8"));
const save = (name, value) => writeFileSync(path(name), JSON.stringify(value, null, 2) + "\n");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const log = (name, values) => appendFileSync(path(name), JSON.stringify({ utc: new Date().toISOString(), ...values }) + "\n");
const experimentId = "timeline-demo-01";
const model = "openai/gpt-6-luna";
const base = "https://mira-dev.warwarsn.workers.dev";
const studio = readFileSync("runs/.studio-token", "utf8").trim();
const admin = readFileSync("runs/.admin-token", "utf8").trim();
const auth = (token) => ({ authorization: `Bearer ${token}` });
const api = async (route, { method = "GET", token = studio, body, bytes } = {}) => {
  const headers = auth(token);
  if (body !== undefined) headers["content-type"] = "application/json";
  if (bytes) headers["content-length"] = String(bytes.length);
  const response = await fetch(base + route, { method, headers, redirect: "error", signal: AbortSignal.timeout(15000), body: bytes ?? (body === undefined ? undefined : JSON.stringify(body)) });
  return { http: response.status, body: await response.json().catch(() => null) };
};
const requireHttp = (r, expected, operation) => {
  if (r.http !== expected) throw Error(`${operation}: HTTP ${r.http}`);
  return r.body;
};
const status = async () => requireHttp(await api("/api/studio/status"), 200, "Studio status");
const expectedProfile = (version) => ({ version, model, experimentId, capUsd: 0.03, timeline: true });
const expectStatus = (mode, status, expect) => {
  const problems = violations(mode, status, expect);
  if (!expect.version || problems.length) throw Error(problems.join("; ") || "missing exact version");
};
const experimentRoute = `/api/admin/ledger/experiment-${experimentId}`;
const ensureFresh = async () => {
  const exp = await api(experimentRoute, { token: admin });
  if (exp.http !== 404 || exp.body?.error !== "ledger_not_found" || exp.body?.id !== `experiment-${experimentId}`) throw Error("Experiment is not fresh or accounting is unavailable");
};

const [command, version] = process.argv.slice(2);
if (command === "register") {
  const startingVersion = load("starting-echo.json")[0].body.version;
  expectStatus("echo", await status(), { version: startingVersion });
  await ensureFresh();
  writeFileSync(path("registration-attempt.txt"), new Date().toISOString(), { flag: "wx" });
  const cases = "/api/studio/cases";
  const created = await api(cases, { method: "POST", body: { title: "SIM-ORBIT Timeline" } });
  save("case-created.json", created);
  const { id } = requireHttp(created, 201, "case create");
  if (!/^case-[a-f0-9-]{36}$/.test(id)) throw Error("Unexpected case ID");
  const route = cases + "/" + id;
  const manifest = load("source-manifest.json");
  const acknowledgement = await api(route + "/ack", { method: "POST" });
  save("acknowledgement.json", acknowledgement);
  const { ackId } = requireHttp(acknowledgement, 200, "synthetic acknowledgement");
  for (const source of manifest) {
    const bytes = readFileSync(path(source.name));
    if (bytes.length !== source.size || hash(bytes) !== source.sha256) throw Error("Snapshot mismatch: " + source.name);
    const upload = await api(route + "/files?" + new URLSearchParams({ name: source.name, ack: ackId, role: "evidence" }), { method: "PUT", bytes });
    log("uploads.jsonl", { name: source.name, ...upload });
    requireHttp(upload, 201, "register " + source.name);
  }
  const registered = requireHttp(await api(route), 200, "registered case");
  save("case-registered.json", registered);
  if (registered.id !== id || registered.files.length !== manifest.length || registered.runs.length || manifest.some((s) => !registered.files.some((f) => f.name === s.name && f.size === s.size && f.sha256 === s.sha256 && f.role === "evidence" && f.ackId === ackId))) throw Error("Registered sources differ from the freeze");
  const accounting = requireHttp(await api("/api/admin/ledger/" + id, { token: admin }), 200, "case accounting");
  if (accounting.id !== id || !Array.isArray(accounting.runs) || accounting.runs.length) throw Error("Case accounting is not fresh");
  save("case-accounting-before.json", accounting);
  console.log(`Registered and verified four source files in ${id}`);
} else if (command === "run") {
  const caseId = load("case-registered.json").id;
  const route = `/api/studio/cases/${caseId}`;
  const requestsRoute = `/api/admin/think/${caseId}/requests`;
  const accountingRoute = `/api/admin/ledger/${caseId}`;
  const readAccounting = async () => {
    const [requests, caseLedger, experimentLedger] = await Promise.all([api(requestsRoute, { token: admin }), api(accountingRoute, { token: admin }), api(experimentRoute, { token: admin })]);
    save("think-requests.json", requests);
    save("case-accounting.json", caseLedger);
    save("experiment-accounting.json", experimentLedger);
    return { requests, caseLedger, experimentLedger };
  };
  const submit = async () => {
    const live = await status();
    expectStatus("think", live, expectedProfile(version));
    save("think-status-before-ask.json", live);
    await ensureFresh();
    const key = randomUUID();
    const text = readFileSync(path("request.txt"), "utf8");
    const start = Date.now();
    writeFileSync(path("submit-attempt.json"), JSON.stringify({ utc: new Date(start).toISOString(), key, caseId, version, authorizedReservationUsd: 0.03 }) + "\n", { flag: "wx" });
    const accepted = await api(route + "/ask", { method: "POST", body: { task: "timeline", text, key } });
    save("submit.json", accepted);
    const booking = requireHttp(accepted, 202, "single Studio request");
    const submissionId = booking.submission?.submissionId;
    if (!submissionId || !booking.thinkRunId) throw Error("Booking identity missing");
    console.log(`Submitted once. ${booking.thinkRunId} / ${submissionId}`);
    let final;
    while (Date.now() - start < 135000) {
      await wait(1500);
      let r;
      try { r = await api(route + "/ask/" + encodeURIComponent(submissionId)); }
      catch { log("polls.jsonl", { transportError: true }); continue; }
      log("polls.jsonl", { http: r.http, state: r.body?.outcome?.state ?? null, sdkStatus: r.body?.status ?? null, elapsedMs: Date.now() - start });
      if (r.http === 200 && r.body?.outcome?.state && r.body.outcome.state !== "in_progress") {
        final = r.body;
        save("terminal-submission.json", final);
        save("timing.json", { startUtc: new Date(start).toISOString(), terminalReadUtc: new Date().toISOString(), elapsedMs: Date.now() - start });
        if (typeof final.reply === "string") writeFileSync(path("agent-response.txt"), final.reply, { flag: "wx" });
        break;
      }
    }
    if (!final) throw Error("Studio observation window ended with no terminal result");
    const accounting = await readAccounting();
    const req = accounting.requests.body?.requests?.[0];
    const cs = accounting.caseLedger.body?.runs?.find((r) => r.runId === booking.thinkRunId);
    const ex = accounting.experimentLedger.body?.runs?.find((r) => r.runId === booking.thinkRunId);
    const known = [cs, ex].every((r) => r?.settled && !r.uncertain && !r.unreconciled && Number.isFinite(r.spentUsd)) && cs.spentUsd === ex.spentUsd && !!req?.cost_known && req.cost_usd === cs.spentUsd;
    console.log(JSON.stringify({ outcome: final.outcome.state, invocations: req?.calls?.length, estimatedCostUsd: req?.cost_usd, knownPairedSettlement: known }));
    if (!known || final.outcome.state !== "answered") throw Error("Studio request ended without a successful, known paired settlement: " + final.outcome.state);
    if (accounting.requests.body.requests.length !== 1 || accounting.caseLedger.body.runs.length !== 1 || accounting.experimentLedger.body.runs.length !== 1 || req.model !== model || req.calls?.length > 10) throw Error("Unexpected execution or accounting record");
    const view = requireHttp(await api(route), 200, "run history");
    save("studio-run-history.json", view);
    const artifact = view.runs.find((r) => r.runId === booking.thinkRunId)?.artifacts?.[0];
    if (artifact?.name !== "document-timeline.xlsx") throw Error("Studio run history has no published workbook");
    const response = await fetch(base + route + `/runs/${booking.thinkRunId}/artifacts/${artifact.name}`, { headers: auth(studio), signal: AbortSignal.timeout(15000), redirect: "error" });
    if (!response.ok) throw Error("Artifact download: HTTP " + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    const sha256 = hash(bytes);
    const headerHash = response.headers.get("x-mira-sha256");
    if (sha256 !== headerHash || sha256 !== artifact.sha256 || bytes.length !== artifact.size) throw Error("Artifact verification failed");
    writeFileSync(path(artifact.name), bytes, { flag: "wx" });
    save("download-verification.json", { utc: new Date().toISOString(), http: response.status, name: artifact.name, size: bytes.length, sha256, headerHash, runHistoryHash: artifact.sha256, contentType: response.headers.get("content-type") });
    console.log(`Downloaded ${artifact.name}, ${bytes.length} bytes, SHA-256 ${sha256}`);
  };
  try {
    await submit();
  } finally {
    if (existsSync(path("submit-attempt.json"))) {
      const evidence = await Promise.allSettled([readAccounting(), api(route + "/ask/transcript?last=30").then((r) => save("transcript.json", r)), api(route + "/ask/usage").then((r) => save("usage.json", r))]);
      save("evidence-reads.json", evidence.map((r) => r.status));
    }
  }
} else if (command === "restored" || command === "starting-echo") {
  const records = [];
  for (let i = 0; i < 2; i++) {
    const state = await status();
    expectStatus("echo", state, { version });
    if (command === "restored" && state.thinkTimelineEnabled !== false) throw Error("Timeline disabled state unavailable");
    records.push({ utc: new Date().toISOString(), ...state });
    save(command === "restored" ? "restored-echo.json" : "starting-echo-after-activation-failure.json", records);
    if (!i) await wait(2000);
  }
  console.log(`Two exact-version echo reads confirmed ${version}. Timeline, Think and paid Claude disabled.`);
} else {
  throw Error("Use register, run, or restored");
}
