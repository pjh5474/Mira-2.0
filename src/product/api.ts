// Product Foundation slice 1: the product API (/api/app/*). Every request is authenticated with a verified Cloudflare Access token and
// resolved to Mira's own user id; every decision about organization content is made by that organization's store (organization.ts),
// re-checked on every request (a pinned version or an old conversation never carries access forward). The Studio and operator tokens do
// not open this API, and this API reaches the case engine only through handleStudio's internal product-case path, after authorization.
import { OREF, RECORD_KINDS } from "./operational-records";
import { accessConfig, verifyAccessToken, type AccessIdentity } from "./access";
import { docxParts } from "./docx-text";
import { KNOWLEDGE_KINDS, noteSnapshotText, type DocumentMeta, type KnowledgeKind, type KnowledgeMeta } from "./organization";
import type { OrgRole, ProjectRole } from "./permissions";
import { handleStudio, type ProductCaseContext } from "../studio/api";
import { productionResult, proposalIdOf } from "../studio/document-production";
import { assessRequiredContent } from "../studio/required-content";
import { provenNotExecuted, type CaseRun } from "../studio/ledger-core";
import { sha256Hex } from "../runtime/workspace";
import { EVIDENCE_REFERENCE, textDigest } from "../agents/evidence-reference";
import { readLines, sourceText } from "../runtime/text-lines";
import type { RecordEvidence } from "./communication-record";
import { environmentIndicator } from "../runtime/environment";
import { indexVersion } from "./knowledge-search";
import * as ws from "./workspace";
import { correct, readTranscript, startConversation, transcribe } from "./audio";
import { parseHolidayFeed } from "./monitoring";
import { ALL_DATASETS, sheetCsv, SHEET_DATASETS, workbookSheets, WORKBOOK_SHEETS, type WorkbookData } from "./workbook";
import { buildXlsx, XLSX_MIME, XlsxLimitError } from "../export/xlsx";
import { AUDIO_NAME, AUDIO_TYPES, TRANSCRIPT_NAME, transcriptLocation } from "../runtime/transcript";

export interface ProductDeps { identify?: (req: Request) => Promise<AccessIdentity | null> }

const H = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: H });
type R = { ok: true } | { ok: false; status: number; error: string; reason?: string | null };
const out = <T extends R>(r: T, status = 200) => r.ok ? json(r, status) : json({ error: r.error, ...("reason" in r && r.reason ? { reason: r.reason } : {}) }, r.status);
const ID = { org: /^o-[0-9a-f-]{36}$/, project: /^p-[0-9a-f-]{36}$/, site: /^s-[0-9a-f-]{36}$/, user: /^u-[0-9a-f-]{36}$/, doc: /^d-[0-9a-f-]{36}$/,
  version: /^v-[0-9a-f-]{36}$/, conversation: /^c-[0-9a-f-]{36}$/, invitation: /^i-[0-9a-f-]{36}$/, review: /^r-[0-9a-f-]{36}$/, record: /^rec-[0-9a-f-]{36}$/, proposal: /^think-[0-9a-f-]{36}(-p[23])?$/ };
const MAX_UPLOAD = 50 * 1024 * 1024;
const FILE_NAME = /^[^\\/\u0000-\u001f]{1,180}\.(docx|xlsx|pdf|md|txt|csv|pptx|mp3|m4a|wav|ogg|webm|flac)$/i;
const TYPES: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", pdf: "application/pdf", md: "text/markdown; charset=utf-8", txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", ...AUDIO_TYPES
};
export const DRAFT_NOTICE = "Draft for review. Not approved, issued, released or transmitted.";
// A draft version's status line follows its own latest formal review decision (the review_requests record of that exact version and
// digest): approval is shown as approval, and still never as release, issuance or transmission.
export const APPROVED_NOTICE = "Formally approved (this exact version). Not released, issued or transmitted.";
export const CHANGES_REQUESTED_NOTICE = "Draft for review. Changes requested at formal review; not approved, issued, released or transmitted.";
async function draftNotice(org: DurableObjectStub<import("./organization").OrganizationStore>, userId: string, versionId: string, sha256: string) {
  const rr = await org.reviewRequests(userId, { versionId });
  const last = rr.ok ? rr.requests.find((q) => q.sha256 === sha256 && (q.status === "approved" || q.status === "changes_requested")) : undefined;
  return last?.status === "approved" ? APPROVED_NOTICE : last ? CHANGES_REQUESTED_NOTICE : DRAFT_NOTICE;
}

async function identify(req: Request, env: Env, deps: ProductDeps): Promise<AccessIdentity | null | "unconfigured"> {
  if (deps.identify) return deps.identify(req);
  const cfg = accessConfig(env);
  if (!cfg) return "unconfigured";
  return verifyAccessToken(req.headers.get("cf-access-jwt-assertion"), cfg);
}

