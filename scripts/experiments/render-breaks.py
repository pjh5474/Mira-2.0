# Document Production Quality V0: deterministic layout measurements of one rendered PDF against its DOCX. No network, no model.
#   python3 render-breaks.py <document.docx> <rendered.pdf> [--json out.json]
# Measures:
#   - line breaks that split a DOCX token across two rendered lines, classified as identifier_or_date (token contains a digit),
#     ordinary_word (letters only) or other, and whether the split falls right after a hyphen or dash (at_hyphen) or inside it;
#   - page count, embedded fonts, per-page body fill;
#   - table rows whose cells span more than one page, and whether a multi-page table repeats its first row on continuation pages;
#   - whether the closing block (the trailing run of short paragraphs after the last table) starts on a later page than the last
#     body paragraph (an isolated closing);
#   - content coverage: the share of DOCX body characters found, in order, in the rendered text.
# Rendered-text matching ignores whitespace, so breaks and wrapping do not affect the anchors.
import json, re, sys, warnings, zipfile
warnings.filterwarnings("ignore")
import pymupdf

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
PUNCT = ".,;:()[]\"'“”‘’"
SQUASH = re.compile(r"\s+")

def _text(xml):
    return "".join(re.findall(r"<w:t(?:\s[^>]*)?>([^<]*)</w:t>", xml)).replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", '"').replace("&apos;", "'")

def docx_model(path):
    x = zipfile.ZipFile(path).read("word/document.xml").decode("utf8", "replace")
    body = re.search(r"<w:body>(.*)</w:body>", x, re.S).group(1)
    blocks = []  # document order: ("p", text) or ("tbl", [[cell text...] per row])
    for m in re.finditer(r"<w:tbl>.*?</w:tbl>|<w:p[ >].*?</w:p>|<w:p/>", body, re.S):
        s = m.group(0)
        if s.startswith("<w:tbl>"):
            rows = [[_text(tc) for tc in re.findall(r"<w:tc>.*?</w:tc>", tr, re.S)] for tr in re.findall(r"<w:tr[ >].*?</w:tr>", s, re.S)]
            blocks.append(("tbl", rows, s))
        else:
            blocks.append(("p", _text(s), s))
    paras = [b[1] for b in blocks if b[0] == "p"] + [c for b in blocks if b[0] == "tbl" for r in b[1] for c in r]
    tokens = set(t.strip(PUNCT) for p in paras for t in p.split())
    return blocks, tokens

def pdf_lines(doc):
    out = []
    for pn, page in enumerate(doc):
        for b in page.get_text("dict")["blocks"]:
            for l in b.get("lines", []):
                t = "".join(s["text"] for s in l["spans"])
                if t.strip():
                    out.append((pn, l["bbox"], t))
    return out

def breaks(lines, tokens):
    found = []
    for pn, bb, t in lines:
        h = max(bb[3] - bb[1], 1)
        nxt = [(p2, b2, t2) for p2, b2, t2 in lines if p2 == pn and abs(b2[0] - bb[0]) < 1.5 and 0 < b2[1] - bb[1] < 1.9 * h]
        if not nxt:
            continue
        _, _, t2 = min(nxt, key=lambda z: z[1][1])
        if t.endswith(" ") or t2.startswith(" "):
            continue
        a, c = t.split(), t2.split()
        if not a or not c:
            continue
        joined = (a[-1] + c[0]).strip(PUNCT)
        if joined in tokens and a[-1].strip(PUNCT) not in tokens:
            cls = "identifier_or_date" if re.search(r"\d", joined) else "ordinary_word" if re.fullmatch(r"[A-Za-z]+", joined) else "other"
            found.append({"page": pn + 1, "split": f"{a[-1]}|{c[0]}", "class": cls, "at_hyphen": a[-1].endswith(("-", "–", "—"))})
    return found

def locate(pages_text):
    """Concatenate whitespace-free page texts; return the string and page start offsets."""
    starts, s = [], ""
    for t in pages_text:
        starts.append(len(s))
        s += SQUASH.sub("", t)
    return s, starts

def page_of(starts, off):
    p = 0
    for i, st in enumerate(starts):
        if off >= st:
            p = i
    return p + 1

def anchor_find(S, cursor, text, n=14):
    """Find the start and end of `text` (whitespace-free) at or after `cursor`, using n-character anchors. None if not found."""
    t = SQUASH.sub("", text)
    if len(t) < 4:
        return None
    a, z = t[:n], t[-n:]
    i = S.find(a, cursor)
    if i < 0:
        return None
    j = S.find(z, i)
    if j < 0 or j - i > len(t) * 3 + 200:
        return None
    return i, j + len(z)

