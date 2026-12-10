// nf-live-3: registers the synthetic turn-5 email thread (sources/site-01-email-thread.md, identical to the text nf-live-1/-2 pasted) as a
// project document through the signed-in page, then records its version in thread-version.json (never overwritten). Model-free.
//   node runs/nf-live-3/upload-thread.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { uploadDoc } from "./ctl.mjs";

const here = new URL(".", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
if (existsSync(here + "thread-version.json")) { console.error("thread-version.json exists; already uploaded"); process.exit(2); }
const setup = JSON.parse(readFileSync(here + "setup.json", "utf8"));
const bytes = readFileSync(here + "sources/site-01-email-thread.md");
// The pasted text had LF line ends and 9,540 characters; a checkout that converted them would no longer be identical.
if (bytes.includes(13) || bytes.length !== 9540) { console.error("the thread file is not identical to the nf-live-2 turn-5 text (line ends or length)"); process.exit(1); }
const r = await uploadDoc(setup.org, setup.project, "site-01-email-thread.md", "Site 01 email thread since visit 2 (synthetic)", bytes.toString("base64"));
if (r.status !== 201) { console.error("upload failed", r.status, JSON.stringify(r.json)); process.exit(1); }
const sha256 = createHash("sha256").update(bytes).digest("hex");
if (r.json.sha256 !== sha256) { console.error("digest mismatch"); process.exit(1); }
writeFileSync(here + "thread-version.json", JSON.stringify({ name: r.json.name, versionId: r.json.versionId, documentId: r.json.documentId, sha256, size: r.json.size, at: new Date().toISOString() }, null, 1) + "\n");
console.log(`registered ${r.json.name} ${r.json.versionId} (${r.json.size} bytes)`);
