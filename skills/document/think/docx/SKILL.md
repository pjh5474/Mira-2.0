---
name: docx-original
description: Read and review authorized Word body paragraphs and tables, including produced drafts.
---

Adapted from Anthropic's DOCX Skill at revision e4bb5d960d87126ff3b3a8af1a104b7db67560ba under Apache-2.0. The original license remains in skills/document/docx/LICENSE.txt.

- Use the outline to locate headings, paragraph blocks and tables. Each paragraph preview shows at most its first 100 characters. For originals, select a block or table with `readDocument`. For a produced draft, select it with `getDocumentProduction`.
- Inspect the target block or table and check the reported coverage before claiming document text is missing or proposing a content correction. If the selected view cannot establish what is present, record the uncertainty and leave the wording alone. A merge alias refers to one originating cell. Cite the filename, block or heading, and applicable table coordinates.
- Verify visual clipping, overflow, pagination and other layout findings on the actual rendered page or through a verified visual inspection. Attribute a specialist's visual findings to that specialist. If visual evidence is unavailable, report that layout remains unverified. Body reads also omit headers and tracked changes.
- Keep formatting-only requests focused on the specified change, preserving wording and unrelated document structure unless the owner separately approves a content correction.
