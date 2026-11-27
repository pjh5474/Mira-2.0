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
