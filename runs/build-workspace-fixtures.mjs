import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import { buildXlsx } from "../src/export/xlsx.ts";

const out = new URL("../evals/clinical-workspace/", import.meta.url);
mkdirSync(out, { recursive: true });
const make = (name, bytes, locations, limitations, text) => {
  writeFileSync(new URL(name, out), bytes);
  writeFileSync(new URL(name + ".reading.json", out), JSON.stringify({ name,
    originalSha256: createHash("sha256").update(bytes).digest("hex"),
    reader: "Prepared synthetic source transcription", locations, limitations, text: text.join("\n") + "\n"
  }, null, 2) + "\n");
};

const memo = [
  "SIM-HARBOR | Sponsor startup memorandum",
  "Synthetic study HBR-2035 | Version 1.2 | Issued 2035-05-05",
  "Study-level release conditions",
  "Before release, the site must document applicable ethics acceptance,",
  "role-based training on protocol v2.1, and validated system access.",
  "Site release requires a written sponsor activation notice.",
  "A scheduled first screening or SIV is a planning milestone only.",
  "The startup lead confirms the evidence packet before sponsor release.",
  "Controlled distribution | Synthetic training materials"
];
const escapePdf = (s) => s.replace(/[\\()]/g, "\\$&");
const stream = "0.11 0.22 0.33 rg 58 745 495 3 re f\n" + memo.map((s, i) =>
  `BT /F1 ${i === 0 ? 19 : i === 2 ? 13 : 11} Tf 58 ${717-i*27} Td (${escapePdf(s)}) Tj ET`).join("\n");
const objects = [
  "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
  `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
];
let pdf = "%PDF-1.4\n";
const offsets = objects.map((object, i) => {
  const offset = Buffer.byteLength(pdf);
  pdf += `${i+1} 0 obj\n${object}\nendobj\n`;
  return offset;
});
const xref = Buffer.byteLength(pdf);
pdf += `xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10,"0")+" 00000 n \n").join("")}trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
make("harbor-startup-memo.pdf", pdf, "Page 1, Study-level release conditions", "Verbatim text in reading order. Page design and line positions are omitted.", ["[Page 1]", ...memo]);

const note = [
  "SIM-HARBOR | Startup handover",
  "Date: 2035-05-21 | From: Synthetic startup coordinator | To: CRA team",
  "Site HBR-014",
  "The ethics acceptance applies to protocol v2.1. The site sent the completed role training log on 2035-05-20.",
  "System access validation remains open for the backup coordinator; the systems administrator will confirm by 2035-05-23.",
  "Site HBR-027",
  "System access validation is complete. The site expects its protocol v2.1 ethics decision on 2035-05-26.",
  "The principal investigator's v2.1 training remains open. The site coordinator will confirm the training plan.",
  "Sponsor activation",
  "The release log has no written activation notice for either site as of 2035-05-21.",
  "Internal synthetic exercise | No participant data"
];
const xml = (s) => s.replace(/&/g, "&amp;").replace(/</g,"&lt;");
const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const docx = zipSync(Object.fromEntries(Object.entries({
  "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  "_rels/.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  "word/document.xml": `<w:document xmlns:w="${word}"><w:body>${note.map((s, i) =>
    `<w:p><w:pPr><w:spacing w:after="${[0,2,5,8].includes(i) ? 180 : 110}"/></w:pPr><w:r>${[0,2,5,8].includes(i)
      ? `<w:rPr><w:b/><w:color w:val="254765"/><w:sz w:val="${i === 0 ? 34 : 24}"/></w:rPr>` : ""}<w:t>${xml(s)}</w:t></w:r></w:p>`).join("")}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr></w:body></w:document>`
}).map(([name,value]) => [name,strToU8(value)])));
make("harbor-startup-handover.docx", docx, "Body sections Site HBR-014, Site HBR-027 and Sponsor activation", "Body text in reading order. Typography and pagination are omitted.", note);

const headings = ["Site", "Item", "Status", "Record date", "Assigned role", "Note"];
const rows = [
  ["HBR-014", "Ethics acceptance v2.1", "Documented", "2035-05-17", "Regulatory coordinator", "Acceptance logged"],
  ["HBR-014", "Role training v2.1", "Documented", "2035-05-20", "Site coordinator", "Training log received"],
  ["HBR-014", "Backup access validation", "Open", "2035-05-21", "Systems administrator", "Target 2035-05-23"],
  ["HBR-027", "System access validation", "Documented", "2035-05-19", "Systems administrator", "Site users verified"],
  ["HBR-027", "Ethics acceptance v2.1", "Expected", "2035-05-21", "Regulatory coordinator", "Decision expected 2035-05-26"],
  ["HBR-027", "Principal investigator training v2.1", "Open", "2035-05-21", "Site coordinator", "Training plan pending"],
  ["HBR-027", "Site initiation visit", "Planned", "2035-05-29", "CRA", "Tentative operational date"]
];
const bytes = await buildXlsx([{ name: "Readiness register", columns: headings.map((header,i) => ({ header, width: [15,36,18,16,27,36][i] })),
  rows: rows.map((row) => row.map((value,i) => i === 3 ? new Date(value + "T00:00:00Z") : value)) }]);
make("harbor-readiness-register.xlsx", bytes, "Readiness register!A1:F8", "Values only in sheet order. Dates are displayed in ISO format. No formulas, comments or hidden sheets are represented.",
  [`[Readiness register!A1:F8]`, `Row 1: ${headings.join(" | ")}`, ...rows.map((row,i) => `Row ${i+2}: ${row.join(" | ")}`)]);
