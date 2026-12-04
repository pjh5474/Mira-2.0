// Product Foundation slice 1: the product API (/api/app/*). Every request is authenticated with a verified Cloudflare Access token and
// resolved to Mira's own user id; every decision about organization content is made by that organization's store (organization.ts),
// re-checked on every request (a pinned version or an old conversation never carries access forward). The Studio and operator tokens do
// not open this API, and this API reaches the case engine only through handleStudio's internal product-case path, after authorization.
import { accessConfig, verifyAccessToken, type AccessIdentity } from "./access";
import { workerVersion } from "../runtime/execution-policy";
import { docxParts } from "./docx-text";
import type { DocumentMeta } from "./organization";
import type { OrgRole, ProjectRole } from "./permissions";
import { handleStudio } from "../studio/api";
import { productionResult, proposalIdOf } from "../studio/document-production";
import { assessRequiredContent } from "../studio/required-content";

export interface ProductDeps { identify?: (req: Request) => Promise<AccessIdentity | null> }

const H = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: H });
type R = { ok: true } | { ok: false; status: number; error: string; reason?: string | null };
const out = <T extends R>(r: T, status = 200) => r.ok ? json(r, status) : json({ error: r.error, ...("reason" in r && r.reason ? { reason: r.reason } : {}) }, r.status);
const ID = { org: /^o-[0-9a-f-]{36}$/, project: /^p-[0-9a-f-]{36}$/, site: /^s-[0-9a-f-]{36}$/, user: /^u-[0-9a-f-]{36}$/, doc: /^d-[0-9a-f-]{36}$/,
  version: /^v-[0-9a-f-]{36}$/, conversation: /^c-[0-9a-f-]{36}$/, invitation: /^i-[0-9a-f-]{36}$/, proposal: /^think-[0-9a-f-]{36}(-p[23])?$/ };
