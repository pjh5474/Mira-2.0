// Owner-operated compatibility smoke. The development fixtures are public synthetic data.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { accountingRuns, EXPERIMENT_ID, LUNA_MODEL, verifyMode, violations } from "./lib/mode-vars.mjs";
import { compareProposal, langOf } from "./lib/e1r.mjs";

const base = "https://mira-dev.warwarsn.workers.dev";
const args = process.argv.slice(2);
const option = (name) => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
const experimentId = option("--experiment");
const version = option("--version");
const out = option("--out");
const capUsd = 0.09;
const requestUsd = 0.03;
const expected = { version, model: LUNA_MODEL, route: "openai-responses", experimentId, capUsd };
const set = JSON.parse(readFileSync(new URL("../evals/think-routing/utterances.dev.json", import.meta.url), "utf8"));
const missing = set.utterances.find((prompt) => prompt.id === "M06");
const inventory = set.utterances.find((prompt) => prompt.id === "T06");
const padding = Array.from({ length: 75 }, (_, i) => `합성 예시 ${i + 1}번은 빈 문서 목록과 누락된 자료를 확인하는 연습입니다.`).join("\n");
const repeated = `다음은 캐시 확인을 위한 합성 예시 목록입니다.\n${padding}\n현재 요청 한 가지만 한국어로 답해 주세요. ${missing.text}`;
const prompts = [repeated, repeated, inventory.text];
const files = set.fixtures[inventory.case];

if (args.includes("--dry") && args.length === 1) {
  console.log(JSON.stringify({ fixture: set.set, requests: prompts.length, promptLengths: prompts.map((prompt) => prompt.length), inventoryFiles: files, requestUsd, capUsd }));
  process.exit(0);
}
if (!args.includes("--confirm-experiment") || !EXPERIMENT_ID.test(experimentId ?? "") || !/^luna-compat-/.test(experimentId)
    || !/^[a-f0-9-]{36}$/i.test(version ?? "") || !out?.startsWith("runs/luna-compat-") || /[\\/]/.test(out.slice("runs/".length))) {
  throw new Error("After owner authorization use --confirm-experiment --experiment luna-compat-<id> --version <deployed UUID> --out runs/luna-compat-<id>");
}

