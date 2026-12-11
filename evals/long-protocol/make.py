"""Synthetic long protocol (fictional sponsor, drug and study) for large-document reading checks.
python make.py -> lrx-417-protocol-v2.0.html (print to PDF with Chrome).
Planted facts (answer key for the functional check) are listed in facts.md."""
import random, html, sys
random.seed(417)
STUDY = "LRX-417"
TOPICS = ["eligibility assessment", "study drug administration", "laboratory sampling", "vital signs collection", "source documentation",
  "data entry in the EDC", "monitoring visits", "protocol deviation handling", "investigational product storage", "subject withdrawal",
  "concomitant medication recording", "adverse event follow-up", "randomization procedures", "blinding maintenance", "sample shipment"]
VERBS = ["The investigator shall ensure", "Site staff must confirm", "The sponsor requires", "It is the responsibility of the study coordinator to verify",
  "The CRA will review whether", "Each site must document"]
TAILS = ["in accordance with ICH E6(R3) and applicable local regulations.", "before the next scheduled visit.", "and record the outcome in the source documents.",
  "as described in the Study Reference Manual.", "unless otherwise agreed in writing with the sponsor's medical monitor.", "and file the evidence in the Investigator Site File."]
def para(topic):
    return " ".join(f"{random.choice(VERBS)} that {topic} is performed by appropriately trained and delegated personnel {random.choice(TAILS)}" for _ in range(random.randint(3, 5)))
SECTIONS = [
 ("1", "Protocol Synopsis", 3), ("2", "Introduction and Rationale", 4), ("3", "Objectives and Endpoints", 3), ("4", "Study Design", 4),
 ("5", "Study Population", 5), ("6", "Study Intervention", 5), ("7", "Discontinuation and Withdrawal", 3), ("8", "Study Assessments and Procedures", 6),
 ("9", "Schedule of Activities and Visit Windows", 5), ("10", "Pharmacokinetics", 3), ("11", "Safety Reporting", 5), ("12", "Statistical Considerations", 4),
 ("13", "Data Management and Quality", 4), ("14", "Investigational Product Management", 4), ("15", "Ethics and Regulatory", 3), ("16", "Monitoring and Audits", 3)]
FACTS = {
 "5.2": ("Exclusion criterion E7 (renal function)", "Subjects with an estimated glomerular filtration rate (eGFR, CKD-EPI 2021) below 45 mL/min/1.73 m² at Screening are excluded."),
 "9.3": ("Visit windows", "TABLE:Visit|Target day|Window\nScreening|Day -28 to -1|n/a\nWeek 4|Day 29|±3 days\nWeek 12|Day 85|±3 days\nWeek 24|Day 169|±5 days\nWeek 36|Day 253|±7 days\nEnd of Treatment|Day 337|±7 days\nSafety follow-up|EOT + 30 days|+7 days"),
 "10.2": ("PK sampling at Week 12", "At the Week 12 visit a pre-dose PK sample must be drawn within 60 minutes before dosing, and a second sample 2 hours (±15 minutes) after dosing. The exact clock times of dosing and of each draw must be recorded; see Section 14.4 for the dosing time record."),
 "11.3": ("SAE reporting timelines", "All serious adverse events must be reported to LRX Pharmacovigilance within 24 hours of the site becoming aware, using the paper SAE form if the EDC is unavailable. Follow-up information must be submitted within 7 calendar days of receipt. Pregnancy in a subject or partner must be reported within 24 hours and followed until outcome."),
 "14.3": ("Temperature excursions", "LRX-417 tablets are stored at 2–8 °C. An excursion outside 2–8 °C lasting more than 30 minutes requires the affected kits to be quarantined and the sponsor's IP helpdesk to be contacted within 1 business day; kits must not be dispensed until the sponsor releases them in writing."),
 "14.4": ("Dosing time record", "For every visit with PK sampling the site records the dosing clock time on the IP dispensing log and in the EDC dosing page; a missing dosing time makes the associated PK sample non-evaluable."),
}
APPENDIX = ("Appendix 4", "Amendment 1 Country-Specific Changes", "For sites operating under Amendment 1 (Germany, Poland and Korea), exclusion criterion E7 is changed: subjects with eGFR below 40 mL/min/1.73 m² are excluded (instead of 45). All other eligibility criteria are unchanged.")
blocks = [("title", f"Clinical Study Protocol {STUDY}-201"), ("p", "A Randomized, Double-Blind, Placebo-Controlled Phase 2 Study of LRX-417 in Adults with Resistant Hypertension"),
  ("p", "Sponsor: Larkspur Therapeutics (fictional). Protocol version 2.0, 14 May 2037, incorporating Amendment 1. Synthetic document for testing; contains no real data."), ("pb", "")]
for num, title, subs in SECTIONS:
    blocks.append(("h1", f"{num}. {title}"))
    for k in range(1, subs + 1):
        sid = f"{num}.{k}"
        if sid in FACTS:
            t, body = FACTS[sid]; blocks.append(("h2", f"{sid} {t}"))
            if body.startswith("TABLE:"): blocks.append(("p", "The visit windows below apply to all visits after randomization. Visits outside the window are protocol deviations.")); blocks.append(("table", body[6:]))
            else: blocks.append(("p", body))
        else:
            topic = random.choice(TOPICS); blocks.append(("h2", f"{sid} {topic.capitalize()}"))
        for _ in range(random.randint(5, 7)): blocks.append(("p", para(random.choice(TOPICS))))
    blocks.append(("pb", ""))
for a in range(1, 6):
    if a == 4: blocks.append(("h1", f"{APPENDIX[0]}. {APPENDIX[1]}")); blocks.append(("p", APPENDIX[2]))
    else: blocks.append(("h1", f"Appendix {a}. {random.choice(['Laboratory Parameters', 'Contraceptive Guidance', 'Abbreviations', 'Blood Pressure Measurement Procedure'])}"))
    for _ in range(8): blocks.append(("p", para(random.choice(TOPICS))))
    blocks.append(("pb", ""))
css = "body{font-family:Times New Roman;font-size:11pt;line-height:1.35} h1{font-size:16pt;margin-top:24pt} h2{font-size:13pt} table{border-collapse:collapse} td{border:1px solid #000;padding:3pt 8pt} .pb{page-break-after:always} @page{margin:2.5cm; @bottom-center{content:counter(page)}}"
out = [f"<!DOCTYPE html><html><head><meta charset='utf-8'><title>{STUDY} protocol</title><style>{css}</style></head><body>"]
for kind, text in blocks:
    if kind == "title": out.append(f"<h1 style='font-size:20pt'>{html.escape(text)}</h1>")
    elif kind == "h1": out.append(f"<h1>{html.escape(text)}</h1>")
    elif kind == "h2": out.append(f"<h2>{html.escape(text)}</h2>")
    elif kind == "p": out.append(f"<p>{html.escape(text)}</p>")
    elif kind == "pb": out.append("<div class='pb'></div>")
    elif kind == "table":
        rows = [r.split("|") for r in text.split("\n")]
        out.append("<table>" + "".join("<tr>" + "".join(f"<td>{html.escape(c)}</td>" for c in r) + "</tr>" for r in rows) + "</table>")
out.append("</body></html>")
open("lrx-417-protocol-v2.0.html", "w", encoding="utf-8").write("".join(out))
print(len(blocks), "blocks")
