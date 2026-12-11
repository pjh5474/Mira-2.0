// Read-only Container Billing Reconciliation (company account): daily allocated memory per container application from the
// containersUsageAdaptiveGroups GraphQL dataset, converted to GiB-hours and list price. Token from the company wrangler login (stdin env).
// Prints application names and daily totals only; no identifiers beyond what the repository already records.
import { readFileSync } from "node:fs";
const token = process.env.CF_TOKEN;
const cfg = readFileSync("wrangler.jsonc", "utf8");
const company = [...cfg.matchAll(/"account_id":\s*"([0-9a-f]{32})"/g)].map((m) => m[1]).find((a) => a.startsWith("3f56ec33"));
const since = process.argv[2] ?? "2026-12-01", until = process.argv[3] ?? "2026-12-12";
const gql = async (query, variables) => {
  const r = await fetch("https://api.cloudflare.com/client/v4/graphql", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  return r.json();
};
const apps = await fetch(`https://api.cloudflare.com/client/v4/accounts/${company}/containers/applications`, { headers: { authorization: `Bearer ${token}` } }).then((r) => r.json()).catch((e) => ({ error: String(e) }));
const names = Object.fromEntries((apps.result ?? []).map((a) => [a.id, a.name]));
console.log("applications:", apps.success === false ? JSON.stringify(apps.errors) : Object.values(names).join(", "));
const q = `query($a: String!, $since: Date!, $until: Date!) { viewer { accounts(filter: { accountTag: $a }) {
  containersUsageAdaptiveGroups(limit: 10000, filter: { date_geq: $since, date_leq: $until }) { dimensions { date applicationId } sum { allocatedMemory } } } } }`;
const r = await gql(q, { a: company, since, until });
if (r.errors?.length) { console.log("graphql errors:", JSON.stringify(r.errors).slice(0, 600)); process.exit(0); }
const rows = r.data.viewer.accounts[0]?.containersUsageAdaptiveGroups ?? [];
const RATE = 0.0000025, by = new Map();
for (const x of rows) {
  const k = `${x.dimensions.date} ${names[x.dimensions.applicationId] ?? x.dimensions.applicationId.slice(0, 8) + "…"}`;
  by.set(k, (by.get(k) ?? 0) + x.sum.allocatedMemory / 1024 ** 3);
}
let total = 0;
for (const [k, gibs] of [...by].sort()) { total += gibs; console.log(k.padEnd(48), (gibs / 3600).toFixed(2).padStart(8), "GiB-h", ("$" + (gibs * RATE).toFixed(2)).padStart(8)); }
console.log("total", (total / 3600).toFixed(2), "GiB-h", "$" + (total * RATE).toFixed(2), "(list price before the 25 GiB-h monthly inclusion)");
