# Offline, read-only revalidation of the preserved Task A Luna-02 DOCX outputs with the unchanged Mira verifier (src/runtime/verify-docx.py).
# Every output is checked against BOTH templates; results go to revalidation/. Nothing is modified.
import hashlib, json, os, re, subprocess, sys, zipfile

root = os.path.dirname(os.path.abspath(__file__))
repo = os.path.abspath(os.path.join(root, "..", ".."))
verifier = os.path.join(repo, "src", "runtime", "verify-docx.py")
validate = os.path.join(repo, "skills", "document", "docx", "scripts", "office", "validate.py")
templates = {"letter": "A-16g-wf-let-01.docx", "handoff": "A-16h-wf-ho-02.docx"}
outputs = ["Site104_Followup_Letter_DRAFT.docx", "Site104_Internal_Handoff_DRAFT.docx", "Site104_Followup_Letter_and_Internal_Handoff_DRAFT.docx"]
out_dir = os.path.join(root, "revalidation")
os.makedirs(out_dir, exist_ok=True)

def parts(path):
    z = zipfile.ZipFile(path)
    return {n: hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist()}

def furniture(path):
    p = parts(path)
    return {n: h[:12] for n, h in p.items() if re.match(r"word/(header|footer)\d*\.xml$", n)}

def sections(path):
    doc = zipfile.ZipFile(path).read("word/document.xml").decode("utf8")
    return {"sectPr": len(re.findall(r"<w:sectPr\b", doc)), "footerReferences": re.findall(r'<w:footerReference [^>]*r:id="([^"]+)"', doc)}

summary = {"files": {}, "matrix": []}
for name in list(templates.values()):
    summary["files"][name] = {"sha256": hashlib.sha256(open(os.path.join(root, "templates", name), "rb").read()).hexdigest(), "furniture": furniture(os.path.join(root, "templates", name))}
for name in outputs:
    path = os.path.join(root, "artifacts", name)
    summary["files"][name] = {"sha256": hashlib.sha256(open(path, "rb").read()).hexdigest(), "furniture": furniture(path), "sections": sections(path)}
for name in outputs:
    for label, tpl in templates.items():
        env = {**os.environ, "MIRA_VERIFY_CWD": out_dir}
        r = subprocess.run([sys.executable, verifier, os.path.join(root, "templates", tpl), os.path.join(root, "artifacts", name), validate], capture_output=True, text=True, env=env, timeout=300)
        checks = json.loads(r.stdout)
        tp, gp = parts(os.path.join(root, "templates", tpl)), parts(os.path.join(root, "artifacts", name))
        changed = sorted(n for n in set(tp) | set(gp) if tp.get(n) != gp.get(n))
        hard_failed = [c["name"] for c in checks if c["hard"] and not c["pass"]]
        summary["matrix"].append({"output": name, "template": tpl, "changedParts": changed, "hardOk": not hard_failed, "hardFailed": hard_failed,
                                  "softFailed": [c["name"] for c in checks if not c["hard"] and not c["pass"]]})
        json.dump(checks, open(os.path.join(out_dir, f"{name}__vs__{tpl}.json"), "w"), indent=1)
json.dump(summary, open(os.path.join(out_dir, "summary.json"), "w"), indent=1)
print(json.dumps(summary, indent=1))
