# Fixed, checked-in document round-trip used ONLY by the echo smoke test (no model). Usage:
#   python3 roundtrip.py <input.docx> <work_dir> <output_dir>
# Edits a COPY with python-docx, renders it to PDF with LibreOffice, renders page 1 to PNG with Poppler.
import hashlib, json, os, shutil, subprocess, sys, time
from docx import Document
from docx.oxml.ns import qn

src, work, out = sys.argv[1:4]
t = {}
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
sha_in_before = sha(src)
def step(name, fn):
    s = time.time(); r = fn(); t[name + "_ms"] = round((time.time() - s) * 1000); return r

copy = os.path.join(work, "edited.docx")
step("copy", lambda: shutil.copyfile(src, copy))

def add_korean_marker(paragraph, text):
    run = paragraph.add_run(text)
    # Set only the East Asian slot on the generated Echo text. The template still supplies the Latin face and layout.
    fonts = run._element.get_or_add_rPr().get_or_add_rFonts()
    fonts.set(qn("w:eastAsia"), "Malgun Gothic")

def edit():
    d = Document(copy)
    before = [p.text for p in d.paragraphs][:3]
    add_korean_marker(d.paragraphs[0], " [수정됨 / edited by echo test]")
    if d.tables:
        row = d.tables[0].add_row()
        for cell, text in zip(row.cells, ("추가된 항목", "추가된 값 (한글 렌더링 확인)")):
            add_korean_marker(cell.paragraphs[0], text)
    d.save(copy)
    return before
before = step("python_docx_edit", edit)

env = dict(os.environ, HOME=os.environ.get("HOME", "/home/agent"))
lo = ["soffice", "-env:UserInstallation=file:///tmp/lo-profile", "--headless", "--convert-to", "pdf", "--outdir", out, copy]
r = step("soffice_pdf", lambda: subprocess.run(lo, capture_output=True, text=True, timeout=300, env=env))
pdf = os.path.join(out, "edited.pdf")
r2 = step("pdftoppm_png", lambda: subprocess.run(["pdftoppm", "-png", "-r", "110", "-f", "1", "-l", "1", pdf, os.path.join(out, "page")], capture_output=True, text=True, timeout=120))
fonts = subprocess.run(["pdffonts", pdf], capture_output=True, text=True).stdout
shutil.copyfile(copy, os.path.join(out, "edited.docx"))
print(json.dumps({"input_sha_before": sha_in_before, "input_sha_after": sha(src), "timings": t, "before": before, "soffice_rc": r.returncode, "soffice_err": r.stderr[-300:],
                  "pdftoppm_rc": r2.returncode, "pdffonts": fonts, "outputs": sorted(os.listdir(out))}, ensure_ascii=False))
