// Trusted environment indicator (2026-12-08, deployment checklist §D). The value comes only from the deployment's own configuration
// (MIRA_ENV_INDICATOR in wrangler.jsonc), never from a request. Only "TEST" is recognized, so a mistyped or missing value shows nothing
// rather than an arbitrary label; the stable company Product sets none.
export type EnvironmentIndicator = "TEST";
export const environmentIndicator = (env: { MIRA_ENV_INDICATOR?: string }): EnvironmentIndicator | null =>
  env.MIRA_ENV_INDICATOR === "TEST" ? "TEST" : null;
