// Product Foundation slice 1: focused tests for authorization, tenancy, version identity, conversation context, execution boundaries
// and the required-content correction. The REAL Worker entry (src/index.ts), product API, Organization and Directory stores, CaseLedger
// and Studio case engine run under Node with the existing shim: node:sqlite stands in for Durable Object SQL storage, a Map for R2, and
// stubs for Think and the Writer (nothing calls a model; nothing leaves the process). Synthetic data only.
//   node --import ./scripts/shim/register.mjs scripts/test-product.mjs
//   npm run test:product
import { DatabaseSync } from "node:sqlite";
import { deflateRawSync } from "node:zlib";
import { createHash, generateKeyPairSync, createSign } from "node:crypto";
import assert from "node:assert/strict";

// ---- Workers runtime stand-ins ---------------------------------------------------------------------------------------------------------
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
async function bytesOf(v) {
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (typeof v === "string") return new TextEncoder().encode(v);
  return new Uint8Array(await new Response(v).arrayBuffer());
}
const MIRA_FILES = {
  async put(key, v, opts) { const b = await bytesOf(v); R2.set(key, { b, meta: opts?.customMetadata ?? {} }); },
  async get(key) { const o = R2.get(key); return o ? { size: o.b.byteLength, body: new Blob([o.b]).stream(), arrayBuffer: async () => o.b.slice().buffer, text: async () => new TextDecoder().decode(o.b), customMetadata: o.meta } : null; },
  async head(key) { const o = R2.get(key); return o ? { size: o.b.byteLength, customMetadata: o.meta } : null; },
  async delete(keys) { for (const k of [keys].flat()) R2.delete(k); },
  async list({ prefix }) { return { objects: [...R2.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; }
};

// ---- Access: a test team with a real RS256 key; the Worker fetches its JWKS through the (stubbed) network --------------------------------
const TEAM = "mira-test.cloudflareaccess.com", AUD = "a".repeat(64);
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const b64u = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
function jwt(claims, { kid = "k1", alg = "RS256", key = privateKey } = {}) {
  const head = b64u({ alg, kid, typ: "JWT" }), body = b64u(claims);
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(key).toString("base64url");
  return `${head}.${body}.${sig}`;
}
const now = () => Math.floor(Date.now() / 1000);
const tokenFor = (email, extra = {}) => jwt({ iss: `https://${TEAM}`, aud: [AUD], sub: `sub-${email}`, email, exp: now() + 600, iat: now(), ...extra });
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => String(url) === `https://${TEAM}/cdn-cgi/access/certs` ? Response.json({ keys: [jwk] }) : realFetch(url, init);

// ---- the Worker under test --------------------------------------------------------------------------------------------------------------
const worker = (await import("../src/index.ts")).default;
const { CaseLedger } = await import("../src/studio/case.ts");
const { Directory } = await import("../src/product/directory.ts");
const { OrganizationStore } = await import("../src/product/organization.ts");
const { verifyAccessToken } = await import("../src/product/access.ts");
const { assessRequiredContent, requiredContentInstruction } = await import("../src/studio/required-content.ts");
const { promotionScope, scopeReadable } = await import("../src/product/permissions.ts");
const { docxText, docxParts } = await import("../src/product/docx-text.ts");
const { thinkCoexistenceRefusal, productionStartRefusal } = await import("../src/runtime/execution-policy.ts");

const instances = (Cls, storage) => { const m = new Map(); return { getByName: (n) => m.get(n) ?? (m.set(n, new Cls({ storage: storage(), id: { name: n } }, env)), m.get(n)) }; };
const think = { asks: [], reconciled: [], onAsk: null, onEvidence: null };
const writer = { started: [], records: new Map(), aborts: [], onStart: null };
const env = {
  MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "true", MIRA_MODEL: "claude-sonnet-5-5", MIRA_JUDGE_ENABLED: "true",
  MIRA_BUDGET_RUN_USD: "1.00", MIRA_BUDGET_TASK_USD: "2.00", MIRA_BUDGET_MIN_START_USD: "0.25",
  MIRA_API_TOKEN: "admin-token", MIRA_STUDIO_TOKEN: "studio-token", MIRA_ACCESS_TEAM_DOMAIN: TEAM, MIRA_ACCESS_AUD: AUD,
  MIRA_FILES,
  ProjectAgent: { getByName: (name) => ({
    ask: async (text, key, task, _repeat, _skill, designated) => { think.asks.push({ name, text, task, designated }); await think.onAsk?.(); return { accepted: true, thinkRunId: `think-${crypto.randomUUID()}`, submission: { status: "queued" } }; },
    reconcileRequest: async (a) => { think.reconciled.push({ name, ...a }); return { ok: true, ledgers: { case: { ok: true }, experiment: { ok: true } } }; },
    workspaceHistory: async () => [], workspaceRequest: async () => null, approvals: async () => [],
    proposalEvidenceScope: async () => { await think.onEvidence?.(); return { scope: {}, templateOnly: false }; }, requests: async () => [] }) },
  DocumentAgent: { getByName: (id) => ({
    status: async () => writer.records.get(id) ?? null, abort: async () => { writer.aborts.push(id); return true; },
    startStudio: async (runId, req, opts) => { writer.started.push({ runId, req, opts }); await writer.onStart?.(runId); return { status: "staging" }; } }) }
};
env.CaseLedger = instances(CaseLedger, kvStorage);
env.MiraDirectory = instances(Directory, sqlStorage);
env.MiraOrganization = instances(OrganizationStore, sqlStorage);

const BASE = "https://mira.test";
async function call(method, path, { as, token, body, raw, headers = {}, bearer } = {}) {
  const h = { ...headers };
  if (as) h["cf-access-jwt-assertion"] = tokenFor(as);
  if (token) h["cf-access-jwt-assertion"] = token;
  if (bearer) h.authorization = `Bearer ${bearer}`;
  if (method !== "GET" && !("x-mira-app" in h) && path.startsWith("/api/app/")) h["x-mira-app"] = "1";
  let payload;
  if (raw !== undefined) { payload = raw; h["content-length"] = String(raw.byteLength); }
  else if (body !== undefined) { payload = JSON.stringify(body); h["content-type"] = "application/json"; }
  const res = await worker.fetch(new Request(BASE + path, { method, headers: h, body: payload }), env);
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, headers: res.headers, data: type.includes("json") ? await res.json() : new Uint8Array(await res.arrayBuffer()) };
}
const app = (p) => `/api/app/${p}`;
let failures = 0, passes = 0;
async function test(name, fn) {
  try { await fn(); passes++; console.log(`ok   ${name}`); }
  catch (e) { failures++; console.log(`FAIL ${name}\n     ${String(e.message).split("\n").slice(0, 14).join("\n     ")}\n     ${e.stack?.split("\n").find((l) => l.includes("test-product")) ?? ""}`); }
}

// ---- minimal DOCX (a real ZIP with a deflated word/document.xml) -------------------------------------------------------------------------
function zip(files) {
  const locals = [], centrals = []; let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), comp = deflateRawSync(data), nameB = Buffer.from(name);
    const crc = (() => { let c, crcv = 0xffffffff; for (const b of data) { c = (crcv ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcv = (crcv >>> 8) ^ c; } return (crcv ^ 0xffffffff) >>> 0; })();
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameB.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameB.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, nameB, comp); centrals.push(ch, nameB); offset += 30 + nameB.length + comp.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}
const docx = (paragraphs) => zip({ "[Content_Types].xml": "<Types/>", "word/document.xml":
  `<w:document><w:body>${paragraphs.map((p) => `<w:p><w:r><w:t>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</w:t></w:r></w:p>`).join("")}</w:body></w:document>` });
const sha = (b) => createHash("sha256").update(b).digest("hex");

