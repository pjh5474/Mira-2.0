// Feasibility of candidate B: Messages API + code execution + Anthropic docx skill, one SYNTHETIC request, retrieve the DOCX to the host.
import "./env.mjs";
import Anthropic from "@anthropic-ai/sdk";
import { mkdirSync, writeFileSync } from "node:fs";
const model = process.argv[2] ?? "claude-sonnet-5-5";
const client = new Anthropic();
const t0 = Date.now();
const response = await client.messages.create({
	model,
	max_tokens: 8000,
	container: { skills: [{ type: "anthropic", skill_id: "docx", version: "latest" }] },
	tools: [{ type: "code_execution_20250825", name: "code_execution" }],
	messages: [{ role: "user", content: "합성 테스트입니다. 한국어로 '위반 사례 보고서 시험본' 제목, 2열 표(항목 | 내용) 3행(대상자 번호 | 00-000, 발생일 | 2032-01-01, 비고 | 시험)을 가진 편집 가능한 DOCX를 만들고, 가능하면 PDF/이미지로 렌더링해 한글이 깨지지 않았는지 확인한 뒤, 렌더링 도구가 있었는지 없었는지 한 줄로 알려 주세요." }],
});
const seconds = (Date.now() - t0) / 1000;
mkdirSync("runs/feasibility-b", { recursive: true });
const ids = [];
for (const b of response.content) if (b.type === "bash_code_execution_tool_result" && b.content.type === "bash_code_execution_result") for (const o of b.content.content) if (o.file_id) ids.push(o.file_id);
for (const id of ids) {
	const meta = await client.files.retrieveMetadata(id);
	const res = await client.files.download(id);
	const bytes = Buffer.from(await res.arrayBuffer());
	writeFileSync(`runs/feasibility-b/${meta.filename}`, bytes);
	console.log("downloaded", meta.filename, bytes.length);
}
console.log(JSON.stringify({ model: response.model, stop: response.stop_reason, seconds, usage: response.usage, container: response.container?.id }));
console.log(response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n"));