const MAX_UPLOAD = 50 * 1024 * 1024;
const FILE_NAME = /^[^\\/\u0000-\u001f]{1,180}\.(docx|xlsx|pdf|md|txt|csv|pptx)$/i;
const TYPES: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", pdf: "application/pdf", md: "text/markdown; charset=utf-8", txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8"
};
export const DRAFT_NOTICE = "Draft for review. Not approved, issued, released or transmitted.";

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
    return json({ user, email: who.email, organizations: userId ? await dir.organizationsOf(userId) : [], invitations });
  }
  if (p[0] === "invitations" && ID.org.test(p[1] ?? "") && ID.invitation.test(p[2] ?? "") && p[3] === "accept" && p.length === 4 && m === "POST") {
    if (!who.email) return json({ error: "the sign-in carries no verified email" }, 403);
    const org = env.MiraOrganization.getByName(p[1]!);
    if (!(await org.pendingInvitations(who.email)).some((i) => i.invitationId === p[2])) return json({ error: "not found" }, 404);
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
  if (section === "members") {
    if (p.length === 3 && m === "GET") return out(await org.members(userId));
    if (p.length === 3 && m === "POST") {
      const x = await body<{ email?: string; orgRole?: OrgRole }>();
      const r = await org.invite(userId, String(x?.email ?? ""), (x?.orgRole ?? "member") as OrgRole);
      if (r.ok) await dir.indexInvitation(r.invitationId, r.email, orgId);
      return out(r, 201);
    }
    if (ID.user.test(a ?? "") && b === "status" && p.length === 5 && m === "POST") {
      const x = await body<{ status?: string }>();
      if (x?.status !== "active" && x?.status !== "removed") return json({ error: "status must be active or removed" }, 400);
      return out(await org.setOrgMemberStatus(userId, a!, x.status));
    }
  }
  if (section === "usage" && p.length === 3 && m === "GET") return out(await org.usage(userId));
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
    if (b === "documents" && p.length === 5 && m === "PUT") return upload(req, env, url, org, orgId, userId, projectId);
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
          const added = await ledger.addProductFile({ name: s.name, key: s.key, size: s.size, sha256: s.sha256, role: s.role });
          if (!added.ok) throw new Error(added.reason);
        }
      } catch (e) {
        await org.deleteConversation(userId, r.conversationId);
        return json({ error: "the conversation could not be prepared", reason: (e as Error).message }, 409);
      }
      return json({ conversationId: r.conversationId }, 201);
    }
    if ((b === "usage" || b === "audit") && p.length === 5 && m === "GET") return out(b === "usage" ? await org.usage(userId, projectId) : await org.auditLog(userId, projectId));
  }
  if (section === "sites" && ID.site.test(a ?? "") && b === "assignments" && p.length === 5 && m === "POST") {
    const x = await body<{ userId?: string; on?: boolean }>();
    return out(await org.assignSite(userId, a!, String(x?.userId ?? ""), x?.on !== false));
  }
  if (section === "versions" && ID.version.test(a ?? "")) {
    if ((b === "content" || b === "export") && p.length === 5 && m === "GET") {
      const r = await org.readVersion(userId, a!, b === "export" ? "export" : "view");
      if (!r.ok) return out(r);
      const obj = await env.MIRA_FILES.get(r.key);
      if (!obj || obj.size !== r.size) return json({ error: "content unavailable" }, 410);
      const name = b === "export" ? `DRAFT - ${r.name}` : r.name;
      return new Response(obj.body, { headers: { ...H, "content-type": TYPES[r.name.split(".").pop()!.toLowerCase()] ?? "application/octet-stream",
        "content-length": String(r.size), "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "x-mira-sha256": r.sha256,
        ...(r.kind === "draft" ? { "x-mira-status": DRAFT_NOTICE } : {}) } });
    }
    if (b === "meta" && p.length === 5 && m === "GET") {
      const r = await org.readVersion(userId, a!, "view");
      if (!r.ok) return out(r);
      const reviews = await org.reviewsOf(userId, a!);
      return json({ name: r.name, size: r.size, sha256: r.sha256, kind: r.kind, meta: r.metaJson ? JSON.parse(r.metaJson) as unknown : null, reviews: reviews.ok ? reviews.reviews : [], notice: r.kind === "draft" ? DRAFT_NOTICE : null });
    }
    if (b === "review" && p.length === 5 && m === "POST") {
      const x = await body<{ note?: string }>();
      return out(await org.reviewDraft(userId, a!, String(x?.note ?? "")));
    }
  }
  if (section === "documents" && ID.doc.test(a ?? "") && b === "share" && p.length === 5 && m === "POST") return out(await org.shareDraft(userId, a!));
  if (section === "conversations" && ID.conversation.test(a ?? "")) return conversation(req, env, url, org, userId, a!, b, c2, p.length);
  return json({ error: "not found" }, 404);
}

