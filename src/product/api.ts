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
import { indexVersion, knowledgeSearchEnabled, syncOrganizationIndex } from "./knowledge-search";
import * as ws from "./workspace";
import { correct, readTranscript, startConversation, transcribe } from "./audio";
import { parseHolidayFeed } from "./monitoring";
import { ALL_DATASETS, sheetCsv, SHEET_DATASETS, workbookSheets, WORKBOOK_SHEETS, type WorkbookData } from "./workbook";
import { buildXlsx, XLSX_MIME, XlsxLimitError } from "../export/xlsx";
import { AUDIO_NAME, AUDIO_TYPES, TRANSCRIPT_NAME, transcriptLocation } from "../runtime/transcript";
import { H, json, out, ID, MAX_UPLOAD, FILE_NAME, TYPES, DRAFT_NOTICE, draftNotice, verifiedBytes, verifiedText, effectiveDate, ownerChoice } from "./http/shared";
import { emptyUsage, addRun, usage } from "./http/usage";
import { store, uploadRecording, upload } from "./http/uploads";
import { proposeFromNote, RULES_REQUEST, startVisitConversation, startRecordDocument, askMiraForQa } from "./http/starts";
import { engine, conversation, recordExcerpt } from "./http/conversation";
export { cancelActiveWork } from "./http/conversation";
export { runAccounting } from "./http/usage";
export { DRAFT_NOTICE, APPROVED_NOTICE, CHANGES_REQUESTED_NOTICE } from "./http/shared";

export interface ProductDeps { identify?: (req: Request) => Promise<AccessIdentity | null> }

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
      const r = await org.retireKnowledge(userId, a!, x?.retired !== false);
      // Index retention follows retire and restore (2026-12-13): best effort, never fails the action; the registry filters regardless.
      if ((r as { ok?: boolean }).ok !== false && knowledgeSearchEnabled(env)) await syncOrganizationIndex(env, orgId).catch(() => undefined);
      return out(r);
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
    if (b === "access" && p.length === 5) {
      const r = await org.confirmRecordingAccess(userId, a!, { scope: x.scope === "site" ? "site" : "project", siteId: typeof x.siteId === "string" && ID.site.test(x.siteId) ? x.siteId : null });
      // A confirmed recording and its transcripts become indexable: best-effort sync (2026-12-13), never fails the action.
      if ((r as { ok?: boolean }).ok !== false && knowledgeSearchEnabled(env)) await syncOrganizationIndex(env, orgId).catch(() => undefined);
      return out(r);
    }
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

