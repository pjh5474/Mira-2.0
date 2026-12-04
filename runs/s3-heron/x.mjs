import { readFileSync, readdirSync } from "node:fs";
import { unzipSync, strFromU8 } from "file:///C:/Users/warwa/Documents/Mira/node_modules/fflate/esm/browser.js";
for (const d of readdirSync(".").filter((x) => x.startsWith("out-"))) {
  const f = readdirSync(d).find((x) => x.endsWith(".docx")); const z = unzipSync(new Uint8Array(readFileSync(`${d}/${f}`)));
  const t = strFromU8(z["word/document.xml"]).replace(/<\/w:p>/g, "\n").replace(/<\/w:tc>/g, " | ").replace(/<[^>]+>/g, "");
  console.log("\n=====", f, "\n" + t);
}
