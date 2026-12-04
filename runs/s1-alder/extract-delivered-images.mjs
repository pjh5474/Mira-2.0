// Read-only evidence extraction: writes the exact image payloads delivered to the model, as recorded in a Harness session trace.
// The base64 payload of each image block in a tool result is decoded and written byte-for-byte (no resizing, no recompression).
// Each image is associated with the tool_use that produced it (tool name and input path) and with its trace location.
// usage: node runs/s1-alder/extract-delivered-images.mjs <trace.jsonl> <outDir>
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";

const [tracePath, outDir] = process.argv.slice(2);
if (!tracePath || !outDir) { console.error("usage: <trace.jsonl> <outDir>"); process.exit(1); }
if (existsSync(outDir)) { console.error(`refusing to write into an existing directory: ${outDir}`); process.exit(1); }
mkdirSync(outDir, { recursive: true });

const sha = (b) => createHash("sha256").update(b).digest("hex");
const traceBytes = readFileSync(tracePath);
const lines = traceBytes.toString("utf8").split("\n");
const toolUses = new Map(); // tool_use id -> { name, input, line }
const images = [];

const walk = (o, path, line, ctx) => {
  if (!o || typeof o !== "object") return;
  if (o.type === "tool_use" && o.id) toolUses.set(o.id, { name: o.name, input: o.input, line });
  const here = o.type === "tool_result" && o.tool_use_id ? o.tool_use_id : ctx;
  if (o.type === "image" && o.source?.type === "base64") images.push({ line, path, toolUseId: here, mediaType: o.source.media_type, data: o.source.data });
  for (const k of Object.keys(o)) walk(o[k], `${path}.${k}`, line, here);
};
lines.forEach((l, i) => { if (l.trim()) walk(JSON.parse(l), "$", i + 1, null); });

const pngSize = (b) => (b.length > 24 && b.readUInt32BE(12) === 0x49484452 ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : null);
const records = images.map((im, n) => {
  const bytes = Buffer.from(im.data, "base64");
  const use = toolUses.get(im.toolUseId);
  const ext = im.mediaType === "image/png" ? "png" : im.mediaType === "image/jpeg" ? "jpg" : "bin";
  const file = `delivered-${String(n + 1).padStart(2, "0")}.${ext}`;
  writeFileSync(`${outDir}/${file}`, bytes);
  return {
    file, sha256: sha(bytes), bytes: bytes.length, mediaType: im.mediaType, dimensions: pngSize(bytes),
    base64Sha256: sha(Buffer.from(im.data, "utf8")),
    traceLine: im.line, traceJsonPath: im.path, toolUseId: im.toolUseId,
    toolName: use?.name ?? null, toolInputPath: use?.input?.file_path ?? use?.input?.path ?? null, toolUseLine: use?.line ?? null,
  };
});
const out = { trace: tracePath, traceSha256: sha(traceBytes), traceLines: lines.filter((l) => l.trim()).length, imagesDelivered: records.length, images: records,
  note: "Each file is the decoded base64 payload of an image block in a tool result, i.e. the bytes delivered to the model. Page association is taken from the tool input path; it is not inferred from content." };
writeFileSync(`${outDir}/delivered-images.json`, JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify(out, null, 1));
