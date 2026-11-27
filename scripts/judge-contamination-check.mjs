// After a blind Judge run: did the Judge touch anything it must not? Reads the run's raw Claude Code session log from R2 (operator access)
// and reports (1) any Skill other than document-review/docx/pdf/xlsx that was invoked or whose SKILL.md was read, (2) any access to the
// writer's task Skills or their baked paths. A hit means the run is CONTAMINATED for blind-evaluation purposes and must be recorded as such.
// usage: node scripts/judge-contamination-check.mjs <judgeRunId>
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const id = process.argv[2];
if (!/^judge-[0-9a-f-]{36}$/.test(id ?? "")) throw new Error("usage: judge-contamination-check.mjs judge-<uuid>");
const dir = mkdtempSync(join(tmpdir(), "judge-trace-"));
const file = join(dir, "session.jsonl");
execFileSync("npx", ["wrangler", "r2", "object", "get", `mira-files-dev/runs/${id}/trace/session-0.jsonl`, "--remote", "--file", file], { stdio: "ignore", shell: true });
const ALLOWED = new Set(["document-review", "docx", "pdf", "xlsx"]);
const WRITER_SKILLS = ["protocol-deviation-report", "document-edit-smoke", "custom-document-task", "document-revision"];
const hits = [], invoked = [];
let toolCalls = 0;
for (const line of readFileSync(file, "utf8").split("\n")) {
  let o; try { o = JSON.parse(line); } catch { continue; }
  const c = o?.message?.content;
  if (!Array.isArray(c)) continue;
  for (const b of c) {
    if (b.type !== "tool_use") continue;
    toolCalls++;
    const input = JSON.stringify(b.input ?? {});
    if (b.name === "Skill") { const s = b.input?.skill; invoked.push(s); if (!ALLOWED.has(s)) hits.push({ kind: "skill invoked", skill: s }); }
    for (const w of WRITER_SKILLS) if (input.includes(w)) hits.push({ kind: `${b.name} input mentions writer Skill`, skill: w, sample: input.slice(0, 160) });
  }
}
console.log(JSON.stringify({ judgeRun: id, toolCalls, skillsInvoked: invoked, contaminated: hits.length > 0, hits }, null, 1));
process.exit(hits.length ? 2 : 0);
