# E2 synthetic fixture quality control

The three files in [evals/e2-conversion](../../evals/e2-conversion) were generated locally from fictional study and site identifiers. The final saved files matched the byte sizes and SHA-256 hashes in the [landmark manifest](../../evals/e2-conversion/source-landmarks.json). The manifest is source truth prepared before any Cloudflare conversion.

| Fixture | Inspection of the saved artifact | Result |
|---|---|---|
| `sim-orbit-ko.pdf` | Rendered both pages with Windows PDF rendering and visually checked Hangul, table alignment, headings and the [1] note. Poppler `pdftotext -layout -enc UTF-8` independently recovered two pages, all three data rows and the note in reading order from the saved PDF. | Text layer, date roles, note scope and page separation locally exercised. |
| `sim-polar-register.docx` | Reopened the saved ZIP package and checked XML well-formedness, exact rows, two native two-column grid spans, and the footnote relationship. Its single reference is in table row 4 column 4 and resolves to footnote 1. | Content and native structure locally exercised. Word rendering was blocked by stalled background automation and the unavailable native preview. Pagination and visual layout remain unverified. |
| `sim-ember-sites.xlsx` | Reopened the saved package and checked sheet names and relationship IDs, matching headers, exact values, identifier string types, date serials and display format, formula expressions and stored numeric results. North H2 is absent from the cell stream and thus blank. South H2 contains the row note. | Sheet and cell structure locally exercised. Excel's native display and recalculation remain unverified. |

The Korean PDF was printed locally by the existing Chrome executable using the system Malgun Gothic font and a local HTML source. The Office packages were created locally as one-off fixture assets using the existing Python standard library. No document readers or parsers were added to Mira. The DOCX and XLSX omit author metadata properties. The actual cached spreadsheet totals are 43 and 21. The QC check independently recomputed them from their cells.

The documents skill's native visual check was blocked after the available Word automation stalled. Before an authorized remote run, reviewers who need native Word or Excel appearance as evidence should open the exact frozen files locally. Preserve the bytes and update the manifest only if a deliberate fixture revision is needed. All conversion fidelity and source-location availability remain unverified until E2 is authorized and run.
