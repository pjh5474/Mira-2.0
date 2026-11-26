// Candidate B: Messages API + code execution + Anthropic document Skills + the CRA task Skill (custom Skill upload), inputs through the Files API.
// Usage: node scripts/run-b.mjs <run-dir from stage-run.mjs> [model] [label]
import "./env.mjs";
import Anthropic, { toFile } from "@anthropic-ai/sdk";
import { createReadStream, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [dir, model = "claude-sonnet-5-5", label = "B"] = process.argv.slice(2);
const MAX_ROUNDS = 12;
const client = new Anthropic();
const t0 = Date.now();
const prompt = readFileSync(join(dir, "prompt.md"), "utf8");

// task Skill (custom): uploaded fresh, the id and version recorded
const taskDir = join(dir, ".claude", "skills", "protocol-deviation-report");
const skill = await client.skills.create({
	display_title: `pd-report-${label}-${Date.now()}`,
	files: await Promise.all(readdirSync(taskDir).map(async (f) => toFile(createReadStream(join(taskDir, f)), `protocol-deviation-report/${f}`))),
});
// sources: the exact files of the run directory, as uploaded
const inputs = readdirSync(join(dir, "inputs")).sort();
const uploads = [];
for (const name of inputs) uploads.push({ name, id: (await client.files.upload({ file: await toFile(createReadStream(join(dir, "inputs", name)), name) })).id });

const container = { skills: [{ type: "anthropic", skill_id: "docx", version: "latest" }, { type: "anthropic", skill_id: "pdf", version: "latest" }, { type: "anthropic", skill_id: "xlsx", version: "latest" }, { type: "custom", skill_id: skill.id, version: "latest" }] };
const tools = [{ type: "code_execution_20250825", name: "code_execution" }];
const messages = [{ role: "user", content: [{ type: "text", text: `${prompt}\n\nUse the protocol-deviation-report skill. The attached files are in the container; D11 is the blank institutional template to fill. Write the deliverables as files into the directory named by the environment variable $OUTPUT_DIR (files are captured only from there; this replaces the outputs/ folder named in the skill).` }, ...uploads.map((u) => ({ type: "container_upload", file_id: u.id }))] }];
const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const fileIds = new Set();
const transcript = [];
let last, rounds = 0, containerId;
for (; rounds < MAX_ROUNDS; ) {
	rounds++;
	last = await client.messages.stream({ model, max_tokens: 32000, container: containerId ? { ...container, id: containerId } : container, tools, messages }).finalMessage();
	containerId = last.container?.id ?? containerId;
	usage.input += last.usage.input_tokens; usage.output += last.usage.output_tokens; usage.cacheRead += last.usage.cache_read_input_tokens ?? 0; usage.cacheWrite += last.usage.cache_creation_input_tokens ?? 0;
	transcript.push(last.content);
	const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") { if (typeof v.file_id === "string") fileIds.add(v.file_id); Object.values(v).forEach(walk); } };
	walk(last.content);
	if (last.stop_reason !== "pause_turn") break;
	messages.push({ role: "assistant", content: last.content });
}
const seconds = Math.round((Date.now() - t0) / 100) / 10;
const out = join(dir, "outputs");
mkdirSync(out, { recursive: true });
const artifacts = [];
for (const id of fileIds) {
	const meta = await client.files.retrieveMetadata(id);
	if (meta.downloadable === false) continue;
	const bytes = Buffer.from(await (await client.files.download(id)).arrayBuffer());
	writeFileSync(join(out, meta.filename), bytes);
	artifacts.push({ name: meta.filename, bytes: bytes.length });
}
const text = last.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
writeFileSync(join(dir, "final-message.md"), text);
writeFileSync(join(dir, "transcript.json"), JSON.stringify(transcript));
writeFileSync(join(dir, "result.json"), JSON.stringify({ label, runtime: "B: Messages API + code execution + Skills", model: last.model, stopReason: last.stop_reason, rounds, seconds, usage, taskSkill: { id: skill.id, version: skill.latest_version_id }, container: containerId, artifacts, note: "cost not computed here: token counts only" }, null, 2));
console.log(JSON.stringify({ model: last.model, stop: last.stop_reason, rounds, seconds, usage, artifacts }));
