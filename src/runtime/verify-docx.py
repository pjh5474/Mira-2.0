# Deterministic, model-free verification of one generated DOCX against its blank template (run in the container after collection).
# "Hard" checks decide ok; "soft" checks are informational. A check with na=true could NOT be performed for this template (reported as
# limited verification, never as passed). Semantic correctness is NOT verified here: it needs a human or the Judge.
# Usage: python3 verify-docx.py <template.docx> <generated.docx> <validate.py>
import json, os, re, subprocess, sys, zipfile
import xml.etree.ElementTree as ET
from collections import Counter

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

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

def canonical(element):
    if element is not None:
        return ET.canonicalize(ET.tostring(element, encoding="unicode"))

def children(node, tag):
    # A row or cell can itself be the content of a control.
    for child in node:
        if child.tag == W + tag:
            yield child
        elif child.tag == W + "sdt":
            contents = child.find(W + "sdtContent")
            if contents is not None:
                yield from children(contents, tag)

def tables(root):
    for table in root.iter(W + "tbl"):
        widths = tuple(col.get(W + "w") for col in table.findall(W + "tblGrid/" + W + "gridCol"))
        rows = [
            (tuple(canonical(row.find(W + "trPr/" + W + key)) for key in ("gridBefore", "gridAfter")),
             tuple(tuple(canonical(cell.find(W + "tcPr/" + W + key)) for key in ("gridSpan", "vMerge", "hMerge"))
                   for cell in children(row, "tc")))
            for row in children(table, "tr")
        ]
        yield widths, rows

def preserves_order(before, after):
    remaining = iter(after)
    return all(any(candidate == row for candidate in remaining) for row in before)

def content_controls(root):
    controls = list(root.iter(W + "sdt"))
    ids, locks, protected = Counter(), Counter(), Counter()
    for control in controls:
        identity = control.find(W + "sdtPr/" + W + "id")
        identifier = identity.get(W + "val") if identity is not None else None
        if identifier is not None:
            ids[identifier] += 1
        for lock in control.findall(W + "sdtPr/" + W + "lock"):
            state = lock.get(W + "val")
            if state in ("sdtLocked", "contentLocked", "sdtContentLocked"):
                locks[identifier, state] += 1
            if state in ("contentLocked", "sdtContentLocked"):
                protected[canonical(control)] += 1
    return len(controls), ids, locks, protected

def text_outside_controls(element):
    if element.tag == W + "sdt":
        return
    if element.tag == W + "t":
        yield element.text or ""
    for child in element:
        yield from text_outside_controls(child)

def protection(package):
    if "word/settings.xml" in package.namelist():
        return ET.fromstring(package.read("word/settings.xml")).find(W + "documentProtection")

try:
    dt = ET.fromstring(zt.read("word/document.xml"))
    dg = ET.fromstring(zg.read("word/document.xml"))
    gt, gg = list(tables(dt)), list(tables(dg))
    grid_ok = len(gt) == len(gg) and all(
        tw == gw and preserves_order(tr, gr) for (tw, tr), (gw, gr) in zip(gt, gg))
    expanded = grid_ok and any(len(tr) < len(gr) for (_, tr), (_, gr) in zip(gt, gg))
    add("table grid and original rows preserved", grid_ok, True,
        f"Rows by table: template {[len(rows) for _, rows in gt]}, generated {[len(rows) for _, rows in gg]}")
    if expanded:
        add("row expansion authorization requires review", False, False,
            "Original row geometry remains, but the template or approved instructions must authorize the extra entries.", na=True)

    st, it, pt_locks, lt = content_controls(dt)
    sg, ig, pg_locks, lg = content_controls(dg)
    add("content control count and original IDs preserved", (st == sg or expanded and st < sg) and not (it - ig), True,
        f"Template {st}, generated {sg}, missing original IDs {sum((it - ig).values())}.")
    add("locked control properties unchanged", not (pt_locks - pg_locks), True)
    add("locked content controls unchanged", not (lt - lg), True, f"{sum(lt.values())} template controls lock content.")
    pt, pg = protection(zt), protection(zg)
    add("document protection setting unchanged", canonical(pt) == canonical(pg), True)
    add("section properties unchanged", [canonical(s) for s in dt.iter(W + "sectPr")] ==
        [canonical(s) for s in dg.iter(W + "sectPr")], True)
    add("top-level body layout unchanged", [block.tag for block in dt.find(W + "body")] ==
        [block.tag for block in dg.find(W + "body")], False)

    # A checkbox or editable SDT does not identify the role of neighboring cells.
    # Only compare all outside text when the template enforces a supported forms-only region.
    forms_only = pt is not None and pt.get(W + "edit") == "forms" and pt.get(W + "enforcement") in ("1", "true", "on")
    exceptions = any(any(dt.iter(W + key)) for key in ("permStart", "ffData", "formProt"))
    if forms_only and st and not exceptions:
        before, after = list(text_outside_controls(dt)), list(text_outside_controls(dg))
        add("protected text outside content controls unchanged",
            preserves_order(before, after) if expanded else before == after, True)
    else:
        add("protection of text outside explicit controls cannot be identified", False, False,
            "Review fixed labels, spare rows and signature or institution-only fields against the controlled template.", na=True)
except Exception as e:
    add("template structure readable", False, True, f"{type(e).__name__}: {e}")
print(json.dumps(checks, ensure_ascii=False))
