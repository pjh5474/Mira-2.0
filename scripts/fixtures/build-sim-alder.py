"""Build the SIM-ALDER review-acceptance fixture (fictional, synthetic; S1 multi-page coverage check).

Writes three files to evals/document-review/sim-alder/:
  ALD-310_Site22_RMV-03_Report_DRAFT.docx   the 4-page draft under review (one section per page, so each page has its own footer)
  ALD_Site_Visit_Report_Template_v1.docx     the blank template it was filled from
  ald310-site22-rmv03-visit-record.txt       the evidence (CRA visit record)

Every name, company, study and value is invented. The expected-findings reference is NOT produced here: it is kept by the owner
outside the repository, and neither this script nor any reference is given to the Judge.
usage: python -I scripts/fixtures/build-sim-alder.py [out_dir]
"""
import os, sys
from docx import Document
from docx.enum.section import WD_SECTION
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join("evals", "document-review", "sim-alder")
os.makedirs(OUT, exist_ok=True)

EVIDENCE = """ALDER BIOTHERAPEUTICS (fictional) - Study ALD-310 - Site 22 Riverbend General Hospital (fictional)
CRA visit record (synthetic training material). Recorded by Tomas Reyes, CRA, on 2038-06-11.

[VISIT]
Routine monitoring visit RMV-03 on 2038-06-11, on site 09:30-15:00.
Attendees: Dr. Imogen Hart (Principal Investigator), Leo Park (study coordinator), Tomas Reyes (CRA).

[SUBJECTS AS OF 2038-06-11]
Screened 7 | screen failures 0 | randomized 7 | ongoing 7.
All 7 screened subjects met the eligibility criteria; the screen failure count is 0.

[CONSENT]
ICF version 2.0, IRB approved 2038-03-02, in use at the site since 2038-03-09.
All 7 signed consent forms were checked: version 2.0, signed and dated before any study procedure.

[INVESTIGATIONAL PRODUCT]
Temperature log complete for the period; no excursions recorded. Accountability reconciled.

[OPEN ITEMS AGREED AT WRAP-UP]
1. Query QX-17 (subject 22-004, laboratory sample date): answer in EDC. Owner: Leo Park. Due 2038-06-18.
2. File the signed and dated CV for sub-investigator Dr. Omar Velez. Owner: Leo Park. Due 2038-06-25.

[TRAINING]
Protocol Amendment 2 training records were not reviewed at this visit. To be checked at the next visit.

[NEXT VISIT]
Next routine monitoring visit scheduled for 2038-08-06.

[REPORT STATUS]
The visit report is a draft for CRA lead review. Signatures and dates are applied only at finalization.
"""

def page_setup(section):
    section.page_height, section.page_width = Cm(29.7), Cm(21.0)
    section.top_margin = section.bottom_margin = Cm(2.5)
    section.left_margin = section.right_margin = Cm(2.5)

def footer(section, text):
    section.footer.is_linked_to_previous = False
    p = section.footer.paragraphs[0]
    p.text = text
    p.runs[0].font.size = Pt(9)

def row_height(row, twips, rule):
    tr_pr = row._tr.get_or_add_trPr()
    h = OxmlElement("w:trHeight")
    h.set(qn("w:val"), str(twips))
    h.set(qn("w:hRule"), rule)
    tr_pr.append(h)

def table(doc, rows, widths=(Cm(5.0), Cm(11.0))):
    t = doc.add_table(rows=0, cols=len(rows[0]))
    t.style = "Table Grid"
    for r in rows:
        cells = t.add_row().cells
        for i, v in enumerate(r):
            cells[i].text = v
            cells[i].width = widths[i] if i < len(widths) else Cm(4)
    return t

