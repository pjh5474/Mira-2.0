// Builds the docker context for the prebuilt agent images (owner decision 2026-12-03) from the code itself, so the image and the runtime
// setup share one source: package lists from src/runtime/setup.ts, task Skills from src/tasks/skills.ts, the daemon from the pinned SDK.
//   node --import ./scripts/shim/register.mjs scripts/agent-image/prepare.mjs [outDir]     (npm run image:prepare)
// Writes only: daemon.mjs, apt.txt, pip.txt, xlsx-skill-fix.py, skills/<role>/<id>/SKILL.md, manifest-<role>.json. No credentials, no case data.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { APT, CLAUDE_CODE_VERSION, DOCUMENT_SKILLS_COMMIT, DOCX_NPM, PIP, XLSX_SKILL_FIX } from "../../src/runtime/setup.ts";
import { skillsDigest, taskSkillsFor } from "../../src/runtime/agent-image.ts";

const out = process.argv[2] ?? "runs/agent-image/context";
const sdk = readFileSync("node_modules/agents/dist/harness/container/index.js", "utf8");
const sdkVersion = JSON.parse(readFileSync("node_modules/agents/package.json", "utf8")).version;
if (sdkVersion !== "0.34.1") throw new Error(`agents ${sdkVersion}: the image entrypoint was verified against 0.34.1 only`);
// The daemon the managed route would write to /opt/harness/daemon.mjs, byte for byte.
const at = sdk.indexOf("const DAEMON_SOURCE = ") + "const DAEMON_SOURCE = ".length;
let i = at + 1; while (sdk[i] !== '"') { if (sdk[i] === "\\") i++; i++; }
const daemon = JSON.parse(sdk.slice(at, i + 1));
const daemonVersion = /const DAEMON_VERSION = "([0-9a-f]+)"/.exec(sdk)[1];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/daemon.mjs`, daemon);
writeFileSync(`${out}/apt.txt`, APT.join("\n") + "\n");
writeFileSync(`${out}/pip.txt`, PIP.join("\n") + "\n");
writeFileSync(`${out}/xlsx-skill-fix.py`, XLSX_SKILL_FIX);
const summary = { sdk: sdkVersion, daemonVersion, daemonSha256: createHash("sha256").update(daemon).digest("hex"), claudeCode: CLAUDE_CODE_VERSION, docxNpm: DOCX_NPM,
  documentSkillsCommit: DOCUMENT_SKILLS_COMMIT, roles: {} };
for (const role of ["writer", "judge"]) {
  const skills = taskSkillsFor(role);
  for (const [id, text] of skills) { mkdirSync(`${out}/skills/${role}/${id}`, { recursive: true }); writeFileSync(`${out}/skills/${role}/${id}/SKILL.md`, text); }
  const manifest = { schema: "mira.agent-image/1", role, skillsSha256: await skillsDigest(role), skills: skills.map(([id]) => id), claudeCode: CLAUDE_CODE_VERSION,
    daemonVersion, documentSkillsCommit: DOCUMENT_SKILLS_COMMIT };
  writeFileSync(`${out}/manifest-${role}.json`, JSON.stringify(manifest) + "\n");
  summary.roles[role] = { skillsSha256: manifest.skillsSha256, skills: manifest.skills };
}
console.log(JSON.stringify(summary, null, 1));
console.log(`\nMIRA_AGENT_IMAGE_SKILLS=${JSON.stringify({ writer: summary.roles.writer.skillsSha256, judge: summary.roles.judge.skillsSha256 })}`);
