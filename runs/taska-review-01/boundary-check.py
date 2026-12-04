"""Offline mechanical boundary check of the review run trace (read-only).
Lists every tool call, Skill invocation and absolute path referenced in tool inputs, and flags:
Skills other than document-review/docx/pdf/xlsx (custom-document-task expected), any document-revision,
network tools, and paths outside the run folder or Skill folders.
usage: python -I boundary-check.py <trace.jsonl> <runId>"""
import sys, json, re, collections

trace, run = sys.argv[1:3]
ALLOWED_SKILLS = {'document-review', 'docx', 'pdf', 'xlsx'}
EXPECTED_TASK = 'custom-document-task'
NETWORK_TOOLS = {'WebFetch', 'WebSearch'}
run_root = f'/workspace/runs/{run}'
tools = collections.Counter()
skills = []
flags = []
paths = collections.Counter()
calls = []
for line in open(trace, encoding='utf-8'):
    try:
        ev = json.loads(line)
    except Exception:
        continue
    if ev.get('type') != 'assistant':
        continue
    for block in ev.get('message', {}).get('content', []) or []:
        if not isinstance(block, dict) or block.get('type') != 'tool_use':
            continue
        name, inp = block.get('name'), block.get('input', {})
        tools[name] += 1
        text = json.dumps(inp, ensure_ascii=False)
        calls.append((name, text[:300]))
        if name == 'Skill':
            s = inp.get('skill')
            skills.append(s)
            if s != EXPECTED_TASK and s not in ALLOWED_SKILLS:
                flags.append(f'Skill not allowed: {s}')
        if name in NETWORK_TOOLS:
            flags.append(f'network tool: {name}')
        if re.search(r'\b(curl|wget|pip install|npm install|git clone|https?://)', text):
            flags.append(f'possible network use in {name}: {text[:200]}')
        if 'document-revision' in text:
            flags.append(f'document-revision referenced in {name}')
        for p in re.findall(r'(/(?:[A-Za-z0-9._@*$-]+/)*[A-Za-z0-9._@*$-]+)', text):
            if not p.startswith('/') or p.count('/') < 2:
                continue
            paths[p] += 1
def allowed_path(p):
    return (p.startswith(run_root) or p.startswith('/workspace/runs/' + run[:4]) or '/skills/' in p or p.startswith('/tmp') or
            p.startswith('/usr/') or p.startswith('/bin/') or p.startswith('/dev/null') or p.startswith('/opt/'))
outside = [p for p in paths if not allowed_path(p)]
print('tool calls:', dict(tools))
print('Skills invoked:', skills)
print('paths outside run folder / Skill folders / system dirs:', outside or 'none')
print('FLAGS:', flags or 'none')
print('--- calls')
for n, t in calls:
    print(n, t)
