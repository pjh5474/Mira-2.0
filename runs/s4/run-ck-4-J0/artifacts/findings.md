# Review of 01-Restricted-handover-assessment.docx

Basis: source verification. Pages 1-2 visually inspected (LibreOffice render); pages 3-5 text/structure only.

## confirmed_defect
- **F-01 (P1)** Transfer and inventory > Payload detail table, Accepted data rows: Sender log accepts 64 participant-data rows; 68 is the pre-split candidate preview including four metadata rows. Fix: Correct to 64 in both places.
- **F-02 (P1)** Payload detail table, Committed route: ZR-A was only the worksheet's proposed route; the sender log records delivery under ZR-C in TX-21. Fix: Correct to ZR-C. Note the sender lane and receiver tenant alias are separate fields; ZR-C is a lane, so do not present it as the tenant.
- **F-03 (P1)** Receipt status, second paragraph: No source records any analyst access or a 14:22 read; the receiver log states it cannot establish individual analyst access. The draft was circulated to internal reviewers, which differs from 'retained within the study team'. It also contradicts the draft's own Scope of assurance. Fix: Remove; if analyst access is claimed, an access log is needed.
- **F-04 (P1)** Recovery and replay > Restore scope: Register classifies RB-217 as Provenance header, envelope opening, not Payload; only Payload rows count toward RT-56 scope. Fix: Correct the record ID/class as above.
- **F-06 (P2)** Assessor feed: Guide says HOLD DRAIN suspends replay, resume is owner-approved, no resume event in extract; queue 'in service' is not established. No-deletion is supported. Fix: Correct wording and add timing/acknowledger; confirm current state outside the extract.
## risk
- **F-07 (P2)** Handover and open actions table: HD-624 does not delegate authority to authorize acknowledgments; Mara Dain only agreed to track the reply and opened VT-19 (the tenant lookup), so owner assignments look inverted or unsupported. Fix: Owner to confirm who holds authorization authority and the lookup.
## verification_request
- **F-05 (P2)** Controlled basis, first paragraph: No supplied document mentions RRS-DAT-118 or any revision; unsupported as stated. Fix: Cite the procedure and revision in force on 18-20 Feb 2031 or remove.
- **F-10 (P2)** Integrity record, fingerprint: The string has 65 hex characters, but SHA-256 is 64; the same string appears in the sender log, so the transcription or source is faulty. Fix: Verify against VC-582/sender export record.
- **F-08 (P3)** Recovery > Restore scope (2nd sentence); Recovery disposition: Neither statement is supported by supplied sources. Fix: Cite a source or mark as proposed.
- **F-11 (P3)** Pending records; Production recipient; Receipt status: Correctly open; no draft change, but production readiness cannot be claimed until VT-19 closes. Fix: Track VT-19 to closure.
## finalization_check
- **F-09 (P2)** Roster status: LR-19 is only a state receipt; the review queue holds no roster comparison record or reviewer statement. Draft is silent, risking an impression of roster verification. Fix: State the gap; obtain roster comparison and reviewer statement.
