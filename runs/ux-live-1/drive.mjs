// ux-live-1 browser driver (nf-live-3 copy): ports from CDP_PORT/CONTROL_PORT so two isolated sessions (CRA, PM) can run side by side; adds /shot full-page option.
// The owner signs in to Cloudflare Access in that window. Product calls are then made by the signed-in page itself (in-page fetch), so no
// cookie, token or session value is ever read by this process. A local control endpoint (127.0.0.1 only) accepts:
//   POST /eval {expr}            evaluate an async expression in the page, returns its JSON value
//   POST /nav {url}              navigate          POST /shot {file}       screenshot (PNG) to file
//   POST /quit                   close Chrome, delete the temporary profile, exit
// On any exit the profile directory is deleted.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = "https://mira-company-test.miraculuscs.workers.dev";
const CDP = Number(process.env.CDP_PORT ?? 9350), CONTROL = Number(process.env.CONTROL_PORT ?? 9351);
const CHROME = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => p && existsSync(p));
if (!CHROME) { console.error("no Chrome/Edge found"); process.exit(2); }
const profile = mkdtempSync(join(tmpdir(), "mira-ux-live-"));
const chrome = spawn(CHROME, [`--user-data-dir=${profile}`, `--remote-debugging-port=${CDP}`, "--remote-allow-origins=http://127.0.0.1", "--no-first-run", "--no-default-browser-check",
  "--disable-sync", "--disable-features=PasswordManagerOnboarding,AutofillServerCommunication", "--password-store=basic", "--window-size=1440,1000", `${BASE}/app/`], { stdio: "ignore" });
let cleaned = false;
const cleanup = () => {
  if (cleaned) return; cleaned = true;
  try { chrome.kill(); } catch { /* gone */ }
  for (let i = 0; i < 20; i++) { try { rmSync(profile, { recursive: true, force: true }); break; } catch { const t = Date.now(); while (Date.now() - t < 250); } }
  console.log(`profile deleted: ${!existsSync(profile)}`);
};
process.on("exit", cleanup); process.on("SIGINT", () => process.exit(0)); process.on("SIGTERM", () => process.exit(0));
chrome.on("exit", () => { console.log("chrome exited"); process.exit(0); });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 60 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === "page"); } catch { /* starting */ } if (!target) await sleep(500); }
if (!target) { console.error("no page target"); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable"); await send("Runtime.enable");

const body = (req) => new Promise((r) => { let s = ""; req.on("data", (c) => s += c); req.on("end", () => r(s ? JSON.parse(s) : {})); });
createServer(async (req, res) => {
  const reply = (code, v) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };
  try {
    const b = await body(req);
    if (req.url === "/eval") {
      const r = await send("Runtime.evaluate", { expression: `(async () => { ${b.expr} })()`, awaitPromise: true, returnByValue: true });
      return reply(200, r.result?.exceptionDetails ? { error: r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text } : { value: r.result?.result?.value });
    }
    if (req.url === "/nav") { await send("Page.navigate", { url: b.url }); return reply(200, { ok: true }); }
    if (req.url === "/shot") {
      let clip; if (b.full) { const m = await send("Page.getLayoutMetrics"); const c = m.result.cssContentSize; clip = { x: 0, y: 0, width: c.width, height: Math.min(c.height, 6000), scale: 1 }; }
      const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: !!b.full, ...(clip ? { clip } : {}) });
      writeFileSync(b.file, Buffer.from(r.result.data, "base64")); return reply(200, { ok: true, file: b.file });
    }
    if (req.url === "/quit") { reply(200, { ok: true }); setTimeout(() => process.exit(0), 100); return; }
    reply(404, { error: "unknown" });
  } catch (e) { reply(500, { error: String(e) }); }
}).listen(CONTROL, "127.0.0.1", () => console.log(`driver ready: control http://127.0.0.1:${CONTROL}, Chrome opened ${BASE}/app/ on a temporary profile`));