export async function handleProduct(req: Request, env: Env, url: URL, deps: ProductDeps = {}): Promise<Response> {
  const raw = url.pathname.split("/");
  if (raw[0] !== "" || raw.slice(1).some((s) => s === "")) return json({ error: "not found" }, 404);
  const p = raw.slice(3); // after /api/app
  const m = req.method;
  // State-changing requests must carry the application header: a cross-site form or simple request cannot (no CORS is ever granted).
  if (m !== "GET" && m !== "HEAD" && req.headers.get("x-mira-app") !== "1") return json({ error: "missing application header" }, 400);
  const who = await identify(req, env, deps);
  if (who === "unconfigured") return json({ error: "product sign-in is not configured" }, 503);
  if (!who) return json({ error: "unauthenticated" }, 401);
  const dir = env.MiraDirectory.getByName("directory");
  const userId = await dir.resolve(who.issuer, who.subject);
  const body = async <T>() => (await req.json().catch(() => null)) as T | null;

  // ---- identity and invitations (the only routes open to a verified identity not yet bound to a Mira user) ----
  if (p[0] === "me" && p.length === 1 && m === "GET") {
    const invitations = [];
    if (who.email) for (const orgId of await dir.organizationsInvited(who.email)) invitations.push(...await env.MiraOrganization.getByName(orgId).pendingInvitations(who.email));
    const user = userId ? await dir.user(userId) : null;
    // PF-05: Directory discovery is repairable. If accepting an invitation committed in the organization but its Directory link failed,
    // the link is restored here from the organization's own (authoritative) membership.
    if (userId && who.email) {
      const linked = new Set((await dir.organizationsOf(userId)).map((o) => o.id));
      for (const orgId of await dir.organizationsInvited(who.email)) {
        if (!linked.has(orgId) && await env.MiraOrganization.getByName(orgId).isActiveMember(userId).catch(() => false)) await dir.linkUser(userId, orgId).catch(() => undefined);
      }
    }
    return json({ user, email: who.email, organizations: userId ? await dir.organizationsOf(userId) : [], invitations, environment: environmentIndicator(env) });
  }
  if (p[0] === "invitations" && ID.org.test(p[1] ?? "") && ID.invitation.test(p[2] ?? "") && p[3] === "accept" && p.length === 4 && m === "POST") {
    if (!who.email) return json({ error: "the sign-in carries no verified email" }, 403);
    const org = env.MiraOrganization.getByName(p[1]!);
    // The organization decides: it checks the exact email, single use, revocation and expiry in the same transaction that consumes the
    // invitation. A repeated acceptance by the same user is answered as already accepted, so a failed Directory link can be retried.
    if (!userId && !(await org.pendingInvitations(who.email)).some((i) => i.invitationId === p[2])) return json({ error: "not found" }, 404);
    const id = userId ?? await dir.bind(who.issuer, who.subject, who.email, null);
    const r = await org.acceptInvitation(p[2]!, id, who.email, null);
    if (r.ok) await dir.linkUser(id, p[1]!);
    return out(r);
  }
  if (!userId) return json({ error: "no Mira account for this sign-in; accept an invitation first" }, 403);
  if (p[0] === "institutions" && p.length === 1 && m === "GET") {
    // Public reference identities; readable by any signed-in Mira user. Organization-private institution knowledge is not here.
    return json({ institutions: await dir.institutions() });
  }
  if (p[0] !== "orgs" || !ID.org.test(p[1] ?? "")) return json({ error: "not found" }, 404);
  const orgId = p[1]!;
  const org = env.MiraOrganization.getByName(orgId);
  const [, , section, a, b, c2] = p;

  if (section === "workspace" && p.length === 3 && m === "GET") return out(await org.workspace(userId));
  if (section === "my-work" && p.length === 3 && m === "GET") return out(await org.myWork(userId));
  // Shared working-day calendars: public holidays per country and year, loaded once from a public source (only the country and year are
  // sent) and kept with that source and the retrieval time; deadline arithmetic then uses the stored copy (deterministic).
  if (section === "holiday-calendars" && p.length === 3 && m === "GET") { const c = url.searchParams.get("country"); return out(await org.holidayCalendars(userId, c && /^[A-Z]{2}$/.test(c) ? c : null)); }
  if (section === "holiday-calendars" && a === "load" && p.length === 4 && m === "POST") {
    const x = (await body<{ country?: string; year?: number }>()) ?? {};
    const country = String(x.country ?? ""), year = Number(x.year);
    if (!/^[A-Z]{2}$/.test(country) || !Number.isInteger(year) || year < 2000 || year > 2100) return json({ error: "country (two letters) and year are required" }, 400);
    const source = `https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`;
    const res = await fetch(source, { headers: { accept: "application/json" } }).catch(() => null);
    if (!res?.ok) return json({ error: `the holiday source did not answer (${res?.status ?? "network"})` }, 502);
    const cal = parseHolidayFeed(country, year, await res.json().catch(() => null), source, Date.now());
    if ("error" in cal) return json({ error: cal.error }, 502);
    return out(await org.saveHolidayCalendar(userId, cal));
  }
  // Notes (personal, project, site) and Project Q&A threads: organization-level lists across the member's projects, and item routes.
  if (section === "notes") {
    const cur = () => { const c = url.searchParams.get("cursor"); try { return c ? JSON.parse(c) as { at: number; id: string } : null; } catch { return null; } };
    if (p.length === 3 && m === "GET") {
      const q = url.searchParams;
      return out(await org.listNotes(userId, { projectId: q.get("project"), scopes: q.getAll("scope"), siteIds: q.getAll("site").filter((x) => ID.site.test(x)), category: q.get("category") ?? undefined,
        query: q.get("q") ?? undefined, mine: q.get("mine") === "true", cursor: cur(), limit: Number(q.get("limit") ?? 30) || 30 }));
    }
    const x = (await body<Record<string, unknown>>()) ?? {};
    const str = (v: unknown) => (typeof v === "string" ? v : undefined);
    const strs = (v: unknown) => (Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : undefined);
    if (p.length === 3 && m === "POST") {
      const scope = x.scope === "project" || x.scope === "site" ? x.scope : "personal";
      return out(await org.createNote(userId, { projectId: str(x.projectId) && ID.project.test(String(x.projectId)) ? String(x.projectId) : null, scope, siteId: str(x.siteId) && ID.site.test(String(x.siteId)) ? String(x.siteId) : null,
        title: str(x.title) ?? null, body: str(x.body) ?? "", pinned: x.pinned === true, related: strs(x.related) }), 201);
    }
    if (/^note-[0-9a-f-]{36}$/.test(a ?? "") && p.length === 4 && m === "POST") {
      return out(await org.updateNote(userId, a!, { title: str(x.title), body: str(x.body), categories: strs(x.categories), tags: strs(x.tags), infoType: x.infoType === null ? null : str(x.infoType),
        pinned: typeof x.pinned === "boolean" ? x.pinned : undefined, retrieval: x.retrieval === "never" || x.retrieval === "auto" ? x.retrieval : undefined, deleted: typeof x.deleted === "boolean" ? x.deleted : undefined }));
    }
    // A note as the source of proposals: its current revision becomes a registered text snapshot (same visibility) in a new conversation.
    if (/^note-[0-9a-f-]{36}$/.test(a ?? "") && b === "propose" && p.length === 5 && m === "POST") return proposeFromNote(env, org, orgId, userId, a!, str(x.request));
    // Explicit retry of an interrupted or failed automatic organization (never repeated automatically).
    if (/^note-[0-9a-f-]{36}$/.test(a ?? "") && b === "organize" && p.length === 5 && m === "POST") return out(await org.retryEnrichment(userId, "note", a!));
  }
  if (section === "qa") {
    const cur = () => { const c = url.searchParams.get("cursor"); try { return c ? JSON.parse(c) as { at: number; id: string } : null; } catch { return null; } };
    if (p.length === 3 && m === "GET") {
      const q = url.searchParams, project = q.get("project");
      const view = (["inbox", "mine", "published", "all"] as const).find((v) => v === q.get("view")) ?? "all";
      return out(await org.listQa(userId, project && ID.project.test(project) ? project : null, { view, statuses: q.getAll("status"), category: q.get("category") ?? undefined,
        siteIds: q.getAll("site").filter((x) => ID.site.test(x)), query: q.get("q") ?? undefined, cursor: cur(), limit: Number(q.get("limit") ?? 30) || 30 }));
    }
    if (!/^qa-[0-9a-f-]{36}$/.test(a ?? "")) return json({ error: "not found" }, 404);
    if (p.length === 4 && m === "GET") return out(await org.getQa(userId, a!));
    if (b === "organize" && p.length === 5 && m === "POST") return out(await org.retryEnrichment(userId, "qa", a!));
    const x = (await body<Record<string, unknown>>()) ?? {};
    const str = (v: unknown) => (typeof v === "string" ? v : undefined);
    const users = (v: unknown) => (Array.isArray(v) ? v.filter((u): u is string => typeof u === "string" && ID.user.test(u)) : []);
    if (p.length === 4 && m === "POST") return out(await org.updateQaMeta(userId, a!, { title: str(x.title), category: x.category === null ? null : str(x.category),
      tags: Array.isArray(x.tags) ? x.tags.filter((t): t is string => typeof t === "string") : undefined, siteIds: Array.isArray(x.siteIds) ? x.siteIds.filter((v): v is string => typeof v === "string" && ID.site.test(v)) : undefined }));
    if (b === "posts" && p.length === 5 && m === "POST") {
      const kind = (["answer", "recorded_answer", "comment", "clarification", "review_request"] as const).find((k) => k === x.kind) ?? "comment";
      const saidDate = str(x.saidDate) ? effectiveDate(str(x.saidDate) ?? null) ?? null : null;
      return out(await org.postQa(userId, a!, { kind, body: str(x.body) ?? "", onBehalf: str(x.onBehalf) ?? null, channel: str(x.channel) ?? null, saidDate, recipients: users(x.recipients), clientId: str(x.clientId)?.slice(0, 80) ?? null }), 201);
    }
    if (b === "confirm" && p.length === 5 && m === "POST") return out(await org.confirmQa(userId, a!, { postId: str(x.postId) ?? "", authority: str(x.authority) ?? null }));
    if (b === "publish" && p.length === 5 && m === "POST") return out(await org.publishQa(userId, a!, { scope: x.scope === "site" ? "site" : "project", siteId: str(x.siteId) ?? null, applicability: str(x.applicability) ?? null }));
    if (b === "supersede" && p.length === 5 && m === "POST") return out(await org.supersedeQa(userId, a!, str(x.by) ?? ""));
    // Ask Mira about this question: a new private conversation of the asking participant, under their identity and the usual Think booking.
    if (b === "ask-mira" && p.length === 5 && m === "POST") return askMiraForQa(env, org, orgId, userId, a!, str(x.request));
  }
  if (section === "members") {
    if (p.length === 3 && m === "GET") return out(await org.members(userId));
    if (p.length === 3 && m === "POST") {
      const x = await body<{ email?: string; orgRole?: OrgRole }>();
      const r = await org.invite(userId, String(x?.email ?? ""), (x?.orgRole ?? "member") as OrgRole);
      if (r.ok) await dir.indexInvitation(r.invitationId, r.email, orgId);
      return out(r, 201);
    }
    if (ID.invitation.test(a ?? "") && b === "revoke" && p.length === 5 && m === "POST") return out(await org.revokeInvitation(userId, a!));
    if (ID.user.test(a ?? "") && b === "status" && p.length === 5 && m === "POST") {
      const x = await body<{ status?: string }>();
      if (x?.status !== "active" && x?.status !== "removed") return json({ error: "status must be active or removed" }, 400);
      return out(await org.setOrgMemberStatus(userId, a!, x.status));
    }
  }
  // Company Knowledge (slice 2): the organization's SOPs, working files and templates. Members read; owners and admins manage.
  if (section === "knowledge") {
    if (p.length === 3 && m === "GET") return out(await org.listKnowledge(userId));
    if (p.length === 3 && m === "PUT") {
      const q = url.searchParams;
      const kind = q.get("kind") as KnowledgeKind;
      if (!KNOWLEDGE_KINDS.includes(kind)) return json({ error: "kind must be sop, working_file or template" }, 400);
      const effectiveFrom = effectiveDate(q.get("effectiveFrom"));
      if (effectiveFrom === undefined) return json({ error: "effectiveFrom must be a date (YYYY-MM-DD)" }, 400);
      const meta: KnowledgeMeta = { title: (q.get("title") || q.get("name") || "").slice(0, 200), kind, applicability: q.get("applicability") ?? "", effectiveFrom, note: q.get("note") ?? "" };
      const documentId = `d-${crypto.randomUUID()}`;
      if (AUDIO_NAME.test(url.searchParams.get("name") ?? "")) return json({ error: "recordings are registered as project or site documents, not company knowledge" }, 400);
      return store(req, env, url, org, orgId, () => org.canManageKnowledge(userId), documentId,
        (versionId, v) => org.registerKnowledge(userId, documentId, versionId, meta, v));
    }
    if (ID.doc.test(a ?? "") && b === "versions" && p.length === 5 && m === "PUT") {
      const q = url.searchParams;
      if (AUDIO_NAME.test(q.get("name") ?? "")) return json({ error: "recordings are registered as project or site documents, not company knowledge" }, 400);
      const effectiveFrom = effectiveDate(q.get("effectiveFrom"));
      if (effectiveFrom === undefined) return json({ error: "effectiveFrom must be a date (YYYY-MM-DD)" }, 400);
      const applicability = q.get("applicability");
      return store(req, env, url, org, orgId, () => org.canManageKnowledge(userId), a!,
        (versionId, v) => org.addKnowledgeVersion(userId, a!, versionId, { effectiveFrom, note: q.get("note") ?? "", ...(applicability !== null ? { applicability } : {}) }, v));
    }
    if (ID.doc.test(a ?? "") && b === "retire" && p.length === 5 && m === "POST") {
      const x = await body<{ retired?: boolean }>();
      return out(await org.retireKnowledge(userId, a!, x?.retired !== false));
    }
  }
  if (section === "usage" && p.length === 3 && m === "GET") return usage(env, await org.usageScope(userId));
  if (section === "audit" && p.length === 3 && m === "GET") return out(await org.auditLog(userId));
  if (section === "export" && p.length === 3 && m === "GET") return out(await org.exportRecords(userId));

  if (section === "projects" && p.length === 3 && m === "POST") {
    const x = await body<{ name?: string; protocol?: string; blinded?: boolean; restrictBySite?: boolean; pmUserId?: string }>();
    return out(await org.createProject(userId, { name: String(x?.name ?? ""), protocol: x?.protocol ? String(x.protocol) : undefined,
      blinded: x?.blinded === true, restrictBySite: x?.restrictBySite === true, pmUserId: String(x?.pmUserId ?? "") }), 201);
  }
  if (section === "projects" && ID.project.test(a ?? "")) {
    const projectId = a!;
    if (p.length === 4 && m === "GET") return out(await org.projectOverview(userId, projectId));
    if (b === "members" && p.length === 5 && m === "POST") {
      const x = await body<{ userId?: string; role?: ProjectRole | null }>();
      return out(await org.setProjectMember(userId, projectId, String(x?.userId ?? ""), x?.role ?? null));
    }
    if ((b === "unblinding-authority" || b === "unblinded") && p.length === 5 && m === "POST") {
      const x = await body<{ userId?: string; on?: boolean }>();
      const target = String(x?.userId ?? "");
      return out(b === "unblinded" ? await org.setUnblinded(userId, projectId, target, x?.on === true) : await org.setUnblindingAuthority(userId, projectId, target, x?.on === true));
    }
    if (b === "sites" && p.length === 5 && m === "POST") {
      const x = await body<{ institutionId?: string; siteNumber?: string }>();
      const inst = await dir.institution(String(x?.institutionId ?? ""));
      if (!inst) return json({ error: "unknown institution" }, 400);
      return out(await org.createSite(userId, projectId, { institutionId: inst.id, institutionName: inst.name, siteNumber: String(x?.siteNumber ?? "") }), 201);
    }
    if (b === "documents" && p.length === 5 && m === "GET") return out(await org.listDocuments(userId, projectId));
    // Slice 3 Communications: one filtered, authorized page of Operational Records (project-wide or per site). Filters are applied in the
    // store's query: siteId (repeatable), from/to (contact date, YYYY-MM-DD), method (repeatable), by (proposer or approver), q, status
    // (approved; proposed or rejected list only the caller's own), cursor (from the previous page's `next`), limit (at most 100).
    if (b === "records" && p.length === 5 && m === "GET") {
      const q = url.searchParams, date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
      let cursor: { date: string; id: string } | undefined;
      try { const c = q.get("cursor"); if (c) { const x = JSON.parse(atob(c)) as { date?: unknown; id?: unknown }; if (typeof x.date === "string" && typeof x.id === "string") cursor = { date: x.date, id: x.id }; } } catch { /* ignored */ }
      const status = q.get("status");
      const r = await org.listRecords(userId, projectId, { siteIds: q.getAll("siteId").filter((x) => ID.site.test(x)).slice(0, 100), from: date(q.get("from")), to: date(q.get("to")),
        methods: q.getAll("method").filter((x) => /^[a-z_]{2,20}$/.test(x)).slice(0, 8), by: ID.user.test(q.get("by") ?? "") ? q.get("by")! : undefined,
        query: (q.get("q") ?? "").slice(0, 200), status: status === "proposed" || status === "rejected" ? status : "approved", cursor, limit: Number(q.get("limit")) || 50,
        kinds: q.getAll("kind").filter((x) => (RECORD_KINDS as readonly string[]).includes(x)), states: q.getAll("state").filter((x) => /^[a-z_]{2,20}$/.test(x)).slice(0, 8),
        open: q.get("open") === "1", dueBefore: date(q.get("dueBefore")), categories: q.getAll("category").filter((x) => /^[a-z_]{2,30}$/.test(x)).slice(0, 12), owner: q.get("owner") === "me" ? userId : ID.user.test(q.get("owner") ?? "") ? q.get("owner")! : undefined });
      if (!r.ok || !("records" in r)) return out(r as never);
      return json({ records: r.records, next: r.next ? btoa(JSON.stringify(r.next)) : null });
    }
    // Project Timeline: dated facets of approved records plus shared document events, filtered in the store (site, date range, type,
    // state, owner), one page per call; the summary gives per-site open and overdue counts and every milestone for overview and comparison.
    if (b === "timeline" && m === "GET" && (p.length === 5 || (p.length === 6 && c2 === "summary"))) {
      const q = url.searchParams, date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
      const siteIds = q.getAll("siteId").filter((x) => ID.site.test(x)).slice(0, 100);
      if (p.length === 6) return out(await org.timelineSummary(userId, projectId, { siteIds }));
      let cursor: { date: string; key: string } | undefined;
      try { const c = q.get("cursor"); if (c) { const x = JSON.parse(atob(c)) as { date?: unknown; key?: unknown }; if (typeof x.date === "string" && typeof x.key === "string") cursor = { date: x.date, key: x.key }; } } catch { /* ignored */ }
      const owner = q.get("owner");
      const r = await org.timeline(userId, projectId, { siteIds, includeStudy: q.get("includeStudy") === "1", from: date(q.get("from")), to: date(q.get("to")),
        types: q.getAll("type").filter((x) => x === "document" || (RECORD_KINDS as readonly string[]).includes(x)), states: q.getAll("state").filter((x) => /^[a-z_]{2,20}$/.test(x)).slice(0, 8),
        owner: owner === "me" ? userId : ID.user.test(owner ?? "") ? owner! : undefined, order: q.get("order") === "asc" ? "asc" : "desc", cursor, limit: Number(q.get("limit")) || 50 });
      if (!r.ok || !("entries" in r) || !("next" in r)) return out(r as never);
      return json({ entries: r.entries, next: r.next ? btoa(JSON.stringify(r.next)) : null });
    }
    if (b === "documents" && p.length === 5 && m === "PUT") return upload(req, env, url, org, orgId, userId, projectId);
    // Project Workbook: a deterministic XLSX of every approved record, visit and Q&A the user may read, or one sheet as CSV (?format=csv&sheet=).
    // Optional ?site=<id> (repeatable) and ?from=/&to= (YYYY-MM-DD) narrow it. Complete or refused: a dataset or workbook beyond its bound gets
    // 413 with how to narrow it, never a partial file. The export is audited only once the file is built.
    if (b === "workbook" && p.length === 5 && m === "GET") {
      const q = url.searchParams, format = q.get("format") === "csv" ? "csv" : "xlsx", sheetKey = q.get("sheet") ?? "";
      if (format === "csv" && !WORKBOOK_SHEETS[sheetKey]) return json({ error: `sheet must be one of ${Object.keys(WORKBOOK_SHEETS).join(", ")}` }, 400);
      const filters = { siteIds: q.getAll("site").filter((x) => ID.site.test(x)), from: effectiveDate(q.get("from")) ?? null, to: effectiveDate(q.get("to")) ?? null };
      const r = await org.projectExportData(userId, projectId, { datasets: format === "csv" ? SHEET_DATASETS[sheetKey]! : ALL_DATASETS, ...filters });
      if (!r.ok || !("data" in r)) return out(r as never);
      const d = r.data as unknown as WorkbookData, sheets = workbookSheets(d);
      const base = `${d.project.protocol ?? d.project.name}_${d.asOf}`.replace(/[\\/:*?"<>|]+/g, "_");
      let bytes: Uint8Array<ArrayBuffer>, type: string, name: string;
      if (format === "csv") [bytes, type, name] = [new TextEncoder().encode(sheetCsv(sheets.find((x) => x.name === WORKBOOK_SHEETS[sheetKey])!)), "text/csv; charset=utf-8", `${base}_${WORKBOOK_SHEETS[sheetKey]}.csv`];
      else {
        try { bytes = await buildXlsx(sheets); } catch (e) {
          if (e instanceof XlsxLimitError) return json({ error: "워크북이 너무 커서 한 파일로 만들 수 없습니다. 기간이나 기관을 나눠 내보내거나 목록별 CSV를 받으세요.", reason: "export_too_large" }, 413);
          throw e;
        }
        [type, name] = [XLSX_MIME, `${base}_프로젝트 워크북.xlsx`];
      }
      await org.recordExport(userId, projectId, { format: format === "csv" ? `csv:${sheetKey}` : "xlsx", records: d.records.length, visits: d.visits.length, qa: d.qa.length,
        ...(filters.siteIds.length ? { sites: filters.siteIds } : {}), ...(filters.from || filters.to ? { from: filters.from, to: filters.to } : {}), bytes: bytes.byteLength });
      return new Response(bytes, { headers: { "content-type": type, "content-length": String(bytes.byteLength), "cache-control": "no-store",
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
    }
    // Monitoring Intelligence: visits with report deadlines; the project's monitoring rules (set by a member, citing their source).
    if (b === "monitoring" && p.length === 5 && m === "GET") {
      const q = url.searchParams;
      return out(await org.monitoringOverview(userId, projectId, { siteIds: q.getAll("site").filter((x) => ID.site.test(x)), from: effectiveDate(q.get("from")) ?? null, to: effectiveDate(q.get("to")) ?? null }));
    }
    if (b === "monitoring" && p[5] === "rules" && p.length === 6 && m === "GET") return out(await org.monitoringRules(userId, projectId));
    if (b === "monitoring" && p[5] === "rules" && p.length === 6 && m === "POST") return out(await org.setMonitoringRules(userId, projectId, ((await body<Record<string, unknown>>()) ?? {}) as never));
    if (b === "monitoring" && p[5] === "find-rules" && p.length === 6 && m === "POST") {
      const r = await startConversation(env, org, orgId, userId, projectId, "모니터링 보고 기한 찾기", [], RULES_REQUEST);
      return r.ok ? json({ conversationId: r.conversationId }, 201) : json({ error: r.error }, 409);
    }
    // Project Q&A counts by status over every thread the reader may read (overview), and the threads waiting on the reader.
    if (b === "qa" && p.length === 6 && p[5] === "summary" && m === "GET") return out(await org.qaCounts(userId, projectId));
    // Project Q&A: a direct question to members (no model call) or a question and answer recorded from elsewhere.
    if (b === "qa" && p.length === 5 && m === "POST") {
      const x = (await body<Record<string, unknown>>()) ?? {};
      const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
      const date = (v: unknown) => (typeof v === "string" && v ? effectiveDate(v) ?? null : null);
      const users = (v: unknown) => (Array.isArray(v) ? v.filter((u): u is string => typeof u === "string" && ID.user.test(u)) : []);
      const manual = x.origin === "manual";
      const answer = manual && str(x.answer) ? { body: String(x.answer), onBehalf: str(x.respondent), saidDate: date(x.answerDate), channel: str(x.answerChannel) ?? str(x.channel) } : null;
      return out(await org.createQa(userId, projectId, { origin: manual ? "manual" : "direct", question: String(x.question ?? ""), title: str(x.title), recipients: users(x.recipients),
        siteIds: Array.isArray(x.siteIds) ? x.siteIds.filter((v): v is string => typeof v === "string" && ID.site.test(v)) : [], questioner: str(x.questioner), questionDate: date(x.questionDate),
        channel: str(x.channel), answer, confirmer: typeof x.confirmer === "string" && ID.user.test(x.confirmer) ? x.confirmer : null, clientId: str(x.clientId)?.slice(0, 80) ?? null }), 201);
    }
    // ADR-86 direct Communications workflow: upload a recording (queued for transcription and, optionally, proposals); list recordings.
    if (b === "recordings" && p.length === 5 && m === "PUT") return uploadRecording(req, env, url, org, orgId, userId, projectId, null);
    if (b === "recordings" && p.length === 5 && m === "GET") {
      const q = url.searchParams, c = q.get("cursor");
      let cursor: { at: number; id: string } | null = null;
      try { cursor = c ? JSON.parse(c) as { at: number; id: string } : null; } catch { return json({ error: "invalid cursor" }, 400); }
      return out(await org.listRecordings(userId, projectId, { siteIds: q.getAll("site").filter((x) => ID.site.test(x)), statuses: q.getAll("status").filter((x) => /^[a-z]{3,12}$/.test(x)),
        query: q.get("q") ?? undefined, cursor, limit: Number(q.get("limit") ?? 30) || 30 }));
    }
    if (b === "conversations" && p.length === 5 && m === "GET") return out(await org.listConversations(userId, projectId));
    if (b === "conversations" && p.length === 5 && m === "POST") {
      const x = await body<{ title?: string; versionIds?: string[] }>();
      const versionIds = Array.isArray(x?.versionIds) ? x!.versionIds.map(String).filter((v) => ID.version.test(v)) : [];
      const caseId = `case-${crypto.randomUUID()}`;
      const r = await org.createConversation(userId, projectId, String(x?.title ?? ""), versionIds, caseId);
      if (!r.ok) return out(r);
      try {
        const ledger = env.CaseLedger.getByName(caseId);
        await ledger.create(caseId, String(x?.title ?? "conversation").slice(0, 160), { tenant: { orgId, projectId, userId, conversationId: r.conversationId, inputPrefix: `org/${orgId}/d/` } });
        for (const s of r.sources) {
          const added = await ledger.addProductFile({ name: s.name, key: s.key, size: s.size, sha256: s.sha256, role: s.role, versionId: s.versionId, origin: "user",
            ...(s.knowledge ? { knowledge: s.knowledge } : {}) });
          if (!added.ok) throw new Error(added.reason);
        }
      } catch (e) {
        await org.deleteConversation(userId, r.conversationId);
        return json({ error: "the conversation could not be prepared", reason: (e as Error).message }, 409);
      }
      return json({ conversationId: r.conversationId }, 201);
    }
    if (b === "usage" && p.length === 5 && m === "GET") return usage(env, await org.usageScope(userId, projectId));
    if (b === "audit" && p.length === 5 && m === "GET") return out(await org.auditLog(userId, projectId));
  }
  if (section === "sites" && ID.site.test(a ?? "") && b === "assignments" && p.length === 5 && m === "POST") {
    const x = await body<{ userId?: string; on?: boolean }>();
    return out(await org.assignSite(userId, a!, String(x?.userId ?? ""), x?.on !== false));
  }
  if (section === "visits" && ID.record.test(a ?? "")) {
    if (p.length === 4 && m === "GET") return out(await org.visitWorkspace(userId, a!));
    const x = (await body<Record<string, unknown>>()) ?? {};
    if (b === "events" && p.length === 5 && m === "POST") return out(await org.addVisitEvent(userId, a!, { kind: String(x.kind ?? ""), date: String(x.date ?? ""), note: typeof x.note === "string" ? x.note : null }));
    if (b === "start" && p.length === 5 && m === "POST") return startVisitConversation(env, org, orgId, userId, a!, String(x.purpose ?? ""), typeof x.request === "string" ? x.request : undefined);
  }
  if (section === "recordings" && ID.version.test(a ?? "") && m === "POST") {
    const x = (await body<Record<string, unknown>>()) ?? {};
    if (p.length === 4) {
      const sites = Array.isArray(x.siteIds) ? x.siteIds.map(String).filter((v) => ID.site.test(v)) : undefined;
      const contactDate = x.contactDate === null ? null : typeof x.contactDate === "string" ? effectiveDate(x.contactDate) ?? undefined : undefined;
      if (typeof x.contactDate === "string" && x.contactDate && !contactDate) return json({ error: "contactDate must be a date (YYYY-MM-DD)" }, 400);
      return out(await org.updateRecording(userId, a!, { title: typeof x.title === "string" ? x.title : undefined, contactDate,
        siteMode: x.siteMode === "study" || x.siteMode === "auto" || x.siteMode === "sites" ? x.siteMode : undefined, siteIds: sites }));
    }
    if (b === "access" && p.length === 5) return out(await org.confirmRecordingAccess(userId, a!, { scope: x.scope === "site" ? "site" : "project", siteId: typeof x.siteId === "string" && ID.site.test(x.siteId) ? x.siteId : null }));
    if (b === "retry" && p.length === 5) return out(await org.retryRecording(userId, a!, x.mode === "analyze" ? "analyze" : "process"));
  }
  if (section === "versions" && ID.version.test(a ?? "")) {
    // ADR-86: transcribe a registered audio version; read a transcript with its provenance; correct it (a new transcript version).
    if (b === "transcribe" && p.length === 5 && m === "POST") return transcribe(env, org, orgId, userId, a!, (await body<Record<string, unknown>>()) ?? {});
    if (b === "transcript" && p.length === 5 && m === "GET") return readTranscript(env, org, userId, a!);
    if (b === "transcript" && p.length === 5 && m === "POST") return correct(env, org, orgId, userId, a!, (await body<Record<string, unknown>>()) ?? {});
    if ((b === "content" || b === "export") && p.length === 5 && m === "GET") {
      // PF-04: one path per purpose. "content" serves non-draft documents; a draft's editable bytes only through "export" (draft.export,
      // DRAFT-labelled filename, audited as attempted, denied, issued or failed). The bytes are verified against the registered version
      // (size and SHA-256) before any byte is sent.
      const purpose = b === "export" ? "export" as const : "view" as const;
      const r = await org.readVersion(userId, a!, purpose);
      if (!r.ok) return out(r);
      const verified = await verifiedBytes(env, r);
      if (!verified) {
        await org.outcome(userId, a!, b === "export" ? "draft.export_failed" : "document.content_failed", { reason: "stored bytes do not match the registered version", sha256: r.sha256 });
        return json({ error: "content unavailable or failed its integrity check" }, 410);
      }
      const notice = r.kind === "draft" ? await draftNotice(org, userId, a!, r.sha256) : null;
      // The final decision and its audit (issued or denied), after the byte I/O; the response is returned without any further await.
      const issued = await org.issue(userId, a!, purpose, r.sha256);
      if (!issued.ok) return out(issued);
      const name = r.kind === "draft" ? `DRAFT - ${r.name}` : r.name;
      return new Response(verified, { headers: { ...H, "content-type": TYPES[r.name.split(".").pop()!.toLowerCase()] ?? "application/octet-stream",
        "content-length": String(r.size), "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "x-mira-sha256": r.sha256,
        ...(notice ? { "x-mira-status": notice } : {}) } });
    }
    if (b === "review-text" && p.length === 5 && m === "GET") {
      // PF-04: the review view for a reviewer without export permission: the draft's verified visible text, read-only, no editable bytes.
      const r = await org.readVersion(userId, a!, "review");
      if (!r.ok) return out(r);
      const verified = await verifiedBytes(env, r);
      if (!verified) return json({ error: "content unavailable or failed its integrity check" }, 410);
      const inspection = r.name.toLowerCase().endsWith(".docx") ? await docxParts(verified) : null;
      const notice = await draftNotice(org, userId, a!, r.sha256);
      const issued = await org.issue(userId, a!, "review", r.sha256);
      if (!issued.ok) return out(issued);
      return json({ name: r.name, sha256: r.sha256, notice, parts: inspection?.parts ?? null, skipped: inspection?.skipped ?? null,
        note: "Read-only text of the draft's supported parts; layout, comments and images are not shown. Export needs draft.export." });
    }
    if (b === "preview" && p.length === 5 && m === "GET") {
      // OWN-01: the rendered view of a generated draft: the PDF that LibreOffice made of these exact DOCX bytes inside the Writer's container at
      // the end of its run (DocumentAgent #postprocess, stored with sourceSha256). Nothing is rendered here. Same authorization and audit as
      // the review view (purpose "review": draft.review or draft.export, site, blinding, personal scope and every derivation source). It is
      // a saveable document copy, accepted for the synthetic pilot (ADR-73) and audited as draft.preview_pdf; never the original DOCX, which
      // stays behind draft.export. Served only when the run's artifact has this
      // version's name and SHA-256 and the stored PDF declares it renders that SHA-256: never another version's or document's rendering.
      const r = await org.readVersion(userId, a!, "review");
      if (!r.ok) return out(r);
      if (r.kind !== "draft" || !r.runId) return json({ error: "no rendered preview for this version", reason: "not_generated" }, 404);
      const rec = await env.DocumentAgent.getByName(r.runId).status().catch(() => null);
      const art = rec?.artifacts.find((x) => x.kind === "deliverable" && x.sha256 === r.sha256 && x.name.replace(/^previous__/, "") === r.name);
      if (!art?.previewKey || art.previewOfSha256 !== r.sha256 || art.previewKey === art.r2Key) return json({ error: "no rendered preview for this version", reason: "not_rendered" }, 404);
      const obj = await env.MIRA_FILES.get(art.previewKey);
      if (!obj || obj.customMetadata?.sourceSha256 !== r.sha256 || obj.size > 30 * 1024 * 1024) { await obj?.body.cancel(); return json({ error: "rendered preview unavailable or does not match this version", reason: "mismatch" }, 410); }
      const pdf = new Uint8Array(await obj.arrayBuffer());
      if (pdf.byteLength < 5 || String.fromCharCode(...pdf.slice(0, 4)) !== "%PDF") return json({ error: "rendered preview unavailable or does not match this version", reason: "mismatch" }, 410);
      const issued = await org.issue(userId, a!, "review", r.sha256, "pdf");
      if (!issued.ok) return out(issued);
      return new Response(pdf, { headers: { ...H, "content-type": "application/pdf", "content-length": String(pdf.byteLength), "x-mira-sha256": r.sha256,
        "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(`PREVIEW - ${r.name}.pdf`)}` } });
    }
    if (b === "meta" && p.length === 5 && m === "GET") {
      const r = await org.readVersion(userId, a!, "meta");
      if (!r.ok) return out(r);
      const reviews = await org.reviewsOf(userId, a!);
      const notice = r.kind === "draft" ? await draftNotice(org, userId, a!, r.sha256) : null;
      const issued = await org.issue(userId, a!, "meta", r.sha256);
      if (!issued.ok) return out(issued);
      return json({ name: r.name, size: r.size, sha256: r.sha256, kind: r.kind, meta: r.metaJson ? JSON.parse(r.metaJson) as unknown : null, derivedFrom: r.derivedFrom,
        reviews: reviews.ok ? reviews.reviews : [], notice });
    }
    if (b === "review" && p.length === 5 && m === "POST") {
      const x = await body<{ note?: string }>();
      return out(await org.reviewDraft(userId, a!, String(x?.note ?? "")));
    }
    // Slice 2 formal review: request a review of this exact shared version (the draft and an optional scope; no file roles), or list its requests.
    if (b === "review-requests" && p.length === 5 && m === "POST") {
      const x = await body<{ scope?: unknown }>();
      if (x?.scope !== undefined && typeof x.scope !== "string") return json({ error: "scope must be text" }, 400);
      return out(await org.requestReview(userId, a!, x?.scope ?? ""), 201);
    }
    if (b === "review-requests" && p.length === 5 && m === "GET") return out(await org.reviewRequests(userId, { versionId: a! }));
    // Document Workspace: version history, Judge review of a version, revision of a version, final designation.
    if (b === "lifecycle" && p.length === 5 && m === "GET") return ws.lifecycle(env, url, org, engine, userId, a!);
    if (b === "judge" && p.length === 5 && m === "POST") return ws.judge(req, env, url, org, engine, userId, a!);
    if (b === "revise" && p.length === 5 && m === "POST") return ws.revise(req, env, url, org, engine, userId, a!);
    if (b === "final" && p.length === 5 && m === "POST") { const x = await body<{ final?: boolean }>(); return out(await org.setFinalVersion(userId, a!, x?.final !== false)); }
  }
  // Review queues: my queue (requests I can decide or made), or a project's queue (any project member; permission-filtered per version).
  if (section === "reviews") {
    if (p.length === 3 && m === "GET") {
      const project = url.searchParams.get("project");
      if (project !== null && !ID.project.test(project)) return json({ error: "unknown project" }, 404);
      return out(await org.reviewRequests(userId, project ? { projectId: project } : { mine: true }));
    }
    if (ID.review.test(a ?? "") && b === "decision" && p.length === 5 && m === "POST") {
      const x = await body<{ decision?: unknown; note?: unknown }>();
      if (x?.decision !== "approved" && x?.decision !== "changes_requested") return json({ error: "decision must be approved or changes_requested" }, 400);
      if (x.note !== undefined && typeof x.note !== "string") return json({ error: "note must be text" }, 400);
      return out(await org.decideReview(userId, a!, x.decision, x.note ?? ""));
    }
    if (ID.review.test(a ?? "") && b === "withdraw" && p.length === 5 && m === "POST") return out(await org.withdrawReview(userId, a!));
  }
  if (section === "documents" && ID.doc.test(a ?? "") && b === "share" && p.length === 5 && m === "POST") return out(await org.shareDraft(userId, a!));
  if (section === "conversations" && ID.conversation.test(a ?? "")) return conversation(req, env, url, org, orgId, userId, a!, b, c2, p.length);
  // The owner's decision on a proposed record (approve, possibly edited and scoped, or reject); the cited text behind a record.
  if (section === "records" && ID.record.test(a ?? "")) {
    if (b === "decision" && p.length === 5 && m === "POST") {
      const x = await body<{ action?: string; content?: unknown; scope?: string; siteId?: string; siteIds?: unknown; blinded?: boolean; note?: string; acknowledgePrivateSources?: boolean;
        owner?: { member?: unknown; external?: unknown }; issue?: unknown; tracks?: unknown }>();
      const owner = x?.owner && typeof x.owner === "object" ? ownerChoice(x.owner) : undefined;
      if (owner === null) return json({ error: "owner.member must be a user id or null" }, 400);
      const tracks = Array.isArray(x?.tracks) ? x!.tracks.filter((t): t is { record: string; item: number } => !!t && typeof t === "object" && ID.record.test(String((t as { record?: unknown }).record))
        && Number.isInteger((t as { item?: unknown }).item) && (t as { item: number }).item >= 0 && (t as { item: number }).item < 60).map((t) => ({ record: t.record, item: t.item })) : undefined;
      if (x?.action !== "approve" && x?.action !== "reject") return json({ error: "action must be approve or reject" }, 400);
      const r = await org.decideRecord(userId, a!, { action: x.action, ...(x.content !== undefined ? { content: x.content } : {}),
        ...(x.scope === "project" || x.scope === "site" ? { scope: x.scope } : {}), siteId: typeof x.siteId === "string" ? x.siteId : null,
        ...(Array.isArray(x.siteIds) ? { siteIds: x.siteIds.filter((s): s is string => typeof s === "string" && ID.site.test(s)) } : {}),
        blinded: x.blinded === true, note: typeof x.note === "string" ? x.note : undefined, acknowledgePrivateSources: x.acknowledgePrivateSources === true,
        ...(owner ? { owner } : {}), ...(x.issue === null || (typeof x.issue === "string" && ID.record.test(x.issue)) ? { issue: x.issue as string | null } : {}), ...(tracks ? { tracks } : {}) });
      return r.ok ? json(r) : json(r, r.status);
    }
    if (b === "evidence" && p.length === 6 && m === "GET") return recordExcerpt(env, org, userId, a!, decodeURIComponent(c2 ?? ""));
    // Contextual document generation: a document conversation started from the record itself (its facts, sources and site carried over).
    // A repeated submission with the same requestKey (double click, network retry) returns the conversation it started; a new key is a new report.
    if (b === "document" && p.length === 5 && m === "POST") {
      const x = await body<{ purpose?: unknown; request?: unknown; requestKey?: unknown }>();
      return startRecordDocument(env, org, orgId, userId, a!, String(x?.purpose ?? ""), typeof x?.request === "string" ? x.request : undefined, typeof x?.requestKey === "string" ? x.requestKey : undefined);
    }
    if (b === "history" && p.length === 5 && m === "GET") return out(await org.recordHistory(userId, a!));
    if (b === undefined && p.length === 4 && m === "GET") return out(await org.getRecord(userId, a!));
    if (b === "owner" && p.length === 5 && m === "POST") {
      const x = await body<{ member?: unknown; external?: unknown; revision?: unknown }>();
      const owner = x ? ownerChoice(x) : null;
      if (!owner || !Number.isInteger(x?.revision)) return json({ error: "member (user id or null), external and revision are required" }, 400);
      return out(await org.assignRecord(userId, a!, { ...owner, revision: Number(x!.revision) }));
    }
  }
  return json({ error: "not found" }, 404);
}

/** The CRA's owner link from a request body; null when malformed. */
function ownerChoice(x: { member?: unknown; external?: unknown }) {
  if (x.member !== null && x.member !== undefined && !(typeof x.member === "string" && ID.user.test(x.member))) return null;
  return { member: (x.member as string | null | undefined) ?? null, external: x.external === true };
}

/** The stored bytes of a registered version, only if their size and SHA-256 match the registry (PF-04); null otherwise. */
async function verifiedBytes(env: Env, r: { key: string; size: number; sha256: string }): Promise<Uint8Array<ArrayBuffer> | null> {
  const obj = await env.MIRA_FILES.get(r.key);
  if (!obj || obj.size !== r.size) return null;
  const bytes = new Uint8Array(await obj.arrayBuffer());
  return bytes.byteLength === r.size && await sha256Hex(bytes) === r.sha256 ? bytes : null;
}

/**
 * PF-07: a run's accounting state, from its case ledger (the authoritative settlement record). Reservations are bookings, not cost; a
 * settled run with known spend has an (estimated) cost; uncertain or unreconciled runs have UNKNOWN spend, never zero.
 */
export function runAccounting(r: CaseRun) {
  const state = !r.settled ? (r.uncertain ? "unknown" : "active") : r.uncertain || r.unreconciled || r.spentUsd === null ? "unknown" : "settled";
  // PF-07: executed follows the Core lifecycle's proven non-execution (provenNotExecuted: released, refused before start, or a confirmed
  // pre-launch cancellation such as aborted_before_start, all at a known $0). Anything else that settled may have executed.
  return { state, executed: r.settled ? !provenNotExecuted(r) : null, reservedUsd: !r.settled ? r.reservedUsd : 0,
    settledUsd: state === "settled" ? r.spentUsd ?? 0 : 0, reconciled: !!r.reconciliations?.length } as const;
}
type UsageRow = { runs: number; executed: number; active: number; reservedUsd: number; settledUsd: number; unknownSpendRuns: number; reconciledRuns: number };
const emptyUsage = (): UsageRow => ({ runs: 0, executed: 0, active: 0, reservedUsd: 0, settledUsd: 0, unknownSpendRuns: 0, reconciledRuns: 0 });
function addRun(row: UsageRow, r: CaseRun) {
  const a = runAccounting(r);
  row.runs++; if (a.executed) row.executed++; if (a.state === "active") row.active++; if (a.state === "unknown") row.unknownSpendRuns++; if (a.reconciled) row.reconciledRuns++;
  row.reservedUsd = Math.round((row.reservedUsd + a.reservedUsd) * 1e6) / 1e6; row.settledUsd = Math.round((row.settledUsd + a.settledUsd) * 1e6) / 1e6;
}
/** Organization or project usage, derived now from the authorized conversations' case ledgers (PF-07). Unreadable ledgers are reported. */
async function usage(env: Env, scope: Awaited<ReturnType<DurableObjectStub<import("./organization").OrganizationStore>["usageScope"]>>) {
  if (!scope.ok) return out(scope);
  const groups = new Map<string, UsageRow & { project_id: string; user_id?: string; role: string }>();
  const unavailable: string[] = [];
  for (const c of scope.conversations) {
    let runs: CaseRun[];
    try { runs = (await env.CaseLedger.getByName(c.case_id).view()).runs; } catch { unavailable.push(c.id); continue; }
    for (const r of runs) {
      const k = [c.project_id, scope.attributed ? c.user_id : "", r.role].join("|");
      const g = groups.get(k) ?? { project_id: c.project_id, ...(scope.attributed ? { user_id: c.user_id } : {}), role: r.role, ...emptyUsage() };
      addRun(g, r);
      groups.set(k, g);
    }
  }
  return json({ ok: true, rows: [...groups.values()], complete: unavailable.length === 0, unavailableConversations: unavailable,
    note: "Derived from the case ledgers. Amounts are estimates, not provider billing. reservedUsd: active bookings (not cost). settledUsd: known spend of settled runs. unknownSpendRuns: settled or uncertain runs whose spend is unknown (not zero)." });
}

/** An optional effective date: null when absent, undefined when malformed. */
const effectiveDate = (v: string | null) => {
  if (!v) return null;
  // A real calendar date: Date.parse alone accepts 2026-02-30 (and rolls it over), so the date must survive a round trip unchanged.
  const t = /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v ? v : undefined;
};

/**
 * Stores one uploaded version's bytes under its registry key and registers it (the same streaming, digest and size checks as a project
 * document upload). `allowed` decides before any byte is written; `register` re-checks and records; a refused registration removes the bytes.
 */
async function store(req: Request, env: Env, url: URL, org: DurableObjectStub<import("./organization").OrganizationStore>, orgId: string,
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

/** A note's current revision as a registered text snapshot (the note's own visibility), then a conversation asking for proposals from it. */
async function proposeFromNote(env: Env, org: DurableObjectStub<import("./organization").OrganizationStore>, orgId: string, userId: string, noteId: string, request?: string) {
  const n = await org.noteForSnapshot(userId, noteId);
  if (!n.ok || !("body" in n)) return out(n as never);
  const data = new TextEncoder().encode(noteSnapshotText(n.title, n.body));
  const documentId = `d-${crypto.randomUUID()}`, versionId = `v-${crypto.randomUUID()}`, name = `note-${noteId.slice(5, 13)}-r${n.revision}.md`;
  const key = `org/${orgId}/d/${documentId}/${versionId}/${name}`;
  await env.MIRA_FILES.put(key, data);
  const reg = await org.registerNoteSnapshot(userId, noteId, documentId, versionId, { name, sha256: await sha256Hex(data), size: data.byteLength, key }, n.revision);
  if (!reg.ok) { await env.MIRA_FILES.delete(key); return out(reg as never); }
  const started = await startConversation(env, org, orgId, userId, n.projectId, `노트: ${n.title}`.slice(0, 160), [versionId],
    request?.trim() || "이 노트를 바탕으로 필요한 연락 기록, Q&A, 이슈·조치·결정을 제안해 줘. 노트는 비공식 메모이니 확인되지 않은 내용은 그렇게 표시하고, 기록할 것이 없으면 그렇다고 말해 줘.");
  // The conversation could not start (e.g. access changed meanwhile): the snapshot and its bytes are removed, never left as usable evidence.
  if (!started.ok) { const k = await org.discardNoteSnapshot(userId, versionId); if (k) await env.MIRA_FILES.delete(k); }
  return started.ok ? json({ conversationId: started.conversationId, versionId }, 201) : json({ error: started.error }, 409);
}

const RULES_REQUEST = "이 프로젝트의 모니터링 계획서(MP)와 PMP 등 적용 문서에서 방문 보고서(MVR) 초안 제출, 최종 보고서, 후속 서신(FUL) 송부 기한을 찾아 줘. 각 기한의 일수, 영업일인지 역일인지, 휴일 처리와 기산점을 원문 인용과 함께 정리하고, 문서에 없는 것은 없다고 말해 줘. 다른 회사의 일반 기준을 가정하지 마.";
const VISIT_REQUESTS: Record<string, (v: { label: string; deadlines: string; actual: string | null }) => string> = {
  prepare: (v) => `${v.label} 준비를 도와줘. 1) 적용되는 모니터링 계획서(MP)·계획서(Protocol)·SOP에서 이번 방문에 확인할 항목을 찾아 근거와 함께 정리하고, 2) 이 기관의 미해결 이슈·조치와 최근 연락 기록(findRecords), 게시된 Q&A(findProjectQa), 기관 노트(findNotes)를 확인해 방문 때 확인하거나 해결할 것과 다가오는 기한을 정리하고, 3) 이전 방문 보고서·후속 서신이 있으면 그 미결 사항을 이어서 확인해 줘. 결과는 방문 체크리스트로 정리하고, 회사 체크리스트 양식이 있으면 문서 초안 작성을 제안해 줘.`,
  post_visit: (v) => `${v.actual ? `${v.label}을(를) 마쳤어(실제 방문일 ${v.actual}).` : `${v.label}의 방문 후 기록을 정리해 줘. 실제 방문일은 아직 기록되지 않았으니 방문이 이루어졌다고 가정하지 말고, 자료로 확인되면 실제 방문일 업데이트를 제안해 줘.`} 연결된 방문 메모·녹음 전사본·자료를 근거로 연락 기록, 이슈·조치·결정의 신규·업데이트, 마일스톤 실제 방문일 업데이트를 제안해 줘. 계획만 있고 실행 근거가 없는 것은 완료로 제안하지 마. 자료가 없으면 무엇이 필요한지 알려 줘.`,
  report: (v) => `${v.label} 방문 보고서(MVR) 초안을 작성해 줘. 회사 MVR 양식과 모니터링 계획서를 찾아 쓰고, 이 방문의 연락 기록·이슈·조치·결정(findRecords), 방문 체크리스트, 이전 보고서를 근거로 해. ${v.deadlines} 초안은 문서 작성 제안으로 진행해 줘.`,
  followup: (v) => `${v.label} 후속 서신(Follow-up Letter) 초안을 작성해 줘. 회사 양식을 쓰고, 방문에서 나온 미해결 이슈와 조치(담당자·기한 포함, findRecords)와 방문 보고서를 근거로 해. ${v.deadlines} 초안은 문서 작성 제안으로 진행해 줘.`
};
/** A conversation for one visit step, linked to the visit; its first request carries the visit's registry facts (no document reads needed for them). */
async function startVisitConversation(env: Env, org: DurableObjectStub<import("./organization").OrganizationStore>, orgId: string, userId: string, milestoneId: string, purpose: string, request?: string) {
  if (!VISIT_REQUESTS[purpose]) return json({ error: "purpose must be prepare, post_visit, report or followup" }, 400);
  const v = await org.visitContext(userId, milestoneId);
  if (!v.ok || !("sites" in v)) return out(v as never);
  const date = v.actualDate ? `실제 ${v.actualDate}` : v.revisedPlannedDate ? `변경 예정 ${v.revisedPlannedDate} (원계획 ${v.plannedDate})` : `예정 ${v.plannedDate ?? "미정"}`;
  const label = `기관 ${v.sites.join(", ")}의 ${v.visitType ?? ""} 방문 "${v.title}" (${date})`;
  const step: Record<string, string> = { report_draft: "보고서 초안", report_final: "최종 보고서", followup_letter: "후속 서신" };
  // A deadline whose span is not covered by a loaded holiday calendar is provisional and said so; without an actual visit date none is computed.
  const deadlines = v.deadlines.length ? `프로젝트 규칙에 따른 기한: ${v.deadlines.map((d) => `${step[d.step]} ${d.due}${d.coverage === "incomplete" ? `(잠정: ${d.basis.missingYears.join(", ")}년 공휴일 달력 미확인, 확정 기한으로 쓰지 마)` : ""}`).join(", ")}.`
    : !v.rules ? "프로젝트 보고 기한 규칙이 아직 없으니 기한은 문서에서 확인해 줘." : !v.actualDate ? "실제 방문일이 기록되지 않아 보고 기한은 아직 정해지지 않았어." : "";
  // Post-visit: the site's recordings transcribed since the visit (or its plan) are attached as sources.
  let sources: string[] = [];
  if (purpose === "post_visit") {
    const ws = await org.visitWorkspace(userId, milestoneId);
    const since = v.actualDate ?? v.revisedPlannedDate ?? v.plannedDate ?? "0000";
    sources = ws.ok && "recordings" in ws ? (ws.recordings as { transcript: { versionId: string } | null; contactDate: string | null }[])
      .filter((r) => r.transcript && (r.contactDate ?? "9999") >= since).map((r) => r.transcript!.versionId).slice(0, 5) : [];
  }
  const text = `${request?.trim() ? `${request.trim()}\n\n` : ""}${VISIT_REQUESTS[purpose]!({ label, deadlines, actual: v.actualDate })}`;
  const started = await startConversation(env, org, orgId, userId, v.projectId, `${v.title} · ${({ prepare: "준비", post_visit: "방문 후 기록", report: "MVR", followup: "후속 서신" } as Record<string, string>)[purpose]}`.slice(0, 160), sources, text);
  if (!started.ok) return json({ error: started.error }, 409);
  await org.linkVisitConversation(userId, milestoneId, started.conversationId, purpose);
  return json({ conversationId: started.conversationId, sources: sources.length }, 201);
}

/**
 * Contextual document generation (roadmap 2026-12-11): a document started from an operational record, here the Protocol Deviation Report
 * from an issue. The record's registry facts go into the first request (no re-reading needed for them) and the sources the user can still
 * open are connected. Mira looks for the site's own deviation form and the institution's IRB reporting requirements in the project's
 * documents and Company Knowledge, then proposes the draft through document production; the CRA reviews it in the Document Workspace.
 * Nothing is ever submitted to the IRB by Mira.
 */
const RECORD_DOCUMENTS: Record<string, { kinds: string[]; title: string; request: (facts: string, site: string) => string }> = {
  deviation_report: { kinds: ["issue"], title: "일탈 보고서",
    request: (facts, site) => `아래 이슈로 ${site}에 제출할 프로토콜 일탈 보고서(Protocol Deviation Report) 초안을 준비해 줘.
1) 이 기관의 일탈 보고 양식과 IRB 보고 요건(보고 대상·기한·방법)을 프로젝트 문서와 회사 지식에서 찾아 근거와 함께 알려 줘. 기관 양식이 없으면 회사 양식을, 그것도 없으면 그렇다고 말하고 표준 항목으로 진행해 줘.
2) 계획서(Protocol)의 해당 조항과 방문 창(window) 등 일탈 판단 근거를 찾아 인용하고, 관련 연락 기록·조치(findRecords)로 경위·발견 경로·시정 및 예방 조치를 정리해 줘.
3) 기록과 자료로 확인되지 않은 칸(예: 중대성 판단, PI 서명, 보고일)은 추정하지 말고 '확인 필요'로 남겨 줘. 중대성 판단은 PI·의뢰자 몫이야.
4) 준비가 되면 문서 작성 제안으로 진행해 줘. 초안은 검토용이며 IRB에 제출하지 않아.

이슈 기록(승인됨):
${facts}`
  }
};
/**
 * Starts a conversation at most once per request key (review 2026-12-12 L5), for actions on operational pages that open a document
 * conversation. Without a key every call starts a new one (as before). Errors keep their status; a failed start releases the key for a retry.
 */
async function startOnce(org: DurableObjectStub<import("./organization").OrganizationStore>, userId: string, requestKey: string | undefined, scope: string,
  start: () => Promise<{ ok: true; conversationId: string } | { ok: false; status?: number; error: string }>, created: (conversationId: string) => Record<string, unknown> = () => ({})) {
  const key = requestKey && /^[A-Za-z0-9_-]{8,80}$/.test(requestKey) ? requestKey : undefined;
  if (requestKey !== undefined && !key) return json({ error: "requestKey must be 8-80 letters, digits, - or _" }, 400);
  if (key) {
    const c = await org.claimStart(userId, key, scope);
    if (!c.ok) return out(c as never);
    if (c.state === "done") return json({ conversationId: c.conversationId, repeated: true }, 200);
    if (c.state === "pending") return json({ error: "this request is still starting; open it from Conversations in a moment", reason: "request_in_progress" }, 409);
  }
  const started = await start();
  if (key) await org.settleStart(userId, key, started.ok ? started.conversationId : null);
  if (!started.ok) return json({ error: started.error }, started.status && started.status >= 400 ? started.status : 502);
  return json({ conversationId: started.conversationId, ...created(started.conversationId) }, 201);
}

async function startRecordDocument(env: Env, org: DurableObjectStub<import("./organization").OrganizationStore>, orgId: string, userId: string, recordId: string, purpose: string, request?: string, requestKey?: string) {
  const spec = RECORD_DOCUMENTS[purpose];
  if (!spec) return json({ error: `purpose must be one of ${Object.keys(RECORD_DOCUMENTS).join(", ")}` }, 400);
  const r = await org.getRecord(userId, recordId);
  if (!r.ok || !("record" in r)) return out(r as never);
  const rec = r.record as { kind: string; projectId: string; sites: { label: string | null }[]; content: Record<string, unknown>; state: string | null;
    evidence: { versionId: string; available: boolean }[]; links?: { related?: { kind: string; title: string; state: string | null }[] } };
  if (!spec.kinds.includes(rec.kind)) return json({ error: `${purpose} starts from ${spec.kinds.join(" or ")} records` }, 400);
  const c = rec.content, str = (k: string) => (typeof c[k] === "string" && c[k] ? String(c[k]) : null);
  const site = rec.sites.map((x) => x.label).filter(Boolean).join(", ") || "해당 기관";
  const facts = [
    `- 제목: ${str("title") ?? ""}`, `- 분류: ${str("category") ?? "미기재"}, 상태: ${rec.state ?? str("state") ?? ""}`, `- 기관: ${site}`,
    `- 대상자: ${((c.subjects as string[] | undefined) ?? []).join(", ") || "미기재"}`, `- 발생일: ${str("occurredDate") ?? "미기재"}, 인지일: ${str("identifiedDate") ?? "미기재"}`,
    `- 설명: ${str("description") ?? ""}`,
    ...((c.facts as { type: string; text: string; reportedBy?: string | null }[] | undefined) ?? []).map((f) => `- [${f.type}] ${f.text}${f.reportedBy ? ` (${f.reportedBy})` : ""}`),
    ...(rec.links?.related ?? []).map((x) => `- 관련 ${x.kind}: ${x.title}${x.state ? ` (${x.state})` : ""}`)
  ].join("\n").slice(0, 4000);
  const sources = [...new Set(rec.evidence.filter((e) => e.available).map((e) => e.versionId))].slice(0, 6);
  const text = `${request?.trim() ? `${request.trim()}\n\n` : ""}${spec.request(facts, site)}`;
  return startOnce(org, userId, requestKey, `record-document:${recordId}:${purpose}`,
    () => startConversation(env, org, orgId, userId, rec.projectId, `${str("title") ?? "기록"} · ${spec.title}`.slice(0, 160), sources, text), () => ({ sources: sources.length }));
}

/** "Ask Mira" from a Q&A thread: the participant's own new conversation with the question, the thread so far and its readable pinned sources. */
async function askMiraForQa(env: Env, org: DurableObjectStub<import("./organization").OrganizationStore>, orgId: string, userId: string, threadId: string, request?: string) {
  const t = await org.getQa(userId, threadId);
  if (!t.ok || !("thread" in t)) return out(t as never);
  const sources = [...new Set(t.posts.flatMap((p) => p.evidence.filter((e) => e.available).map((e) => e.versionId)))].slice(0, 6);
  const transcript = t.posts.filter((p) => p.kind !== "confirmation").map((p) => `- ${p.kind} · ${p.onBehalf ?? p.author ?? ""}: ${p.body.slice(0, 600)}`).join("\n").slice(0, 4000);
  const text = `${request?.trim() || "아래 Q&A 질문에 대해 프로젝트 문서와 기록을 근거로 답을 조사해 줘. 근거를 인용하고, 확정할 수 없으면 그렇게 말해 줘."}\n\n질문: ${t.thread.question}\n\n지금까지의 논의:\n${transcript}`;
  const started = await startConversation(env, org, orgId, userId, t.thread.projectId, `Q&A: ${t.thread.title}`.slice(0, 160), sources, text,
    { beforeAsk: (conversationId) => org.noteQaAsk(userId, threadId, conversationId) });
  return started.ok ? json({ conversationId: started.conversationId }, 201) : json({ error: started.error }, started.status && started.status >= 400 ? started.status : 502);
}

/** A recording through Communications (or a conversation attachment): access, relevant sites, title and contact date as the user chose. */
async function uploadRecording(req: Request, env: Env, url: URL, org: DurableObjectStub<import("./organization").OrganizationStore>, orgId: string, userId: string, projectId: string,
  originConversationId: string | null) {
  const q = url.searchParams;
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

async function upload(req: Request, env: Env, url: URL, org: DurableObjectStub<import("./organization").OrganizationStore>, orgId: string, userId: string, projectId: string) {
  const q = url.searchParams;
  const name = q.get("name") ?? "";
  const scope = q.get("scope") === "site" ? "site" : "project";
  const meta: DocumentMeta = { title: (q.get("title") || name).slice(0, 200), kind: q.get("kind") === "template" ? "template" : "source", scope,
    siteId: scope === "site" ? q.get("siteId") : null, blinded: q.get("blinded") === "true" };
  const documentId = `d-${crypto.randomUUID()}`;
  return store(req, env, url, org, orgId, () => org.canRegister(userId, projectId, meta), documentId,
    (versionId, v) => org.registerDocument(userId, projectId, documentId, versionId, meta, v), meta.blinded, !AUDIO_NAME.test(name));
}

/** The case engine, reached only through its internal product-case path, after the organization store has authorized the operation. */
function engine(env: Env, url: URL, caseId: string, method: string, path: string, payload?: unknown, ctx: Omit<ProductCaseContext, "productCase"> = {}) {
  const target = new URL(`/api/studio/cases/${caseId}${path}`, url.origin);
  return handleStudio(new Request(target, { method, headers: { "content-type": "application/json" }, body: payload === undefined ? undefined : JSON.stringify(payload) }),
    env, target, { productCase: caseId, ...ctx });
}

async function conversation(req: Request, env: Env, url: URL, org: DurableObjectStub<import("./organization").OrganizationStore>, orgId: string, userId: string,
  conversationId: string, sub: string | undefined, subId: string | undefined, length: number): Promise<Response> {
  const m = req.method;
  if (m === "DELETE" && length === 4) {
    const r = await org.deleteConversation(userId, conversationId);
    if (!r.ok) return out(r);
    // PF-08: deletion cancels the conversation's active Writer runs through their own abort path (settlement preserved); a Think turn has no
    // cancellation entry point: it settles normally, its staging and reads are refused from now on, and nothing is delivered.
    const work = await cancelActiveWork(env, r.caseId);
    await org.record(userId, "conversation.delete_work", r.projectId, conversationId, work);
    return json({ ok: true, activeWork: work });
  }
  const startsExecution = m === "POST" && sub === "production";
  const controlsExecution = m === "POST" && sub === "runs";
  const action = startsExecution || controlsExecution ? "execution.approve" : "assistant.use";
  const access = await org.conversationAccess(userId, conversationId, action);
  if (!access.ok) return out(access);
  const { caseId, projectId } = access.conversation;
  // PF-03: the delivery fence. Access is checked again after the operation's work and immediately before ANY response leaves the Worker,
  // error responses included (a confirmation conflict carries the execution contract, with its sources and required values). A revocation
  // that committed in between (it locks the conversation durably) replaces the response with the lock; only non-content facts about the
  // operation's own run (its id and cancellation state) are kept.
  const deliver = async (res: Response) => {
    const again = await org.conversationAccess(userId, conversationId, action);
    if (again.ok) return res;
    const data = await res.clone().json().catch(() => ({})) as { runId?: unknown; cancellation?: unknown };
    return json({ error: again.error, ...("reason" in again && again.reason ? { reason: again.reason } : {}),
      ...(typeof data.runId === "string" ? { runId: data.runId } : {}), ...(typeof data.cancellation === "string" ? { cancellation: data.cancellation } : {}) }, again.status);
  };

  if (m === "POST" && sub === "ask" && length === 5) {
    const x = (await req.json().catch(() => null)) as { text?: string; key?: string } | null;
    // ADR-70: the user's selection is starting context, not a mandatory Writer input: no designation is sent; Mira chooses each task's files.
    const res = await engine(env, url, caseId, "POST", "/ask", { text: String(x?.text ?? ""), key: String(x?.key ?? crypto.randomUUID()).slice(0, 80),
      task: "workspace" });
    await org.touchConversation(conversationId);
    // An admitted turn whose conversation was locked meanwhile is refused at its own staging boundary (agentAccess "think.stage").
    return deliver(res);
  }
  if (m === "GET" && sub === "ask-status" && length === 5) {
    const key = url.searchParams.get("key") ?? "";
    return deliver(await engine(env, url, caseId, "GET", `/ask/request-status?key=${encodeURIComponent(key)}`));
  }
  // kr-sol-1 evaluation trace of the user's own conversation: tool calls with their exact inputs and each findDocuments result as identities
  // (contentSearch, returned versions). Served only by the synthetic company-test environment while a Think experiment is deployed; Echo,
  // company-dev and Production answer 404.
  // The same gate serves a settled turn's full reply (trace/<think run id>) for blind scoring past the 4,000-character preview.
  if (m === "GET" && sub === "trace" && (length === 5 || length === 6)) {
    if (env.MIRA_ENV !== "company-test" || env.MIRA_ENV_INDICATOR !== "TEST" || !env.MIRA_THINK_EXPERIMENT_ID) return json({ error: "not found" }, 404);
    if (length === 5) return deliver(await engine(env, url, caseId, "GET", "/ask/transcript?last=30"));
    if (!/^think-[0-9a-f-]{36}$/.test(subId ?? "")) return json({ error: "not found" }, 404);
    return deliver(await engine(env, url, caseId, "GET", `/ask/${subId}/reply`));
  }
  if (startsExecution && subId && ID.proposal.test(subId) && length === 6) {
    // Execution approval is the user's own explicit act on one exact proposal (id and digest) AND the execution contract they were shown
    // (PF-08): template, inputs, required content, effective instructions, model, runtime and limits, by digest. A Think turn can never
    // supply it. Authorization is re-checked immediately before the reservation and after dispatch (PF-03).
    const x = (await req.json().catch(() => null)) as { sha256?: string; reviewed?: boolean; confirmPaid?: boolean; retryFrom?: string; contractSha256?: string } | null;
    let execGen: number | undefined;
    const ctx: Omit<ProductCaseContext, "productCase"> = { approver: userId, authorize: async (stage) => {
      const r = await org.agentAccess(userId, conversationId, { purpose: stage === "admit" ? "writer.admit" : "delivery", ...(stage === "dispatched" && execGen !== undefined ? { execGen } : {}) });
      if (r.ok && stage === "admit") execGen = r.execGen;
      return r.ok ? null : r.reason;
    }, executionGeneration: () => execGen };
    const res = await engine(env, url, caseId, "POST", `/document-production/${subId}`, { sha256: x?.sha256, reviewed: x?.reviewed === true, confirmPaid: x?.confirmPaid === true,
      ...(typeof x?.retryFrom === "string" ? { retryFrom: x.retryFrom } : {}), ...(typeof x?.contractSha256 === "string" ? { contractSha256: x.contractSha256 } : {}) }, ctx);
    const data = await res.clone().json().catch(() => ({})) as { runId?: string; duplicate?: boolean; needsConfirmation?: boolean; reason?: string; error?: string };
    const outcome = res.status === 202 ? (data.duplicate ? "execution.duplicate" : "execution.admitted") : data.needsConfirmation ? "execution.confirmation_required" : "execution.refused";
    await org.record(userId, outcome, projectId, conversationId, { proposalId: subId, proposalSha256: x?.sha256 ?? null, contractSha256: x?.contractSha256 ?? null,
      runId: data.runId ?? null, status: res.status, ...(outcome === "execution.refused" ? { reason: String(data.reason ?? data.error ?? "").slice(0, 200) } : {}) });
    return deliver(res);
  }
  if (controlsExecution && subId && /^[0-9a-f-]{36}$/.test(subId) && length === 7) {
    // PF-08: the existing Writer cancellation, for this conversation's own runs (the engine refuses a run of another case).
    if (req.url.endsWith("/abort")) {
      const res = await engine(env, url, caseId, "POST", `/runs/${subId}/abort`);
      await org.record(userId, "execution.abort", projectId, conversationId, { runId: subId, status: res.status });
      return deliver(res);
    }
  }
  if (m === "GET" && sub === "evidence" && length === 6) return deliver(await evidenceExcerpt(env, org, orgId, userId, conversationId, caseId, subId ?? ""));
  if (m === "GET" && sub === "records" && length === 5) return deliver(out(await org.conversationRecords(userId, conversationId)));
  // Sources panel: the CRA connects a project or Company Knowledge version; an uploaded document enters the Document Workspace.
  if (m === "POST" && (sub === "sources" || sub === "documents") && length === 5) {
    const x = (await req.json().catch(() => null)) as { versionId?: unknown } | null;
    const v = typeof x?.versionId === "string" && ID.version.test(x.versionId) ? x.versionId : null;
    if (!v) return json({ error: "versionId required" }, 400);
    return deliver(sub === "sources" ? await ws.connectSource(env, org, userId, conversationId, caseId, v) : await ws.startFromUpload(env, org, userId, conversationId, caseId, v));
  }
  // The user's control of one connected source: exclude or include, required reading, template selection.
  if (m === "POST" && sub === "sources" && length === 6 && ID.version.test(subId ?? "")) {
    const x = (await req.json().catch(() => null)) as { excluded?: unknown; required?: unknown; template?: unknown } | null;
    const pick = (v: unknown) => (typeof v === "boolean" ? v : undefined);
    return deliver(out(await org.setSourceControl(userId, conversationId, subId!, { excluded: pick(x?.excluded), required: pick(x?.required), template: pick(x?.template) })));
  }
  // A task-specific upload: connected to this conversation only, not registered in the project or the company knowledge, never indexed.
  if (m === "PUT" && sub === "uploads" && length === 5) {
    // A recording attached here is the uploader's private recording (never published), transcribed in the background; its transcript is
    // then connected to this conversation. It also appears in the uploader's Communications recordings.
    if (AUDIO_NAME.test(url.searchParams.get("name") ?? "")) return deliver(await uploadRecording(req, env, url, org, orgId, userId, projectId, conversationId));
    const documentId = `d-${crypto.randomUUID()}`;
    const kind = url.searchParams.get("kind") === "template" ? "template" as const : "source" as const;
    const res = await store(req, env, url, org, orgId, () => org.canRegisterTask(userId, conversationId), documentId,
      (versionId, v) => org.registerTaskDocument(userId, conversationId, documentId, versionId, kind, v), false, false);
    if (res.status !== 201) return deliver(res);
    const made = await res.json() as { versionId: string };
    const connected = await ws.connectSource(env, org, userId, conversationId, caseId, made.versionId);
    return deliver(connected.ok ? json({ ...made, connected: true }, 201) : connected);
  }
  // Share a selected Mira reply for human review: the Worker builds the snapshot (the reply text and its resolved, version-pinned evidence)
  // from this conversation's own turn; nothing else of the private conversation leaves it. Optionally appended to an existing thread.
  if (m === "POST" && sub === "turns" && length === 7 && /^think-[0-9a-f-]{36}$/.test(subId ?? "") && url.pathname.endsWith("/qa")) {
    const x = (await req.json().catch(() => null)) as { threadId?: string; recipients?: string[]; instructions?: string; title?: string; question?: string; answer?: string } | null;
    const hist = await engine(env, url, caseId, "GET", "/ask/history");
    const turns = hist.ok ? (await hist.json() as { turns: { runId: string; request?: string; reply?: string; replyTruncated?: boolean; citations?: { reference: string; status: string }[] }[] }).turns : [];
    const turn = turns.find((t) => t.runId === subId);
    if (!turn?.reply) return deliver(json({ error: "this reply is not available to share" }, 404));
    let reply = turn.reply;
    if (turn.replyTruncated) { const full = await engine(env, url, caseId, "GET", `/ask/${subId}/reply`); if (full.ok) reply = ((await full.json()) as { reply?: string }).reply ?? reply; }
    const agent = env.ProjectAgent.getByName(caseId);
    const pins = [];
    for (const c of (turn.citations ?? []).filter((c) => c.status === "resolved")) {
      const e = await agent.evidence(c.reference).catch(() => null);
      if (e?.versionId && e.sha256) pins.push({ versionId: e.versionId, sha256: e.sha256, documentName: e.documentName, location: e.location, reference: c.reference });
    }
    const edited = typeof x?.answer === "string" && x.answer.trim() && x.answer.trim() !== reply.trim();
    const ai = { body: edited ? `${x!.answer!.trim()}\n\n(공유한 사람이 Mira 답변을 수정함)` : reply, evidence: pins, conversationId, runId: subId!, instructions: x?.instructions ?? null };
    const recipients = Array.isArray(x?.recipients) ? x!.recipients.filter((u) => ID.user.test(u)) : [];
    if (x?.threadId) {
      if (!/^qa-[0-9a-f-]{36}$/.test(x.threadId)) return deliver(json({ error: "unknown thread" }, 400));
      const r = await org.postQa(userId, x.threadId, { kind: "ai_answer", body: ai.body, ai, recipients });
      if (r.ok && (x.instructions || recipients.length)) await org.postQa(userId, x.threadId, { kind: "review_request", body: x.instructions?.trim() || "Mira의 답변을 검토해 주세요.", recipients });
      return deliver(out(r, 201));
    }
    return deliver(out(await org.createQa(userId, projectId, { origin: "review", question: (x?.question ?? turn.request ?? "").trim() || "Mira 답변 검토", title: x?.title ?? null, recipients, ai }), 201));
  }
  if (m === "GET" && length === 4) {
    const ledger = env.CaseLedger.getByName(caseId);
    const [historyRes, proposalsRes] = await Promise.all([engine(env, url, caseId, "GET", "/ask/history"), engine(env, url, caseId, "GET", "/document-production")]);
    const history = historyRes.ok ? (await historyRes.json() as { turns: unknown[] }).turns : [];
    const proposals = proposalsRes.ok ? (await proposalsRes.json() as { proposals: (Record<string, unknown> & { sha256: string; state: string; retryable?: boolean; productionRunId: string | null })[] }).proposals : [];
    const state = await ledger.view();
    const stored = await ledger.documentProposals();
    const drafts: Record<string, unknown> = {};
    for (const proposal of stored) {
      const id = proposalIdOf(proposal);
      const result = await productionResult(env, state, proposal);
      if (result.state === "blocked") {
        drafts[id] = { state: "blocked", runId: result.runId, blockingConflicts: await conflictsText(env, result.runId, result.blockingConflicts),
          execGen: state.runs.find((r) => r.runId === result.runId)?.audit?.approval?.execGen };
        continue;
      }
      if (result.state !== "succeeded") { drafts[id] = { state: result.state, runId: "runId" in result ? result.runId : null }; continue; }
      // ADR-70 P1: a draft keeps the access restrictions (site, blinding) of every source connected when its brief was saved: the brief and
      // required values can carry information from any of them, even when the Writer received fewer files. The set is part of the approved
      // proposal, so later discovery never changes it. A proposal without it (before ADR-70) or with an entry that no longer maps derives
      // from every current conversation source (conservative).
      const context = (proposal.context ?? []).map((f) => access.sources.find((s) => s.name === f.name)?.versionId);
      const derivedFrom = proposal.context?.length && context.every(Boolean) ? context as string[] : access.sources.map((s) => s.versionId);
      drafts[id] = await publishDraft(env, org, userId, conversationId, derivedFrom, proposal, result, state.runs);
    }
    // PF-08: the execution contract the user would approve, shown before confirmation (pending proposals and retryable attempts).
    const execution: Record<string, unknown> = {};
    for (const pr of proposals) {
      const pid = proposalIdOf(pr as never);
      if (pr.state !== "pending" && !(pr.state === "not_started" && pr.retryable)) continue;
      const q = new URLSearchParams({ sha256: pr.sha256, ...(pr.state === "not_started" && pr.productionRunId ? { retryFrom: pr.productionRunId } : {}) });
      const res = await engine(env, url, caseId, "GET", `/document-production/${pid}?${q}`);
      execution[pid] = res.ok ? ((await res.json()) as { execution: unknown }).execution : { unavailable: ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${res.status}` };
    }
    // The cancellation control follows the run's own authoritative state (executing), not the ledger's "unsettled".
    const cancellable: Record<string, boolean> = {};
    for (const pr of proposals) if (pr.state === "running" && pr.productionRunId) {
      const rec = await env.DocumentAgent.getByName(pr.productionRunId).status().catch(() => undefined);
      cancellable[pr.productionRunId] = !!rec && rec.status === "running" && !rec.outcome;
    }
    const summary = (role: string) => state.runs.filter((r) => r.role === role).reduce((row, r) => (addRun(row, r), row), emptyUsage());
    const body = () => ({ conversation: access.conversation, sources: access.sources, turns: history,
      proposals: proposals.map((pr) => ({ ...pr, cancellable: !!(pr.productionRunId && cancellable[pr.productionRunId]), draft: drafts[proposalIdOf(pr as never)] ?? null, execution: execution[proposalIdOf(pr as never)] ?? null })),
      usage: { think: summary("think"), writer: summary("writer"), note: "estimates from the case ledger; unknownSpendRuns are not zero" }, notice: DRAFT_NOTICE });
    // PF-03 (ADR-66, ADR-67): ONE final organization decision for the whole response (the existing delivery fence), taken after every other
    // I/O. A conversation denial returns only the denial. An allowed conversation keeps its ordinary content, and each Writer report is
    // issued only when its admitted generation equals the generation of that same decision. Serialized once, with no later await.
    const decision = await org.conversationAccess(userId, conversationId, action);
    if (!decision.ok) return out(decision);
    const blocked = (Object.values(drafts) as { state?: string; execGen?: number; blockingConflicts?: { text: string | null; note?: string } }[]).filter((d) => d.state === "blocked");
    for (const d of blocked) {
      const gen = d.execGen;
      delete d.execGen;
      if (d.blockingConflicts?.text && !(gen !== undefined && gen === decision.execGen)) {
        d.blockingConflicts = { ...d.blockingConflicts, text: null, note: "withheld: execution authorization was withdrawn after this run was approved" };
      }
    }
    return json(body());
  }
  return json({ error: "not found" }, 404);
}

/**
 * G3/G4: the excerpt behind one citation of this conversation, re-read on demand from the pinned original (no stored copy). The record comes
 * from the conversation's own agent; the user must be able to view that exact registry version now (site, blinding, revocation). The
 * reading runs in a one-shot reader under the user's authorization (DocumentAgent.readEvidenceExcerpt): no Think turn, read allowance or
 * model call is involved. `matchesCitation` says whether the new extraction equals the text Mira read (by digest); a difference means the
 * parser output changed, never that another version was used. Audited as an excerpt view of the version.
 */
async function evidenceExcerpt(env: Env, org: DurableObjectStub<import("./organization").OrganizationStore>, orgId: string, userId: string,
  conversationId: string, caseId: string, reference: string): Promise<Response> {
  if (!EVIDENCE_REFERENCE.test(reference)) return json({ error: "not a citation of this conversation", reason: "invalid" }, 404);
  const record = await env.ProjectAgent.getByName(caseId).evidence(reference).catch(() => null);
  if (!record) return json({ error: "this citation has no record in this conversation", reason: "not_found" }, 404);
  // A transcript citation's audio span (the transcript derives from the audio, so a reader of the transcript can read the audio).
  const audio = (record.selection as { audio?: unknown }).audio;
  const base = { reference, documentName: record.documentName, versionId: record.versionId, location: record.location, limitations: record.limitations, origin: record.origin, ...(audio ? { audio } : {}) };
  if (!record.versionId) return json({ ...base, error: "this citation is not linked to a registered document version", reason: "not_registered" }, 404);
  const version = await org.readVersion(userId, record.versionId, "view");
  if (!version.ok) return json({ ...base, error: "you cannot open this document version", reason: "inaccessible" }, version.status === 404 ? 404 : 403);
  if (version.sha256 !== record.sha256) return json({ ...base, error: "the registered version does not match the citation", reason: "mismatch" }, 409);
  if (record.selection.lines) {
    // A line citation of a registered text source: re-read here from the same verified bytes (no container; TEXT_READER_ID).
    const text = await verifiedText(env, version);
    const reading = text === null ? null : readLines(text, String(record.selection.lines));
    if (!reading || "error" in reading) return json({ ...base, error: "the excerpt could not be read from the original now", reason: "reader_unavailable" }, 503);
    const issued = await org.issue(userId, record.versionId, "view", record.sha256, "excerpt");
    if (!issued.ok) return out(issued);
    const location = TRANSCRIPT_NAME.test(version.name) ? transcriptLocation(text!, String(record.selection.lines), reading.location) : reading.location;
    return json({ ...base, name: version.name, sha256: record.sha256, excerpt: reading.text, excerptTruncated: false, extractionLimitations: reading.limitations,
      matchesCitation: location === record.location && await textDigest(reading.text) === record.textSha256, reader: record.reader });
  }
  const started = Date.now();
  let reading;
  try {
    reading = await env.DocumentAgent.getByName(`evidence-${crypto.randomUUID()}`).readEvidenceExcerpt({ orgId, userId, conversationId, caseId,
      versionId: record.versionId, sha256: record.sha256, sourceName: version.name, input: record.selection as never });
  } catch (e) {
    return json({ ...base, error: "the excerpt could not be read from the original now", reason: "reader_unavailable", detail: String((e as Error).message).slice(0, 180) }, 503);
  }
  const matchesCitation = reading.location === record.location && await textDigest(reading.text) === record.textSha256;
  const issued = await org.issue(userId, record.versionId, "view", record.sha256, "excerpt");
  if (!issued.ok) return out(issued);
  const EXCERPT_CHARS = 6000;
  return json({ ...base, name: version.name, sha256: record.sha256, excerpt: reading.text.slice(0, EXCERPT_CHARS), excerptTruncated: reading.text.length > EXCERPT_CHARS,
    extractionLimitations: reading.limitations, matchesCitation, reader: record.reader, readMs: Date.now() - started,
    timing: { initializationMs: reading.initializationMs, stagingMs: reading.stagingMs, processingMs: reading.processingMs } });
}

async function verifiedText(env: Env, v: { key: string; size: number; sha256: string }) {
  const bytes = await verifiedBytes(env, v);
  return bytes ? sourceText(bytes) : null;
}
/**
 * The cited passage behind one evidence reference of an Operational Record, for a reader who may see the record AND open the cited version
 * now (site, blinding, personal task uploads). Line citations are re-read here; other citations return their location and a pointer to
 * the version (their excerpts are read in the citing conversation).
 */
async function recordExcerpt(env: Env, org: DurableObjectStub<import("./organization").OrganizationStore>, userId: string, recordId: string, reference: string) {
  if (!OREF.test(reference)) return json({ error: "not found" }, 404);
  const r = await org.recordEvidence(userId, recordId, reference);
  if (!r.ok || !("evidence" in r)) return json({ error: "not found" }, 404);
  const e = r.evidence as unknown as RecordEvidence;
  const base = { reference, documentName: e.documentName, versionId: e.versionId, location: e.location, reader: e.reader };
  const version = await org.readVersion(userId, e.versionId, "view");
  if (!version.ok) return json({ ...base, error: "you cannot open this source", reason: "inaccessible" }, version.status === 404 ? 404 : 403);
  if (version.sha256 !== e.sha256) return json({ ...base, error: "the registered version does not match the citation", reason: "mismatch" }, 409);
  if (!e.selection.lines) return json({ ...base, excerpt: null, note: "Open the cited version at this location." });
  const text = await verifiedText(env, version);
  const reading = text === null ? null : readLines(text, String(e.selection.lines));
  if (!reading || "error" in reading) return json({ ...base, error: "the excerpt could not be read now", reason: "reader_unavailable" }, 503);
  const issued = await org.issue(userId, e.versionId, "view", e.sha256, "excerpt");
  if (!issued.ok) return out(issued);
  const location = TRANSCRIPT_NAME.test(version.name) ? transcriptLocation(text!, String(e.selection.lines), reading.location) : reading.location;
  return json({ ...base, name: version.name, excerpt: reading.text, limitations: reading.limitations, matchesCitation: location === e.location && await textDigest(reading.text) === e.textSha256,
    ...((e.selection as { audio?: unknown }).audio ? { audio: (e.selection as { audio?: unknown }).audio } : {}) });
}

/** The text of a Writer's blocking-conflicts report (owner-facing; digest-checked, bounded), or null when it cannot be read. */
async function conflictsText(env: Env, runId: string, f: { name: string; sha256: string; size: number }) {
  if (f.size > 64 * 1024) return { name: f.name, sha256: f.sha256, text: null, note: "too large to show here" };
  const obj = await env.MIRA_FILES.get(`runs/${runId}/artifacts/${f.name}`);
  const bytes = obj?.size === f.size ? new Uint8Array(await obj.arrayBuffer()) : null;
  const text = bytes && await sha256Hex(bytes) === f.sha256 ? new TextDecoder("utf-8", { fatal: false }).decode(bytes) : null;
  return { name: f.name, sha256: f.sha256, text, ...(text === null ? { note: "unavailable or failed its integrity check" } : {}) };
}

/** Cancels a case's active Writer, Judge and revision runs through their own abort path (each settles itself). Think turns cannot be cancelled here. */
export async function cancelActiveWork(env: Env, caseId: string) {
  const runs = await env.CaseLedger.getByName(caseId).view().then((c) => c.runs).catch(() => null);
  if (!runs) return { writer: [], think: [], ledger: "unavailable" };
  const active = runs.filter((r) => !r.settled);
  const writer = [];
  // Every container run of the conversation (Writer, Judge, revision) is cancelled; the list keeps its name for compatibility.
  for (const r of active.filter((x) => x.role === "writer" || x.role === "judge" || x.role === "revision")) writer.push({ runId: r.runId, role: r.role, aborted: await env.DocumentAgent.getByName(r.runId).abort().catch(() => false) });
  return { writer, think: active.filter((x) => x.role === "think").map((r) => ({ runId: r.runId, cancellation: "not available: settles normally; staging, reads and delivery are refused" })) };
}

type Succeeded = Extract<Awaited<ReturnType<typeof productionResult>>, { state: "succeeded" }>;
/** Registry identities derived from the run (UUID-shaped), so a retried publication after an interruption reuses the same key (no orphan). */
async function draftIds(runId: string) {
  const u = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
  return { documentId: `d-${u(await sha256Hex(new TextEncoder().encode(`mira-draft-document:${runId}`)))}`, versionId: `v-${u(await sha256Hex(new TextEncoder().encode(`mira-draft-version:${runId}`)))}` };
}
/**
 * Publishes a succeeded Writer output once, as the conversation owner's personal draft, derived from the conversation's sources.
 * Interruption (matrix C): the registry identity and storage key are derived from the run, so if the registration RPC fails after the object
 * was written, the next view writes the same bytes to the same key and registers it (idempotent by run); the object is deleted only when
 * the store definitively refused it, and never when it is the registered version's own key.
 */
async function publishDraft(env: Env, org: DurableObjectStub<import("./organization").OrganizationStore>, userId: string, conversationId: string, sources: string[],
  proposal: Awaited<ReturnType<ReturnType<Env["CaseLedger"]["getByName"]>["documentProposals"]>>[number], result: Succeeded, runs: CaseRun[]) {
  const existing = await org.draftForRun(userId, result.runId);
  if (existing) return { state: "draft", ...existing };
  const obj = await env.MIRA_FILES.get(result.outputKey);
  if (!obj || obj.size !== result.file.size) return { state: "unavailable", runId: result.runId };
  const bytes = new Uint8Array(await obj.arrayBuffer());
  const sha = await sha256Hex(bytes);
  if (sha !== result.file.sha256) return { state: "unavailable", runId: result.runId };
  const info = await org.info();
  if (!info) return { state: "unavailable", runId: result.runId };
  const { documentId, versionId } = await draftIds(result.runId);
  const key = `org/${info.id}/d/${documentId}/${versionId}/${result.file.name}`;
  const inspection = result.file.name.toLowerCase().endsWith(".docx") ? await docxParts(bytes) : null;
  const assessment = assessRequiredContent(proposal.requiredContent, result.requiredContentReport, inspection?.parts ?? null,
    { rationale: proposal.requiredContentRationale ?? null, staged: proposal.files.map((f) => f.name), inspection: inspection ? { complete: inspection.complete, skipped: inspection.skipped } : null });
  const run = runs.find((r) => r.runId === result.runId);
  const meta = { status: "draft_for_review", notice: DRAFT_NOTICE, runId: result.runId, proposalId: proposalIdOf(proposal), proposalSha256: proposal.sha256,
    binding: proposal.binding ?? null, writerInstructions: run?.writerInstructions ?? null, approval: run?.audit?.approval ?? null, simulated: result.simulated, writerNotes: result.findings, assessment,
    humanReview: "recorded separately (reviews); the ledger and the document check are not a review" };
  await env.MIRA_FILES.put(key, bytes, { customMetadata: { sha256: sha } });
  const r = await org.publishDraft(userId, conversationId, { runId: result.runId, documentId, versionId, title: `Draft: ${result.file.name}`, name: result.file.name,
    sha256: sha, size: bytes.byteLength, key, derivedFrom: sources, meta, ...(run?.audit?.approval?.execGen !== undefined ? { execGen: run.audit.approval.execGen } : {}) });
  if (!r.ok) { await env.MIRA_FILES.delete(key); return { state: "unavailable", runId: result.runId, reason: r.error }; }
  return { state: "draft", documentId: r.documentId, versionId: r.versionId };
}
