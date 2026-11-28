"""Bounded format-library access for one staged, authorized original."""
import datetime as dt
import json
import re
import subprocess
import sys
import zipfile

if sys.platform.startswith("linux"):
    import resource

    resource.setrlimit(resource.RLIMIT_AS, (384 * 1024 * 1024, 384 * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_CPU, (7, 8))


def reply(location, text, limitations, truncated=False, cells=None):
    clipped = text.encode("utf-8")[:4200].decode("utf-8", "ignore")
    result = {"location": location, "text": clipped, "limitations": limitations,
              "truncated": truncated or clipped != text}
    if cells is not None:
        result["cells"] = list(cells)
        while True:
            result["text"] = "\n".join(cell_line(cell) for cell in result["cells"])
            if len(json.dumps(result, ensure_ascii=False).encode()) <= 6200 or not result["cells"]:
                break
            result["cells"].pop()
            result["truncated"] = True
    print(json.dumps(result, ensure_ascii=False, allow_nan=False))


def office_limit(path):
    with zipfile.ZipFile(path) as archive:
        members = archive.infolist()
        if len(members) > 1024 or sum(item.file_size for item in members) > 40 * 1024 * 1024:
            raise ValueError("office archive exceeds the expanded document limit")


def table_text(rows):
    return "\n".join(" | ".join(str(v if v is not None else "").strip()[:240] for v in row[:16]) for row in rows[:32])


def pdf(path, args):
    limitations = "Original PDF pages. Text and table layout are derived. Scans need OCR and are unavailable here."
    if "page" not in args:
        info = subprocess.check_output(["pdfinfo", path], text=True, encoding="utf-8", errors="replace")
        pages = re.search(r"(?m)^Pages:\s+(\d+)", info)
        reply("PDF document", f"Pages: {pages[1]}" if pages else "Page count unavailable.", limitations)
        return
    page_no = args["page"]
    if "table" in args:
        import pdfplumber
        with pdfplumber.open(path) as book:
            if page_no > len(book.pages):
                raise ValueError("PDF page not found")
            tables = book.pages[page_no - 1].find_tables()
            number = args["table"]
            if number > len(tables):
                raise ValueError("PDF table not found on selected page")
            rows = tables[number - 1].extract()
            reply(f"Page {page_no}, detected table {number}", table_text(rows),
                  limitations + " Table structure is estimated.", len(rows) > 32 or any(len(r) > 16 for r in rows))
    else:
        page = str(page_no)
        text = subprocess.check_output(["pdftotext", "-enc", "UTF-8", "-layout", "-f", page, "-l", page, path, "-"]).decode("utf-8")
        reply(f"Page {page_no}", text.rstrip("\f\n") or "No text layer content on this page.", limitations)


def docx(path, args):
    from docx import Document
    from docx.table import Table

    office_limit(path)
    document = Document(path)
    blocks = list(document.iter_inner_content())
    tables = [block for block in blocks if isinstance(block, Table)]
    limit = "Main document body. Locations use body block and table order. Page layout, headers, footnotes and tracked changes are not included."
    if "table" in args:
        number = args["table"]
        if number > len(tables):
            raise ValueError("DOCX table not found")
        rows = tables[number - 1].rows
        lines = []
        seen = {}
        for i, row in enumerate(rows[:32], 1):
            col = row.grid_cols_before + 1
            values = []
            for cell in row.cells[:16]:
                coordinate = f"R{i}C{col}"
                first = seen.setdefault(cell._tc, coordinate)
                value = cell.text.replace("\n", " ").strip()[:220] if first == coordinate else "merged with " + first
                values.append(f"{coordinate}: {value}")
                col += 1
            lines.append(" | ".join(values))
        reply(f"Body table {number}", "\n".join(lines), limit + " Merge aliases refer to the originating cell.",
              len(rows) > 32 or any(len(r.cells) > 16 for r in rows[:32]))
    elif "block" in args:
        number = args["block"]
        if number > len(blocks) or isinstance(blocks[number - 1], Table):
            raise ValueError("DOCX paragraph block not found; use table for table content")
        lines = []
        end = min(len(blocks), number + 11)
        for i in range(number - 1, end):
            block = blocks[i]
            lines.append(f"Block {i + 1}: " + ("[table]" if isinstance(block, Table) else block.text))
        reply(f"Body blocks {number}–{end}", "\n".join(lines), limit, end < len(blocks))
    else:
        lines = []
        table_no = 0
        for i, block in enumerate(blocks[:60], 1):
            if isinstance(block, Table):
                table_no += 1
                lines.append(f"Block {i}: table {table_no}")
            else:
                lines.append(f"Block {i} ({block.style.name}): {block.text[:100]}")
        reply("DOCX body outline", "\n".join(lines), limit, len(blocks) > 60)


def scalar(value):
    if isinstance(value, (dt.date, dt.time, dt.datetime)):
        return value.isoformat()
    if isinstance(value, dt.timedelta):
        return str(value)
    if value is None or isinstance(value, (bool, int, float)):
        return value
    return str(value)[:240]


def cell_line(cell):
    if "formula" in cell:
        return f"{cell['cell']} [formula]: {cell['formula']} | stored result: {cell['cached']}"
    return f"{cell['cell']} [{cell['type']}]: {cell['value']}"


def xlsx(path, args):
    from openpyxl import load_workbook
    from openpyxl.utils.cell import get_column_letter, range_boundaries

    office_limit(path)
    values = load_workbook(path, read_only=True, keep_links=False)
    limitation = "Excel cells. Formulas are not recalculated. A stored result can be missing or stale. Formats, charts and comments are not rendered."
    try:
        if "sheet" not in args:
            reply("Workbook", "\n".join(f"{ws.title}: {ws.calculate_dimension(force=True)}" for ws in values.worksheets[:20]),
                  limitation, len(values.worksheets) > 20)
            return
        sheet = values[args["sheet"]]
        if "range" not in args:
            reply(sheet.title, f"Used range: {sheet.calculate_dimension(force=True)}", limitation)
            return
        address = args["range"]
        c1, r1, c2, r2 = range_boundaries(address)
        if not (1 <= c1 <= c2 <= 16384 and 1 <= r1 <= r2 <= 1048576 and (c2-c1+1)*(r2-r1+1) <= 48):
            raise ValueError("request a valid range of at most 48 cells")
        bounds = {"min_row": r1, "min_col": c1, "max_row": r2, "max_col": c2}
        options = load_workbook(path, read_only=True, keep_links=False, data_only=True)
        try:
            cached_rows = options[sheet.title].iter_rows(**bounds, values_only=True)
            rows = list(sheet.iter_rows(**bounds))
            caches = list(cached_rows)
        finally:
            options.close()
        cells = []
        for row_i in range(r2-r1+1):
            for col_i in range(c2-c1+1):
                cell = rows[row_i][col_i] if row_i < len(rows) else None
                value = getattr(cell, "value", None)
                kind = getattr(cell, "data_type", None)
                cached = caches[row_i][col_i] if row_i < len(caches) else None
                entry = {"cell": get_column_letter(c1 + col_i) + str(r1 + row_i), "type": {
                    "d": "date/time", "b": "boolean", "n": "number", "e": "error"
                }.get(kind, "blank" if value is None else "text"), "value": scalar(value)}
                if kind == "f":
                    entry.update(type="formula", value=None, formula=scalar(getattr(value, "text", value)) or "[formula unavailable]", cached=scalar(cached))
                cells.append(entry)
        reply(f"{sheet.title}!{address}", "", limitation, cells=cells)
    finally:
        values.close()


kind, path, encoded = sys.argv[1:4]
try:
    {"pdf": pdf, "docx": docx, "xlsx": xlsx}[kind](path, json.loads(encoded))
except (ValueError, KeyError, zipfile.BadZipFile, subprocess.CalledProcessError) as error:
    print(json.dumps({"error": str(error)[:240]}, ensure_ascii=False))
