// usage: node win.mjs CDP_PORT state|left|right — show the page window (normal state, optional half-screen position) via the browser endpoint
const [port, pos] = process.argv.slice(2);
const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === "page");
const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); pend.get(d.id)?.(d); };
const send = (method, params) => new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const w = await send("Browser.getWindowForTarget", { targetId: t.id });
console.log(JSON.stringify(w.result?.bounds ?? w.error));
await send("Browser.setWindowBounds", { windowId: w.result.windowId, bounds: { windowState: "normal" } });
if (pos === "left" || pos === "right") await send("Browser.setWindowBounds", { windowId: w.result.windowId, bounds: { left: pos === "left" ? 0 : 960, top: 0, width: 960, height: 1040 } });
console.log(JSON.stringify((await send("Browser.getWindowForTarget", { targetId: t.id })).result.bounds)); process.exit(0);
