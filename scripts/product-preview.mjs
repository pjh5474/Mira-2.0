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
import { evidenceRecord, migrateEvidenceColumns, recordEvidence, replyCitations } from "../src/agents/evidence-reference.ts";
import { docxParts } from "../src/product/docx-text.ts";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = Number(process.argv[process.argv.indexOf("--port") + 1]) || 8788;
// --fixtures (UI/UX preparation, opt-in): additionally seeds labelled SIMULATED states the default preview cannot show (proposals with their
// execution conditions, running / cancelled / blocked Writer runs, a draft with required-content warnings, a blinded project and a locked
// conversation). Without the flag the preview is unchanged (product-echo: legacy policy, Writer starts refused).
const FIXTURES = process.argv.includes("--fixtures");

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
  // Alarms as in a Durable Object: one pending alarm per object, fired later on the object that owns this storage (set by `instances`).
  let alarmAt = null, timer = null;
  const storage = { sql, owner: null, async getAlarm() { return alarmAt; }, async deleteAlarm() { alarmAt = null; clearTimeout(timer); },
    async setAlarm(t) { alarmAt = Number(t); clearTimeout(timer); timer = setTimeout(() => { alarmAt = null; storage.owner?.alarm?.().catch((e) => console.error("alarm:", e.message)); }, Math.max(0, alarmAt - Date.now())); timer.unref?.(); },
    transactionSync(fn) { const sp = `sp${depth++}`; db.exec(`SAVEPOINT ${sp}`); try { const r = fn(); db.exec(`RELEASE ${sp}`); return r; } catch (e) { db.exec(`ROLLBACK TO ${sp}`); db.exec(`RELEASE ${sp}`); throw e; } finally { depth--; } } };
  return storage;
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
const instances = (Cls, storage) => { const m = new Map(); return { getByName: (n) => { if (!m.has(n)) { const st = storage(); const o = new Cls({ storage: st, id: { name: n } }, env); st.owner = o; m.set(n, o); } return m.get(n); } }; };
// ADR-70: the preview cannot run Think. A seeded conversation shows what discovery leaves behind (versions Mira connected through the REAL
// store and case paths) with one SIMULATED turn record, labelled as simulated in its reply; no model chose anything.
const simulatedTurns = new Map();
// G3/G4 (--fixtures): per case, the think_reader evidence rows of a simulated conversation, recorded and resolved by the REAL
// evidence-reference module; and the stand-in for the one-shot excerpt reader (see citationConversation).
const evidenceDbs = new Map();
const evidenceReader = { read: null };
// --fixtures: an in-process Writer stand-in (the same record-map stub as scripts/test-product.mjs). It never runs anything: a start is only
// recorded, and the fixture code below sets each run's record to the state it illustrates. Nothing leaves the process.
const writer = { started: [], records: new Map() };
const fixtureWriter = (id) => ({
  status: async () => writer.records.get(id) ?? null, abort: async () => true, writerImage: async () => null,
  userAbort: async () => { const r = writer.records.get(id); if (!r || r.status !== "running") return { aborted: false, state: r ? `not cancellable while ${r.status}` : "unknown" };
    r.status = "aborting"; return { aborted: true, state: "running" }; },
  withdrawDispatch: async () => ({ state: writer.records.has(id) ? "active" : "withdrawn" }),
  startStudio: async (runId, req, opts) => { writer.started.push({ runId, req, opts }); return { status: "staging" }; } });
const env = {
  // --fixtures only: "per-role" lets the REAL start route compute execution conditions for a SIMULATED Writer (runtime stays echo, paid
  // execution stays off, Think stays off). The default preview keeps product-echo's "legacy" policy, which refuses every Writer start.
  MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "false", MIRA_EXECUTION_POLICY: FIXTURES ? "per-role" : "legacy", MIRA_SEED_SETUP: "false",
  MIRA_MODEL: "claude-sonnet-5-5", MIRA_JUDGE_ENABLED: "true", MIRA_BUDGET_RUN_USD: "1.00", MIRA_BUDGET_TASK_USD: "2.00", MIRA_BUDGET_MIN_START_USD: "0.25",
  MIRA_API_TOKEN: ADMIN, MIRA_STUDIO_TOKEN: randomBytes(16).toString("hex"), MIRA_ACCESS_TEAM_DOMAIN: TEAM, MIRA_ACCESS_AUD: AUD, MIRA_FILES,
  // --test-indicator: the company-test configuration's TEST indicator (MIRA_ENV_INDICATOR), for the browser check; off by default.
  ...(process.argv.includes("--test-indicator") ? { MIRA_ENV_INDICATOR: "TEST" } : {}),
  ProjectAgent: { getByName: (name) => ({
    ask: async () => ({ accepted: false, reason: "The assistant is not available in the local preview (product-echo)." }),
    workspaceHistory: async () => simulatedTurns.get(name) ?? [], workspaceRequest: async () => null, approvals: async () => [], requests: async () => [],
    proposalEvidenceScope: async () => ({ scope: {}, templateOnly: false }),
    evidence: async (ref) => evidenceDbs.has(name) ? evidenceRecord(evidenceDbs.get(name), ref) : null }) },
  DocumentAgent: { getByName: (id) => id.startsWith("evidence-") && evidenceReader.read ? { readEvidenceExcerpt: evidenceReader.read } : FIXTURES ? fixtureWriter(id) : ({ status: async () => null, abort: async () => false, userAbort: async () => ({ aborted: false, state: "unknown" }),
    writerImage: async () => null, withdrawDispatch: async () => ({ state: "withdrawn" }), startStudio: async () => ({ status: "refused", error: "no Writer in the local preview" }) }) }
};
// The Static Assets binding, as the Worker sees it: the Vite build in frontend/dist (npm run app:build), exact paths only (html_handling
// "none"). The Worker's own serveProduct decides routing and headers, exactly as deployed. No build: /app is not served.
const DIST = new URL("../frontend/dist", import.meta.url);
env.ASSETS = { fetch: async (req) => {
  const p = decodeURIComponent(new URL(req.url).pathname);
  if (p.includes("..")) return new Response(null, { status: 404 });
  try { return new Response(await readFile(new URL("." + p, DIST + "/"))); } catch { return new Response(null, { status: 404 }); }
} };
env.CaseLedger = instances(CaseLedger, kvStorage);
env.MiraDirectory = instances(Directory, sqlStorage);
env.MiraOrganization = instances(OrganizationStore, sqlStorage);

