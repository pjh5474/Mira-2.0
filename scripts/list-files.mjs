import "./env.mjs";
import Anthropic from "@anthropic-ai/sdk";
const client = new Anthropic();
const rows = [];
for await (const f of client.files.list({ limit: 100 })) rows.push(f);
rows.sort((a, b) => a.created_at < b.created_at ? 1 : -1);
for (const f of rows.slice(0, 25)) console.log(f.id, f.created_at, f.filename, f.size_bytes, f.downloadable);
