// usage: node cdp.mjs CDP_PORT Method '{"params":1}'  — one CDP command on the page target through an extra connection
const [port, method, params = "{}"] = process.argv.slice(2);
const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === "page");
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) { console.log(JSON.stringify(d.result ?? d.error)); ws.close(); process.exit(0); } };
ws.send(JSON.stringify({ id: 1, method, params: JSON.parse(params) }));
