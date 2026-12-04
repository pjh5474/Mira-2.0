import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const root = new URL("./", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, root), "utf8"));
const save = (name, value) => writeFileSync(new URL(name, root), JSON.stringify(value, null, 2) + "\n");
const digest = (bytes, algorithm = "sha256") => createHash(algorithm).update(bytes).digest("hex");
const states = read("restored-echo.json");
if (states.length !== 2 || states.some((s) => s.version !== states[0].version || s.runtime !== "echo" || s.thinkEnabled !== false || s.thinkTimelineEnabled !== false || s.paidExecution !== false)) throw Error("Echo restoration must be verified first");

const caseId = read("case-registered.json").id;
const runId = read("submit.json").body.thinkRunId;
const experiment = "experiment-timeline-demo-01";
if (!/^case-[0-9a-f-]{36}$/.test(caseId) || !/^think-[0-9a-f-]{36}$/.test(runId)) throw Error("Unexpected case or run identity");
const terminal = read("terminal-submission.json");
if (terminal.thinkRunId !== runId || terminal.status !== "error" || terminal.artifact !== null) throw Error("Expected the failed, unpublished request");
const base = "https://mira-dev.warwarsn.workers.dev";
const get = (url, token) => fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000), redirect: "error" });
const credential = (name) => readFileSync(`runs/.${name}-token`, "utf8").trim();
const ledgers = await Promise.all([caseId, experiment].map(async (id) => {
  const r = await get(base + "/api/admin/ledger/" + id, credential("admin"));
  return { http: r.status, body: await r.json() };
}));
save("post-restore-accounting.json", ledgers);
const knownCost = Math.round(read("think-requests.json").body.requests[0].cost_usd * 1e6) / 1e6;
for (const [i, id] of [caseId, experiment].entries()) {
  const response = ledgers[i];
  const rows = response.body.runs;
  const entry = rows?.[0];
  if (response.http !== 200 || response.body.id !== id || rows.length !== 1 || entry.runId !== runId || !entry.settled || entry.uncertain || entry.unreconciled || entry.spentUsd !== knownCost) throw Error("Paired settlement could not be established");
}

const studioRoute = base + `/api/studio/cases/${caseId}`;
const history = await get(studioRoute, credential("studio"));
const view = { http: history.status, body: await history.json() };
save("studio-run-history.json", view);
if (view.http !== 200 || view.body.id !== caseId) throw Error("Studio case history unavailable");
const filename = "document-timeline.xlsx";
const studio = await get(studioRoute + `/runs/${runId}/artifacts/${filename}`, credential("studio"));
const studioEvidence = { http: studio.status, body: studio.ok ? null : await studio.json() };
save("studio-download-status.json", studioEvidence);
if (studio.status !== 404 || studioEvidence.body?.error !== "no published workbook") throw Error("Unexpected Studio artifact status: " + studio.status);

const account = parseEnv(readFileSync(".dev.vars", "utf8")).CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!/^[0-9a-f]{32}$/i.test(account ?? "") || !token) throw Error("Existing authenticated R2 access unavailable");
const key = `studio/${caseId}/think/${runId}/${filename}`;
const bucket = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/mira-files-dev/objects`;
const response = await get(bucket + "/" + key, token);
const check = {
  timeUtc: new Date().toISOString(), path: key, http: response.status, disposition: "unpublished experiment evidence",
  studioHttp: studio.status, etag: response.headers.get("etag"), type: response.headers.get("content-type"),
  r2Hash: response.headers.get("x-amz-meta-sha256")
};
save("r2-download-verification.json", check);
if (!response.ok) throw Error("R2 evidence read: HTTP " + response.status);
const bytes = Buffer.from(await response.arrayBuffer());
if (bytes.subarray(0, 4).toString("hex") !== "504b0304") throw Error("R2 body is not an XLSX ZIP container");
check.size = bytes.length;
check.sha256 = digest(bytes);
writeFileSync(new URL(filename, root), bytes, { flag: "wx" });
if (!check.r2Hash) {
  const listed = await get(bucket + "?" + new URLSearchParams({ prefix: key, limit: "2" }), token);
  const data = await listed.json();
  const metadata = data.result?.find((item) => item.key === key);
  check.metadataHttp = listed.status;
  check.r2Hash = metadata?.custom_metadata?.sha256 ?? null;
  check.r2Size = metadata?.size ?? null;
}
check.sha256Verified = check.sha256 === check.r2Hash;
check.etagVerifiedAsMd5 = check.etag?.replaceAll('"', "") === digest(bytes, "md5");
save("r2-download-verification.json", check);
if (!check.sha256Verified || (check.r2Size != null && check.r2Size !== bytes.length)) throw Error("R2 evidence was saved but SHA-256 metadata was not verified");
console.log(JSON.stringify(check, null, 2));
