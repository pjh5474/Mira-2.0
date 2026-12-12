// usage: node dl.mjs PORT apiPath outFile — in-page fetch (the signed-in page), bytes returned base64 and written locally
import { writeFileSync } from "node:fs";
const [port, path, out] = process.argv.slice(2);
const expr = `const r = await fetch("/api/app/" + ${JSON.stringify(path)}, { headers: { "x-mira-app": "1" }, cache: "no-store" });
 const b = new Uint8Array(await r.arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
 return { status: r.status, type: r.headers.get("content-type"), disp: r.headers.get("content-disposition"), data: btoa(s) };`;
const v = (await (await fetch(`http://127.0.0.1:${port}/eval`, { method: "POST", body: JSON.stringify({ expr }) })).json()).value;
writeFileSync(out, Buffer.from(v.data, "base64"));
console.log(v.status, v.type, v.disp, Buffer.from(v.data, "base64").length, out);
