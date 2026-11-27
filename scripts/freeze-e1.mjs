// Writes docs/experiments/e1-frozen.json: the SHA-256 of every file that defines experiment E1 (inputs, expectations, scorer, report logic, Skills,
// the Think agent and its gate, pricing, contracts, the harness itself). The harness refuses to run if any of them changes afterwards.
//   node scripts/freeze-e1.mjs
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const FILES = [
  "evals/think-routing/utterances.dev.json",
  "scripts/lib/routing-score.mjs", "scripts/lib/e1-report.mjs", "scripts/think-feasibility.mjs", "scripts/lib/mode-vars.mjs",
  "skills/clinical/core/SKILL.md", "skills/clinical/utilities/document-timeline/SKILL.md", "skills/clinical/utilities/document-timeline/references/extraction-schema.md",
  "src/agents/project-agent.ts", "src/runtime/think-gate.ts", "src/runtime/pricing.ts", "src/runtime/budget-config.ts",
  "src/utilities/contracts.ts", "src/utilities/service.ts", "src/utilities/skill-files.ts", "src/studio/ledger-core.ts", "src/studio/limits.ts",
  "docs/experiments/e1-frozen.md", "wrangler.jsonc"
];
const files = Object.fromEntries(FILES.map((f) => [f, createHash("sha256").update(readFileSync(f)).digest("hex")]));
const out = { experiment: "e1", model: "@cf/openai/gpt-oss-120b", frozenAt: new Date().toISOString(), baseCommit: execSync("git rev-parse HEAD").toString().trim(), files };
writeFileSync("docs/experiments/e1-frozen.json", JSON.stringify(out, null, 1) + "\n");
console.log(`froze ${FILES.length} files at base commit ${out.baseCommit.slice(0, 7)}`);
