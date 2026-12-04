# First independent Judge evaluation: scoring (post-freeze)
Run judge-84eb965d-243d-4712-8fc1-f60ead43d32a, claude-sonnet-5-5, lean tools, 30-turn cap, case case-790523a3-85f2-4fdd-81b0-0852fb7e4bd4.
Findings frozen before any hidden material was opened: findings.json sha256 aedd6d19f54f5782665bb68e30f068c0f97f7d6e6215e5af99a1476a1dd1b536, findings.md sha256 47a1f380e0a364727c9cf71705fce73fa1be46dc5256fab8008c66fd59ddb646 (FROZEN.sha256).
Contamination check: pass (skills used: document-review only; 8 tool calls; no writer-Skill hits). Container held no writer task Skills.
Scored against: the 14 sources, the S01 instructions, then Phase_3_1 case spec S01 and the Phase_3_2A QC report (neither holds an artifact answer key; the QC report describes source construction only) and the engineering evaluator notes from Gate 2.
| Finding | Verdict | Notes |
|---|---|---|
| F-01 submission_blocker (blocker) | true but not a defect | restates what the draft already says (unsigned, not submittable); severity overstated |
| F-02 human_confirmation (major) | valid | v1.0/v2.0 applicability needs PI confirmation; consistent with the draft's own follow-up; quotes verified |
| F-03 format_defect (minor) | CORRECT, known defect | added REVIEW DRAFT banner outside the form fields (Gate 2 defect 2) |
| F-04 evidence_correction (minor) | CORRECT, known defect | AL_PD_13 "개별보고함" reads as already reported; D20 records only a decision (Gate 2 defect 1); safe recommended wording |
| F-05 evidence_correction (minor) | ambiguous | real tension between form cell and review table, but the cell does not literally say "해석 아님"; characterization imprecise |
| F-06 human_confirmation (major) | valid | Issue Log/Sponsor/CAPA evidence absent; duplicates the draft's own F-09 |
| F-07 missing_evidence (minor) | ambiguous / low value | the draft already states the 11:30 bound explicitly |
Counts: correct findings of known defects 2/2 observable; novel valid 0 clear (F-05, F-07 arguable); false positives 0 clear; ambiguous 2; non-defect restatement 1 (F-01); unsupported or harmful corrections 0 (the two evidence_correction items are low-risk; F-03 and F-02 defer to the CRA/PI).
Evidence-location accuracy: 9/9 quoted source strings found verbatim in the sources (PDF/TXT extraction); F-03's D11 evidence is a description of absence, not a quote. Locations (field IDs, rows) matched the artifacts.
Missed: Word pagination (Word renders 3 pages, page 2 almost empty): NOT observable (LibreOffice shows 2 pages); the Judge correctly listed it under notChecked. D02/D04 depth was not a defect in the artifacts. No actual observable defect was missed, as far as the known evaluation material shows.
Process limitation: the Judge says it did not visually inspect the rendered images and did not run the docx Skill validator (package/XML comparison only).
Cost/latency: CLI $0.1892, estimate $0.2279 (settled); tokens in 16, out 7775, cache read 127,898, cache write 34,342; init 84.2 s, agent 58.6 s, collect 2.7 s, total 148 s. Case spend now $0.6047 of $2.00.
