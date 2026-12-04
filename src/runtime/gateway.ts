// Cloudflare AI Gateway (BYOK) connection for claudeCode(). The provider key stays stored in the gateway; the
// gateway token is added to model requests by ContainerEgress, outside the container (the harness strips
// authorization / x-api-key / cf-aig-authorization from whatever the CLI sends, so the placeholder key never reaches it).

export interface GatewayConnection {
  baseUrl: string;
  headers: Record<string, string>;
}

/** True when a complete gateway is configured (account, gateway id, token). */
export function gatewayConfigured(env: Env): boolean {
  return !!(env.CLOUDFLARE_ACCOUNT_ID && env.AI_GATEWAY_ID && env.AI_GATEWAY_TOKEN);
}

/**
 * Anthropic through the gateway. No `apiKey` is passed, so no x-api-key is added. With a stored provider key (BYOK) the gateway uses it;
 * with none, and Unified Billing allowed for third-party providers, the request is billed to Cloudflare credits.
 * `cf-aig-byok-alias` is sent ONLY when MIRA_BYOK_ALIAS is set explicitly: a named alias that does not exist fails (error 2040, observed 2026-12-04
 * with alias "default" and no stored key) instead of falling back to Unified Billing, so the header must be absent for the Unified Billing route.
 * Request metadata carries only non-sensitive identifiers (max 5 entries), never document content.
 */
export function gatewayConnection(env: Env, meta: { runId?: string; role: string }): GatewayConnection {
  const metadata: Record<string, string> = { agent_role: meta.role, env: env.MIRA_ENV || "dev", ...(meta.runId ? { run_id: meta.runId } : {}) };
  return {
    baseUrl: `https://gateway.ai.cloudflare.com/v1/${env.CLOUDFLARE_ACCOUNT_ID}/${env.AI_GATEWAY_ID}/anthropic`,
    headers: {
      "cf-aig-authorization": `Bearer ${env.AI_GATEWAY_TOKEN}`,
      ...(env.MIRA_BYOK_ALIAS ? { "cf-aig-byok-alias": env.MIRA_BYOK_ALIAS } : {}),
      "cf-aig-skip-cache": "true", // no gateway response cache (Anthropic prompt caching is unaffected)
      "cf-aig-max-attempts": "1", // gateway-side retries: documented minimum; semantics of 1 not confirmed
      "cf-aig-collect-log-payload": "false", // keep request/response bodies (source documents) out of gateway logs
      "cf-aig-metadata": JSON.stringify(metadata)
    }
  };
}