// =========================================================================================================================================
// Pure contracts
// =========================================================================================================================================
await test("access: a valid token verifies; tampered, expired, wrong audience/issuer, unknown key and alg:none are refused", async () => {
  const cfg = { teamDomain: TEAM, aud: AUD };
  const keys = async () => [jwk];
  assert.equal((await verifyAccessToken(tokenFor("a@x.test"), cfg, keys))?.email, "a@x.test");
  const good = tokenFor("a@x.test"); const [hh, bb, ss] = good.split(".");
  assert.equal(await verifyAccessToken(`${hh}.${b64u({ iss: `https://${TEAM}`, aud: [AUD], sub: "evil", email: "a@x.test", exp: now() + 600 })}.${ss}`, cfg, keys), null);
  assert.equal(await verifyAccessToken(tokenFor("a@x.test", { exp: now() - 5 }), cfg, keys), null);
  assert.equal(await verifyAccessToken(tokenFor("a@x.test", { aud: ["other"] }), cfg, keys), null);
  assert.equal(await verifyAccessToken(tokenFor("a@x.test", { iss: "https://evil.cloudflareaccess.com" }), cfg, keys), null);
  assert.equal(await verifyAccessToken(jwt({ iss: `https://${TEAM}`, aud: [AUD], sub: "s", exp: now() + 60 }, { kid: "k9" }), cfg, keys), null);
  assert.equal(await verifyAccessToken(`${b64u({ alg: "none", kid: "k1" })}.${bb}.`, cfg, keys), null);
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  assert.equal(await verifyAccessToken(jwt({ iss: `https://${TEAM}`, aud: [AUD], sub: "s", exp: now() + 60 }, { key: other }), cfg, keys), null);
  assert.ok(hh);
});

await test("permissions: personal drafts are owner-only; site limits; blinding; promotion never widens scope", async () => {
  const p = { restrictBySite: true };
  const cra = { role: "cra", unblinded: false, sites: ["sA"] }, pm = { role: "pm", unblinded: false, sites: [] };
  assert.equal(scopeReadable(cra, p, "u1", { kind: "site", siteId: "sA" }, false), true);
  assert.equal(scopeReadable(cra, p, "u1", { kind: "site", siteId: "sB" }, false), false);
  assert.equal(scopeReadable(pm, p, "u2", { kind: "site", siteId: "sB" }, false), true);
  assert.equal(scopeReadable(pm, p, "u2", { kind: "project" }, true), false);
  assert.equal(scopeReadable(pm, p, "u2", { kind: "user", userId: "u1" }, false), false);
  assert.equal(scopeReadable(null, p, "u2", { kind: "project" }, false), false);
  assert.deepEqual(promotionScope([{ kind: "project" }, { kind: "site", siteId: "sA" }]), { kind: "site", siteId: "sA" });
  assert.equal(promotionScope([{ kind: "site", siteId: "sA" }, { kind: "site", siteId: "sB" }]), null);
  assert.equal(promotionScope([{ kind: "user", userId: "u1" }]), null);
});

await test("execution policy: legacy coexistence unchanged; per-role gates Think and the Writer independently", async () => {
  assert.match(thinkCoexistenceRefusal({ MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true" }), /Think does not run/);
  assert.equal(thinkCoexistenceRefusal({ MIRA_EXECUTION_POLICY: "per-role", MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true" }), null);
  assert.match(productionStartRefusal({ MIRA_RUNTIME: "echo" }), /separately authorized Claude mode/);
  assert.match(productionStartRefusal({ MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true", MIRA_THINK_ENABLED: "true" }), /separately authorized/);
  assert.equal(productionStartRefusal({ MIRA_EXECUTION_POLICY: "per-role", MIRA_RUNTIME: "echo", MIRA_THINK_ENABLED: "true" }), null);
  assert.match(productionStartRefusal({ MIRA_EXECUTION_POLICY: "per-role", MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "false" }), /Paid Writer execution is disabled/);
});

await test("required content: verified-but-omitted, owner action, document check and an absent ledger are kept distinct", async () => {
  const contract = [{ item: "reply route", basis: "to_resolve_from_sources", sources: ["11.md"] }, { item: "signature", basis: "owner_reserved" },
    { item: "visit date", basis: "specified", value: "2026-11-02" }, { item: "monitor name", basis: "to_resolve_from_sources", sources: ["11.md"] }];
  const report = JSON.stringify({ items: [
    { item: "reply route", status: "placeholder", verifiedInSources: true, sources: [{ file: "11.md" }], reason: "brief said owner completes" },
    { item: "Signature", status: "placeholder", reason: "owner" },
    { item: "visit date", status: "included", value: "2026-11-02", location: "para 1" },
    { item: "monitor name", status: "included", value: "Dr. Nobody", verifiedInSources: true, sources: [{ file: "11.md" }] }] });
  const a = assessRequiredContent(contract, report, [{ part: "body", text: "Visit on 2026-11-02 was completed." }]);
  const by = Object.fromEntries(a.items.map((i) => [i.item, i]));
  assert.equal(by["reply route"].attention, "verified_but_omitted");
  assert.equal(by["signature"].attention, "owner_action");
  assert.deepEqual(by["visit date"].documentCheck, { status: "text_present", parts: ["body"] }); assert.equal(by["visit date"].attention, null);
  assert.deepEqual(by["monitor name"].documentCheck, { status: "text_absent" }); assert.equal(by["monitor name"].attention, "reported_but_not_found");
  assert.deepEqual(by["reply route"].documentCheck, { status: "not_applicable" });
  assert.equal(a.needsAttention, true);
  assert.ok(a.limitations.some((l) => /not proof that the document contains/.test(l)));
  const none = assessRequiredContent(contract, null, null);
  assert.equal(none.reportStatus, "not_reported"); assert.equal(none.needsAttention, true);
  assert.ok(none.items.every((i) => i.writer.status === "not_reported"));
  assert.equal(assessRequiredContent([], "{bad", [{ part: "body", text: "x" }]).reportStatus, "invalid");
  assert.match(requiredContentInstruction(contract), /not an owner reservation/);
  // A specified item is checked against the APPROVED value; anything that cannot be checked is unverified, never passed.
  const inc = (value) => JSON.stringify({ items: [{ item: "visit date", status: "included", ...(value === undefined ? {} : { value }) }] });
  const one = (value, parts = [{ part: "body", text: "Visit 2026-11-02; Yes" }]) => assessRequiredContent([contract[2]], inc(value), parts).items[0];
  assert.deepEqual(one(undefined).documentCheck, { status: "text_present", parts: ["body"] });
  assert.equal(one("Yes").attention, "value_conflict");
  assert.equal(one("2026-11-02", null).documentCheck.status, "unverified");
  assert.equal(assessRequiredContent([contract[2]], inc("2026-11-02"), null).needsAttention, true);
  // Headers and footers are read and named; the limitations never claim placement or correctness.
  const hf = assessRequiredContent([contract[2]], inc("2026-11-02"), [{ part: "body", text: "x" }, { part: "footer", name: "word/footer1.xml", text: "Visit date 2026-11-02" }]);
  assert.deepEqual(hf.items[0].documentCheck, { status: "text_present", parts: ["footer (word/footer1.xml)"] });
  assert.ok(hf.limitations.some((l) => /does not check placement, completeness, context or factual correctness/.test(l)));
  assert.equal(hf.schema, "mira.required-content-assessment/3");
});

await test("docx text: body, headers and footers of a deflated DOCX are read; anything else is null", async () => {
  assert.match(await docxText(docx(["Hello & <world>", "Second"])), /Hello & <world>\nSecond/);
  assert.equal(await docxText(new TextEncoder().encode("not a zip")), null);
  const pkg = zip({ "word/document.xml": "<w:document><w:body><w:p><w:r><w:t>Body</w:t></w:r><w:r><w:t>Split</w:t></w:r></w:p></w:body></w:document>",
    "word/header1.xml": "<w:hdr><w:p><w:r><w:t>Head</w:t></w:r></w:p></w:hdr>", "word/footer2.xml": "<w:ftr><w:p><w:r><w:t>Foot</w:t></w:r></w:p></w:ftr>",
    "word/comments.xml": "<w:comments><w:p><w:r><w:t>Comment</w:t></w:r></w:p></w:comments>" });
  const { parts, complete } = await docxParts(pkg);
  assert.equal(complete, true);
  assert.deepEqual(parts.map((p) => [p.part, p.text.trim()]), [["body", "BodySplit"], ["footer", "Foot"], ["header", "Head"]]);
  assert.equal(await docxParts(zip({ "word/header1.xml": "<w:hdr/>" })), null, "a package without a readable body is unreadable");
});

// =========================================================================================================================================
// End to end through the Worker entry
// =========================================================================================================================================
const U = { owner: "owner@a.test", admin: "admin@a.test", pm: "pm@a.test", craA: "cra.a@a.test", craA2: "cra.a2@a.test", craB: "cra.b@a.test",
  viewer: "viewer@a.test", other: "other@a.test", owner2: "owner@b.test" };
const id = {};
let orgA, orgB, P1, P2, sA, sB, inst1, inst2;

await test("operator bootstrap: organizations and institutions via the admin token only; it grants no membership", async () => {
  assert.equal((await call("POST", "/api/admin/product/orgs", { body: { name: "A", ownerEmail: U.owner }, bearer: "studio-token" })).status, 401);
  inst1 = (await call("POST", "/api/admin/product/institutions", { body: { name: "Synthetic Hospital One", country: "KR" }, bearer: "admin-token" })).data.institutionId;
  inst2 = (await call("POST", "/api/admin/product/institutions", { body: { name: "Synthetic Hospital Two", country: "KR" }, bearer: "admin-token" })).data.institutionId;
  const a = await call("POST", "/api/admin/product/orgs", { body: { name: "Org A (synthetic)", ownerEmail: U.owner }, bearer: "admin-token" });
  assert.equal(a.status, 201); orgA = a.data.orgId;
  orgB = (await call("POST", "/api/admin/product/orgs", { body: { name: "Org B (synthetic)", ownerEmail: U.owner2 }, bearer: "admin-token" })).data.orgId;
  // The admin token does not open the product API.
  assert.equal((await call("GET", app(`orgs/${orgA}/workspace`), { bearer: "admin-token" })).status, 401);
});

await test("sign-in: no token 401; forged token 401; unconfigured Access 503; state change without the app header 400", async () => {
  assert.equal((await call("GET", app("me"))).status, 401);
  assert.equal((await call("GET", app("me"), { token: tokenFor(U.owner, { aud: ["x"] }) })).status, 401);
  const saved = env.MIRA_ACCESS_AUD; env.MIRA_ACCESS_AUD = "";
  assert.equal((await call("GET", app("me"), { as: U.owner })).status, 503);
  env.MIRA_ACCESS_AUD = saved;
  assert.equal((await call("POST", app(`orgs/${orgA}/projects`), { as: U.owner, body: {}, headers: { "x-mira-app": "0" } })).status, 400);
});

await test("invitations: explicit, email-bound, single use; an uninvited identity gets no organization", async () => {
  const me = await call("GET", app("me"), { as: U.owner });
  assert.equal(me.data.user, null); assert.equal(me.data.invitations.length, 1);
  const inv = me.data.invitations[0];
  // Someone else cannot accept the owner's invitation, even knowing its id.
  assert.equal((await call("POST", app(`invitations/${orgA}/${inv.invitationId}/accept`), { as: U.pm })).status, 404);
  assert.equal((await call("POST", app(`invitations/${orgA}/${inv.invitationId}/accept`), { as: U.owner })).status, 200);
  // Single use: a repeat by the same user is answered as already accepted (so a failed Directory link can be retried); nobody else can use it.
  const again = await call("POST", app(`invitations/${orgA}/${inv.invitationId}/accept`), { as: U.owner });
  assert.equal(again.status, 200); assert.equal(again.data.already, true);
  assert.equal((await call("POST", app(`invitations/${orgA}/${inv.invitationId}/accept`), { as: U.pm })).status, 404);
  id.owner = (await call("GET", app("me"), { as: U.owner })).data.user.id;
  for (const [k, role] of [["admin", "admin"], ["pm", "member"], ["craA", "member"], ["craA2", "member"], ["craB", "member"], ["viewer", "member"], ["other", "member"]]) {
    const r = await call("POST", app(`orgs/${orgA}/members`), { as: U.owner, body: { email: U[k], orgRole: role } });
    assert.equal(r.status, 201, k);
    const acc = await call("POST", app(`invitations/${orgA}/${r.data.invitationId}/accept`), { as: U[k] });
    assert.equal(acc.status, 200, k);
    id[k] = (await call("GET", app("me"), { as: U[k] })).data.user.id;
  }
  // Same email domain, never invited: no account, no organization.
  const stranger = await call("GET", app(`orgs/${orgA}/workspace`), { as: "stranger@a.test" });
  assert.equal(stranger.status, 403);
  // Org B owner joins Org B only.
  const b = (await call("GET", app("me"), { as: U.owner2 })).data.invitations[0];
  assert.equal((await call("POST", app(`invitations/${orgB}/${b.invitationId}/accept`), { as: U.owner2 })).status, 200);
  id.owner2 = (await call("GET", app("me"), { as: U.owner2 })).data.user.id;
  // A member cannot invite; an admin cannot invite an owner.
  assert.equal((await call("POST", app(`orgs/${orgA}/members`), { as: U.pm, body: { email: "x@a.test" } })).status, 403);
  assert.equal((await call("POST", app(`orgs/${orgA}/members`), { as: U.admin, body: { email: "x@a.test", orgRole: "owner" } })).status, 400);
});

await test("projects, sites and assignments follow the role table", async () => {
  assert.equal((await call("POST", app(`orgs/${orgA}/projects`), { as: U.pm, body: { name: "X", pmUserId: id.pm } })).status, 403);
  P1 = (await call("POST", app(`orgs/${orgA}/projects`), { as: U.admin, body: { name: "Study ONE (synthetic)", protocol: "SYN-001", blinded: true, restrictBySite: true, pmUserId: id.pm } })).data.projectId;
  P2 = (await call("POST", app(`orgs/${orgA}/projects`), { as: U.admin, body: { name: "Study TWO (synthetic)", pmUserId: id.other } })).data.projectId;
  assert.ok(P1 && P2);
  for (const [k, role] of [["craA", "cra"], ["craA2", "cra"], ["craB", "cra"], ["viewer", "viewer"]]) {
    assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/members`), { as: U.pm, body: { userId: id[k], role } })).status, 200);
  }
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/members`), { as: U.craA, body: { userId: id.other, role: "pm" } })).status, 403);
  sA = (await call("POST", app(`orgs/${orgA}/projects/${P1}/sites`), { as: U.pm, body: { institutionId: inst1, siteNumber: "01" } })).data.siteId;
  sB = (await call("POST", app(`orgs/${orgA}/projects/${P1}/sites`), { as: U.pm, body: { institutionId: inst2, siteNumber: "02" } })).data.siteId;
  for (const [k, s] of [["craA", sA], ["craA2", sA], ["craB", sB]]) assert.equal((await call("POST", app(`orgs/${orgA}/sites/${s}/assignments`), { as: U.pm, body: { userId: id[k], on: true } })).status, 200);
  assert.equal((await call("POST", app(`orgs/${orgA}/sites/${sB}/assignments`), { as: U.craA, body: { userId: id.craA, on: true } })).status, 403);
});

const docs = {};
async function upload(as, name, bytes, q) {
  const qs = new URLSearchParams({ name, ...q });
  return call("PUT", app(`orgs/${orgA}/projects/${P1}/documents?${qs}`), { as, raw: bytes });
}
const TEMPLATE = docx(["Visit confirmation letter", "To: [recipient]", "Reply to: [route]"]);
const NOTES_A = new TextEncoder().encode("Visit notes, site 01. Reply route: synthetic-equipment@site01.test. Visit date 2026-11-02.");

await test("document registry: immutable versions under the organization prefix, scope-checked on write", async () => {
  const t = await upload(U.craA, "confirmation-form.docx", TEMPLATE, { kind: "template", title: "Confirmation form" });
  assert.equal(t.status, 201); docs.template = t.data;
  assert.equal(t.data.sha256, sha(TEMPLATE));
  assert.ok(R2.has(`org/${orgA}/d/${t.data.documentId}/${t.data.versionId}/confirmation-form.docx`));
  docs.notesA = (await upload(U.craA, "visit-notes-01.md", NOTES_A, { scope: "site", siteId: sA })).data;
  docs.notesB = (await upload(U.craB, "visit-notes-02.md", new TextEncoder().encode("Site 02 notes"), { scope: "site", siteId: sB })).data;
  // Cannot place a document in a site one cannot read; a viewer cannot register; a blinded document needs unblinded access.
  assert.equal((await upload(U.craA, "x.md", new TextEncoder().encode("x"), { scope: "site", siteId: sB })).status, 403);
  assert.equal((await upload(U.viewer, "x.md", new TextEncoder().encode("x"), {})).status, 403);
  assert.equal((await upload(U.pm, "unblinded.md", new TextEncoder().encode("arm A"), { blinded: "true" })).status, 403);
});

await test("isolation: other site, other project, organization admin and another organization see nothing", async () => {
  const listB = (await call("GET", app(`orgs/${orgA}/projects/${P1}/documents`), { as: U.craB })).data.documents.map((d) => d.id);
  assert.ok(!listB.includes(docs.notesA.documentId) && listB.includes(docs.notesB.documentId));
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${docs.notesA.versionId}/content`), { as: U.craB })).status, 404);
  // The PM is not site-limited.
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${docs.notesA.versionId}/content`), { as: U.pm })).status, 200);
  for (const who of ["other", "admin", "owner"]) {
    assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}`), { as: U[who] })).status, 404, who);
    assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}/documents`), { as: U[who] })).status, 404, who);
    assert.equal((await call("GET", app(`orgs/${orgA}/versions/${docs.template.versionId}/content`), { as: U[who] })).status, 404, who);
  }
  assert.equal((await call("GET", app(`orgs/${orgA}/workspace`), { as: U.owner2 })).status, 403);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${docs.template.versionId}/content`), { as: U.owner2 })).status, 404);
  assert.equal((await call("GET", app(`orgs/${orgB}/workspace`), { as: U.owner })).status, 403);
});

let conv, caseId;
await test("private conversations: server-set sources; other users, admins and wrong-scope sources are refused", async () => {
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craB, body: { title: "x", versionIds: [docs.notesA.versionId] } })).status, 404);
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.viewer, body: { title: "x", versionIds: [docs.template.versionId] } })).status, 403);
  const r = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "Visit 2 confirmation", versionIds: [docs.template.versionId, docs.notesA.versionId] } });
  assert.equal(r.status, 201); conv = r.data.conversationId;
  const view = await call("GET", app(`orgs/${orgA}/conversations/${conv}`), { as: U.craA });
  assert.equal(view.status, 200); caseId = view.data.conversation.caseId;
  assert.deepEqual(view.data.sources.map((s) => s.name).sort(), ["confirmation-form.docx", "visit-notes-01.md"]);
  for (const who of ["craA2", "pm", "admin", "owner", "owner2"]) assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${conv}`), { as: U[who] })).status, who === "owner2" ? 404 : 404, who);
  assert.equal((await call("POST", app(`orgs/${orgA}/conversations/${conv}/ask`), { as: U.craA2, body: { text: "hi" } })).status, 404);
  // The ask reaches Think for this case only, with exactly the conversation's sources designated.
  const ask = await call("POST", app(`orgs/${orgA}/conversations/${conv}/ask`), { as: U.craA, body: { text: "Draft the visit confirmation letter.", key: "k1" } });
  assert.equal(ask.status, 202);
  assert.deepEqual(think.asks.at(-1), { name: caseId, text: "Draft the visit confirmation letter.", task: "workspace", designated: ["confirmation-form.docx", "visit-notes-01.md"] });
});

