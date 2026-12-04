from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


doc = Document()
doc.core_properties.title = "Site monitoring follow-up letter"
doc.core_properties.subject = "SIM-ORCHARD synthetic training template"
doc.core_properties.author = "Northfield Trial Services (fictional)"
doc.core_properties.keywords = "synthetic, training, WF-MON-L"

section = doc.sections[0]
section.page_width = Inches(8.27)
section.page_height = Inches(11.69)
section.left_margin = Inches(0.9)
section.right_margin = Inches(0.9)
section.top_margin = Inches(0.88)
section.bottom_margin = Inches(0.8)
section.header_distance = Inches(0.42)
section.footer_distance = Inches(0.4)

normal = doc.styles["Normal"]
normal.font.name = "Calibri"
normal.font.size = Pt(11)
normal.paragraph_format.space_after = Pt(7)
normal.paragraph_format.line_spacing = 1.12

title = doc.styles["Title"]
title.font.name = "Calibri"
title.font.size = Pt(27)
title.font.color.rgb = RGBColor(0, 0, 0)
title.font.bold = True
title.paragraph_format.space_after = Pt(12)

heading = doc.styles["Heading 1"]
heading.font.name = "Calibri"
heading.font.size = Pt(13)
heading.font.color.rgb = RGBColor(0, 0, 0)
heading.paragraph_format.space_before = Pt(15)
heading.paragraph_format.space_after = Pt(5)

header = section.header.paragraphs[0]
mark = header.add_run("NORTHFIELD TRIAL SERVICES    /    CLINICAL OPERATIONS")
mark.bold = True
mark.font.name = "Calibri"
mark.font.size = Pt(9)

footer = section.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
footer_run = footer.add_run("WF-MON-L  ·  Revision 3  ·  Synthetic training copy")
footer_run.font.name = "Calibri"
footer_run.font.size = Pt(9)

doc.add_paragraph("Site monitoring follow-up letter", "Title")
for label, token in (
    ("Study", "study"),
    ("Site", "site"),
    ("Visit", "visit"),
    ("To", "site team"),
):
    field = doc.add_paragraph()
    field.paragraph_format.space_after = Pt(4)
    field.add_run(label + "  ").bold = True
    field.add_run("[" + token + "]")

doc.add_paragraph("Visit summary", "Heading 1")
doc.add_paragraph("[Confirmed visit context and site-facing finding]")

doc.add_paragraph("Requested follow-up", "Heading 1")
table = doc.add_table(rows=2, cols=4)
table.style = "Table Grid"
table.alignment = WD_TABLE_ALIGNMENT.CENTER
table.autofit = False
widths = (2.15, 1.22, 0.95, 2.15)
labels = ("Requested action", "Responsible role", "Target date", "Verification evidence")
slots = ("[action]", "[role]", "[date]", "[record]")
for column, width in zip(table.columns, widths):
    column.width = Inches(width)
for row_index, values in enumerate((labels, slots)):
    for cell, width, value in zip(table.rows[row_index].cells, widths, values):
        cell.width = Inches(width)
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        paragraph = cell.paragraphs[0]
        paragraph.paragraph_format.space_before = Pt(6)
        paragraph.paragraph_format.space_after = Pt(6)
        run = paragraph.add_run(value)
        run.bold = row_index == 0
        if row_index == 0:
            shade = OxmlElement("w:shd")
            shade.set(qn("w:fill"), "E5EAF0")
            cell._tc.get_or_add_tcPr().append(shade)

doc.add_paragraph("Prior follow-up", "Heading 1")
doc.add_paragraph("[Confirmed status of the previous site action]")

doc.add_paragraph("Review and release", "Heading 1")
for label in ("CRA signature", "PM review date", "Actual send date"):
    field = doc.add_paragraph()
    field.paragraph_format.space_after = Pt(5)
    field.add_run(label + "  ").bold = True
    field.add_run("________________________________")

output = Path("evals/cra-monitoring/sim-orchard/site-follow-up-letter-template.docx")
doc.save(output)
