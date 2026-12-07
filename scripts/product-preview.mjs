// Local browser preview of the Product application (slice 2 development). The REAL Worker entry (src/index.ts), Product API, Organization
// and Directory stores and case engine run under Node with the existing shim, exactly as in test-product.mjs: node:sqlite for Durable
// Object SQL, a Map for R2, a local RS256 key standing in for Cloudflare Access. Think and the Writer are stubbed (product-echo: no model,
// nothing leaves the process). Data lives in memory and is lost on exit. Synthetic data only; listens on 127.0.0.1 only.
//   node --import ./scripts/shim/register.mjs scripts/product-preview.mjs [--port 8788]
// Then open http://127.0.0.1:8788/preview to pick a synthetic user, which opens /app signed in as that user.
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { DatabaseSync } from "node:sqlite";
import { createHash, generateKeyPairSync, createSign, randomBytes } from "node:crypto";
import { syntheticDocx } from "./lib/synthetic-docx.mjs";

const port = Number(process.argv[process.argv.indexOf("--port") + 1]) || 8788;

// ---- Workers runtime stand-ins (as in test-product.mjs) --------------------------------------------------------------------------------
globalThis.FixedLengthStream ??= class extends TransformStream { constructor() { super(); } };
if (!crypto.DigestStream) {
  crypto.DigestStream = class extends WritableStream {
    constructor() { const h = createHash("sha256"); let done; const p = new Promise((r) => { done = r; });
      super({ write(chunk) { h.update(chunk); }, close() { done(new Uint8Array(h.digest()).buffer); } }); this.digest = p; }
  };
}
function sqlStorage() {
  const db = new DatabaseSync(":memory:");
  let depth = 0;
  const sql = { exec(q, ...args) { const st = db.prepare(q); const rows = st.columns().length ? st.all(...args).map((r) => ({ ...r })) : (st.run(...args), []); return { toArray: () => rows }; } };
  return { sql, transactionSync(fn) { const sp = `sp${depth++}`; db.exec(`SAVEPOINT ${sp}`); try { const r = fn(); db.exec(`RELEASE ${sp}`); return r; } catch (e) { db.exec(`ROLLBACK TO ${sp}`); db.exec(`RELEASE ${sp}`); throw e; } finally { depth--; } } };
}
function kvStorage() {
  const m = new Map();
  const s = { get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async (k) => m.delete(k),
    deleteAll: async () => m.clear(), list: async () => new Map(m) };
  s.transaction = async (fn) => fn(s);
  return s;
}
const R2 = new Map();
const bytesOf = async (v) => v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : typeof v === "string" ? new TextEncoder().encode(v) : new Uint8Array(await new Response(v).arrayBuffer());
const MIRA_FILES = {
  async put(key, v, opts) { const b = await bytesOf(v); R2.set(key, { b, meta: opts?.customMetadata ?? {} }); },
  async get(key) { const o = R2.get(key); return o ? { size: o.b.byteLength, body: new Blob([o.b]).stream(), arrayBuffer: async () => o.b.slice().buffer, text: async () => new TextDecoder().decode(o.b), customMetadata: o.meta } : null; },
  async head(key) { const o = R2.get(key); return o ? { size: o.b.byteLength, customMetadata: o.meta } : null; },
  async delete(keys) { for (const k of [keys].flat()) R2.delete(k); },
  async list({ prefix }) { return { objects: [...R2.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; }
};

// ---- a local Access team: a real RS256 key; the Worker fetches its JWKS through the (stubbed) network --------------------------------
const TEAM = "mira-preview.cloudflareaccess.com", AUD = "b".repeat(64);
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "preview", alg: "RS256", use: "sig" };
const b64u = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const tokenFor = (email) => {
  const t = Math.floor(Date.now() / 1000), head = b64u({ alg: "RS256", kid: "preview", typ: "JWT" });
  const body = b64u({ iss: `https://${TEAM}`, aud: [AUD], sub: `preview-${email}`, email, exp: t + 3600, iat: t });
  return `${head}.${body}.${createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey).toString("base64url")}`;
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => String(url) === `https://${TEAM}/cdn-cgi/access/certs` ? Response.json({ keys: [jwk] }) : realFetch(url, init);

// ---- the Worker (product-echo: Think off, Writer refused) ---------------------------------------------------------------------------
const worker = (await import("../src/index.ts")).default;
const { CaseLedger } = await import("../src/studio/case.ts");
const { Directory } = await import("../src/product/directory.ts");
const { OrganizationStore } = await import("../src/product/organization.ts");
const ADMIN = randomBytes(16).toString("hex");
const instances = (Cls, storage) => { const m = new Map(); return { getByName: (n) => m.get(n) ?? (m.set(n, new Cls({ storage: storage(), id: { name: n } }, env)), m.get(n)) }; };
// ADR-70: the preview cannot run Think. A seeded conversation shows what discovery leaves behind (versions Mira connected through the REAL
// store and case paths) with one SIMULATED turn record, labelled as simulated in its reply; no model chose anything.
const simulatedTurns = new Map();
const env = {
  MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "false", MIRA_EXECUTION_POLICY: "legacy", MIRA_SEED_SETUP: "false",
  MIRA_MODEL: "claude-sonnet-5-5", MIRA_JUDGE_ENABLED: "true", MIRA_BUDGET_RUN_USD: "1.00", MIRA_BUDGET_TASK_USD: "2.00", MIRA_BUDGET_MIN_START_USD: "0.25",
  MIRA_API_TOKEN: ADMIN, MIRA_STUDIO_TOKEN: randomBytes(16).toString("hex"), MIRA_ACCESS_TEAM_DOMAIN: TEAM, MIRA_ACCESS_AUD: AUD, MIRA_FILES,
  ProjectAgent: { getByName: (name) => ({
    ask: async () => ({ accepted: false, reason: "The assistant is not available in the local preview (product-echo)." }),
    workspaceHistory: async () => simulatedTurns.get(name) ?? [], workspaceRequest: async () => null, approvals: async () => [], requests: async () => [],
    proposalEvidenceScope: async () => ({ scope: {}, templateOnly: false }) }) },
  DocumentAgent: { getByName: () => ({ status: async () => null, abort: async () => false, userAbort: async () => ({ aborted: false, state: "unknown" }),
    writerImage: async () => null, withdrawDispatch: async () => ({ state: "withdrawn" }), startStudio: async () => ({ status: "refused", error: "no Writer in the local preview" }) }) }
};
env.CaseLedger = instances(CaseLedger, kvStorage);
env.MiraDirectory = instances(Directory, sqlStorage);
env.MiraOrganization = instances(OrganizationStore, sqlStorage);

// ---- synthetic seed: one organization, a project with two sites, a few project documents and Company Knowledge ------------------------
const USERS = { "owner@preview.test": "Owner", "admin@preview.test": "Admin (manages Company Knowledge)", "pm@preview.test": "PM", "cra@preview.test": "CRA (site 01)", "reviewer@preview.test": "Reviewer/QA (decides formal reviews)",
  "invited@preview.test": "Invited, not yet a member (welcome gate with invitations)", "new@preview.test": "No invitation (welcome gate, empty)" };
const local = async (method, path, { as, body, raw, bearer } = {}) => {
  const headers = { ...(as ? { "cf-access-jwt-assertion": tokenFor(as) } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(path.startsWith("/api/app/") && method !== "GET" ? { "x-mira-app": "1" } : {}) };
  let payload;
  if (raw !== undefined) { payload = raw; headers["content-length"] = String(raw.byteLength); } else if (body !== undefined) { payload = JSON.stringify(body); headers["content-type"] = "application/json"; }
  const res = await worker.fetch(new Request("http://preview.local" + path, { method, headers, body: payload }), env);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${JSON.stringify(data)}`);
  return data;
};
const text = (s) => new TextEncoder().encode(s);
async function seed() {
  const inst = await local("POST", "/api/admin/product/institutions", { bearer: ADMIN, body: { name: "Synthetic University Hospital", country: "KR" } });
  const inst2 = await local("POST", "/api/admin/product/institutions", { bearer: ADMIN, body: { name: "Synthetic Medical Center", country: "KR" } });
  const { orgId } = await local("POST", "/api/admin/product/orgs", { bearer: ADMIN, body: { name: "Synthetic CRO (preview)", ownerEmail: "owner@preview.test" } });
  const app = (p) => `/api/app/${p}`, org = (p) => app(`orgs/${orgId}/${p}`);
  const accept = async (email) => { const me = await local("GET", app("me"), { as: email }); await local("POST", app(`invitations/${orgId}/${me.invitations[0].invitationId}/accept`), { as: email }); };
  await accept("owner@preview.test");
  const ids = {};
  for (const [email, role] of [["admin@preview.test", "admin"], ["pm@preview.test", "member"], ["cra@preview.test", "member"], ["reviewer@preview.test", "member"]]) {
    await local("POST", org("members"), { as: "owner@preview.test", body: { email, orgRole: role } });
    await accept(email);
    ids[email] = (await local("GET", app("me"), { as: email })).user.id;
  }
  // The welcome gate: invited@ holds two open invitations (owner of a second organization, member of this one); new@ holds none.
  await local("POST", "/api/admin/product/orgs", { bearer: ADMIN, body: { name: "Second CRO (preview)", ownerEmail: "invited@preview.test" } });
  await local("POST", org("members"), { as: "owner@preview.test", body: { email: "invited@preview.test", orgRole: "member" } });
  const { projectId } = await local("POST", org("projects"), { as: "owner@preview.test", body: { name: "SYN-101 Phase II (synthetic)", protocol: "SYN-101-02", pmUserId: ids["pm@preview.test"] } });
  for (const [email, role] of [["cra@preview.test", "cra"], ["reviewer@preview.test", "reviewer"]]) await local("POST", org(`projects/${projectId}/members`), { as: "pm@preview.test", body: { userId: ids[email], role } });
  const s1 = await local("POST", org(`projects/${projectId}/sites`), { as: "pm@preview.test", body: { institutionId: inst.institutionId ?? inst.id, siteNumber: "01" } });
  await local("POST", org(`projects/${projectId}/sites`), { as: "pm@preview.test", body: { institutionId: inst2.institutionId ?? inst2.id, siteNumber: "02" } });
  await local("POST", org(`sites/${s1.siteId ?? s1.id}/assignments`), { as: "pm@preview.test", body: { userId: ids["cra@preview.test"], on: true } });
  const put = (path, name, bytes, q, as) => local("PUT", org(`${path}?${new URLSearchParams({ name, ...q })}`), { as, raw: bytes });
  await put(`projects/${projectId}/documents`, "monitoring-plan.md", text("SYN-101 Monitoring Plan (synthetic). On-site visits every 8 weeks. Follow-up letter after each visit."), { title: "Monitoring Plan v1.0" }, "pm@preview.test");
  await put(`projects/${projectId}/documents`, "visit-2-notes.md", text("Site 01, visit 2 on 2026-11-02 (synthetic). ICF reviewed 01-001 to 01-004; SDV visits 1-3 for 01-001 and 01-002; ISF and IP reviewed (kits 1001-1012 reconciled). Open actions: (1) delegation log signature for sub-investigator, owner: site coordinator, due 2026-11-20; (2) temperature log gap 2026-10-14, owner: pharmacist, due date to agree with the pharmacist; (3) 01-002 visit 3 conmed paracetamol missing in eCRF, owner: site coordinator, due 2026-11-16. Closed: sub-investigator CV filed."),
    { title: "Visit 2 notes (site 01)", scope: "site", siteId: s1.siteId ?? s1.id }, "cra@preview.test");
  await put("knowledge", "sop-mon-01-follow-up.md", text("SOP-MON-01 Monitoring follow-up (synthetic).\n1. Send the follow-up letter within 7 working days of the visit.\n2. List every open action item with an owner and a due date.\n3. File the letter in the investigator site file."),
    { kind: "sop", title: "SOP-MON-01 Monitoring follow-up", applicability: "all on-site and remote monitoring visits", effectiveFrom: "2026-12-01" }, "admin@preview.test");
  await put("knowledge", "wf-action-items-checklist.md", text("Working file (synthetic): action item checklist. Each item: finding, reference, owner, due date, status."),
    { kind: "working_file", title: "Action item checklist", applicability: "follow-up letters and visit reports" }, "admin@preview.test");
  // A shared draft with an open formal review request, so the review workflow can be tried without a Writer run. The draft is published
  // through the store's own publication path from a CRA conversation, exactly as a finished Writer run would be (bytes written to its key).
  const craId = ids["cra@preview.test"];
  const store = env.MiraOrganization.getByName(orgId);
  const docs = (await local("GET", org(`projects/${projectId}/documents`), { as: "cra@preview.test" })).documents;
  const notes = docs.find((d) => d.title.startsWith("Visit 2 notes")).version.id;
  const { conversationId } = await local("POST", org(`projects/${projectId}/conversations`), { as: "cra@preview.test", body: { title: "Visit 2 follow-up letter", versionIds: [notes] } });
  const access = await store.conversationAccess(craId, conversationId);
  const bytes = followUpLetter();
  const documentId = `d-${crypto.randomUUID()}`, versionId = `v-${crypto.randomUUID()}`, name = "follow-up-letter-site01-visit2.docx";
  const key = `org/${orgId}/d/${documentId}/${versionId}/${name}`;
  await MIRA_FILES.put(key, bytes);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const pub = await store.publishDraft(craId, conversationId, { runId: `preview-${crypto.randomUUID()}`, documentId, versionId, title: "Follow-up letter, site 01 visit 2", name, sha256, size: bytes.byteLength, key,
    derivedFrom: [notes], execGen: access.execGen, meta: { simulated: true, assessment: { items: [], limitations: ["Seeded for the local preview: no Writer ran and no required-content check was made."] } } });
  if (!pub.ok) throw new Error("preview draft: " + pub.error);
  await local("POST", org(`documents/${documentId}/share`), { as: "cra@preview.test" });
  await local("POST", org(`versions/${versionId}/review-requests`), { as: "cra@preview.test", body: { scope: "Check the letter against SOP-MON-01 and the visit notes." } });
  await discoveryConversation(store, craId, projectId, org);
  return { orgId };
}

/**
 * ADR-70 preview: a conversation started WITHOUT selected documents. The discovery steps a real turn would take (catalog search, then opening
 * the visit notes, the follow-up SOP and the action item checklist) run through the real OrganizationStore and case ledger, so the UI shows
 * "Mira가 찾음" sources with their versions. The turn itself is a labelled simulation: Think is stubbed in the preview.
 */
async function discoveryConversation(store, craId, projectId, org) {
  const { conversationId } = await local("POST", org(`projects/${projectId}/conversations`), { as: "cra@preview.test", body: { title: "2차 방문 후속 서한 (문서 선택 없이 시작)", versionIds: [] } });
  const caseId = (await store.conversationAccess(craId, conversationId)).conversation.caseId;
  const catalog = (await store.discoverDocuments(craId, conversationId, {})).documents;
  const pick = (re) => catalog.find((d) => re.test(d.title)).versionId;
  const opened = [];
  for (const versionId of [pick(/^Visit 2 notes/), pick(/^SOP-MON-01/), pick(/^Action item checklist/)]) {
    const r = await store.attachSource(craId, conversationId, versionId);
    if (!r.ok) throw new Error("preview discovery: " + r.error);
    const s = r.source;
    await env.CaseLedger.getByName(caseId).addProductFile({ name: s.name, key: s.key, size: s.size, sha256: s.sha256, role: s.role, versionId: s.versionId, origin: "agent", knowledge: s.knowledge });
    opened.push(s.name);
  }
  simulatedTurns.set(caseId, [{ runId: "preview-simulated", createdAt: Date.now(), state: "answered", request: "2차 방문 후속 조치 서한을 준비해 주세요.",
    reply: "[로컬 미리보기 시뮬레이션: 모델이 실행되지 않았고, 아래 문서 선택은 미리 정해 둔 예시입니다.] 실제 대화에서는 Mira가 문서 목록을 검색하고, 방문 기록·SOP·체크리스트를 열어 읽은 뒤 서한 작성 브리프를 제안합니다.",
    activity: opened.map((detail) => ({ tool: "openDocument", ok: true, detail })), sources: opened.map((name, i) => ({ name, consulted: i < 2 })) }]);
}

/**
 * The seeded draft: a readable monitoring follow-up letter as a real DOCX, entirely synthetic (protocol, site, people and findings are
 * invented). It is a plausible first draft with ordinary review points left in it on purpose (one action item has no due date although
 * SOP-MON-01 requires one; a reply route is not stated), so a Reviewer/QA has something real to approve or send back.
 */
function followUpLetter() {
  return syntheticDocx([
    { title: "Monitoring Visit Follow-up Letter" },
    "SYNTHETIC DOCUMENT FOR THE LOCAL PREVIEW. Not a real study, site, person or finding.",
    { table: [["Item", "Detail"], ["Protocol", "SYN-101-02, A Phase II Study of SYN-101 (synthetic)"], ["Sponsor", "Synthetic Pharma Co. (synthetic)"],
      ["Site", "01, Synthetic University Hospital"], ["Principal Investigator", "Dr. Investigator A (synthetic)"],
      ["Visit", "Routine on-site monitoring visit 2, 2026-11-02"], ["Monitor", "CRA, Synthetic CRO (preview)"], ["Letter date", "2026-11-09"]] },
    "Dear Dr. Investigator A,",
    "Thank you and your study team for your time and support during the routine monitoring visit on 2 November 2026. This letter summarises the activities performed, the findings and the actions agreed with the site.",
    { h1: "1. Visit summary" },
    "Attendees: Dr. Investigator A (Principal Investigator), the site coordinator and the study pharmacist (part of the visit).",
    "Activities: informed consent review for subjects 01-001 to 01-004; source data verification of visit 1 to visit 3 for subjects 01-001 and 01-002; investigator site file review; investigational product accountability and storage review.",
    "Enrolment status: 4 subjects consented, 4 randomised, no screen failures since the previous visit.",
    { h1: "2. Findings and action items" },
    { table: [["No.", "Finding", "Reference", "Owner", "Due date", "Status"],
      ["1", "The delegation log has no signature from the sub-investigator for the tasks delegated on 2026-10-01.", "Investigator site file, delegation log", "Site coordinator", "2026-11-20", "Open"],
      ["2", "The pharmacy temperature log has no entry for 2026-10-14. Whether an excursion occurred has not been established.", "Pharmacy temperature log, October 2026", "Study pharmacist", "", "Open"],
      ["3", "Subject 01-002, visit 3: the concomitant medication page omits paracetamol recorded in the source notes.", "Source notes 2026-10-21; eCRF ConMed page", "Site coordinator", "2026-11-16", "Open"],
      ["4", "Previous action: updated CV of the sub-investigator filed.", "Investigator site file, section 2", "Site coordinator", "2026-10-15", "Closed"]] },
    { h1: "3. Investigational product" },
    "Accountability for kits 1001 to 1012 reconciled without discrepancy. Storage conditions to be confirmed once action item 2 is resolved.",
    { h1: "4. Next visit" },
    "The next routine on-site monitoring visit is tentatively planned for the week of 2026-12-28, in line with the 8-week interval in the Monitoring Plan.",
    "Please file this letter in the investigator site file. Do not hesitate to contact me if you have any questions.",
    "Kind regards,",
    "CRA, Synthetic CRO (preview)"
  ]);
}

// ---- HTTP: the Worker for /app and /api/app/*, plus a user picker at /preview --------------------------------------------------------
const seeded = await seed();
const picker = () => new Response(`<!doctype html><meta charset="utf-8"><title>Mira local preview</title>
<style>body{font:15px system-ui;margin:40px;max-width:640px}a{display:block;margin:8px 0}</style>
<h1>Mira local preview</h1><p>Synthetic data in memory; Think and the Writer are not available (product-echo). Choose who to sign in as:</p>
${Object.entries(USERS).map(([e, l]) => `<a href="/preview/as/${encodeURIComponent(e)}">${l} — ${e}</a>`).join("")}
<p>Organization ${seeded.orgId}</p>`, { headers: { "content-type": "text/html; charset=utf-8" } });

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (url.pathname === "/" || url.pathname === "/preview") return send(res, picker());
    const as = /^\/preview\/as\/(.+)$/.exec(url.pathname);
    if (as) {
      const email = decodeURIComponent(as[1]);
      if (!USERS[email]) return send(res, new Response("unknown preview user", { status: 404 }));
      return send(res, new Response(null, { status: 302, headers: { location: "/app", "set-cookie": `mira-preview=${encodeURIComponent(email)}; Path=/; HttpOnly; SameSite=Strict` } }));
    }
    const email = decodeURIComponent(/(?:^|;\s*)mira-preview=([^;]+)/.exec(req.headers.cookie ?? "")?.[1] ?? "");
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string" && k !== "host" && k !== "cookie") headers.set(k, v);
    if (USERS[email]) headers.set("cf-access-jwt-assertion", tokenFor(email));
    const body = req.method === "GET" || req.method === "HEAD" ? undefined : Readable.toWeb(req);
    send(res, await worker.fetch(new Request(url, { method: req.method, headers, body, duplex: "half" }), env));
  } catch (e) { send(res, new Response(String(e?.message ?? e), { status: 500 })); }
}).listen(port, "127.0.0.1", () => console.log(`Mira local preview: http://127.0.0.1:${port}/preview  (Ctrl+C to stop; data is in memory)`));

async function send(res, r) {
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(r.body ? Buffer.from(await r.arrayBuffer()) : undefined);
}