await test("studio and operator credentials cannot read or act on a product case or its runs", async () => {
  assert.equal((await call("GET", `/api/studio/cases/${caseId}`, { bearer: "studio-token" })).status, 404);
  assert.equal((await call("POST", `/api/studio/cases/${caseId}/ask`, { bearer: "studio-token", body: { text: "x", task: "workspace" } })).status, 404);
  assert.equal((await call("GET", `/api/admin/ledger/${caseId}`, { bearer: "admin-token" })).status, 404);
  assert.equal((await call("GET", `/api/admin/think/${caseId}/requests`, { bearer: "admin-token" })).status, 404);
  assert.equal((await call("POST", "/api/admin/case-purge", { bearer: "admin-token", body: { caseId, confirm: caseId } })).status, 409);
  assert.equal((await call("POST", "/api/project/ask", { bearer: "admin-token", body: { study: caseId, text: "x" } })).status, 404);
  const list = await call("GET", "/api/studio/cases", { bearer: "studio-token" });
  assert.ok(!JSON.stringify(list.data).includes(caseId));
});

let proposal;
const THINK_RUN = `think-${crypto.randomUUID()}`;
await test("execution: approval binds to the exact proposal; legacy policy refuses; viewer and other users cannot start", async () => {
  const L = env.CaseLedger.getByName(caseId);
  const c = await L.view();
  const limits = { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.01 };
  assert.ok((await L.reserve({ runId: THINK_RUN, role: "think", label: "turn", task: "clinical-workspace" }, limits)).ok);
  const snapshot = c.files.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role, inspected: true }));
  const r = await L.proposeDocument(THINK_RUN, { instructions: "Complete the form as a visit confirmation letter for site 01.", output: "visit-confirmation.docx",
    files: snapshot.map((f) => f.name), previousProposal: null, template: "confirmation-form.docx",
    requiredContent: [{ item: "reply route", basis: "to_resolve_from_sources", sources: ["visit-notes-01.md"] }, { item: "signature", basis: "owner_reserved" },
      { item: "visit date", basis: "specified", value: "2026-11-02" }] }, snapshot);
  assert.ok(!r.error, r.error);
  await L.settle(THINK_RUN, { costUsd: 0.001, started: true, outcome: "answered" });
  const view = await call("GET", app(`orgs/${orgA}/conversations/${conv}`), { as: U.craA });
  proposal = view.data.proposals[0];
  assert.equal(proposal.state, "pending"); // ready and never started (Studio engine state)
  assert.equal(proposal.requiredContent.length, 3);
  const pid = proposal.proposalId ?? proposal.runId;
  // Legacy policy (the deployed default): production stays refused in echo mode with Think on.
  assert.equal((await call("POST", app(`orgs/${orgA}/conversations/${conv}/production/${pid}`), { as: U.craA, body: { sha256: proposal.sha256, reviewed: true } })).status, 403);
  env.MIRA_EXECUTION_POLICY = "per-role";
  assert.equal((await call("POST", app(`orgs/${orgA}/conversations/${conv}/production/${pid}`), { as: U.craA2, body: { sha256: proposal.sha256, reviewed: true } })).status, 404);
  assert.equal((await call("POST", app(`orgs/${orgA}/conversations/${conv}/production/${pid}`), { as: U.craA, body: { sha256: "0".repeat(64), reviewed: true } })).status, 409);
  assert.equal((await call("POST", app(`orgs/${orgA}/conversations/${conv}/production/${pid}`), { as: U.craA, body: { sha256: proposal.sha256, reviewed: false } })).status, 409);
  // PF-08: the material settings are shown before confirmation and the start must name their exact digest.
  const shown = (await call("GET", app(`orgs/${orgA}/conversations/${conv}`), { as: U.craA })).data.proposals[0].execution;
  assert.equal(shown.contract.simulated, true); assert.equal(shown.contract.template.name, "confirmation-form.docx"); assert.equal(shown.contract.requiredContent.length, 3);
  const unconfirmed = await call("POST", app(`orgs/${orgA}/conversations/${conv}/production/${pid}`), { as: U.craA, body: { sha256: proposal.sha256, reviewed: true } });
  assert.equal(unconfirmed.status, 409); assert.equal(unconfirmed.data.needsConfirmation, true); assert.equal(unconfirmed.data.execution.sha256, shown.sha256);
  const stale = await call("POST", app(`orgs/${orgA}/conversations/${conv}/production/${pid}`), { as: U.craA, body: { sha256: proposal.sha256, reviewed: true, contractSha256: "1".repeat(64) } });
  assert.equal(stale.status, 409); assert.equal(stale.data.stale, true);
  assert.equal(writer.started.length, 0, "nothing was dispatched without a confirmed contract");
  const start = await call("POST", app(`orgs/${orgA}/conversations/${conv}/production/${pid}`), { as: U.craA, body: { sha256: proposal.sha256, reviewed: true, contractSha256: shown.sha256 } });
  assert.equal(start.status, 202, JSON.stringify(start.data));
  const replay = await call("POST", app(`orgs/${orgA}/conversations/${conv}/production/${pid}`), { as: U.craA, body: { sha256: proposal.sha256, reviewed: true, contractSha256: shown.sha256 } });
  assert.equal(replay.data.runId, start.data.runId); assert.equal(writer.started.length, 1, "a replay never dispatches again");
  const w = writer.started.at(-1);
  assert.equal(w.opts.caseId, caseId);
  assert.ok(w.req.inputs.every((i) => i.key.startsWith(`org/${orgA}/d/`)), "the Writer stages only registry versions of this organization");
  assert.match(w.req.instructions, /required-content\.json/);
  assert.match(w.req.instructions, /not an owner reservation/);
});

