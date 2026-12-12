import pathlib, sys
p = pathlib.Path.home() / ".claude/skills/xlsx/SKILL.md"
s = p.read_text(encoding="utf-8")
for old, new in [
    ("| **Bulk data** in or out | `pandas` (`read_excel`, `to_excel`) |",
     "| **Bulk data** in or out | `openpyxl` (`iter_rows(values_only=True)`, `ws.append`) |"),
    ("| **Quick look** at a sheet | `markitdown file.xlsx` — `## SheetName` per sheet; reads `.xlsm` too. No cell coordinates, so don't plan edits from it |",
     "| **Quick look** at a sheet | a short `openpyxl` script printing each sheet's `dimensions` and first rows, with cell coordinates |"),
    ("> `openpyxl`, `pandas`, and `markitdown` are preinstalled — do not run `pip install` first; write the script and import directly. Only if an import fails (or the `markitdown` command is missing): `pip install` the missing package.",
     "> In this environment `openpyxl` and LibreOffice are preinstalled; `pandas` and `markitdown` are **not** installed. Do not run `pip install`: use `openpyxl` to read and write, and LibreOffice (`scripts/recalc.py`) to recalculate."),
    ("`openpyxl`, `pandas`, `markitdown` (pip, preinstalled — install only if an import fails or the command is missing)",
     "`openpyxl` (preinstalled; `pandas` and `markitdown` are not installed in this environment — do not install them)"),
]:
    if s.count(old) != 1:
        sys.exit("xlsx Skill correction: upstream text not found: " + old[:60])
    s = s.replace(old, new)
p.write_text(s, encoding="utf-8")