// ---- synthetic seed: one organization, a project with two sites, a few project documents and Company Knowledge ------------------------
const USERS = { "owner@preview.test": "Owner", "admin@preview.test": "Admin (manages Company Knowledge)", "pm@preview.test": "PM", "cra@preview.test": "CRA (site 01)", "reviewer@preview.test": "Reviewer/QA (decides formal reviews)",
  "invited@preview.test": "Invited, not yet a member (welcome gate with invitations)", "new@preview.test": "No invitation (welcome gate, empty)",
  // --fixtures only (SD-V01, the generated blinded-draft check); without fixtures they are not members and see the welcome gate.
  "qa@preview.test": "Reviewer/QA, unblinded in SYN-202 (fixtures)", "cra2@preview.test": "CRA, SYN-202 site 02 only (fixtures)",
  "cra3@preview.test": "CRA, SYN-101 site 02 (fixtures: operational journeys)" };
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
  if (FIXTURES) await citationConversation(store, craId, projectId, org, put, orgId);
  if (FIXTURES) await seedFixtures({ org, ids, store, projectId, notes, inst1: inst.institutionId ?? inst.id, inst2: inst2.institutionId ?? inst2.id });
  if (FIXTURES) await seedOperations({ org, ids, store, projectId });
  return { orgId };
}

/**
 * --fixtures: operational project data for CRA/PM journey walkthroughs in SYN-101 (an ordinary, unrestricted project): a site 02 CRA (cra3@),
 * an approved Contact Log with an issue and two actions (one overdue, owner-linked to the CRA), a completed MV with report deadlines and an
 * upcoming SIV, monitoring rules, project/site/personal notes, and Q&A threads (waiting on the PM, confirmed, published). Every item goes
 * through the REAL store and Product routes; the Contact Log stands in for an approved Mira proposal (no model ran).
 */