let draftVid, draftDid;
await test("result: the Writer output becomes a personal, derived draft with the required-content assessment", async () => {
  const L = env.CaseLedger.getByName(caseId);
  const runId = writer.started.at(-1).runId;
  const out = docx(["Visit confirmation letter", "Visit date: 2026-11-02", "Reply to: [owner to complete]", "Signature: [owner]"]);
  const ledger = new TextEncoder().encode(JSON.stringify({ items: [
    { item: "reply route", status: "placeholder", verifiedInSources: true, sources: [{ file: "visit-notes-01.md", location: "line 1" }], reason: "left for owner" },
    { item: "signature", status: "placeholder", reason: "owner signs" },
    { item: "visit date", status: "included", value: "2026-11-02", location: "para 2" }] }));
  const art = (name, b) => { const k = `runs/${runId}/artifacts/${name}`; R2.set(k, { b, meta: { sha256: sha(b) } }); return { name, kind: "deliverable", r2Key: k, size: b.byteLength, sha256: sha(b), verifiedInR2: true, signatureOk: true }; };
  writer.records.set(runId, { runId, caseId, status: "collected", outcome: "succeeded", artifactsAvailable: true, execution: { status: "done" }, runtime: "echo",
    artifacts: [art("visit-confirmation.docx", out), art("required-content.json", ledger), art("notes.md", new TextEncoder().encode("Rendered and checked."))] });
  await L.settle(runId, { costUsd: 0, started: true, outcome: "collected" });
  const view = await call("GET", app(`orgs/${orgA}/conversations/${conv}`), { as: U.craA });
  const d = view.data.proposals[0].draft;
  assert.equal(d.state, "draft", JSON.stringify(d)); draftVid = d.versionId; draftDid = d.documentId;
  const again = await call("GET", app(`orgs/${orgA}/conversations/${conv}`), { as: U.craA });
  assert.equal(again.data.proposals[0].draft.versionId, draftVid, "publication is idempotent per run");
  const meta = await call("GET", app(`orgs/${orgA}/versions/${draftVid}/meta`), { as: U.craA });
  assert.equal(meta.status, 200);
  assert.match(meta.data.notice, /Not approved, issued, released or transmitted/);
  const items = Object.fromEntries(meta.data.meta.assessment.items.map((i) => [i.item, i]));
  assert.equal(items["reply route"].attention, "verified_but_omitted");
  assert.equal(items["signature"].attention, "owner_action");
  assert.deepEqual(items["visit date"].documentCheck, { status: "text_present", parts: ["body"] });
  assert.deepEqual(meta.data.meta.assessment.partsRead, ["body"]);
  assert.equal(meta.data.meta.proposalSha256, proposal.sha256);
  assert.ok(meta.data.meta.writerInstructions?.version);
  // Personal: nobody else in the project sees it, whatever their role.
  for (const who of ["craA2", "pm", "craB", "admin"]) assert.equal((await call("GET", app(`orgs/${orgA}/versions/${draftVid}/meta`), { as: U[who] })).status, 404, who);
  const ws = await call("GET", app(`orgs/${orgA}/workspace`), { as: U.craA });
  assert.ok(ws.data.drafts.some((x) => x.version_id === draftVid && x.needsAttention === true));
});

await test("draft export is audited and labelled as a draft; content review is not approval", async () => {
  const ex = await call("GET", app(`orgs/${orgA}/versions/${draftVid}/export`), { as: U.craA });
  assert.equal(ex.status, 200);
  assert.match(decodeURIComponent(ex.headers.get("content-disposition")), /DRAFT - visit-confirmation\.docx/);
  assert.match(ex.headers.get("x-mira-status"), /Draft for review/);
  // A source document cannot be "exported" as a draft.
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${docs.template.versionId}/export`), { as: U.craA })).status, 403);
  assert.equal((await call("POST", app(`orgs/${orgA}/versions/${draftVid}/review`), { as: U.craA, body: { note: "Checked the ledger; route still open." } })).status, 200);
  const audit = await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.pm });
  const actions = audit.data.events.map((e) => e.action);
  for (const a of ["draft.export_attempt", "draft.export", "draft.content_review", "draft.publish", "execution.confirmation_required", "execution.admitted", "execution.duplicate", "conversation.create"]) assert.ok(actions.includes(a), a);
  assert.ok(!actions.includes("approval") && !actions.includes("release"));
  // CRAs cannot read project audit; organization admins read metadata only.
  assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.craA })).status, 403);
  const orgAudit = await call("GET", app(`orgs/${orgA}/audit`), { as: U.admin });
  assert.equal(orgAudit.status, 200); assert.ok(orgAudit.data.events.every((e) => !("detail" in e)));
});

await test("sharing promotes to the narrowest source scope: site 01 members see it, site 02 does not", async () => {
  assert.equal((await call("POST", app(`orgs/${orgA}/documents/${draftDid}/share`), { as: U.craA2 })).status, 404);
  const s = await call("POST", app(`orgs/${orgA}/documents/${draftDid}/share`), { as: U.craA });
  assert.equal(s.status, 200); assert.deepEqual(s.data.scope, { kind: "site", siteId: sA });
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${draftVid}/meta`), { as: U.craA2 })).status, 200);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${draftVid}/meta`), { as: U.craB })).status, 404);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${draftVid}/meta`), { as: U.pm })).status, 200);
});

await test("usage is attributed per run to organization, project, user and conversation", async () => {
  const u = await call("GET", app(`orgs/${orgA}/projects/${P1}/usage`), { as: U.pm });
  assert.ok(u.data.rows.some((r) => r.user_id === id.craA && r.role === "writer"));
  assert.ok(u.data.rows.some((r) => r.user_id === id.craA && r.role === "think"));
  const mine = await call("GET", app(`orgs/${orgA}/projects/${P1}/usage`), { as: U.craA });
  assert.ok(mine.data.rows.every((r) => !("user_id" in r)));
});

await test("unblinding: only a delegated authority grants it, never to itself; PM status alone is not enough", async () => {
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/unblinded`), { as: U.pm, body: { userId: id.craA2, on: true } })).status, 403);
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/unblinding-authority`), { as: U.admin, body: { userId: id.pm, on: true } })).status, 403);
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/unblinding-authority`), { as: U.owner, body: { userId: id.pm, on: true } })).status, 200);
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/unblinded`), { as: U.pm, body: { userId: id.pm, on: true } })).status, 403);
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/unblinded`), { as: U.pm, body: { userId: id.craA2, on: true } })).status, 200);
  const b = await upload(U.craA2, "allocation.md", new TextEncoder().encode("synthetic allocation"), { blinded: "true", scope: "site", siteId: sA });
  assert.equal(b.status, 201);
  for (const who of ["craA", "pm"]) assert.equal((await call("GET", app(`orgs/${orgA}/versions/${b.data.versionId}/content`), { as: U[who] })).status, 404, who);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${b.data.versionId}/content`), { as: U.craA2 })).status, 200);
});

// ---- the original-document reader in product conversations (the real DocumentAgent reader, a fake container) ---------------------------
const { DocumentAgent } = await import("../src/agents/document-agent.ts");
const { modeVars } = await import("./lib/mode-vars.mjs");
const { readFile } = await import("node:fs/promises");
const probeHashes = (await Promise.all(["read-original.py", "reader-launch.py", "reader-requirements.txt", "reader-system.txt"]
  .map(async (n) => sha(await readFile(new URL(`../src/runtime/${n}`, import.meta.url)))))).join("\n");
