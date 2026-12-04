// Routine development: which test suites a change affects (development-loop decision, 2026-12-03). Not a release gate: milestones run everything.
//   node scripts/affected-tests.mjs [base]        list suites for `git diff --name-only <base>` plus untracked files (default base: HEAD)
//   node scripts/affected-tests.mjs [base] --run  run them in parallel (--jobs N; default CPUs-1; think-rt and check share one serial lane), report every failure and per-suite time
//   node scripts/affected-tests.mjs [base] --run --serial  run them one by one, stopping at the first failure
// An unmapped source file selects the whole fast set (about 40 s); package, lock or wrangler changes select everything.
import { execSync, spawn, spawnSync } from "node:child_process";
import { availableParallelism } from "node:os";
import { pathToFileURL } from "node:url";

export const FAST = ["typecheck", "test:unit", "test:s3-contracts", "test:dev-loop", "test:utilities", "test:selftest-shim", "test:think-safety", "test:utility-shim",
  "test:shim", "test:accounting", "test:e1r", "test:e1-preservation", "test:think-responses", "test:luna-compat", "test:timeline-b", "test:recover-reply", "test:studio-client"];
const THINK = ["test:think-safety", "test:accounting", "test:think-responses", "test:luna-compat"];
const STUDIO = ["test:shim", "test:studio-client", "test:s3-contracts", "test:unit", "test:selftest-shim"];
const CONTAINER = ["test:shim", "test:selftest-shim", "test:unit", "test:dev-loop", "test:e1-preservation"];

