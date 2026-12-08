"""Mechanical verification of the Task A Standalone Review output (offline, read-only).

Checks ONLY mechanical properties. A quote found in a cited source does not establish that the source
supports the finding; that semantic judgement is left to the independent evaluators.

usage: python -I mechanical-verify.py > mechanical-verification.json
"""
import json, re, subprocess, sys, hashlib, unicodedata, os
from pathlib import Path
import openpyxl, docx

ROOT = Path(r'C:\Users\user\Documents\nomadcoders\Mira')
RUN = ROOT / 'runs' / 'taska-review-01'
PACKET = Path(r'C:\Users\user\Documents\independent-eval\NLX-441-202\task-a-agent-input')
UNDER = RUN / 'prepared' / 'documents-under-review'
OUT = RUN / 'artifacts' / 'review'

def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()

def norm(s):
    s = unicodedata.normalize('NFKC', s)
    s = s.replace('\u2019', "'").replace('\u2018', "'").replace('\u201c', '"').replace('\u201d', '"')
    s = s.replace('\u2013', '-').replace('\u2014', '-').replace('\u2212', '-').replace('\u00a0', ' ')
    return re.sub(r'\s+', ' ', s).strip().lower()

def pdf_text(p):
    out = []
    for mode in (['-layout'], []):
        out.append(subprocess.run([r'C:\Program Files\Git\ucrt64\bin\pdftotext.exe', '-enc', 'UTF-8', *mode, str(p), '-'], capture_output=True, check=True).stdout.decode('utf-8'))
    return out

def xlsx_text(p):
    wb = openpyxl.load_workbook(p, data_only=True)
    rows = []
    for ws in wb.worksheets:
        rows.append(f'[sheet] {ws.title}')
        for r in ws.iter_rows(values_only=True):
            cells = ['' if v is None else str(v.date() if hasattr(v, 'date') and v.__class__.__name__ == 'datetime' and v.hour == 0 and v.minute == 0 else v) for v in r]
            if any(cells):
                rows.append(' | '.join(cells))
    return ['\n'.join(rows)], rows

def docx_text(p):
    d = docx.Document(p)
    parts = [para.text for para in d.paragraphs]
    for t in d.tables:
        for row in t.rows:
            seen = []
            for c in row.cells:
                if c.text not in seen:
                    seen.append(c.text)
            parts.append(' | '.join(seen))
    for s in d.sections:
        for hf in (s.header, s.footer):
            parts += [para.text for para in hf.paragraphs]
            for t in hf.tables:
                for row in t.rows:
                    parts.append(' | '.join(c.text for c in row.cells))
    return ['\n'.join(parts)], parts

def locate(name):
    for base in (PACKET, UNDER):
        if (base / name).exists():
            return base / name
    return None

cache = {}
def texts(name):
    if name in cache:
        return cache[name]
    p = locate(name)
    if p is None:
        cache[name] = None
    elif p.suffix == '.pdf':
        t = pdf_text(p); cache[name] = (t, [l for x in t for l in x.splitlines()])
    elif p.suffix == '.xlsx':
        cache[name] = xlsx_text(p)
    elif p.suffix == '.docx':
        cache[name] = docx_text(p)
    else:
        cache[name] = None
    return cache[name]

def quote_status(name, quote):
    t = texts(name)
    if t is None:
        return 'source-not-found', []
    full = [norm(x) for x in t[0]]
    q = norm(quote)
    if any(q in f for f in full):
        return 'exact', []
    # strip surrounding quotation marks / ellipses
    q2 = q.strip('"\' .')
    if q2 and any(q2 in f for f in full):
        return 'exact-trimmed', []
    parts = [norm(x).strip('"\' ') for x in re.split(r'\s*\|\s*|;\s*|\.\.\.|\u2026', quote) if norm(x).strip('"\' ')]
    if len(parts) > 1:
        found = [p for p in parts if any(p in f for f in full)]
        if len(found) == len(parts):
            return 'composite-all-parts-found', parts
        return 'composite-partial', [p for p in parts if p not in found]
    return 'not-found', []

