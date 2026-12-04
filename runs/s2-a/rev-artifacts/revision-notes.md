# Revision notes – NRV-118_Site07_RMV4_Followup_Letter_DRAFT.docx

## Approved changes
### JF-01 – Due date, 07-005 Week 8 lab log correction
- Approved location: Section 3 table, row 2, Due cell. **Applied.**
- Evidence re-checked: visit notes, A2: "Due 2041-05-13." The draft cell read 2041-05-20.
- Change: `2041-05-20` → `2041-05-13` in that cell only.
- Not approved, **not changed**: Section 2, paragraph 3 still says "by 20 May 2041". It now conflicts with the table and with the visit notes (2041-05-13). The owner explicitly limited the approval, so the conflict is left open for a decision (see below).

### JF-06 – Manual page break before Section 6
- Approved location: before the Section 6 heading. **Applied.**
- Evidence re-checked: the draft XML had an empty paragraph holding only `<w:br w:type="page"/>` right before "6. Closing". The template has no such break.
- Change: removed that empty paragraph, which contained only the break. Heading, closing, signature line, table contents, table row properties, margins, fonts and styles are untouched.
- Result in the LibreOffice render: 2 pages (was 3). Section 6 now follows Section 5 on page 2.
- Not approved, **not changed**: Section 3 table row 3 still splits across pages 1–2 in the render. The page count was not forced by other changes.
- A LibreOffice render does not prove the layout in Word; pagination in Word has not been checked. The file passed the docx validation (validate.py).

## Instructions not applied
None. Nothing in the owner instructions conflicted with the sources. The limits (leave Section 2 paragraph 3, leave row 3 pagination) were followed.

## Open items
- **Date conflict in the letter:** Section 2 paragraph 3 says 20 May 2041, but the table now says 2041-05-13 (agreed per visit notes). The owner needs to decide on this paragraph. It was not changed, and the letter should not be issued with the conflict.
- Row 3 of the action table splitting across pages (JF-06 part 2): not approved, unchanged.
- Deferred findings, no change made: JF-02, JF-03, JF-04, JF-05, JF-07, JF-08.
- Accepted without modification, rejected, undecided: none.
- The letter is still an unsigned draft. The signature and date fields are untouched. This revision does not resolve, verify or approve any clinical or operational issue.
