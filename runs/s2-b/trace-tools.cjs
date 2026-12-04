// Read-only summary of tool calls in a trace. usage: node runs/s2-b/trace-tools.cjs <trace.jsonl>
const fs = require("fs");
const txt = fs.readFileSync(process.argv[2], "utf8");
const cnt = {};
txt.split("\n").forEach((l, i) => {
  let j; try { j = JSON.parse(l); } catch { return; }
  const c = j.message?.content; if (!Array.isArray(c)) return;
  for (const b of c) {
    if (b.type === "tool_use") { cnt[b.name] = (cnt[b.name] || 0) + 1; console.log(i + 1, b.name, JSON.stringify(b.input).slice(0, 300)); }
    if (b.type === "tool_result" && b.is_error) console.log(i + 1, "TOOL RESULT is_error");
  }
});
console.log(cnt);
console.log([...new Set(txt.match(/https?:\/\/[^\s"\\]+/g) || [])]);
