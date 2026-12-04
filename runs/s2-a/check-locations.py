# Read-only: table rows of Section 3 and protected texts in original vs revised. usage: python -I runs/s2-a/check-locations.py <orig> <rev>
import sys, zipfile, re
def x(p): return zipfile.ZipFile(p).read("word/document.xml").decode("utf8")
def txt(s): return "".join(re.findall(r"<w:t(?: [^>]*)?>([^<]*)</w:t>", s))
for label, p in (("orig", sys.argv[1]), ("rev", sys.argv[2])):
    d = x(p); print(f"== {label} ==")
    for ti, t in enumerate(re.findall(r"<w:tbl>.*?</w:tbl>", d, re.S)):
        for ri, r in enumerate(re.findall(r"<w:tr[ >].*?</w:tr>", t, re.S)):
            cells = [txt(c) for c in re.findall(r"<w:tc>.*?</w:tc>", r, re.S)]
            print(f" table {ti} row {ri}: trPr={re.search(r'<w:trPr>.*?</w:trPr>', r, re.S).group(0) if '<w:trPr>' in r else '-'} | " + " | ".join(c[:60] for c in cells))
    paras = [txt(m) for m in re.findall(r"<w:p[ >].*?</w:p>", d, re.S)]
    for i, t in enumerate(paras):
        if "20 May 2041" in t or "recalibrat" in t.lower() or "Enclosure" in t or "fictional" in t or t.startswith("6.") or "Site:" in t: print(f" p{i}: {t[:220]}")