function productReader(caseIdForTurn) {
  const runId = `think-${crypto.randomUUID()}`;
  const store = new Map(), starts = [], staged = [];
  const isParser = (c) => c[0] === "/usr/bin/timeout";
  const container = {
    running: false, images: { reader: `registry.cloudflare.com/${"a".repeat(32)}/mira-reader@sha256:${"b".repeat(64)}` },
    start(o) { starts.push(o); this.running = true; }, async setInactivityTimeout() {}, async destroy() { this.running = false; },
    async inspect() { return this.running ? { image: this.images.reader } : null; },
    async exec(command) {
      const out = command.at(-1) === "--probe" ? probeHashes
        : command[0] === "/usr/bin/sha256sum" ? command.slice(2).map((p) => `${p.split("/").at(-1).split(".")[0]}  ${p}`).join("\n")
        : JSON.stringify({ location: "Sheet Log!A1:B2", text: "synthetic cell text", limitations: "values only", truncated: false });
      return { stdout: new Response(out).body, stderr: new Response("").body, stdin: new WritableStream({ write: (c) => staged.push(Buffer.from(c)) }),
        exitCode: Promise.resolve(0), async output() { return { stdout: new TextEncoder().encode(out).buffer, exitCode: 0 }; } };
    }
  };
  const kv = { get: async (k) => structuredClone(store.get(k)), put: async (k, v) => store.set(k, structuredClone(v)) };
  const ctx = { id: { name: `reader-${runId}`, toString: () => "a".repeat(64) }, container, exports: {}, waitUntil() {},
    storage: { ...kv, transaction: (fn) => fn(kv) } };
  const think = modeVars("think", { workspace: true, model: "openai/gpt-6-luna", byokAlias: "stub", capUsd: 0.30, experimentId: "test" });
  const renv = { ...env, ...think, MIRA_THINK_ORIGINALS_ENABLED: "true" };
  const { workspaceProfile } = globalThis.__wp;
  const booked = { runId, role: "think", task: "clinical-workspace", settled: false, reservedUsd: workspaceProfile(renv).requestUsd, unreconciled: false };
  renv.CaseLedger = { getByName: (n) => ({ view: async () => n === caseIdForTurn ? { ...(await env.CaseLedger.getByName(n).view()), runs: [booked] } : { runs: [booked] } }) };
  const agent = new DocumentAgent(ctx, renv);
  let ordinal = 0;
  const read = (file, input) => agent.readOriginalForTurn({ caseId: caseIdForTurn, runId, sourceName: file.name, sha256: file.sha256, ordinal: ++ordinal,
    deadlineAt: Date.now() + 30_000, input });
  return { read, starts, staged };
}
globalThis.__wp = await import("../src/runtime/think-accounting.ts");

let readerConv, readerCase, logXlsx, armPdf;
await test("reader: a product conversation reads its exact authorized registry original (XLSX) through the existing reader", async () => {
  logXlsx = (await upload(U.craA2, "site-a-log.xlsx", new TextEncoder().encode("synthetic xlsx bytes"), { scope: "site", siteId: sA })).data;
  armPdf = (await upload(U.craA2, "arm-list.pdf", new TextEncoder().encode("synthetic pdf bytes"), { scope: "site", siteId: sA, blinded: "true" })).data;
  const r = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "Reader", versionIds: [docs.template.versionId, logXlsx.versionId, armPdf.versionId] } });
  assert.equal(r.status, 201); readerConv = r.data.conversationId;
  readerCase = (await call("GET", app(`orgs/${orgA}/conversations/${readerConv}`), { as: U.craA2 })).data.conversation.caseId;
  const files = (await env.CaseLedger.getByName(readerCase).view()).files;
  const xlsx = files.find((f) => f.name === "site-a-log.xlsx");
  assert.ok(xlsx.key.startsWith(`org/${orgA}/d/${logXlsx.documentId}/${logXlsx.versionId}/`));
  const { read, starts, staged } = productReader(readerCase);
  const out = await read(xlsx, { source: "document-02", sheet: "Log", range: "A1:B2" });
  assert.equal(out.executed, true, JSON.stringify(out));
  assert.equal(out.reading?.text, "synthetic cell text");
  assert.equal(starts.length, 1); assert.equal(starts[0].enableInternet, false);
  assert.ok(staged.some((b) => b.equals(Buffer.from("synthetic xlsx bytes"))), "the exact registry bytes were staged");
});

await test("reader: refused before any container start for non-sources, revoked site access, revoked unblinding and locked conversations", async () => {
  const files = (await env.CaseLedger.getByName(readerCase).view()).files;
  const pdf = files.find((f) => f.name === "arm-list.pdf"), xlsx = files.find((f) => f.name === "site-a-log.xlsx");
  // A file that is not a source of this conversation (another site's document, or a Studio upload) is never readable here.
  for (const foreign of [{ name: "visit-notes-02.md", sha256: docs.notesB.sha256 }, { name: "source.pdf", sha256: "c".repeat(64) }]) {
    const { read, starts } = productReader(readerCase);
    const out = await read(foreign, { source: "document-01" });
    assert.equal(out.executed, false); assert.equal(starts.length, 0);
  }
  // Blinding: when the unblinded grant is removed, the blinded original is refused at the reader boundary (re-checked, not cached).
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/unblinded`), { as: U.pm, body: { userId: id.craA2, on: false } })).status, 200);
  { const { read, starts } = productReader(readerCase);
    const out = await read(pdf, { source: "document-03", page: 1 });
    assert.equal(out.executed, false); assert.match(out.detail, /outside the authorized product scope/); assert.equal(starts.length, 0); }
  // ...and so is every other source of that conversation (its context includes revoked material).
  { const { read, starts } = productReader(readerCase);
    const out = await read(xlsx, { source: "document-02", sheet: "Log" });
    assert.equal(out.executed, false); assert.equal(starts.length, 0); }
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/unblinded`), { as: U.pm, body: { userId: id.craA2, on: true } })).status, 200);
  // Site assignment removed: the site document is refused.
  await call("POST", app(`orgs/${orgA}/sites/${sA}/assignments`), { as: U.pm, body: { userId: id.craA2, on: false } });
  { const { read, starts } = productReader(readerCase);
    const out = await read(xlsx, { source: "document-02", sheet: "Log" });
    assert.equal(out.executed, false); assert.match(out.detail, /outside the authorized product scope/); assert.equal(starts.length, 0); }
  await call("POST", app(`orgs/${orgA}/sites/${sA}/assignments`), { as: U.pm, body: { userId: id.craA2, on: true } });
  // Deleted conversation: refused even though access is back.
  assert.equal((await call("DELETE", app(`orgs/${orgA}/conversations/${readerConv}`), { as: U.craA2 })).status, 200);
  { const { read, starts } = productReader(readerCase);
    const out = await read(xlsx, { source: "document-02", sheet: "Log" });
    assert.equal(out.executed, false); assert.equal(starts.length, 0); }
});

await test("revocation: removing a site assignment locks the conversation for good and hides derived drafts", async () => {
  assert.equal((await call("POST", app(`orgs/${orgA}/sites/${sA}/assignments`), { as: U.pm, body: { userId: id.craA, on: false } })).status, 200);
  const v = await call("GET", app(`orgs/${orgA}/conversations/${conv}`), { as: U.craA });
  assert.equal(v.status, 409); assert.match(v.data.reason, /source/);
  assert.equal((await call("POST", app(`orgs/${orgA}/conversations/${conv}/ask`), { as: U.craA, body: { text: "and now?" } })).status, 409);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${draftVid}/meta`), { as: U.craA })).status, 404, "a derived draft follows its sources' access");
  // Re-assignment does not reopen the old context.
  await call("POST", app(`orgs/${orgA}/sites/${sA}/assignments`), { as: U.pm, body: { userId: id.craA, on: true } });
  assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${conv}`), { as: U.craA })).status, 409);
});

await test("organization removal ends all access; conversation deletion removes it from every product view", async () => {
  const c2 = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "temp", versionIds: [docs.template.versionId] } });
  assert.equal(c2.status, 201);
  assert.equal((await call("DELETE", app(`orgs/${orgA}/conversations/${c2.data.conversationId}`), { as: U.craA })).status, 404);
  assert.equal((await call("DELETE", app(`orgs/${orgA}/conversations/${c2.data.conversationId}`), { as: U.craA2 })).status, 200);
  assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${c2.data.conversationId}`), { as: U.craA2 })).status, 404);
  assert.ok(!(await call("GET", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2 })).data.conversations.some((c) => c.id === c2.data.conversationId));
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${id.craB}/status`), { as: U.admin, body: { status: "removed" } })).status, 200);
  assert.equal((await call("GET", app(`orgs/${orgA}/workspace`), { as: U.craB })).status, 403);
  assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}/documents`), { as: U.craB })).status, 404);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${docs.notesB.versionId}/content`), { as: U.craB })).status, 404);
});

await test("the product page is served with a strict policy and no secret", async () => {
  const r = await call("GET", "/app");
  assert.equal(r.status, 200); assert.match(r.headers.get("content-security-policy"), /default-src 'none'/);
  const js = new TextDecoder().decode((await call("GET", "/app/app.js")).data);
  assert.ok(!/innerHTML/.test(js) && !/token/i.test(js.replace(/x-mira-app/g, "")));
});


// =========================================================================================================================================
// PF-01..PF-11 regressions (independent review of f4d29b8). Each reproduces the reviewer's failure scenario against the corrected code.
// =========================================================================================================================================
const projectAudit = async () => (await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.pm })).data.events;
/** A new conversation of `as` with a ready proposal (empty contract with a rationale unless given) and its displayed execution contract. */
async function readyConversation(as, versionIds, contract = { requiredContent: [], requiredContentRationale: "a free-form note; no field is mandated" }) {
  const r = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as, body: { title: "pf", versionIds } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const cid = r.data.conversationId;
  const cs = (await call("GET", app(`orgs/${orgA}/conversations/${cid}`), { as })).data.conversation.caseId;
  const L = env.CaseLedger.getByName(cs);
  const run = `think-${crypto.randomUUID()}`;
  assert.ok((await L.reserve({ runId: run, role: "think", label: "turn", task: "clinical-workspace" }, { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.01 })).ok);
  const snapshot = (await L.view()).files.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role, inspected: true }));
  const pr = await L.proposeDocument(run, { instructions: "Write a short synthetic note.", output: "note.docx", files: snapshot.map((f) => f.name), previousProposal: null, template: null, ...contract }, snapshot);
  await L.settle(run, { costUsd: 0.001, started: true, outcome: "answered" });
  if (pr.error) return { cid, caseId: cs, error: pr.error };
  const v = (await call("GET", app(`orgs/${orgA}/conversations/${cid}`), { as })).data;
  const p = v.proposals.at(-1);
  return { cid, caseId: cs, proposal: p, pid: p.proposalId ?? p.runId, execution: p.execution };
}
const startBody = (x) => ({ sha256: x.proposal.sha256, reviewed: true, contractSha256: x.execution.sha256 });
const assign = (userId, on) => call("POST", app(`orgs/${orgA}/sites/${sA}/assignments`), { as: U.pm, body: { userId, on } });

