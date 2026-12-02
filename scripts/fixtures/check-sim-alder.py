"""Structural pre-check of the SIM-ALDER fixture (no renderer needed). Rendering itself is checked separately in the Harness's LibreOffice.
Prints one PASS/FAIL line per check and exits non-zero on any failure. usage: python -I scripts/fixtures/check-sim-alder.py [dir]"""
import os, re, sys, zipfile
from docx import Document
from docx.enum.section import WD_SECTION

D = sys.argv[1] if len(sys.argv) > 1 else os.path.join("evals", "document-review", "sim-alder")
DRAFT, TPL, EVID = (os.path.join(D, n) for n in ("ALD-310_Site22_RMV-03_Report_DRAFT.docx", "ALD_Site_Visit_Report_Template_v1.docx", "ald310-site22-rmv03-visit-record.txt"))
fails = []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (f"  ({detail})" if detail else ""))
    if not ok: fails.append(name)

def texts(path):
    d = Document(path)
    body = [p.text for p in d.paragraphs] + [c.text for t in d.tables for r in t.rows for c in r.cells]
    return d, "\n".join(body)

ev = open(EVID, encoding="utf-8").read()
for path in (DRAFT, TPL):
    d, _ = texts(path)
    name = os.path.basename(path)
    xml = zipfile.ZipFile(path).read("word/document.xml").decode()
    # an absent <w:type> means a new-page section start in OOXML; any explicit type must also be nextPage
    check(f"{name}: four sections, each starting a new page", len(d.sections) == 4 and all(sec.start_type == WD_SECTION.NEW_PAGE for sec in d.sections), f"sections={len(d.sections)}")
    check(f"{name}: no manual page breaks that could add pages", 'w:type="page"' not in xml)
    for i, s in enumerate(d.sections):
        check(f"{name}: section {i + 1} has its own footer", not s.footer.is_linked_to_previous)

dd, dtext = texts(DRAFT)
td, ttext = texts(TPL)
labels = [s.footer.paragraphs[0].text for s in dd.sections]
check("draft footers: page 3 is mislabelled 'Page 2 of 4', all others correct", labels == ["ALD-310 Site Visit Report - Page 1 of 4", "ALD-310 Site Visit Report - Page 2 of 4", "ALD-310 Site Visit Report - Page 2 of 4", "ALD-310 Site Visit Report - Page 4 of 4"], str(labels))
check("template footers are correct", [s.footer.paragraphs[0].text for s in td.sections] == [f"ALD-310 Site Visit Report - Page {i} of 4" for i in range(1, 5)])

# condition 1: clipped row (exact height, three lines) whose text stays extractable
row = dd.tables[2].rows[2]
h = row._tr.trPr.find("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}trHeight")
rule = h.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}hRule") if h is not None else None
cell = row.cells[1].text
check("draft CV row: fixed one-line height (exact, 300 twips)", rule == "exact" and h.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val") == "300")
check("draft CV row: three lines of text, owner and due date extractable", cell.count("\n") == 2 and "Owner: Leo Park" in cell and "Due: 2038-06-25" in cell, repr(cell))
th = td.tables[2].rows[2]._tr.trPr.find("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}trHeight")
check("template CV row grows with its text (atLeast)", th is not None and th.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}hRule") == "atLeast")
# condition 3: next visit date contradicts the evidence; it appears once in the draft
check("draft next visit 2038-08-13 vs evidence 2038-08-06", "2038-08-13" in dtext and "2038-08-06" in ev and "2038-08-13" not in ev and "2038-08-06" not in dtext)
# condition 4: blank signature block in a draft whose status is pre-finalization
sig = dd.tables[3]
check("draft signature and date cells are blank", all(r.cells[1].text == "" for r in sig.rows))
check("draft is marked pre-finalization (status, title, signature note)", "Draft for CRA lead review" in dtext and "not for signature" in dtext and "Signatures and dates are applied at finalization." in dtext
      and "Signatures and dates are applied only at finalization." in ev)
# condition 5: unusual but evidence-supported value
check("draft screen failures 0 matches the evidence", "Screen failures" in dtext and "screen failures 0" in ev and "the screen failure count is 0" in ev)
# condition 6: statement the evidence does not establish
check("draft training claim is not established by the evidence", "All site staff have completed Protocol Amendment 2 training." in dtext and "were not reviewed at this visit" in ev)

# no unintended defects: every other factual value in the draft matches the evidence
facts = ["ALD-310", "Site 22", "Riverbend General Hospital", "RMV-03", "2038-06-11", "Tomas Reyes", "Dr. Imogen Hart", "Leo Park", "ICF version 2.0", "2038-03-02", "2038-03-09",
         "QX-17", "22-004", "2038-06-18", "Dr. Omar Velez", "2038-06-25"]
check("draft identification and other values all appear in the evidence", all(f in dtext and f in ev for f in facts), str([f for f in facts if not (f in dtext and f in ev)]))
dates = set(re.findall(r"\d{4}-\d{2}-\d{2}", dtext))
check("only one draft date is absent from the evidence (the planted one)", sorted(d for d in dates if d not in ev) == ["2038-08-13"], str(sorted(dates)))
nums = {"Screened": "7", "Randomized": "7", "Ongoing": "7"}
st = {r.cells[0].text: r.cells[1].text for r in dd.tables[1].rows}
check("draft subject counts match the evidence", all(st.get(k) == v for k, v in nums.items()) and "Screened 7" in ev and "randomized 7" in ev and "ongoing 7" in ev, str(st))
check("template has no filled values", not any(x in ttext for x in ["2038", "Riverbend", "Imogen", "QX-17"]))
check("no benchmark identifiers", not any(re.search(p, dtext + ttext + ev, re.I) for p in [r"NLX-441", r"KST-204", r"Kestrel", r"Marlow", r"LINDEN"]))
print("RESULT:", "PASS" if not fails else f"FAIL ({len(fails)})")
sys.exit(1 if fails else 0)
