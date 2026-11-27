# Echo-only diagnostic (NO MODEL, NO CREDENTIALS). Points the real Claude Code CLI at a localhost stub that records the
# request it would have sent and answers with an error, so the fixed context (system prompt, tool definitions, Skill
# listing) can be measured without any model call. Flags and env mirror the daemon's claude-code preset.
# Usage: python3 -I diag-capture.py <append_system_prompt_file> [disallowed-tools csv]
import json, os, shutil, subprocess, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

captured = []

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def _reply(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code); self.send_header("content-type", "application/json"); self.send_header("content-length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_POST(self):
        n = int(self.headers.get("content-length") or 0)
        body = self.rfile.read(n)
        try:
            captured.append({"path": self.path, "json": json.loads(body)})
        except Exception:
            captured.append({"path": self.path, "json": None})
        self._reply(400, {"type": "error", "error": {"type": "invalid_request_error", "message": "capture stub: no model"}})
    def do_GET(self):
        self._reply(404, {"type": "error", "error": {"type": "not_found_error", "message": "stub"}})

srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

src_home = "/home/agent"
home = "/tmp/mira-diag/home"
shutil.rmtree(home, ignore_errors=True)
shutil.copytree(src_home, home, symlinks=True, ignore=shutil.ignore_patterns(".harness", ".npm", ".cache"))
append = open(sys.argv[1], encoding="utf8").read()
argv = ["claude", "-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--dangerously-skip-permissions",
        "--model", "claude-sonnet-5-5", "--append-system-prompt", append, "--disallowedTools", (sys.argv[2] if len(sys.argv) > 2 else "WebFetch,WebSearch"), "--max-turns", "1"]
env = {"PATH": os.environ.get("PATH", ""), "HOME": home, "DISABLE_AUTOUPDATER": "1", "CLAUDE_CODE_MAX_RETRIES": "0",
       "ANTHROPIC_BASE_URL": f"http://127.0.0.1:{port}", "ANTHROPIC_API_KEY": "harness-egress"}
try:
    p = subprocess.run(argv, input="capture", capture_output=True, text=True, timeout=90, cwd=os.environ.get("DIAG_CWD", "/workspace"), env=env)
    rc, tail = p.returncode, (p.stdout + p.stderr)[-300:]
except Exception as e:
    rc, tail = None, f"{type(e).__name__}: {e}"

def size(x):
    return len(json.dumps(x, ensure_ascii=False))

reqs = []
for c in captured:
    j = c["json"] or {}
    tools = j.get("tools") or []
    reqs.append({"path": c["path"], "model": j.get("model"), "n_tools": len(tools), "system_bytes": size(j.get("system")), "tools_bytes": size(tools),
                 "messages_bytes": size(j.get("messages")), "tool_names": [t.get("name") for t in tools]})
main = max((c for c in captured if c["json"]), key=lambda c: len((c["json"] or {}).get("tools") or []), default=None)
out = {"cli_rc": rc, "cli_tail": tail, "n_requests": len(captured), "requests": reqs}
if main:
    j = main["json"]
    out["tool_sizes"] = sorted(((t.get("name"), size(t)) for t in j.get("tools") or []), key=lambda x: -x[1])
    sysb = j.get("system")
    out["system_blocks"] = [len(b.get("text", "")) if isinstance(b, dict) else len(str(b)) for b in sysb] if isinstance(sysb, list) else [len(str(sysb))]
    text = json.dumps(j, ensure_ascii=False)
    out["skill_names_in_request"] = {n: (n in text) for n in ["docx", "pdf", "xlsx", "protocol-deviation-report", "document-edit-smoke", "diag-project-skill"]}
    out["has_Skill_tool"] = any(t.get("name") == "Skill" for t in j.get("tools") or [])
    out["full_request"] = j
print(json.dumps(out, ensure_ascii=False))