async function seedOperations({ org, ids, store, projectId }) {
  const cra = "cra@preview.test", pm = "pm@preview.test", cra2 = "cra3@preview.test";
  await local("POST", org("members"), { as: "owner@preview.test", body: { email: cra2, orgRole: "member" } });
  const inv = (await local("GET", "/api/app/me", { as: cra2 })).invitations.find((i) => i.orgName.startsWith("Synthetic CRO"));
  await local("POST", `/api/app/invitations/${inv.orgId}/${inv.invitationId}/accept`, { as: cra2 });
  ids[cra2] = (await local("GET", "/api/app/me", { as: cra2 })).user.id;
  const project = await local("GET", org(`projects/${projectId}`), { as: pm });
  const [site1, site2] = [...project.sites].sort((a, b) => String(a.siteNumber ?? a.site_number).localeCompare(String(b.siteNumber ?? b.site_number))).map((x) => x.id ?? x.siteId);
  await local("POST", org(`projects/${projectId}/members`), { as: pm, body: { userId: ids[cra2], role: "cra" } });
  await local("POST", org(`sites/${site2}/assignments`), { as: pm, body: { userId: ids[cra2], on: true } });
  // A call note at site 01 and the approved records Mira would have proposed from it.
  const callNote = "Call 2026-12-01 with site 01 CRC (synthetic).\nCRC reported the Visit 5 blood draw for 01-004 was 2 days out of window.\nAgreed: CRC drafts the deviation report by 2026-12-08.\nPharmacy temperature log missing 3 days; cause unknown.\nAgreed: CRA re-checks the delegation log at the SIV on 2026-12-18.";
  const reg = await local("PUT", org(`projects/${projectId}/documents?${new URLSearchParams({ name: "call-site01-1201.txt", title: "Call note, site 01, 2026-12-01", scope: "site", siteId: site1 })}`), { as: cra, raw: text(callNote) });
  const conv = (await local("POST", org(`projects/${projectId}/conversations`), { as: cra, body: { title: "Site 01 call, 2026-12-01", versionIds: [reg.versionId] } })).conversationId;
  const lines = callNote.split("\n");
  const ln = (n) => ({ reference: `ev-000${n}`, versionId: reg.versionId, sha256: reg.sha256, documentName: "call-site01-1201.txt", location: `line ${n}`, selection: { source: "source-01.txt", lines: String(n) },
    textSha256: createHash("sha256").update(lines[n - 1]).digest("hex"), reader: "mira-text-lines-v1" });
  const ok = (r, what) => { if (!r.ok) throw new Error(`preview operations (${what}): ${r.error}`); return r; };
  const log = ok(await store.proposeRecord(ids[cra], conv, { kind: "contact_log", runId: "preview", evidence: [ln(2), ln(3), ln(4), ln(5)], content: { method: "phone", contactDate: "2026-12-01", subject: "Out-of-window draw and pharmacy log",
    sites: ["site 01"], participants: [{ name: "CRC", role: "CRC", organization: "Site 01" }],
    items: [{ type: "reported", text: "Visit 5 draw for 01-004 was 2 days out of window.", evidence: ["ev-0002"], reportedBy: "CRC" },
      { type: "action", text: "Draft the deviation report.", evidence: ["ev-0003"], assignment: "assigned", owner: "CRC", due: "2026-12-08" },
      { type: "unresolved", text: "Cause of the missing temperature log.", evidence: ["ev-0004"] },
      { type: "action", text: "Re-check the delegation log at the SIV.", evidence: ["ev-0005"], assignment: "assigned", owner: "CRA", due: "2026-12-18" }] } }), "contact log");
  ok(await store.decideRecord(ids[cra], log.recordId, { action: "approve" }), "approve log");
  const issue = ok(await store.proposeRecord(ids[cra], conv, { kind: "issue", runId: "preview", evidence: [ln(2)], content: { title: "Visit 5 draw out of window (01-004)", category: "deviation", description: "Possible protocol deviation at site 01.",
    state: "open", subjects: ["01-004"], occurredDate: null, identifiedDate: "2026-12-01", sites: ["site 01"], facts: [{ type: "reported", text: "Visit 5 draw was 2 days out of window.", evidence: ["ev-0002"], reportedBy: "CRC" }] } }), "issue");
  ok(await store.decideRecord(ids[cra], issue.recordId, { action: "approve" }), "approve issue");
  const action = (title, due, owner, ev, item, extra = {}) => store.proposeRecord(ids[cra], conv, { kind: "action", runId: "preview", evidence: [ln(ev)], content: { title, description: title, assignment: "assigned", owner, due, dueDate: due, state: "open",
    issue: extra.issue ?? null, sites: ["site 01"], facts: [{ type: "reported", text: lines[ev - 1], evidence: [`ev-000${ev}`] }], tracks: [{ record: log.recordId, item }] } });
  const a1 = ok(await action("Draft the deviation report (01-004)", "2026-12-08", "CRC", 3, 1, { issue: issue.recordId }), "action 1");
  ok(await store.decideRecord(ids[cra], a1.recordId, { action: "approve" }), "approve action 1");
  const a2 = ok(await action("Re-check the delegation log at the SIV", "2026-12-18", "CRA", 5, 3), "action 2");
  ok(await store.decideRecord(ids[cra], a2.recordId, { action: "approve", owner: { member: ids[cra], external: false } }), "approve action 2");
  // Visits: a completed MV at site 01 (report deadlines) and an upcoming SIV at site 02.
  const visit = async (as, title, visitType, site, plannedDate, actualDate, evIdx) => {
    const r = ok(await store.proposeRecord(ids[as], conv, { kind: "milestone", runId: "preview", evidence: [ln(evIdx)], content: { title, category: "site_visit", level: "site", visitType, plannedDate, actualDate,
      state: actualDate ? "done" : "planned", sites: [site], facts: [{ type: "reported", text: lines[evIdx - 1], evidence: [`ev-000${evIdx}`] }], ...(actualDate ? { stateEvidence: [`ev-000${evIdx}`] } : {}) } }), title);
    ok(await store.decideRecord(ids[as], r.recordId, { action: "approve" }), "approve " + title);
  };
  await visit(cra, "MV3 site 01", "MV", "site 01", "2026-12-01", "2026-12-01", 1);
  await visit(cra, "SIV site 01 follow-up", "SIV", "site 01", "2026-12-18", null, 5);
  await local("POST", org(`projects/${projectId}/monitoring/rules`), { as: pm, body: { basis: "working", reportDraftDays: 10, reportFinalDays: 15, followUpLetterDays: 7, holidays: [],
    calendar: { country: "KR", workingDays: [] }, siteHolidays: {}, source: { documentName: "Monitoring Plan v1.0", versionId: null, location: "§7", quote: "" }, note: "MVR 초안 10영업일, 최종 15영업일, 후속 서신 7영업일 (MP §7)" } });
  // Notes: project, site and personal.
  const note = (as, body, q) => local("POST", org("notes"), { as, body: { projectId, ...q, body } });
  await note(cra, "한빛병원 약국은 IP 확인을 오후 2시 이후에만 받아 줌.\n담당 약사 휴가 12/24~12/26.", { scope: "site", siteId: site1 });
  await note(pm, "12월 CRA 회의: 후속 서신은 방문 후 7영업일 안에 발송. 서명본 스캔은 ISF에 보관.", { scope: "project" });
  await note(cra, "다음 방문 때 CRC에게 물어볼 것: 01-006 동의서 재서명 일정", { scope: "personal" });
  await note(cra2, "가온의료원 IRB 정기 심의 마감 매월 셋째 주 금요일 (기관 공지).", { scope: "site", siteId: site2 });
  // Q&A: waiting on the PM, answered and confirmed (not yet published), and published.
  await local("POST", org(`projects/${projectId}/qa`), { as: cra, body: { question: "SIV 전에 약국 온도 기록지 원본이 필요한가요?", recipients: [ids[pm]], siteIds: [site1] } });
  const q2 = await local("POST", org(`projects/${projectId}/qa`), { as: cra2, body: { question: "재동의 후 이전 버전 동의서는 ISF에 같이 보관하나요?", recipients: [ids[pm]] } });
  const a = await local("POST", org(`qa/${q2.threadId}/posts`), { as: pm, body: { kind: "answer", body: "네, 이전 버전도 함께 보관하고 재동의 일자를 로그에 기록합니다." } });
  await local("POST", org(`qa/${q2.threadId}/confirm`), { as: pm, body: { postId: a.postId } });
  const q3 = await local("POST", org(`projects/${projectId}/qa`), { as: cra, body: { question: "후속 서신은 PI 서명이 필요한가요?", recipients: [ids[pm]] } });
  const a3 = await local("POST", org(`qa/${q3.threadId}/posts`), { as: pm, body: { kind: "answer", body: "아니요. 모니터 서명으로 발송하고 PI에게는 사본을 보냅니다 (SOP-MON-01)." } });
  await local("POST", org(`qa/${q3.threadId}/confirm`), { as: pm, body: { postId: a3.postId } });
  await local("POST", org(`qa/${q3.threadId}/publish`), { as: pm, body: { scope: "project", applicability: "SYN-101 전체" } });
}

