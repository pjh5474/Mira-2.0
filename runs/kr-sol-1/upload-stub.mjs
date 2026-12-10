// Offline stub for runs/kr-sol-1/index.mjs upload --resume (2026-12-10): no request leaves the process. It holds K01 and K02 as the live
// instance does (completed), accepts uploads of the rest, and scripts one item's first attempt to fail. SCENARIO:
//   resume-ok          K05 errors, then after its retry shows the stale error twice before completing (no queued/running seen)
//   resume-started     K05 errors, retry runs, completes
//   resume-genuine     K05 errors, retry runs, errors again (a genuine second failure: stop)
//   k02-not-completed  K02 reads back as error (resume refused)
//   stray              the instance holds an extra item (resume refused)
// PLAN is the path of registry/index-plan.json; FIRST_IDS is JSON {K01: itemId, K02: itemId}.
import { readFileSync } from "node:fs";
const S = process.env.SCENARIO;
const plan = JSON.parse(readFileSync(process.env.PLAN, "utf8")).coverage;
const firstIds = JSON.parse(process.env.FIRST_IDS);
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const items = new Map(); // itemId -> {id, key, file_size, script: [statuses...], chunks, logs}
const t0 = Date.parse("2026-12-10T12:00:00Z");
let clock = 0;
const stamp = () => new Date(t0 + (clock += 1000)).toISOString();
for (const p of plan.slice(0, 2)) {
  const bad = S === "k02-not-completed" && p.id === "K02";
  items.set(firstIds[p.id], { id: firstIds[p.id], key: p.key, file_size: p.size, script: [bad ? "error" : "completed"], chunks: bad ? null : (p.id === "K01" ? 3 : 1), logs: [] });
}
if (S === "stray") items.set("stray", { id: "stray", key: "v-00000000-0000-0000-0000-000000000000-x.pdf", file_size: 1, script: ["completed"], chunks: 1, logs: [] });
let n = 0;
globalThis.__calls = [];
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const method = init.method ?? "GET";
  globalThis.__calls.push(`${method} ${url.replace(/^.*\/instances\/kr-sol-1/, "")}`);
  if (!url.startsWith("https://api.cloudflare.com/")) throw new Error(`unexpected host ${url}`);
  if (/\/search$/.test(url)) throw new Error("upload must not search");
  if (/\/stats$/.test(url)) return json(200, { success: true, result: { queued: 0, running: 0 } });
  if (/\/items\?/.test(url)) return json(200, { success: true, result: [...items.values()].map((i) => ({ id: i.id, key: i.key, status: i.script[0] })) });
  if (method === "POST" && /\/items$/.test(url)) {
    const file = init.body.get("file"); const p = plan.find((x) => x.key === file.name);
    const id = `item-${++n}`;
    const failing = S.startsWith("resume-") && p.id === "K05";
    items.set(id, { id, key: file.name, file_size: file.size, chunks: 2, logs: [],
      script: failing ? ["queued", "running", "error"] : ["queued", "running", "completed"], failing });
    return json(200, { success: true, result: { id } });
  }
  const m = /\/items\/([^/?]+)(\/logs)?$/.exec(url);
  if (m) {
    const it = items.get(m[1]);
    if (!it) return json(404, { success: false, errors: [{ code: 7002 }] });
    if (m[2]) return json(200, { success: true, result: it.logs });
    if (method === "PATCH") {
      it.synced = (it.synced ?? 0) + 1;
      if (S === "resume-ok") it.script = ["error", "error", "completed"]; // stale error twice, then the retry's completion (no active state seen)
      if (S === "resume-started") it.script = ["running", "completed"];
      if (S === "resume-genuine") { it.script = ["error", "running", "error"]; it.genuine = true; }
      return json(200, { success: true, result: { id: it.id } });
    }
    const status = it.script.length > 1 ? it.script.shift() : it.script[0];
    if (status === "error" && it.failing && !it.logs.length) it.logs.push({ action: "error", errorType: "vectorize_rate_limited", timestamp: stamp() });
    return json(200, { success: true, result: { id: it.id, key: it.key, status, chunks_count: status === "completed" ? it.chunks : null, file_size: it.file_size } });
  }
  throw new Error(`unstubbed ${method} ${url}`);
};
process.on("exit", () => console.log("SYNCS " + JSON.stringify([...items.values()].filter((i) => i.synced).map((i) => [i.key.slice(0, 12), i.synced]))));
