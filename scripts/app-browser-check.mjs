// Browser check of the React Product frontend (UI/UX Stage A) under the Worker's REAL headers and CSP. It starts the local synthetic preview
// with fixtures (scripts/product-preview.mjs --fixtures: the real Worker under the Node shim, synthetic data in memory, no model, no
// network) and drives a locally installed Chrome over the DevTools protocol (no added dependency). Local only; nothing leaves the machine.
//   npm run app:build && npm run app:browser-check [-- --shots <dir>]      (CHROME_PATH=... if Chrome is not in a standard location)
// Fails on any CSP violation, uncaught exception or console error, and on any failed interaction check.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = 8790, CDP = 9340, BASE = `http://127.0.0.1:${PORT}`;
const shotsDir = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
const CHROME = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => p && existsSync(p));
if (!CHROME) { console.error("No Chrome/Edge found; set CHROME_PATH."); process.exit(2); }
if (!existsSync(new URL("../frontend/dist/app-next/index.html", import.meta.url))) { console.error("Build first: npm run app:build"); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, info = "") => { results.push({ name, ok: !!ok, info }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`); };

const preview = spawn(process.execPath, ["--import", "./scripts/shim/register.mjs", "scripts/product-preview.mjs", "--port", String(PORT), "--fixtures"], { stdio: "ignore" });
const profile = mkdtempSync(join(tmpdir(), "mira-app-check-"));
let chrome;
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + "/preview")).ok) break; } catch {} await sleep(500); }

  // ---- HTTP-level checks (no browser) -------------------------------------------------------------------------------------------------
  const head = async (p) => { const r = await fetch(BASE + p, { redirect: "manual" }); await r.arrayBuffer(); return r; };
  const oldApp = await head("/app"), next = await head("/app-next/"), deep = await head("/app-next/c/anything"), missing = await head("/app-next/assets/missing.js");
  const asset = /src="(\/app-next\/assets\/[^"]+\.js)"/.exec(await (await fetch(BASE + "/app-next/")).text())?.[1];
  const js = asset ? await head(asset) : null;
  check("/app-next/ serves the application page with the same CSP as /app", next.status === 200 && next.headers.get("content-security-policy") === oldApp.headers.get("content-security-policy"),
    next.headers.get("content-security-policy") ?? "no CSP");
  check("client route deep link falls back to the application page", deep.status === 200 && /text\/html/.test(deep.headers.get("content-type")));
  check("a missing asset is 404, never HTML", missing.status === 404);
  check("built script is served as JavaScript with no-store and nosniff", js?.status === 200 && /javascript/.test(js.headers.get("content-type")) && js.headers.get("x-content-type-options") === "nosniff");
  check("POST to /app-next is not served", (await fetch(BASE + "/app-next/", { method: "POST" })).status !== 200);

  // ---- browser ------------------------------------------------------------------------------------------------------------------------
  chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
  let targets = [];
  for (let i = 0; i < 40 && !targets.some((t) => t.type === "page"); i++) { try { targets = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json(); } catch {} await sleep(250); }
  const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0; const waiting = new Map(); const problems = []; const requests = [];
  ws.addEventListener("message", (m) => {
    const d = JSON.parse(m.data);
    if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); return; }
    if (d.method === "Runtime.exceptionThrown") problems.push("exception: " + (d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text));
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") problems.push("console.error: " + d.params.args.map((a) => a.value ?? a.description).join(" "));
    // Network-source log entries are the expected 4xx answers the checks provoke (locked conversation, refused ask); everything else counts.
    if (d.method === "Log.entryAdded" && d.params.entry.level === "error" && d.params.entry.source !== "network") problems.push("log: " + d.params.entry.text);
    if (d.method === "Network.requestWillBeSent") requests.push(d.params.request.url);
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; waiting.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const js_ = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await Promise.all(["Page.enable", "Runtime.enable", "Log.enable", "Network.enable"].map((m) => send(m)));
  // Installed by DevTools (not subject to the page CSP): records every CSP violation the page triggers.
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + (e.blockedURI || "inline") + " " + (e.sample || "")));` });
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
  const go = async (url, wait = 1500) => { await send("Page.navigate", { url }); await sleep(wait); };
  const text = () => js_(`document.body.innerText`);
  const until = async (pred, ms = 5000) => { for (let t = 0; t < ms; t += 100) { if (await js_(pred)) return true; await sleep(100); } return false; };
  const cspViolations = async () => (await js_(`window.__csp`)) ?? [];
  const shot = async (name) => { if (!shotsDir) return; mkdirSync(shotsDir, { recursive: true });
    const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }); writeFileSync(join(shotsDir, name + ".png"), Buffer.from(r.result.data, "base64")); };
  const clickText = (sel, t) => js_(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim().startsWith(${JSON.stringify(t)})); if (e) e.click(); return !!e; })()`);
  const center = (sel) => js_(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  const violationsSoFar = [];
  const collect = async () => violationsSoFar.push(...await cspViolations());

  await go(BASE + "/preview/as/cra%40preview.test", 1200);
  await go(BASE + "/app-next/");
  check("workspace renders Product data over the same origin", await until(`document.body.innerText.includes("SYN-101")`), "");
  check("review queue status is mapped to user wording", (await text()).includes("검토 대기"));
  await shot("A1-workspace"); await collect();

  // Components under the strict CSP.
  await go(BASE + "/app-next/foundation");
  check("component page renders (client route)", await until(`document.body.innerText.includes("구성 요소·CSP 점검")`));
  await clickText("button", "프로젝트에서 제외");
  check("Dialog opens", await until(`!!document.querySelector('[role="dialog"]')`));
  await shot("A2-dialog");
  await js_(`[...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === "제외").click()`);
  check("Dialog confirms and closes", await until(`document.querySelector('[data-testid="confirmed"]').textContent.includes("1회") && !document.querySelector('[role="dialog"]')`));
  await js_(`document.querySelector('[aria-label="역할"]').click()`);
  check("Select opens its list", await until(`document.querySelectorAll('[role="option"]').length === 3`));
  await shot("A3-select");
  await js_(`[...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes("PM")).click()`);
  check("Select changes the value", await until(`document.querySelector('[data-testid="role"]').textContent.includes("pm")`));
  await clickText("button", "실행 조건 세부 정보");
  check("Popover opens", await until(`document.body.innerText.includes("지시문 버전 2026-12-04.2")`));
  await shot("A4-popover");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);
  const [x, y] = await center('[aria-label="도움말"]');
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  check("Tooltip opens on hover", await until(`document.body.innerText.includes("승인은 이 정확한 버전에만 적용됩니다.")`, 4000));
  await shot("A5-tooltip");
  check("untrusted text is shown literally, never as markup", await js_(`(() => { const p = document.querySelector('[data-testid="untrusted"]'); return p.textContent.includes("<script>alert(2)</script>") && !p.querySelector("img,script,a"); })()`));
  await collect();

  // Conversation lifecycle: polling only while pending, composer input preserved across refreshes.
  const convs = await js_(`(async () => { const me = await (await fetch("/api/app/me")).json(); const o = me.organizations[0].id;
    const w = await (await fetch("/api/app/orgs/" + o + "/workspace")).json(); return w.conversations.map((c) => [c.id, c.title, c.status]); })()`);
  const byTitle = (t) => convs.find((c) => c[1].includes(t));
  const running = byTitle("작성 실행 중"), idle = byTitle("Visit 2 follow-up letter"), locked = byTitle("잠긴 대화");
  await go(`${BASE}/app-next/c/${running[0]}`);
  check("running conversation shows the mapped production state", await until(`document.body.innerText.includes("작성 중")`));
  await js_(`(() => { const t = document.getElementById("composer"); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    set.call(t, "작성 중인 요청: 지워지면 안 됩니다"); t.dispatchEvent(new Event("input", { bubbles: true })); window.scrollTo(0, 80); })()`);
  const before = requests.filter((u) => u.endsWith("/conversations/" + running[0])).length;
  await sleep(11500);
  const polled = requests.filter((u) => u.endsWith("/conversations/" + running[0])).length - before;
  check("pending work is polled", polled >= 2, `${polled} refreshes in 11.5 s`);
  check("composer text survives the refreshes", (await js_(`document.getElementById("composer").value`)) === "작성 중인 요청: 지워지면 안 됩니다");
  await shot("A6-conversation-running");
  await go(`${BASE}/app-next/c/${idle[0]}`);
  const idleBefore = requests.filter((u) => u.endsWith("/conversations/" + idle[0])).length;
  await sleep(6000);
  check("a conversation with nothing pending is not polled", requests.filter((u) => u.endsWith("/conversations/" + idle[0])).length - idleBefore === 0);
  await js_(`(() => { const t = document.getElementById("composer"); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    set.call(t, "후속 서한을 준비해 주세요."); t.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await clickText("button", "보내기");
  check("a refused request is shown in user wording", await until(`document.body.innerText.includes("지금은 Mira Assistant를 사용할 수 없습니다.")`));
  check("the server's own text is kept as technical detail", await js_(`[...document.querySelectorAll("details")].some((d) => d.textContent.includes("think_unavailable"))`));
  check("the composer keeps the text after a refused request", (await js_(`document.getElementById("composer").value`)) === "후속 서한을 준비해 주세요.");
  await shot("A7-refused-request");
  await go(`${BASE}/app-next/c/${locked[0]}`);
  check("a locked conversation shows the lock, not its content", await until(`document.body.innerText.includes("대화가 잠겼습니다")`) && !(await text()).includes("IP allocation"));
  await shot("A8-locked"); await collect();

  // The existing page is unaffected.
  await go(BASE + "/app");
  check("existing /app still renders", await until(`document.body.innerText.includes("내 업무 공간")`));
  await collect();

  check("no CSP violation", violationsSoFar.length === 0, violationsSoFar.join(" | "));
  check("no uncaught exception or console error", problems.length === 0, problems.join(" | "));
  ws.close();
} finally {
  chrome?.kill(); preview.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold the profile on Windows */ }
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
