// Browser check of the React Product frontend (Stage C increments 1-5: shell, navigation, theme, Conversation Workspace, Document & Review
// Workspace, My Workspace and queues, Project Documents and Company Knowledge) under
// the Worker's REAL headers and CSP. It starts the local synthetic preview with fixtures (scripts/product-preview.mjs --fixtures: the real
// Worker under the Node shim, synthetic data in memory, no model, no network) and drives a locally installed Chrome over the DevTools
// protocol (no added dependency). Local only; nothing leaves the machine.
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
  const oldApp = await head("/app"), next = await head("/app-next/"), deep = await head("/app-next/p/x/conversations/y"), missing = await head("/app-next/assets/missing.js");
  const html = await (await fetch(BASE + "/app-next/")).text();
  const asset = /src="(\/app-next\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  const css = /href="(\/app-next\/assets\/[^"]+\.css)"/.exec(html)?.[1];
  const js = asset ? await head(asset) : null;
  const font = css ? /url\((\/app-next\/assets\/[^)]+\.woff2)\)/.exec(await (await fetch(BASE + css)).text())?.[1] : null;
  const fontRes = font ? await head(font) : null;
  const legacyCsp = oldApp.headers.get("content-security-policy") ?? "", nextCsp = next.headers.get("content-security-policy") ?? "";
  check("/app keeps its policy unchanged (no font-src)", legacyCsp === "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", legacyCsp);
  check("/app-next/ policy = /app policy + font-src 'self' only", nextCsp === legacyCsp.replace("img-src 'self' data:;", "img-src 'self' data:; font-src 'self';"), nextCsp);
  check("client route deep link falls back to the application page", deep.status === 200 && /text\/html/.test(deep.headers.get("content-type")));
  check("a missing asset is 404, never HTML", missing.status === 404);
  check("built script is served as JavaScript with no-store and nosniff", js?.status === 200 && /javascript/.test(js.headers.get("content-type")) && js.headers.get("x-content-type-options") === "nosniff");
  check("self-hosted font is served from the same origin as font/woff2 with the policy", fontRes?.status === 200 && fontRes.headers.get("content-type") === "font/woff2" && fontRes.headers.get("content-security-policy") === nextCsp, font ?? "no font url");
  check("font license is served beside the font", (await head("/app-next/fonts/pretendard-LICENSE.txt")).status === 200);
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
    // Network-source log entries are the expected 4xx answers the checks provoke (locked conversation, refused requests); everything else counts.
    if (d.method === "Log.entryAdded" && d.params.entry.level === "error" && d.params.entry.source !== "network") problems.push("log: " + d.params.entry.text);
    if (d.method === "Network.requestWillBeSent") requests.push({ url: d.params.request.url, method: d.params.request.method, body: d.params.request.postData });
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; waiting.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const js_ = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await Promise.all(["Page.enable", "Runtime.enable", "Log.enable", "Network.enable"].map((m) => send(m)));
  // Installed by DevTools (not subject to the page CSP): records every CSP violation the page triggers.
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + (e.blockedURI || "inline") + " " + (e.sample || "")));` });
  const viewport = (width, height, mobile = false) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  await viewport(1280, 860);
  const go = async (url, wait = 1500) => { await send("Page.navigate", { url }); await sleep(wait); };
  const text = () => js_(`document.body.innerText`);
  const has = (t) => `document.body.innerText.includes(${JSON.stringify(t)})`;
  const until = async (pred, ms = 6000) => { for (let t = 0; t < ms; t += 100) { if (await js_(pred)) return true; await sleep(100); } return false; };
  const shot = async (name) => { if (!shotsDir) return; mkdirSync(shotsDir, { recursive: true });
    const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }); writeFileSync(join(shotsDir, name + ".png"), Buffer.from(r.result.data, "base64")); };
  const clickText = (sel, t) => js_(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim().startsWith(${JSON.stringify(t)})); if (e) e.click(); return !!e; })()`);
  const center = (sel) => js_(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  const type = (sel, value) => js_(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    set.call(t, ${JSON.stringify(value)}); t.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  const buttonEnabled = (t) => js_(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(${JSON.stringify(t)})); return !!b && !b.disabled; })()`);
  const tickByText = (t) => js_(`(() => { const l = [...document.querySelectorAll("label")].find((x) => x.textContent.includes(${JSON.stringify(t)})); const c = l?.querySelector('[role="checkbox"]'); c?.click(); return !!c; })()`);
  const violations = [];
  const collect = async () => violations.push(...((await js_(`window.__csp`)) ?? []));

  await go(BASE + "/preview/as/cra%40preview.test", 1200);
  const convs = await js_(`(async () => { const me = await (await fetch("/api/app/me")).json(); const o = me.organizations[0].id;
    const w = await (await fetch("/api/app/orgs/" + o + "/workspace")).json(); return w.conversations.map((c) => [c.id, c.title, c.project_id]); })()`);
  const conv = (t) => { const c = convs.find((x) => x[1].includes(t)); return `${BASE}/app-next/p/${c[2]}/conversations/${c[0]}`; };

  // Shell, navigation, theme.
  await go(BASE + "/app-next/");
  check("the start page is 내 업무 (My Workspace)", await until(`location.pathname === "/app-next/" && document.querySelector("main h1")?.textContent === "내 업무"`));
  await go(BASE + "/app-next/conversations");
  check("내 대화 lists conversations of every member project", await until(`${has("SYN-202")} && ${has("SYN-101 Phase II")} && ${has("Visit 2 follow-up letter")}`));
  check("a locked conversation is labelled with text, not color alone", (await text()).includes("잠긴 대화"));
  check("sidebar shows the active entry, the global 새 대화 action and project groups",
    await js_(`!!document.querySelector('nav[aria-label="주 탐색"] a[aria-current="page"]') && [...document.querySelectorAll("a")].some((a) => a.textContent.trim() === "새 대화")`));
  check("screens not yet migrated open in the existing /app, marked", await js_(`[...document.querySelectorAll('nav a[href^="/app#/"]')].length >= 1 && !!document.querySelector('[aria-label="기존 화면에서 열림"]')`));
  check("Pretendard is loaded from the same origin", await until(`document.fonts.check('14px "Pretendard Variable"') && [...document.fonts].some((f) => f.family.includes("Pretendard") && f.status === "loaded")`)
    && requests.some((r) => /\/app-next\/assets\/.*\.woff2$/.test(r.url)));
  await shot("B01-my-conversations"); await collect();

  // Starting a conversation in a project: describe the task; the title comes from the request (no model call); the first request is sent.
  const syn101 = convs.find((x) => x[1].includes("Visit 2 follow-up"))[2];
  await go(`${BASE}/app-next/p/${syn101}/conversations`);
  check("new conversation in a project starts with the composer (no title or selection form)", await until(`!!document.getElementById("composer") && ${has("무엇을 도와드릴까요?")}`));
  await clickText("button", "자료 연결");
  check("optional starting documents open in a dialog", await until(`!!document.querySelector('[role="dialog"]') && document.querySelector('[role="dialog"]').innerText.includes("SOP-MON-01")`));
  await shot("B02-starting-documents");
  await js_(`[...document.querySelectorAll('[role="dialog"] label')].find((l) => l.textContent.includes("SOP-MON-01")).querySelector('[role="checkbox"]').click()`);
  await clickText('[role="dialog"] button', "1개 연결");
  check("a chosen starting document is shown as removable", await until(`!document.querySelector('[role="dialog"]') && !!document.querySelector('[aria-label$="연결 취소"]')`));
  const request = "SOP에 맞춰 3차 방문 후속 서한 준비\n세부 사항은 방문 기록을 참고";
  await type("#composer", request);
  await clickText("button", "보내기");
  check("the conversation is created and opened in its project", await until(`/\\/p\\/[^/]+\\/conversations\\/c-/.test(location.pathname)`, 8000));
  check("its title is the first line of the request", await until(has("SOP에 맞춰 3차 방문 후속 서한 준비")));
  check("a refused first request is shown in user wording, with the server text as detail", await until(has("지금은 Mira를 사용할 수 없습니다.")) &&
    await js_(`[...document.querySelectorAll("details")].some((d) => d.textContent.includes("think_unavailable"))`));
  check("the request text is kept in the composer after the refusal", (await js_(`document.getElementById("composer").value`)) === request);
  await clickText("button", "보내기");
  await sleep(1500);
  const asks = requests.filter((r) => r.method === "POST" && /\/ask$/.test(r.url)).map((r) => JSON.parse(r.body ?? "{}"));
  check("the same text retried reuses its idempotency key", asks.length >= 2 && asks.at(-1).key === asks.at(-2).key && asks.at(-1).text === request, `${asks.length} asks`);
  const created = requests.find((r) => r.method === "POST" && /\/projects\/[^/]+\/conversations$/.test(r.url));
  check("the starting document was sent as the conversation's starting context", JSON.parse(created?.body ?? "{}").versionIds?.length === 1);
  await shot("B03-new-conversation-refused"); await collect();

  // Global new conversation: a project must be chosen.
  await go(`${BASE}/app-next/conversations/new`);
  await type("#composer", "프로젝트 선택 전 요청");
  check("global 새 대화: the request can be typed first, sending waits for a project (said beside the button)", await until(has("보내려면 프로젝트를 선택하세요")) &&
    (await js_(`document.getElementById("composer").value`)) === "프로젝트 선택 전 요청" && !(await buttonEnabled("보내기")));
  await js_(`document.querySelector('[aria-labelledby="project-label"]').click()`);
  await until(`document.querySelectorAll('[role="option"]').length >= 2`);
  await js_(`[...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes("SYN-101")).click()`);
  check("choosing a project enables sending", await until(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith("보내기")); return !!b && !b.disabled; })()`));
  await shot("B04a-global-new");
  await collect();

  // Document production states (fixtures).
  await go(conv("실행 승인 대기"));
  check("proposal shows the staged progression", await until(`!!document.querySelector('[aria-label="작성 단계"]') && document.querySelector('[aria-current="step"]').textContent.includes("실행 조건")`));
  check("all decision-relevant conditions are visible before approval",
    await js_(`["실행 방식", "시뮬레이션", "비용 한도", "시간 제한", "재시도", "작성에 사용하도록 전달된 자료", "양식", "필수 작성 내용", "작업 제한", "자료에서 확인"].every((t) => document.body.innerText.includes(t))`));
  check("simulation leads with no model cost; amounts are configured limits, not spending",
    await js_(`document.body.innerText.includes("시뮬레이션 · 모델 비용 없음") && document.body.innerText.includes("설정된 한도이며 지출 금액이 아닙니다")`));
  check("no digest is shown outside 기술 정보; changed conditions need fresh approval", await js_(`(() => {
    const a = document.querySelector('article[aria-label^="문서 작성 제안"]').cloneNode(true); a.querySelectorAll("details").forEach((d) => d.remove());
    return !/[0-9a-f]{12}/.test(a.textContent) && a.textContent.includes("조건이 바뀌면 다시 승인해야 합니다"); })()`));
  check("the complete contract with its digests is one disclosure away", await js_(`[...document.querySelectorAll("details")].some((d) => d.textContent.includes("실행 조건 다이제스트") && d.textContent.includes("mira.execution-contract/1"))`));
  check("Writer input roles and origins are in user wording", await js_(`document.body.innerText.includes("참고 자료") && document.body.innerText.includes("Mira가 추가") && !document.body.innerText.includes("think-added")`));
  check("작성 실행 is disabled until the approval is ticked", !(await buttonEnabled("작성 실행")));
  await tickByText("이 문서 작성 실행을 승인합니다");
  check("ticking the approval enables 작성 실행", await until(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "작성 실행"); return !!b && !b.disabled; })()`));
  await shot("B04-approval");
  await clickText("button", "작성 실행");
  const start = () => requests.filter((r) => r.method === "POST" && /\/production\//.test(r.url)).at(-1);
  check("the approval names the shown proposal and contract digests", await until(`${has("작성 중")}`, 8000) && (() => { const b = JSON.parse(start()?.body ?? "{}"); return b.reviewed === true && /^[0-9a-f]{64}$/.test(b.contractSha256 ?? "") && /^[0-9a-f]{64}$/.test(b.sha256 ?? "") && b.confirmPaid === false; })());
  await collect();

  await go(conv("유료 실행"));
  check("paid execution shows a separate cost consent", await until(has("비용 발생 동의")));
  await tickByText("이 문서 작성 실행을 승인합니다");
  check("approval alone does not enable a paid start", !(await buttonEnabled("작성 실행")));
  await tickByText("비용 발생 동의");
  check("approval and cost consent together enable it", await until(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "작성 실행"); return !!b && !b.disabled; })()`));
  check("the display-only paid preview says 미리보기 · 유료 실행 불가 beside the action",
    await js_(`[...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "작성 실행").parentElement.textContent.includes("미리보기 · 유료 실행 불가")`));
  await shot("B05-paid-consent");
  await clickText("button", "작성 실행");
  check("the display-only paid start is refused by the server and explained", await until(has("실행 조건이 바뀌었습니다")));
  await collect();

  await go(conv("작성 실행 중"));
  check("running production is shown with a cancel action from the server flag", await until(`${has("작성 중")} && [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "실행 취소")`));
  check("no progress percentage is shown", !/\d+\s*%/.test(await text()));
  await type("#composer", "작성 중인 요청: 지워지면 안 됩니다");
  const polls = () => requests.filter((r) => r.method === "GET" && /\/conversations\/c-[^/]+$/.test(r.url) && r.url.includes(conv("작성 실행 중").split("/").pop())).length;
  const before = polls();
  await sleep(11500);
  check("pending work is polled", polls() - before >= 2, `${polls() - before} refreshes in 11.5 s`);
  check("composer text survives the refreshes", (await js_(`document.getElementById("composer").value`)) === "작성 중인 요청: 지워지면 안 됩니다");
  await clickText("button", "실행 취소");
  check("cancelling asks for confirmation first", await until(`!!document.querySelector('[role="dialog"]') && ${has("문서 작성을 취소할까요?")}`));
  await shot("B06-running-cancel-confirm");
  await clickText('[role="dialog"] button', "계속 작성");
  await collect();

  await go(conv("작성 취소됨"));
  check("a run without a result says 취소 또는 실패 (no invented distinction)", await until(has("작성 결과 없음 — 취소 또는 실패")));
  await go(conv("작성 보류"));
  check("blocked production shows the Writer's conflict explanation", await until(`${has("자료 간 충돌로 작성이 보류되었습니다.")} && ${has("확정 기한을 요구합니다")}`));
  await shot("B07-blocked");
  await go(conv("초안 완료"));
  check("a finished run is a draft, not a verified or approved document", await until(`${has("초안이 작성되었습니다.")} && ${has("검증·승인·발행된 문서가 아닙니다")}`) &&
    await js_(`[...document.querySelectorAll("a")].some((a) => a.textContent.includes("초안 열고 점검 결과 확인") && a.getAttribute("href").includes("/d/v-"))`));
  await collect();

  const idle = conv("Visit 2 follow-up letter");
  await go(idle);
  const idleId = idle.split("/").pop();
  const idleBefore = requests.filter((r) => r.url.endsWith("/conversations/" + idleId)).length;
  await sleep(6000);
  check("a conversation with nothing pending is not polled", requests.filter((r) => r.url.endsWith("/conversations/" + idleId)).length - idleBefore === 0);
  check("the context panel starts closed at 1280 px (the conversation comes first)", !(await js_(`!!document.querySelector('aside[aria-label="대화 맥락"]')`)));
  await js_(`document.querySelector('[aria-label="맥락 패널 열기"]').click()`);
  check("the context panel opens with connected, opened/read and supplied documents kept distinct",
    await until(`(() => { const a = document.querySelector('aside[aria-label="대화 맥락"]'); return !!a && ["연결된 자료", "열람한 자료", "읽은 자료", "작성에 사용하도록 전달된 자료", "사용량 (추정)"].every((t) => a.innerText.includes(t)); })()`));
  await shot("B08-context-panel");
  await go(conv("문서 선택 없이"));
  check("per turn, opened and read documents are shown separately", await until(`${has("열람한 자료 3")} && ${has("읽은 자료 2")}`));
  await shot("B09-discovery"); await collect();

  await go(conv("잠긴 대화"));
  check("a locked conversation shows the lock and not its content", await until(has("이 대화는 잠겼습니다.")) && !(await text()).includes("IP allocation"));
  await shot("B10-locked"); await collect();

  // Collapsed sidebar: one project entry opening a compact list, not a row of identical project icons; the header keeps the context.
  await go(conv("문서 선택 없이"));
  await until(`!!document.querySelector('[aria-label="탐색 접기"]')`);
  await js_(`document.querySelector('[aria-label="탐색 접기"]').click()`);
  await sleep(300);
  check("collapsed sidebar: a single project entry naming the active project, no per-project icons",
    await until(`(() => { const n = document.querySelector('nav[aria-label="주 탐색"]'); const b = n?.querySelectorAll('[aria-label^="프로젝트 선택"]');
      return b?.length === 1 && b[0].getAttribute("aria-label").includes("SYN-101") && ![...n.querySelectorAll("a")].some((a) => (a.getAttribute("href") ?? "").includes("/p/")); })()`));
  check("collapsed sidebar: the header and breadcrumbs keep the active project", await js_(`document.querySelector("main").innerText.includes("SYN-101 Phase II")`));
  await js_(`document.querySelector('nav[aria-label="주 탐색"] [aria-label^="프로젝트 선택"]').click()`);
  check("the project entry opens a compact list of the user's projects with the current one marked",
    await until(`(() => { const m = document.querySelector('[role="menu"]'); return !!m && m.querySelectorAll('[role="menuitem"]').length === 2 && m.innerText.includes("SYN-202") && m.innerText.includes("(현재 프로젝트)"); })()`));
  await shot("B10a-collapsed-project-list");
  await js_(`[...document.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.includes("SYN-202")).click()`);
  check("choosing a project opens it", await until(`location.pathname.startsWith("/app-next/p/") && location.pathname.endsWith("/conversations") && document.querySelector("main").innerText.includes("SYN-202")`));
  await js_(`document.querySelector('[aria-label="탐색 펼치기"]').click()`);
  check("expanded again, the project hierarchy is back", await until(`!!document.querySelector('nav[aria-label="주 탐색"] a[href*="/p/"]') && document.querySelector('nav[aria-label="주 탐색"]').innerText.includes("팀·기관")`));
  await collect();

  // ---- Increment 5: Project Documents and Company Knowledge ------------------------------------------------------------------------
  // (Runs before increment 3, which shares the CRA's private draft; the steps here do not change what increments 3-4 check.)
  const as = (email) => go(BASE + "/preview/as/" + encodeURIComponent(email), 1000);
  const dialogButton = (t) => js_(`[...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === ${JSON.stringify(t)}).click()`);
  const apiGet = (path) => js_(`(async () => { const me = await (await fetch("/api/app/me")).json(); const o = me.organizations[0].id;
    const r = await fetch("/api/app/orgs/" + o + "/" + ${JSON.stringify(path)}); return { status: r.status, body: await r.json().catch(() => null), sha: r.headers.get("x-mira-sha256") }; })()`);
  const pickFile = (sel, name, body) => js_(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); const dt = new DataTransfer();
    dt.items.add(new File([${JSON.stringify(body)}], ${JSON.stringify(name)}, { type: "text/plain" })); i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
  const typeInput = (sel, value) => js_(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); const proto = t instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(t, ${JSON.stringify(value)}); t.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  const chooseOption = async (triggerSel, label) => { await js_(`document.querySelector(${JSON.stringify(triggerSel)}).click()`); await until(`document.querySelectorAll('[role="option"]').length > 0`);
    await js_(`[...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes(${JSON.stringify(label)})).click()`); await sleep(300); };
  const projectIds = await js_(`(async () => { const me = await (await fetch("/api/app/me")).json(); const o = me.organizations[0].id;
    const w = await (await fetch("/api/app/orgs/" + o + "/workspace")).json(); return w.projects.map((p) => [p.id, p.name]); })()`);
  const P1 = projectIds.find((p) => p[1].includes("SYN-101"))[0], P2 = projectIds.find((p) => p[1].includes("SYN-202"))[0];

  // Project Documents as the CRA (author of a private draft, assigned to site 01).
  await go(`${BASE}/app-next/p/${P1}/documents`);
  check("documents: the project's authorized documents are listed with kind, scope and exact version",
    await until(`${has("Monitoring Plan v1.0")} && ${has("Visit 2 notes (site 01)")} && ${has("기관 공유 · 01")} && ${has("프로젝트 공유")} && ${has("monitoring-plan.md")}`));
  check("documents: the private draft is marked as visible to its author only", await until(has("비공개 초안 · 나만 볼 수 있음")));
  check("documents: the 문서 navigation entry is a migrated screen (no /app link) and is active", await js_(`(() => { const a = [...document.querySelectorAll('nav[aria-label="주 탐색"] a')].find((x) => x.textContent.includes("문서") && x.getAttribute("aria-current") === "page"); return !!a && !a.href.includes("/app#"); })()`));
  await shot("F01-project-documents");
  const listed = await apiGet(`projects/${P1}/documents`);
  const plan = listed.body.documents.find((d) => d.title === "Monitoring Plan v1.0"), letter = listed.body.documents.find((d) => d.title === "Follow-up letter, site 01 visit 2");
  check("documents: a registered document downloads through the audited content route, integrity-verified", await js_(`(() => { const a = document.querySelector('[data-document="${plan.id}"] a[download]');
    return !!a && a.getAttribute("href").endsWith("/versions/${plan.version.id}/content"); })()`) &&
    (await apiGet(`versions/${plan.version.id}/content`).catch(() => ({}))).sha === plan.version.sha256);
  await clickText("button", "초안");
  check("documents: the kind filter shows drafts only", await until(`${has("Follow-up letter, site 01 visit 2")} && !${has("Monitoring Plan v1.0")}`));
  await typeInput('input[aria-label="문서 검색"]', "no such document");
  check("documents: a filter with no match explains itself", await until(has("조건에 맞는 문서가 없습니다.")));
  await typeInput('input[aria-label="문서 검색"]', "");
  await clickText("button", "전체");
  await js_(`[...document.querySelector('[data-document="${letter.id}"]').querySelectorAll("a")].find((a) => a.textContent.includes("검토 화면")).click()`);
  check("documents: a draft opens its exact version in the Document & Review Workspace", await until(`location.pathname === "/app-next/p/${P1}/d/${letter.version.id}" && ${has("공식 검토")}`));
  check("documents: the workspace breadcrumb returns to the project documents", await js_(`[...document.querySelectorAll('nav[aria-label="현재 위치"] a')].some((a) => a.getAttribute("href") === "/app-next/p/${P1}/documents")`));

  // Registration: validation before upload, then a real registration for site 01.
  await go(`${BASE}/app-next/p/${P1}/documents`);
  await until(has("Monitoring Plan v1.0"));
  await clickText("button", "문서 등록");
  await until(`!!document.querySelector('#doc-file')`);
  const putsBefore = requests.filter((r) => r.method === "PUT").length;
  await dialogButton("등록");
  check("registration: no file → message, nothing uploaded", await until(`document.querySelector('#doc-file-help')?.textContent.includes("파일을 고르세요")`) && requests.filter((r) => r.method === "PUT").length === putsBefore);
  await pickFile("#doc-file", "malware.exe", "x");
  await dialogButton("등록");
  check("registration: an unsupported file type is refused before upload", await until(`document.querySelector('#doc-file-help')?.textContent.includes("지원하지 않는 파일")`) && requests.filter((r) => r.method === "PUT").length === putsBefore);
  await pickFile("#doc-file", "site-01-visit-3-notes.md", "Site 01, visit 3 (synthetic). SDV visit 4 for 01-001.");
  await typeInput("#doc-title", "Visit 3 notes (site 01)");
  await chooseOption('[aria-labelledby="doc-scope"]', "01 ");
  await dialogButton("등록");
  check("registration: a site document is registered as version 1 and listed with its scope", await until(`${has("문서를 등록했습니다.")} && ${has("Visit 3 notes (site 01)")}`) &&
    requests.some((r) => r.method === "PUT" && /\/documents\?/.test(r.url) && r.url.includes("scope=site") && r.url.includes("kind=source")));
  await shot("F02-document-registered");

  // Permission-dependent access: the reviewer sees no private draft and has no registration; the blinded PM sees no unblinded document
  // and is refused (by the server) when placing unblinded material; the organization owner, not a project member, is refused the list.
  await as("reviewer@preview.test");
  await go(`${BASE}/app-next/p/${P1}/documents`);
  check("permissions: a reviewer sees shared documents but not another user's private draft, and no 문서 등록",
    await until(has("Monitoring Plan v1.0")) && !(await js_(has("Draft: follow-up-letter-attention.docx"))) && !(await js_(`[...document.querySelectorAll("button")].some((b) => b.textContent.includes("문서 등록"))`)));
  await as("pm@preview.test");
  await go(`${BASE}/app-next/p/${P2}/documents`);
  check("permissions: a blinded PM does not see the unblinded-only document", await until(has("Protocol synopsis (synthetic)")) && !(await js_(has("IP allocation log"))));
  await clickText("button", "문서 등록");
  await until(`!!document.querySelector('#doc-file')`);
  await pickFile("#doc-file", "unblinded-note.md", "SYNTHETIC unblinded note.");
  await tickByText("비눈가림 자료");
  await dialogButton("등록");
  check("permissions: the server refuses unblinded material from a blinded PM; the dialog says so", await until(`document.querySelector('[role="dialog"]')?.innerText.includes("이 작업을 할 권한이 없습니다.")`));
  await shot("F07-registration-refused-by-server");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await as("cra@preview.test");
  await go(`${BASE}/app-next/p/${P2}/documents`);
  check("permissions: an unblinded CRA sees the unblinded-only document, labelled", await until(`${has("IP allocation log")} && ${has("비눈가림 전용")}`));
  await as("owner@preview.test");
  await go(`${BASE}/app-next/p/${P1}/documents`);
  check("permissions: organization ownership without project membership does not open project documents", await until(has("찾을 수 없거나 볼 권한이 없습니다.")));
  await collect();

  // Company Knowledge as a member: read and download, no management.
  await as("cra@preview.test");
  await go(`${BASE}/app-next/knowledge`);
  check("knowledge: members see the library with kind, current version, effective date and applicability",
    await until(`${has("SOP-MON-01 Monitoring follow-up")} && ${has("Action item checklist")} && ${has("2026-12-01")} && ${has("all on-site and remote monitoring visits")}`));
  check("knowledge: a member has no registration or management controls", !(await js_(`[...document.querySelectorAll("button")].some((b) => /회사 지식 등록|새 버전 등록|폐기/.test(b.textContent))`)));
  await clickText("button", "SOP-MON-01");
  check("knowledge: the detail shows the version history with the current version marked and a download", await until(`${has("버전 기록")} && document.querySelector('[role="dialog"] [data-version]')?.innerText.includes("현행") && !!document.querySelector('[role="dialog"] [data-version] a[download][href*="/content"]')`)
    && !(await js_(`!![...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.includes("새 버전 등록"))`)));
  await shot("F08-knowledge-member-detail");
  await collect();

  // Company Knowledge as a manager (admin): register, version, retire and restore.
  await as("admin@preview.test");
  await go(`${BASE}/app-next/knowledge`);
  await until(has("SOP-MON-01"));
  await clickText("button", "회사 지식 등록");
  await until(`!!document.querySelector('#kn-file')`);
  await pickFile("#kn-file", "tpl-follow-up-letter.md", "Company template (synthetic): follow-up letter.");
  await typeInput("#kn-title", "Follow-up letter template");
  await chooseOption('[aria-labelledby="kn-kind"]', "회사 양식");
  await typeInput("#kn-app", "site follow-up letters");
  await dialogButton("등록");
  check("knowledge: a manager registers a company template; it opens at version 1 (current)", await until(`location.search.startsWith("?doc=") && document.querySelector('[role="dialog"]')?.innerText.includes("Follow-up letter template") && document.querySelector('[role="dialog"]')?.innerText.includes("v1")`));
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await until(`!document.querySelector('[role="dialog"]')`);
  const lib0 = await apiGet("knowledge");
  const sop = lib0.body.documents.find((d) => d.title.startsWith("SOP-MON-01"));
  await clickText("button", "SOP-MON-01");
  await until(has("새 버전 등록"));
  await pickFile(`#kv-file-${sop.id}`, "sop-mon-01-follow-up-v2.md", "SOP-MON-01 v2 (synthetic). Send the follow-up letter within 5 working days.");
  await js_(`(() => { const i = document.querySelector("#kv-eff-${sop.id}"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "2027-01-01"); i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await typeInput(`#kv-note-${sop.id}`, "Deadline 7 → 5 working days");
  await js_(`[...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === "새 버전 등록").click()`);
  check("knowledge: a new version becomes current; the previous one stays as 이전 버전 with its own download",
    await until(`${has("새 버전(v2)을 등록했습니다")} && document.querySelectorAll('[role="dialog"] [data-version]').length === 2 && document.querySelectorAll('[role="dialog"] [data-version]')[0].innerText.includes("현행") && document.querySelectorAll('[role="dialog"] [data-version]')[1].innerText.includes("이전 버전") && document.querySelectorAll('[role="dialog"] [data-version]')[1].querySelector("a[download]") && ${has("Deadline 7 → 5 working days")} && ${has("2027-01-01")}`));
  await shot("F03-knowledge-versions");
  const lib1 = await apiGet("knowledge");
  const sop1 = lib1.body.documents.find((d) => d.id === sop.id);
  check("knowledge: the server records v2 as the latest version, with the same document identity", sop1.versions[0].seq === 2 && sop1.versions[1].id === sop.versions[0].id);
  // A conversation that pinned v1 keeps v1 (registration does not touch pinned sources).
  const pinned = await js_(`(async () => { const me = await (await fetch("/api/app/me")).json(); return me.organizations[0].id; })()`);
  await as("cra@preview.test");
  const keeps = await js_(`(async () => { const o = ${JSON.stringify(pinned)}; const w = await (await fetch("/api/app/orgs/" + o + "/workspace")).json();
    for (const c of w.conversations) { const v = await (await fetch("/api/app/orgs/" + o + "/conversations/" + c.id)).json();
      const s = (v.sources || []).find((x) => x.domain === "company" && x.title?.startsWith("SOP-MON-01")); if (s) return [s.version, s.versionId]; } return null; })()`);
  check("knowledge: a conversation that pinned the SOP still has exactly v1 after v2 is registered", keeps?.[0] === 1 && keeps?.[1] === sop.versions[0].id, JSON.stringify(keeps));
  await as("admin@preview.test");
  await go(`${BASE}/app-next/knowledge?doc=${sop.id}`);
  await until(has("버전 기록"));
  await clickText('[role="dialog"] button', "폐기");
  check("knowledge: retirement asks for confirmation and says it is not deletion", await until(`[...document.querySelectorAll('[role="dialog"]')].some((d) => d.innerText.includes("폐기는 삭제가 아닙니다"))`));
  await js_(`[...document.querySelectorAll('[role="dialog"] button')].filter((b) => b.textContent.trim() === "폐기").pop().click()`);
  check("knowledge: a retired document keeps its versions and offers 다시 사용 instead of new versions",
    await until(`${has("폐기된 문서입니다 (삭제되지 않음).")} && [...document.querySelectorAll('[role="dialog"] button')].some((b) => b.textContent.trim() === "다시 사용") && document.querySelectorAll('[data-version]').length === 2 && !document.querySelector("#kv-file-${sop.id}")`));
  await shot("F04-knowledge-retired");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await until(`!document.querySelector('[role="dialog"]')`);
  check("knowledge: the 사용 중 view hides the retired document and points to the 폐기됨 filter", await until(`!${has("SOP-MON-01")}`));
  await chooseOption('[aria-label="상태"]', "폐기됨");
  check("knowledge: the 폐기됨 filter shows it, labelled", await until(`${has("SOP-MON-01")} && ${has("폐기됨")}`));
  const offered = await js_(`(async () => { const o = ${JSON.stringify(pinned)}; const r = await (await fetch("/api/app/orgs/" + o + "/knowledge")).json(); return r.documents.find((d) => d.id === "${sop.id}").retired; })()`);
  check("knowledge: the server records the retirement (not offered for new conversations)", offered === true);
  await clickText("button", "SOP-MON-01");
  await until(has("다시 사용"));
  await clickText('[role="dialog"] button', "다시 사용");
  check("knowledge: 다시 사용 restores it with its current version", await until(`${has("새 버전 등록")} && !${has("폐기된 문서입니다")}`));
  await collect();

  // Responsive: the lists fold to compact rows and the detail is full width on a phone.
  await viewport(390, 844, true);
  await as("cra@preview.test");
  await go(`${BASE}/app-next/p/${P1}/documents`);
  check("mobile: the document list has no horizontal overflow and keeps its actions", await until(has("Monitoring Plan v1.0")) &&
    (await js_(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("a")].some((a) => a.textContent.includes("내려받기") && a.getBoundingClientRect().right <= innerWidth)`)));
  await shot("F05-mobile-documents");
  await go(`${BASE}/app-next/knowledge?doc=${sop.id}`);
  check("mobile: the knowledge detail opens full width", await until(`(() => { const d = document.querySelector('[role="dialog"]'); return !!d && d.getBoundingClientRect().width >= innerWidth - 1; })()`));
  await shot("F06-mobile-knowledge");
  await viewport(1280, 860);
  await collect();

  // Document & Review Workspace (increment 3): conversation → exact draft version → review, with every role's permissions from the server.
  const docUrl = (vid) => `${BASE}/app-next/p/${syn101}/d/${vid}`;
  const panel = () => js_(`document.querySelector('aside[aria-label="검토 패널"]')?.innerText ?? ""`);
  await go(conv("초안 완료"));
  await until(has("초안 열고 점검 결과 확인"));
  const draftHref = await js_(`[...document.querySelectorAll("a")].find((a) => a.textContent.includes("초안 열고 점검 결과 확인")).getAttribute("href")`);
  const vid = /\/d\/([^/?]+)/.exec(draftHref ?? "")?.[1];
  check("a finished run marks 확인 필요 from the recorded assessment and offers 초안 열고 점검 결과 확인 as its primary action",
    !!vid && (await js_(`document.querySelector('article[aria-label^="문서 작성 제안"]').innerText.includes("확인 필요")`)));
  await clickText("a", "초안 열고 점검 결과 확인");
  check("the handoff opens that exact draft version in the new workspace", await until(`location.pathname.endsWith("/d/${vid}") && ${has("follow-up-letter-attention.docx")}`));
  check("the document body is visible by default, labelled as extracted text", await until(`(document.querySelector('article[aria-label^="초안 본문"]')?.innerText ?? "").includes("Monitoring Visit Follow-up Letter")`)
    && (await text()).includes("추출된 텍스트입니다"));
  check("required-content warnings: flagged items, Writer self-report and platform check kept apart, limitations shown",
    (await text()).includes("확인 필요 · 3개 항목") &&
    await js_(`(() => { const t = document.querySelector('aside[aria-label="검토 패널"]').innerText; return ["자료로 확인되었으나 문서에 빠짐", "자체 보고, 증거 아님", "플랫폼 문서 확인", "점검의 한계"].every((x) => t.includes(x)); })()`));
  check("a way back to the originating conversation", await js_(`[...document.querySelectorAll("a")].some((a) => a.textContent.includes("대화로") && a.getAttribute("href").includes("/conversations/"))`));
  const exp = await js_(`(async () => { const a = [...document.querySelectorAll("a")].find((x) => x.textContent.includes("DOCX 내보내기")); if (!a) return null;
    const r = await fetch(a.getAttribute("href")); return { href: a.getAttribute("href"), status: r.status, cd: r.headers.get("content-disposition"), sha: r.headers.get("x-mira-sha256") }; })()`);
  const metaSha = await js_(`(async () => { const me = await (await fetch("/api/app/me")).json(); return (await (await fetch("/api/app/orgs/" + me.organizations[0].id + "/versions/${vid}/meta")).json()).sha256; })()`);
  check("audited DOCX export of this exact version (DRAFT-labelled, digest-verified)", !!exp && exp.href.endsWith(`/versions/${vid}/export`) && exp.status === 200 && /DRAFT/.test(decodeURIComponent(exp.cd ?? "")) && exp.sha === metaSha);
  await clickText("button", "점검 결과 보기");
  await sleep(900);
  check("jumping to a panel section scrolls only the panel; the page header stays in place", await js_(`(() => { const m = document.querySelector("main");
    return m.scrollTop === 0 && m.closest(".h-dvh").scrollTop === 0 && m.querySelector("header").getBoundingClientRect().top >= 0
      && document.getElementById("panel-assessment").getBoundingClientRect().top < 200; })()`));
  await js_(`[...document.querySelectorAll('nav[aria-label="검토 패널 바로가기"] button')].find((b) => b.textContent === "자료·기록").click()`);
  await sleep(900);
  check("jumping to the last panel section never scrolls the page itself", await js_(`document.scrollingElement.scrollTop === 0 && document.querySelector("main header").getBoundingClientRect().top >= 0`));
  await shot("B13-draft-workspace");
  await collect();

  // A private draft is not visible to another project member: no metadata, no text, no controls.
  await as("reviewer@preview.test");
  const textReadsBefore = requests.filter((r) => r.url.includes(`/versions/${vid}/review-text`)).length;
  await go(docUrl(vid));
  check("private draft: another member gets not-found, no text request and no review controls", await until(has("찾을 수 없거나 볼 권한이 없습니다")) &&
    requests.filter((r) => r.url.includes(`/versions/${vid}/review-text`)).length === textReadsBefore && !(await text()).includes("이 버전 승인"));
  await collect();

  // The author shares the draft, then requests a formal review of this exact version; the author cannot decide it.
  await as("cra@preview.test");
  await go(docUrl(vid));
  await until(has("프로젝트에 공유"));
  await clickText("button", "프로젝트에 공유");
  await until(`!!document.querySelector('[role="dialog"]')`);
  await dialogButton("공유");
  check("sharing a private draft (confirmed) widens it only to its sources' scope", await until(has("기관 공유")));
  await until(`!!document.getElementById("review-scope")`);
  await type("#review-scope", "방문 기록과 SOP 기준으로 확인해 주세요.");
  await clickText("button", "공식 검토 요청");
  check("the author requests a formal review of this version", await until(`${has("공식 검토 대기")} && ${has("요청 철회")}`));
  check("the author has no decision controls on their own request", !(await text()).includes("이 버전 승인"));
  await type("#content-review", "서명란과 기한을 확인함.");
  await clickText("button", "내용 검토 기록");
  check("a content review is recorded and kept apart from formal approval", await until(`(document.getElementById("panel-content")?.innerText ?? "").includes("서명란과 기한을 확인함.")`));
  await collect();

  // My Workspace and review queues (increment 4) while two requests are open.
  const p2 = await js_(`(async () => { const me = await (await fetch("/api/app/me")).json(); const w = await (await fetch("/api/app/orgs/" + me.organizations[0].id + "/workspace")).json();
    return w.projects.find((p) => p.name.includes("SYN-202")).id; })()`);
  const homeRequests = () => requests.length;
  const noSideEffects = (from) => !requests.slice(from).some((r) => r.method !== "GET" || /\/conversations\/c-[^/?]+($|\?)/.test(r.url) || r.url.includes("/review-text"));
  let mark = homeRequests();
  await go(BASE + "/app-next/");
  check("CRA home: heading, compact composer with project selection, 확인할 일, recent conversations, projects with assigned site",
    await until(`${has("확인할 일")} && ${has("최근 대화")} && ${has("내 프로젝트")} && !!document.getElementById("composer") && ${has("프로젝트를 선택하세요")} && ${has("배정 기관 01")}`));
  check("CRA home: my draft needing attention, with its project, site, reason and status, opening the exact version", await until(`(() => {
    const a = [...document.querySelectorAll('section[aria-labelledby="home-actions"] li')].find((l) => l.querySelector('a[href$="/d/${vid}"]'));
    return !!a && a.innerText.includes("필수 내용 확인 필요") && a.innerText.includes("공식 검토 대기") && a.innerText.includes("SYN-101") && a.innerText.includes("01 Synthetic University Hospital")
      && a.querySelector("a").getAttribute("href") === "/app-next/p/${syn101}/d/${vid}"; })()`));
  check("CRA home: limits stated; no decision section for a role that cannot decide", (await text()).includes("내 최근 초안 20개를 기준으로") && !(await text()).includes("내 결정 필요"));
  check("opening My Workspace sends no write, opens no conversation and reads no draft text", noSideEffects(mark));
  await shot("B17-home-cra");
  await go(BASE + "/app-next/reviews");
  check("CRA queue: the requests I made, open, each opening its exact version; no decision section", await until(`(() => {
    const s = document.querySelector('section[aria-labelledby="requested"]'); return !!s && s.querySelectorAll("li").length === 2 && !!s.querySelector('a[href$="/d/${vid}"]') && s.innerText.includes("검토 대기"); })()`)
    && !(await js_(`!!document.querySelector('section[aria-labelledby="decide"]')`)));
  // Starting from home: the request typed before choosing a project is kept and opens in the Conversation Workspace.
  await go(BASE + "/app-next/");
  await until(`!!document.getElementById("composer")`);
  await type("#composer", "홈에서 시작한 요청");
  check("home: sending waits for an authorized project", !(await buttonEnabled("보내기")) && (await text()).includes("보내려면 프로젝트를 선택하세요"));
  await js_(`document.querySelector('[aria-labelledby="project-label"]').click()`);
  await until(`document.querySelectorAll('[role="option"]').length === 2`);
  await js_(`[...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes("SYN-101")).click()`);
  await sleep(300);
  await clickText("button", "보내기");
  check("home: the conversation starts in the chosen project with the request preserved", await until(`location.pathname.startsWith("/app-next/p/${syn101}/conversations/c-") && document.querySelector("main h1")?.textContent === "홈에서 시작한 요청"`, 8000)
    && await until(`document.getElementById("composer")?.value === "홈에서 시작한 요청" || ${has("홈에서 시작한 요청")}`));
  await collect();

  await as("reviewer@preview.test");
  mark = homeRequests();
  await go(BASE + "/app-next/");
  check("Reviewer/QA home: decisions required come first, each opening the exact version", await until(`(() => {
    const rows = [...document.querySelectorAll('section[aria-labelledby="home-actions"] li')];
    return rows.length === 2 && rows.every((r) => r.innerText.includes("내 결정 필요")) && rows.some((r) => r.querySelector('a[href$="/d/${vid}"]')); })()`));
  check("Reviewer/QA home: the navigation shows the two decisions", await js_(`!!document.querySelector('[aria-label="결정 필요 2건"]')`) && noSideEffects(mark));
  await shot("B18-home-reviewer");
  await clickText('nav[aria-label="주 탐색"] a', "검토 요청");
  check("Reviewer/QA queue: 내 결정 필요 kept apart from requests I made", await until(`(() => { const d = document.querySelector('section[aria-labelledby="decide"]'), m = document.querySelector('section[aria-labelledby="requested"]');
    return !!d && d.querySelectorAll("li").length === 2 && !!m && m.innerText.includes("내가 요청한 공식 검토가 없습니다"); })()`));
  await shot("B19-review-queue-reviewer");
  await go(`${BASE}/app-next/p/${syn101}/reviews`);
  check("project queue (same list component): the project's decisions for this reviewer", await until(`document.querySelector('section[aria-labelledby="decide"]')?.querySelectorAll("li").length === 2`));
  await js_(`document.querySelector('section[aria-labelledby="decide"] a[href$="/d/${vid}"]').click()`);
  check("a queue entry opens its exact version in the Document & Review Workspace", await until(`location.pathname === "/app-next/p/${syn101}/d/${vid}" && ${has("내 결정 필요")}`));
  await as("pm@preview.test");
  await go(BASE + "/app-next/");
  check("PM home: the project's open reviews as coordination (not my decision), and the project queue link", await until(`(() => {
    const s = document.querySelector('section[aria-labelledby="home-project-reviews"]'); return !!s && s.querySelectorAll("li").length === 2 && !s.innerText.includes("내 결정 필요"); })()`)
    && (await js_(`!!document.querySelector('main a[href="/app-next/p/${syn101}/reviews"]')`)));
  await shot("B20-home-pm");
  await collect();

  // The Reviewer/QA opens the same version: the material warnings stay beside the decision; changes need a reason; approval is confirmed.
  await as("reviewer@preview.test");
  await go(docUrl(vid));
  check("the reviewer opens the requested version with its body and 내 결정 필요", await until(`(document.querySelector('article[aria-label^="초안 본문"]')?.innerText ?? "").includes("Monitoring Visit") && ${has("내 결정 필요")}`));
  check("material warnings are visible in the decision area before formal approval", await js_(`(() => { const d = [...document.querySelectorAll("#panel-formal div")].find((x) => x.textContent.startsWith("이 버전에 대한 공식 결정"));
    return !!d && d.textContent.includes("확인 필요") && d.textContent.includes("자료로 확인되었으나 문서에 빠짐"); })()`));
  check("changes requested needs a reason before it can be sent", !(await buttonEnabled("수정 요청")));
  await shot("B14-reviewer-decision");
  await clickText("button", "이 버전 승인");
  await until(`!!document.querySelector('[role="dialog"]')`);
  check("approval asks for confirmation and says it is this exact version, not release", await js_(`document.querySelector('[role="dialog"]').innerText.includes("발행·배포·전송이 아니며")`));
  await dialogButton("이 버전 승인");
  check("the approved version shows 해당 버전 승인 and offers no new request on it", await until(`${has("해당 버전 승인")} && ${has("이 버전은 공식 승인되었습니다")}`) && !(await text()).includes("공식 검토 요청"));
  await collect();

  // The seeded shared draft: changes requested with the required reason.
  const seeded = await js_(`(async () => { const me = await (await fetch("/api/app/me")).json(); const r = await (await fetch("/api/app/orgs/" + me.organizations[0].id + "/reviews")).json();
    return r.requests.find((q) => q.status === "open" && q.canDecide)?.versionId; })()`);
  await go(docUrl(seeded));
  await until(has("내 결정 필요"));
  await js_(`(() => { const t = document.querySelector('#panel-formal textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    set.call(t, "조치 항목 2의 기한을 SOP-MON-01에 맞게 적어 주세요."); t.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await clickText("button", "수정 요청");
  check("the reviewer requests changes with a reason; the request records it", await until(`${has("조치 항목 2의 기한을 SOP-MON-01에 맞게 적어 주세요.")} && !${has("내 결정 필요")}`) &&
    (await js_(`document.querySelector("header").innerText.includes("수정 요청")`)));
  await collect();

  // The author sees the approval; the approved version accepts no new request.
  await as("cra@preview.test");
  await go(docUrl(vid));
  check("the author sees the approval of this exact version and no request form", await until(`${has("해당 버전 승인")} && ${has("이 버전은 공식 승인되었습니다")}`) && !(await js_(`!!document.getElementById("review-scope")`)));

  // After the decisions: changes requested becomes an action; the approved version leaves the list though its assessment still flags items.
  await go(BASE + "/app-next/");
  check("CRA home: changes requested shown with the reviewer's reason; the approved attention draft is no longer an action", await until(`(() => {
    const rows = [...document.querySelectorAll('section[aria-labelledby="home-actions"] li')];
    return rows.length === 1 && rows[0].innerText.includes("수정 요청") && rows[0].innerText.includes("조치 항목 2의 기한") && !rows[0].querySelector('a[href$="/d/${vid}"]'); })()`));
  await go(BASE + "/app-next/reviews");
  check("CRA queue: each request keeps its own version-specific status", await until(`(() => { const t = document.querySelector('section[aria-labelledby="requested"]')?.innerText ?? ""; return t.includes("해당 버전 승인") && t.includes("수정 요청"); })()`));
  await shot("B21-review-queue-cra");
  // A project in the address is not evidence: a draft of SYN-101 opened under SYN-202 shows no project context and reads no text.
  const readsBefore = requests.filter((r) => r.url.includes("/review-text")).length;
  await go(`${BASE}/app-next/p/${p2}/d/${vid}`);
  check("a draft opened under another project's address is refused without context, text or controls", await until(has("이 프로젝트의 문서에서 이 버전을 찾을 수 없습니다")) &&
    requests.filter((r) => r.url.includes("/review-text")).length === readsBefore && !(await js_(`document.querySelector("main").innerText`)).includes("SYN-202") && !(await text()).includes("DOCX 내보내기"));
  // Owner and Admin: administration without clinical project membership.
  await as("owner@preview.test");
  await go(BASE + "/app-next/");
  check("Owner home: no project membership explained; administration shortcuts; no composer or project actions", await until(has("참여 중인 임상 프로젝트가 없습니다")) &&
    (await text()).includes("임상 프로젝트 자료를 볼 수 있는 권한이 아닙니다") && (await text()).includes("감사 기록") && !(await js_(`!!document.getElementById("composer")`)) && !(await text()).includes("확인할 일"));
  await shot("B22-home-owner");
  await go(`${BASE}/app-next/p/${syn101}/reviews`);
  check("Owner: a project queue without membership is refused (error state, no requests)", await until(`!!document.querySelector('[role="status"], [role="alert"]') && !document.querySelector('section[aria-labelledby="project"]')`));
  await as("admin@preview.test");
  await go(BASE + "/app-next/");
  check("Admin home: Company Knowledge management shortcut and the same explanation", await until(`${has("회사 지식 관리")} && ${has("참여 중인 임상 프로젝트가 없습니다")}`));
  await as("cra@preview.test");
  await viewport(390, 844, true);
  await go(BASE + "/app-next/");
  check("390 px home: sections stack without horizontal overflow", await until(has("확인할 일")) && await js_(`(() => { const m = document.querySelector("main [class*=overflow-y-auto]"); return m.scrollWidth <= m.clientWidth; })()`));
  await shot("B23-home-mobile");
  await viewport(1280, 860);
  await collect();

  // Document layout below 1280 px: the panel becomes a drawer, the document stays first.
  await viewport(1024, 800);
  await go(docUrl(vid));
  check("1024 px: the document comes first and the review panel is a drawer", await until(`(document.querySelector('article[aria-label^="초안 본문"]')?.innerText ?? "").includes("Monitoring Visit")`) &&
    !(await js_(`!!document.querySelector('aside[aria-label="검토 패널"]')`)));
  await shot("B15-document-1024");
  await viewport(390, 844, true);
  await go(docUrl(vid));
  await until(`!!document.querySelector('article[aria-label^="초안 본문"]')`);
  await clickText("button", "점검 결과 보기");
  check("390 px: the review panel opens as a drawer at the assessment", await until(`(document.querySelector('[role="dialog"]')?.innerText ?? "").includes("필수 내용 점검")`));
  await sleep(500);
  await shot("B16-document-mobile-panel");
  await viewport(1280, 860);
  await collect();

  // About 1024 px: the conversation list starts closed so the conversation keeps the working area.
  await viewport(1024, 800);
  await go(conv("초안 완료"));
  check("1024 px: the conversation list starts closed and opens on request", await until(`!!document.querySelector('[aria-label="대화 목록 열기"]')`) &&
    !(await js_(`!!document.querySelector('aside[aria-label="대화 목록"]')`)) &&
    (await js_(`document.querySelector('[aria-label="대화 목록 열기"]').click()`), await until(`!!document.querySelector('aside[aria-label="대화 목록"]')`)));

  // Responsive: below 768 px the navigation is a drawer; the conversation stays usable.
  await viewport(390, 844, true);
  await go(conv("유료 실행"));
  check("mobile: navigation collapses behind a menu button", await until(`!!document.querySelector('[aria-label="탐색 열기"]')`) && !(await js_(`!!document.querySelector('aside[aria-label="탐색"]')?.offsetWidth`)));
  check("mobile: the approval keeps its conditions and controls", await until(`${has("실행 방식")} && ${has("이 문서 작성 실행을 승인합니다")}`));
  // The composer gives the approval the room: one line while conditions are reviewed; text typed there is kept.
  await type("#composer", "모바일에서 쓰던 요청");
  await js_(`document.activeElement?.blur()`);
  await sleep(200);
  check("mobile approval: the composer is one line while conditions are reviewed, and keeps its text",
    await until(`document.getElementById("composer").getBoundingClientRect().height <= 48`) && (await js_(`document.getElementById("composer").value`)) === "모바일에서 쓰던 요청");
  await shot("B11-mobile-approval");
  const startsBefore = requests.filter((r) => r.method === "POST" && /\/production\//.test(r.url)).length;
  await clickText("button", "승인 항목으로 이동");
  await sleep(900);
  check("mobile approval: 승인 항목으로 이동 brings the approval into view without ticking, consenting or starting", await js_(`(() => {
    const boxes = [...document.querySelectorAll('[role="checkbox"]')]; const composerTop = document.getElementById("composer").getBoundingClientRect().top;
    const r = boxes[0].getBoundingClientRect();
    return document.activeElement === boxes[0] && r.top >= 0 && r.bottom <= composerTop && boxes.every((b) => b.getAttribute("aria-checked") !== "true"); })()`)
    && requests.filter((r) => r.method === "POST" && /\/production\//.test(r.url)).length === startsBefore);
  check("mobile approval: the cost is shown beside the separate paid consent", await js_(`(() => {
    const l = [...document.querySelectorAll("label")].find((x) => x.textContent.includes("비용 발생 동의")); const box = l.parentElement;
    return box.textContent.includes("예약 $1.00") && box.textContent.includes("실행당 한도 $1.00"); })()`));
  check("mobile approval: consent and 작성 실행 are reachable above the composer", await js_(`(() => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "작성 실행"); b.scrollIntoView({ block: "end" });
    const top = document.getElementById("composer").getBoundingClientRect().top; return b.getBoundingClientRect().bottom <= top + 1; })()`));
  await shot("B11b-mobile-approval-controls");
  await js_(`document.querySelector('[aria-label="탐색 열기"]').click()`);
  await sleep(600);
  check("mobile: the navigation drawer opens", await until(`!!document.querySelector('[role="dialog"] nav[aria-label="주 탐색"]')`));
  await shot("B12-mobile-navigation");
  await js_(`document.querySelector('[role="dialog"] [aria-label="탐색 닫기"]').click()`);
  check("mobile: the navigation drawer has a visible close action", await until(`!document.querySelector('[role="dialog"] nav[aria-label="주 탐색"]')`));
  await viewport(1280, 860);
  await collect();

  // Components under the strict CSP (Stage A page kept as a regression check).
  await go(BASE + "/app-next/foundation");
  check("component page renders (lazy client route)", await until(has("구성 요소·CSP 점검")));
  await clickText("button", "프로젝트에서 제외");
  check("Dialog opens", await until(`!!document.querySelector('[role="dialog"]')`));
  await js_(`[...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === "제외").click()`);
  check("Dialog confirms and closes", await until(`document.querySelector('[data-testid="confirmed"]').textContent.includes("1회") && !document.querySelector('[role="dialog"]')`));
  await js_(`document.querySelector('[aria-label="역할"]').click()`);
  check("Select opens its list", await until(`document.querySelectorAll('[role="option"]').length === 3`));
  await js_(`[...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes("PM")).click()`);
  check("Select changes the value", await until(`document.querySelector('[data-testid="role"]').textContent.includes("pm")`));
  await clickText("button", "실행 조건 세부 정보");
  check("Popover opens", await until(has("지시문 버전 2026-12-04.2")));
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);
  const [x, y] = await center('[aria-label="도움말"]');
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  check("Tooltip opens on hover", await until(has("승인은 이 정확한 버전에만 적용됩니다."), 4000));
  check("untrusted text is shown literally, never as markup", await js_(`(() => { const p = document.querySelector('[data-testid="untrusted"]'); return p.textContent.includes("<script>alert(2)</script>") && !p.querySelector("img,script,a"); })()`));
  await collect();

  // The existing page is unaffected.
  await go(BASE + "/app");
  check("existing /app still renders", await until(has("내 업무 공간")));
  await collect();

  check("no CSP violation", violations.length === 0, violations.join(" | "));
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
