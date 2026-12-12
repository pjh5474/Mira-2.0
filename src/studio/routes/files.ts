import { safeName } from "../../runtime/workspace";
import { digest } from "../../utilities/timeline/think-workbook";
import { binarySource, boundedOriginalText, inspectOriginalText, representationBodyLimit, representationInput, sourceAvailability, validSourceText } from "../think-sources";
import { json, MAX_UPLOAD, MAX_FILES_PER_CASE } from "../http";
import type { StudioRoute } from "./context";

export async function caseFileRoutes({ req, env, url, parts, caseId, sub, m, L, c }: StudioRoute): Promise<Response | undefined> {
  // ---- acknowledgement + uploads ----------------------------------------------------------------------------
  if (m === "POST" && sub === "ack") return json(await L.ack());

  if (m === "GET" && sub === "files" && parts.length === 5) {
    const file = c.files.find((f) => f.name === url.searchParams.get("name"));
    const key = file?.key;
    if (!file || !key?.startsWith(`studio/${caseId}/inputs/`)) return json({ error: "unknown source" }, 404);
    const object = await env.MIRA_FILES.get(key);
    if (!object || object.size !== file.size) return json({ error: "original source is unavailable" }, 410);
    return new Response(object.body, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff",
      "content-length": String(file.size), "x-mira-sha256": file.sha256, "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}` } });
  }

  if (m === "PUT" && sub === "representations" && parts.length === 5) {
    const ack = url.searchParams.get("ack") ?? "";
    const allowed = await L.ackStatus(ack);
    if (!allowed.ok) return json({ error: allowed.reason }, 403);
    const length = Number(req.headers.get("content-length"));
    if (!Number.isSafeInteger(length) || length < 1 || length > representationBodyLimit) return json({ error: "reading representation is too large or missing a content length" }, 400);
    const value = await req.arrayBuffer().then((bytes) => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))).catch(() => null);
    const parsed = representationInput.safeParse(value);
    if (!parsed.success || !validSourceText(parsed.data.text)) return json({ error: "invalid reading representation" }, 400);
    const { name, originalSha256, text, ...metadata } = parsed.data;
    const source = c.files.find((f) => f.name === name && f.sha256 === originalSha256);
    if (!source || !binarySource(name)) return json({ error: "unknown original for this representation" }, 404);
    if (source.representation) return json({ error: "reading representation is already registered" }, 409);
    const bytes = new TextEncoder().encode(text);
    const key = `studio/${caseId}/representations/${crypto.randomUUID()}.txt`;
    const record = { ...metadata, key, size: bytes.length, sha256: await digest(bytes.buffer) };
    if (!await env.MIRA_FILES.put(key, bytes, { onlyIf: { etagDoesNotMatch: "*" } })) return json({ error: "representation storage failed" }, 409);
    if (!await L.attachRepresentation(ack, name, originalSha256, record)) {
      await env.MIRA_FILES.delete(key);
      return json({ error: "reading representation could not be attached" }, 409);
    }
    return json(sourceAvailability({ ...source, representation: record }), 201);
  }

  if (m === "PUT" && sub === "files") {
    if (c.files.length >= MAX_FILES_PER_CASE) return json({ error: "too many files in this case" }, 400);
    const name = url.searchParams.get("name") ?? "";
    const ack = url.searchParams.get("ack") ?? "";
    const role = (["template", "reference", "evidence"] as const).find((r) => r === url.searchParams.get("role")) ?? "reference";
    try { safeName(name); } catch { return json({ error: "bad file name" }, 400); }
    const len = Number(req.headers.get("content-length") ?? "0");
    if (!len || len > MAX_UPLOAD) return json({ error: "content-length required and <= 50 MiB" }, 400);
    if (!ack) return json({ error: "ack_required" }, 403);
    if (!req.body) return json({ error: "empty body" }, 400);
    const pre = await L.ackStatus(ack);
    if (!pre.ok) return json({ error: pre.reason }, 403);
    const key = `studio/${caseId}/inputs/${crypto.randomUUID()}/${name}`;
    // Stream: one branch is hashed, the other stored (no whole-file buffering in the Worker).
    const [forHash, forStore] = req.body.tee();
    const digest = new (crypto as typeof crypto & { DigestStream: typeof DigestStream }).DigestStream("SHA-256");
    const hashing = forHash.pipeTo(digest);
    await env.MIRA_FILES.put(key, forStore.pipeThrough(new FixedLengthStream(len)));
    await hashing;
    const sha256 = [...new Uint8Array(await digest.digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const stored = await env.MIRA_FILES.head(key);
    if (!stored || stored.size !== len) { await env.MIRA_FILES.delete(key); return json({ error: "upload incomplete" }, 400); }
    const file = { name, key, size: len, sha256, role };
    const reading = boundedOriginalText(name, len) ? { textReadingIssue: await inspectOriginalText(env.MIRA_FILES, file) } : {};
    const verdict = await L.addFile(ack, { ...file, ...reading });
    if (!verdict.ok) { await env.MIRA_FILES.delete(key); return json({ error: verdict.reason }, verdict.reason === "duplicate_name" ? 409 : 403); }
    return json({ name, size: len, role }, 201);
  }
  return undefined;
}