/**
 * --fixtures: labelled SIMULATED states for UI/UX inspection. Every state is produced through the REAL Product routes and case ledger
 * (proposal saved in the ledger as a Think turn would, start through the Product start route with the shown contract digest, cancellation
 * through the Product abort route, publication through the Product conversation view). Only the Writer is a stand-in: its run record is set
 * to the state each fixture illustrates. No model runs, nothing is charged, nothing leaves the process. Every fixture title starts with
 * "[시뮬레이션]" and each conversation carries a simulated turn saying what is simulated.
 */
const LABEL = "[시뮬레이션]";
/**
 * OWN-01: the rendering a Writer run leaves for a DOCX deliverable (DocumentAgent #postprocess: soffice --headless --convert-to pdf inside the
 * container, stored at runs/<run>/previews/<name>.pdf with sourceSha256), made here by a LOCAL LibreOffice when one is installed (SOFFICE=...
 * or a standard location). Without it the artifact has no rendering, as after a failed render, and the page shows that state.
 */
const SOFFICE = [process.env.SOFFICE, "C:/Program Files/LibreOffice/program/soffice.exe", "/usr/bin/soffice", "/usr/lib/libreoffice/program/soffice",
  "/Applications/LibreOffice.app/Contents/MacOS/soffice"].find((p) => p && existsSync(p));
