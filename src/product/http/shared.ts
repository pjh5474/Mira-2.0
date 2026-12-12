// Shared by the Product API routes: JSON responses, identifier patterns, upload limits, draft notices and verified reads of stored bytes.
import { sha256Hex } from "../../runtime/workspace";
import { sourceText } from "../../runtime/text-lines";
import { AUDIO_TYPES } from "../../runtime/transcript";

export const H = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: H });

export type R = { ok: true } | { ok: false; status: number; error: string; reason?: string | null };

export const out = <T extends R>(r: T, status = 200) => r.ok ? json(r, status) : json({ error: r.error, ...("reason" in r && r.reason ? { reason: r.reason } : {}) }, r.status);

export const ID = { org: /^o-[0-9a-f-]{36}$/, project: /^p-[0-9a-f-]{36}$/, site: /^s-[0-9a-f-]{36}$/, user: /^u-[0-9a-f-]{36}$/, doc: /^d-[0-9a-f-]{36}$/,
  version: /^v-[0-9a-f-]{36}$/, conversation: /^c-[0-9a-f-]{36}$/, invitation: /^i-[0-9a-f-]{36}$/, review: /^r-[0-9a-f-]{36}$/, record: /^rec-[0-9a-f-]{36}$/, proposal: /^think-[0-9a-f-]{36}(-p[23])?$/ };

export const MAX_UPLOAD = 50 * 1024 * 1024;

export const FILE_NAME = /^[^\\/\u0000-\u001f]{1,180}\.(docx|xlsx|pdf|md|txt|csv|pptx|mp3|m4a|wav|ogg|webm|flac)$/i;

export const TYPES: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", pdf: "application/pdf", md: "text/markdown; charset=utf-8", txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", ...AUDIO_TYPES
};

export const DRAFT_NOTICE = "Draft for review. Not approved, issued, released or transmitted.";

// A draft version's status line follows its own latest formal review decision (the review_requests record of that exact version and
// digest): approval is shown as approval, and still never as release, issuance or transmission.
export const APPROVED_NOTICE = "Formally approved (this exact version). Not released, issued or transmitted.";

export const CHANGES_REQUESTED_NOTICE = "Draft for review. Changes requested at formal review; not approved, issued, released or transmitted.";

export async function draftNotice(org: DurableObjectStub<import("../organization").OrganizationStore>, userId: string, versionId: string, sha256: string) {
  const rr = await org.reviewRequests(userId, { versionId });
  const last = rr.ok ? rr.requests.find((q) => q.sha256 === sha256 && (q.status === "approved" || q.status === "changes_requested")) : undefined;
  return last?.status === "approved" ? APPROVED_NOTICE : last ? CHANGES_REQUESTED_NOTICE : DRAFT_NOTICE;
}

/** The CRA's owner link from a request body; null when malformed. */
export function ownerChoice(x: { member?: unknown; external?: unknown }) {
  if (x.member !== null && x.member !== undefined && !(typeof x.member === "string" && ID.user.test(x.member))) return null;
  return { member: (x.member as string | null | undefined) ?? null, external: x.external === true };
}

/** The stored bytes of a registered version, only if their size and SHA-256 match the registry (PF-04); null otherwise. */
export async function verifiedBytes(env: Env, r: { key: string; size: number; sha256: string }): Promise<Uint8Array<ArrayBuffer> | null> {
  const obj = await env.MIRA_FILES.get(r.key);
  if (!obj || obj.size !== r.size) return null;
  const bytes = new Uint8Array(await obj.arrayBuffer());
  return bytes.byteLength === r.size && await sha256Hex(bytes) === r.sha256 ? bytes : null;
}

/** An optional effective date: null when absent, undefined when malformed. */
export const effectiveDate = (v: string | null) => {
  if (!v) return null;
  // A real calendar date: Date.parse alone accepts 2026-02-30 (and rolls it over), so the date must survive a round trip unchanged.
  const t = /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v ? v : undefined;
};

export async function verifiedText(env: Env, v: { key: string; size: number; sha256: string }) {
  const bytes = await verifiedBytes(env, v);
  return bytes ? sourceText(bytes) : null;
}
