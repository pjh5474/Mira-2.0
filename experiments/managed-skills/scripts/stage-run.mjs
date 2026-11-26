// Build a fresh, isolated run directory: the 14 source files extracted from the ZIP (never the evaluation material), the document Skills,
// the task Skill and the prompt. Writes a SHA-256 manifest. Usage: node scripts/stage-run.mjs <zip> <prompt.md> <task-skill-dir> <run-label>
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
const [zip, prompt, taskSkill, label] = process.argv.slice(2);
if (!label) throw new Error("usage: stage-run.mjs <zip> <prompt.md> <task-skill-dir> <run-label>");
const EXPECTED = 14;
const dir = join("runs", `${label}-${new Date().toISOString().replace(/[:.]/g, "-")}`);
const inputs = join(dir, "inputs");
mkdirSync(inputs, { recursive: true });
mkdirSync(join(dir, "outputs"), { recursive: true });
execFileSync(process.platform === "win32" ? "C:/Windows/System32/tar.exe" : "tar", ["-xf", zip, "-C", inputs]); // bsdtar reads zip
const names = readdirSync(inputs).sort();
if (names.length !== EXPECTED) throw new Error(`expected ${EXPECTED} files, found ${names.length}: ${names.join(", ")}`);
const manifest = names.map((n) => ({ name: n, sha256: createHash("sha256").update(readFileSync(join(inputs, n))).digest("hex") }));
writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
cpSync("skills/document", join(dir, ".claude", "skills"), { recursive: true });
cpSync(taskSkill, join(dir, ".claude", "skills", taskSkill.split(/[\/]/).pop()), { recursive: true });
writeFileSync(join(dir, "prompt.md"), readFileSync(prompt));
console.log(dir);
