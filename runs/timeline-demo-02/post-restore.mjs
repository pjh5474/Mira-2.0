import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("./", import.meta.url);
const load = (name) => JSON.parse(readFileSync(new URL(name, root), "utf8"));
const save = (name, data) => writeFileSync(new URL(name, root), JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
const base = "https://mira-dev.warwarsn.workers.dev";
const book = load("download-verification.json");
const caseId = load("case-registered.json").id;
const runId = load("submit.json").body.thinkRunId;
const path = `/api/studio/cases/${caseId}/runs/${runId}/artifacts/document-timeline.xlsx`;
if (book.downloadPath !== path) throw Error("Artifact route differs");
const restored = load("restored-echo.json");
if (restored.length !== 2 || restored.some((s) => s.version !== restored[0].version || s.runtime !== "echo" || s.thinkEnabled !== false || s.thinkTimelineEnabled !== false || s.paidExecution !== false)) throw Error("Echo state unavailable");
const get = (route, role) => fetch(base + route, { headers: { authorization: `Bearer ${readFileSync(`runs/.${role}-token`, "utf8").trim()}` }, redirect: "error", signal: AbortSignal.timeout(15000) });
const [r, ...ledgers] = await Promise.all([get(path, "studio"), ...[caseId, "experiment-timeline-demo-02"].map(async (id) => {
  const response = await get("/api/admin/ledger/" + id, "admin");
  return { http: response.status, body: await response.json() };
})]);
save("post-restore-accounting.json", ledgers);
const bytes = Buffer.from(await r.arrayBuffer());
const sha256 = createHash("sha256").update(bytes).digest("hex");
const download = { utc: new Date().toISOString(), echoVersion: restored[0].version, http: r.status, sha256, headerHash: r.headers.get("x-mira-sha256"), size: bytes.length };
save("post-restore-download.json", download);
const previous = [load("case-accounting.json"), load("experiment-accounting.json")];
if (r.status !== 200 || download.headerHash !== book.sha256 || sha256 !== book.sha256 || bytes.length !== book.size) throw Error("Post-restoration download differs");
if (ledgers.some((ledger, i) => ledger.http !== 200 || JSON.stringify(ledger.body) !== JSON.stringify(previous[i].body))) throw Error("Accounting differs after restoration");
console.log(`After echo restoration, both ledgers match and Studio serves the same ${bytes.length} workbook bytes (${sha256}).`);
