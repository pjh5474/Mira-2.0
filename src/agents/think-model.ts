import { createOpenAI } from "@ai-sdk/openai";
import { createAI } from "agents/models/ai-sdk";
import { thinkRoute, thinkVendorModel } from "../runtime/pricing";
import { thinkBilling, type ThinkGateEnv } from "../runtime/think-gate";

/**
 * The model Think is given for `id`. Workers AI ids are returned as strings: Think builds its provider on the agent's (metered)
 * `getAIBinding()`. A Responses model is sent through AI Gateway by `createAI` and can reach the provider only through `binding`, the
 * caller's metered binding (ProjectAgent's own, or a sub-agent's parent-mediated one), never the raw one. No other model is ever returned.
 */
export function thinkModel(env: Env, id: string, binding: Ai) {
  const vendor = thinkVendorModel(id);
  if (thinkRoute(id) !== "openai-responses" || !vendor) return id;
  // BYOK sends the configured alias and forbids Unified Billing fallback; Unified Billing sends neither (checkResponsesRequest enforces both shapes).
  const unified = thinkBilling(env as ThinkGateEnv) === "unified";
  const ai = createAI({
    binding, id: env.AI_GATEWAY_ID || "unconfigured", skipCache: true, ...(unified ? {} : { byokAlias: env.MIRA_THINK_BYOK_ALIAS || "unconfigured" }),
    retries: { maxAttempts: 1 }, metadata: { agent_role: "think", env: env.MIRA_ENV || "dev" }
  });
  // apiKey is a placeholder the gateway path strips (createAI removes the vendor credential header); payload logging is disabled with the
  // documented -payload header (createAI's collectLog maps to a different header).
  return ai(createOpenAI({ apiKey: "unused", headers: { "cf-aig-collect-log-payload": "false", ...(unified ? {} : { "cf-aig-no-wholesale": "true" }) } }).responses(vendor));
}
