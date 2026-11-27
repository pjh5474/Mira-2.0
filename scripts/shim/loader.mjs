// Node module hooks for running the REAL DocumentAgent / CaseLedger classes (any git revision) outside Cloudflare, against stubs:
//   cloudflare:workers, agents/harness/container, agents/lifecycle -> scripts/shim/stub-*.mjs
//   Text imports (.py .md .html .txt)  -> default export of the file content (wrangler "Text" rules)
//   extensionless relative imports     -> .ts
// Test infrastructure only: it executes the production TypeScript, with fake storage and a fake harness.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const STUBS = { "cloudflare:workers": "stub-workers.mjs", "agents/harness/container": "stub-container.mjs", "agents/lifecycle": "stub-lifecycle.mjs", "@cloudflare/think": "stub-think.mjs" };

export async function resolve(spec, ctx, next) {
  if (STUBS[spec]) return { url: new URL(STUBS[spec], import.meta.url).href, shortCircuit: true };
  if ((spec.startsWith("./") || spec.startsWith("../")) && !/\.[A-Za-z]+$/.test(spec)) {
    try { return await next(spec + ".ts", ctx); } catch { /* fall through */ }
  }
  return next(spec, ctx);
}

export async function load(url, ctx, next) {
  if (url.startsWith("file:") && /\.(py|md|html|txt)$/.test(url)) {
    return { format: "module", source: `export default ${JSON.stringify(readFileSync(fileURLToPath(url), "utf8"))};`, shortCircuit: true };
  }
  if (url.startsWith("file:") && url.endsWith("/document-agent.ts")) {
    // Node 26 only strips types; a constructor parameter property is not erasable, so rewrite that one construct (same behaviour).
    const src = readFileSync(fileURLToPath(url), "utf8");
    const from = 'constructor(private readonly tick: () => Promise<number | undefined>) {\n    super("mira-budget-guard");\n  }';
    const to = 'private readonly tick: () => Promise<number | undefined>;\n  constructor(tick: () => Promise<number | undefined>) {\n    super("mira-budget-guard");\n    this.tick = tick;\n  }';
    const lf = src.replace(/\r\n/g, "\n");
    if (!lf.includes(from)) throw new Error("shim: BudgetGuard constructor pattern not found");
    return { format: "module-typescript", source: lf.replace(from, to), shortCircuit: true };
  }
  return next(url, ctx);
}