async function rendered(runId, artifact, bytes) {
  if (!SOFFICE) return artifact;
  const dir = mkdtempSync(join(tmpdir(), "mira-preview-render-"));
  try {
    const src = join(dir, artifact.name);
    writeFileSync(src, bytes);
    execFileSync(SOFFICE, [`-env:UserInstallation=file:///${dir.replaceAll("\\", "/").replace(/^\//, "")}/profile`, "--headless", "--convert-to", "pdf", "--outdir", dir, src], { stdio: "ignore", timeout: 120_000 });
    const pdf = readFileSync(join(dir, artifact.name.replace(/\.docx$/i, ".pdf")));
    if (pdf.subarray(0, 4).toString() !== "%PDF") return artifact;
    const key = `runs/${runId}/previews/${artifact.name}.pdf`;
    await MIRA_FILES.put(key, pdf, { customMetadata: { sourceSha256: artifact.sha256 } });
    return { ...artifact, previewKey: key, previewOfSha256: artifact.sha256 };
  } catch { return artifact; } finally { rmSync(dir, { recursive: true, force: true }); }
}
let paidDisplayConversation = null; // the one conversation whose execution conditions are rewritten for display (see the HTTP server)
async function seedFixtures({ org, ids, store, projectId, notes, inst1, inst2 }) {
  const cra = "cra@preview.test", pm = "pm@preview.test";
  const conversation = async (title, versionIds, note, as = cra) => {
    const { conversationId } = await local("POST", org(`projects/${projectId}/conversations`), { as, body: { title: `${LABEL} ${title}`, versionIds } });
    const caseId = (await store.conversationAccess(ids[as], conversationId)).conversation.caseId;
    simulatedTurns.set(caseId, [{ runId: "preview-fixture", createdAt: Date.now(), state: "answered", request: "(미리보기 고정 장면)",
      reply: `[로컬 미리보기 시뮬레이션] ${note} 모델은 실행되지 않았고 비용도 발생하지 않았습니다.`, activity: [], sources: [] }]);
    return { cid: conversationId, caseId };
  };
  // A proposal saved in the case ledger exactly as a Think turn saves one (reserve, propose, settle at $0: no model ran).
  const propose = async (caseId, output, requiredContent, outcome = "answered") => {
    const L = env.CaseLedger.getByName(caseId), run = `think-${crypto.randomUUID()}`;
    if (!(await L.reserve({ runId: run, role: "think", label: "turn", task: "clinical-workspace" }, { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.01 })).ok) throw new Error("fixture reserve");
    const snapshot = (await L.view()).files.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role, inspected: true }));
    const r = await L.proposeDocument(run, { instructions: "2차 방문(2026-11-02) 후속 조치 서한을 작성합니다. 방문 기록의 조치 항목마다 담당자와 기한을 표로 정리합니다.",
      output, files: snapshot.map((f) => f.name), previousProposal: null, template: null, requiredContent }, snapshot);
    if (r.error) throw new Error("fixture proposal: " + r.error);
    await L.settle(run, { costUsd: 0, started: true, outcome });
  };
  const view = async (cid, as = cra) => local("GET", org(`conversations/${cid}`), { as });
  // Start through the Product start route with the contract digest the page shows (what the user's approval sends).
  const start = async (cid) => {
    const p = (await view(cid)).proposals.at(-1);
    const r = await local("POST", org(`conversations/${cid}/production/${p.proposalId ?? p.runId}`), { as: cra, body: { sha256: p.sha256, reviewed: true, confirmPaid: false, contractSha256: p.execution.sha256 } });
    return r.runId;
  };
  const art = async (runId, name, bytes) => {
    const key = `runs/${runId}/artifacts/${name}`, sha256 = createHash("sha256").update(bytes).digest("hex");
    await MIRA_FILES.put(key, bytes, { customMetadata: { sha256 } });
    return { name, kind: "deliverable", r2Key: key, size: bytes.byteLength, sha256, verifiedInR2: true, signatureOk: true };
  };
  const finish = async (caseId, runId, artifacts) => {
    writer.records.set(runId, { runId, caseId, status: "collected", outcome: "succeeded", artifactsAvailable: true, execution: { status: "done" }, runtime: "echo", artifacts });
    await env.CaseLedger.getByName(caseId).settle(runId, { costUsd: 0, started: true, outcome: "collected" });
  };
  const RC = [{ item: "조치 항목별 기한", basis: "to_resolve_from_sources", sources: ["visit-2-notes.md"] },
    { item: "서명", basis: "owner_reserved" }, { item: "방문일", basis: "specified", value: "2026-11-02", sources: ["visit-2-notes.md"] }];

  // 1. A proposal awaiting execution approval (simulated Writer: no cost).
  const a = await conversation("작성 제안: 실행 승인 대기", [notes], "Mira가 서한 작성을 제안했고, 실행 조건을 검토한 뒤 승인하는 단계입니다.");
  await propose(a.caseId, "follow-up-letter-v2.docx", RC);
  const unavailable = await conversation("실행할 수 없는 작성 제안", [notes], "Mira가 제안을 저장했지만 요청 처리가 실패했습니다.");
  await propose(unavailable.caseId, "follow-up-letter-unavailable.docx", RC, "error");
  // 2. The same step for a PAID run: display only. A paid contract exists only with MIRA_RUNTIME=claude, which the preview never uses; the HTTP
  //    server rewrites this one conversation's contract for display, and the server still refuses any start from it (digest mismatch).
  const b = await conversation("유료 실행 동의 화면 (표시 전용)", [notes], "유료 실행 조건과 별도의 비용 동의를 보여 주는 표시 전용 장면입니다. 이 미리보기에서는 유료 실행이 불가능하며, 실행을 누르면 서버가 거부합니다.");
  await propose(b.caseId, "follow-up-letter-paid.docx", RC);
  paidDisplayConversation = b.cid;
  // 3. A Writer run in progress (cancellable).
  const c = await conversation("작성 실행 중", [notes], "승인된 작성이 실행 중인 상태입니다. 실행 취소를 누를 수 있습니다.");
  await propose(c.caseId, "follow-up-letter-running.docx", RC);
  const cRun = await start(c.cid);
  writer.records.set(cRun, { runId: cRun, caseId: c.caseId, status: "running" });
  // 4. A cancelled run: cancelled through the Product abort route, then settled as the Writer's abort would settle it.
  const d = await conversation("작성 취소됨", [notes], "실행 중에 사용자가 취소한 상태입니다.");
  await propose(d.caseId, "follow-up-letter-cancelled.docx", RC);
  const dRun = await start(d.cid);
  writer.records.set(dRun, { runId: dRun, caseId: d.caseId, status: "running" });
  await local("POST", org(`conversations/${d.cid}/runs/${dRun}/abort`), { as: cra });
  writer.records.set(dRun, { runId: dRun, caseId: d.caseId, status: "aborted", outcome: "aborted", runtime: "echo" });
  await env.CaseLedger.getByName(d.caseId).settle(dRun, { costUsd: 0, started: true, outcome: "aborted" });
  // 5. Blocked: the Writer reported a conflict between sources it could not resolve without the owner.
  const e = await conversation("작성 보류 (자료 간 충돌)", [notes], "Writer가 자료 간 충돌을 해결하지 못해 작성을 보류한 상태입니다.");
  await propose(e.caseId, "follow-up-letter-blocked.docx", RC);
  const eRun = await start(e.cid);
  await finish(e.caseId, eRun, [await art(eRun, "blocking-conflicts.md", text("[시뮬레이션] 방문 기록은 2번 조치 항목의 기한을 '약사와 합의 예정'으로 기록하지만, 모니터링 계획은 모든 조치에 확정 기한을 요구합니다. 기한은 담당자가 정해야 하므로 작성을 보류했습니다."))]);
  // 6. A finished draft whose required-content check needs attention (omitted verified item, owner action, a value not found).
  const f = await conversation("초안 완료: 필수 내용 확인 필요", [notes], "작성이 끝났지만 필수 내용 점검에서 사람이 확인할 항목이 표시된 초안입니다.");
  await propose(f.caseId, "follow-up-letter-attention.docx", RC);
  const fRun = await start(f.cid);
  const ledger = text(JSON.stringify({ items: [
    { item: "조치 항목별 기한", status: "placeholder", verifiedInSources: true, sources: [{ file: "visit-2-notes.md", location: "Open actions (2)" }], reason: "약사와 합의 필요" },
    { item: "서명", status: "placeholder", reason: "작성자 서명" },
    { item: "방문일", status: "included", value: "2026-11-02", location: "1. Visit summary" }] }));
  await finish(f.caseId, fRun, [await art(fRun, "follow-up-letter-attention.docx", followUpLetter()), await art(fRun, "required-content.json", ledger),
    await art(fRun, "notes.md", text("[시뮬레이션] Writer 메모: 2번 조치 항목의 기한은 비워 두었습니다."))]);
  await view(f.cid); // publication happens in the Product conversation view, as after a real run

  // 7. A blinded project with an unblinded CRA, a blinded document, and a conversation locked when unblinded access was withdrawn.
  const owner = "owner@preview.test";
  const { projectId: p2 } = await local("POST", org("projects"), { as: owner, body: { name: `${LABEL} SYN-202 눈가림 연구`, protocol: "SYN-202-01", blinded: true, restrictBySite: true, pmUserId: ids[pm] } });
  for (const [email, role] of [[cra, "cra"], ["reviewer@preview.test", "reviewer"]]) await local("POST", org(`projects/${p2}/members`), { as: pm, body: { userId: ids[email], role } });
  const s = await local("POST", org(`projects/${p2}/sites`), { as: pm, body: { institutionId: inst2, siteNumber: "01" } });
  await local("POST", org(`sites/${s.siteId ?? s.id}/assignments`), { as: pm, body: { userId: ids[cra], on: true } });
  await local("POST", org(`projects/${p2}/unblinding-authority`), { as: owner, body: { userId: ids[pm], on: true } });
  await local("POST", org(`projects/${p2}/unblinded`), { as: pm, body: { userId: ids[cra], on: true } });
  const put = (name, title, body, q) => local("PUT", org(`projects/${p2}/documents?${new URLSearchParams({ name, title, ...q })}`), { as: cra, raw: text(body) });
  await put("protocol-synopsis.md", "Protocol synopsis (synthetic)", "SYN-202 protocol synopsis (synthetic). Double-blind, placebo-controlled.", { scope: "project", blinded: "false" });
  await put("ip-allocation.md", "[시뮬레이션] IP allocation log (unblinded only)", "SYNTHETIC unblinded allocation log. Kit 2001: arm A; kit 2002: arm B.", { scope: "project", blinded: "true" });
  const docs2 = (await local("GET", org(`projects/${p2}/documents`), { as: cra })).documents;
  const blindedDoc = docs2.find((x) => x.blinded).version.id;
  const { conversationId } = await local("POST", org(`projects/${p2}/conversations`), { as: cra, body: { title: `${LABEL} 잠긴 대화 (비눈가림 자료 포함)`, versionIds: [blindedDoc] } });
  void conversationId;
  await local("POST", org(`projects/${p2}/unblinded`), { as: pm, body: { userId: ids[cra], on: false } }); // locks the conversation for good
  await local("POST", org(`projects/${p2}/unblinded`), { as: pm, body: { userId: ids[cra], on: true } });  // re-granting does not reopen it

  // 8. SD-V01: a GENERATED draft from an unblinded-only site 01 source, through the real Product path (conversation with that source, saved
  //    proposal, start through the Product route, stand-in Writer result, publication in the Product conversation view). The draft inherits
  //    the source's blinding and site; it stays private to its author here (the browser check shares it and requests the review). Readers:
  //    qa@ (Reviewer/QA, unblinded: eligible), cra2@ (CRA, unblinded but assigned to site 02 only: outside site 01), pm@ (blinded).
  const qa = "qa@preview.test", cra2 = "cra2@preview.test";
  for (const email of [qa, cra2]) {
    await local("POST", org("members"), { as: owner, body: { email, orgRole: "member" } });
    const inv = (await local("GET", "/api/app/me", { as: email })).invitations.find((i) => i.orgName.startsWith("Synthetic CRO"));
    await local("POST", `/api/app/invitations/${inv.orgId}/${inv.invitationId}/accept`, { as: email });
    ids[email] = (await local("GET", "/api/app/me", { as: email })).user.id;
  }
  const s02 = await local("POST", org(`projects/${p2}/sites`), { as: pm, body: { institutionId: inst1, siteNumber: "02" } });
  await local("POST", org(`projects/${p2}/members`), { as: pm, body: { userId: ids[qa], role: "reviewer" } });
  await local("POST", org(`projects/${p2}/members`), { as: pm, body: { userId: ids[cra2], role: "cra" } });
  await local("POST", org(`sites/${s02.siteId ?? s02.id}/assignments`), { as: pm, body: { userId: ids[cra2], on: true } });
  for (const email of [qa, cra2]) await local("POST", org(`projects/${p2}/unblinded`), { as: pm, body: { userId: ids[email], on: true } });
  await put("site-01-dispensing.md", "[시뮬레이션] Site 01 kit dispensing record (unblinded only)",
    "SYNTHETIC unblinded dispensing record, site 01: kit 2001 (arm A) dispensed to subject 01-101 on 2026-11-05.", { scope: "site", siteId: s.siteId ?? s.id, blinded: "true" });
  const source = (await local("GET", org(`projects/${p2}/documents`), { as: cra })).documents.find((x) => x.version.name === "site-01-dispensing.md").version.id;
  const { conversationId: gcid } = await local("POST", org(`projects/${p2}/conversations`), { as: cra, body: { title: `${LABEL} 비눈가림 기관 자료에서 만든 초안`, versionIds: [source] } });
  const gcase = (await store.conversationAccess(ids[cra], gcid)).conversation.caseId;
  simulatedTurns.set(gcase, [{ runId: "preview-fixture", createdAt: Date.now(), state: "answered", request: "(미리보기 고정 장면)",
    reply: `[로컬 미리보기 시뮬레이션] 비눈가림 전용 기관 01 자료에서 작성된 초안입니다. 모델은 실행되지 않았고 비용도 발생하지 않았습니다.`, activity: [], sources: [] }]);
  await propose(gcase, "site-01-dispensing-summary.docx", [{ item: "서명", basis: "owner_reserved" }]);
  const gRun = await start(gcid);
  const gBytes = syntheticDocx([{ title: "Site 01 dispensing summary (SYNTHETIC)" },
    "SYNTHETIC DOCUMENT FOR THE LOCAL PREVIEW. Unblinded content: kit 2001 was allocated to arm A (marker UNBLINDED-ARM-A-2001).",
    { table: [["Kit", "Subject", "Dispensed", "Arm"], ["2001", "01-101", "2026-11-05", "A (unblinded)"]] },
    "Subject 01-101 received kit 2001 on 2026-11-05 at site 01.", "Prepared by: ____________________   Date: ____________"]);
  // OWN-01: this draft also carries the run's rendering (local LibreOffice); the seeded and attention drafts deliberately have none.
  await finish(gcase, gRun, [await rendered(gRun, await art(gRun, "site-01-dispensing-summary.docx", gBytes), gBytes)]);
  await view(gcid); // publication in the Product conversation view, as after a real run
}

