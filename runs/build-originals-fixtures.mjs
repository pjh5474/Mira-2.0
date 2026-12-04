import { mkdirSync, writeFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { buildXlsx } from "../src/export/xlsx.ts";

const out = new URL("../evals/clinical-originals/", import.meta.url);
mkdirSync(out, { recursive: true });
const save = (name, bytes) => writeFileSync(new URL(name, out), bytes);
const pages = ["SIM-DAL: synthetic sponsor release memo", "Site DAL-021 requires written sponsor release.", "Target dates do not establish completion."];
const stream = pages.map((s, i) => `BT /F1 ${i === 0 ? 18 : 12} Tf 54 ${730-i*28} Td (${s}) Tj ET`).join("\n");
const parts = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
  `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
let pdf = "%PDF-1.4\n";
const positions = parts.map((part, i) => {
  const offset = Buffer.byteLength(pdf);
  pdf += `${i+1} 0 obj\n${part}\nendobj\n`;
  return offset;
});
const xref = Buffer.byteLength(pdf);
pdf += `xref\n0 ${parts.length+1}\n0000000000 65535 f \n${positions.map((p) => String(p).padStart(10,"0")+" 00000 n \n").join("")}trailer\n<< /Size ${parts.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
save("dal-release-memo.pdf", pdf);

const paragraph = (text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
const cell = (text, merged=false) => `<w:tc><w:tcPr>${merged ? '<w:gridSpan w:val="2"/>' : ""}</w:tcPr>${paragraph(text)}</w:tc>`;
const table = `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2800"/><w:gridCol w:w="2800"/></w:tblGrid><w:tr>${cell("개시 준비 상태", true)}</w:tr><w:tr>${cell("교육 기록")}${cell("미확인")}</w:tr></w:tbl>`;
const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const files = {
  "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  "_rels/.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  "word/document.xml": `<w:document xmlns:w="${word}"><w:body>${paragraph("SIM-DAL 개시 준비 인계")}${paragraph("기관 DAL-021 교육기록 확인이 필요합니다.")}${table}<w:sectPr/></w:body></w:document>`
};
save("dal-handover.docx", zipSync(Object.fromEntries(Object.entries(files).map(([name,value]) => [name,strToU8(value)]))));
save("dal-register.xlsx", await buildXlsx([{ name: "개시대장",
  columns: ["기관", "현황", "목표일", "확인 수", "미결 수", "합계", "비고"].map((header) => ({ header, width: 16 })),
  rows: [["DAL-021", "교육기록 미확인", new Date("2036-06-17T00:00:00Z"), 2, 1, { formula: "=SUM(D2:E2)" }, null]]
}]));