def measure(docx, pdf):
    blocks, tokens = docx_model(docx)
    doc = pymupdf.open(pdf)
    lines = pdf_lines(doc)
    S, starts = locate([p.get_text() for p in doc])
    cursor, rows_split, tables, body_pages = 0, [], [], []
    found_chars = total_chars = 0
    for bi, b in enumerate(blocks):
        if b[0] == "p":
            r = anchor_find(S, cursor, b[1])
            total_chars += len(SQUASH.sub("", b[1]))
            if r:
                found_chars += len(SQUASH.sub("", b[1]))
                cursor = r[0]
                body_pages.append((bi, page_of(starts, r[0]), page_of(starts, r[1] - 1), b[1]))
            continue
        t_pages, first_row_text = set(), "".join(b[1][0]) if b[1] else ""
        for ri, row in enumerate(b[1]):
            pages = set()
            for cell in row:
                total_chars += len(SQUASH.sub("", cell))
                r = anchor_find(S, cursor, cell)
                if r:
                    found_chars += len(SQUASH.sub("", cell))
                    pages |= {page_of(starts, r[0]), page_of(starts, r[1] - 1)}
            if pages:
                t_pages |= pages
                if len(pages) > 1:
                    rows_split.append({"table": len(tables), "row": ri, "pages": sorted(pages), "chars": sum(len(c) for c in row)})
                # advance past the row's first located cell start
                firsts = [anchor_find(S, cursor, c) for c in row]
                firsts = [f[0] for f in firsts if f]
                if firsts:
                    cursor = min(firsts)
        header_marked = "<w:tblHeader" in b[2].split("</w:tr>")[0] if b[2] else False
        repeated = None  # judged only for tables whose first row is marked as a repeating header
        if len(t_pages) > 1 and first_row_text.strip() and header_marked:
            hdr = SQUASH.sub("", first_row_text)
            repeated = all(hdr[:20] in SQUASH.sub("", doc[p - 1].get_text()) for p in sorted(t_pages)[1:])
        tables.append({"table": len(tables), "rows": len(b[1]), "pages": sorted(t_pages), "headerMarked": header_marked, "headerOnContinuationPages": repeated})
    # closing block: from the valediction (the last short paragraph after the last table that ends with a comma, e.g. "Kind regards,")
    # to the end of the body. Without a valediction, no closing block is identified (reported as null).
    last_tbl = max([i for i, b in enumerate(blocks) if b[0] == "tbl"], default=-1)
    tail = [(i, b[1]) for i, b in enumerate(blocks) if i > last_tbl and b[0] == "p" and b[1].strip()]
    vale = [i for i, t in tail if len(t.strip()) <= 40 and t.strip().endswith(",")]
    closing = [i for i, _ in tail if vale and i >= vale[-1]]
    bp = {i: (p0, p1) for i, p0, p1, _ in body_pages}
    body_before = [i for i, _ in tail if not closing or i < closing[0]]
    closing_start = bp.get(closing[0], (None, None))[0] if closing else None
    last_body_end = bp.get(body_before[-1], (None, None))[1] if body_before else None
    x = zipfile.ZipFile(docx).read("word/document.xml").decode("utf8", "replace")
    mar = re.search(r'<w:pgMar[^>]*w:top="(\d+)"[^>]*w:bottom="(\d+)"', x)
    top, bottom = (int(mar.group(1)) / 20, int(mar.group(2)) / 20) if mar else (72.0, 72.0)
    fill = []
    for p in doc:
        ys = [l["bbox"][3] for b in p.get_text("dict")["blocks"] for l in b.get("lines", [])
              if "".join(s["text"] for s in l["spans"]).strip() and top - 2 <= l["bbox"][1] and l["bbox"][3] <= p.rect.height - bottom + 2]
        fill.append(round((max(ys) - top) / (p.rect.height - top - bottom), 2) if ys else 0.0)
    fonts = sorted({f[3].split("+")[-1] for p in doc for f in p.get_fonts()})
    br = breaks(lines, tokens)
    return {
        "pdf": pdf, "docx": docx, "pages": len(doc), "fonts": fonts, "pageFill": fill,
        "breaks": {"total": len(br), "identifier_or_date": sum(b["class"] == "identifier_or_date" for b in br),
                   "ordinary_word": sum(b["class"] == "ordinary_word" for b in br), "other": sum(b["class"] == "other" for b in br),
                   "inside_token": sum(not b["at_hyphen"] for b in br), "at_hyphen": sum(b["at_hyphen"] for b in br), "list": br},
        "rowsSplitAcrossPages": rows_split, "tables": tables,
        "closing": None if not closing else {"paragraphs": len(closing), "startsOnPage": closing_start, "lastBodyParagraphEndsOnPage": last_body_end,
                    "isolated": (closing_start is not None and last_body_end is not None and closing_start > last_body_end)},
        "contentCoverage": round(found_chars / total_chars, 3) if total_chars else None,
    }

if __name__ == "__main__":
    r = measure(sys.argv[1], sys.argv[2])
    if "--json" in sys.argv:
        open(sys.argv[sys.argv.index("--json") + 1], "w", encoding="utf8").write(json.dumps(r, ensure_ascii=False, indent=1))
    s = {k: v for k, v in r.items() if k not in ("breaks",)}
    s["breaks"] = {k: v for k, v in r["breaks"].items() if k != "list"}
    print(json.dumps(s, ensure_ascii=False))
