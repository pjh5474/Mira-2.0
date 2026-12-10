// kr-sol-1 shared helpers. Evidence files are written once (never overwritten) unless a step explicitly updates its own progress record.
// Tokens are read from %USERPROFILE%\.mira\company-test\ exactly as scripts/mode.mjs reads them, held in memory and never printed.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { accountingRuns, parseJsonc, resolveTarget, tokenPaths, violations } from "../../scripts/lib/mode-vars.mjs";

export const here = new URL(".", import.meta.url);
export const plan = JSON.parse(readFileSync(new URL("plan.json", here), "utf8"));
export const corpusRoot = new URL("../../evals/knowledge-retrieval/", import.meta.url);
export const manifest = JSON.parse(readFileSync(new URL("corpus/manifest.json", corpusRoot), "utf8")).documents;
export const questions = JSON.parse(readFileSync(new URL("questions.json", corpusRoot), "utf8")).questions;
export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const fixtureUrl = (doc) => {
  const url = new URL(doc.path, corpusRoot);
  assert(!fileURLToPath(url).split(/[\\/]/).includes("evaluator"), "Evaluator materials are never read or uploaded");
  return url;
};
export const fixtureBytes = (doc) => {
  const bytes = readFileSync(fixtureUrl(doc));
  assert.equal(sha256(bytes), doc.sha256, `Fixture digest differs for ${doc.id}`);
  return bytes;
};
export const baseName = (doc) => doc.path.split("/").pop();

export const evidence = (relative) => new URL(relative, here);
export function readEvidence(relative) { return JSON.parse(readFileSync(evidence(relative), "utf8")); }
export function writeEvidence(relative, value, { update = false } = {}) {
  const url = evidence(relative);
  mkdirSync(new URL(".", url), { recursive: true });
  if (!update) assert(!existsSync(url), `${relative} exists; evidence is never overwritten`);
  writeFileSync(url, JSON.stringify(value, null, 2) + "\n");
}
export const hasEvidence = (relative) => existsSync(evidence(relative));

/** Operator reads of the company-test deployment (studio status, admin ledgers and records). Metadata, plus the company-test-only trace. */
const target = (() => {
  const r = resolveTarget("status", ["--env", "company-test", "--profile", "company"], { environ: process.env, home: homedir(), config: parseJsonc(readFileSync("wrangler.jsonc", "utf8")) });
  assert.deepEqual(r.problems, [], "company-test target");
  return r.target;
})();
const tokens = tokenPaths(target, homedir());
export async function operator(path, kind = "admin") {
  const x = await fetch(target.base + path, { signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${readFileSync(tokens[kind], "utf8").trim()}` } });
  return { status: x.status, body: await x.json().catch(() => null) };
}

/**
 * A deployment snapshot (status, Product activity, the kr-sol-1 envelope), checked against the expected arm. `knowledgeSearch` is the
 * readiness report's workerConfig for arm B and undefined for arm A and Echo. Returns { snapshot, version, runs, settledUsd }.
 */
export async function deploymentSnapshot(label, mode, knowledgeSearch) {
  const snapshot = { label, at: new Date().toISOString(), status: await operator("/api/studio/status", "studio"),
    activity: await operator("/api/admin/product/activity"), experiment: await operator(`/api/admin/ledger/experiment-${plan.experiment}`) };
  writeEvidence(`ledger/${label}.json`, snapshot);
  const s = snapshot.status.body;
  assert.equal(snapshot.status.status, 200);
  assert.equal(s.environmentIndicator, "TEST");
  const live = mode === "product-think";
  assert.deepEqual(violations(mode, s, live ? { model: plan.model, experimentId: plan.experiment, capUsd: plan.cohortCapUsd,
    writerCaseUsd: plan.conversationCeilingUsd, billing: "unified", specialist: false, knowledgeSearch } : { writerCaseUsd: 2, specialist: false }), []);
  assert.equal(snapshot.activity.status, 200);
  assert.equal(snapshot.activity.body.complete, true);
  assert.deepEqual(snapshot.activity.body.active, [], "Product activity is not quiescent");
  if (!live) return { snapshot, version: s.version, runs: [], settledUsd: 0 };
  assert.equal(s.thinkRequestUsd, plan.requestReservationUsd);
  const runs = accountingRuns(snapshot.experiment.status, snapshot.experiment.body, `experiment-${plan.experiment}`, true);
  if (snapshot.experiment.status === 200) {
    const { model, capUsd, requestUsd } = snapshot.experiment.body.envelope;
    assert.deepEqual({ model, capUsd, requestUsd }, { model: plan.model, capUsd: plan.cohortCapUsd, requestUsd: plan.requestReservationUsd });
  }
  assert(runs.every((r) => r.settled && !r.unreconciled && !r.uncertain), "The cohort has open or unresolved usage");
  return { snapshot, version: s.version, runs, settledUsd: runs.reduce((sum, r) => sum + r.spentUsd, 0) };
}

/** Cloudflare REST for the dedicated AI Search namespace (token: %USERPROFILE%\.mira\company-test\eval-api-token, AI Search Edit and Run). */
export const ACCOUNT = target.account;
export const API = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}`;
export async function cloudflare(method, path, body, headers = {}) {
  const token = readFileSync(join(homedir(), ".mira", "company-test", "eval-api-token"), "utf8").trim();
  const t0 = performance.now();
  const r = await fetch(API + path, { method, headers: { authorization: `Bearer ${token}`, ...headers }, body, signal: AbortSignal.timeout(60_000) });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, ok: r.status >= 200 && r.status < 300, json, ms: Math.round(performance.now() - t0), ...(json ? {} : { text: text.slice(0, 300) }) };
}
export const errorsOf = (r) => JSON.stringify(r.json?.errors ?? r.text ?? r.status).slice(0, 400);

/**
 * One recorded implementation candidate for both arms: candidate.json records the git tree hashes of everything a deploy is built from.
 * A block refuses to run if any of those paths differs from the record or has uncommitted changes (mode.mjs deploys the working tree).
 */
export const CANDIDATE_PATHS = ["src", "wrangler.jsonc", "package.json", "package-lock.json", "scripts/mode.mjs", "scripts/lib"];
export function candidateProblems() {
  const git = (...args) => { const r = spawnSync("git", args, { encoding: "utf8" }); return r.status === 0 ? r.stdout.trim() : null; };
  if (!hasEvidence("candidate.json")) return ["candidate.json is missing"];
  const recorded = readEvidence("candidate.json").trees ?? {};
  const out = [];
  for (const path of CANDIDATE_PATHS) {
    const tree = git("rev-parse", `HEAD:${path}`);
    if (!tree || tree !== recorded[path]) out.push(`${path} differs from the recorded candidate`);
  }
  const dirty = git("status", "--porcelain", "--", ...CANDIDATE_PATHS);
  if (dirty === null || dirty) out.push(`uncommitted changes in deployed paths: ${dirty ?? "git status failed"}`);
  return out;
}
