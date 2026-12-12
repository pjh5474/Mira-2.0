// Browser check of the React Product frontend at /app (the one Product frontend since 2026-12-07; /app-next redirects to it): shell, navigation,
// theme, Conversation Workspace, Document & Review Workspace, My Workspace and queues, Project Documents, Company Knowledge and the rest, under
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
if (!existsSync(new URL("../frontend/dist/app/index.html", import.meta.url))) { console.error("Build first: npm run app:build"); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, info = "") => { results.push({ name, ok: !!ok, info }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`); };

// --test-indicator: run against the company-test configuration's TEST indicator (otherwise its absence is checked).
const TEST_INDICATOR = process.argv.includes("--test-indicator");
const preview = spawn(process.execPath, ["--import", "./scripts/shim/register.mjs", "scripts/product-preview.mjs", "--port", String(PORT), "--fixtures", ...(TEST_INDICATOR ? ["--test-indicator"] : [])], { stdio: "ignore" });
const profile = mkdtempSync(join(tmpdir(), "mira-app-check-"));
let chrome;
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + "/preview")).ok) break; } catch {} await sleep(500); }

  // ---- HTTP-level checks (no browser) -------------------------------------------------------------------------------------------------
  const head = async (p) => { const r = await fetch(BASE + p, { redirect: "manual" }); await r.arrayBuffer(); return r; };
  const next = await head("/app/"), bare = await head("/app"), deep = await head("/app/p/x/conversations/y?c=1"), missing = await head("/app/assets/missing.js");
  const html = await (await fetch(BASE + "/app/")).text();
  const asset = /src="(\/app\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  const css = /href="(\/app\/assets\/[^"]+\.css)"/.exec(html)?.[1];
  const js = asset ? await head(asset) : null;
  const font = css ? /url\((\/app\/assets\/[^)]+\.woff2)\)/.exec(await (await fetch(BASE + css)).text())?.[1] : null;
  const fontRes = font ? await head(font) : null;
  const baseCsp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
  const nextCsp = next.headers.get("content-security-policy") ?? "";
  check("/app/ policy = the strict base policy + font-src 'self' + frame-src blob: (OWN-01 rendered preview) + media-src blob: (ADR-86 audio playback) only",
    nextCsp === baseCsp.replace("img-src 'self' data:;", "img-src 'self' data:; font-src 'self'; frame-src blob:; media-src blob:;"), nextCsp);
  check("/app (no slash) is the React application page with the same headers", bare.status === 200 && (bare.headers.get("content-type") ?? "").startsWith("text/html") &&
    bare.headers.get("content-security-policy") === nextCsp && bare.headers.get("x-frame-options") === "DENY" && bare.headers.get("cache-control") === "no-store");
  check("the retired legacy page's script and stylesheet are not served", (await head("/app/app.js")).status === 404 && (await head("/app/app.css")).status === 404);
  const redirects = [["/app-next", "/app/"], ["/app-next/", "/app/"], ["/app-next/p/x/d/v?c=c-1", "/app/p/x/d/v?c=c-1"], ["/app-next/knowledge?doc=k&x=1", "/app/knowledge?doc=k&x=1"],
    ["/app-next/assets/x.js", "/app/assets/x.js"]];
  const got = await Promise.all(redirects.map(async ([from]) => { const r = await head(from); return [r.status, r.headers.get("location")]; }));
  check("/app-next and its deep links redirect (301) to the same path and query under /app", got.every(([st, loc], i) => st === 301 && loc === redirects[i][1]), JSON.stringify(got));
  check("the /app target is served directly (no redirect loop)", (await head("/app/p/x/d/v?c=c-1")).status === 200);
  check("client route deep link falls back to the application page", deep.status === 200 && /text\/html/.test(deep.headers.get("content-type")));
  check("a missing asset is 404, never HTML", missing.status === 404);
  check("built script is served as JavaScript with no-store and nosniff", js?.status === 200 && /javascript/.test(js.headers.get("content-type")) && js.headers.get("x-content-type-options") === "nosniff");
  check("self-hosted font is served from the same origin as font/woff2 with the policy", fontRes?.status === 200 && fontRes.headers.get("content-type") === "font/woff2" && fontRes.headers.get("content-security-policy") === nextCsp, font ?? "no font url");
  check("font license is served beside the font", (await head("/app/fonts/pretendard-LICENSE.txt")).status === 200);
  const studioJs = await head("/studio.js"), studioCss = await head("/studio.css"), studioApi = await fetch(BASE + "/api/studio/runs");
  check("Mira Studio is preserved: its script and stylesheet keep the Studio policy; its API still requires the Studio token",
    studioJs.status === 200 && studioCss.status === 200 && (studioJs.headers.get("content-security-policy") ?? "").includes("frame-src blob:") && studioApi.status === 401);
  check("POST to /app is not served, and /app-next redirects only GET and HEAD",
    (await fetch(BASE + "/app/", { method: "POST" })).status !== 200 && ![200, 301].includes((await fetch(BASE + "/app-next/", { method: "POST", redirect: "manual" })).status));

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
  const conv = (t) => { const c = convs.find((x) => x[1].includes(t)); return `${BASE}/app/p/${c[2]}/conversations/${c[0]}`; };

  // Shell, navigation, theme.
  await go(BASE + "/app/");
  check("the start page is 내 업무 (My Workspace)", await until(`location.pathname === "/app/" && document.querySelector("main h1")?.textContent === "내 업무"`));
  if (TEST_INDICATOR) {
    check("the TEST indicator is shown from the server's configuration, above the layout and not intercepting input",
      await until(`(() => { const e = document.querySelector('[data-environment="TEST"]'); if (!e) return false; const s = getComputedStyle(e);
        return e.innerText.includes("TEST") && s.position === "fixed" && s.pointerEvents === "none" && e.getAttribute("role") === "note"; })()`));
    await shot("A00-test-indicator");
  } else check("no environment indicator in the stable configuration", await until(`!!document.querySelector("main h1")`) && !(await js_(`!!document.querySelector('[data-environment]')`)));
  await go(BASE + "/app/conversations");
  check("내 대화 lists conversations of every member project", await until(`${has("SYN-202")} && ${has("SYN-101 Phase II")} && ${has("Visit 2 follow-up letter")}`));
  check("a locked conversation is labelled with text, not color alone", (await text()).includes("잠긴 대화"));
  check("sidebar shows the active entry, the global 새 대화 action and project groups",
    await js_(`!!document.querySelector('nav[aria-label="주 탐색"] a[aria-current="page"]') && [...document.querySelectorAll("a")].some((a) => a.textContent.trim() === "새 대화")`));
  await go(conv("Visit 2 follow-up letter"));
  check("every navigation entry is a route of the one frontend under /app (no legacy hash route, no /app-next)",
    await until(`!!document.querySelector('nav a[href$="/overview"]')`) && (await js_(`![...document.querySelectorAll('a')].some((a) => /^\\/app#|^\\/app-next/.test(a.getAttribute("href") ?? ""))`)));
  await go(BASE + "/app/conversations");
  await until(has("Visit 2 follow-up letter"));
  check("Pretendard is loaded from the same origin", await until(`document.fonts.check('14px "Pretendard Variable"') && [...document.fonts].some((f) => f.family.includes("Pretendard") && f.status === "loaded")`)
    && requests.some((r) => /\/app\/assets\/.*\.woff2$/.test(r.url)));
  await shot("B01-my-conversations"); await collect();

  // Starting a conversation in a project: describe the task; the title comes from the request (no model call); the first request is sent.
  const syn101 = convs.find((x) => x[1].includes("Visit 2 follow-up"))[2];
  await go(`${BASE}/app/p/${syn101}/conversations`);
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
  await go(`${BASE}/app/conversations/new`);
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
  await go(conv("실행할 수 없는 작성 제안"));
  const unavailableCard = `document.querySelector('article[aria-label^="문서 작성 제안"]')`;
  check("a saved but unavailable proposal shows no approval or Writer progress",
    await until(`(${unavailableCard}?.innerText ?? "").includes("제안 실행 불가")`) && await js_(`(() => {
      const card = ${unavailableCard};
      return card.querySelector('[aria-current="step"]')?.textContent.includes("제안") &&
        !card.querySelector('[aria-label="작성 단계"]').textContent.includes("완료") &&
        !card.querySelector('button, [role="checkbox"]');
    })()`));
  await clickText("summary", "제안 내용");
  check("the unavailable proposal remains readable", await until(has("후속 조치 서한을 작성합니다")));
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
  check("choosing a project opens it", await until(`location.pathname.startsWith("/app/p/") && location.pathname.endsWith("/conversations") && document.querySelector("main").innerText.includes("SYN-202")`));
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
  await go(`${BASE}/app/p/${P1}/documents`);
  check("documents: the project's authorized documents are listed with kind, scope and exact version",
    await until(`${has("Monitoring Plan v1.0")} && ${has("Visit 2 notes (site 01)")} && ${has("기관 공유 · 01")} && ${has("프로젝트 공유")} && ${has("monitoring-plan.md")}`));
  check("documents: the private draft is marked as visible to its author only", await until(has("비공개 초안 · 나만 볼 수 있음")));
  check("documents: the 문서 navigation entry is a migrated screen (no /app link) and is active", await js_(`(() => { const a = [...document.querySelectorAll('nav[aria-label="주 탐색"] a')].find((x) => x.textContent.includes("문서") && x.getAttribute("aria-current") === "page"); return !!a && !a.href.includes("/app#"); })()`));
  await shot("F01-project-documents");
  const listed = await apiGet(`projects/${P1}/documents`);
  const plan = listed.body.documents.find((d) => d.title === "Monitoring Plan v1.0"), letter = listed.body.documents.find((d) => d.title === "Follow-up letter, site 01 visit 2");
  check("documents: a registered document downloads through the content route, integrity-verified", await js_(`(() => { const a = document.querySelector('[data-document="${plan.id}"] a[download]');
    return !!a && a.getAttribute("href").endsWith("/versions/${plan.version.id}/content"); })()`) &&
    (await apiGet(`versions/${plan.version.id}/content`).catch(() => ({}))).sha === plan.version.sha256);
  await clickText("button", "초안");
  check("documents: the kind filter shows drafts only", await until(`${has("Follow-up letter, site 01 visit 2")} && !${has("Monitoring Plan v1.0")}`));
  await typeInput('input[aria-label="문서 검색"]', "no such document");
  check("documents: a filter with no match explains itself", await until(has("조건에 맞는 문서가 없습니다.")));
  await typeInput('input[aria-label="문서 검색"]', "");
  await clickText("button", "전체");
  await js_(`[...document.querySelector('[data-document="${letter.id}"]').querySelectorAll("a")].find((a) => a.textContent.includes("검토 화면")).click()`);
  check("documents: a draft opens its exact version in the Document & Review Workspace", await until(`location.pathname === "/app/p/${P1}/d/${letter.version.id}" && ${has("공식 검토")}`));
  check("documents: the workspace breadcrumb returns to the project documents", await js_(`[...document.querySelectorAll('nav[aria-label="현재 위치"] a')].some((a) => a.getAttribute("href") === "/app/p/${P1}/documents")`));

  // Registration: validation before upload, then a real registration for site 01.
  await go(`${BASE}/app/p/${P1}/documents`);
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
  await go(`${BASE}/app/p/${P1}/documents`);
  check("permissions: a reviewer sees shared documents but not another user's private draft, and no 문서 등록",
    await until(has("Monitoring Plan v1.0")) && !(await js_(has("Draft: follow-up-letter-attention.docx"))) && !(await js_(`[...document.querySelectorAll("button")].some((b) => b.textContent.includes("문서 등록"))`)));
  await as("pm@preview.test");
  await go(`${BASE}/app/p/${P2}/documents`);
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
  await go(`${BASE}/app/p/${P2}/documents`);
  check("permissions: an unblinded CRA sees the unblinded-only document, labelled", await until(`${has("IP allocation log")} && ${has("비눈가림 전용")}`));
  await as("owner@preview.test");
  await go(`${BASE}/app/p/${P1}/documents`);
  check("permissions: organization ownership without project membership does not open project documents", await until(has("찾을 수 없거나 볼 권한이 없습니다.")));
  await collect();

  // Company Knowledge as a member: read and download, no management.
  await as("cra@preview.test");
  await go(`${BASE}/app/knowledge`);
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
  await go(`${BASE}/app/knowledge`);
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
  await go(`${BASE}/app/knowledge?doc=${sop.id}`);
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
  await go(`${BASE}/app/p/${P1}/documents`);
  check("mobile: the document list has no horizontal overflow and keeps its actions", await until(has("Monitoring Plan v1.0")) &&
    (await js_(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("a")].some((a) => a.textContent.includes("내려받기") && a.getBoundingClientRect().right <= innerWidth)`)));
  await shot("F05-mobile-documents");
  await go(`${BASE}/app/knowledge?doc=${sop.id}`);
  check("mobile: the knowledge detail opens full width", await until(`(() => { const d = document.querySelector('[role="dialog"]'); return !!d && d.getBoundingClientRect().width >= innerWidth - 1; })()`));
  await shot("F06-mobile-knowledge");
  await viewport(1280, 860);
  await collect();

  // Document & Review Workspace (increment 3): conversation → exact draft version → review, with every role's permissions from the server.
  const docUrl = (vid) => `${BASE}/app/p/${syn101}/d/${vid}`;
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
  check("OWN-01: a draft whose run left no rendering says so and shows the extracted text (no rendering is invented)",
    (await text()).includes("렌더링된 보기가 만들어지지 않았습니다") && await js_(`document.querySelector('[aria-label="본문 보기 방식"] button[aria-pressed="true"]').textContent === "추출된 텍스트" && !document.querySelector("[data-rendered-preview]")`));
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
  await go(BASE + "/app/");
  check("CRA home: heading, compact composer with project selection, 확인할 일, recent conversations, projects with assigned site",
    await until(`${has("확인할 일")} && ${has("최근 대화")} && ${has("내 프로젝트")} && !!document.getElementById("composer") && ${has("프로젝트를 선택하세요")} && ${has("배정 기관 01")}`));
  check("CRA home: my draft needing attention, with its project, site, reason and status, opening the exact version", await until(`(() => {
    const a = [...document.querySelectorAll('section[aria-labelledby="home-actions"] li')].find((l) => l.querySelector('a[href$="/d/${vid}"]'));
    return !!a && a.innerText.includes("필수 내용 확인 필요") && a.innerText.includes("공식 검토 대기") && a.innerText.includes("SYN-101") && a.innerText.includes("01 Synthetic University Hospital")
      && a.querySelector("a").getAttribute("href") === "/app/p/${syn101}/d/${vid}"; })()`));
  check("CRA home: limits stated; no decision section for a role that cannot decide", (await text()).includes("내 최근 초안 20개를 기준으로") && !(await text()).includes("내 결정 필요"));
  check("opening My Workspace sends no write, opens no conversation and reads no draft text", noSideEffects(mark));
  await shot("B17-home-cra");
  await go(BASE + "/app/reviews");
  check("CRA queue: the requests I made, open, each opening its exact version; no decision section", await until(`(() => {
    const s = document.querySelector('section[aria-labelledby="requested"]'); return !!s && s.querySelectorAll("li").length === 2 && !!s.querySelector('a[href$="/d/${vid}"]') && s.innerText.includes("검토 대기"); })()`)
    && !(await js_(`!!document.querySelector('section[aria-labelledby="decide"]')`)));
  // Starting from home: the request typed before choosing a project is kept and opens in the Conversation Workspace.
  await go(BASE + "/app/");
  await until(`!!document.getElementById("composer")`);
  await type("#composer", "홈에서 시작한 요청");
  check("home: sending waits for an authorized project", !(await buttonEnabled("보내기")) && (await text()).includes("보내려면 프로젝트를 선택하세요"));
  await js_(`document.querySelector('[aria-labelledby="project-label"]').click()`);
  await until(`document.querySelectorAll('[role="option"]').length === 2`);
  await js_(`[...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes("SYN-101")).click()`);
  await sleep(300);
  await clickText("button", "보내기");
  check("home: the conversation starts in the chosen project with the request preserved", await until(`location.pathname.startsWith("/app/p/${syn101}/conversations/c-") && document.querySelector("main h1")?.textContent === "홈에서 시작한 요청"`, 8000)
    && await until(`document.getElementById("composer")?.value === "홈에서 시작한 요청" || ${has("홈에서 시작한 요청")}`));
  await collect();

  await as("reviewer@preview.test");
  mark = homeRequests();
  await go(BASE + "/app/");
  check("Reviewer/QA home: decisions required come first, each opening the exact version", await until(`(() => {
    const rows = [...document.querySelectorAll('section[aria-labelledby="home-actions"] li')];
    return rows.length === 2 && rows.every((r) => r.innerText.includes("내 결정 필요")) && rows.some((r) => r.querySelector('a[href$="/d/${vid}"]')); })()`));
  check("Reviewer/QA home: the navigation shows the two decisions", await js_(`!!document.querySelector('[aria-label="결정 필요 2건"]')`) && noSideEffects(mark));
  await shot("B18-home-reviewer");
  await clickText('nav[aria-label="주 탐색"] a', "검토 요청");
  check("Reviewer/QA queue: 내 결정 필요 kept apart from requests I made", await until(`(() => { const d = document.querySelector('section[aria-labelledby="decide"]'), m = document.querySelector('section[aria-labelledby="requested"]');
    return !!d && d.querySelectorAll("li").length === 2 && !!m && m.innerText.includes("내가 요청한 공식 검토가 없습니다"); })()`));
  await shot("B19-review-queue-reviewer");
  await go(`${BASE}/app/p/${syn101}/reviews`);
  check("project queue (same list component): the project's decisions for this reviewer", await until(`document.querySelector('section[aria-labelledby="decide"]')?.querySelectorAll("li").length === 2`));
  await js_(`document.querySelector('section[aria-labelledby="decide"] a[href$="/d/${vid}"]').click()`);
  check("a queue entry opens its exact version in the Document & Review Workspace", await until(`location.pathname === "/app/p/${syn101}/d/${vid}" && ${has("내 결정 필요")}`));
  await as("pm@preview.test");
  await go(BASE + "/app/");
  check("PM home: the project's open reviews as coordination (not my decision), and the project queue link", await until(`(() => {
    const s = document.querySelector('section[aria-labelledby="home-project-reviews"]'); return !!s && s.querySelectorAll("li").length === 2 && !s.innerText.includes("내 결정 필요"); })()`)
    && (await js_(`!!document.querySelector('main a[href="/app/p/${syn101}/reviews"]')`)));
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
  await go(BASE + "/app/");
  check("CRA home: changes requested shown with the reviewer's reason; the approved attention draft is no longer an action", await until(`(() => {
    // (The SD-V01 fixture's generated SYN-202 draft is also this CRA's and flagged by its own check; this check is about the SYN-101 drafts.)
    const rows = [...document.querySelectorAll('section[aria-labelledby="home-actions"] li')].filter((r) => !r.innerText.includes("site-01-dispensing-summary.docx"));
    return rows.length === 1 && rows[0].innerText.includes("수정 요청") && rows[0].innerText.includes("조치 항목 2의 기한") && !rows[0].querySelector('a[href$="/d/${vid}"]'); })()`));
  await go(BASE + "/app/reviews");
  check("CRA queue: each request keeps its own version-specific status", await until(`(() => { const t = document.querySelector('section[aria-labelledby="requested"]')?.innerText ?? ""; return t.includes("해당 버전 승인") && t.includes("수정 요청"); })()`));
  await shot("B21-review-queue-cra");
  // A project in the address is not evidence: a draft of SYN-101 opened under SYN-202 shows no project context and reads no text.
  const readsBefore = requests.filter((r) => r.url.includes("/review-text")).length;
  await go(`${BASE}/app/p/${p2}/d/${vid}`);
  check("a draft opened under another project's address is refused without context, text or controls", await until(has("이 프로젝트의 문서에서 이 버전을 찾을 수 없습니다")) &&
    requests.filter((r) => r.url.includes("/review-text")).length === readsBefore && !(await js_(`document.querySelector("main").innerText`)).includes("SYN-202") && !(await text()).includes("DOCX 내보내기"));
  // Owner and Admin: administration without clinical project membership.
  await as("owner@preview.test");
  await go(BASE + "/app/");
  check("Owner home: no project membership explained; administration shortcuts; no composer or project actions", await until(has("참여 중인 임상 프로젝트가 없습니다")) &&
    (await text()).includes("임상 프로젝트 자료를 볼 수 있는 권한이 아닙니다") && (await text()).includes("감사 기록") && !(await js_(`!!document.getElementById("composer")`)) && !(await text()).includes("확인할 일"));
  await shot("B22-home-owner");
  await go(`${BASE}/app/p/${syn101}/reviews`);
  check("Owner: a project queue without membership is refused (error state, no requests)", await until(`!!document.querySelector('[role="status"], [role="alert"]') && !document.querySelector('section[aria-labelledby="project"]')`));
  await as("admin@preview.test");
  await go(BASE + "/app/");
  check("Admin home: Company Knowledge management shortcut and the same explanation", await until(`${has("회사 지식 관리")} && ${has("참여 중인 임상 프로젝트가 없습니다")}`));
  await as("cra@preview.test");
  await viewport(390, 844, true);
  await go(BASE + "/app/");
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

  // ---- Increment 7: Project Overview (read-only; before increment 6, which changes memberships) -----------------------------------
  {
    const asU = (email) => go(BASE + "/preview/as/" + encodeURIComponent(email), 1000);
    const ws7 = await js_(`(async () => { const me = await (await fetch("/api/app/me")).json(); const o = me.organizations[0].id;
      const w = await (await fetch("/api/app/orgs/" + o + "/workspace")).json(); return w.projects.map((p) => [p.id, p.name]); })()`);
    const Q1 = ws7.find((p) => p[1].includes("SYN-101"))?.[0], Q2 = ws7.find((p) => p[1].includes("SYN-202"))?.[0];
    await asU("cra@preview.test");
    const before = requests.length;
    await go(`${BASE}/app/p/${Q1}/overview`);
    check("overview (CRA): project, protocol, role and assigned site are shown",
      await until(`${has("SYN-101-02")} && ${has("내 프로젝트 역할 CRA")} && ${has("01 Synthetic University Hospital")}`));
    check("overview: drafts needing attention come from the recorded assessment, each opening its exact version",
      await until(`(() => { const r = document.querySelector('[data-attention]'); return !!r && r.querySelector('a').getAttribute("href").includes("/p/${Q1}/d/"); })()`));
    check("overview: open formal reviews and links to conversations, documents, reviews and team are present",
      await until(`${has("진행 중인 공식 검토")} && ["/conversations", "/documents", "/reviews", "/team"].every((s) => !!document.querySelector('main a[href="/app/p/${Q1}' + s + '"]'))`));
    check("overview: the sidebar's 개요 is a React screen, marked current", await js_(`!!document.querySelector('nav a[href="/app/p/${Q1}/overview"][aria-current="page"]')`));
    const opened = requests.slice(before).map((r) => r.url);
    check("overview: no conversation detail, draft text, content or audited view is requested to build it",
      !opened.some((u) => /\/conversations\/[^/?]+$|review-text|\/content|\/export|review-view/.test(u)), opened.filter((u) => u.includes("/api/")).join(" "));
    check("overview: no invented progress, deadlines, risk or placeholder features", !(await js_(`/진행률|마감|위험도|KPI|준비 중|곧 제공|Timeline|IRB/.test(document.querySelector("main").innerText)`)));
    await shot("H01-overview-cra");
    await clickText("main a", "Mira와 새 대화");
    check("overview: 'Mira와 새 대화' opens a new conversation in this project", await until(`location.pathname === "/app/p/${Q1}/conversations"`));
    await asU("pm@preview.test");
    await go(`${BASE}/app/p/${Q2}/overview`);
    check("overview (PM, blinded project, not unblinded): blinding status and authority shown; unblinded-only material neither listed nor counted",
      await until(`${has("눈가림 프로젝트")} && ${has("없음 · 비눈가림 권한자")} && ${has("목록과 개수에 포함되지 않습니다")}`) && !(await js_(has("IP allocation"))));
    await shot("H02-overview-pm-blinded");
    await asU("reviewer@preview.test");
    await go(`${BASE}/app/p/${Q1}/overview`);
    check("overview (Reviewer/QA): role shown; no conversation entry without Mira use is implied by the server's actions",
      await until(has("내 프로젝트 역할 Reviewer/QA")) && (await js_(`!!document.querySelector('main a[href="/app/p/${Q1}/reviews"]')`)));
    await asU("owner@preview.test");
    await go(`${BASE}/app/p/${Q1}/overview`);
    check("overview (Owner without membership): refused, no project content", await until(has("찾을 수 없거나 볼 권한이 없습니다.")) && !(await js_(has("Synthetic University Hospital"))));
    await viewport(390, 844, true);
    await asU("cra@preview.test");
    await go(`${BASE}/app/p/${Q1}/overview`);
    check("mobile: the overview has no horizontal overflow", await until(has("확인이 필요한 초안")) && (await js_(`document.documentElement.scrollWidth <= innerWidth`)));
    await shot("H03-mobile-overview");
    await viewport(1280, 860);
    await collect();
  }

  // ---- Increment 6: Team, Sites and Administration ----------------------------------------------------------------------------------
  // (Runs after increments 3-4: it changes memberships, sites and access, which those sections rely on.)
  const byLabel = (l) => js_(`(() => { const e = document.querySelector(${JSON.stringify(`[aria-label="${l}"]`)}); if (e) e.click(); return !!e; })()`);
  const lastDialogButton = (t) => js_(`(() => { const b = [...document.querySelectorAll('[role="dialog"] button')].filter((x) => x.textContent.trim() === ${JSON.stringify(t)}).pop(); if (b) b.click(); return !!b; })()`);
  const dialogHas = (t) => `[...document.querySelectorAll('[role="dialog"]')].some((d) => d.innerText.includes(${JSON.stringify(t)}))`;
  const closeDialog = async () => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await until(`!document.querySelector('[role="dialog"]')`); };
  const row = (attr, v) => `document.querySelector('[${attr}="${v}"]')`;

  // Owner and Admin without project membership: administration, never project content.
  await as("owner@preview.test");
  await go(`${BASE}/app/admin/members`);
  check("admin: the Owner (no project membership) sees members, organization roles, status and open invitations",
    await until(`${has("owner@preview.test")} && ${has("reviewer@preview.test")} && !!${row("data-invitation", "invited@preview.test")} && ${has("조직 역할")}`));
  check("admin: the page states that organization roles grant no project, conversation or unblinded access", await js_(has("프로젝트 문서, 다른 구성원의 대화, 비눈가림 자료에 접근하는 권한이 아닙니다")));
  check("admin: nobody can change their own status", await js_(`${row("data-member", "owner@preview.test")}.innerText.includes("본인은 변경할 수 없음")`));
  check("admin: the sidebar opens the new administration screens (no legacy mark)",
    await js_(`["/app/admin/members", "/app/admin/usage", "/app/admin/audit", "/app/institutions"].every((h) => !!document.querySelector('nav a[href="' + h + '"]'))`));
  await shot("G01-members-owner");
  const ownerTeam = await apiGet(`projects/${P1}`);
  check("admin: the Owner is refused the project team and documents (not a member)", ownerTeam.status === 403 || ownerTeam.status === 404, String(ownerTeam.status));
  await go(`${BASE}/app/p/${P1}/team`);
  check("admin: opening a project's team page as the Owner shows the server's refusal, no team", await until(`${has("찾을 수 없거나 볼 권한이 없습니다.")} && !${has("cra@preview.test")}`));

  // Project creation with an explicitly chosen PM.
  await go(`${BASE}/app/admin/members`);
  await until(has("프로젝트 만들기"));
  await clickText("button", "프로젝트 만들기");
  await until(`!!document.querySelector("#pj-name")`);
  await typeInput("#pj-name", "SYN-303 Admin check (synthetic)");
  check("create project: no PM is preselected and 만들기 stays disabled until one is chosen",
    await js_(`${dialogHas("PM을 선택하세요")} && [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === "만들기").disabled`));
  await chooseOption('[aria-labelledby="pj-pm"]', "pm@preview.test");
  check("create project: the summary names the project, the PM and the conditions", await until(`${dialogHas("SYN-303 Admin check (synthetic)")} && ${dialogHas("조건")}`));
  await sleep(400); await shot("G02-create-project");
  await dialogButton("만들기");
  check("create project: created, and the creator is told they are not a member", await until(has("만든 사람은 이 프로젝트의 구성원이 아닙니다.")));
  const ownerWs = await apiGet("workspace");
  check("create project: the Owner's workspace still has no project (no implied access)", !ownerWs.body.projects.some((p) => p.name.includes("SYN-303")));

  // Invitations: Member preselected, refusal shown, revocation confirmed.
  await clickText("button", "구성원 초대");
  await until(`!!document.querySelector("#inv-email")`);
  check("invite: the least-privilege role (Member) is preselected", await js_(`document.querySelector('[aria-labelledby="inv-role"]').innerText.includes("Member")`));
  await typeInput("#inv-email", "not-an-email");
  await dialogButton("초대");
  check("invite: the server's refusal is shown in plain words", await until(dialogHas("이메일 주소가 올바르지 않습니다.")));
  await typeInput("#inv-email", "newhire@preview.test");
  await dialogButton("초대");
  check("invite: a new invitation is listed with its role and expiry", await until(`${has("newhire@preview.test에게 Member 초대를 보냈습니다")} && !!${row("data-invitation", "newhire@preview.test")}`));
  await byLabel("newhire@preview.test 초대 취소");
  check("invite: revocation asks for confirmation naming the invitation", await until(`${dialogHas("초대를 취소할까요?")} && ${dialogHas("newhire@preview.test")}`));
  await lastDialogButton("초대 취소");
  check("invite: the revoked invitation leaves the open list", await until(`!${row("data-invitation", "newhire@preview.test")}`));
  await collect();

  // Admin: cannot act on the Owner.
  await as("admin@preview.test");
  await go(`${BASE}/app/admin/members`);
  check("admin: an Admin is not offered changes to the Owner", await until(`${row("data-member", "owner@preview.test")}?.innerText.includes("Owner만 변경 가능")`));

  // Project team and sites as the PM (SYN-101).
  await as("pm@preview.test");
  await go(`${BASE}/app/p/${P1}/team`);
  check("team: the team lists project role and assigned sites separately", await until(`${row("data-team", "cra@preview.test")}?.innerText.includes("CRA") && ${row("data-team", "cra@preview.test")}.innerText.includes("01")`));
  check("team: a non-blinded project shows no unblinded column", await js_(`![...document.querySelectorAll("th")].some((t) => t.textContent.includes("비눈가림"))`));
  check("team: the sidebar's 팀·기관 opens the new screen", await js_(`!!document.querySelector('nav a[href="/app/p/${P1}/team"][aria-current="page"]')`));
  await clickText("button", "구성원 추가");
  await until(`!!document.querySelector('[aria-labelledby="add-user"]')`);
  check("team: adding a member has no preselected role", await js_(`${dialogHas("역할을 선택하세요")} && [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === "추가").disabled`));
  await chooseOption('[aria-labelledby="add-user"]', "admin@preview.test");
  await chooseOption('[aria-labelledby="add-role"]', "Viewer");
  await dialogButton("추가");
  check("team: the added member appears with the chosen role", await until(`${row("data-team", "admin@preview.test")}?.innerText.includes("Viewer")`));
  await byLabel("admin@preview.test 역할 변경");
  await until(dialogHas("새 역할"));
  check("team: changing a role starts with no new role chosen", await js_(`${dialogHas("역할을 선택하세요")} && [...document.querySelectorAll('[role="dialog"] button')].filter((b) => b.textContent.trim() === "역할 변경").pop().disabled`));
  await js_(`document.querySelector('[role="dialog"] [aria-labelledby^="role-"]').click()`); await until(`document.querySelectorAll('[role="option"]').length > 0`);
  await js_(`[...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes("Contributor")).click()`); await sleep(300);
  check("team: the role dialog names member, project and the change", await until(`${dialogHas("Viewer → Contributor")} && ${dialogHas("SYN-101 Phase II")}`));
  await sleep(400); await shot("G03-role-change");
  await lastDialogButton("역할 변경");
  check("team: the new role is shown", await until(`${row("data-team", "admin@preview.test")}?.innerText.includes("Contributor")`));
  await byLabel("admin@preview.test 프로젝트에서 제외");
  check("team: removal from the project is confirmed and says organization membership stays", await until(dialogHas("조직 구성원 자격은 그대로입니다")));
  await lastDialogButton("제외");
  check("team: the removed member leaves the team", await until(`!${row("data-team", "admin@preview.test")}`));
  // Refusal: the only PM cannot give up the PM role.
  await byLabel("pm@preview.test 역할 변경");
  await until(dialogHas("새 역할"));
  check("team: the dialog warns that the only PM cannot change role", await js_(dialogHas("유일한 PM입니다")));
  await js_(`document.querySelector('[role="dialog"] [aria-labelledby^="role-"]').click()`); await until(`document.querySelectorAll('[role="option"]').length > 0`);
  await js_(`[...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes("Lead CRA")).click()`); await sleep(300);
  await lastDialogButton("역할 변경");
  check("team: the server's refusal (one PM at least) is shown and the role is unchanged",
    await until(`${has("프로젝트에는 PM이 한 명 이상 있어야 합니다.")} && ${row("data-team", "pm@preview.test")}.innerText.includes("PM")`));
  // Sites: registration, assignment and unassignment.
  await clickText("button", "기관 추가");
  await until(`!!document.querySelector("#site-num")`);
  await chooseOption('[aria-labelledby="site-inst"]', "Synthetic Medical Center");
  await typeInput("#site-num", "03");
  await dialogButton("추가");
  check("sites: a new site is registered from the institution directory", await until(`!!${row("data-site", "03")} && ${row("data-site", "03")}.innerText.includes("Synthetic Medical Center")`));
  await byLabel("기관 03에 구성원 배정");
  await until(`!!document.querySelector('[role="dialog"] [aria-labelledby^="as-"]')`);
  await js_(`document.querySelector('[role="dialog"] [aria-labelledby^="as-"]').click()`); await until(`document.querySelectorAll('[role="option"]').length > 0`);
  await js_(`[...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes("reviewer@preview.test")).click()`); await sleep(300);
  await dialogButton("배정");
  check("sites: the assigned member is listed on the site and in the team's assigned sites",
    await until(`${row("data-site", "03")}.innerText.includes("reviewer@preview.test") && ${row("data-team", "reviewer@preview.test")}.innerText.includes("03")`));
  await js_(`[...document.querySelectorAll('[aria-label="reviewer@preview.test 기관 03 배정 해제"]')].find((b) => b.offsetParent).click()`);
  check("sites: unassignment is confirmed, naming member and site", await until(`${dialogHas("기관 배정을 해제할까요?")} && ${dialogHas("03 Synthetic Medical Center")}`));
  await lastDialogButton("해제");
  check("sites: the assignment is removed", await until(`!${row("data-site", "03")}.innerText.includes("reviewer@preview.test")`));
  await collect();

  // Blinded project: unblinded access by the delegated authority, never to oneself.
  await go(`${BASE}/app/p/${P2}/team`);
  check("blinding: unblinded access and unblinding authority are shown as separate marks",
    await until(`${row("data-team", "cra@preview.test")}?.innerText.includes("비눈가림 접근") && ${row("data-team", "pm@preview.test")}.innerText.includes("비눈가림 권한자")`));
  check("blinding: the authority is offered grant/revoke for others but not for themselves",
    await js_(`!!document.querySelector('[aria-label="reviewer@preview.test 비눈가림 접근 부여"]') && !!document.querySelector('[aria-label="cra@preview.test 비눈가림 접근 해제"]') && !document.querySelector('[aria-label^="pm@preview.test 비눈가림"]')`));
  await byLabel("reviewer@preview.test 비눈가림 접근 부여");
  check("blinding: granting is confirmed with member, project and change", await until(`${dialogHas("비눈가림 접근 없음 → 있음")} && ${dialogHas("reviewer@preview.test")}`));
  await sleep(400); await shot("G04-unblinded-grant");
  await lastDialogButton("부여");
  check("blinding: the grant is recorded", await until(`${row("data-team", "reviewer@preview.test")}?.innerText.includes("비눈가림 접근")`));
  await byLabel("reviewer@preview.test 비눈가림 접근 해제");
  check("blinding: revocation warns that affected conversations lock and do not reopen", await until(dialogHas("다시 부여해도 열리지 않습니다")));
  await lastDialogButton("해제");
  check("blinding: the revocation is recorded", await until(`!${row("data-team", "reviewer@preview.test")}?.innerText.includes("비눈가림 접근")`));
  await shot("G05-team-blinded-pm");
  await collect();

  // Role-dependent actions: the CRA sees the team, no management.
  await as("cra@preview.test");
  await go(`${BASE}/app/p/${P2}/team`);
  check("roles: a CRA sees the team and own access but no team, site or blinding actions",
    await until(`${has("이 프로젝트에서 내 권한")} && ${has("있음 (권한자가 부여)")}`) &&
    (await js_(`![...document.querySelectorAll("button")].some((b) => ["구성원 추가", "역할 변경", "기관 추가", "구성원 배정", "비눈가림 부여", "비눈가림 해제"].includes(b.textContent.trim()))`)));
  await go(`${BASE}/app/admin/members`);
  check("roles: a Member opening administration gets an explanation, not the member list",
    await until(has("이 화면을 볼 권한이 없습니다.")) && !(await js_(`!!document.querySelector('[data-member]')`)));
  check("roles: a Member's sidebar has no administration entries", await js_(`!document.querySelector('nav a[href="/app/admin/members"]')`));
  await go(`${BASE}/app/institutions`);
  check("institutions: the public directory is listed", await until(`${has("Synthetic University Hospital")} && ${has("Synthetic Medical Center")}`));
  await collect();

  // Organization removal and restoration (Admin): refusals, then removal and restoration of organization membership only.
  await as("admin@preview.test");
  await go(`${BASE}/app/admin/members`);
  await until(`!!${row("data-member", "pm@preview.test")}`);
  await byLabel("pm@preview.test 조직에서 제외");
  check("removal: the confirmation names the member and states the consequences", await until(`${dialogHas("pm@preview.test")} && ${dialogHas("모든 프로젝트 역할과 기관 배정이 끝나고")}`));
  await sleep(400); await shot("G06-remove-member");
  await lastDialogButton("제외");
  check("removal: the server's refusal (the only PM of projects) is shown with the projects", await until(has("다른 PM을 먼저 지정하세요")));
  check("removal: the refused member stays active", await js_(`${row("data-member", "pm@preview.test")}.innerText.includes("활성")`));
  await byLabel("reviewer@preview.test 조직에서 제외");
  await until(dialogHas("reviewer@preview.test"));
  await lastDialogButton("제외");
  check("removal: the removed member leaves the active list", await until(`!${row("data-member", "reviewer@preview.test")}`));
  await chooseOption('[aria-label="상태"]', "제외됨");
  check("removal: the 제외됨 filter shows the member with 복원", await until(`!!document.querySelector('[aria-label="reviewer@preview.test 복원"]')`));
  await byLabel("reviewer@preview.test 복원");
  check("restoration: the confirmation says project roles, sites and unblinded access do not return", await until(dialogHas("이전의 프로젝트 역할, 기관 배정, 비눈가림 접근은 돌아오지 않으며")));
  await lastDialogButton("복원");
  check("restoration: the member is active again", await until(`!document.querySelector('[aria-label="reviewer@preview.test 복원"]')`));
  await as("pm@preview.test");
  const afterRestore = await apiGet(`projects/${P1}`);
  check("restoration: the restored member has no project role (as recorded by the server)", afterRestore.status === 200 && !afterRestore.body.team.some((t) => t.email === "reviewer@preview.test"));
  await collect();

  // Usage and audit (Admin).
  await as("admin@preview.test");
  await go(`${BASE}/app/admin/usage`);
  check("usage: estimates are labelled as not provider billing, with settled, reserved and unknown kept apart",
    await until(`${has("Cloudflare나 모델 제공자의 청구서가 아닙니다")} && ${has("확정 비용 (알려진 금액)")} && ${has("진행 중 · 예약 (비용 아님)")} && ${has("비용 미확인")}`));
  check("usage: a project the Admin cannot read is shown by identifier, not by a name", await js_(`document.querySelector('[data-usage-row="0"]').innerText.includes("프로젝트 p-")`));
  await js_(`(() => { const real = window.fetch; window.fetch = async (u, o) => String(u).endsWith("/usage") ? new Response(JSON.stringify({ rows: [
    { project_id: "p-x", user_id: "u-x", role: "writer", runs: 3, executed: 3, active: 0, reservedUsd: 0, settledUsd: 0, unknownSpendRuns: 2, reconciledRuns: 0 }],
    complete: false, unavailableConversations: ["c-1"], note: "n" }), { headers: { "content-type": "application/json" } }) : real(u, o); return true; })()`);
  await clickText("button", "다시 계산");
  check("usage: unknown spend is never shown as $0, and an incomplete report says so",
    await until(`${has("알 수 없음")} && ${has("비용 미확인 2건")} && ${has("합계가 불완전합니다")}`) && !(await js_(`document.querySelector('[data-usage-row="0"]').innerText.includes("$0.0000")`)));
  await go(`${BASE}/app/admin/audit`);
  check("audit: events show wording, the recorded action code, actor and time",
    await until(`!!document.querySelector('[data-audit="project.create"]') && ${has("프로젝트 생성")} && ${has("org.member_status")} && ${has("owner@preview.test")}`));
  // The relevant events must exist first (an empty set would pass every()): the server's own audit answer to this Admin holds document
  // registrations in a project the Admin is not a member of, each with its target withheld (null); the page shows exactly those, each as —.
  const auditApi = await apiGet("audit");
  const registered = (auditApi.body?.events ?? []).filter((e) => e.action === "document.register");
  check("audit: targets the Admin may not see are withheld (—), not invented (the events exist and are each shown withheld)",
    registered.length > 0 && registered.every((e) => e.target === null) &&
    await until(`document.querySelectorAll('[data-audit="document.register"]').length === ${registered.length}`) &&
    await js_(`[...document.querySelectorAll('[data-audit="document.register"]')].every((r) => r.innerText.includes("대상 —"))`), `${registered.length} registration events`);
  check("audit: no edit or delete action is offered", await js_(`![...document.querySelectorAll("main button")].some((b) => /삭제|수정|편집/.test(b.textContent))`));
  await shot("G07-audit");
  await collect();

  // Responsive administration and team.
  await viewport(390, 844, true);
  await go(`${BASE}/app/admin/members`);
  check("mobile: members fold to compact rows without horizontal overflow", await until(`!!${row("data-member", "pm@preview.test")}`) && (await js_(`document.documentElement.scrollWidth <= innerWidth`)));
  await shot("G08-mobile-members");
  await as("pm@preview.test");
  await go(`${BASE}/app/p/${P1}/team`);
  check("mobile: the team and sites fold without horizontal overflow", await until(`!!${row("data-site", "01")}`) && (await js_(`document.documentElement.scrollWidth <= innerWidth`)));
  await shot("G09-mobile-team");
  await viewport(1280, 860);
  await collect();

  // ---- Stage D corrections (SD-01 to SD-05) and the generated blinded-draft verification (SD-V01) -----------------------------------
  {
    const asD = (email) => go(BASE + "/preview/as/" + encodeURIComponent(email), 1000);
    await asD("cra@preview.test");
    const ORG = await js_(`(async () => (await (await fetch("/api/app/me")).json()).organizations[0].id)()`);
    // Another person's action, outside this browser (its in-memory cache does not see it): the PM changes access through the Product API.
    const actAs = async (email, method, path, body) => {
      const r = await fetch(`${BASE}/api/app/orgs/${ORG}/${path}`, { method, headers: { cookie: "mira-preview=" + encodeURIComponent(email), "x-mira-app": "1",
        ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, body: await r.json().catch(() => null) };
    };
    const userId = async (projectId, email) => (await actAs("pm@preview.test", "GET", `projects/${projectId}`)).body.team.find((t) => t.email === email)?.user_id;
    // Installed before the page's own scripts on the next loads (removed afterwards): delays chosen API responses in the page.
    const delayOnLoad = async (pattern, ms) => (await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const real = window.fetch;
      window.fetch = async (u, o) => { const r = await real(u, o); if (${pattern}.test(String(u))) await new Promise((x) => setTimeout(x, ${ms})); return r; }; })();` })).result.identifier;
    const delayNow = (pattern, ms) => js_(`(() => { const real = window.__realFetch ?? window.fetch; window.__realFetch = real;
      window.fetch = async (u, o) => { const r = await real(u, o); if (${pattern}.test(String(u))) await new Promise((x) => setTimeout(x, ${ms})); return r; }; return true; })()`);
    const undelay = () => js_(`(() => { if (window.__realFetch) window.fetch = window.__realFetch; delete window.__realFetch; return true; })()`);
    // Records, on every DOM change, whether a condition that must never be visible was visible (React commits are seen as they happen).
    const watch = (cond) => js_(`(() => { window.__seen = 0; const f = () => { if (${cond}) window.__seen++; }; f();
      window.__watch?.disconnect(); window.__watch = new MutationObserver(f); window.__watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true }); return true; })()`);
    const seen = async () => { const n = await js_(`window.__seen`); await js_(`window.__watch?.disconnect(), true`); return n; };
    const spaGo = (path) => js_(`(history.pushState({}, "", ${JSON.stringify(path)}), dispatchEvent(new PopStateEvent("popstate")), true)`);

    // SD-02: consent belongs to the exact proposal and contract shown. The displayed contract changes (new digest, new reservation) while
    // both confirmations are ticked: from the first render that shows it, both are unticked and the start is unavailable.
    const paid = conv("유료 실행");
    const paidId = paid.split("/").pop();
    await go(paid);
    await until(has("비용 발생 동의"));
    await tickByText("이 문서 작성 실행을 승인합니다"); await tickByText("비용 발생 동의");
    check("SD-02: both confirmations enable the start for the shown contract", await until(`!!document.querySelector('[data-consent-identity]') && !document.querySelector('[data-consent-identity]').disabled`));
    const identity0 = await js_(`document.querySelector('[data-consent-identity]').dataset.consentIdentity`);
    const changed = "e".repeat(64);
    const showChanged = () => js_(`(() => { const real = window.__realFetch ?? window.fetch; window.__realFetch = real; window.fetch = async (u, o) => { const r = await real(u, o);
      if (!(!o?.method || o.method === "GET") || !String(u).endsWith("/conversations/${paidId}")) return r;
      const v = await r.json(); for (const p of v.proposals ?? []) if (p.execution?.contract) { p.execution.contract.reservationUsd = 1.75; p.execution.sha256 = "${changed}"; }
      return new Response(JSON.stringify(v), { status: r.status, headers: { "content-type": "application/json" } }); }; return true; })()`);
    const refresh = () => js_(`(window.dispatchEvent(new Event("visibilitychange")), true)`);
    await showChanged();
    await watch(`(() => { const b = document.querySelector('[data-consent-identity]'); if (!b || b.dataset.consentIdentity === ${JSON.stringify(identity0)}) return false;
      return !b.disabled || [...document.querySelectorAll('[role="checkbox"]')].some((c) => c.getAttribute("aria-checked") === "true"); })()`);
    await js_(`(window.dispatchEvent(new Event("visibilitychange")), true)`); // the page's own refresh on returning to the tab (TanStack's focus listener)
    const switched = await until(`document.querySelector('[data-consent-identity]')?.dataset.consentIdentity.includes("${changed}") && ${has("$1.75")}`);
    check("SD-02: after a real change of the displayed contract, no render shows a confirmation or an enabled start for it", switched && (await seen()) === 0);
    check("SD-02: both confirmations are cleared and the start is unavailable", await js_(`document.querySelector('[data-consent-identity]').disabled &&
      ![...document.querySelectorAll('[role="checkbox"]')].some((c) => c.getAttribute("aria-checked") === "true")`));
    await shot("SD02-consent-cleared-on-change");
    // Closure (A → B → A): the original contract is shown again; the confirmation given for it earlier does not come back.
    await undelay(); await refresh();
    const backToA = await until(`document.querySelector('[data-consent-identity]')?.dataset.consentIdentity === ${JSON.stringify(identity0)}`);
    check("SD-02: A → B → A: the earlier confirmation for A is not restored; the start stays unavailable", backToA && (await js_(`document.querySelector('[data-consent-identity]').disabled &&
      ![...document.querySelectorAll('[role="checkbox"]')].some((c) => c.getAttribute("aria-checked") === "true")`)));
    await showChanged(); await refresh();
    await until(`document.querySelector('[data-consent-identity]')?.dataset.consentIdentity.includes("${changed}")`);
    await tickByText("이 문서 작성 실행을 승인합니다"); await tickByText("비용 발생 동의");
    await until(`!document.querySelector('[data-consent-identity]').disabled`);
    await clickText("button", "작성 실행");
    const sent = () => JSON.parse(requests.filter((r) => r.method === "POST" && r.url.includes(`/conversations/${paidId}/production/`)).at(-1)?.body ?? "{}");
    check("SD-02: a new confirmation sends exactly the digest now shown; the server refuses the changed contract (409)",
      await until(has("실행 조건이 바뀌었습니다")) && sent().contractSha256 === changed && sent().confirmPaid === true);
    check("SD-02: a refused start keeps no confirmation", await until(`document.querySelector('[data-consent-identity]').disabled &&
      ![...document.querySelectorAll('[role="checkbox"]')].some((c) => c.getAttribute("aria-checked") === "true")`) && (await js_(has("바뀐 조건을 확인한 뒤 다시 승인하세요"))));
    await undelay();
    await collect();

    // SD-03: a SYN-101 conversation addressed under SYN-202 (the CRA can read both projects): never rendered under SYN-202; the canonical
    // address of the same conversation replaces it.
    const v2 = conv("Visit 2 follow-up letter");
    const v2Id = v2.split("/").pop();
    await go(`${BASE}/app/p/${P2}/conversations`);
    await until(`!!document.getElementById("composer")`);
    await watch(`location.pathname.includes(${JSON.stringify(P2)}) && (document.querySelector("main h1")?.textContent.includes("Visit 2 follow-up letter") || !!document.querySelector('[aria-label^="문서 작성 제안"]'))`);
    await spaGo(`/app/p/${P2}/conversations/${v2Id}`);
    const canonical = await until(`location.pathname === "/app/p/${P1}/conversations/${v2Id}" && document.querySelector("main h1")?.textContent.includes("Visit 2 follow-up letter")
      && document.querySelector('nav[aria-label="현재 위치"]').innerText.includes("SYN-101")`);
    check("SD-03: a conversation under another project's address is not rendered there; its canonical address opens", canonical && (await seen()) === 0);
    await go(`${BASE}/app/p/${P2}/conversations/${v2Id}`);
    check("SD-03: the same on a direct load", await until(`location.pathname === "/app/p/${P1}/conversations/${v2Id}"`) && !(await js_(`document.querySelector('nav[aria-label="현재 위치"]').innerText.includes("SYN-202")`)));
    await collect();

    // SD-04: a CRA changed to Reviewer/QA (no execution.approve) keeps reading the proposal but gets no start or cancel control.
    const craP1 = await userId(P1, "cra@preview.test");
    check("SD-04: the PM changes the CRA's role to Reviewer/QA", (await actAs("pm@preview.test", "POST", `projects/${P1}/members`, { userId: craP1, role: "reviewer" })).status === 200);
    await go(paid);
    check("SD-04: the proposal and its conditions stay readable, with the reason no start is offered",
      await until(`${has("작성 지시")} && ${has("비용 한도")} && document.querySelector('[data-execution-not-permitted]')?.dataset.executionNotPermitted === "denied"`));
    check("SD-04: no approval, consent or start control", await js_(`!document.querySelector('[data-consent-identity]') && !document.querySelector('[role="checkbox"]') && ![...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "작성 실행")`));
    await shot("SD04-reviewer-no-execution");
    await go(conv("작성 실행 중"));
    check("SD-04: a running execution offers no cancellation without execution.approve", await until(has("작성 중")) && !(await js_(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "실행 취소")`)));
    check("SD-04: the PM restores the CRA role", (await actAs("pm@preview.test", "POST", `projects/${P1}/members`, { userId: craP1, role: "cra" })).status === 200);
    await go(conv("작성 실행 중"));
    check("SD-04: with execution.approve again, the cancel control returns", await until(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "실행 취소")`));
    await collect();

    // SD-05: one eligible project, the workspace answer delayed: Home uses that project once it arrives.
    await asD("cra2@preview.test");
    const slow = await delayOnLoad("/\\/workspace$/", 1500);
    await go(`${BASE}/app/`, 300);
    await until(`!!document.getElementById("composer")`, 8000);
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: slow });
    await type("#composer", "SYN-202 기관 02 방문 준비");
    check("SD-05: with one eligible project arriving late, Home sends in that project (no project prompt)",
      await until(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith("보내기")); return !!b && !b.disabled; })()`) &&
      !(await js_(has("보내려면 프로젝트를 선택하세요"))) && (await js_(has("프로젝트: [시뮬레이션] SYN-202"))));
    await shot("SD05-home-sole-project");
    await collect();
    // SD-05 closure: starting documents chosen in one project are dropped when the effective project changes; they are never sent under another.
    await asD("cra@preview.test");
    await go(`${BASE}/app/conversations/new`);
    await until(`!!document.getElementById("composer")`);
    await chooseOption('[aria-labelledby="project-label"]', "SYN-101");
    await clickText("button", "자료 연결");
    await until(`!!document.querySelector('[role="dialog"]') && document.querySelector('[role="dialog"]').innerText.includes("SOP-MON-01")`);
    await js_(`[...document.querySelectorAll('[role="dialog"] label')].find((l) => l.textContent.includes("SOP-MON-01")).querySelector('[role="checkbox"]').click()`);
    await clickText('[role="dialog"] button', "1개 연결");
    const attached = await until(`!document.querySelector('[role="dialog"]') && !!document.querySelector('[aria-label="SOP-MON-01 연결 취소"], [aria-label^="SOP-MON-01"][aria-label$="연결 취소"]')`);
    await chooseOption('[aria-labelledby="project-label"]', "SYN-202");
    check("SD-05: a starting document chosen in SYN-101 is dropped when the project becomes SYN-202",
      attached && await until(`!document.querySelector('[aria-label$="연결 취소"]')`));
    await type("#composer", "SYN-202 첨부 확인");
    await clickText("button", "보내기");
    await until(`/\/p\/[^/]+\/conversations\/c-/.test(location.pathname)`, 8000);
    const lastCreate = requests.filter((r) => r.method === "POST" && /\/projects\/[^/]+\/conversations$/.test(r.url)).at(-1);
    check("SD-05: the conversation is created in SYN-202 with no version from SYN-101", !!lastCreate && lastCreate.url.includes(`/projects/${P2}/`) &&
      (JSON.parse(lastCreate.body ?? "{}").versionIds ?? []).length === 0);
    await collect();

    // ---- SD-V01: one GENERATED draft from an unblinded-only site 01 source (fixture 8), private, then shared, then one formal review ----
    const marker = "UNBLINDED-ARM-A-2001", draftTitle = "site-01-dispensing-summary.docx";
    await asD("cra@preview.test");
    const authorList = (await apiGet(`projects/${P2}/documents`)).body.documents;
    const gd = authorList.find((d) => d.version.name === draftTitle);
    const gv = gd?.version.id;
    const gUrl = `${BASE}/app/p/${P2}/d/${gv}`;
    check("SD-V01: the generated draft inherits its source's blinding and site (author's list: private, unblinded only)", gd?.kind === "draft" && gd.blinded === true && gd.scope === "user" && !!gd.site_id);
    await go(`${BASE}/app/p/${P2}/documents`);
    check("SD-V01 author: the private draft is listed with its exact version link, marked private and unblinded only",
      await until(`!!document.querySelector('[data-document="${gd.id}"]') && document.querySelector('[data-document="${gd.id}"]').innerText.includes("비눈가림 전용")
        && !!document.querySelector('[data-document="${gd.id}"] a[href="/app/p/${P2}/d/${gv}"]')`));
    // OWN-01: this draft carries its run's LibreOffice rendering when LibreOffice is installed locally (fixture 8); it is the first view.
    const renderedRes = await js_(`(async () => { const r = await fetch("/api/app/orgs/${ORG}/versions/${gv}/preview", { headers: { "x-mira-app": "1" } });
      const b = new Uint8Array(await r.arrayBuffer()); return { status: r.status, type: r.headers.get("content-type"), sha: r.headers.get("x-mira-sha256"), pdf: String.fromCharCode(...b.slice(0, 4)) }; })()`);
    const hasRendering = renderedRes.status === 200;
    const showTextView = async () => { await clickText('[aria-label="본문 보기 방식"] button', "추출된 텍스트"); return until(has(marker)); };
    await go(gUrl);
    check("SD-V01 author: exact version and project breadcrumb", await until(`location.pathname.endsWith("/d/${gv}") && document.querySelector('nav[aria-label="현재 위치"]')?.innerText.includes("SYN-202") && !document.querySelector("[data-access-check]")`));
    if (hasRendering) {
      check("OWN-01: the rendered view of this exact version is the first view (PDF bound to the version's SHA-256)", renderedRes.type === "application/pdf" && renderedRes.pdf === "%PDF" && renderedRes.sha === gd.version.sha256 &&
        await until(`!!document.querySelector('[data-rendered-preview] iframe[src^="blob:"]') && document.querySelector('[aria-label="본문 보기 방식"] button[aria-pressed="true"]').textContent === "문서 보기"`, 10000));
      check("OWN-01: it says it is a LibreOffice rendering that may differ from Word, and that the DOCX is the original", await js_(`document.querySelector('[data-rendered-preview] figcaption').innerText.includes("LibreOffice") && document.querySelector('[data-rendered-preview] figcaption').innerText.includes("원본 문서는 DOCX")`));
      await sleep(1200); await shot("OWN01-rendered-preview");
    } else console.log("INFO  OWN-01: no local LibreOffice; the generated draft has no rendering and the page shows the extracted text (rendering checks not run)");
    check("SD-V01 author: the extracted text is the second view", await showTextView());
    await shot("SDV01-author-text");
    check("SD-V01 author: export is offered (draft.export) and serves this exact version", await js_(`[...document.querySelectorAll("a")].some((a) => a.textContent.includes("DOCX 내보내기"))`) &&
      (await apiGet(`versions/${gv}/export`)).sha === gd.version.sha256);
    // Negative readers while private.
    for (const email of ["pm@preview.test", "cra2@preview.test", "qa@preview.test"]) {
      const r = await Promise.all(["meta", "review-text", "preview", "export"].map((b) => actAs(email, "GET", `versions/${gv}/${b}`)));
      check(`SD-V01 private: ${email} is refused metadata, text, rendering and export`, r.every((x) => x.status === 404 || x.status === 403) && !JSON.stringify(r).includes(marker), r.map((x) => x.status).join("/"));
    }
    // Share (within the source's scope: site 01, unblinded only) and request one formal review, through the page.
    await until(has("프로젝트에 공유"));
    await clickText("button", "프로젝트에 공유");
    await until(`!!document.querySelector('[role="dialog"]')`);
    await dialogButton("공유");
    check("SD-V01 author: sharing keeps it to site 01 (기관 공유), still unblinded only", await until(`${has("기관 공유")} && ${has("비눈가림 전용")}`));
    await until(`!!document.getElementById("review-scope")`);
    await type("#review-scope", "SD-V01 검토 요청 (합성)");
    await clickText("button", "공식 검토 요청");
    check("SD-V01 author: one formal review is requested for this version", await until(has("공식 검토 대기")));
    await shot("SDV01-author-shared-requested");
    await collect();

    // The eligible reviewer (Reviewer/QA, unblinded, not site-limited).
    await asD("qa@preview.test");
    await go(`${BASE}/app/reviews`);
    check("SD-V01 reviewer: the request is in the review queue with its exact version link", await until(`!!document.querySelector('main a[href="/app/p/${P2}/d/${gv}"]')`));
    await go(`${BASE}/app/p/${P2}/overview`);
    check("SD-V01 reviewer: Project Overview lists the open review", await until(`!!document.querySelector('#ov-reviews') && !!document.querySelector('main a[href="/app/p/${P2}/d/${gv}"]')`));
    await go(gUrl);
    if (hasRendering) check("OWN-01 reviewer: the rendered view is shown to a reader with draft.review (no draft.export)", await until(`!!document.querySelector('[data-rendered-preview] iframe[src^="blob:"]')`, 10000));
    check("SD-V01 reviewer: exact version, breadcrumb and extracted text; decision controls; no export", await until(has("이 버전 승인")) && await showTextView() &&
      (await js_(`document.querySelector('nav[aria-label="현재 위치"]').innerText.includes("SYN-202") && ![...document.querySelectorAll("a")].some((a) => a.textContent.includes("DOCX 내보내기"))`)) &&
      [403, 404].includes((await apiGet(`versions/${gv}/export`)).status));
    await shot("SDV01-reviewer");
    if (hasRendering) {
      // Viewing is not export: the reviewer reads the rendering (audited as the review view) and is still refused the editable DOCX.
      const exp = await apiGet(`versions/${gv}/export`);
      check("OWN-01: the rendered view does not grant export (the reviewer is refused the DOCX)", [403, 404].includes(exp.status) && !exp.sha);
    }
    await collect();

    // Readers outside the restrictions: the blinded PM and the CRA assigned to site 02 only.
    for (const email of ["pm@preview.test", "cra2@preview.test"]) {
      await asD(email);
      const own = (await apiGet(`projects/${P2}/documents`)).body.documents;
      const noLeak = async () => !(await js_(`document.body.innerText.includes(${JSON.stringify(draftTitle)}) || document.body.innerText.includes(${JSON.stringify(marker)}) || !!document.querySelector('a[href*="${gv}"]') || !!document.querySelector("[data-rendered-preview]")`));
      check(`SD-V01 ${email}: not in the server's document list for them`, !own.some((d) => d.version.id === gv));
      await go(`${BASE}/app/p/${P2}/documents`);
      check(`SD-V01 ${email}: Project Documents shows no title`, await until(has("Protocol synopsis (synthetic)")) && await noLeak());
      await go(`${BASE}/app/p/${P2}/overview`);
      const drafts = own.filter((d) => d.kind === "draft").length;
      check(`SD-V01 ${email}: Overview — no title, attention item or review entry; the draft count is their own (${drafts})`,
        await until(`!!document.querySelector('#ov-reviews') && ${has("초안 " + drafts + "건")}`) && await noLeak());
      await go(`${BASE}/app/`);
      check(`SD-V01 ${email}: My Workspace shows nothing of it`, await until(`!!document.querySelector("#home-actions") || ${has("참여 중인 임상 프로젝트가 없습니다")}`, 8000) && await noLeak());
      await go(`${BASE}/app/reviews`); await sleep(500);
      const q1 = await noLeak();
      await go(`${BASE}/app/p/${P2}/reviews`); await sleep(500);
      check(`SD-V01 ${email}: review queues show no entry`, q1 && await noLeak());
      await go(gUrl);
      check(`SD-V01 ${email}: direct navigation shows no title or text`, await until(`${has("찾을 수 없거나 볼 권한이 없습니다")} || ${has("문서를 찾을 수 없습니다")}`) && await noLeak());
      const r = await Promise.all(["meta", "review-text", "preview", "export"].map((b) => apiGet(`versions/${gv}/${b}`)));
      check(`SD-V01 ${email}: direct metadata, text, rendering and export requests are refused`, r.every((x) => x.status === 404 || x.status === 403) && !JSON.stringify(r).includes(marker), r.map((x) => x.status).join("/"));
      await collect();
    }

    // SD-01 with SD-V01: the reviewer's warm browser; access revoked elsewhere; Back with the access check delayed. Nothing protected appears.
    const qaId = await userId(P2, "qa@preview.test");
    const warmRevoke = async (label, revoke, restore) => {
      await asD("qa@preview.test");
      await go(gUrl);
      if (hasRendering) await until(`!!document.querySelector('[data-rendered-preview] iframe[src^="blob:"]')`, 10000);
      await showTextView(); // both views now cached in this browser
      const contentReads = () => requests.filter((r) => r.url.includes(`/versions/${gv}/review-text`) || r.url.includes(`/versions/${gv}/preview`)).length;
      const textReads = contentReads();
      await js_(`[...document.querySelectorAll('nav[aria-label="현재 위치"] a')].find((a) => a.getAttribute("href").endsWith("/documents")).click()`);
      await until(`location.pathname.endsWith("/documents") && ${has("Protocol synopsis (synthetic)")}`);
      check(`SD-01 (${label}): access is revoked outside this browser`, (await revoke()).status === 200);
      await delayNow("/\\/versions\\/[^/]+\\/meta$/", 2500);
      await watch(`document.body.innerText.includes(${JSON.stringify(marker)}) || !!document.querySelector('article[aria-label^="초안 본문"]') || !!document.querySelector("[data-rendered-preview]") || document.body.innerText.includes("DOCX 내보내기") || document.body.innerText.includes("이 버전 승인")`);
      await js_(`(history.back(), true)`);
      const checking = await until(`location.pathname.endsWith("/d/${gv}") && !!document.querySelector("[data-access-check]")`, 2000);
      const focusOk = await js_(`!document.activeElement || !document.activeElement.closest('article, aside[aria-label="검토 패널"]')`);
      const denied = await until(`${has("찾을 수 없거나 볼 권한이 없습니다")} || ${has("문서를 찾을 수 없습니다")}`, 8000);
      check(`SD-01 (${label}): on Back, only the access check is shown while it is pending (no body, title, export or decision), focus outside protected content`, checking && focusOk);
      check(`SD-01 (${label}): the denial arrives and nothing protected was rendered at any point`, denied && (await seen()) === 0);
      await undelay();
      await js_(`(history.forward(), true)`); await sleep(400); await watch(`document.body.innerText.includes(${JSON.stringify(marker)}) || !!document.querySelector("[data-rendered-preview]")`);
      await js_(`(history.back(), true)`); await sleep(1500);
      check(`SD-01 (${label}): the cached text and rendering were discarded (Back again shows nothing; no new content read was made)`, (await seen()) === 0 && contentReads() === textReads);
      await go(gUrl);
      check(`SD-01 (${label}): direct navigation is refused`, await until(`${has("찾을 수 없거나 볼 권한이 없습니다")} || ${has("문서를 찾을 수 없습니다")}`) && !(await js_(`${has(marker)} || !!document.querySelector("[data-rendered-preview]")`)));
      await shot(`SD01-${label}-denied`);
      if (restore) check(`SD-01 (${label}): access restored for the next scenario`, (await restore()).status === 200);
      await collect();
    };
    await warmRevoke("unblinded access withdrawn", () => actAs("pm@preview.test", "POST", `projects/${P2}/unblinded`, { userId: qaId, on: false }),
      () => actAs("pm@preview.test", "POST", `projects/${P2}/unblinded`, { userId: qaId, on: true }));
    // The independent review's original condition: the reader's project membership removed.
    await warmRevoke("project membership removed", () => actAs("pm@preview.test", "POST", `projects/${P2}/members`, { userId: qaId, role: null }));

    // bfcache: the page is served no-store; if a browser restores it anyway, it is hidden when left and loaded again on return (main.tsx).
    await go(`${BASE}/app/conversations`);
    check("SD-01: a page left for the back/forward cache is hidden", await js_(`(window.__beforeReload = 1, dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })),
      document.documentElement.classList.contains("mira-suspended") && getComputedStyle(document.body).visibility === "hidden")`));
    await js_(`(dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })), true)`);
    await sleep(1500);
    check("SD-01: a page restored from the back/forward cache is loaded again (fresh checks), not shown as left",
      await until(`window.__beforeReload === undefined && !document.documentElement.classList.contains("mira-suspended") && !!document.querySelector("main h1")`));
    await asD("cra@preview.test");
  }

  // ---- Increment 7: welcome gate (invitations); last, because it consumes and revokes the invited user's invitations ---------------
  {
    const asU = (email) => go(BASE + "/preview/as/" + encodeURIComponent(email), 1000);
    await asU("new@preview.test");
    await go(`${BASE}/app/`);
    check("welcome (no invitation): full page without the application sidebar, the signed-in account and the next steps",
      await until(`${has("아직 받은 초대가 없습니다")} && document.querySelector('[data-account]')?.textContent === "new@preview.test" && !document.querySelector('nav[aria-label="주 탐색"]')`));
    check("welcome: 다른 계정으로 로그인 uses the Access logout", await js_(`[...document.querySelectorAll("a")].some((a) => a.textContent.includes("다른 계정으로 로그인") && a.getAttribute("href") === "/cdn-cgi/access/logout")`));
    const meBefore = requests.filter((r) => r.url.endsWith("/api/app/me")).length;
    await clickText("button", "새로 고침");
    check("welcome: 새로 고침 checks again for invitations", await until(`${has("아직 받은 초대가 없습니다")}`) && requests.filter((r) => r.url.endsWith("/api/app/me")).length > meBefore);
    await shot("H04-welcome-no-invitation");

    await asU("invited@preview.test");
    await go(`${BASE}/app/p/x/overview`);
    check("welcome (invited): one card per open invitation with organization, role, role explanation and validity",
      await until(`document.querySelectorAll('[data-invitation-card]').length === 2 && ${has("Second CRO (preview)")} && ${has("조직 역할 Owner")} && ${has("조직 역할 Member")} && ${has("까지 유효")}`));
    check("welcome: organization membership is not presented as project access", await js_(`${has("조직에 참여해도 프로젝트 문서나 대화에 바로 접근하지는 않습니다")} && ${has("프로젝트 문서와 대화는 프로젝트 구성원으로 추가되어야 볼 수 있습니다")}`));
    await shot("H05-welcome-invited");
    await viewport(390, 844, true);
    check("mobile: the welcome gate has no horizontal overflow", await until(`document.querySelectorAll('[data-invitation-card]').length === 2`) && (await js_(`document.documentElement.scrollWidth <= innerWidth`)));
    await shot("H06-mobile-welcome");
    await viewport(1280, 860);
    // A refused acceptance: the Member invitation is revoked by the Owner (real routes) after the page showed it.
    const revoked = await js_(`(async () => {
      await fetch("/preview/as/owner%40preview.test", { credentials: "same-origin" });
      const me = await (await fetch("/api/app/me")).json(); const o = me.organizations[0].id; const H = { "x-mira-app": "1" };
      const m = await (await fetch("/api/app/orgs/" + o + "/members", { headers: H })).json();
      const inv = m.invitations.find((i) => i.email === "invited@preview.test");
      const r = await fetch("/api/app/orgs/" + o + "/members/" + inv.id + "/revoke", { method: "POST", headers: H });
      await fetch("/preview/as/invited%40preview.test", { credentials: "same-origin" });
      const back = await (await fetch("/api/app/me")).json();
      return r.ok && back.email === "invited@preview.test"; })()`);
    check("(setup) the Owner revoked the Member invitation while the page still showed it", revoked === true);
    await js_(`document.querySelector('[aria-label="Synthetic CRO (preview) 초대 수락"]').click()`);
    check("welcome: a refused acceptance says why, offers 다시 시도 and shows no success",
      await until(`!!document.querySelector('[data-accept-error]') && document.querySelector('[aria-label="Synthetic CRO (preview) 초대 수락"]').textContent.includes("다시 시도")`) &&
      !(await js_(has("수락 완료"))) && !(await js_(`!!document.querySelector('nav[aria-label="주 탐색"]')`)));
    await shot("H07-welcome-refused");
    await js_(`document.querySelector('[aria-label="Second CRO (preview) 초대 수락"]').click()`);
    check("welcome: acceptance shows its progress and success", await until(has("수락 완료"), 4000));
    check("welcome: after acceptance the accepted organization's workspace opens at the start page",
      await until(`location.pathname === "/app/" && !!document.querySelector('nav[aria-label="주 탐색"]') && document.body.innerText.includes("Second CRO (preview)")`, 10000));
    check("welcome: the new Owner gets administration, not clinical project access",
      await until(has("조직 관리 권한은 임상 프로젝트 자료를 볼 수 있는 권한이 아닙니다.")) && !(await js_(`!!document.querySelector('nav a[href*="/app/p/"]')`)));
    await shot("H08-after-acceptance");
    await collect();
  }

  // Components under the strict CSP (Stage A page kept as a regression check).
  await go(BASE + "/app/foundation");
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

  // G3/G4: claim-level citations (the citation fixture: real evidence records and excerpt route, simulated turns and excerpt reader).
  await viewport(1280, 1000);
  await go(BASE + "/preview/as/cra%40preview.test", 1200);
  await go(conv("근거 표시"), 2000);
  await until(`document.querySelectorAll('section[aria-label="이 답변의 근거"]').length === 2`);
  const chips = await js_(`[...document.querySelectorAll("main button[aria-describedby^='cite-']")].map((b) => b.textContent)`);
  check("citations: the reply's references are numbered chips, unresolved ones marked with ?", JSON.stringify(chips) === JSON.stringify(["1", "2", "3", "4?", "5?", "1", "2"]), JSON.stringify(chips));
  check("citations: each reply lists its sources with document, version and location; unavailable ones are counted separately",
    await until(`${has("근거 3개")} && ${has("확인할 수 없는 표시 2개")} && ${has("syn-101-protocol-v3-section-10.docx")} && ${has("v1 · Body blocks 3–4 · Mira가 읽음")} && ${has("절차 전문가가 읽음")}`));
  check("citations: a reference read in an earlier turn is resolved to the same selection and marked as such", await js_(has("이전 답변에서 읽음")));
  check("citations: no run, grant or storage identifier is shown", !/preview-cited|think-|grant|org\/o-|ev-\d{4}/.test(await text()));
  const scrollTo = (t, block = "start") => js_(`[...document.querySelectorAll("main p, main div, main section")].find((e) => e.textContent.startsWith(${JSON.stringify(t)}))?.scrollIntoView({ block: ${JSON.stringify(block)} })`);
  await scrollTo("[로컬 미리보기 시뮬레이션: 모델이");
  await sleep(300);
  await shot("citations-1-reply");
  await js_(`[...document.querySelectorAll("main button[aria-describedby^='cite-']")][1].click()`);
  check("citations: a chip opens its entry and the excerpt is re-read from the pinned original and matches the recorded reading",
    await until(`${has("6.2 An important deviation")} && ${has("Mira가 인용할 때 읽은 내용과 일치합니다")}`));
  check("citations: the original opens through the authorized content route of that exact version, with no claim of jumping to the location",
    await js_(`(() => { const a = [...document.querySelectorAll("main a")].find((x) => x.textContent.startsWith("원본 열기")); return !!a && /\\/versions\\/v-[0-9a-f-]+\\/content$/.test(a.getAttribute("href")); })()`) &&
    await js_(has("해당 위치로 바로 이동하지 않습니다")));
  await shot("citations-2-excerpt");
  const evidenceCalls = requests.filter((r) => r.url.includes("/evidence/"));
  check("citations: the excerpt is fetched only when opened, once, with GET", evidenceCalls.length === 1 && evidenceCalls[0].method === "GET", JSON.stringify(evidenceCalls.map((r) => r.url.split("/").pop())));
  await js_(`[...document.querySelectorAll("main button[aria-describedby^='cite-']")][5].click()`);
  check("citations: a re-extraction that differs from the recorded reading is flagged, not presented as the cited text", await until(has("추출 결과가 인용 당시와 다릅니다")));
  await scrollTo("[로컬 미리보기 시뮬레이션] 일탈 기록");
  await sleep(300);
  await shot("citations-3-differs");
  await js_(`document.querySelector("main button[aria-describedby^='cite-']:nth-of-type(4)")?.scrollIntoView({ block: "center" })`);
  check("citations: unknown and legacy references are shown as unavailable, never linked", await js_(`${has("이 대화의 읽기 기록에 없는 근거 표시입니다")} && ${has("이전 방식의 근거 표시입니다")}`));
  await js_(`[...document.querySelectorAll('section[aria-label="이 답변의 근거"]')][0].scrollIntoView({ block: "end" })`);
  await sleep(300);
  await shot("citations-4-unavailable");
  await viewport(1280, 860);
  await collect();

  // An old /app-next bookmark opens the same screen under /app, query kept; a reload stays there.
  await go(BASE + "/app-next/reviews?from=bookmark");
  check("browser: an /app-next deep link lands on the same screen under /app with its query",
    await until(`location.pathname === "/app/reviews" && location.search === "?from=bookmark" && !!document.querySelector("main h1")`));
  await go(BASE + "/app/reviews?from=bookmark");
  check("browser: reloading the /app deep link renders it again", await until(`location.pathname === "/app/reviews" && !!document.querySelector("main h1")`));
  await collect();

  // ---- Operational journeys (UX pass 2026-12-11): project status at a glance, My Work badge, visit workspace links ---------------------
  {
    await as("pm@preview.test");
    const P = (await apiGet("workspace")).body.projects.find((p) => p.name.includes("SYN-101")).id;
    await go(`${BASE}/app/p/${P}/overview`, 1500);
    check("operations: the project overview shows late report deadlines, overdue actions and Q&A waiting, each linked",
      await until(`(() => { const s = document.querySelector('section[aria-labelledby="ov-operations"]'); return !!s && /보고 기한 지남 1/.test(s.innerText) && /기한 지남 1/.test(s.innerText) && /내 차례 1/.test(s.innerText)
        && !!s.querySelector('a[href$="/monitoring"]') && !!s.querySelector('a[href*="/visits/"]'); })()`));
    check("operations: the 내 업무 badge counts the PM's pending question", await until(`!!document.querySelector('[aria-label="내 차례·새 답변·기한 지남 1건"]')`));
    await shot("OPS01-overview-pm");
    check("exports: the overview's workbook link downloads an XLSX and Communications offers its CSV", await js_(`(async () => {
      const a = [...document.querySelectorAll("button[data-export-href]")].find((x) => x.textContent.includes("프로젝트 워크북"));
      const r = a ? await fetch(a.dataset.exportHref) : null; const b = r ? new Uint8Array(await r.arrayBuffer()) : null;
      return !!r && r.status === 200 && (r.headers.get("content-type") ?? "").includes("spreadsheetml") && b[0] === 0x50 && b[1] === 0x4b; })()`)
      && await (async () => { await go(`${BASE}/app/p/${P}/communications`, 1500);
        return js_(`(async () => { const a = [...document.querySelectorAll("button[data-export-href]")].find((x) => x.textContent.trim() === "CSV"); if (!a) return false;
          const t = await (await fetch(a.dataset.exportHref)).text(); return t.includes("연락일") && t.includes("Out-of-window draw and pharmacy log"); })()`); })());
    await go(`${BASE}/app/p/${P}/overview`, 1500);
    await js_(`document.querySelector('section[aria-labelledby="ov-operations"] a[href*="/visits/"]').click()`);
    check("operations: a completed visit opens with the post-visit record as its main step and linked panels",
      await until(`location.pathname.includes("/visits/") && [...document.querySelectorAll("button")].some((b) => b.textContent.includes("방문 후 기록 제안") && b.className.includes("bg-primary"))`)
      && await js_(`!!document.querySelector('a[href*="/communications?record="]') && document.body.innerText.includes("(지남)") && !document.body.innerText.includes(" open")`));
    await shot("OPS02-visit-after");
    await as("cra@preview.test");
    await go(`${BASE}/app/p/${P}/notes`, 1500);
    await go(`${BASE}/app/p/${P}/issues`, 1500);
    await js_(`[...document.querySelectorAll("button[aria-expanded]")].find((b) => b.textContent.includes("Visit 5 draw out of window"))?.click()`);
    check("documents: an approved deviation issue offers its deviation report and starts it from the record",
      await until(`[...document.querySelectorAll("button")].some((b) => b.textContent.includes("일탈 보고서 초안") && b.className.includes("bg-primary"))`)
      && (await clickText("button", "일탈 보고서 초안")) && await (async () => { for (let t = 0; t < 40; t++) { if (requests.some((r) => r.method === "POST" && /\/records\/rec-[^/]+\/document$/.test(r.url) && (r.body ?? "").includes("deviation_report"))) return true; await sleep(100); } return false; })());
    // (The preview runs without Think, so the conversation itself cannot start here; the start request is what the page owns.)
    await shot("DOC01-deviation-conversation");
    await go(`${BASE}/app/p/${P}/notes`, 1500);
    check("operations: notes without auto-organization offer no retry that cannot succeed", await until(`document.body.innerText.includes("한빛병원 약국은")`) && !(await js_(has("자동 정리 다시 시도"))));
    await collect();
  }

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