await test("PF-01: an organization export never includes private conversations, unreadable project content or their audit details", async () => {
  assert.equal((await call("GET", app(`orgs/${orgA}/export`), { as: U.admin })).status, 403);
  const ex = await call("GET", app(`orgs/${orgA}/export`), { as: U.owner });
  assert.equal(ex.status, 200);
  const text = JSON.stringify(ex.data);
  // The owner is not a member of P1: none of its documents, versions, drafts, reviews, Writer notes or assessments; no one else's conversation.
  for (const needle of [docs.notesA.versionId, docs.template.versionId, draftVid, conv, caseId, "visit-notes-01.md", "Checked the ledger", "assessment"]) {
    assert.ok(!text.includes(needle), `export leaks ${needle}`);
  }
  assert.ok(ex.data.tables.audit.filter((e) => e.project_id === P1).every((e) => e.detail === null), "no P1 audit detail");
  assert.match(ex.data.boundary, /what the exporting owner can read/);
  assert.ok(ex.data.tables.members.length > 0 && ex.data.tables.projects.length >= 2, "organization structure is exported");
});

await test("PF-02: raw storage keys and inconclusive ownership never open product content through operator or agent paths", async () => {
  const { inputBoundary } = await import("../src/agents/document-agent.ts");
  const src = (await env.CaseLedger.getByName(caseId).view()).files[0];
  // Route: a direct task may stage only operator uploads, never a product registry key.
  const direct = await call("POST", "/api/tasks", { bearer: "admin-token", body: { task: "custom-document-task", instructions: "x", inputs: [{ name: src.name, key: src.key }] } });
  assert.equal(direct.status, 400);
  // Agent input-loading layer: the same boundary, decided from the run's own case record.
  const none = await inputBoundary(env, undefined);
  assert.equal(none.allows(src.key), false); assert.equal(none.allows(`inputs/${crypto.randomUUID()}/a.md`), true);
  const tenant = await inputBoundary(env, caseId);
  assert.equal(tenant.allows(src.key), true);
  assert.equal(tenant.allows(`org/${orgA}/d/${docs.notesB.documentId}/${docs.notesB.versionId}/visit-notes-02.md`), false);
  assert.equal(tenant.allows(`studio/case-${crypto.randomUUID()}/inputs/x.md`), false);
  assert.equal(tenant.allows(`runs/${crypto.randomUUID()}/artifacts/x.docx`), false);
  const studio = (await call("POST", "/api/studio/cases", { bearer: "studio-token", body: { title: "studio" } })).data.id;
  const sb = await inputBoundary(env, studio);
  assert.equal(sb.allows(src.key), false, "a Studio case cannot stage a product source"); assert.equal(sb.allows(`studio/${studio}/inputs/a.md`), true);
  // Ownership that cannot be established fails closed (503), never as "not a tenant".
  const orig = env.CaseLedger.getByName;
  env.CaseLedger.getByName = (n) => n === caseId ? { tenancy: async () => { throw new Error("unavailable"); }, view: async () => { throw new Error("unavailable"); } } : orig(n);
  try {
    assert.equal((await inputBoundary(env, caseId)).ok, false);
    assert.equal((await call("GET", `/api/admin/ledger/${caseId}`, { bearer: "admin-token" })).status, 503);
    assert.equal((await call("POST", "/api/admin/case-purge", { bearer: "admin-token", body: { caseId, confirm: caseId } })).status, 503);
    assert.equal((await call("POST", "/api/admin/reconcile", { bearer: "admin-token", body: { caseId, runId: crypto.randomUUID(), costUsd: 0, reason: "r".repeat(12), evidence: "e".repeat(12) } })).status, 503);
    assert.equal((await call("POST", "/api/project/ask", { bearer: "admin-token", body: { study: caseId, text: "x" } })).status, 503);
    assert.equal((await call("GET", `/api/admin/think/${caseId}/requests`, { bearer: "admin-token" })).status, 503);
  } finally { env.CaseLedger.getByName = orig; }
  const runId = writer.started[0].runId, origAgent = env.DocumentAgent.getByName;
  env.DocumentAgent.getByName = (n) => n === runId ? { status: async () => { throw new Error("unavailable"); } } : origAgent(n);
  try { assert.equal((await call("GET", `/api/tasks/${runId}`, { bearer: "admin-token" })).status, 503); }
  finally { env.DocumentAgent.getByName = origAgent; }
  // A product run (its record carries the case) stays hidden from every operator run route.
  assert.equal((await call("GET", `/api/tasks/${runId}`, { bearer: "admin-token" })).status, 404);
});

await test("PF-03: revoke-then-restore between requests locks durably; admission, dispatch and delivery re-check authorization", async () => {
  // Revoke and restore with no request in between: the conversation is locked at the revocation itself.
  const x = await readyConversation(U.craA2, [docs.template.versionId, docs.notesA.versionId]);
  await assign(id.craA2, false); await assign(id.craA2, true);
  assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).status, 409, "the revoke-then-restore sequence left the conversation open");
  const store = env.MiraOrganization.getByName(orgA);
  assert.equal((await store.agentAccess(id.craA2, x.cid, { purpose: "writer.admit" })).ok, false);
  assert.equal((await store.agentAccess(id.craA2, x.cid, { purpose: "think.stage" })).ok, false);

  // Revocation committed during the admission's own awaits (after the route's access check): nothing is reserved or dispatched.
  const y = await readyConversation(U.craA2, [docs.template.versionId, docs.notesA.versionId]);
  const before = writer.started.length;
  think.onEvidence = async () => { think.onEvidence = null; await assign(id.craA2, false); };
  const r = await call("POST", app(`orgs/${orgA}/conversations/${y.cid}/production/${y.pid}`), { as: U.craA2, body: startBody(y) });
  assert.equal(r.status, 409, JSON.stringify(r.data)); assert.equal(writer.started.length, before, "no dispatch after revocation");
  assert.ok(!(await env.CaseLedger.getByName(y.caseId).view()).runs.some((run) => run.role === "writer"), "no reservation after revocation");
  await assign(id.craA2, true);

  // Revocation committed while the run is being dispatched: the run is cancelled through its abort path and nothing is delivered.
  const z = await readyConversation(U.craA2, [docs.template.versionId, docs.notesA.versionId]);
  writer.onStart = async () => { writer.onStart = null; await assign(id.craA2, false); };
  const d = await call("POST", app(`orgs/${orgA}/conversations/${z.cid}/production/${z.pid}`), { as: U.craA2, body: startBody(z) });
  assert.equal(d.status, 409, JSON.stringify(d.data)); assert.equal(d.data.cancellation, "requested");
  assert.ok(writer.aborts.includes(writer.started.at(-1).runId), "the dispatched run was cancelled");
  await assign(id.craA2, true);

  // Revocation committed while an ask is being admitted: the response is suppressed (the turn's own staging is refused separately).
  const w = await readyConversation(U.craA2, [docs.template.versionId, docs.notesA.versionId]);
  think.onAsk = async () => { think.onAsk = null; await assign(id.craA2, false); };
  assert.equal((await call("POST", app(`orgs/${orgA}/conversations/${w.cid}/ask`), { as: U.craA2, body: { text: "go", key: "k" } })).status, 409);
  await assign(id.craA2, true);
});

