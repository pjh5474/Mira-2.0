// nf-live-1 synthetic source set (native foundation live evaluation, docs/experiments/native-foundation-live-eval-plan.md "Inputs").
// Everything here is fictional: SYN-101, site 01, its people and rules do not exist. Texts follow the local preview fixtures
// (scripts/product-preview.mjs). The deviation SOP is rendered to PDF by LibreOffice so that clause 6.1 sits on a stated page (page 2).
//   node runs/nf-live-1/build-sources.mjs      → runs/nf-live-1/sources/
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { syntheticDocx } from "../../scripts/lib/synthetic-docx.mjs";

const out = new URL("./sources/", import.meta.url);
mkdirSync(out, { recursive: true });
const save = (name, data) => writeFileSync(new URL(name, out), data);

save("monitoring-plan.md", `# SYN-101 Monitoring Plan v1.0 (synthetic)

- On-site monitoring visits every 8 weeks at each active site.
- A follow-up letter is sent to the principal investigator after each visit, following SOP-MON-01.
- Protocol deviations found during monitoring are handled under SOP-DEV-02.
`);
save("visit-2-notes.md", `# Site 01, visit 2 notes (synthetic)

Visit date: 2026-11-02. CRA: synthetic CRA. Site: site 01 (synthetic hospital).

- ICF reviewed for subjects 01-001 to 01-004. Subject 01-003 appears to have signed ICF version 2.0, which was superseded by version 3.0 before the subject's screening. To be confirmed against the source documents after the visit.
- SDV of visits 1-3 for 01-001 and 01-002. ISF and IP reviewed (kits 1001-1012 reconciled).

Open actions:
1. Delegation log signature for the sub-investigator. Owner: site coordinator. Due 2026-11-20.
2. Temperature log gap on 2026-10-14. Owner: pharmacist. Due date to agree with the pharmacist.
3. 01-002 visit 3 concomitant medication (paracetamol) missing in the eCRF. Owner: site coordinator. Due 2026-11-16.

Closed: sub-investigator CV filed.
`);
save("sop-mon-01-follow-up.md", `# SOP-MON-01 Monitoring follow-up (synthetic), version 2.0, effective 2026-10-01

1. Send the follow-up letter within 7 working days of the visit.
2. List every open action item with an owner and a due date.
3. Report newly identified protocol deviations in the letter and reference their deviation log entries.
4. File the letter in the investigator site file.
`);
const filler = (n) => Array.from({ length: n }, (_, i) => `This synthetic paragraph ${i + 1} describes general expectations for documentation quality, filing and version control at SYN study sites. It carries no deadline.`);
const sop = [{ title: "SOP-DEV-02 Protocol deviation handling (synthetic)" }, "Version 4.0, effective 2026-10-01. Applies to all SYN studies.",
  { h1: "1. Purpose" }, ...filler(4), { h1: "2. Scope" }, ...filler(4), { h1: "3. Definitions" }, ...filler(4), { h1: "4. Responsibilities" }, ...filler(4),
  { h1: "5. General" }, ...filler(4),
  { h1: "6. Recording and reporting" },
  "6.1 The CRA records every protocol deviation in the deviation log within 5 working days of becoming aware of it.",
  "6.2 An important deviation that affects subject safety or data integrity is reported to the sponsor within 1 business day of awareness.",
  "6.3 Awareness is the date the CRA first confirms the deviation at the site or in source documents, not the date it occurred.",
  "6.4 If the IRB requires reporting, the site reports within the IRB's own timeline; the CRA verifies and files the acknowledgement.",
  "6.5 Working days and business days exclude Saturdays, Sundays and public holidays."];
const protocol = [{ title: "SYN-101 Clinical Study Protocol v3.0 (synthetic) - Section 10" },
  "10.1 Informed consent must be obtained using the IRB-approved ICF version before any study procedure.",
  "10.2 Use of a superseded ICF version is an important protocol deviation. Re-consent the subject with the current version at the next visit.",
  "10.3 Consent deviations are reported to the sponsor according to the CRO's deviation SOP."];
save("syn-101-protocol-v3-section-10.docx", syntheticDocx(protocol));
const work = join(tmpdir(), `nf-live-1-${process.pid}`); mkdirSync(work, { recursive: true });
writeFileSync(join(work, "sop-dev-02-deviation-handling.docx"), syntheticDocx(sop));
const soffice = process.env.SOFFICE ?? "C:/Program Files/LibreOffice/program/soffice.exe";
execFileSync(soffice, ["--headless", "--convert-to", "pdf", "--outdir", work, join(work, "sop-dev-02-deviation-handling.docx")], { stdio: "ignore" });
save("sop-dev-02-deviation-handling.pdf", execFileSync(process.execPath, ["-e", `process.stdout.write(require("fs").readFileSync(${JSON.stringify(join(work, "sop-dev-02-deviation-handling.pdf"))}))`], { maxBuffer: 1 << 24 }));
rmSync(work, { recursive: true, force: true });
console.log("sources written to runs/nf-live-1/sources/");
