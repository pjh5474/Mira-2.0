// Routine development: which test suites a change affects (development-loop decision, 2026-12-03). Not a release gate: milestones run everything.
//   node scripts/affected-tests.mjs [base]        list suites for `git diff --name-only <base>` plus untracked files (default base: HEAD)
//   node scripts/affected-tests.mjs [base] --run  run them, in order, stopping at the first failure
// An unmapped source file selects the whole fast set (about 40 s); package, lock or wrangler changes select everything.
import { execSync, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const FAST = ["typecheck", "test:unit", "test:s3-contracts", "test:dev-loop", "test:utilities", "test:selftest-shim", "test:think-safety", "test:utility-shim",
  "test:shim", "test:accounting", "test:e1r", "test:e1-preservation", "test:think-responses", "test:luna-compat", "test:timeline-b", "test:recover-reply", "test:studio-client"];
const THINK = ["test:think-safety", "test:accounting", "test:think-responses", "test:luna-compat"];
const STUDIO = ["test:shim", "test:studio-client", "test:s3-contracts", "test:unit", "test:selftest-shim"];
const CONTAINER = ["test:shim", "test:selftest-shim", "test:unit", "test:dev-loop", "test:e1-preservation"];

/** [pattern, suites, Think runtime files, deployed note]. First match wins; order from specific to general. */
const RULES = [
  [/^docs\/|\.md$/i, []],
  [/^(package(-lock)?\.json|wrangler\.jsonc|tsconfig\.json)$/, "ALL"],
  [/^src\/studio\/app\.js\.txt$/, ["test:studio-client"]],
  [/^src\/studio\/(output-binding|document-production)\.ts$/, [...STUDIO], ["workspace"]],
  [/^src\/studio\/think-sources\.ts$/, [...THINK], ["workspace"]],
  [/^src\/studio\/ledger-core\.ts$/, [...STUDIO, "test:accounting"], ["workspace", "lifecycle"]],
  [/^src\/studio\//, [...STUDIO]],
  [/^src\/agents\/document-agent\.ts$|^src\/runtime\/(workspace|setup|startup|agent-image|agent\.Dockerfile|roundtrip\.py|verify\.py)|^scripts\/agent-image\//, [...CONTAINER], [], "container path changed: one deployed echo smoke run (an image or Skills change also needs image:prepare and a rebuild)"],
  [/^src\/agents\/project-agent\.ts$|^src\/runtime\/think-/, [...THINK], ["workspace", "lifecycle", "luna"]],
  [/^src\/utilities\//, ["test:utilities", "test:utility-shim"]],
  [/^src\/runtime\/timeline/, ["test:timeline-b"], ["timeline"]],
  [/^skills\//, ["test:unit"], ["workspace"]],
  [/^scripts\/think-rt\/(\w+)\.test\.mjs$/, [], (m) => [m[1]]],
  [/^scripts\/think-rt\//, [], ["workspace", "lifecycle", "luna", "repro", "timeline"]],
  [/^scripts\/(test-[\w-]+)\.mjs$/, (m) => [m[1] === "test-agent-shim" ? "test:shim" : `test:${m[1].replace(/^test-/, "")}`]],
  [/^src\//, "FAST"]
];

export function affected(paths) {
  const suites = new Set(), think = new Set(), notes = new Set();
  for (const p of paths) {
    const rule = RULES.find(([re]) => re.test(p));
    if (!rule) continue;
    const m = rule[0].exec(p);
    const [, s, t, note] = rule;
    if (s === "ALL") return { suites: FAST, think: ["*"], notes: ["dependencies or configuration changed: full regression"] };
    for (const x of s === "FAST" ? FAST : typeof s === "function" ? s(m) : s) suites.add(x);
    for (const x of typeof t === "function" ? t(m) : t ?? []) think.add(x);
    if (note) notes.add(note);
  }
  if (suites.size || think.size) suites.add("typecheck");
  return { suites: FAST.filter((x) => suites.has(x)).concat([...suites].filter((x) => !FAST.includes(x))), think: [...think].sort(), notes: [...notes] };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "HEAD";
  const changed = execSync(`git diff --name-only ${base}`, { encoding: "utf8" }).split("\n").filter(Boolean)
    .concat(execSync("git ls-files --others --exclude-standard", { encoding: "utf8" }).split("\n").filter(Boolean));
  const a = affected(changed);
  const thinkCmd = a.think.length ? (a.think[0] === "*" ? "npm run test:think-rt" : `node --test --test-timeout=180000 ${a.think.map((f) => `scripts/think-rt/${f}.test.mjs`).join(" ")}`) : null;
  console.log(`${changed.length} changed file(s) against ${base}`);
  for (const s of a.suites) console.log(`  npm run -s ${s}`);
  if (thinkCmd) console.log(`  ${thinkCmd}`);
  for (const n of a.notes) console.log(`  note: ${n}`);
  if (process.argv.includes("--run")) {
    for (const cmd of [...a.suites.map((s) => `npm run -s ${s}`), ...(thinkCmd ? [thinkCmd] : [])]) {
      const r = spawnSync(cmd, { shell: true, stdio: "inherit" });
      if (r.status !== 0) { console.error(`FAILED: ${cmd}`); process.exit(1); }
    }
  }
}