/** [pattern, suites, Think runtime files, deployed note]. First match wins; order from specific to general. */
const RULES = [
  [/^docs\/|\.md$/i, []],
  // A wrangler.jsonc diff confined to agent-image lines (images map, MIRA_AGENT_* vars) is tagged by the caller as wrangler.jsonc#agent-images.
  [/^wrangler\.jsonc#agent-images$/, [...CONTAINER, "check"], [], "agent-image configuration only: one echo deploy and the focused prebuilt smoke"],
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

/**
 * True only for a wrangler.jsonc diff (git diff -U0 text) that changes agent-image configuration and nothing else: at least one
 * `mira-agent-` image line or MIRA_AGENT_* var, plus only blank, comment, brace or bracket lines. A line that is merely re-commaed
 * (the same text removed and added, as when an entry is followed by a new sibling) is ignored. An empty diff is not image-only, and
 * no other variable or setting, added or removed, is accepted.
 */
export function imageOnly(diffText) {
  const lines = diffText.split("\n").filter((l) => /^[+-](?![+-])/.test(l));
  const norm = (l) => l.slice(1).trim().replace(/,$/, "");
  const count = (sign) => lines.filter((l) => l[0] === sign).reduce((m, l) => m.set(norm(l), (m.get(norm(l)) ?? 0) + 1), new Map());
  const [plus, minus] = [count("+"), count("-")];
  const rest = lines.filter((l) => !(plus.get(norm(l)) && minus.get(norm(l)) && norm(l) !== ""));
  const agent = (l) => /^[+-]\s*("(writer|judge)":\s*\{.*|"image":\s*"[^"]*mira-agent-(writer|judge)@sha256:[0-9a-f]{64}".*|"MIRA_AGENT_[A-Z_]+":.*)$/.test(l) || /mira-agent-(writer|judge)@sha256:/.test(l);
  const structural = (l) => /^[+-]\s*(\/\/.*|[{}\]\[],?|)$/.test(l);
  return rest.some(agent) && rest.every((l) => agent(l) || structural(l));
}

/** Suites that must not overlap with others: workerd (think-rt) and the wrangler dry-run both use .wrangler/, and think-rt has a wall-clock timeout. */
export const serialLane = (cmd) => /think-rt/.test(cmd) || / check$/.test(cmd);

export function affected(paths) {
  const suites = new Set(), think = new Set(), notes = new Set();
  for (const p of paths) {
    const rule = RULES.find(([re]) => re.test(p));
    if (!rule) continue;
    const m = rule[0].exec(p);
    const [, s, t, note] = rule;
    if (s === "ALL") return { suites: [...FAST, "check"], think: ["*"], notes: ["dependencies or configuration changed: full regression"] };
    for (const x of s === "FAST" ? FAST : typeof s === "function" ? s(m) : s) suites.add(x);
    for (const x of typeof t === "function" ? t(m) : t ?? []) think.add(x);
    if (note) notes.add(note);
  }
  if (suites.size || think.size) suites.add("typecheck");
  return { suites: FAST.filter((x) => suites.has(x)).concat([...suites].filter((x) => !FAST.includes(x))), think: [...think].sort(), notes: [...notes] };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2), jobsAt = argv.indexOf("--jobs"); // "--jobs N" and "--jobs=N" are both accepted
  const base = argv.find((a, i) => !a.startsWith("--") && (jobsAt < 0 || i !== jobsAt + 1)) ?? "HEAD";
  const changed = execSync(`git diff --name-only ${base}`, { encoding: "utf8" }).split("\n").filter(Boolean)
    .concat(execSync("git ls-files --others --exclude-standard", { encoding: "utf8" }).split("\n").filter(Boolean));
  // Agent-image-only wrangler.jsonc edits (see imageOnly); anything else in wrangler.jsonc selects everything.
  const wranglerImageOnly = () => imageOnly(execSync(`git diff -U0 ${base} -- wrangler.jsonc`, { encoding: "utf8" }));
  const a = affected(changed.map((f) => (f === "wrangler.jsonc" && wranglerImageOnly() ? "wrangler.jsonc#agent-images" : f)));
  const thinkCmd = a.think.length ? (a.think[0] === "*" ? "npm run test:think-rt" : `node --test --test-timeout=180000 ${a.think.map((f) => `scripts/think-rt/${f}.test.mjs`).join(" ")}`) : null;
  console.log(`${changed.length} changed file(s) against ${base}`);
  for (const s of a.suites) console.log(`  npm run -s ${s}`);
  if (thinkCmd) console.log(`  ${thinkCmd}`);
  for (const n of a.notes) console.log(`  note: ${n}`);
  const cmds = [...(thinkCmd ? [thinkCmd] : []), ...a.suites.map((s) => `npm run -s ${s}`)]; // slowest first
  if (process.argv.includes("--run") && process.argv.includes("--serial")) {
    for (const cmd of cmds) {
      const r = spawnSync(cmd, { shell: true, stdio: "inherit" });
      if (r.status !== 0) { console.error(`FAILED: ${cmd}`); process.exit(1); }
    }
  } else if (process.argv.includes("--run")) {
    // Parallel (default): suites are independent processes (temp dirs via mkdtemp, no shared fixed paths). Output is buffered per suite
    // and printed whole when it ends; every suite runs to completion and all failures are reported. --jobs=N limits concurrency.
    const jobsRaw = jobsAt >= 0 ? argv[jobsAt + 1] : argv.find((x) => x.startsWith("--jobs="))?.slice(7);
    const jobs = Math.max(1, Number(jobsRaw) || Math.max(2, availableParallelism() - 1));
    const t0 = Date.now(), results = [], queue = [...cmds];
    const runOne = (cmd) => new Promise((resolve) => {
      const t = Date.now(), chunks = [];
      const p = spawn(cmd, { shell: true, stdio: ["ignore", "pipe", "pipe"] });
      p.stdout.on("data", (d) => chunks.push(d)); p.stderr.on("data", (d) => chunks.push(d));
      p.on("close", (code) => {
        const sec = ((Date.now() - t) / 1000).toFixed(1);
        console.log(`\n===== ${code === 0 ? "PASS" : "FAIL"} ${cmd} (${sec}s)\n${Buffer.concat(chunks).toString("utf8").trimEnd()}`);
        results.push({ cmd, code, sec }); resolve();
      });
    });
    // think-rt and check run one after another in their own lane (shared .wrangler/, wall-clock timeout); the rest share the remaining jobs.
    const lane = cmds.filter(serialLane), pool = queue.filter((c) => !serialLane(c));
    queue.length = 0; queue.push(...pool);
    const workers = Math.max(1, jobs - (lane.length ? 1 : 0));
    await Promise.all([
      (async () => { for (const c of lane) await runOne(c); })(),
      ...Array.from({ length: Math.min(workers, pool.length) }, async () => { while (queue.length) await runOne(queue.shift()); })
    ]);
    console.log(`\n===== summary (${jobs} jobs, ${((Date.now() - t0) / 1000).toFixed(1)}s wall)`);
    for (const r of results) console.log(`  ${r.code === 0 ? "PASS" : "FAIL"}  ${r.sec.padStart(6)}s  ${r.cmd}`);
    const failed = results.filter((r) => r.code !== 0);
    if (failed.length) { console.error(`FAILED: ${failed.length} suite(s)`); process.exit(1); }
  }
}
