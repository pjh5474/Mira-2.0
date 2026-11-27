# Deterministic, model-free verification of one generated DOCX against its blank template (run in the container after collection).
# "Hard" checks decide ok; "soft" checks are informational. A check with na=true could NOT be performed for this template (reported as
# limited verification, never as passed). Semantic correctness is NOT verified here: it needs a human or the Judge.
# Usage: python3 verify-docx.py <template.docx> <generated.docx> <validate.py>
import json, os, re, subprocess, sys, zipfile
import xml.etree.ElementTree as ET

template, generated, validate = sys.argv[1:4]
checks = []

def add(name, ok, hard, detail="", na=False):
    checks.append({"name": name, "pass": bool(ok), "hard": hard, "detail": str(detail)[:300], **({"na": True} if na else {})})

try:
    zt, zg = zipfile.ZipFile(template), zipfile.ZipFile(generated)
    add("zip package opens", True, True)
except Exception as e:
    add("zip package opens", False, True, e)
    print(json.dumps(checks)); sys.exit(0)

# 1. the docx Skill's own validator (XML schema + structure), comparing with the template
try:
    r = subprocess.run([sys.executable or "python3", validate, generated, "--original", template], capture_output=True, text=True, timeout=120, cwd=os.environ.get("MIRA_VERIFY_CWD", "/tmp"))
    add("docx Skill validation (validate.py)", r.returncode == 0 and "PASSED" in r.stdout, True, (r.stdout + r.stderr).strip().splitlines()[-1] if (r.stdout + r.stderr).strip() else "")
except Exception as e:
    add("docx Skill validation (validate.py)", False, True, f"{type(e).__name__}: {e}")

# 2. package structure
nt, ng = sorted(zt.namelist()), sorted(zg.namelist())
add("same package parts as the template", nt == ng, True, f"only in template: {sorted(set(nt)-set(ng))[:5]}; only in generated: {sorted(set(ng)-set(nt))[:5]}")
changed = [n for n in nt if n in ng and zt.read(n) != zg.read(n)]
add("parts changed besides word/document.xml (styles, numbering, settings)", set(changed) <= {"word/document.xml"}, False, changed[:8])
furniture = [n for n in changed if re.match(r"word/(header|footer)[0-9]*\.xml$", n)]
add("headers and footers unchanged (page furniture of the institutional form)", not furniture, True, furniture[:8])

dt = zt.read("word/document.xml").decode("utf8", "replace")
dg = zg.read("word/document.xml").decode("utf8", "replace")
tx = lambda x: re.findall(r"<w:t[^>]*>([^<]*)</w:t>", x)
sdt = re.compile(r"<w:sdt>.*?</w:sdt>", re.S)

# 3. content controls and text outside them (protected wording, headers, signature/institution-only cells that are plain table cells)
st, sg = len(sdt.findall(dt)), len(sdt.findall(dg))
add("same number of content controls as the template", st == sg, True, f"template {st}, generated {sg}")
if st:
    add("text outside content controls identical to the template (nothing added or removed around the form fields)", tx(sdt.sub("", dt)) == tx(sdt.sub("", dg)), True)
    skel = lambda x: re.sub(r"<w:t[^>]*>[^<]*</w:t>", "<w:t/>", sdt.sub("", x))
    add("XML skeleton outside content controls identical", skel(dt) == skel(dg), False)
else:
    skel = lambda x: re.sub(r"<w:t[^>]*>[^<]*</w:t>", "<w:t/>", x)
    add("template has no content controls: structure skeleton compared instead", skel(dt) == skel(dg), False, "text may legitimately change; added paragraphs/rows change the skeleton")
    add("table and paragraph counts equal the template", dt.count("<w:tbl>") == dg.count("<w:tbl>") and dt.count("<w:p>") + dt.count("<w:p ") == dg.count("<w:p>") + dg.count("<w:p "), False)
    add("text outside content controls compared with the template", True, False, "the template has no content controls: no text region can be treated as protected automatically", na=True)

# 4. cells that are not content controls and were empty in the template (signature, seal, institution-only areas) stay empty, compared
# CELL BY CELL (table, row, column). This only identifies protected areas when the template marks its fillable fields as content
# controls; in a plain-table form a fillable cell and a signature cell look the same, so the check cannot be hard there (reported na).
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
def _anc(parent, n):
    while n in parent:
        n = parent[n]
        yield n
def grid(x):
    root = ET.fromstring(x)
    parent = {c: p for p in root.iter() for c in p}
    in_cell = lambda n: any(a.tag == W + "tc" for a in _anc(parent, n))
    nested = any(in_cell(t) for t in root.iter(W + "tbl"))
    out = {}
    for ti, tbl in enumerate([t for t in root.iter(W + "tbl") if not in_cell(t)]):
        for ri, tr in enumerate(tbl.findall(W + "tr")):
            for ci, tc in enumerate(tr.findall(W + "tc")):
                out[(ti, ri, ci)] = (tc.find(".//" + W + "sdt") is not None, "".join(e.text or "" for e in tc.iter(W + "t")).strip())
    return out, nested
try:
    gt, nest_t = grid(dt)
    gg, nest_g = grid(dg)
    if nest_t or nest_g:
        add("protected cells compared cell by cell", True, False, "nested tables: cell identity comparison was not performed", na=True)
    else:
        same_shape = sorted(gt) == sorted(gg)
        add("table grid (tables, rows, cells) identical to the template", same_shape, bool(st), f"template {len(gt)} cells, generated {len(gg)}")
        protected = [k for k, (has_sdt, text) in gt.items() if not has_sdt and not text]
        touched = [k for k in protected if k in gg and gg[k][1]]
        if st:
            add("template-empty non-control cells (signature / institution-only areas) still empty, cell by cell", same_shape and not touched, True, f"{len(protected)} protected cells; filled: {touched[:5]}")
        else:
            add("protected fields cannot be identified: the template has no content controls (fillable and protected cells look alike)", not touched, False, f"{len(protected)} empty cells; filled: {touched[:5]}; human check required for signature and institution-only fields", na=True)
except Exception as e:
    add("protected cells compared cell by cell", False, bool(st), f"{type(e).__name__}: {e}", na=not st)
print(json.dumps(checks, ensure_ascii=False))
