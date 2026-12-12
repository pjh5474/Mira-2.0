// usage: node shot.mjs PORT name path [waitMs] [full]  — navigate to /app/<path>, wait, screenshot to shots/<name>.png
const [port, name, path, wait = "3500", full] = process.argv.slice(2);
const c = (u, b) => fetch(`http://127.0.0.1:${port}${u}`, { method: "POST", body: JSON.stringify(b) }).then((r) => r.json());
const BASE = "https://mira-company-test.miraculuscs.workers.dev/app/";
if (path !== "-") await c("/nav", { url: BASE + path });
await new Promise((r) => setTimeout(r, Number(wait)));
console.log(JSON.stringify(await c("/shot", { file: `${process.cwd().replace(/\\/g, "/")}/shots/${name}.png`, full: full === "full" })));
