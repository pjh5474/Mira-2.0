// Read-only: per-run timings of finished runs in the given cases (Studio GETs only).
import { readFileSync } from "node:fs";
const B = "https://mira-dev.warwarsn.workers.dev", st = readFileSync("runs/.studio-token", "utf8").trim();
const get = async (p) => (await fetch(B + "/api/studio" + p, { headers: { authorization: "Bearer " + st } })).json();
for (const c of process.argv.slice(2)) {
  const v = await get(`/cases/${c}`);
  for (const r of v.runs) {
    const x = await get(`/cases/${c}/runs/${r.runId}`);
    if (!x?.timings) continue;
    console.log([c.slice(5, 13), (x.role || "").padEnd(8), (x.status || "").padEnd(9), "elapsed", Math.round((x.elapsedMs || 0) / 1000) + "s", "init", Math.round((x.timings.initMs || 0) / 1000) + "s",
      "agent", Math.round((x.timings.agentMs || 0) / 1000) + "s", "collect", Math.round((x.timings.collectMs || 0) / 1000) + "s", "preview", Math.round((x.timings.previewMs || 0) / 1000) + "s"].join(" "));
  }
}
