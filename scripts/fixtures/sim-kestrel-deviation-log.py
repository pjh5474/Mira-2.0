# SIM-KESTREL fictional Protocol Deviation Log Working File (T_CR_003_03_02 V2.1). Synthetic training template, blank event rows.
# Usage: python scripts/fixtures/sim-kestrel-deviation-log.py <output.xlsx>
import sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation

out = sys.argv[1]
wb = Workbook()
ws = wb.active
ws.title = "Deviation Log"
thin = Side(style="thin", color="808080")
box = Border(left=thin, right=thin, top=thin, bottom=thin)
head = PatternFill("solid", fgColor="D9E1F2")

ws["A1"] = "Halden Clinical Research (fictional) - Protocol Deviation Log"
ws["A1"].font = Font(bold=True, size=13)
for row, (label, value) in enumerate([("Protocol No.", ""), ("Site No. / Name", ""), ("PI", ""), ("Prepared by (CRA)", "")], start=2):
    ws.cell(row=row, column=1, value=label).font = Font(bold=True)
    ws.cell(row=row, column=3, value=value).border = box
    ws.merge_cells(start_row=row, start_column=3, end_row=row, end_column=6)

columns = [
    ("No.", 6), ("Subject No.", 12), ("Visit", 10), ("Category", 16), ("Description", 44), ("Date of occurrence", 13),
    ("Date site aware", 13), ("Date CRA aware", 13), ("Date entered in log", 13), ("Sponsor classification\n(Important / Non-important / Pending)", 18),
    ("PI assessment under site rules\n(Major / Minor / Pending)", 18), ("IRB report required\n(Yes / No / Pending)", 14), ("IRB report due", 13),
    ("IRB submission / receipt evidence", 20), ("Sponsor notified (date)", 13), ("Immediate / corrective action", 28), ("Preventive action", 24),
    ("Status (Open / Closed)", 12), ("Closure date and evidence", 20), ("Comments", 24)
]
HEADER_ROW = 7
for col, (name, width) in enumerate(columns, start=1):
    cell = ws.cell(row=HEADER_ROW, column=col, value=name)
    cell.font = Font(bold=True, size=9)
    cell.fill = head
    cell.border = box
    cell.alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")
    ws.column_dimensions[cell.column_letter].width = width
ws.row_dimensions[HEADER_ROW].height = 48
for r in range(HEADER_ROW + 1, HEADER_ROW + 21):
    ws.cell(row=r, column=1, value=r - HEADER_ROW)
    for c in range(1, len(columns) + 1):
        ws.cell(row=r, column=c).border = box
        ws.cell(row=r, column=c).alignment = Alignment(wrap_text=True, vertical="top")

def choice(values, col):
    dv = DataValidation(type="list", formula1='"' + ",".join(values) + '"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(f"{col}{HEADER_ROW + 1}:{col}{HEADER_ROW + 20}")

choice(["Informed consent", "Eligibility", "Visit window", "Study procedure", "Delegation", "IP", "Safety reporting", "Other"], "D")
choice(["Important", "Non-important", "Pending"], "J")
choice(["Major", "Minor", "Pending"], "K")
choice(["Yes", "No", "Pending"], "L")
choice(["Open", "Closed"], "R")
ws.freeze_panes = f"C{HEADER_ROW + 1}"
ws.page_setup.orientation = "landscape"
ws.page_setup.fitToWidth = 1
ws.oddFooter.center.text = "T_CR_003_03_02 · Protocol Deviation Log · V2.1"
ws.oddFooter.right.text = "Page &P of &N"

guide = wb.create_sheet("Instructions")
for i, line in enumerate([
    "Protocol Deviation Log - completion instructions (fictional Working File T_CR_003_03_02 V2.1)",
    "1. One row per potential deviation. Enter it within the timeline in the monitoring SOP and inform the PM the same day.",
    "2. Record occurrence, site awareness and CRA awareness dates separately. Never reuse one for another.",
    "3. Sponsor classification and PI assessment are decisions of the named roles. Leave Pending until documented.",
    "4. IRB reporting follows the site's IRB policy. Record submission and receipt evidence, not the plan.",
    "5. Close a row only with documented evidence of completion.",
], start=1):
    guide.cell(row=i, column=1, value=line).font = Font(bold=(i == 1))
guide.column_dimensions["A"].width = 120
wb.properties.creator = "Halden Clinical Research (fictional)"
wb.properties.title = "Protocol Deviation Log T_CR_003_03_02 V2.1"
wb.save(out)
print("saved", out)