await test("PF-04: draft bytes only through the audited export, verified against the registered version; reviewers get a read-only view", async () => {
  // craA2 can read the shared draft and holds draft.export.
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${draftVid}/content`), { as: U.craA2 })).status, 403, "the plain content path never serves a draft");
  const ok = await call("GET", app(`orgs/${orgA}/versions/${draftVid}/export`), { as: U.craA2 });
  assert.equal(ok.status, 200); assert.match(decodeURIComponent(ok.headers.get("content-disposition")), /DRAFT - /);
  assert.equal(sha(ok.data), ok.headers.get("x-mira-sha256"));
  // Same-size substituted bytes are refused and recorded as a failed export, not as an issued one.
  const key = [...R2.keys()].find((k) => k.startsWith(`org/${orgA}/d/${draftDid}/${draftVid}/`));
  const saved = R2.get(key); const forged = saved.b.slice(); forged[forged.length - 30] ^= 0xff;
  R2.set(key, { ...saved, b: forged });
  const bad = await call("GET", app(`orgs/${orgA}/versions/${draftVid}/export`), { as: U.craA2 });
  R2.set(key, saved);
  assert.equal(bad.status, 410);
  // A reviewer without export permission: export denied (audited), read-only review text allowed.
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/members`), { as: U.pm, body: { userId: id.viewer, role: "reviewer" } })).status, 200);
  await assign(id.viewer, true);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${draftVid}/export`), { as: U.viewer })).status, 403);
  const rt = await call("GET", app(`orgs/${orgA}/versions/${draftVid}/review-text`), { as: U.viewer });
  assert.equal(rt.status, 200, JSON.stringify(rt.data)); assert.match(rt.data.parts[0].text, /Visit confirmation letter/);
  const actions = (await projectAudit()).map((e) => e.action);
  for (const a of ["draft.export_attempt", "draft.export", "draft.export_failed", "draft.export_denied", "draft.review_view"]) assert.ok(actions.includes(a), a);
});

await test("PF-05: invitation expiry and revocation hold at acceptance; Admins cannot restore Owners; grants are not restored; PM recovery", async () => {
  // Expired: refused at acceptance even when the invitation id is known.
  const inv = (await call("POST", app(`orgs/${orgA}/members`), { as: U.owner, body: { email: "late@a.test" } })).data;
  const realNow = Date.now; Date.now = () => realNow() + 8 * 24 * 3600 * 1000;
  try { assert.equal((await call("POST", app(`invitations/${orgA}/${inv.invitationId}/accept`), { as: "late@a.test", token: undefined })).status, 404); }
  finally { Date.now = realNow; }
  // Revoked: refused.
  const inv2 = (await call("POST", app(`orgs/${orgA}/members`), { as: U.owner, body: { email: "revoked@a.test" } })).data;
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${inv2.invitationId}/revoke`), { as: U.admin })).status, 200);
  assert.equal((await call("POST", app(`invitations/${orgA}/${inv2.invitationId}/accept`), { as: "revoked@a.test" })).status, 404);
  // A Directory link failure after acceptance is repaired by the next sign-in.
  const inv3 = (await call("POST", app(`orgs/${orgA}/members`), { as: U.owner, body: { email: "linkfail@a.test" } })).data;
  const dir = env.MiraDirectory.getByName("directory"); const link = dir.linkUser;
  dir.linkUser = async () => { dir.linkUser = link; throw new Error("directory unavailable"); };
  await call("POST", app(`invitations/${orgA}/${inv3.invitationId}/accept`), { as: "linkfail@a.test" }).catch(() => null);
  dir.linkUser = link;
  const me = await call("GET", app("me"), { as: "linkfail@a.test" });
  assert.ok(me.data.organizations.some((o) => o.id === orgA), "membership is discoverable after the failed link");
  // An Admin can neither remove nor reactivate an Owner (authorized on the stored role, whatever the status).
  const o2 = (await call("POST", app(`orgs/${orgA}/members`), { as: U.owner, body: { email: "owner2@a.test", orgRole: "owner" } })).data;
  assert.equal((await call("POST", app(`invitations/${orgA}/${o2.invitationId}/accept`), { as: "owner2@a.test" })).status, 200);
  const owner2 = (await call("GET", app("me"), { as: "owner2@a.test" })).data.user.id;
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${owner2}/status`), { as: U.admin, body: { status: "removed" } })).status, 403);
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${owner2}/status`), { as: U.owner, body: { status: "removed" } })).status, 200);
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${owner2}/status`), { as: U.admin, body: { status: "active" } })).status, 403);
  // Reactivation restores organization membership only: craB's project role and site assignment stay ended.
  const re = await call("POST", app(`orgs/${orgA}/members/${id.craB}/status`), { as: U.admin, body: { status: "active" } });
  assert.equal(re.status, 200); assert.equal(re.data.projectGrantsRestored, false);
  assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}`), { as: U.craB })).status, 404);
  // The sole active PM cannot be removed; the recovery path designates another PM first.
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${id.other}/status`), { as: U.admin, body: { status: "removed" } })).status, 409);
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P2}/pm`), { as: U.admin, body: { userId: id.pm } })).status, 200);
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${id.other}/status`), { as: U.admin, body: { status: "removed" } })).status, 200);
  // Operator recovery: a new owner invitation only while no active owner exists.
  assert.equal((await call("POST", `/api/admin/product/orgs/${orgA}/owner-invitation`, { bearer: "admin-token", body: { ownerEmail: "x@a.test" } })).status, 409);
});

await test("PF-06: product activity is part of the quiescence check (metadata only, fails closed); scoped recovery keeps coupled settlement", async () => {
  const L = env.CaseLedger.getByName(caseId);
  const open = crypto.randomUUID();
  assert.ok((await L.reserve({ runId: open, role: "writer", label: "w", task: "custom-document-task" }, { perRunUsd: 1, perCaseUsd: 50, minStartUsd: 0.01 })).ok);
  const a = await call("GET", "/api/admin/product/activity", { bearer: "admin-token" });
  assert.equal(a.status, 200); assert.equal(a.data.complete, true);
  assert.ok(a.data.active.some((x) => x.runId === open && x.caseId === caseId && x.state === "active"));
  assert.ok(!JSON.stringify(a.data).includes("visit"), "metadata only");
  const store = env.MiraOrganization.getByName(orgA), cases = store.activityCases;
  store.activityCases = async () => { throw new Error("unavailable"); };
  try { const f = await call("GET", "/api/admin/product/activity", { bearer: "admin-token" }); assert.equal(f.status, 503); assert.equal(f.data.complete, false); }
  finally { store.activityCases = cases; }
  // Generic reconciliation refuses product cases; scoped recovery reconciles the Writer entry (its run record is absent: not active).
  const body = { caseId, runId: open, costUsd: 0.02, reason: "lost execution record", evidence: "provider console shows no request" };
  assert.equal((await call("POST", "/api/admin/reconcile", { bearer: "admin-token", body })).status, 404);
  const rec = await call("POST", "/api/admin/product/recovery", { bearer: "admin-token", body });
  assert.equal(rec.status, 200, JSON.stringify(rec.data)); assert.equal(rec.data.kind, "writer");
  // A Think entry goes through the paired request/case/experiment settlement, never the case ledger alone.
  const t = `think-${crypto.randomUUID()}`;
  assert.equal((await call("POST", "/api/admin/product/recovery", { bearer: "admin-token", body: { ...body, runId: t } })).status, 200);
  assert.equal(think.reconciled.at(-1).runId, t); assert.equal(think.reconciled.at(-1).name, caseId);
  const { reconcileRun } = await import("../src/studio/ledger-core.ts");
  const c = { runs: [{ runId: t, role: "think", settled: true, unreconciled: true, spentUsd: null, reservedUsd: 0.1 }] };
  assert.equal(reconcileRun(c, { runId: t, costUsd: 0, reason: body.reason, evidence: body.evidence, runActive: false }, Date.now()).reason, "think_entry_requires_paired_reconciliation");
  assert.equal(reconcileRun(c, { runId: t, costUsd: 0, reason: body.reason, evidence: body.evidence, runActive: false, paired: true }, Date.now()).ok, true);
});

await test("PF-07: usage comes from the ledgers (unknown spend is never $0, deleted conversations stay attributed); blinded agent use is audited", async () => {
  const x = await readyConversation(U.craA2, [docs.template.versionId]);
  const L = env.CaseLedger.getByName(x.caseId);
  const lost = crypto.randomUUID();
  await L.reserve({ runId: lost, role: "writer", label: "w", task: "custom-document-task" }, { perRunUsd: 1, perCaseUsd: 50, minStartUsd: 0.01 });
  await L.settle(lost, { costUsd: null, started: true, outcome: "lost" });
  assert.equal((await call("DELETE", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).status, 200);
  const u = await call("GET", app(`orgs/${orgA}/projects/${P1}/usage`), { as: U.pm });
  const row = u.data.rows.find((r) => r.user_id === id.craA2 && r.role === "writer");
  assert.ok(row && row.unknownSpendRuns >= 1, JSON.stringify(u.data.rows)); assert.equal(u.data.complete, true);
  const thinkRow = u.data.rows.find((r) => r.user_id === id.craA2 && r.role === "think");
  assert.ok(thinkRow.settledUsd > 0, "settled Think spend of a deleted conversation is still attributed");
  // Blinded material actually staged for an agent is audited at that boundary.
  const pdfConv = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "b", versionIds: [armPdf.versionId] } });
  assert.equal(pdfConv.status, 201, JSON.stringify(pdfConv.data));
  const pcase = (await call("GET", app(`orgs/${orgA}/conversations/${pdfConv.data.conversationId}`), { as: U.craA2 })).data.conversation.caseId;
  const f = (await env.CaseLedger.getByName(pcase).view()).files[0];
  assert.ok((await env.MiraOrganization.getByName(orgA).agentAccess(id.craA2, pdfConv.data.conversationId, { purpose: "think.stage", sources: [{ key: f.key, sha256: f.sha256 }], audit: true })).ok);
  const ev = (await projectAudit()).find((e) => e.action === "blinded.agent_use");
  assert.ok(ev && JSON.parse(ev.detail).purpose === "think.stage");
});

await test("PF-08: confirmation binds the material settings; a changed setting needs renewed approval; abort and delete-with-active-work", async () => {
  const x = await readyConversation(U.craA2, [docs.template.versionId]);
  // Changing a material setting (the Writer's per-run limit) after the contract was shown invalidates the confirmation.
  const saved = env.MIRA_BUDGET_RUN_USD; env.MIRA_BUDGET_RUN_USD = "0.90";
  try {
    const changed = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${x.pid}`), { as: U.craA2, body: startBody(x) });
    assert.equal(changed.status, 409); assert.equal(changed.data.stale, true); assert.equal(changed.data.execution.contract.limits.perRunUsd, 0.9);
  } finally { env.MIRA_BUDGET_RUN_USD = saved; }
  const ok = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${x.pid}`), { as: U.craA2, body: startBody(x) });
  assert.equal(ok.status, 202, JSON.stringify(ok.data));
  const run = (await env.CaseLedger.getByName(x.caseId).view()).runs.find((r) => r.runId === ok.data.runId);
  assert.equal(run.audit.approval.by, id.craA2); assert.equal(run.audit.approval.contractSha256, x.execution.sha256);
  // Abort from Product (the existing cancellation), then deletion with active work cancels it and records what happened.
  assert.equal((await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/runs/${ok.data.runId}/abort`), { as: U.craA2 })).status, 200);
  assert.ok(writer.aborts.includes(ok.data.runId));
  const n = writer.aborts.length;
  const del = await call("DELETE", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 });
  assert.equal(del.status, 200); assert.ok(del.data.activeWork.writer.some((w) => w.runId === ok.data.runId)); assert.ok(writer.aborts.length > n);
  const actions = (await projectAudit()).map((e) => e.action);
  for (const a of ["execution.admitted", "execution.confirmation_required", "execution.abort", "conversation.delete_work"]) assert.ok(actions.includes(a), a);
});

