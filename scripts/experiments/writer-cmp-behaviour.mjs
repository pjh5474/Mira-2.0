// Writer comparison (writer-cmp-1): offline execution-behaviour summary of one Claude Code session trace (session-<n>.jsonl). No network.
//   node scripts/experiments/writer-cmp-behaviour.mjs <session-0.jsonl> [--json out.json]
// Reports: model, effort if recorded, Skills offered and invoked, the input files each tool call touched, extraction and writing commands,
// render (soffice/pdftoppm) and validation steps, which rendered pages were viewed, edits after the first viewed render, whether pages were
// viewed again after the last edit, final stop reason, and the CLI's own usage and cost record.
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2];
if (!file) { console.error("usage: writer-cmp-behaviour.mjs <session.jsonl> [--json out]"); process.exit(2); }
const L = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const blocks = (r) => (Array.isArray(r.message?.content) ? r.message.content : []);
const INPUTS = ["TPL-MON-007-02", "CS-MON-007", "Monitoring-Plan", "IMV3_CRA-visit-notes", "IMV2_Follow-up-letter", "Action-item-tracker", "Protocol_v2.0", "Protocol_v3.0", "request.md"];
const globs = { "TPL*": ["TPL-MON-007-02"], "CS-*": ["CS-MON-007"], "WRN*IMV3*": ["IMV3_CRA-visit-notes"], "WRN*IMV2*": ["IMV2_Follow-up-letter"], "WRN-204_Protocol*": ["Protocol_v2.0", "Protocol_v3.0"],
  "*.pdf": ["CS-MON-007", "Monitoring-Plan", "Protocol_v2.0", "Protocol_v3.0"], "*.xlsx": ["Action-item-tracker"], "*.docx": ["TPL-MON-007-02", "IMV3_CRA-visit-notes", "IMV2_Follow-up-letter"], "*Tracker*": ["Action-item-tracker"], "*tracker*": ["Action-item-tracker"], "*Plan*": ["Monitoring-Plan"] };
const touched = (text) => {
  const s = new Set(INPUTS.filter((k) => text.includes(k)));
  for (const [g, ks] of Object.entries(globs)) if (text.includes(g)) ks.forEach((k) => s.add(k));
  return [...s];
};

const assistant = L.filter((r) => r.type === "assistant");
const models = [...new Set(assistant.map((r) => r.message?.model).filter(Boolean))];
const stops = assistant.map((r) => r.message?.stop_reason).filter(Boolean);
const listing = L.find((r) => r.type === "attachment" && r.attachment?.type === "skill_listing")?.attachment?.content ?? "";
const offered = [...listing.matchAll(/^- ([a-z0-9-]+):/gm)].map((m) => m[1]);
const steps = [];
for (const r of assistant) for (const b of blocks(r)) {
  if (b.type === "text" && b.text.trim()) steps.push({ t: r.timestamp, kind: "say", text: b.text.trim().slice(0, 400) });
  if (b.type !== "tool_use") continue;
  const cmd = b.name === "Bash" ? b.input.command : b.name === "Skill" ? b.input.skill : b.input.file_path ?? JSON.stringify(b.input);
  const tags = [];
  if (b.name === "Bash") {
    if (/pdftotext|markitdown|docx2txt|openpyxl|pandas|unzip -p|zipfile|cat request\.md|xml/.test(cmd) && !/soffice/.test(cmd)) tags.push("extract");
    if (/cat > [^ ]*\.py|python3 [^|]*build|document\.xml.*write|writestr|ZipFile\([^)]*'w'/.test(cmd)) tags.push("write");
    if (/soffice|libreoffice/.test(cmd)) tags.push("render");
    if (/pdftoppm|pdftocairo|convert .*\.png|\.jpg/.test(cmd)) tags.push("rasterize");
    if (/validate|ooxml/.test(cmd)) tags.push("validate");
    if (/sed -i|\.replace\(|re\.sub/.test(cmd) && steps.some((s) => s.tags?.includes("view"))) tags.push("edit-after-view");
    if (/notes\.md|required-content/.test(cmd)) tags.push("notes");
  }
  if (b.name === "Read" && /\.(png|jpe?g)$/i.test(cmd)) tags.push("view");
  if (b.name === "Skill") tags.push("skill");
  steps.push({ t: r.timestamp, kind: b.name, id: b.id, tags, inputs: touched(cmd ?? ""), cmd: String(cmd).slice(0, 300) });
}
const views = steps.filter((s) => s.tags?.includes("view"));
const edits = steps.filter((s) => !s.tags?.includes("notes") && (s.tags?.includes("edit-after-view") || (views.length && s.t > views[0].t && s.tags?.includes("write"))));
const lastEdit = edits.at(-1);
const viewedAfterLastEdit = lastEdit ? views.some((v) => v.t > lastEdit.t) : null;
const renders = steps.filter((s) => s.tags?.includes("render"));
const cs = L.find((r) => r.type === "cost-state");
const effort = (() => { const s = JSON.stringify(L.filter((r) => r.type !== "attachment")); const m = s.match(/"effort(?:Level)?"\s*:\s*"?([a-z]+)/i); return m ? m[1] : null; })();
const out = {
  file, models, effortRecorded: effort, cliVersion: assistant[0]?.version ?? null,
  messages: assistant.filter((r, i, a) => a.findIndex((x) => x.message?.id === r.message?.id) === i).length,
  finalStopReason: stops.at(-1) ?? null,
  first: L.find((r) => r.timestamp)?.timestamp, last: [...L].reverse().find((r) => r.timestamp)?.timestamp,
  skillsOffered: offered, skillsInvoked: steps.filter((s) => s.kind === "Skill").map((s) => s.cmd),
  monitoringFollowUpOffered: offered.includes("monitoring-follow-up"),
  toolCounts: steps.filter((s) => s.kind !== "say").reduce((a, s) => ({ ...a, [s.kind]: (a[s.kind] ?? 0) + 1 }), {}),
  inputsTouched: [...new Set(steps.flatMap((s) => s.inputs ?? []))].sort(), inputsNeverTouched: INPUTS.filter((k) => !steps.some((s) => s.inputs?.includes(k))),
  renders: renders.length, pagesViewed: views.map((v) => v.cmd), editsAfterFirstView: edits.length, viewedAgainAfterLastEdit: viewedAfterLastEdit,
  cli: cs ? { totalCostUSD: cs.totalCostUSD, totalDurationMs: cs.totalDuration, apiMs: cs.totalAPIDuration, toolMs: cs.totalToolDuration, modelUsage: cs.modelUsage } : null,
  steps,
};
const j = process.argv.indexOf("--json");
if (j > 0) writeFileSync(process.argv[j + 1], JSON.stringify(out, null, 2) + "\n");
const { steps: _s, ...summary } = out;
console.log(JSON.stringify(summary, null, 1));
for (const s of steps) console.log(s.t?.slice(11, 19), s.kind.padEnd(5), (s.tags ?? []).join(",").padEnd(22), (s.inputs ?? []).join(" ").slice(0, 60), "|", (s.cmd ?? s.text).replace(/\s+/g, " ").slice(0, 110));
