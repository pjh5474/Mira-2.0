# Echo-only diagnostic (no model). Checks the installed document Skills as the agent user:
# paths, ownership, exec bits, LICENSE files, helper-script dependencies, binaries referenced by SKILL.md.
# Usage: python3 -I diag-skills.py [original.docx edited.docx]
import importlib, json, os, re, shutil, stat, subprocess, sys

home = os.path.expanduser("~")
root = os.path.join(home, ".claude", "skills")
res = {"home": home, "uid": os.getuid(), "root_exists": os.path.isdir(root), "skills": {}, "bins": {}, "modules": {}, "helpers": {}}
mods, referenced = set(), set()
names = sorted(os.listdir(root)) if os.path.isdir(root) else []
for name in names:
    d = os.path.join(root, name)
    if not os.path.isdir(d):
        continue
    s = os.stat(d)
    info = {"mode": oct(s.st_mode & 0o777), "owner_uid": s.st_uid, "has_SKILL_md": os.path.isfile(d + "/SKILL.md"), "has_LICENSE": os.path.isfile(d + "/LICENSE.txt")}
    py = nonexec = 0
    for dp, _, fs in os.walk(d):
        for f in fs:
            p = os.path.join(dp, f)
            if f.endswith(".py"):
                py += 1
                if not os.stat(p).st_mode & stat.S_IXUSR:
                    nonexec += 1
                for m in re.findall(r"^\s*(?:import|from)\s+([A-Za-z0-9_]+)", open(p, encoding="utf8", errors="replace").read(), re.M):
                    mods.add(m)
    info["py_scripts"], info["py_without_exec_bit"] = py, nonexec
    md = open(d + "/SKILL.md", encoding="utf8", errors="replace").read() if info["has_SKILL_md"] else ""
    fm = re.match(r"---\n(.*?)\n---", md, re.S)
    nm = re.search(r"^name:\s*(.+)$", fm.group(1), re.M) if fm else None
    info["frontmatter_name"] = nm.group(1).strip() if nm else None
    info["has_description"] = bool(fm and re.search(r"^description:", fm.group(1), re.M))
    refs = sorted(set(re.findall(r"\b(pandoc|soffice|libreoffice|pdftoppm|pdftotext|qpdf|tesseract|pdflatex|node|npm)\b", md)))
    info["referenced_bins"] = refs
    referenced.update(refs)
    res["skills"][name] = info

local = set()
for dp, ds, fs in os.walk(root):
    local.update(ds)
    local.update(os.path.splitext(f)[0] for f in fs)
for m in sorted(mods):
    if m in sys.stdlib_module_names or m in local or m == "__future__":
        continue
    try:
        importlib.import_module(m)
        res["modules"][m] = True
    except Exception as e:  # report, never raise
        res["modules"][m] = f"MISSING: {type(e).__name__}"

for b in sorted(referenced | {"python3", "git", "pdfinfo", "pdffonts", "fc-match"}):
    res["bins"][b] = shutil.which(b)

def run(cmd, timeout=120, env=None):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=env, cwd="/tmp")
        return {"rc": r.returncode, "out": (r.stdout + r.stderr)[:400]}
    except Exception as e:
        return {"rc": None, "out": f"{type(e).__name__}: {e}"}

npm_root = run(["npm", "root", "-g"])["out"].strip()
res["helpers"]["npm_docx"] = run(["node", "-e", "require('docx'); console.log('docx module ok')"], env=dict(os.environ, NODE_PATH=npm_root))
d = os.path.join(root, "docx", "scripts")
res["helpers"]["validate_help"] = run(["python3", os.path.join(d, "office", "validate.py"), "-h"])
res["helpers"]["recalc_usage"] = run(["python3", os.path.join(root, "xlsx", "scripts", "recalc.py")])
res["helpers"]["pdf_convert_usage"] = run(["python3", os.path.join(root, "pdf", "scripts", "convert_pdf_to_images.py")])
if len(sys.argv) == 3:
    orig, edited = sys.argv[1], sys.argv[2]
    res["helpers"]["validate_edited_vs_original"] = run(["python3", os.path.join(d, "office", "validate.py"), edited, "--original", orig])
print(json.dumps(res, ensure_ascii=False, indent=1))
