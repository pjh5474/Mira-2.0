# Read-only structural/textual comparison of the original and revised DOCX (document.xml), paragraph- and element-level.
# usage: python -I runs/s2-a/compare-docx.py <orig.docx> <rev.docx>
import sys, zipfile, difflib, re
from xml.dom import minidom
def xml(p): return zipfile.ZipFile(p).read("word/document.xml").decode("utf8")
a, b = xml(sys.argv[1]), xml(sys.argv[2])
pa = minidom.parseString(a).toprettyxml(indent=" ").splitlines(); pb = minidom.parseString(b).toprettyxml(indent=" ").splitlines()
print("== pretty-XML unified diff (all differences) ==")
for l in difflib.unified_diff(pa, pb, "orig", "rev", n=2, lineterm=""): print(l)
def paras(x):
    out=[]
    for m in re.finditer(r"<w:p[ >].*?</w:p>", x, re.S):
        p=m.group(0); t="".join(re.findall(r"<w:t(?: [^>]*)?>([^<]*)</w:t>", p)); out.append((t, "PAGEBREAK" if 'w:type="page"' in p else ""))
    return out
A, B = paras(a), paras(b)
print(f"\n== paragraphs: orig {len(A)}, rev {len(B)}; page breaks orig {a.count('w:type=\"page\"')}, rev {b.count('w:type=\"page\"')} ==")
for l in difflib.unified_diff([f"{t} {k}".strip() for t,k in A], [f"{t} {k}".strip() for t,k in B], "orig", "rev", n=1, lineterm=""): print(l)
for tag in ["w:trPr","w:cantSplit","w:keepNext","w:keepLines","w:pageBreakBefore","w:sectPr","w:pgMar","w:tblPr","w:rPr","w:pPr","w:tr ","w:tc>","w:tc "]:
    if a.count("<"+tag) != b.count("<"+tag): print("COUNT DIFF", tag, a.count("<"+tag), b.count("<"+tag))
