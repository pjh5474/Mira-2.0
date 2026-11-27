# Echo-only / template-build diagnostic (no model). Reports, as NAMES AND PATHS ONLY (never values), what a container carries:
# credential-looking environment variable names (this process and the daemon, when readable), other runs' directories, session logs,
# and files containing credential-looking strings. Used to show a seeded container holds no credentials, previous task data or history.
# Usage: python3 -I diag-isolation.py <this_run_id or "-">
import json, os, re, socket, sys

run_id = sys.argv[1] if len(sys.argv) > 1 else "-"
SUSPECT_ENV = re.compile(r"KEY|TOKEN|SECRET|ANTHROPIC|PASSWORD|AI_GATEWAY|CLOUDFLARE|^CF_", re.I)
out = {"hostname": socket.gethostname(), "uid": os.getuid(), "run_id": run_id}

out["env_names_suspect_self"] = sorted(k for k in os.environ if SUSPECT_ENV.search(k))
daemon = {}
for pid in os.listdir("/proc"):
    if not pid.isdigit():
        continue
    try:
        cmd = open(f"/proc/{pid}/cmdline", "rb").read().replace(b"\0", b" ").decode("utf8", "replace")
        if "daemon.mjs" in cmd:
            env = open(f"/proc/{pid}/environ", "rb").read().split(b"\0")
            daemon[pid] = sorted(e.split(b"=", 1)[0].decode() for e in env if e and SUSPECT_ENV.search(e.split(b"=", 1)[0].decode()))
    except Exception as e:
        daemon[pid] = f"unreadable: {type(e).__name__}"
out["env_names_suspect_daemon"] = daemon

def ls(path):
    try:
        return sorted(os.listdir(path))
    except Exception as e:
        return f"unreadable: {type(e).__name__}"

out["workspace"] = ls("/workspace")
out["workspace_runs"] = ls("/workspace/runs")
out["other_runs_present"] = [r for r in (out["workspace_runs"] if isinstance(out["workspace_runs"], list) else []) if r != run_id]
out["home_agent"] = ls("/home/agent")
out["harness_sessions"] = ls("/home/agent/.harness/sessions")
logs = []
for root in ("/home", "/root", "/workspace", "/tmp"):
    for dp, ds, fs in os.walk(root):
        ds[:] = [d for d in ds if d not in ("node_modules", ".npm", ".cache", ".git", "skills")]
        for f in fs:
            if f.endswith(".jsonl"):
                logs.append(os.path.join(dp, f))
out["session_logs"] = logs[:20]

PAT = re.compile(rb"sk-ant-[A-Za-z0-9_-]{10,}|Bearer [A-Za-z0-9._-]{24,}")  # secret-shaped values only (header NAMES in code are not secrets)
hits = []
for root in ("/home", "/workspace", "/opt/harness", "/root", "/etc/environment"):
    for dp, ds, fs in os.walk(root):
        ds[:] = [d for d in ds if d not in ("node_modules", ".npm", ".cache", ".git", "skills")]
        for f in fs:
            p = os.path.join(dp, f)
            try:
                if os.path.getsize(p) > 3_000_000 or os.path.islink(p):
                    continue
                if PAT.search(open(p, "rb").read()):
                    hits.append(p)
            except Exception:
                pass
out["files_with_credential_like_strings"] = hits[:20]
try:
    out["setup_marker_present"] = os.path.isfile("/opt/mira-setup-id")
except Exception:
    out["setup_marker_present"] = None
print(json.dumps(out, ensure_ascii=False, indent=1))
