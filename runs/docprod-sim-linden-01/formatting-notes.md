# Notes – site-visit-follow-up-revised.docx

## Change made
- One edit in a copy: added `<w:b/>` to the run properties of the disposition cell text "Open – not verified. Human review required." (Action tracker, Disposition column). The run's other properties (size 20) are unchanged.

## Method
- Input SHA-256 checked as a641f2491850a2c3a32d5710288bb3982cf7a309342ef39a79364a040738aae7, matching the brief. Input not modified.
- Rewrote the DOCX with a Python zipfile script. The single string replacement in `word/document.xml` asserted exactly one match. All other package parts were copied byte for byte.

## Checks
- Only `word/document.xml` differs from the input; the part list is identical.
- The sequence of all `w:t` text values is identical to the input, including the evidence summary and the blank CRA signature/review date line.
- The docx Skill `validate.py --original` passed (18 paragraphs before and after).
- Rendered with LibreOffice to PDF. The document has 1 page; I viewed it. The disposition text is bold, and the layout, table, header/footer and pagination look as in the original.

## Limitations
- The render is LibreOffice only. It does not prove the layout in Word.
- I did not render the input for a side-by-side comparison. The layout claim rests on the XML diff being limited to the one run property.
- The human review and signature fields are blank. Nothing was signed, sent or submitted.
- Disposition remains "Open – not verified"; a person must still verify and review it.
