# Read-only: page count, per-page text and 60-dpi PNG pages of the original (Judge's container render) and revised (reviser's container render) PDFs.
# usage: python -I runs/s2-a/render-compare.py <orig.pdf> <rev.pdf> <outdir>
import sys, os, hashlib, pymupdf
out = sys.argv[3]; os.makedirs(out, exist_ok=True)
for label, p in (("orig", sys.argv[1]), ("rev", sys.argv[2])):
    d = pymupdf.open(p); print(f"== {label}: {d.page_count} pages ==")
    for i, pg in enumerate(d):
        t = " ".join(pg.get_text().split()); f = f"{out}/{label}-p{i+1}.png"; pg.get_pixmap(dpi=60).save(f)
        print(f" page {i+1}: {len(t)} chars; starts '{t[:70]}' ... ends '{t[-70:]}'  png {hashlib.sha256(open(f,'rb').read()).hexdigest()[:12]}")
