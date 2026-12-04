# Synthetic SIM-PLOVER fixture for S3 echo acceptance (fictional study PLV-310, site PL-04). Writes into the directory given as argv[1].
import sys
from pathlib import Path
from docx import Document
from docx.shared import Pt

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)

def base(title, subject):
    d = Document()
    d.core_properties.title = title
    d.core_properties.subject = subject
    d.core_properties.author = "Harrow Lane Clinical (fictional)"
    d.core_properties.keywords = "synthetic, training, SIM-PLOVER"
    d.styles["Normal"].font.name = "Calibri"; d.styles["Normal"].font.size = Pt(11)
    sec = d.sections[0]
    sec.header.paragraphs[0].text = "Harrow Lane Clinical (fictional) | PLV-310"
    return d, sec

# Template 1: site follow-up letter
d, sec = base("Site follow-up letter template", "SIM-PLOVER synthetic letter template")
sec.footer.paragraphs[0].text = "FORM HLC-MON-07 Site Follow-up Letter v2.0 | Synthetic training template | Page footer must not change"
d.add_heading("Monitoring Visit Follow-up Letter", 1)
for line in ["Date: [letter date]", "To: [Principal Investigator name], [Site name] ([Site number])", "Study: PLV-310 (fictional)",
             "Visit: [visit type] on [visit date]", ""]:
    d.add_paragraph(line)
d.add_paragraph("Dear [Principal Investigator name],")
d.add_paragraph("Thank you for hosting the monitoring visit. This letter summarises the visit and the follow-up actions agreed with the site.")
d.add_heading("1. Visit summary", 2); d.add_paragraph("[Summary of activities performed]")
d.add_heading("2. Follow-up actions", 2); d.add_paragraph("[Numbered actions with owner and due date]")
d.add_heading("3. Next visit", 2); d.add_paragraph("[Planned date of the next visit]")
d.add_paragraph("Kind regards,"); d.add_paragraph("[Monitor name], Clinical Research Associate")
d.save(out / "plv-followup-letter-template.docx")

# Template 2: action item log
d, sec = base("Action item log template", "SIM-PLOVER synthetic action log template")
sec.footer.paragraphs[0].text = "FORM HLC-MON-11 Action Item Log v1.3 | Synthetic training template | Page footer must not change"
d.add_heading("Site Action Item Log", 1)
d.add_paragraph("Study: PLV-310 (fictional)    Site: [Site number]    Visit date: [visit date]")
t = d.add_table(rows=4, cols=5); t.style = "Table Grid"
for i, h in enumerate(["No.", "Action", "Owner", "Due date", "Status"]): t.cell(0, i).text = h
for r in range(1, 4): t.cell(r, 0).text = str(r)
d.add_paragraph("Log completed by: [Monitor name]")
d.save(out / "plv-action-log-template.docx")

(out / "pl04-visit-notes.txt").write_text("""SIM-PLOVER synthetic visit notes (fictional study PLV-310)
Site PL-04, Riverside Research Unit (fictional). Principal Investigator: Dr. Ilse Marren (fictional).
Visit: routine monitoring visit RMV-02 on 14 October 2036. Monitor: Tomas Eberly (fictional).

Activities: source data verification for subjects PL04-003, PL04-005 and PL04-007; investigator site file review; drug accountability.

Observations:
1. PL04-005: the week-8 vital signs were recorded in the source but not entered in the EDC. Site coordinator Ana Ruiz agreed to enter them by 28 October 2036.
2. The ISF delegation log lacks the signature of the new sub-investigator Dr. Paul Haddon (started 2 October 2036). PI to sign by 21 October 2036.
3. Drug accountability for kit PLV-K-0412: dispensing log shows 30 tablets returned; the pharmacy count was 28. Pharmacist Lena Cho to reconcile and document by 31 October 2036.
4. PL04-007: informed consent version 3.0 was signed on 9 September 2036, after version 4.0 was approved by the IRB on 1 September 2036. Re-consent on version 4.0 at the next visit; PI to confirm by 4 November 2036.

Next visit planned for 25 November 2036.
""", encoding="utf-8", newline="\n")
(out / "pl04-query-log.csv").write_text("""query_id,subject,form,field,status,opened,answered
Q-2201,PL04-003,Vital signs,Week 4 systolic BP,answered,2036-09-30,2036-10-06
Q-2214,PL04-005,Vital signs,Week 8 visit date,open,2036-10-14,
Q-2219,PL04-007,Informed consent,Version signed,open,2036-10-14,
""", encoding="utf-8", newline="\n")
(out / "pl04-site-email.txt").write_text("""From: Ana Ruiz, Study Coordinator, Riverside Research Unit (fictional)
To: Tomas Eberly, CRA (fictional)
Date: 15 October 2036
Subject: PLV-310 PL-04 follow-up

Hello Tomas,
Thank you for the visit yesterday. Dr. Marren will sign the delegation log for Dr. Haddon on 20 October. Lena will recount kit PLV-K-0412 this week.
Please note the next visit date: the PI asked to move it to 27 November 2036 because of a site holiday on 25 November.
Best regards, Ana
""", encoding="utf-8", newline="\n")
(out / "plv-monitoring-plan-excerpt.txt").write_text("""SIM-PLOVER synthetic monitoring plan excerpt (fictional study PLV-310, version 1.2)
Section 6.3 Follow-up letters: send a follow-up letter to the PI within 10 working days of each visit. List every action with an owner and a due date.
Section 6.4 Action item log: keep one action item log per visit; each action from the follow-up letter appears in the log with the same number.
""", encoding="utf-8", newline="\n")
print("\n".join(sorted(p.name for p in out.iterdir())))
