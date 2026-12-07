# ADR-39 XLSX Working Files through the existing Writer

The Writer image already carries the vendored Anthropic `xlsx` Skill, `openpyxl` and LibreOffice Calc. Template-preserving XLSX production should reuse them instead of a custom spreadsheet engine. The Studio contract would need a `.xlsx` proposal output matched to an `.xlsx` template, XLSX structural checks alongside the existing DOCX verification, and Think inspection through the existing XLSX reader. Not implemented. SIM-KESTREL keeps Deviation Log row content in Think's handoff.
