// Bindings that wrangler.jsonc cannot type: optional secrets and the R2 binding used before `npm run types` is regenerated.
interface Env {
  /** Optional. Set only for an authorized paid run: `wrangler secret put ANTHROPIC_API_KEY`. */
  ANTHROPIC_API_KEY?: string;
  /** Optional. Think model for the Project Agent ("@cf/..." = Workers AI, "<provider>/<model>" = AI Gateway). */
  MIRA_PROJECT_MODEL?: string;
}
