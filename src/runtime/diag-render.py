# Echo-only diagnostic (no model): render a staged DOCX with LibreOffice and report page count, per-page first lines,
# embedded fonts and the fonts the DOCX declares; then render again with a fontconfig alias (Malgun Gothic -> Noto Sans CJK KR)
# to see how much of a Word-vs-LibreOffice layout difference is font substitution.
# Usage: python3 -I diag-render.py <docx> <outdir>
import json, os, re, subprocess, sys, zipfile

docx, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)

def sh(cmd, env=None, timeout=180):
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=env)
    return r.returncode, r.stdout, r.stderr

def declared_fonts(path):
    z = zipfile.ZipFile(path)
    found = {}
    for n in ("word/document.xml", "word/styles.xml", "word/theme/theme1.xml"):
        if n in z.namelist():
            t = z.read(n).decode("utf8", "replace")
            for k in re.findall(r'w:(?:ascii|eastAsia|hAnsi|cs)="([^"]+)"', t) + re.findall(r'<a:(?:latin|ea)\s+typeface="([^"]*)"', t):
                found[k] = found.get(k, 0) + 1
    return found

def render(tag, extra_env=None):
    env = dict(os.environ, HOME=os.environ.get("HOME", "/home/agent"))
    if extra_env:
        env.update(extra_env)
    d = os.path.join(out, tag)
    os.makedirs(d, exist_ok=True)
    rc, o, e = sh(["soffice", f"-env:UserInstallation=file:///tmp/mira-diag/lo-{tag}", "--headless", "--convert-to", "pdf", "--outdir", d, docx], env=env)
    pdf = os.path.join(d, os.path.splitext(os.path.basename(docx))[0] + ".pdf")
    r = {"soffice_rc": rc}
    if os.path.exists(pdf):
        _, info, _ = sh(["pdfinfo", pdf], env=env)
        m = re.search(r"Pages:\s+(\d+)", info)
        r["pages"] = int(m.group(1)) if m else None
        r["fonts"] = [l.split()[0] for l in sh(["pdffonts", pdf], env=env)[1].splitlines()[2:]]
        pages = []
        for i in range(1, (r["pages"] or 0) + 1):
            _, t, _ = sh(["pdftotext", "-f", str(i), "-l", str(i), "-layout", pdf, "-"], env=env)
            lines = [l.strip() for l in t.splitlines() if l.strip()]
            pages.append({"page": i, "n_lines": len(lines), "first": lines[:2], "last": lines[-1:] })
        r["page_summary"] = pages
    return r

res = {"declared_fonts": declared_fonts(docx), "fc_match": {}}
for fam in ("Malgun Gothic", "맑은 고딕", "Batang", "Calibri", "Arial", "Times New Roman"):
    res["fc_match"][fam] = sh(["fc-match", fam])[1].strip()
res["default"] = render("default")
conf = "/tmp/mira-diag/fonts-alias.conf"
os.makedirs(os.path.dirname(conf), exist_ok=True)
open(conf, "w").write('<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><include ignore_missing="yes">/etc/fonts/fonts.conf</include>'
                      '<alias binding="same"><family>Malgun Gothic</family><prefer><family>Noto Sans CJK KR</family></prefer></alias>'
                      '<alias binding="same"><family>맑은 고딕</family><prefer><family>Noto Sans CJK KR</family></prefer></alias></fontconfig>')
res["alias_noto_kr"] = render("alias", {"FONTCONFIG_FILE": conf})
print(json.dumps(res, ensure_ascii=False, indent=1))
