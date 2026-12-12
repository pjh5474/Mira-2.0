// Uploads: bytes stored in R2 under the registry identity, then registered with the organization (documents, recordings, task uploads).
import { type DocumentMeta } from "../organization";
import { indexVersion } from "../knowledge-search";
import { AUDIO_NAME } from "../../runtime/transcript";
import { audioEnabled } from "../../runtime/think-accounting";
import { json, out, ID, MAX_UPLOAD, FILE_NAME, effectiveDate } from "./shared";

/**
 * Stores one uploaded version's bytes under its registry key and registers it (the same streaming, digest and size checks as a project
 * document upload). `allowed` decides before any byte is written; `register` re-checks and records; a refused registration removes the bytes.
 */
export async function store(req: Request, env: Env, url: URL, org: DurableObjectStub<import("../organization").OrganizationStore>, orgId: string,
  allowed: () => Promise<{ ok: true } | { ok: false; status: number; error: string }>, documentId: string,
  register: (versionId: string, v: { name: string; sha256: string; size: number; key: string }) => Promise<{ ok: boolean }>, blinded = false, index = true) {
  const name = url.searchParams.get("name") ?? "";
  if (!FILE_NAME.test(name) || name.startsWith("-") || name.startsWith(".")) return json({ error: "a file name with a supported extension is required" }, 400);
  const len = Number(req.headers.get("content-length") ?? "0");
  if (!req.body || !Number.isSafeInteger(len) || len <= 0 || len > MAX_UPLOAD) return json({ error: "content-length required and at most 50 MiB" }, 400);
  const ok = await allowed();
  if (!ok.ok) return out(ok as never);
  const versionId = `v-${crypto.randomUUID()}`;
  const key = `org/${orgId}/d/${documentId}/${versionId}/${name}`;
  const [forHash, forStore] = req.body.tee();
  const digest = new (crypto as typeof crypto & { DigestStream: typeof DigestStream }).DigestStream("SHA-256");
  const hashing = forHash.pipeTo(digest);
  await env.MIRA_FILES.put(key, forStore.pipeThrough(new FixedLengthStream(len)));
  await hashing;
  const sha256 = [...new Uint8Array(await digest.digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const stored = await env.MIRA_FILES.head(key);
  if (!stored || stored.size !== len) { await env.MIRA_FILES.delete(key); return json({ error: "upload incomplete" }, 400); }
  const r = await register(versionId, { name, sha256, size: len, key });
  if (!r.ok) { await env.MIRA_FILES.delete(key); return out(r as never); }
  // ADR-88: queue the registered version for native hybrid indexing (company-test only; best effort, never fails the upload).
  if (index) await indexVersion(env, orgId, { versionId, sha256, name, key, blinded });
  return json({ ...r, documentId, versionId, name, sha256, size: len }, 201);
}

/** A recording through Communications (or a conversation attachment): access, relevant sites, title and contact date as the user chose. */
export async function uploadRecording(req: Request, env: Env, url: URL, org: DurableObjectStub<import("../organization").OrganizationStore>, orgId: string, userId: string, projectId: string,
  originConversationId: string | null) {
  const q = url.searchParams;
  // ADR-86: recordings are accepted only where audio is enabled (company TEST); elsewhere nothing is stored.
  if (!audioEnabled(env)) return json({ error: "audio recordings are not enabled in this environment" }, 409);
  if (!AUDIO_NAME.test(q.get("name") ?? "")) return json({ error: "a recording (mp3, m4a, wav, ogg, webm or flac) is required" }, 400);
  const access = originConversationId ? "private" as const : q.get("access") === "site" ? "site" as const : q.get("access") === "project" ? "project" as const : "private" as const;
  const accessSite = q.get("accessSite"), siteIds = q.getAll("site").filter((x) => ID.site.test(x));
  if (access === "site" && !ID.site.test(accessSite ?? "")) return json({ error: "choose the site that may open the recording" }, 400);
  const contactDate = q.get("contactDate") ? effectiveDate(q.get("contactDate")) : null;
  if (contactDate === undefined) return json({ error: "contactDate must be a date (YYYY-MM-DD)" }, 400);
  const siteMode = q.get("siteMode") === "study" ? "study" as const : q.get("siteMode") === "auto" || (!siteIds.length && !originConversationId) ? "auto" as const : "sites" as const;
  const documentId = `d-${crypto.randomUUID()}`;
  return store(req, env, url, org, orgId, () => org.canRecord(userId, projectId), documentId,
    (versionId, v) => org.registerRecording(userId, projectId, documentId, versionId, { access, accessSite, siteMode, siteIds, title: q.get("title"), contactDate,
      analyze: originConversationId ? false : q.get("analyze") !== "false", keyterms: q.getAll("keyterm").map((k) => k.trim()).filter((k) => k && k.length <= 50).slice(0, 100), originConversationId }, v),
    false, false);
}

export async function upload(req: Request, env: Env, url: URL, org: DurableObjectStub<import("../organization").OrganizationStore>, orgId: string, userId: string, projectId: string) {
  const q = url.searchParams;
  const name = q.get("name") ?? "";
  const scope = q.get("scope") === "site" ? "site" : "project";
  const meta: DocumentMeta = { title: (q.get("title") || name).slice(0, 200), kind: q.get("kind") === "template" ? "template" : "source", scope,
    siteId: scope === "site" ? q.get("siteId") : null, blinded: q.get("blinded") === "true" };
  const documentId = `d-${crypto.randomUUID()}`;
  return store(req, env, url, org, orgId, () => org.canRegister(userId, projectId, meta), documentId,
    (versionId, v) => org.registerDocument(userId, projectId, documentId, versionId, meta, v), meta.blinded, !AUDIO_NAME.test(name));
}
