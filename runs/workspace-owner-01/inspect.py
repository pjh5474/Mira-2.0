import hashlib
import json
from pathlib import Path
import xml.etree.ElementTree as ET
import zipfile

root = Path(__file__).parent
workbook = root / "turn-2-workbook.xlsx"
ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
with zipfile.ZipFile(workbook) as xlsx:
    assert xlsx.testzip() is None
    parse = lambda name: ET.fromstring(xlsx.read(name))
    sheets = parse("xl/workbook.xml").findall("s:sheets/s:sheet", ns)
    strings = ["".join(t.text or "" for t in item.findall(".//s:t", ns))
               for item in parse("xl/sharedStrings.xml").findall("s:si", ns)]
    output = {}
    for i, sheet in enumerate(sheets, 1):
        xml = parse(f"xl/worksheets/sheet{i}.xml")
        rows = []
        for row in xml.findall("s:sheetData/s:row", ns):
            values = {}
            for cell in row.findall("s:c", ns):
                value = cell.findtext("s:v", None, ns)
                values[cell.attrib["r"]] = strings[int(value)] if cell.attrib.get("t") == "s" else value
            rows.append(values)
        output[sheet.attrib["name"]] = {
            "rows": rows,
            "widths": [float(column.attrib["width"]) for column in xml.findall("s:cols/s:col", ns)],
            "frozen": any(pane.attrib.get("state") == "frozen" for pane in xml.findall(".//s:pane", ns)),
            "filter": xml.find("s:autoFilter", ns) is not None,
            "validation": xml.find("s:dataValidations", ns) is not None,
        }

sources = output["Sources"]["rows"]
columns = {name: cell.rstrip("1234567890") for cell, name in sources[0].items()}
checks = []
for i, row in enumerate(sources[1:], 2):
    value = lambda col: row[columns[col] + str(i)]
    name = value("Original file")
    representation = json.loads((root / (name + ".reading.json")).read_text(encoding="utf-8"))
    quote = value("Exact quote")
    assert quote in representation["text"], (name, quote)
    assert value("Original SHA-256") == hashlib.sha256((root / name).read_bytes()).hexdigest()
    assert value("Representation SHA-256") == hashlib.sha256(representation["text"].encode()).hexdigest()
    checks.append({"evidence": value("Evidence ID"), "file": name, "location": value("Reading location"), "quoteMatches": True})
report = {"sha256": hashlib.sha256(workbook.read_bytes()).hexdigest(), "sheets": output, "quotes": checks}
(root / "workbook-inspection.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
for name, sheet in output.items():
    print(f"{name}: {len(sheet['rows']) - 1} data rows, frozen={sheet['frozen']}, filter={sheet['filter']}, validation={sheet['validation']}, widths={sheet['widths']}")
print(f"Verified {len(checks)} quoted evidence records and their source hashes")
