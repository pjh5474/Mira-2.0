// Read-only: list R2 objects under the S2-B case's work/ prefix (Cloudflare REST list; GET only). The token is never printed.
// usage: node runs/s2-b/list-work-r2.mjs <accountId> <prefix>
import { execSync } from "node:child_process";
const [acct, prefix] = process.argv.slice(2);
const raw = execSync("npx wrangler auth token --json", { stdio: ["ignore", "pipe", "ignore"] }).toString();
let tok; try { const j = JSON.parse(raw); tok = j.token ?? j.oauth_token ?? j.apiToken ?? j.value; } catch { tok = raw.trim().split(/\s+/).pop(); }
let cursor = "", all = [];
do {
  const u = `https://api.cloudflare.com/client/v4/accounts/${acct}/r2/buckets/mira-files-dev/objects?prefix=${encodeURIComponent(prefix)}&per_page=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
  const r = await fetch(u, { headers: { authorization: `Bearer ${tok}` } }); const j = await r.json();
  if (!j.success) { console.log("HTTP", r.status, JSON.stringify(j.errors)); process.exit(1); }
  all.push(...j.result); cursor = j.result_info?.is_truncated ? j.result_info.cursor : "";
} while (cursor);
for (const o of all) console.log(o.last_modified, o.size, o.key);
console.log("objects:", all.length);
