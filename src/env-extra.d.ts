// Bindings that wrangler.jsonc cannot type: optional secrets and the R2 binding used before `npm run types` is regenerated.
interface Env {
  /** Static Assets (wrangler.jsonc "assets"): the built React Product frontend (/app), read only by serveProduct. Absent under the Node shim tests. */
  ASSETS?: Fetcher;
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
  /** Trusted environment indicator shown in Product and Studio (src/runtime/environment.ts). Only "TEST" is recognized; set in env.company-test. */
  MIRA_ENV_INDICATOR?: string;
  /** Optional private AI Search namespace and approved company-test evaluation inventory. Both are absent by default. */
  MIRA_KNOWLEDGE_INDEX?: import("./product/knowledge-search").KnowledgeSearchBinding;
  MIRA_KNOWLEDGE_SEARCH?: string;
  /** Optional. Think model for the Project Agent ("@cf/..." = Workers AI, "<provider>/<model>" = AI Gateway). */
  MIRA_PROJECT_MODEL?: string;
  // MIRA_THINK_ENABLED is declared by wrangler.jsonc (default "false"): Think runs only when exactly "true", inside a declared experiment envelope, with Claude paid execution OFF and the AI binding present.
  /** Think model, independent of Writer/Judge/Revision. Default "@cf/openai/gpt-oss-120b". A model without a known price is refused (no unaccounted fallback). */
  MIRA_THINK_MODEL?: string;
  /** BYOK alias of the OpenAI key stored in the AI Gateway (required for `openai/gpt-6-luna`; never defaults, never the Anthropic alias by assumption). A name, not a secret. */
  MIRA_THINK_BYOK_ALIAS?: string;
  /** "byok" (default) or "unified": how the OpenAI Responses route is paid (src/runtime/think-gate.ts thinkBilling). */
  MIRA_THINK_BILLING?: string;
  /** Cumulative Think routing budget per case in USD (default 0.10, inside the case budget) and the reservation per request (default 0.03). */
  MIRA_BUDGET_THINK_USD?: string;
  MIRA_THINK_REQUEST_USD?: string;
  /** Experiment envelope shared by ALL cases: id (a-z, 0-9, "-") and the cumulative cap in USD. Think refuses to run without both. */
  MIRA_THINK_EXPERIMENT_ID?: string;
  MIRA_THINK_EXPERIMENT_CAP_USD?: string;
  /** "prebuilt": Writer/Revision and Judge containers start from the digest-pinned images in containers[].images (writer, judge). */
  MIRA_AGENT_IMAGES?: string;
  /** JSON {"writer": sha256, "judge": sha256}: the task Skills digest each configured image was built with (runtime/agent-image.ts). */
  MIRA_AGENT_IMAGE_SKILLS?: string;
  /** Product Foundation (slice 1). Cloudflare Access team domain (<team>.cloudflareaccess.com) and the product application's AUD tag.
   *  Both unset: the product API refuses every request (no sign-in path exists without a verified Access token). */
  MIRA_ACCESS_TEAM_DOMAIN?: string;
  MIRA_ACCESS_AUD?: string;
  /** "per-role" = Think and the Writer are gated independently (execution-policy.ts). Unset or anything else = the legacy coexistence gate. */
  MIRA_EXECUTION_POLICY?: string;
  MiraDirectory: DurableObjectNamespace<import("./product/directory").Directory>;
  MiraOrganization: DurableObjectNamespace<import("./product/organization").OrganizationStore>;
}
