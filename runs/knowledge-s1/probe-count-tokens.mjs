// ONE Anthropic count_tokens probe through the configured Gateway, with exactly the headers src/runtime/gateway.ts sends (alias "default"); no x-api-key, no provider key.
// count_tokens generates nothing. Reads the Gateway settings from .dev.vars (values never printed).
import { readFileSync, writeFileSync } from "node:fs";
const env = Object.fromEntries(readFileSync(".dev.vars", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]));
const url = `https://gateway.ai.cloudflare.com/v1/${env.CLOUDFLARE_ACCOUNT_ID}/${env.AI_GATEWAY_ID}/anthropic/v1/messages/count_tokens`;
const headers = { "content-type": "application/json", "anthropic-version": "2023-06-01", "cf-aig-authorization": `Bearer ${env.AI_GATEWAY_TOKEN}`, "cf-aig-byok-alias": "default", "cf-aig-skip-cache": "true",
  "cf-aig-max-attempts": "1", "cf-aig-collect-log-payload": "false", "cf-aig-metadata": JSON.stringify({ agent_role: "probe", env: "dev", run_id: "unified-billing-probe-4" }) };
const r = await fetch(url, { method: "POST", headers, body: JSON.stringify({ model: "claude-sonnet-5-5", messages: [{ role: "user", content: "ping" }] }) });
const body = await r.text();
const out = { at: new Date().toISOString(), status: r.status, body: body.slice(0, 600), logId: r.headers.get("cf-aig-log-id"), requestId: r.headers.get("cf-aig-request-id") ?? r.headers.get("request-id") ?? r.headers.get("x-request-id"), step: r.headers.get("cf-aig-step"), cacheStatus: r.headers.get("cf-cache-status") };
writeFileSync("runs/knowledge-s1/probe-count-tokens-result-4.json", JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1));