def location_anchor(name, loc, quote):
    """Mechanical anchor check for a cited source location: section numbers, row keys, sheet names or
    headings named in the location string must occur in the source text. Reports which tokens were found."""
    t = texts(name)
    if t is None:
        return {'status': 'source-not-found'}
    full = norm(t[0][0] if len(t[0]) == 1 else '\n'.join(t[0]))
    tokens = re.findall(r'\b\d+(?:\.\d+)+\b|\b104-\d{3}\b|\bA-\d+[a-h]?\b', loc)
    words = [w for w in re.findall(r'"([^"]+)"', loc)]
    checks = {}
    for tok in tokens + words:
        checks[tok] = norm(tok) in full
    if not checks:
        return {'status': 'no-mechanical-anchor', 'location': loc}
    return {'status': 'all-anchors-found' if all(checks.values()) else 'some-anchors-missing', 'anchors': checks}

def artifact_location(name, loc):
    t = texts(name)
    if t is None:
        return {'status': 'artifact-not-found'}
    full = norm('\n'.join(t[0]))
    secs = re.findall(r'Section (\d+)', loc)
    headings = {}
    lines = [norm(x) for x in t[1]]
    for s in sorted(set(secs)):
        headings[f'Section {s}'] = any(re.match(rf'^{s}[\.\s]', l) for l in lines)
    named = re.findall(r'"([^"]+)"', loc)
    for n in named:
        headings[n] = norm(n) in full
    if not headings:
        return {'status': 'no-mechanical-anchor', 'location': loc}
    return {'status': 'all-anchors-found' if all(headings.values()) else 'some-anchors-missing', 'anchors': headings}


def xlsx_row_scope(name, loc, quote):
    """For spreadsheet evidence: find rows matching the row key named in the location and check that each
    date or number in the quote occurs in one of those rows (cell values, not formatting)."""
    if not name.endswith('.xlsx'):
        return None
    t = texts(name)
    if t is None:
        return {'status': 'source-not-found'}
    m = re.search(r'rows? (.+?)(?:$|,| and | Week)', loc)
    keys = re.findall(r'104-\d{3}', loc) or ([m.group(1).strip()] if m else [])
    if not keys:
        return {'status': 'no-row-key'}
    rows = [norm(r) for r in t[1]]
    hit = [r for r in rows if any(norm(k) in r or all(w in r for w in norm(k).split()[:2]) for k in keys)]
    vals = re.findall(r'\d{4}-\d{2}-\d{2}|week \d+', norm(quote))
    if not hit:
        return {'status': 'row-key-not-found', 'keys': keys}
    found = {v: any(v in r for r in hit) for v in vals}
    return {'status': 'row-values-found' if all(found.values()) else 'row-values-missing', 'keys': keys, 'rowsMatched': len(hit), 'values': found}

def claim_quotes(name, claim):
    """Strings quoted inside the finding's claim must occur in the artifact under review."""
    out = {}
    for n in [x.strip() for x in name.split(';')]:
        t = texts(n)
        if t is None:
            continue
        full = norm(' '.join(t[0]))
        for q in re.findall(r'"([^"]{6,})"|“([^”]{6,})”', claim):
            q = q[0] or q[1]
            out[q] = out.get(q, False) or norm(q) in full
    return out

report = {'scope': 'mechanical only; quote presence does not establish semantic support', 'files': {}}
fj = json.loads((OUT / 'findings.json').read_text(encoding='utf-8'))
md = (OUT / 'findings.md').read_text(encoding='utf-8')
report['files'] = {p.name: sha(p) for p in sorted(OUT.iterdir())}

# --- schema
schema_errors = []
top = {'reviewedArtifacts': list, 'findings': list, 'verifiedOk': list, 'notChecked': list}
for k, typ in top.items():
    if not isinstance(fj.get(k), typ):
        schema_errors.append(f'top-level {k} missing or not {typ.__name__}')
