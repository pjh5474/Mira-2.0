// usage: node shot2.mjs CDP_PORT name path|- [waitMs] [full]
// Own CDP connection to the page: 1440-wide viewport; with "full", the height grows to the tallest inner scroller (the app scrolls inside
// containers, so the document's content size is only the viewport). Override cleared afterwards. Writes shots/<name>.png.
import { writeFileSync } from "node:fs";
setTimeout(() => { console.log("timeout"); process.exit(3); }, 45000);
const [port, name, path, wait = "4000", full] = process.argv.slice(2);
const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === "page");
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); pend.get(d.id)?.(d); };
const send = (method, params = {}) => new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evalv = async (e) => (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
if (path !== "-") await send("Page.navigate", { url: "https://mira-company-test.miraculuscs.workers.dev/app/" + path });
await sleep(Number(wait));
await evalv(`Object.defineProperty(document,"visibilityState",{configurable:true,get:()=>"visible"});Object.defineProperty(document,"hidden",{configurable:true,get:()=>false});window.dispatchEvent(new Event("visibilitychange"));1`);
if (full) {
  const H = await evalv(`(() => { let h = document.documentElement.scrollHeight; for (const e of document.querySelectorAll("*")) { const s = getComputedStyle(e); if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 4) h = Math.max(h, e.scrollHeight + e.getBoundingClientRect().top + 40); } return Math.ceil(h); })()`);
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: Math.min(Math.max(H, 1000), 7000), deviceScaleFactor: 1, mobile: false });
  await sleep(1500);
}
const r = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(`shots/${name}.png`, Buffer.from(r.result.data, "base64"));
await send("Emulation.clearDeviceMetricsOverride");
console.log(name, "ok"); process.exit(0);