def build(draft):
    d = Document()
    d.styles["Normal"].font.name = "Arial"
    d.styles["Normal"].font.size = Pt(11)
    s1 = d.sections[0]
    page_setup(s1)
    footer(s1, "ALD-310 Site Visit Report - Page 1 of 4")
    v = (lambda filled, blank: filled if draft else blank)

    # ---- page 1: identification and attendees (the first table leaves ample room on the page)
    d.add_heading(v("Site Visit Report - DRAFT for CRA lead review (not for signature)", "Site Visit Report"), level=1)
    table(d, [["Study", v("ALD-310 (Alder Biotherapeutics)", "[Study]")], ["Site", v("Site 22, Riverbend General Hospital", "[Site]")],
              ["Visit", v("Routine monitoring visit RMV-03", "[Visit type and number]")], ["Visit date", v("2038-06-11", "[Visit date]")],
              ["Prepared by", v("Tomas Reyes, CRA", "[CRA name]")], ["Report status", v("Draft for CRA lead review", "[Draft / Final]")]])
    d.add_heading("1. Attendees", level=2)
    for a in (["Dr. Imogen Hart, Principal Investigator", "Leo Park, study coordinator", "Tomas Reyes, CRA"] if draft else ["[Name, role]"]):
        d.add_paragraph(a, style="List Bullet")

    # ---- page 2: subject status, consent, IP and the open-items table
    s2 = d.add_section(WD_SECTION.NEW_PAGE); page_setup(s2); footer(s2, "ALD-310 Site Visit Report - Page 2 of 4")
    d.add_heading("2. Subject status as of the visit date", level=2)
    table(d, [["Screened", v("7", "[n]")], ["Screen failures", v("0", "[n]")], ["Randomized", v("7", "[n]")], ["Ongoing", v("7", "[n]")]])
    d.add_heading("3. Consent and investigational product", level=2)
    d.add_paragraph(v("ICF version 2.0 (IRB approved 2038-03-02) has been in use since 2038-03-09. All 7 signed consent forms were checked: version 2.0, signed and dated before any study procedure.",
                      "[Consent version, approval date and result of the consent check]"))
    d.add_paragraph(v("The temperature log is complete for the period with no excursions recorded. Accountability was reconciled.", "[IP storage and accountability]"))
    d.add_heading("Open items agreed at wrap-up", level=3)
    t = table(d, [["Item", "Action, owner and due date"],
                  [v("QX-17", "[Item]"), v("Answer query QX-17 (subject 22-004, laboratory sample date) in EDC. Owner: Leo Park. Due: 2038-06-18.", "[Action. Owner. Due date.]")],
                  [v("CV", "[Item]"), v("File the signed and dated CV for sub-investigator Dr. Omar Velez.\nOwner: Leo Park (study coordinator)\nDue: 2038-06-25", "[Action. Owner. Due date.]")]],
              widths=(Cm(2.5), Cm(13.5)))
    # The template's rows grow with their text; in the draft the CV row is fixed at one line, so its owner and due date are cut off on the page
    # while the full text stays in the document (visible only when rendered).
    row_height(t.rows[2], 300, "exact" if draft else "atLeast")

    # ---- page 3: follow-up and next visit
    s3 = d.add_section(WD_SECTION.NEW_PAGE); page_setup(s3)
    footer(s3, v("ALD-310 Site Visit Report - Page 2 of 4", "ALD-310 Site Visit Report - Page 3 of 4"))
    d.add_heading("4. Follow-up and next visit", level=2)
    d.add_paragraph(v("Open items will be followed up by e-mail and confirmed against the site files at the next visit.", "[Follow-up approach]"))
    d.add_paragraph(v("Next routine monitoring visit: 2038-08-13.", "Next routine monitoring visit: [date]"))

    # ---- page 4: training and signatures
    s4 = d.add_section(WD_SECTION.NEW_PAGE); page_setup(s4); footer(s4, "ALD-310 Site Visit Report - Page 4 of 4")
    d.add_heading("5. Training", level=2)
    d.add_paragraph(v("All site staff have completed Protocol Amendment 2 training.", "[Training status, with the records reviewed]"))
    d.add_heading("6. Signatures", level=2)
    d.add_paragraph("Signatures and dates are applied at finalization.")
    table(d, [["CRA signature", ""], ["Date", ""], ["CRA lead review signature", ""], ["Date", ""]])
    return d

build(True).save(os.path.join(OUT, "ALD-310_Site22_RMV-03_Report_DRAFT.docx"))
build(False).save(os.path.join(OUT, "ALD_Site_Visit_Report_Template_v1.docx"))
with open(os.path.join(OUT, "ald310-site22-rmv03-visit-record.txt"), "w", encoding="utf-8", newline="\n") as f:
    f.write(EVIDENCE)
print("written to", OUT)
