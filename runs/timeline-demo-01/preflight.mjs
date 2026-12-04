import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { violations } from "../../scripts/lib/mode-vars.mjs";

const dir = new URL("./", import.meta.url);
const studio = readFileSync("runs/.studio-token", "utf8").trim();
const admin = readFileSync("runs/.admin-token", "utf8").trim();
const base = "https://mira-dev.warwarsn.workers.dev";
const save = (name, data) => writeFileSync(new URL(name, dir), JSON.stringify(data, null, 2) + "\n");
const read = async (url, token) => {
  const response = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000), redirect: "error" });
  return { http: response.status, body: await response.json().catch(() => null) };
};

const names = ["approval.txt", "implementation.md", "protocol-v1.md", "protocol-v2.md"];
const originals = names.map((name) => {
  const bytes = readFileSync(`evals/think-timeline/${name}`);
  const snapshot = new URL(name, dir);
  if (existsSync(snapshot)) {
    if (!readFileSync(snapshot).equals(bytes)) throw Error("Frozen original differs from workspace original");
  } else writeFileSync(snapshot, bytes, { flag: "wx" });
  return { name, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
});
save("source-manifest.json", originals);
const requestPath = new URL("request.txt", dir);
if (!existsSync(requestPath)) writeFileSync(requestPath, "Prepare an editable Document Timeline workbook for SIM-ORBIT. Distinguish protocol approval, effectiveness, and site implementation for the available versions. Using the registered sources, explain whether v2.0 was in use at SIM-K07 and SIM-K08 on 2034-04-24. Include evidence and unresolved questions in the workbook.", { flag: "wx" });

const statusReads = [];
for (let i = 0; i < 2; i++) {
  const result = await read(base + "/api/studio/status", studio);
  const expected = statusReads[0]?.body?.version ?? result.body?.version;
  if (result.http !== 200 || !expected || violations("echo", result.body, { version: expected }).length) throw Error("Echo status could not be confirmed");
  statusReads.push({ utc: new Date().toISOString(), ...result });
  save("starting-echo.json", statusReads);
}
const ledger = await read(base + "/api/admin/ledger/experiment-timeline-demo-01", admin);
save("fresh-experiment.json", ledger);
if (ledger.http !== 404 || ledger.body?.error !== "ledger_not_found" || ledger.body?.id !== "experiment-timeline-demo-01") throw Error("Fresh experiment and accounting access could not be confirmed");
const local = parseEnv(readFileSync(".dev.vars", "utf8"));
const account = local.CLOUDFLARE_ACCOUNT_ID;
const gateway = local.AI_GATEWAY_ID;
if (!/^[a-f0-9]{32}$/.test(account ?? "") || !/^[a-z0-9._-]+$/i.test(gateway ?? "")) throw Error("Configured Cloudflare account or Gateway ID unavailable");
const api = `https://api.cloudflare.com/client/v4/accounts/${account}/ai-gateway/gateways/${gateway}`;
const auth = spawnSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "auth", "token", "--json"], { encoding: "utf8", timeout: 20000, windowsHide: true });
let wranglerToken = null;
if (auth.status === 0) {
  try { wranglerToken = JSON.parse(auth.stdout).token; } catch {}
}
const tokens = [
  ["account environment", process.env.CLOUDFLARE_API_TOKEN ?? process.env.CF_API_TOKEN],
  ["Wrangler auth", wranglerToken],
  ["Gateway token", local.AI_GATEWAY_TOKEN],
].filter(([, token]) => token && /^[\w.~-]+$/.test(token));
const checks = [];
for (const [source, token] of tokens) {
  const [config, keys] = await Promise.all([read(api, token), read(api + "/provider_configs?per_page=100", token)]);
  const settings = config.body?.result;
  checks.push({
    source, settingsHttp: config.http, providerKeysHttp: keys.http,
    providerOnly: typeof settings?.byok_only === "boolean" ? settings.byok_only : null,
    cacheTtl: settings?.cache_ttl ?? null,
    openAiDefaultListed: Array.isArray(keys.body?.result) ? keys.body.result.some((key) => key.provider_slug === "openai" && key.alias === "default") : null,
  });
  if (checks.at(-1).providerOnly === true && checks.at(-1).openAiDefaultListed === true) break;
}
const result = { utc: new Date().toISOString(), startingVersion: statusReads[0].body.version, freshExperiment: true, wranglerAuthAvailable: !!wranglerToken, checks };
save("gateway-preflight.json", result);
console.log(JSON.stringify(result, null, 2));
