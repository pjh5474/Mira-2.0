"""Offline check: extract the BRIEF.md text the Writer saw from the session trace and compare its
'Instructions from the CRA' section with the prepared instructions file. Read-only.
usage: python -I brief-check.py <trace.jsonl> <instructions.txt> <out-brief.md>"""
import sys, json, hashlib, re

trace, ins_path, out = sys.argv[1:4]
expected = open(ins_path, encoding='utf-8', newline='').read()
found = None
for line in open(trace, encoding='utf-8'):
    try:
        ev = json.loads(line)
    except Exception:
        continue
    stack = [ev]
    while stack and found is None:
        x = stack.pop()
        if isinstance(x, dict):
            stack.extend(x.values())
        elif isinstance(x, list):
            stack.extend(x)
        elif isinstance(x, str) and '## Instructions from the CRA' in x:
            found = x
    if found:
        break
if not found:
    print('FAIL brief not found in trace'); sys.exit(1)
start = found.index('# Run ')
brief = found[start:]
open(out, 'w', encoding='utf-8', newline='').write(brief)
m = re.search(r'## Instructions from the CRA\n(.*)\n\n## Authorized input files', brief, re.S)
got = m.group(1)
h = lambda s: hashlib.sha256(s.encode('utf-8')).hexdigest()
print('recorded instructions', len(got), 'chars', h(got))
print('prepared instructions', len(expected), 'chars', h(expected))
print('PASS instructions identical' if got == expected else 'FAIL instructions differ')
inputs = re.findall(r'^- (.+?) \((\d+) bytes, sha256 ([0-9a-f]{12})', brief, re.M)
print('brief lists', len(inputs), 'inputs')