async function upload(req: Request, env: Env, url: URL, org: DurableObjectStub<import("./organization").OrganizationStore>, orgId: string, userId: string, projectId: string) {
  const q = url.searchParams;
  const name = q.get("name") ?? "";
  if (!FILE_NAME.test(name) || name.startsWith("-") || name.startsWith(".")) return json({ error: "a file name with a supported extension is required" }, 400);
  const scope = q.get("scope") === "site" ? "site" : "project";
  const meta: DocumentMeta = { title: (q.get("title") || name).slice(0, 200), kind: q.get("kind") === "template" ? "template" : "source", scope,
    siteId: scope === "site" ? q.get("siteId") : null, blinded: q.get("blinded") === "true" };
  const len = Number(req.headers.get("content-length") ?? "0");
  if (!req.body || !Number.isSafeInteger(len) || len <= 0 || len > MAX_UPLOAD) return json({ error: "content-length required and at most 50 MiB" }, 400);
  const allowed = await org.canRegister(userId, projectId, meta);
  if (!allowed.ok) return out(allowed);
  const documentId = `d-${crypto.randomUUID()}`, versionId = `v-${crypto.randomUUID()}`;
  const key = `org/${orgId}/d/${documentId}/${versionId}/${name}`;
  const [forHash, forStore] = req.body.tee();
  const digest = new (crypto as typeof crypto & { DigestStream: typeof DigestStream }).DigestStream("SHA-256");
  const hashing = forHash.pipeTo(digest);
  await env.MIRA_FILES.put(key, forStore.pipeThrough(new FixedLengthStream(len)));
  await hashing;
  const sha256 = [...new Uint8Array(await digest.digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const stored = await env.MIRA_FILES.head(key);
  if (!stored || stored.size !== len) { await env.MIRA_FILES.delete(key); return json({ error: "upload incomplete" }, 400); }
  const r = await org.registerDocument(userId, projectId, documentId, versionId, meta, { name, sha256, size: len, key });
  if (!r.ok) { await env.MIRA_FILES.delete(key); return out(r); }
  return json({ documentId, versionId, name, sha256, size: len }, 201);
}

/** The case engine, reached only through its internal product-case path, after the organization store has authorized the operation. */
function engine(env: Env, url: URL, caseId: string, method: string, path: string, payload?: unknown) {
  const target = new URL(`/api/studio/cases/${caseId}${path}`, url.origin);
  return handleStudio(new Request(target, { method, headers: { "content-type": "application/json" }, body: payload === undefined ? undefined : JSON.stringify(payload) }),
    env, target, { productCase: caseId });
}

async function conversation(req: Request, env: Env, url: URL, org: DurableObjectStub<import("./organization").OrganizationStore>, userId: string,
  conversationId: string, sub: string | undefined, subId: string | undefined, length: number): Promise<Response> {
  const m = req.method;
  if (m === "DELETE" && length === 4) return out(await org.deleteConversation(userId, conversationId));
  const startsExecution = m === "POST" && sub === "production";
  const access = await org.conversationAccess(userId, conversationId, startsExecution ? "execution.approve" : "assistant.use");
  if (!access.ok) return out(access);
  const { caseId, projectId } = access.conversation;

  if (m === "POST" && sub === "ask" && length === 5) {
    const x = (await req.json().catch(() => null)) as { text?: string; key?: string } | null;
    const res = await engine(env, url, caseId, "POST", "/ask", { text: String(x?.text ?? ""), key: String(x?.key ?? crypto.randomUUID()).slice(0, 80),
      task: "workspace", designated: access.sources.map((s) => s.name) });
    await org.touchConversation(conversationId);
    return res;
  }
  if (m === "GET" && sub === "ask-status" && length === 5) {
    const key = url.searchParams.get("key") ?? "";
    return engine(env, url, caseId, "GET", `/ask/request-status?key=${encodeURIComponent(key)}`);
  }
  if (startsExecution && subId && ID.proposal.test(subId) && length === 6) {
    // Execution approval is the user's own explicit act on one exact proposal (id and digest), checked against current access just above;
    // a Think turn can never supply it. Paid confirmation, when the deployment is paid, is the user's separate explicit confirmation.
    const x = (await req.json().catch(() => null)) as { sha256?: string; reviewed?: boolean; confirmPaid?: boolean } | null;
    const res = await engine(env, url, caseId, "POST", `/document-production/${subId}`, { sha256: x?.sha256, reviewed: x?.reviewed === true, confirmPaid: x?.confirmPaid === true });
    await org.record(userId, "execution.approve", projectId, conversationId, { proposalId: subId, proposalSha256: x?.sha256 ?? null, status: res.status });
    return res;
  }
  if (m === "GET" && length === 4) {
    const ledger = env.CaseLedger.getByName(caseId);
    const [historyRes, proposalsRes] = await Promise.all([engine(env, url, caseId, "GET", "/ask/history"), engine(env, url, caseId, "GET", "/document-production")]);
    const history = historyRes.ok ? (await historyRes.json() as { turns: unknown[] }).turns : [];
    const proposals = proposalsRes.ok ? (await proposalsRes.json() as { proposals: (Record<string, unknown> & { sha256: string; productionRunId: string | null })[] }).proposals : [];
    const state = await ledger.view();
    const stored = await ledger.documentProposals();
    const drafts: Record<string, unknown> = {};
    for (const proposal of stored) {
      const id = proposalIdOf(proposal);
      const result = await productionResult(env, state, proposal);
      if (result.state !== "succeeded") { drafts[id] = { state: result.state, runId: "runId" in result ? result.runId : null }; continue; }
      const published = await publishDraft(env, org, userId, conversationId, access.sources.map((s) => s.versionId), proposal, result, state);
      drafts[id] = published;
    }
    await org.recordUsage(conversationId, state.runs.map((r) => ({ runId: r.runId, role: r.role, spentUsd: r.spentUsd, settled: r.settled, uncertain: !!r.uncertain })), workerVersion(env).id);
    const think = state.runs.filter((r) => r.role === "think"), writer = state.runs.filter((r) => r.role === "writer");
    const sum = (rs: typeof state.runs) => rs.reduce((n, r) => n + (r.spentUsd ?? 0), 0);
    return json({ conversation: access.conversation, sources: access.sources, turns: history, proposals: proposals.map((pr) => ({ ...pr, draft: drafts[proposalIdOf(pr as never)] ?? null })),
      usage: { think: { runs: think.length, usd: sum(think) }, writer: { runs: writer.length, usd: sum(writer) } }, notice: DRAFT_NOTICE });
  }
  return json({ error: "not found" }, 404);
}

type Succeeded = Extract<Awaited<ReturnType<typeof productionResult>>, { state: "succeeded" }>;
/** Publishes a succeeded Writer output once, as the conversation owner's personal draft, derived from the conversation's sources. */
async function publishDraft(env: Env, org: DurableObjectStub<import("./organization").OrganizationStore>, userId: string, conversationId: string, sources: string[],
  proposal: Awaited<ReturnType<ReturnType<Env["CaseLedger"]["getByName"]>["documentProposals"]>>[number], result: Succeeded, state: Awaited<ReturnType<ReturnType<Env["CaseLedger"]["getByName"]>["view"]>>) {
  const existing = await org.draftForRun(userId, result.runId);
  if (existing) return { state: "draft", ...existing };
  const obj = await env.MIRA_FILES.get(result.outputKey);
  if (!obj || obj.size !== result.file.size) return { state: "unavailable", runId: result.runId };
  const bytes = new Uint8Array(await obj.arrayBuffer());
  const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((x) => x.toString(16).padStart(2, "0")).join("");
  if (sha !== result.file.sha256) return { state: "unavailable", runId: result.runId };
  const info = await org.info();
  if (!info) return { state: "unavailable", runId: result.runId };
  const documentId = `d-${crypto.randomUUID()}`, versionId = `v-${crypto.randomUUID()}`;
  const key = `org/${info.id}/d/${documentId}/${versionId}/${result.file.name}`;
  const text = result.file.name.toLowerCase().endsWith(".docx") ? await docxParts(bytes) : null;
  const assessment = assessRequiredContent(proposal.requiredContent ?? [], result.requiredContentReport, text);
  const run = state.runs.find((r) => r.runId === result.runId);
  const meta = { status: "draft_for_review", notice: DRAFT_NOTICE, runId: result.runId, proposalId: proposalIdOf(proposal), proposalSha256: proposal.sha256,
    binding: proposal.binding ?? null, writerInstructions: run?.writerInstructions ?? null, simulated: result.simulated, writerNotes: result.findings, assessment,
    humanReview: "recorded separately (reviews); the ledger and the document check are not a review" };
  await env.MIRA_FILES.put(key, bytes, { customMetadata: { sha256: sha } });
  const r = await org.publishDraft(userId, conversationId, { runId: result.runId, documentId, versionId, title: `Draft: ${result.file.name}`, name: result.file.name,
    sha256: sha, size: bytes.byteLength, key, derivedFrom: sources, meta });
  if (!r.ok) { await env.MIRA_FILES.delete(key); return { state: "unavailable", runId: result.runId, reason: r.error }; }
  if (r.existing) await env.MIRA_FILES.delete(key);
  return { state: "draft", documentId: r.documentId, versionId: r.versionId };
}
