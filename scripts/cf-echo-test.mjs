// Echo feasibility client (no model). env: MIRA_BASE, MIRA_TOKEN. usage: node cf-echo-test.mjs <cmd> [args]
import { readFileSync, writeFileSync } from "node:fs";
const B = process.env.MIRA_BASE, T = process.env.MIRA_TOKEN;
const H = { authorization: `Bearer ${T}` };
const now = () => new Date().toISOString();
const j = async (m, p, body) => {
  const t0 = Date.now();
  const r = await fetch(B + p, { method: m, headers: { ...H, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { status: r.status, ms: Date.now() - t0, data: (() => { try { return JSON.parse(text); } catch { return text; } })() };
};
const [cmd, ...a] = process.argv.slice(2);
if (cmd === "submit") { // submit <docx>
  const bytes = readFileSync(a[0]);
  const name = a[0].split(/[\/]/).pop();
  const up = await fetch(`${B}/api/files/${encodeURIComponent(name)}`, { method: "PUT", headers: { ...H, "content-length": String(bytes.length) }, body: bytes });
  const f = await up.json();
  // submit <docx> [task] [instructionsFile]: with a task it is a real (paid-runtime) run; without, the echo round trip.
  const task = a[1], instr = a[2] ? readFileSync(a[2], "utf8") : "echo feasibility test, synthetic";
  const t = await j("POST", "/api/tasks", { task: task ?? "protocol-deviation-report", instructions: instr, inputs: [{ name, key: f.key }], ...(task ? {} : { simulateOutput: true }) });
  console.log(now(), "submitted", t.status, t.ms + "ms", t.data.runId);
} else if (cmd === "submitdir") { // submitdir <dir> <task> <instructionsFile>: uploads every file; D11_* is the template
  const { readdirSync } = await import("node:fs");
  const files = readdirSync(a[0]).sort(), inputs = [];
  for (const name of files) {
    const bytes = readFileSync(`${a[0]}/${name}`);
    const up = await fetch(`${B}/api/files/${encodeURIComponent(name)}`, { method: "PUT", headers: { ...H, "content-length": String(bytes.length) }, body: bytes });
    const f = await up.json();
    inputs.push({ name, key: f.key, ...(name.startsWith("D11_") ? { role: "template to complete (blank institutional form)" } : {}) });
  }
  const echo = a[1] === "echo";
  const t = await j("POST", "/api/tasks", { task: echo ? "protocol-deviation-report" : a[1], instructions: readFileSync(a[2], "utf8"), inputs, ...(echo ? { simulateOutput: true } : {}), ...(echo && a.includes("--seed-bogus") ? { seedBogus: true } : {}) });
  console.log(now(), "submitted", t.status, t.ms + "ms", t.data.runId, "inputs", inputs.length);
} else if (cmd === "watch") { // watch <runId> <maxUsd> <maxMin> <outPrefix>: poll status; abort if estimated cost passes maxUsd
  const [id, maxUsd = "1", maxMin = "40", outp = "run"] = a;
  const price = (u) => (u.inputTokens * 2 + u.outputTokens * 10 + u.cacheReadTokens * 0.1 + u.cacheCreationTokens * 4) / 1e6; // conservative (1h write rate)
  const end = Date.now() + Number(maxMin) * 60000;
  let last = "", aborted = false, peak = 0;
  for (;;) {
    const r = await j("GET", `/api/tasks/${id}`);
    const d = r.data, sig = `${d.status}/${d.execution?.status}`;
    if (sig !== last) { console.log(now(), sig, d.stageError ?? "", d.collectError ?? ""); last = sig; }
    if (d.status === "running" && !aborted) {
      const u = (await j("GET", `/api/tasks/${id}/usage`)).data?.usage;
      if (u && u.messages) {
        const c = price(u); peak = Math.max(peak, c);
        console.log(now(), `usage msgs=${u.messages} in=${u.inputTokens} out=${u.outputTokens} cr=${u.cacheReadTokens} cc=${u.cacheCreationTokens} est$=${c.toFixed(3)}`);
        if (c > Number(maxUsd)) { aborted = true; console.log(now(), "BUDGET EXCEEDED, aborting", JSON.stringify((await j("POST", `/api/tasks/${id}/abort`)).data)); }
      }
    }
    if (["collected", "failed", "refused"].includes(d.status) || Date.now() > end || (d.status === "settled" && (d.collectError || d.stageError))) {
      writeFileSync(`${outp}-${id}.json`, JSON.stringify({ ...d, watchdog: { maxUsd, peakEstimate: peak, aborted } }, null, 2)); console.log(now(), "final", sig, "peak est $", peak.toFixed(3)); break;
    }
    await new Promise((r) => setTimeout(r, 10000));
  }
} else if (cmd === "poll") { // poll <runId> <intervalSec> <maxMin>
  const [id, iv = "15", max = "30"] = a;
  const end = Date.now() + Number(max) * 60000;
  let last = "";
  for (;;) {
    const r = await j("GET", `/api/tasks/${id}`);
    const d = r.data;
    const sig = `${d.status}/${d.execution?.status}`;
    if (sig !== last) console.log(now(), r.status, sig, "http", r.ms + "ms", d.stageError ?? "", d.collectError ?? ""), (last = sig);
    if (["collected", "failed", "refused"].includes(d.status) || Date.now() > end || (d.status === "settled" && (d.collectError || d.stageError))) { writeFileSync(`${a[3] ?? "run"}-${id}.json`, JSON.stringify(d, null, 2)); console.log(now(), "final", sig); break; }
    await new Promise((r) => setTimeout(r, Number(iv) * 1000));
  }
} else if (cmd === "get") { // get <path>
  console.log(JSON.stringify(await j("GET", a[0]), null, 1));
} else if (cmd === "post") { // post <path>
  console.log(JSON.stringify(await j("POST", a[0]), null, 1));
} else if (cmd === "dl") { // dl <runId> <name> <outfile>
  const r = await fetch(`${B}/api/tasks/${a[0]}/artifacts/${encodeURIComponent(a[1])}`, { headers: H });
  const buf = Buffer.from(await r.arrayBuffer());
  writeFileSync(a[2], buf);
  console.log(r.status, buf.length, r.headers.get("x-mira-sha256"));
}