/**
 * G3/G4 (--fixtures): claim-level citations. Two synthetic DOCX originals are registered through the real upload routes and connected to a
 * conversation. The evidence rows are recorded by the real evidence-reference module (as ProjectAgent records a Reader selection) and the
 * turns' citations are resolved by its replyCitations; the excerpt route is the real Product route with its real authorization and audit.
 * Simulated: the turns themselves (no model ran) and the excerpt reader, which takes the DOCX body text from the Product DOCX text view
 * in place of the container Reader (no container runs locally). One citation's recorded digest is deliberately altered to show the
 * "re-extraction differs" state, and the reply contains one unknown and one legacy reference to show the unavailable states.
 */
async function citationConversation(store, craId, projectId, org, put, orgId) {
  const sop = ["SOP-DEV-02 Protocol deviation handling (synthetic)", "Version 4.0, effective 2026-10-01. Applies to all SYN studies.",
    "6.1 The CRA records every protocol deviation in the deviation log within 5 working days of becoming aware of it.",
    "6.2 An important deviation that affects subject safety or data integrity is reported to the sponsor within 1 business day of awareness.",
    "6.3 Awareness is the date the CRA first confirms the deviation at the site or in source documents, not the date it occurred.",
    "6.4 If the IRB requires reporting, the site reports within the IRB's own timeline; the CRA verifies and files the acknowledgement."];
  const protocol = ["SYN-101 Clinical Study Protocol v3.0 (synthetic) - Section 10", "10.1 Informed consent must be obtained using the IRB-approved ICF version before any study procedure.",
    "10.2 Use of a superseded ICF version is an important protocol deviation. Re-consent the subject with the current version at the next visit.",
    "10.3 Consent deviations are reported to the sponsor according to the CRO's deviation SOP."];
  const up = async (path, name, lines, q, as) => { await put(path, name, syntheticDocx(lines), q, as); };
  await up("knowledge", "sop-dev-02-deviation-handling.docx", sop, { kind: "sop", title: "SOP-DEV-02 Protocol deviation handling", applicability: "all SYN studies", effectiveFrom: "2026-10-01" }, "admin@preview.test");
  await up(`projects/${projectId}/documents`, "syn-101-protocol-v3-section-10.docx", protocol, { title: "SYN-101 Protocol v3.0 section 10" }, "pm@preview.test");
  const catalog = (await local("GET", org(`projects/${projectId}/documents`), { as: "cra@preview.test" })).documents;
  const knowledge = (await local("GET", org("knowledge"), { as: "cra@preview.test" }));
  const all = [...catalog, ...knowledge.documents.map((d) => ({ title: d.title, version: d.versions[0] }))];
  const sopV = all.find((d) => /^SOP-DEV-02/.test(d.title)).version.id, protV = all.find((d) => /^SYN-101 Protocol v3/.test(d.title)).version.id;
  const { conversationId } = await local("POST", org(`projects/${projectId}/conversations`), { as: "cra@preview.test",
    body: { title: "[시뮬레이션] 동의서 버전 일탈 보고 기한 (근거 표시)", versionIds: [protV, sopV] } });
  const caseId = (await store.conversationAccess(craId, conversationId)).conversation.caseId;

  // The Reader's DOCX block selection ("Body blocks N–end", up to 12 blocks), here built from the Product DOCX text view of the same bytes.
  const blocksOf = async (versionId, userId) => {
    const v = await store.readVersion(userId, versionId, "view");
    if (!v.ok) throw new Error(v.error);
    const obj = await MIRA_FILES.get(v.key);
    const body = (await docxParts(new Uint8Array(await obj.arrayBuffer()))).parts.find((x) => x.part === "body").text.split("\n").filter((l) => l.trim());
    return { v, body };
  };
  const reading = (body, block) => {
    const end = Math.min(body.length, block + 1);
    return { location: `Body blocks ${block}–${end}`, text: body.slice(block - 1, end).map((t, i) => `Block ${block + i}: ${t}`).join("\n"),
      limitations: "Local preview: DOCX body text from the Product text view standing in for the container Reader; locations use body block order." };
  };
  evidenceReader.read = async (req) => {
    const { v, body } = await blocksOf(req.versionId, req.userId);
    if (v.sha256 !== req.sha256) throw new Error("the registered version does not match the citation");
    return { ...reading(body, req.input.block), initializationMs: 0, stagingMs: 0, processingMs: 0 };
  };

  const db = new DatabaseSync(":memory:");
  const sql = { exec(q, ...args) { const st = db.prepare(q); const rows = st.columns().length ? st.all(...args).map((r) => ({ ...r })) : (st.run(...args), []);
    return { toArray: () => rows, one: () => rows[0] }; } };
  sql.exec("CREATE TABLE think_req (run_id TEXT PRIMARY KEY, created_at INTEGER NOT NULL)"); // F5: the booking order of the two preview turns
  sql.exec("INSERT INTO think_req (run_id, created_at) VALUES ('preview-cited-1', 1), ('preview-cited-2', 2)");
  sql.exec("CREATE TABLE think_reader (run_id TEXT NOT NULL, ordinal INTEGER NOT NULL, source TEXT NOT NULL, started_at INTEGER NOT NULL, finished_at INTEGER, initialization_ms INTEGER, staging_ms INTEGER, processing_ms INTEGER, failure TEXT, PRIMARY KEY(run_id, ordinal))");
  migrateEvidenceColumns(sql);
  evidenceDbs.set(caseId, sql);
  const docs = { protocol: await blocksOf(protV, craId), sop: await blocksOf(sopV, craId) };
  const cite = async (runId, ordinal, origin, key, versionId, name, block) => {
    sql.exec("INSERT INTO think_reader (run_id, ordinal, source, started_at, finished_at) VALUES (?,?,?,?,?)", runId, ordinal, `document-0${key === "protocol" ? 1 : 2}`, Date.now(), Date.now());
    return recordEvidence(sql, { runId, ordinal, origin, source: { name, sha256: docs[key].v.sha256, versionId }, selection: { source: `document-0${key === "protocol" ? 1 : 2}`, block },
      reading: reading(docs[key].body, block), admitted: () => true });
  };
  const t1 = "preview-cited-1", t2 = "preview-cited-2";
  const e1 = await cite(t1, 1, "turn", "protocol", protV, "syn-101-protocol-v3-section-10.docx", 3);
  const e2 = await cite(t1, 2, "specialist", "sop", sopV, "sop-dev-02-deviation-handling.docx", 4);
  const e3 = await cite(t1, 3, "specialist", "sop", sopV, "sop-dev-02-deviation-handling.docx", 5);
  const e4 = await cite(t2, 1, "turn", "sop", sopV, "sop-dev-02-deviation-handling.docx", 3);
  sql.exec("UPDATE think_reader SET text_sha256 = ? WHERE reference = ?", "0".repeat(64), e4); // simulated parser change, see above
  const reply1 = `[로컬 미리보기 시뮬레이션: 모델이 실행되지 않았습니다. 근거 기록과 표시는 실제 코드로 처리됩니다.]

01-003 대상자에게 이전 버전 동의서를 사용한 것은 중요한 프로토콜 일탈입니다 [${e1}].
스폰서 보고 기한은 인지한 날부터 1 영업일입니다 [${e2}]. 인지일은 일탈이 발생한 날이 아니라 CRA가 기관이나 근거 문서에서 처음 확인한 날입니다 [${e3}].
CRA가 2026-11-20에 확인했다고 하셨으므로(user-provided), 보고 기한은 2026-11-21입니다(calculation: 2026-11-20 + 1 영업일).
IRB 보고 기한은 별도 문서에서 확인되지 않았습니다 [ev-0099]. 이전 방식 표시 [source-01-part-02.txt]는 연결하지 않습니다.`;
  const reply2 = `[로컬 미리보기 시뮬레이션] 일탈 기록 기한도 확인했습니다. 일탈 로그 기록은 인지 후 5 영업일 이내입니다 [${e4}]. 스폰서 보고는 앞에서 확인한 대로 1 영업일입니다 [${e2}].`;
  const now = Date.now();
  simulatedTurns.set(caseId, [
    { runId: t1, createdAt: now - 120000, state: "answered", request: "01-003 대상자 동의서 버전 일탈은 언제까지 보고해야 하나요?", reply: reply1, citations: replyCitations(sql, t1, reply1),
      activity: [], sources: [{ name: "syn-101-protocol-v3-section-10.docx", consulted: true }, { name: "sop-dev-02-deviation-handling.docx", consulted: true }] },
    { runId: t2, createdAt: now - 30000, state: "answered", request: "일탈 로그에는 언제까지 기록해야 하나요?", reply: reply2, citations: replyCitations(sql, t2, reply2),
      activity: [], sources: [{ name: "sop-dev-02-deviation-handling.docx", consulted: true }] }]);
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
${FIXTURES ? `<p><b>Fixtures on:</b> conversations and a project titled “[시뮬레이션]” show SIMULATED states (Writer stand-in, no model, no cost); the paid-consent screen is display only.</p>` : ""}
${Object.entries(USERS).map(([e, l]) => `<a href="/preview/as/${encodeURIComponent(e)}">${l} — ${e}</a>`).join("")}
<p>Organization ${seeded.orgId}</p>
<p>After choosing a user: the Product is <a href="/app/" style="display:inline">/app/</a> (needs <code>npm run app:build</code>).</p>`, { headers: { "content-type": "text/html; charset=utf-8" } });

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (url.pathname === "/" || url.pathname === "/preview") return send(res, picker());
    const as = /^\/preview\/as\/(.+)$/.exec(url.pathname);
    if (as) {
      const email = decodeURIComponent(as[1]);
      if (!USERS[email]) return send(res, new Response("unknown preview user", { status: 404 }));
      return send(res, new Response(null, { status: 302, headers: { location: "/app/", "set-cookie": `mira-preview=${encodeURIComponent(email)}; Path=/; HttpOnly; SameSite=Strict` } }));
    }
    const email = decodeURIComponent(/(?:^|;\s*)mira-preview=([^;]+)/.exec(req.headers.cookie ?? "")?.[1] ?? "");
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string" && k !== "host" && k !== "cookie") headers.set(k, v);
    if (USERS[email]) headers.set("cf-access-jwt-assertion", tokenFor(email));
    const body = req.method === "GET" || req.method === "HEAD" ? undefined : Readable.toWeb(req);
    const r = await worker.fetch(new Request(url, { method: req.method, headers, body, duplex: "half" }), env);
    // --fixtures, display only: the ONE labelled paid-consent conversation shows its execution conditions as a paid run would (a paid
    // contract exists only with MIRA_RUNTIME=claude, which the preview never uses). The shown contract carries the digest of the REWRITTEN
    // contract, which the server never issues, so a start from this screen is refused (409, changed execution settings). Even an accepted
    // start would only run the echo runtime with the in-process stand-in Writer: nothing paid can run here.
    if (paidDisplayConversation && req.method === "GET" && r.ok && url.pathname.startsWith("/api/app/") && url.pathname.endsWith(`/conversations/${paidDisplayConversation}`)) {
      const v = await r.json();
      for (const p of v.proposals ?? []) if (p.execution?.contract) {
        Object.assign(p.execution.contract, { simulated: false, runtime: "claude", paidExecution: true, model: "미리보기 · 유료 실행 불가" });
        p.execution.sha256 = createHash("sha256").update(JSON.stringify(p.execution.contract)).digest("hex");
      }
      return send(res, Response.json(v, { headers: Object.fromEntries(r.headers) }));
    }
    send(res, r);
  } catch (e) { send(res, new Response(String(e?.message ?? e), { status: 500 })); }
}).listen(port, "127.0.0.1", () => console.log(`Mira local preview: http://127.0.0.1:${port}/preview  (Ctrl+C to stop; data is in memory)`));

async function send(res, r) {
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(r.body ? Buffer.from(await r.arrayBuffer()) : undefined);
}
