// Read-only: verifies that the preserved E1 evidence in runs/think-feasibility/ is byte-identical to what was recorded (docs/experiments/e1-evidence.sha256, committed;
// hashes only). Run it on any machine the evidence was copied to. It never writes. Exit 0 = every file present and identical; non-zero = anything missing, extra or changed.
//   npm run verify:e1-evidence      (then: npm run test:e1-preservation reproduces the 24/40, 21/40 and 0/6 scorings from the same records)
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = "runs/think-feasibility";
const manifest = readFileSync("docs/experiments/e1-evidence.sha256", "utf8").split(/\r?\n/).filter(Boolean).map((l) => { const m = l.match(/^([0-9a-f]{64})\s+(.+)$/); if (!m) throw new Error(`bad manifest line: ${l}`); return [m[2], m[1]]; });
const problems = [];
for (const [path, hash] of manifest) {
  const f = join(dir, path);
  if (!existsSync(f)) { problems.push(`MISSING ${f}`); continue; }
  const got = createHash("sha256").update(readFileSync(f)).digest("hex"); // bytes, never text: line-ending conversion is detected as a change
  if (got !== hash) problems.push(`CHANGED ${f}`);
}
const known = new Set(manifest.map(([p]) => p));
if (existsSync(join(dir, "raw"))) for (const n of readdirSync(join(dir, "raw"))) if (!known.has(`raw/${n}`)) problems.push(`EXTRA   ${dir}/raw/${n}`);
if (problems.length) { console.error(`E1 evidence verification FAILED (${problems.length} problem(s)):\n  ${problems.join("\n  ")}`); process.exit(1); }
console.log(`E1 evidence verified: ${manifest.length} files byte-identical to the recorded hashes (${dir}).`);