extra_top = sorted(set(fj) - set(top))
CATS = {'evidence_correction', 'human_confirmation', 'missing_evidence', 'unresolved_contradiction', 'format_defect', 'submission_blocker'}
SEV = {'blocker', 'major', 'minor'}; CONF = {'high', 'medium', 'low'}
FKEYS = ['id', 'category', 'severity', 'confidence', 'artifact', 'location', 'claim', 'problem', 'evidence', 'recommendation']
reviewed = set(fj.get('reviewedArtifacts', []))
ids = []
for f in fj.get('findings', []):
    fid = f.get('id'); ids.append(fid)
    for k in FKEYS:
        if k not in f:
            schema_errors.append(f'{fid}: missing {k}')
    extra = set(f) - set(FKEYS)
    if extra:
        schema_errors.append(f'{fid}: extra keys {sorted(extra)}')
    if f.get('category') not in CATS: schema_errors.append(f'{fid}: category {f.get("category")}')
    if f.get('severity') not in SEV: schema_errors.append(f'{fid}: severity {f.get("severity")}')
    if f.get('confidence') not in CONF: schema_errors.append(f'{fid}: confidence {f.get("confidence")}')
    if f.get('artifact') not in reviewed: schema_errors.append(f'{fid}: artifact not in reviewedArtifacts')
    if not re.fullmatch(r'F-\d{2}', str(fid)): schema_errors.append(f'{fid}: id format')
    for e in f.get('evidence', []):
        if set(e) != {'file', 'location', 'quote'}:
            schema_errors.append(f'{fid}: evidence keys {sorted(e)}')
    for k in ('claim', 'problem', 'recommendation', 'location'):
        if not str(f.get(k, '')).strip(): schema_errors.append(f'{fid}: empty {k}')
if len(ids) != len(set(ids)): schema_errors.append('duplicate finding ids')
expected_reviewed = {p.name for p in UNDER.glob('*.docx')}
report['schema'] = {'errors': schema_errors, 'extraTopLevelKeys': extra_top,
                    'reviewedArtifactsEqualDocumentsUnderReview': reviewed == expected_reviewed,
                    'findingCount': len(ids), 'verifiedOk': len(fj.get('verifiedOk', [])), 'notChecked': len(fj.get('notChecked', []))}

# --- evidence and locations
rows = []
for f in fj['findings']:
    ev = []
    for e in f['evidence']:
        st, detail = quote_status(e['file'], e['quote'])
        ev.append({'file': e['file'], 'location': e['location'], 'quote': e['quote'], 'quoteStatus': st,
                   'detail': detail, 'locationCheck': location_anchor(e['file'], e['location'], e['quote']), 'rowScope': xlsx_row_scope(e['file'], e['location'], e['quote'])})
    rows.append({'id': f['id'], 'artifact': f['artifact'], 'artifactLocation': f['location'],
                 'artifactLocationCheck': {n.strip(): artifact_location(n.strip(), f['location']) for n in f['artifact'].split(';')}, 'claimQuotesInArtifact': claim_quotes(f['artifact'], f['claim']), 'evidence': ev})
report['findings'] = rows

# --- json/md consistency
mdc = {}
for f in fj['findings']:
    fid = f['id']
    m = re.search(rf'{re.escape(fid)}\b(.*?)(?=\n#+ |\n\*\*F-\d\d|\nF-\d\d|\Z)', md, re.S)
    seg = m.group(0) if m else ''
    mdc[fid] = {'presentInMd': bool(m), 'severityInMd': f['severity'] in seg.lower(),
                'evidenceFilesInMd': {e['file']: (e['file'] in seg or e['file'].split('-')[0] + '-' + e['file'].split('-')[1] in seg) for e in f['evidence']}}
md_ids = sorted(set(re.findall(r'\bF-\d{2}\b', md)))
report['jsonMdConsistency'] = {'perFinding': mdc, 'idsInMdOnly': sorted(set(md_ids) - set(ids)), 'idsInJsonOnly': sorted(set(ids) - set(md_ids))}
json.dump(report, sys.stdout, indent=1, ensure_ascii=False)