await test("PF-09: the reviewer's substituted-value and empty-contract reproductions need attention; product proposals declare a contract", async () => {
  // Reproduction 1: approved research@..., the Writer reports (and the document contains) frontdesk@...: no longer text_present / all clear.
  const spec = [{ item: "reply email", basis: "specified", value: "research@example.invalid" }];
  const sub = assessRequiredContent(spec, JSON.stringify({ items: [{ item: "reply email", status: "included", value: "frontdesk@example.invalid" }] }),
    [{ part: "body", text: "Reply to frontdesk@example.invalid" }], { staged: [] });
  assert.equal(sub.needsAttention, true); assert.equal(sub.items[0].attention, "value_conflict"); assert.deepEqual(sub.items[0].documentCheck, { status: "text_absent" });
  // Reproduction 2: no items and no ledger is not an all-clear; neither is a missing contract.
  assert.equal(assessRequiredContent([], null, [{ part: "body", text: "x" }]).needsAttention, true);
  const emptyValid = assessRequiredContent([], JSON.stringify({ items: [] }), [{ part: "body", text: "x" }]);
  assert.equal(emptyValid.contract.status, "empty_unjustified"); assert.equal(emptyValid.needsAttention, true);
  assert.equal(assessRequiredContent(undefined, JSON.stringify({ items: [] }), [{ part: "body", text: "x" }]).needsAttention, true);
  // A justified empty contract with a valid ledger can pass the automated check (human review is still required).
  const justified = assessRequiredContent([], JSON.stringify({ items: [] }), [{ part: "body", text: "x" }], { rationale: "free-form note" });
  assert.equal(justified.needsAttention, false); assert.equal(justified.contract.status, "none_required");
  assert.ok(justified.limitations.some((l) => /does not prove that every requirement/.test(l)));
  // Contradictory entries, unstaged sources and basis-specific gaps are flagged.
  const route = [{ item: "route", basis: "to_resolve_from_sources", sources: ["a.md"] }];
  const entry = (value, file = "a.md") => ({ item: "route", status: "included", value, verifiedInSources: true, sources: [{ file }] });
  const two = assessRequiredContent(route, JSON.stringify({ items: [entry("Desk A 1234"), entry("Desk B 5678")] }), [{ part: "body", text: "Desk A 1234" }], { staged: ["a.md"] });
  assert.ok(two.items[0].issues.includes("ledger_conflict"));
  const unstaged = assessRequiredContent(route, JSON.stringify({ items: [entry("Desk A 1234", "z.md")] }), [{ part: "body", text: "Desk A 1234" }], { staged: ["a.md"] });
  assert.equal(unstaged.items[0].attention, "source_unverified");
  const { contractIssues } = await import("../src/studio/required-content.ts");
  assert.equal(contractIssues([{ item: "x", basis: "specified" }], null, []).length, 1);
  assert.equal(contractIssues([{ item: "x", basis: "to_resolve_from_sources", sources: ["nope.md"] }], null, ["a.md"]).length, 1);
  // A product proposal without a declared contract (or an empty one without a rationale) is refused when it is saved.
  const missing = await readyConversation(U.craA2, [docs.template.versionId], {});
  assert.match(missing.error ?? "", /required-content contract/);
  const empty = await readyConversation(U.craA2, [docs.template.versionId], { requiredContent: [] });
  assert.match(empty.error ?? "", /rationale/);
});

await test("PF-10: deleted, instruction and hidden text is not visible text; inspection is bounded and incompleteness is reported", async () => {
  const xml = `<w:document><w:body><w:p><w:r><w:t>Kept</w:t></w:r><w:del><w:r><w:delText>gone@example.invalid</w:delText></w:r></w:del>` +
    `<w:del><w:r><w:t>alsogone@example.invalid</w:t></w:r></w:del><w:r><w:instrText>HYPERLINK "mailto:field@example.invalid"</w:instrText></w:r>` +
    `<w:r><w:rPr><w:vanish/></w:rPr><w:t>hidden@example.invalid</w:t></w:r><w:r><w:rPr><w:vanish w:val="false"/></w:rPr><w:t xml:space="preserve"> shown</w:t></w:r>` +
    `<w:ins><w:r><w:t xml:space="preserve"> inserted</w:t></w:r></w:ins><w:r><w:t>&#65;&amp;B</w:t></w:r></w:p></w:body></w:document>`;
  const r = await docxParts(zip({ "word/document.xml": xml }));
  assert.equal(r.parts[0].text.trim(), "Kept shown insertedA&B");
  for (const v of ["gone@", "alsogone@", "field@", "hidden@"]) assert.ok(!r.parts[0].text.includes(v), v);
  // Bounded: a part over the per-part limit (or past the aggregate limit) is skipped and recorded.
  const { DOCX_LIMITS } = await import("../src/product/docx-text.ts");
  const big = zip({ "word/document.xml": "<w:document><w:body><w:p><w:r><w:t>Body text</w:t></w:r></w:p></w:body></w:document>",
    "word/footer1.xml": `<w:ftr><w:p><w:r><w:t>${"A".repeat(50_000)} research@example.invalid</w:t></w:r></w:p></w:ftr>` });
  const lim = await docxParts(big, { ...DOCX_LIMITS, expandedPart: 10_000 });
  assert.equal(lim.complete, false); assert.equal(lim.skipped[0].name, "word/footer1.xml");
  assert.equal((await docxParts(big, { ...DOCX_LIMITS, expandedTotal: 10_000 })).complete, false);
  // A value that is only in a skipped part is "not found in the inspected parts", never absent.
  const a = assessRequiredContent([{ item: "email", basis: "specified", value: "research@example.invalid" }],
    JSON.stringify({ items: [{ item: "email", status: "included", value: "research@example.invalid" }] }), lim.parts, { inspection: { complete: lim.complete, skipped: lim.skipped } });
  assert.equal(a.items[0].documentCheck.status, "not_found_in_inspected"); assert.equal(a.needsAttention, true);
  // A falsely small declared size cannot bypass the streamed limit.
  const lie = Buffer.from(big); const cdAt = lie.lastIndexOf(Buffer.from("word/footer1.xml")) - 46;
  lie.writeUInt32LE(10, cdAt + 24);
  const lied = await docxParts(new Uint8Array(lie), { ...DOCX_LIMITS, expandedPart: 10_000 });
  assert.equal(lied.complete, false); assert.match(lied.skipped[0].reason, /size limit/);
});

await test("PF-11: explicit product presets pass the local configuration contract; incompatible recipes and code below the floor are refused", async () => {
  const { productConfigIssues, violations, PRODUCT_ROLLBACK_FLOOR } = await import("./lib/mode-vars.mjs");
  const { PRODUCT_ISOLATION_LEVEL } = await import("../src/runtime/execution-policy.ts");
  assert.ok(PRODUCT_ISOLATION_LEVEL >= PRODUCT_ROLLBACK_FLOOR);
  const opts = { experimentId: "pf", capUsd: 0.30, model: "openai/gpt-6-luna", byokAlias: "stub" };
  const echo = modeVars("product-echo"), pthink = modeVars("product-think", opts), plive = modeVars("product-live", { ...opts, writerRunUsd: 1, writerCaseUsd: 2 });
  assert.deepEqual(productConfigIssues("product-echo", echo), []);
  assert.deepEqual(productConfigIssues("product-think", pthink), []);
  assert.deepEqual(productConfigIssues("product-live", plive), []);
  assert.equal(pthink.MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED, "true"); assert.equal(pthink.MIRA_EXECUTION_POLICY, "per-role"); assert.equal(pthink.MIRA_RUNTIME, "echo");
  assert.equal(plive.MIRA_RUNTIME, "claude"); assert.equal(plive.MIRA_BUDGET_RUN_USD, "1");
  assert.throws(() => modeVars("product-live", opts), /writer-run-usd/);
  // The reviewer's recipe: a Think workspace without the proposal tool, under the legacy policy, cannot pass as the product configuration.
  const issues = productConfigIssues("product-think", modeVars("think", { ...opts, workspace: true, originals: true }));
  assert.ok(issues.some((i) => /DOCUMENT_PRODUCTION/.test(i)) && issues.some((i) => /EXECUTION_POLICY/.test(i)), JSON.stringify(issues));
  // Status checks: the floor applies in every mode, and a legacy mode never verifies under the per-role policy.
  const status = (over = {}) => ({ runtime: "echo", paidExecution: false, thinkEnabled: false, runtimeFlags: { runtime: "echo", paid: "false", think: "false" },
    executionPolicy: "legacy", productIsolation: PRODUCT_ISOLATION_LEVEL, ...over });
  assert.deepEqual(violations("echo", status(), { productFloor: true }), []);
  assert.ok(violations("echo", status({ productIsolation: undefined }), { productFloor: true }).some((v) => /rollback floor/.test(v)));
  assert.ok(violations("product-think", status({ productIsolation: 1 })).some((v) => /rollback floor/.test(v)));
  assert.equal(modeVars("echo").MIRA_EXECUTION_POLICY, undefined, "the legacy echo recipe is unchanged");
  assert.ok(violations("echo", status({ executionPolicy: "per-role" })).some((v) => /policy/.test(v)));
  assert.deepEqual(violations("product-echo", status()), []);
  // The Worker status under the product-think variables reports the proposal tool, the policy and the isolation level.
  const { studioConfig } = await import("../src/studio/api.ts");
  const s = studioConfig({ ...env, ...pthink, AI_GATEWAY_ID: "g", AI: {} });
  assert.equal(s.executionPolicy, "per-role"); assert.equal(s.productIsolation, PRODUCT_ISOLATION_LEVEL); assert.equal(s.thinkDocumentProductionEnabled, true);
});

await test("matrix H: run provenance records the configured billing route", async () => {
  const { billingRoute } = await import("../src/agents/document-agent.ts");
  assert.equal(billingRoute({ MIRA_RUNTIME: "echo" }), "none_echo");
  assert.equal(billingRoute({ MIRA_RUNTIME: "claude", CLOUDFLARE_ACCOUNT_ID: "a", AI_GATEWAY_ID: "g", AI_GATEWAY_TOKEN: "t" }), "ai_gateway_stored_key_or_unified_billing");
  assert.equal(billingRoute({ MIRA_RUNTIME: "claude", CLOUDFLARE_ACCOUNT_ID: "a", AI_GATEWAY_ID: "g", AI_GATEWAY_TOKEN: "t", MIRA_BYOK_ALIAS: "k" }), "ai_gateway_byok_alias");
  assert.equal(billingRoute({ MIRA_RUNTIME: "claude", ANTHROPIC_API_KEY: "x" }), "direct_api_key");
});

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