const studio = readFileSync("runs/.studio-token", "utf8").trim();
const admin = readFileSync("runs/.admin-token", "utf8").trim();
async function call(token, path, method = "GET", body) {
  const binary = body instanceof Uint8Array;
  const r = await fetch(base + path, {
    method, redirect: "error", signal: AbortSignal.timeout(30_000),
    headers: { authorization: `Bearer ${token}`, ...(binary ? { "content-length": String(body.byteLength) } : body === undefined ? {} : { "content-type": "application/json" }) },
    body: binary ? body : body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: r.status, data: await r.json().catch(() => null) };
}
async function api(path, method, body, code = 200) {
  const { status, data } = await call(studio, `/api/studio${path}`, method, body);
  if (status !== code || !data) throw new Error(`${method ?? "GET"} ${path.split("?")[0]} returned HTTP ${status}`);
  return data;
}
async function ledger(id, allowAbsent = false) {
  const { status, data } = await call(admin, `/api/admin/ledger/${id}`);
  return accountingRuns(status, data, id, allowAbsent);
}
const experiment = `experiment-${experimentId}`;
const known = (row) => row?.settled === true && !row.uncertain && row.unreconciled === false;
const rounded = (amount) => Math.round(amount * 1e6) / 1e6;
const cost = (c) => {
  const plain = c.inputTokens - c.cachedInputTokens - (c.cacheWriteTokens ?? 0);
  return (plain * (c.cacheWriteTokens === null ? 0.125 : 0.10) + c.cachedInputTokens * 0.01
    + (c.cacheWriteTokens ?? 0) * 0.125 + c.outputTokens * 0.50) / 1e6;
};
const checkMode = async () => {
  const problems = violations("think", await api("/status"), expected);
  if (problems.length) throw new Error(problems.join("\n"));
};

await verifyMode(() => api("/status"), "think", expected, { attempts: 2, wait: () => sleep(2000) });
if ((await ledger(experiment, true)).length) throw new Error("the smoke needs an unused experiment ledger");
mkdirSync(out);
writeFileSync(`${out}/plan.json`, JSON.stringify({ ...expected, requestUsd, provider: "openai", fixture: set.set }, null, 2));
const cases = [];
const record = (name, value) => writeFileSync(`${out}/${name}.json`, JSON.stringify(value, null, 2));
try {
  for (const [index, text] of prompts.entries()) {
    const number = index + 1;
    const isInventory = number === 3;
    const prior = await ledger(experiment, index === 0);
    if (prior.length !== index || prior.some((row, i) => !known(row) || row.runId !== cases[i].runId)
        || prior.reduce((total, row) => total + row.spentUsd, requestUsd) > capUsd + 1e-9) throw new Error("experiment ledger or budget drift");
    const { id } = await api("/cases", "POST", { title: `Luna compatibility ${experimentId} ${number}` }, 201);
    if (!/^case-[a-f0-9-]{36}$/.test(id ?? "")) throw new Error("case creation returned no case ID");
    const path = `/cases/${id}`;
    if (isInventory) {
      const { ackId } = await api(`${path}/ack`, "POST");
      if (!ackId) throw new Error("synthetic upload acknowledgement unavailable");
      for (const name of files) await api(`${path}/files?name=${encodeURIComponent(name)}&ack=${encodeURIComponent(ackId)}&role=evidence`, "PUT",
        new TextEncoder().encode(`Synthetic compatibility fixture metadata only: ${name}`), 201);
    }
    await checkMode();
    const observation = { number, caseId: id, askStarted: true };
    record(`request-${number}`, observation);
    const ask = await api(`${path}/ask`, "POST", { text, key: `${experimentId}-${number}` }, 202);
    observation.runId = ask.thinkRunId;
    observation.submissionId = ask.submission?.submissionId;
    record(`request-${number}`, observation);
    if (!ask.accepted || !observation.runId || !observation.submissionId) throw new Error("missing Think submission identity");
    let sub;
    for (let poll = 0; poll < 90; poll++) {
      await checkMode();
      sub = await api(`${path}/ask/${encodeURIComponent(observation.submissionId)}`);
      if (sub.outcome && sub.outcome.state !== "in_progress") break;
      await sleep(2000);
    }
    const account = await call(admin, `/api/admin/think/${id}/requests`);
    const [request] = account.status === 200 && Array.isArray(account.data?.requests) ? account.data.requests : [];
    const caseRuns = await ledger(id);
    const expRuns = await ledger(experiment);
    Object.assign(observation, { outcome: sub?.outcome?.state, request, caseRuns, experimentRuns: expRuns });
    record(`request-${number}`, observation);
    const calls = request?.calls;
    if (account.data?.requests?.length !== 1 || request?.run_id !== observation.runId || request.model !== LUNA_MODEL
        || request.config?.route !== expected.route || request.request_usd !== requestUsd || request.exp_name !== experiment
        || request.exp_ack !== 1 || request.case_ack !== 1 || request.cost_known !== 1 || !calls?.length || calls.length > 5
        || calls.some((c) => c.state !== "usage" || c.finishReason !== "completed" || !c.usageRaw)) throw new Error("provider rejection or unverified terminal usage");
    const estimate = calls.reduce((total, c) => total + cost(c), 0);
    const matching = (r) => known(r) && r.role === "think" && r.runId === observation.runId && r.reservedUsd === requestUsd && r.spentUsd === rounded(estimate);
    if (Math.abs(request.cost_usd - estimate) > 1e-10 || estimate > requestUsd || caseRuns.length !== 1 || !matching(caseRuns[0])
        || expRuns.length !== number || !matching(expRuns.find((r) => r.runId === observation.runId))) throw new Error("unexpected execution or paired settlement mismatch");
    const { approvals } = await api(`${path}/ask`);
    if (!Array.isArray(approvals)) throw new Error("approval state unavailable");
    if (isInventory) {
      const view = await api(path);
      const caseFiles = view.files.map((file, i) => ({ id: `f${i + 1}-${file.sha256.slice(0, 8)}`, name: file.name }));
      const [proposal] = sub.outcome?.proposals ?? [];
      if (sub.outcome?.state !== "pending_approval" || sub.outcome.proposals.length !== 1 || approvals.length !== 1
          || approvals[0].executionId !== proposal.executionId
          || !compareProposal({ utilityId: "document-timeline", intent: "inventory", files }, proposal.input, caseFiles).ok) throw new Error("expected one valid parked inventory proposal");
      observation.proposal = proposal;
    } else {
      const { transcript } = await api(`${path}/ask/transcript`);
      const reply = transcript.filter((message) => message.role === "assistant").map((message) => message.text).join("\n");
      if (sub.outcome?.state !== "answered" || approvals.length || langOf(reply) !== "ko") throw new Error("expected a Korean reply without a proposal");
      observation.reply = reply;
    }
    await checkMode();
    cases.push(observation);
    record(`request-${number}`, observation);
  }
  record("summary", { requests: cases.length, cachedInputTokens: cases.slice(0, 2).map((r) => r.request.calls[0].cachedInputTokens) });
  console.log("Smoke checks passed. Verify gateway credential-source evidence and restore echo mode.");
} catch (error) {
  record("stopped", { reason: error.message, completed: cases.length });
  throw error;
}
