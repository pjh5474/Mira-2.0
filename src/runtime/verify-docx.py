# Deterministic, model-free verification of one generated DOCX against its blank template (run in the container after collection).
# "Hard" checks decide ok; "soft" checks are informational. Semantic correctness is NOT verified here: it needs a human or the Judge.
# Usage: python3 verify-docx.py <template.docx> <generated.docx> <validate.py>
import json, re, subprocess, sys, zipfile

template, generated, validate = sys.argv[1:4]
checks = []

def add(name, ok, hard, detail=""):
    checks.append({"name": name, "pass": bool(ok), "hard": hard, "detail": str(detail)[:300]})

try:
    zt, zg = zipfile.ZipFile(template), zipfile.ZipFile(generated)
    add("zip package opens", True, True)
except Exception as e:
    add("zip package opens", False, True, e)
    print(json.dumps(checks)); sys.exit(0)

# 1. the docx Skill's own validator (XML schema + structure), comparing with the template
try:
    r = subprocess.run(["python3", validate, generated, "--original", template], capture_output=True, text=True, timeout=120, cwd="/tmp")
    add("docx Skill validation (validate.py)", r.returncode == 0 and "PASSED" in r.stdout, True, (r.stdout + r.stderr).strip().splitlines()[-1] if (r.stdout + r.stderr).strip() else "")
except Exception as e:
    add("docx Skill validation (validate.py)", False, True, f"{type(e).__name__}: {e}")

# 2. package structure
nt, ng = sorted(zt.namelist()), sorted(zg.namelist())
add("same package parts as the template", nt == ng, True, f"only in template: {sorted(set(nt)-set(ng))[:5]}; only in generated: {sorted(set(ng)-set(nt))[:5]}")
changed = [n for n in nt if n in ng and zt.read(n) != zg.read(n)]
add("parts changed besides word/document.xml (styles, headers, footers, numbering, settings)", set(changed) <= {"word/document.xml"}, False, changed[:8])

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

# 4. cells that are not content controls and were empty in the template (signature, seal, institution-only areas) stay empty.
# Only meaningful when the template marks its fillable fields as content controls; otherwise reported as information.
def empty_plain_cells(x):
    return len([c for c in re.findall(r"<w:tc>.*?</w:tc>", x, re.S) if "<w:sdt" not in c and not "".join(tx(c)).strip()])
add("empty non-control table cells of the template are still empty (signature / institution-only areas)", empty_plain_cells(dg) >= empty_plain_cells(dt), bool(st), f"template {empty_plain_cells(dt)}, generated {empty_plain_cells(dg)}")
print(json.dumps(checks, ensure_ascii=False))
