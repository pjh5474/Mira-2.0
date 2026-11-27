# Read-only summary of Claude Code session logs (JSONL): tool calls with durations, image results, per-message usage.
# Usage: python3 trace.py <session.jsonl>...   Prints one line per event, then a SUMMARY line per file.
import json, sys
from datetime import datetime

P = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
for f in sys.argv[1:]:
    seen, open_, first, last, tools = {}, {}, None, None, {}
    for line in open(f, encoding="utf8", errors="replace"):
        try:
            o = json.loads(line)
        except Exception:
            continue
        ts = o.get("timestamp") or ""
        m = o.get("message") or {}
        c = m.get("content")
        if ts:
            first = first or ts
            last = ts
        if not isinstance(c, list):
            continue
        for b in c:
            if not isinstance(b, dict):
                continue
            t = b.get("type")
            if t == "tool_use":
                open_[b.get("id")] = (ts, b.get("name"))
                tools[b.get("name")] = tools.get(b.get("name"), 0) + 1
                print(ts[11:23], "TOOL", b.get("name"), json.dumps(b.get("input"), ensure_ascii=False)[:200])
            elif t == "tool_result":
                inner = b.get("content")
                img = isinstance(inner, list) and any(isinstance(x, dict) and x.get("type") == "image" for x in inner)
                st = open_.pop(b.get("tool_use_id"), None)
                dt = round(P(ts) - P(st[0]), 2) if st and ts and st[0] else None
                print(ts[11:23], "RESULT", st[1] if st else "?", "took_s", dt, "IMAGE" if img else "", "ERROR" if b.get("is_error") else "")
            elif t == "text" and m.get("role") == "assistant":
                print(ts[11:23], "SAY", b.get("text", "")[:160].replace("\n", " "))
        u, mid = m.get("usage"), m.get("id")
        if u and mid:
            seen[mid] = (ts, u)
    for mid, (ts, u) in seen.items():
        print(ts[11:23], "USAGE", mid[-6:], "in", u.get("input_tokens"), "out", u.get("output_tokens"), "cache_read", u.get("cache_read_input_tokens"), "cache_create", u.get("cache_creation_input_tokens"))
    print("SUMMARY", f, "first", first, "last", last, "span_s", round(P(last) - P(first), 1) if first and last else None, "model_messages", len(seen), "tools", json.dumps(tools))
