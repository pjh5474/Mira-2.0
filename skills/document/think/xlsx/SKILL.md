---
name: xlsx-original
description: Read authorized Excel cell ranges and create reusable editable evidence-linked workbooks.
---

Adapted from Anthropic's XLSX Skill at revision e4bb5d960d87126ff3b3a8af1a104b7db67560ba under Apache-2.0. The original license remains in skills/document/xlsx/LICENSE.txt.

Read the needed A1 range directly when the worksheet and range are known. Inspect sheet names or the used range only when needed to find a selection. Keep dates, numbers, booleans and blanks distinct. A formula and its saved value are separate, and the saved value may be missing or stale. Cite the original workbook, worksheet, and range or cells. When creating a workbook, use buildWorkbook with typed date objects and evidence ID objects. Keep qualifiers in separate text cells and avoid turning literal source text into a formula.
