// Bindings that wrangler.jsonc cannot type: optional secrets and the R2 binding used before `npm run types` is regenerated.
interface Env {
  /** Optional. Set only for an authorized paid run: `wrangler secret put ANTHROPIC_API_KEY`. */
  ANTHROPIC_API_KEY?: string;
  /** AI Gateway (BYOK) connection, as Worker secrets: `wrangler secret put <NAME> --env dev`. Never in the repo. */
  CLOUDFLARE_ACCOUNT_ID?: string;
  AI_GATEWAY_ID?: string;
  AI_GATEWAY_TOKEN?: string;
  /** Gateway stored-key alias (default "default"). A missing alias fails; it never falls back to Unified Billing. */
  MIRA_BYOK_ALIAS?: string;
  /** "true" = EXPERIMENT: fresh runs start from the template DO's setup snapshot (see document-agent.ts). Default off. */
  MIRA_SEED_SETUP?: string;
  /** "lean" = also disallow orchestration tools a document run never uses. Default: the full tool set (Gate 1/2 behaviour). */
  MIRA_TOOL_PROFILE?: string;
  /** Free-form environment label recorded in gateway request metadata. */
  MIRA_ENV?: string;
  /** Optional. Think model for the Project Agent ("@cf/..." = Workers AI, "<provider>/<model>" = AI Gateway). */
  MIRA_PROJECT_MODEL?: string;
}
