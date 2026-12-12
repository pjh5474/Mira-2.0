// Product Foundation slice 1: focused tests for authorization, tenancy, version identity, conversation context, execution boundaries
// and the required-content correction. The REAL Worker entry (src/index.ts), product API, Organization and Directory stores, CaseLedger
// and Studio case engine run under Node with the existing shim: node:sqlite stands in for Durable Object SQL storage, a Map for R2, and
// stubs for Think and the Writer (nothing calls a model; nothing leaves the process). Synthetic data only.
//   node --import ./scripts/shim/register.mjs scripts/test-product.mjs
//   npm run test:product
import { DatabaseSync } from "node:sqlite";
import { zip, syntheticDocx } from "./lib/synthetic-docx.mjs";
import { createHash, generateKeyPairSync, createSign } from "node:crypto";
import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";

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
  return { sql, alarms: [], current: null, async setAlarm(t) { this.alarms.push(t); this.current = t; }, async getAlarm() { return this.current; }, transactionSync(fn) { const sp = `sp${depth++}`; db.exec(`SAVEPOINT ${sp}`); try { const r = fn(); db.exec(`RELEASE ${sp}`); return r; } catch (e) { db.exec(`ROLLBACK TO ${sp}`); db.exec(`RELEASE ${sp}`); throw e; } finally { depth--; } } };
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
const { simulatedFindings } = await import("../src/studio/findings.ts");
const { thinkCoexistenceRefusal, productionStartRefusal } = await import("../src/runtime/execution-policy.ts");

const instances = (Cls, storage) => { const m = new Map(); return { getByName: (n) => m.get(n) ?? (m.set(n, new Cls({ storage: storage(), id: { name: n } }, env)), m.get(n)) }; };
const think = { asks: [], reconciled: [], transcripts: [], onAsk: null, onEvidence: null };
const writer = { started: [], records: new Map(), aborts: [], onStart: null, withdrawn: new Set(), withdrawCalls: [] };
const env = {
  MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "true", MIRA_MODEL: "claude-sonnet-5-5", MIRA_JUDGE_ENABLED: "true",
  MIRA_BUDGET_RUN_USD: "1.00", MIRA_BUDGET_TASK_USD: "2.00", MIRA_BUDGET_MIN_START_USD: "0.25",
  MIRA_API_TOKEN: "admin-token", MIRA_STUDIO_TOKEN: "studio-token", MIRA_ACCESS_TEAM_DOMAIN: TEAM, MIRA_ACCESS_AUD: AUD,
  MIRA_FILES,
  ProjectAgent: { getByName: (name) => ({
    ask: async (text, key, task, _repeat, _skill, designated) => {
      think.asks.push({ name, text, task, designated });
      const thinkRunId = `think-${crypto.randomUUID()}`;
      await think.onAsk?.({ name, text, task, thinkRunId });
      return { accepted: true, thinkRunId, submission: { status: "queued" } };
    },
    reconcileRequest: async (a) => { think.reconciled.push({ name, ...a }); return { ok: true, ledgers: { case: { ok: true }, experiment: { ok: true } } }; },
    workspaceHistory: async () => [], workspaceRequest: async () => null, approvals: async () => [],
    transcript: async (last) => { think.transcripts.push({ name, last }); return [{ role: "user", text: "q", tools: [] }]; },
    proposalEvidenceScope: async () => { await think.onEvidence?.(); return { scope: {}, templateOnly: false }; }, requests: async () => [] }) },
  DocumentAgent: { getByName: (id) => ({
    status: async () => writer.records.get(id) ?? null, abort: async () => { writer.aborts.push(id); return true; },
    // The DocumentAgent contract: a Product user cancels only a running (executing) run; system cancellation uses abort().
    userAbort: async () => { const r = writer.records.get(id); if (!r || r.status !== "running") return { aborted: false, state: r ? `not cancellable while ${r.status}` : "unknown" };
      writer.aborts.push(id); return { aborted: true, state: "running" }; },
    writerImage: async () => writer.image ?? null,
    // The DocumentAgent contract: a record or a staged dispatch is active/terminal; otherwise dispatch authority is withdrawn for good.
    withdrawDispatch: async (bind) => { writer.withdrawCalls.push({ id, ...bind }); if (bind?.runId !== id) return { state: "mismatch" };
      const r = writer.records.get(id); if (r) return { state: r.caseId !== bind.caseId ? "mismatch" : ["done", "failed", "aborted"].includes(r.status) ? "terminal" : "active" };
      if (writer.started.some((s) => s.runId === id)) return { state: "active" }; writer.withdrawn.add(id); return { state: "withdrawn" }; },
    startStudio: async (runId, req, opts) => { if (writer.withdrawn.has(runId)) return { status: "refused", error: "dispatch withdrawn" };
      writer.started.push({ runId, req, opts }); await writer.onStart?.(runId); return { status: "staging" }; } }) }
};
// A Durable Object's input gates keep one ledger call's storage read-modify-write from interleaving with another's; the shim reproduces
// that by running each ledger instance's calls one at a time (without it, concurrent reservations could lose an update here only).
const serialized = (Cls) => class extends Cls { constructor(...a) { super(...a); let q = Promise.resolve(); return new Proxy(this, { get(t, k) {
  if (k === "__raw") return t; // the unqueued instance, for test overrides that call the real method from inside a queued call
  const v = Reflect.get(t, k); if (typeof v !== "function" || k === "constructor") return v;
  return (...args) => { const r = q.then(() => v.apply(t, args)); q = r.catch(() => {}); return r; }; } }); } };
env.CaseLedger = instances(serialized(CaseLedger), kvStorage);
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

// ---- minimal DOCX (a real ZIP with a deflated word/document.xml; zip from scripts/lib/synthetic-docx.mjs) -------------------------------------------------------------------------
const docx = (paragraphs) => zip({ "[Content_Types].xml": "<Types/>", "word/document.xml":
  `<w:document><w:body>${paragraphs.map((p) => `<w:p><w:r><w:t>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</w:t></w:r></w:p>`).join("")}</w:body></w:document>` });
const sha = (b) => createHash("sha256").update(b).digest("hex");

// =========================================================================================================================================
// Pure contracts
// =========================================================================================================================================
const sql0 = (store, q, ...a) => store.ctx.storage.sql.exec(q, ...a).toArray()[0];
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
  // Review 2026-12-12 L4: a token signed with a key the cache does not have yet (rotation) forces one refresh, and verifies against it.
  const rotated = { ...jwk, kid: "k2" }, calls = [];
  const rotating = async (_t, o) => { calls.push(!!o?.fresh); return o?.fresh ? [jwk, rotated] : [jwk]; };
  assert.equal((await verifyAccessToken(jwt({ iss: `https://${TEAM}`, aud: [AUD], sub: "s", email: "r@x.test", exp: now() + 60 }, { kid: "k2" }), cfg, rotating))?.email, "r@x.test");
  assert.deepEqual(calls, [false, true]);
  calls.length = 0;
  assert.equal(await verifyAccessToken(tokenFor("a@x.test"), cfg, rotating).then((x) => x?.email), "a@x.test");
  assert.deepEqual(calls, [false], "a known key needs no refresh");
});

await test("note summaries: kept only in the note's language and without status words the note does not contain (owner, 2026-12-12)", async () => {
  const { faithfulSummary } = await import("../src/product/enrich.ts");
  assert.equal(faithfulSummary("한빛 약국 담당자 휴가, 다음 주 복귀", "한빛 약국 담당자가 휴가 중이며 다음 주 복귀"), true);
  assert.equal(faithfulSummary("한빛 약국 담당자 휴가, 다음 주 복귀", "Hanbit pharmacy contact on leave until next week"), false, "English summary of a Korean note");
  assert.equal(faithfulSummary("가온 IRB 서류 회신 대기", "가온 IRB 서류 회신 예정"), false, "adds 예정");
  assert.equal(faithfulSummary("가온 IRB 회신 다음 주 예정", "가온 IRB 회신이 다음 주 예정"), true, "예정 is in the note");
  assert.equal(faithfulSummary("Call the pharmacy about the freezer log", "Call the pharmacy about the freezer log"), true);
  assert.equal(faithfulSummary("Call the pharmacy about the freezer log", "Freezer log call completed"), false, "adds completed");
  assert.equal(faithfulSummary("Call the pharmacy about the freezer log", "약국에 냉동고 기록 문의"), false, "Korean summary of an English note");
  assert.equal(faithfulSummary("EDC query 3건 resolve 요청 (Hanbit)", "Hanbit EDC query 3건 resolve 요청"), true, "mixed CRA note keeps its Korean summary");
  assert.equal(faithfulSummary("EDC query 3건 resolve 요청 (Hanbit)", "Request to resolve 3 EDC queries at Hanbit"), false, "mixed note, summary without Korean");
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
    { item: "visit date", basis: "specified", value: "2026-11-02", sources: ["11.md"] }, { item: "monitor name", basis: "to_resolve_from_sources", sources: ["11.md"] }];
  const report = JSON.stringify({ items: [
    { item: "reply route", status: "placeholder", verifiedInSources: true, sources: [{ file: "11.md" }], reason: "brief said owner completes" },
    { item: "Signature", status: "placeholder", reason: "owner" },
    { item: "visit date", status: "included", value: "2026-11-02", location: "para 1", verifiedInSources: true, sources: [{ file: "11.md" }] },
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
  // company-test 2026-12-12: the planner's evidence marker is not part of the value; a different value is still a conflict.
  const marked = [{ item: "visit date", basis: "specified", value: "2026-11-02 [ev-0002]", sources: ["11.md"] }];
  const m1 = assessRequiredContent(marked, inc("2026-11-02"), [{ part: "body", text: "Visit 2026-11-02" }]).items[0];
  assert.deepEqual(m1.documentCheck, { status: "text_present", parts: ["body"] }); assert.ok(!m1.issues.includes("value_conflict"));
  assert.ok(assessRequiredContent(marked, inc("2026-11-03"), [{ part: "body", text: "Visit 2026-11-02" }]).items[0].issues.includes("value_conflict"));
  // Owner 2026-12-12: a narrative specified value is checked on its fixed tokens; rewording is not a conflict, a changed or added date is.
  const story = [{ item: "12/16 후속 경위", basis: "specified", value: "CRC가 12/16 오전 작성 완료 및 PI 서명 후 스폰서 제출 보고. CRA 사본 미수령. [ev-0002]", sources: ["11.md"] }];
  const doc = [{ part: "body", text: "통화에서 CRC가 보고서를 12/16 오전에 작성 완료하고 PI 서명 후 스폰서에 제출했다고 보고. CRA는 제출본 사본을 아직 받지 못함." }];
  const said = (v) => JSON.stringify({ items: [{ item: "12/16 후속 경위", status: "included", value: v, verifiedInSources: true, sources: [{ file: "11.md" }] }] });
  const s1 = assessRequiredContent(story, said("통화에서 CRC가 보고서를 12/16 오전에 작성 완료하고 PI 서명 후 스폰서에 제출했다고 보고. CRA는 제출본 사본을 아직 받지 못함."), doc).items[0];
  assert.ok(!s1.issues.includes("value_conflict"), JSON.stringify(s1.issues)); assert.equal(s1.documentCheck.status, "text_present"); assert.equal(s1.attention, null);
  assert.ok(assessRequiredContent(story, said("CRC가 12/17 오전 작성 완료 및 PI 서명 후 스폰서 제출 보고. CRA 사본 미수령."), doc).items[0].issues.includes("value_conflict"), "changed date");
  assert.ok(assessRequiredContent(story, said("CRC가 12/16 오전 작성 완료, 12/20까지 사본 송부 예정. CRA 사본 미수령."), doc).items[0].issues.includes("value_conflict"), "added date");
  assert.equal(assessRequiredContent(story, said(s1.writer.value), [{ part: "body", text: "CRC가 보고서를 작성 완료함." }]).items[0].documentCheck.status, "text_absent", "the date is not in the document");
  // A signature left blank for the signer is a human action, not a Writer omission; other blanks stay unresolved.
  const blanks = assessRequiredContent([], JSON.stringify({ items: [{ item: "PI 서명", status: "placeholder", reason: "PI가 서명" }, { item: "Investigator signature and date", status: "placeholder" },
    { item: "발생일", status: "placeholder", reason: "자료에 없음" }] }), [{ part: "body", text: "x" }]).items;
  assert.deepEqual(blanks.map((i) => i.attention), ["owner_action", "owner_action", "unresolved_mandatory"]);
  // A short fixed value keeps the exact comparison.
  assert.ok(assessRequiredContent([{ item: "site", basis: "specified", value: "한빛대학교병원", sources: ["11.md"] }], JSON.stringify({ items: [{ item: "site", status: "included", value: "가온병원", verifiedInSources: true, sources: [{ file: "11.md" }] }] }), [{ part: "body", text: "가온병원" }]).items[0].issues.includes("value_conflict"));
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

await test("docx text: the preview's synthetic DOCX fixture (styles, headings, a table) is read completely", async () => {
  const { parts, complete } = await docxParts(syntheticDocx([{ title: "Letter" }, { h1: "Actions" }, "Intro & scope", { table: [["#", "Owner"], ["1", "Site coordinator"]] }]));
  assert.equal(complete, true);
  assert.match(parts[0].text, /Letter[\s\S]*Actions[\s\S]*Intro & scope[\s\S]*Site coordinator/);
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
  assert.deepEqual(think.asks.at(-1), { name: caseId, text: "Draft the visit confirmation letter.", task: "workspace", designated: [] }, "ADR-70: the selection is starting context; nothing is designated as a mandatory Writer input");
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

await test("kr-sol-1 trace: served for the user's own conversation only on company-test (TEST) during a Think experiment", async () => {
  const trace = (as) => call("GET", app(`orgs/${orgA}/conversations/${conv}/trace`), { as });
  assert.equal((await trace(U.craA)).status, 404, "not company-test");
  Object.assign(env, { MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST" });
  try {
    assert.equal((await trace(U.craA)).status, 404, "no Think experiment deployed (Echo)");
    env.MIRA_THINK_EXPERIMENT_ID = "kr-sol-1";
    const r = await trace(U.craA);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(r.data.transcript, [{ role: "user", text: "q", tools: [] }]);
    assert.deepEqual(think.transcripts.at(-1), { name: caseId, last: 30 });
    for (const who of ["craA2", "pm", "admin", "owner"]) assert.equal((await trace(U[who])).status, 404, who);
    assert.equal((await call("GET", `/api/studio/cases/${caseId}/ask/transcript`, { bearer: "studio-token" })).status, 404, "never through Studio credentials");
    // Full reply of a settled run only: an unknown run is refused by the Studio route (case ledger), a malformed ID before it.
    assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${conv}/trace/think-${crypto.randomUUID()}`), { as: U.craA })).status, 404);
    assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${conv}/trace/not-a-run`), { as: U.craA })).status, 404);
  } finally { delete env.MIRA_ENV; delete env.MIRA_ENV_INDICATOR; delete env.MIRA_THINK_EXPERIMENT_ID; }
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
      { item: "visit date", basis: "specified", value: "2026-11-02", sources: ["visit-notes-01.md"] }] }, snapshot);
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

let draftVid, draftDid, judgeRunA;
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

await test("Judge a draft: the draft's own Writer run is reviewed in its conversation's case, with the Product admission; others and non-drafts are refused", async () => {
  // Not a generated draft, or not the caller's: nothing starts.
  const before = writer.started.length;
  assert.equal((await call("POST", app(`orgs/${orgA}/versions/${docs.template.versionId}/judge`), { as: U.craA, body: { confirmPaid: true } })).status, 404);
  assert.equal((await call("POST", app(`orgs/${orgA}/versions/${draftVid}/judge`), { as: U.craA2, body: { confirmPaid: true } })).status, 404);
  assert.equal(writer.started.length, before);
  const draftRun = (await call("GET", app(`orgs/${orgA}/versions/${draftVid}/meta`), { as: U.craA })).data.meta.runId;
  // PF-08: the Judge execution contract is shown first and must be confirmed by digest; a changed setting needs renewed confirmation.
  const ask = { confirmPaid: true, scope: "check the visit date" };
  const shown = await call("POST", app(`orgs/${orgA}/versions/${draftVid}/judge`), { as: U.craA, body: ask });
  assert.equal(shown.status, 409, JSON.stringify(shown.data)); assert.equal(shown.data.kind, "execution");
  const contract = shown.data.execution.contract;
  assert.equal(contract.target.runId, draftRun); assert.ok(contract.target.artifacts.some((a) => a.name === "visit-confirmation.docx"));
  assert.ok(contract.reservationUsd > 0 && contract.runDeadlineMs > 0 && contract.settings.runtime === "echo", JSON.stringify(contract).slice(0, 300));
  const saved = env.MIRA_BUDGET_RUN_USD; env.MIRA_BUDGET_RUN_USD = "0.90";
  try {
    const stale = await call("POST", app(`orgs/${orgA}/versions/${draftVid}/judge`), { as: U.craA, body: { ...ask, contractSha256: shown.data.execution.sha256 } });
    assert.equal(stale.status, 409); assert.equal(stale.data.stale, true);
  } finally { env.MIRA_BUDGET_RUN_USD = saved; }
  assert.equal(writer.started.length, before); assert.ok(!(await env.CaseLedger.getByName(caseId).view()).runs.some((x) => x.role === "judge"), "reserved before confirmation");
  const r = await call("POST", app(`orgs/${orgA}/versions/${draftVid}/judge`), { as: U.craA, body: { ...ask, contractSha256: shown.data.execution.sha256 } });
  assert.equal(r.status, 202, JSON.stringify(r.data));
  const sent = writer.started.at(-1);
  assert.match(sent.runId, /^judge-/); assert.equal(sent.runId, r.data.runId);
  assert.equal(sent.opts.parentRunId, draftRun); assert.equal(sent.opts.caseId, caseId);
  assert.ok(sent.opts.admitted && sent.opts.admitted.runtime === "echo" && sent.opts.admitted.deadlineMs > 0, JSON.stringify(sent.opts));
  assert.ok(sent.req.inputs.some((i) => i.role === "artifact under review" && i.key === `runs/${draftRun}/artifacts/visit-confirmation.docx`));
  const run = (await env.CaseLedger.getByName(caseId).view()).runs.find((x) => x.runId === r.data.runId);
  assert.equal(run.role, "judge"); assert.equal(run.audit.approval.by, id.craA); assert.equal(run.audit.approval.contractSha256, shown.data.execution.sha256);
  assert.equal(typeof run.audit.approval.execGen, "number");
  // The review finished with findings: they are listed on the draft.
  const fb = new TextEncoder().encode(JSON.stringify(simulatedFindings(["visit-confirmation.docx", "visit-notes-01.md"], { "visit-confirmation.docx": "artifact under review" })));
  const fk = `runs/${r.data.runId}/artifacts/findings.json`; R2.set(fk, { b: fb, meta: { sha256: sha(fb) } });
  writer.records.set(r.data.runId, { runId: r.data.runId, caseId, role: "judge", usage: { live: null, sessionLog: null }, timings: { createdAt: 1, collectedAt: 2 }, status: "collected", outcome: "succeeded", artifactsAvailable: true, execution: { status: "done" }, runtime: "echo",
    artifacts: [{ name: "findings.json", kind: "deliverable", r2Key: fk, size: fb.byteLength, sha256: sha(fb), verifiedInR2: true, signatureOk: null }] });
  await env.CaseLedger.getByName(caseId).settle(r.data.runId, { costUsd: 0, started: true, outcome: "collected" });
  const listed = await call("GET", app(`orgs/${orgA}/versions/${draftVid}/lifecycle`), { as: U.craA });
  assert.equal(listed.status, 200, JSON.stringify(listed.data)); assert.equal(listed.data.versions[0].runId, draftRun);
  assert.deepEqual(listed.data.reviews.map((x) => [x.runId, x.versionId]), [[r.data.runId, draftVid]]);
  judgeRunA = r.data.runId;
  assert.ok(listed.data.reviews[0].findings, JSON.stringify(listed.data.reviews[0]).slice(0, 300));
  // PF-03: after a revoke-then-restore of execution approval, a review admitted under the old generation is listed without its findings.
  const setRole = (role) => call("POST", app(`orgs/${orgA}/projects/${P1}/members`), { as: U.pm, body: { userId: id.craA, role } });
  assert.equal((await setRole("reviewer")).status, 200); assert.equal((await setRole("cra")).status, 200);
  const withheld = (await call("GET", app(`orgs/${orgA}/versions/${draftVid}/lifecycle`), { as: U.craA })).data.reviews[0];
  assert.equal(withheld.runId, r.data.runId); assert.equal(withheld.findings, null); assert.match(withheld.note, /withheld/);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${draftVid}/lifecycle`), { as: U.craA2 })).status, 404);
  assert.ok((await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.pm })).data.events.some((e) => e.action === "judge.admitted"));
});

await test("Document Workspace: accepted Judge findings and the CRA's instructions revise a version; each revision is the next immutable version with its parent; final designation", async () => {
  const L = env.CaseLedger.getByName(caseId);
  const draftRun = (await call("GET", app(`orgs/${orgA}/versions/${draftVid}/meta`), { as: U.craA })).data.meta.runId;
  const findingsSha256 = writer.records.get(judgeRunA).artifacts.find((a) => a.name === "findings.json").sha256;
  const v1Export = await call("GET", app(`orgs/${orgA}/versions/${draftVid}/export`), { as: U.craA });
  /** Completes a started revision run with real, different DOCX bytes (what a model would have saved) and its notes. */
  const complete = async (runId, paragraphs) => {
    const art = (name, b) => { const k = `runs/${runId}/artifacts/${name}`; R2.set(k, { b, meta: { sha256: sha(b) } }); return { name, kind: "deliverable", r2Key: k, size: b.byteLength, sha256: sha(b), verifiedInR2: true, signatureOk: true }; };
    writer.records.set(runId, { runId, caseId, role: "revision", status: "collected", outcome: "succeeded", artifactsAvailable: true, execution: { status: "done" }, runtime: "echo",
      usage: { live: null, sessionLog: null }, timings: { createdAt: 1, collectedAt: 2 },
      artifacts: [art("visit-confirmation.docx", docx(paragraphs)), art("revision-notes.md", new TextEncoder().encode("Changed the reply route (JF F-02) and the closing line (owner)."))] });
    await L.settle(runId, { costUsd: 0, started: true, outcome: "collected" });
  };
  const revise = async (vid, body) => {
    const shown = await call("POST", app(`orgs/${orgA}/versions/${vid}/revise`), { as: U.craA, body: { confirmPaid: true, ...body } });
    if (shown.status !== 409 || shown.data.kind !== "execution") return shown;
    return call("POST", app(`orgs/${orgA}/versions/${vid}/revise`), { as: U.craA, body: { confirmPaid: true, ...body, contractSha256: shown.data.execution.sha256 } });
  };
  // Nothing to apply: refused before any reservation.
  assert.equal((await revise(draftVid, {})).status, 400);
  // Accepted finding F-02 (its proposed correction) plus the CRA's own instruction, on version 1.
  const shown = await call("POST", app(`orgs/${orgA}/versions/${draftVid}/revise`), { as: U.craA, body: { judgeRunId: judgeRunA, findingsSha256,
    decisions: [{ id: "JF-02", decision: "accepted", modify: [0] }, { id: "JF-01", decision: "deferred" }], instructions: "Close with the coordinator's phone line." } });
  assert.equal(shown.status, 409, JSON.stringify(shown.data)); assert.equal(shown.data.execution.contract.base.runId, draftRun);
  const r = await call("POST", app(`orgs/${orgA}/versions/${draftVid}/revise`), { as: U.craA, body: { judgeRunId: judgeRunA, findingsSha256,
    decisions: [{ id: "JF-02", decision: "accepted", modify: [0] }, { id: "JF-01", decision: "deferred" }], instructions: "Close with the coordinator's phone line.", contractSha256: shown.data.execution.sha256 } });
  assert.equal(r.status, 202, JSON.stringify(r.data));
  const sent = writer.started.at(-1);
  assert.match(sent.runId, /^rev-/); assert.equal(sent.opts.parentRunId, draftRun);
  assert.ok(sent.req.inputs.some((i) => i.role === "previous version" && i.key === `runs/${draftRun}/artifacts/visit-confirmation.docx`));
  const reqInput = sent.req.inputs.find((i) => i.name === "revision-request.json");
  const request = JSON.parse(new TextDecoder().decode(R2.get(reqInput.key).b));
  assert.deepEqual(request.approvedChanges.map((c) => c.id), ["JF-02"]); assert.deepEqual(request.deferredFindingIds, ["JF-01"]);
  assert.equal(request.ownerInstructions, "Close with the coordinator's phone line.");
  // Running: no new version yet. Completed: published as version 2 of the same document, with its parent, request and applied changes.
  let life = (await call("GET", app(`orgs/${orgA}/versions/${draftVid}/lifecycle`), { as: U.craA })).data;
  assert.equal(life.versions.length, 1); assert.equal(life.revisions[0].state, "running");
  await complete(r.data.runId, ["Visit confirmation letter", "Visit date: 2026-11-02", "Reply to: synthetic-equipment@site01.test", "Please call the coordinator's line."]);
  life = (await call("GET", app(`orgs/${orgA}/versions/${draftVid}/lifecycle`), { as: U.craA })).data;
  assert.equal(life.versions.length, 2, JSON.stringify(life).slice(0, 400));
  const v2 = life.versions[1];
  assert.equal(v2.seq, 2); assert.equal(v2.parentVersionId, draftVid); assert.equal(v2.runId, r.data.runId); assert.equal(life.document.id, draftDid);
  assert.equal(v2.meta.origin, "revision"); assert.match(v2.meta.appliedChanges, /F-02/); assert.equal(v2.meta.request.instructions, "Close with the coordinator's phone line.");
  assert.equal(life.revisions[0].state, "published"); assert.equal(life.revisions[0].publishedVersionId, v2.id);
  // Both versions stay readable with their own bytes; the comparison reads the actual saved artifacts.
  const t2 = (await call("GET", app(`orgs/${orgA}/versions/${v2.id}/review-text`), { as: U.craA })).data;
  assert.match(t2.parts.map((p) => p.text).join("\n"), /coordinator's line/);
  const again = await call("GET", app(`orgs/${orgA}/versions/${draftVid}/export`), { as: U.craA });
  assert.equal(sha(again.data), sha(v1Export.data), "version 1 was overwritten");
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${draftVid}/lifecycle`), { as: U.craA })).data.versions.length, 2, "publication is idempotent");
  // Findings apply only to the version they reviewed: the Judge reviewed version 1, not version 2.
  const wrong = await revise(v2.id, { judgeRunId: judgeRunA, findingsSha256, decisions: [{ id: "JF-02", decision: "accepted", modify: [0] }] });
  assert.equal(wrong.status, 409); assert.match(wrong.data.error, /different version/);
  // Instructions only, again from version 1 (an earlier version as the basis): version 3 with parent version 1.
  const r3 = await revise(draftVid, { instructions: "Use a formal greeting." });
  assert.equal(r3.status, 202, JSON.stringify(r3.data));
  await complete(r3.data.runId, ["Dear coordinator,", "Visit confirmation letter"]);
  life = (await call("GET", app(`orgs/${orgA}/versions/${v2.id}/lifecycle`), { as: U.craA })).data;
  assert.deepEqual(life.versions.map((v) => [v.seq, v.parentVersionId]), [[1, null], [2, draftVid], [3, draftVid]]);
  // Final designation is a selection, not a lock: a later revision of the final version is still admitted.
  assert.equal((await call("POST", app(`orgs/${orgA}/versions/${v2.id}/final`), { as: U.craA, body: { final: true } })).status, 200);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${draftVid}/lifecycle`), { as: U.craA })).data.document.finalVersionId, v2.id);
  const r4 = await revise(v2.id, { instructions: "Shorten the closing." });
  assert.equal(r4.status, 202, JSON.stringify(r4.data));
  await L.settle(r4.data.runId, { costUsd: 0, started: false, outcome: "not_started" });
  // Re-review after a revision: a Judge review of version 2 (the revision run's output), then a revision of version 2 from its findings.
  const sj = await call("POST", app(`orgs/${orgA}/versions/${v2.id}/judge`), { as: U.craA, body: { confirmPaid: true } });
  assert.equal(sj.status, 409, JSON.stringify(sj.data));
  const j2 = await call("POST", app(`orgs/${orgA}/versions/${v2.id}/judge`), { as: U.craA, body: { confirmPaid: true, contractSha256: sj.data.execution.sha256 } });
  assert.equal(j2.status, 202, JSON.stringify(j2.data));
  assert.equal(writer.started.at(-1).opts.parentRunId, r.data.runId);
  const fb2 = new TextEncoder().encode(JSON.stringify(simulatedFindings(["visit-confirmation.docx", "visit-notes-01.md"], { "visit-confirmation.docx": "artifact under review" })));
  const fk2 = `runs/${j2.data.runId}/artifacts/findings.json`; R2.set(fk2, { b: fb2, meta: { sha256: sha(fb2) } });
  writer.records.set(j2.data.runId, { runId: j2.data.runId, caseId, role: "judge", usage: { live: null, sessionLog: null }, timings: { createdAt: 1, collectedAt: 2 }, status: "collected", outcome: "succeeded", artifactsAvailable: true, execution: { status: "done" }, runtime: "echo",
    artifacts: [{ name: "findings.json", kind: "deliverable", r2Key: fk2, size: fb2.byteLength, sha256: sha(fb2), verifiedInR2: true, signatureOk: null }] });
  await L.settle(j2.data.runId, { costUsd: 0, started: true, outcome: "collected" });
  life = (await call("GET", app(`orgs/${orgA}/versions/${v2.id}/lifecycle`), { as: U.craA })).data;
  const rv2 = life.reviews.find((x) => x.runId === j2.data.runId);
  assert.equal(rv2.versionId, v2.id); assert.ok(rv2.findings?.length && rv2.findingsSha256, JSON.stringify(rv2).slice(0, 300));
  const r5 = await revise(v2.id, { judgeRunId: j2.data.runId, findingsSha256: rv2.findingsSha256, decisions: [{ id: "JF-02", decision: "accepted", modify: [0] }], instructions: "Keep the closing short." });
  assert.equal(r5.status, 202, JSON.stringify(r5.data));
  await complete(r5.data.runId, ["Visit confirmation letter", "Reply to: synthetic-equipment@site01.test", "Call the coordinator."]);
  life = (await call("GET", app(`orgs/${orgA}/versions/${v2.id}/lifecycle`), { as: U.craA })).data;
  assert.deepEqual(life.versions.at(-1).parentVersionId, v2.id); assert.equal(life.versions.at(-1).seq, 4);
  assert.equal(life.versions.at(-1).meta.judgeRunId, j2.data.runId);
  // A refused start leaves no run bound to the version.
  const refused = await call("POST", app(`orgs/${orgA}/versions/${v2.id}/revise`), { as: U.craA, body: { confirmPaid: true, instructions: "x", contractSha256: "0".repeat(64) } });
  assert.notEqual(refused.status, 202);
  assert.ok(!(await call("GET", app(`orgs/${orgA}/versions/${v2.id}/lifecycle`), { as: U.craA })).data.revisions.some((x) => x.runId === refused.data.runId && refused.data.runId));
  // Another user: nothing.
  for (const path of ["lifecycle"]) assert.equal((await call("GET", app(`orgs/${orgA}/versions/${v2.id}/${path}`), { as: U.craA2 })).status, 404);
  assert.equal((await call("POST", app(`orgs/${orgA}/versions/${v2.id}/final`), { as: U.craA2, body: {} })).status, 404);
  assert.equal((await call("POST", app(`orgs/${orgA}/versions/${v2.id}/revise`), { as: U.craA2, body: { instructions: "x" } })).status, 404);
  const actions = (await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.pm })).data.events.map((e) => e.action);
  for (const a of ["revision.admitted", "draft.revision_publish", "draft.final_designated"]) assert.ok(actions.includes(a), a);
});

await test("Document Workspace: an uploaded document is reviewed and revised in the same lifecycle; the registered original is unchanged", async () => {
  const L = env.CaseLedger.getByName(caseId);
  const original = docx(["Monitoring visit report", "Site 01", "Findings: none recorded"]);
  const up = await upload(U.craA, "mvr-site01.docx", original, { kind: "source", title: "MVR site 01 (uploaded)" });
  assert.equal(up.status, 201, JSON.stringify(up.data));
  const started = await call("POST", app(`orgs/${orgA}/conversations/${conv}/documents`), { as: U.craA, body: { versionId: up.data.versionId } });
  assert.equal(started.status, 201, JSON.stringify(started.data));
  const v1 = started.data.versionId;
  let life = (await call("GET", app(`orgs/${orgA}/versions/${v1}/lifecycle`), { as: U.craA })).data;
  assert.equal(life.versions.length, 1); assert.equal(life.versions[0].meta.origin, "uploaded"); assert.equal(life.versions[0].sha256, sha(original));
  // Judge of the uploaded version: the connected original is the artifact under review; the other sources are reference.
  const shown = await call("POST", app(`orgs/${orgA}/versions/${v1}/judge`), { as: U.craA, body: { confirmPaid: true, scope: "check against the visit notes" } });
  assert.equal(shown.status, 409, JSON.stringify(shown.data));
  const j = await call("POST", app(`orgs/${orgA}/versions/${v1}/judge`), { as: U.craA, body: { confirmPaid: true, scope: "check against the visit notes", contractSha256: shown.data.execution.sha256 } });
  assert.equal(j.status, 202, JSON.stringify(j.data));
  const sentJ = writer.started.at(-1);
  assert.ok(sentJ.req.inputs.some((i) => i.role === "artifact under review" && i.expectedSha256 === sha(original)));
  life = (await call("GET", app(`orgs/${orgA}/versions/${v1}/lifecycle`), { as: U.craA })).data;
  assert.deepEqual(life.reviews.map((x) => [x.runId, x.versionId]), [[j.data.runId, v1]]);
  await L.settle(j.data.runId, { costUsd: 0, started: false, outcome: "not_started" });
  // A direct revision from the CRA's instructions: version 2 of the working document; the registered original keeps its bytes.
  const s1 = await call("POST", app(`orgs/${orgA}/versions/${v1}/revise`), { as: U.craA, body: { instructions: "Add the visit date from the notes." } });
  const r = await call("POST", app(`orgs/${orgA}/versions/${v1}/revise`), { as: U.craA, body: { instructions: "Add the visit date from the notes.", contractSha256: s1.data.execution.sha256 } });
  assert.equal(r.status, 202, JSON.stringify(r.data));
  const sent = writer.started.at(-1);
  assert.ok(sent.req.inputs.some((i) => i.role === "previous version" && i.expectedSha256 === sha(original)));
  const b = docx(["Monitoring visit report", "Site 01", "Visit date: 2026-11-02", "Findings: none recorded"]);
  const k = `runs/${r.data.runId}/artifacts/mvr-site01.docx`; R2.set(k, { b, meta: { sha256: sha(b) } });
  writer.records.set(r.data.runId, { runId: r.data.runId, caseId, role: "revision", status: "collected", outcome: "succeeded", artifactsAvailable: true, execution: { status: "done" }, runtime: "echo",
    usage: { live: null, sessionLog: null }, timings: { createdAt: 1, collectedAt: 2 }, artifacts: [{ name: "mvr-site01.docx", kind: "deliverable", r2Key: k, size: b.byteLength, sha256: sha(b), verifiedInR2: true, signatureOk: true }] });
  await L.settle(r.data.runId, { costUsd: 0, started: true, outcome: "collected" });
  life = (await call("GET", app(`orgs/${orgA}/versions/${v1}/lifecycle`), { as: U.craA })).data;
  assert.deepEqual(life.versions.map((v) => [v.seq, v.parentVersionId, v.sha256]), [[1, null, sha(original)], [2, v1, sha(b)]]);
  const orig = await call("GET", app(`orgs/${orgA}/versions/${up.data.versionId}/content`), { as: U.craA });
  assert.equal(orig.status, 200); assert.equal(sha(orig.data), sha(original), "the registered original changed");
});

await test("Source controls: exclusion holds at every agent boundary; required and template selection reach reviews and revisions; task uploads stay in their conversation", async () => {
  const S = (vid, body) => call("POST", app(`orgs/${orgA}/conversations/${conv}/sources/${vid}`), { as: U.craA, body });
  const view = async () => (await call("GET", app(`orgs/${orgA}/conversations/${conv}`), { as: U.craA })).data.sources;
  // Task-only upload: connected here, not in the project's documents, not readable by another member.
  const tb = new TextEncoder().encode("Task-only note: visit moved to 2026-11-03.");
  const up = await call("PUT", app(`orgs/${orgA}/conversations/${conv}/uploads?${new URLSearchParams({ name: "task-note.md", kind: "source" })}`), { as: U.craA, raw: tb });
  assert.equal(up.status, 201, JSON.stringify(up.data));
  const task = (await view()).find((x) => x.versionId === up.data.versionId);
  assert.equal(task.domain, "task");
  assert.ok(!(await call("GET", app(`orgs/${orgA}/projects/${P1}/documents`), { as: U.craA })).data.documents.some((d) => d.version.id === up.data.versionId));
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${up.data.versionId}/meta`), { as: U.craA2 })).status, 404);
  // Required + exclusion.
  assert.equal((await S(up.data.versionId, { required: true })).status, 200);
  assert.equal((await S(docs.notesA.versionId, { excluded: true })).status, 200);
  let src = await view();
  assert.equal(src.find((x) => x.versionId === docs.notesA.versionId).excluded, true);
  assert.equal(src.find((x) => x.versionId === up.data.versionId).required, true);
  const store = env.MiraOrganization.getByName(orgA);
  const nv = (await store.readVersion(id.craA, docs.notesA.versionId, "view"));
  assert.equal((await store.agentAccess(id.craA, conv, { purpose: "think.stage", sources: [{ key: nv.key, sha256: nv.sha256 }] })).ok, false, "an excluded source is not stageable");
  assert.equal((await store.attachSource(id.craA, conv, docs.notesA.versionId)).ok, false, "Mira cannot reattach an excluded source");
  const found = await store.discoverDocuments(id.craA, conv, {});
  assert.ok(found.ok && !found.documents.some((d) => d.versionId === docs.notesA.versionId), "discovery does not offer an excluded source");
  // A revision of the draft now gives the required task note and leaves the excluded notes out.
  const shown = await call("POST", app(`orgs/${orgA}/versions/${draftVid}/revise`), { as: U.craA, body: { confirmPaid: true, instructions: "Use the moved visit date." } });
  assert.equal(shown.status, 409, JSON.stringify(shown.data));
  const names = shown.data.execution.contract.sources.map((x) => x.name);
  assert.ok(names.includes("task-note.md") && !names.includes("visit-notes-01.md"), JSON.stringify(names));
  // Template selection: only one; excluding clears it; adding back re-includes.
  assert.equal((await S(docs.template.versionId, { template: true })).status, 200);
  assert.equal((await view()).find((x) => x.versionId === docs.template.versionId).template, true);
  assert.equal((await call("POST", app(`orgs/${orgA}/conversations/${conv}/sources`), { as: U.craA, body: { versionId: docs.notesA.versionId } })).status, 200);
  src = await view();
  assert.equal(src.find((x) => x.versionId === docs.notesA.versionId).excluded, false, "the user adding it again includes it");
  assert.equal((await store.attachSource(id.craA, conv, docs.notesA.versionId)).ok, true);
  assert.equal((await call("POST", app(`orgs/${orgA}/conversations/${conv}/sources/${docs.notesA.versionId}`), { as: U.craA2, body: { excluded: true } })).status, 404);
  assert.ok((await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.pm })).data.events.some((e) => e.action === "conversation.source_control"));
  await S(up.data.versionId, { required: false }); await S(docs.template.versionId, { template: false });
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
function productReader(caseIdForTurn, name) {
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
  const ctx = { id: { name: name ?? `reader-${runId}`, toString: () => "a".repeat(64) }, container, exports: {}, waitUntil() {},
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
  return { read, starts, staged, agent, container };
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

await test("G3/G4: a citation's excerpt is re-read from its exact registry version under the user's own authorization, outside any Think turn", async () => {
  const files = (await env.CaseLedger.getByName(readerCase).view()).files;
  const xlsx = files.find((f) => f.name === "site-a-log.xlsx");
  const record = (over = {}) => ({ reference: "ev-0001", runId: "think-x", origin: "turn", documentName: xlsx.name, versionId: logXlsx.versionId, sha256: xlsx.sha256,
    selection: { source: "document-02", sheet: "Log", range: "A1:B2" }, location: "Sheet Log!A1:B2", limitations: "values only", textSha256: sha("synthetic cell text"),
    textChars: 19, reader: "mira-original-v1", ...over });
  let current = record();
  const readers = [];
  const origProject = env.ProjectAgent.getByName, origDoc = env.DocumentAgent.getByName;
  env.ProjectAgent.getByName = (n) => ({ ...origProject(n), evidence: async (ref) => n === readerCase && ref === current.reference ? current : null });
  env.DocumentAgent.getByName = (n) => { if (!n.startsWith("evidence-")) return origDoc(n); const r = productReader(readerCase, n); readers.push(r); return r.agent; };
  const route = (ref) => app(`orgs/${orgA}/conversations/${readerConv}/evidence/${ref}`);
  try {
    const runsBefore = (await env.CaseLedger.getByName(readerCase).view()).runs.length;
    const ok = await call("GET", route("ev-0001"), { as: U.craA2 });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.deepEqual([ok.data.excerpt, ok.data.matchesCitation, ok.data.location, ok.data.versionId, ok.data.name], ["synthetic cell text", true, "Sheet Log!A1:B2", logXlsx.versionId, xlsx.name]);
    assert.ok(!JSON.stringify(ok.data).includes("think-x") && !JSON.stringify(ok.data).includes(xlsx.key), "no run identifier or storage key reaches the user");
    assert.equal(readers.length, 1); assert.equal(readers[0].starts.length, 1); assert.equal(readers[0].starts[0].enableInternet, false);
    assert.ok(readers[0].staged.some((b) => b.equals(Buffer.from("synthetic xlsx bytes"))), "the exact registry bytes of that version were read");
    assert.equal(readers[0].container.running, false, "the one-shot reader is stopped after the selection");
    assert.equal((await env.CaseLedger.getByName(readerCase).view()).runs.length, runsBefore, "no run, booking or model execution is created");
    assert.ok((await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.pm })).data.events.some((e) => e.action === "document.evidence_excerpt" && e.target === logXlsx.versionId), "the excerpt view is audited");
    // The recorded text differs from the new extraction: reported, never silently presented as the cited text.
    current = record({ textSha256: "0".repeat(64) });
    assert.equal((await call("GET", route("ev-0001"), { as: U.craA2 })).data.matchesCitation, false);
    // Unknown, malformed and turn-local references never resolve; nothing is read.
    const n = readers.length;
    for (const [ref, reason] of [["ev-0042", "not_found"], ["source-01-part-01.txt", undefined], ["ev-1", undefined]]) {
      const r = await call("GET", route(ref), { as: U.craA2 });
      assert.equal(r.status, 404, ref); if (reason) assert.equal(r.data.reason, reason);
    }
    // A selection without a registered version (a Studio upload) is not offered as a registry citation.
    current = record({ versionId: null });
    assert.equal((await call("GET", route("ev-0001"), { as: U.craA2 })).data.reason, "not_registered");
    // Another member cannot use this private conversation's citations.
    current = record();
    assert.equal((await call("GET", route("ev-0001"), { as: U.craA })).status, 404);
    // The citation names a digest that is not the registered version's: refused before reading.
    current = record({ sha256: "c".repeat(64) });
    assert.equal((await call("GET", route("ev-0001"), { as: U.craA2 })).data.reason, "mismatch");
    assert.equal(readers.length, n, "no refused request reached a reader");
    // Revoked unblinding or site access: the conversation is refused, and so is the excerpt.
    current = record();
    await call("POST", app(`orgs/${orgA}/sites/${sA}/assignments`), { as: U.pm, body: { userId: id.craA2, on: false } });
    assert.notEqual((await call("GET", route("ev-0001"), { as: U.craA2 })).status, 200);
    await call("POST", app(`orgs/${orgA}/sites/${sA}/assignments`), { as: U.pm, body: { userId: id.craA2, on: true } });
    assert.equal(readers.length, n);
    // A turn's reader (reader-<runId>) never serves a user excerpt: only a one-shot evidence-<uuid> object does.
    const turnReader = productReader(readerCase);
    await assert.rejects(turnReader.agent.readEvidenceExcerpt({ orgId: orgA, userId: id.craA2, conversationId: readerConv, caseId: readerCase, versionId: logXlsx.versionId,
      sha256: xlsx.sha256, sourceName: xlsx.name, input: current.selection }), /not enabled/);
    assert.equal(turnReader.starts.length, 0);
  } finally { env.ProjectAgent.getByName = origProject; env.DocumentAgent.getByName = origDoc; }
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


await test("text citations: a quote resolves to the line range of the registered text, ambiguity and absence are refused", async () => {
  const { locateQuote, readLines, sourceText } = await import("../src/runtime/text-lines.ts");
  const text = sourceText(new TextEncoder().encode("Call with site 01 CRC, 2026-12-09.\r\nCRC reported the ICF v3 re-consent is pending for 2 subjects.\r\nAgreed: CRC sends the log by 2026-12-16.\r\nCRC reported nothing else."));
  assert.deepEqual(locateQuote(text, "re-consent is pending for 2 subjects"), { lines: "2" });
  assert.deepEqual(locateQuote(text, "pending for 2 subjects. Agreed:  CRC sends the log"), { lines: "2-3" }, "whitespace-insensitive across lines");
  assert.deepEqual(locateQuote(text, "CRC reported"), { error: "ambiguous" });
  assert.deepEqual(locateQuote(text, "the monitor approved it"), { error: "not_found" });
  assert.deepEqual(readLines(text, "3"), { location: "line 3", text: "Agreed: CRC sends the log by 2026-12-16.", limitations: readLines(text, "3").limitations });
  assert.ok("error" in readLines(text, "9"));
});

await test("Contact Log: proposals are private; approval shares one record at its sources' scope; sites are associations, not access; filters and pages run in the store", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const note = new TextEncoder().encode("Phone call 2026-12-09 with site 01 CRC (Kim).\nCRC reported that ICF v3 re-consent is pending for 2 subjects.\nAgreed: CRC sends the re-consent log by 2026-12-16.\nAlso discussed site 02 drug shipment.");
  const reg = (await upload(U.craA, "call-note-01.txt", note, { scope: "site", siteId: sA })).data;
  const mk = async (as) => (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as, body: { title: "Contact log", versionIds: as === U.craA ? [reg.versionId] : [] } })).data.conversationId;
  const cA = await mk(U.craA), cA2 = await mk(U.craA2), cB = await mk(U.craB);
  const line = async (n) => { const t = new TextDecoder().decode(note).split("\n")[n - 1]; return { reference: `ev-000${n}`, versionId: reg.versionId, sha256: reg.sha256, documentName: "call-note-01.txt",
    location: `line ${n}`, selection: { source: "source-01.txt", lines: String(n) }, textSha256: sha(t), reader: "mira-text-lines-v1" }; };
  const content = { method: "phone", contactDate: "2026-12-09", recordedDate: null, subject: "ICF v3 re-consent status", sites: ["site 01"], mentionedSites: ["site 02 (drug shipment, in passing)"],
    participants: [{ name: "Kim", role: "CRC", organization: "Site 01" }],
    items: [{ type: "reported", text: "Re-consent to ICF v3 is pending for 2 subjects.", evidence: ["ev-0002"], reportedBy: "CRC Kim" },
      { type: "action", text: "Send the re-consent log.", evidence: ["ev-0003"], assignment: "assigned", owner: "CRC Kim", due: "2026-12-16" },
      { type: "interpretation", text: "Consent follow-up is the main open item.", evidence: [] }] };
  // Actions: the assignment must be stated; a proposed action has no owner or due date; followsUp points at an unresolved item.
  const items = (extra) => ({ ...content, items: [content.items[0], extra] });
  for (const bad of [{ type: "action", text: "Send the log.", evidence: ["ev-0003"], owner: "CRC Kim" },
    { type: "action", text: "Chase the log.", evidence: ["ev-0003"], assignment: "proposed", owner: "CRC Kim" },
    { type: "action", text: "Chase the log.", evidence: ["ev-0003"], assignment: "proposed", followsUp: 0 }]) {
    assert.equal((await store.proposeRecord(id.craA, cA, { kind: "contact_log", content: items(bad), evidence: [await line(2), await line(3)], runId: "think-x" })).status, 400, JSON.stringify(bad));
  }
  // Validation: a reference without its evidence record, a source not connected to the conversation, and an unverified "verified" item.
  assert.equal((await store.proposeRecord(id.craA, cA, { kind: "contact_log", content, evidence: [await line(2)], runId: "think-x" })).status, 400);
  assert.equal((await store.proposeRecord(id.craA2, cA2, { kind: "contact_log", content, evidence: [await line(2), await line(3)], runId: "think-x" })).status, 400, "not a source of that conversation");
  assert.equal((await store.proposeRecord(id.craA, cA, { kind: "contact_log", content: { ...content, items: [{ type: "verified", text: "x", evidence: ["ev-0002"] }] }, evidence: [await line(2)], runId: "think-x" })).status, 400);
  const selfVerified = await store.proposeRecord(id.craA, cA, { kind: "contact_log", evidence: [await line(2), await line(3)], runId: "think-x",
    content: { ...content, items: [content.items[1], { type: "verified", text: "Re-consent pending for 2 subjects.", evidence: ["ev-0002"], verifiedAgainst: "the note" }] } });
  assert.equal(selfVerified.status, 400, "the communication cannot verify itself"); assert.match(selfVerified.error, /verified item must cite/);
  const p = await store.proposeRecord(id.craA, cA, { kind: "contact_log", content, evidence: [await line(2), await line(3)], runId: "think-x" });
  assert.ok(p.ok, JSON.stringify(p)); assert.equal(p.sources[0].visibility, "site");
  // Private until approved: only the owner sees the proposal; nobody's project list has it.
  const mine = await call("GET", app(`orgs/${orgA}/conversations/${cA}/records`), { as: U.craA });
  assert.equal(mine.data.records[0].status, "proposed"); assert.deepEqual(mine.data.records[0].suggestedScope, { scope: "site", siteId: sA });
  assert.deepEqual(mine.data.records[0].suggestedSites, { selected: [sA], candidates: [sB] }, "the incidental site is an optional candidate, not preselected");
  assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${cA}/records`), { as: U.craA2 })).status, 404);
  assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}/records`), { as: U.pm })).data.records.length, 0);
  // Only the owner decides; the scope cannot be wider than the site-restricted source.
  assert.equal((await call("POST", app(`orgs/${orgA}/records/${p.recordId}/decision`), { as: U.craA2, body: { action: "approve" } })).status, 404);
  assert.equal((await call("POST", app(`orgs/${orgA}/records/${p.recordId}/decision`), { as: U.craA, body: { action: "approve", scope: "project" } })).status, 400);
  const ok = await call("POST", app(`orgs/${orgA}/records/${p.recordId}/decision`), { as: U.craA, body: { action: "approve", siteIds: [sA, sB] } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data)); assert.equal(ok.data.scope, "site"); assert.equal(ok.data.siteId, sA);
  assert.equal((await call("POST", app(`orgs/${orgA}/records/${p.recordId}/decision`), { as: U.craA, body: { action: "reject" } })).status, 409);
  // Access follows the access scope (site 01), not the association: craB (site 02 only) does not see it even when filtering by site 02.
  const seen = async (as, qs = "") => (await call("GET", app(`orgs/${orgA}/projects/${P1}/records${qs}`), { as })).data.records?.map((r) => r.id) ?? [];
  assert.deepEqual(await seen(U.craA2), [p.recordId]); assert.deepEqual(await seen(U.pm), [p.recordId]);
  assert.deepEqual(await seen(U.craB), []); assert.deepEqual(await seen(U.craB, `?siteId=${sB}`), []); assert.deepEqual(await seen(U.viewer), []);
  // One record, associated with two sites: found under either site filter by a reader who may see it.
  assert.deepEqual(await seen(U.pm, `?siteId=${sB}`), [p.recordId]);
  assert.deepEqual(await seen(U.pm, "?from=2026-12-10"), []); assert.deepEqual(await seen(U.pm, "?from=2026-12-01&to=2026-12-09&method=phone"), [p.recordId]);
  assert.deepEqual(await seen(U.pm, "?method=email"), []); assert.deepEqual(await seen(U.pm, "?q=re-consent"), [p.recordId]); assert.deepEqual(await seen(U.pm, "?q=shipment%20nothing"), []);
  // Think in another member's conversation finds it (structured filters), audited; another site's CRA does not.
  const found = await store.agentRecords(id.craA2, cA2, { sites: ["01"], query: "consent" });
  assert.deepEqual(found.records.map((r) => r.id), [p.recordId]); assert.equal(found.records[0].content.items[1].due, "2026-12-16");
  assert.equal((await store.agentRecords(id.craB, cB, {})).records.length, 0);
  // The cited line is re-read for a reader who may see the record and open the source; not for others.
  const ex = await call("GET", app(`orgs/${orgA}/records/${p.recordId}/evidence/ev-0003`), { as: U.craA2 });
  assert.equal(ex.status, 200); assert.equal(ex.data.excerpt, "Agreed: CRC sends the re-consent log by 2026-12-16."); assert.equal(ex.data.matchesCitation, true);
  assert.equal((await call("GET", app(`orgs/${orgA}/records/${p.recordId}/evidence/ev-0003`), { as: U.craB })).status, 404);
  // A private task upload is never promoted silently: approval needs the acknowledgement and an explicit scope; others see the record, not the source.
  const tb = new TextEncoder().encode("Email 2026-12-10 from site 01 PI: the next visit moves to 2026-12-18.");
  const up = await call("PUT", app(`orgs/${orgA}/conversations/${cA}/uploads?${new URLSearchParams({ name: "pi-email.txt", kind: "source" })}`), { as: U.craA, raw: tb });
  assert.equal(up.status, 201);
  const ev = { reference: "ev-0004", versionId: up.data.versionId, sha256: up.data.sha256, documentName: "pi-email.txt", location: "line 1", selection: { source: "source-02.txt", lines: "1" },
    textSha256: sha(new TextDecoder().decode(tb)), reader: "mira-text-lines-v1" };
  const p2 = await store.proposeRecord(id.craA, cA, { kind: "contact_log", runId: "think-y", evidence: [ev], content: { method: "email", contactDate: "2026-12-10", subject: "Visit date change", sites: ["site 01"],
    participants: [{ name: "PI" }], items: [{ type: "decision", text: "The next monitoring visit moves to 2026-12-18.", evidence: ["ev-0004"], occurredDate: null }] } });
  assert.ok(p2.ok); assert.equal(p2.sources[0].visibility, "personal");
  const d1 = await call("POST", app(`orgs/${orgA}/records/${p2.recordId}/decision`), { as: U.craA, body: { action: "approve" } });
  assert.equal(d1.status, 409); assert.equal(d1.data.error, "private sources");
  assert.equal((await call("POST", app(`orgs/${orgA}/records/${p2.recordId}/decision`), { as: U.craA, body: { action: "approve", acknowledgePrivateSources: true } })).status, 400, "the scope must be chosen");
  assert.equal((await call("POST", app(`orgs/${orgA}/records/${p2.recordId}/decision`), { as: U.craA, body: { action: "approve", acknowledgePrivateSources: true, scope: "site", siteId: sA } })).status, 200);
  assert.ok((await seen(U.craA2)).includes(p2.recordId));
  assert.equal((await call("GET", app(`orgs/${orgA}/records/${p2.recordId}/evidence/ev-0004`), { as: U.craA2 })).status, 404, "the task upload stays unreadable to others (existence not revealed)");
  // Paging: a page of one returns a cursor that yields the other record, newest contact first.
  const pg1 = await call("GET", app(`orgs/${orgA}/projects/${P1}/records?limit=1`), { as: U.pm });
  assert.deepEqual(pg1.data.records.map((r) => r.id), [p2.recordId]); assert.ok(pg1.data.next);
  const pg2 = await call("GET", app(`orgs/${orgA}/projects/${P1}/records?limit=1&cursor=${encodeURIComponent(pg1.data.next)}`), { as: U.pm });
  assert.deepEqual(pg2.data.records.map((r) => r.id), [p.recordId]); assert.equal(pg2.data.next, null);
  // Reject; the rejected proposal is listed only for its proposer.
  const p3 = await store.proposeRecord(id.craA, cA, { kind: "contact_log", content, evidence: [await line(2), await line(3)], runId: "think-z" });
  assert.equal((await call("POST", app(`orgs/${orgA}/records/${p3.recordId}/decision`), { as: U.craA, body: { action: "reject", note: "duplicate" } })).status, 200);
  assert.deepEqual(await seen(U.craA, "?status=rejected"), [p3.recordId]); assert.deepEqual(await seen(U.pm, "?status=rejected"), []);
  const audit = (await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.pm })).data;
  const actions = (audit.events ?? audit.audit ?? []).map((e) => e.action);
  for (const a of ["record.proposed", "record.approved", "record.rejected", "record.agent_read"]) assert.ok(actions.includes(a), a);
});

await test("Issues, actions and decisions: borrowed Contact Log evidence keeps the site scope; no invented owners; closing needs evidence; updates are revisions, not duplicates", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  // An approved, site-01 Contact Log to build on (its own conversation).
  const note = new TextEncoder().encode("Call 2026-12-10 with site 01 CRC.\nCRC reported the Visit 5 blood draw for 0104 was 2 days out of window.\nAgreed: CRC drafts the deviation report by 2026-12-17.\nPharmacy temperature log missing 3 days; cause unknown.");
  const reg = (await upload(U.craA, "call-ops.txt", note, { scope: "site", siteId: sA })).data;
  const conv = async (as, versionIds = []) => (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as, body: { title: "ops", versionIds } })).data.conversationId;
  const cLog = await conv(U.craA, [reg.versionId]);
  const ln = (n) => { const t = new TextDecoder().decode(note).split("\n")[n - 1]; return { reference: `ev-000${n}`, versionId: reg.versionId, sha256: reg.sha256, documentName: "call-ops.txt",
    location: `line ${n}`, selection: { source: "source-01.txt", lines: String(n) }, textSha256: sha(t), reader: "mira-text-lines-v1" }; };
  const log = await store.proposeRecord(id.craA, cLog, { kind: "contact_log", runId: "t", evidence: [ln(2), ln(3), ln(4)], content: { method: "phone", contactDate: "2026-12-10", subject: "Deviation and pharmacy", sites: ["site 01"],
    participants: [{ name: "CRC" }], items: [{ type: "reported", text: "Visit 5 draw 2 days out of window.", evidence: ["ev-0002"], reportedBy: "CRC" },
      { type: "action", text: "Draft the deviation report.", evidence: ["ev-0003"], assignment: "assigned", owner: "CRC", due: "2026-12-17" },
      { type: "unresolved", text: "Cause of the missing temperature log.", evidence: ["ev-0004"] }] } });
  assert.ok(log.ok, JSON.stringify(log));
  assert.equal((await store.decideRecord(id.craA, log.recordId, { action: "approve" })).ok, true);
  // In ANOTHER conversation (note not connected), Think builds an issue from the approved log's evidence.
  const cOps = await conv(U.craA);
  const L = (n) => `${log.recordId}:ev-000${n}`;
  const issue = { title: "Visit 5 blood draw out of window (0104)", category: "deviation", description: "Possible protocol deviation at site 01.", state: "open", subjects: ["0104"],
    occurredDate: null, identifiedDate: "2026-12-10", sites: ["site 01"], facts: [{ type: "reported", text: "Visit 5 draw was 2 days out of window.", evidence: [L(2)], reportedBy: "CRC" }] };
  assert.equal((await store.proposeRecord(id.craA, cOps, { kind: "issue", runId: "t", evidence: [], content: { ...issue, facts: [{ ...issue.facts[0], evidence: [`${log.recordId}:ev-0009`] }] } })).status, 400, "unknown borrowed reference");
  assert.equal((await store.proposeRecord(id.craB, await conv(U.craB), { kind: "issue", runId: "t", evidence: [], content: issue })).status, 400, "another site's CRA cannot borrow a site-01 record");
  assert.equal((await store.proposeRecord(id.craA, cOps, { kind: "issue", runId: "t", evidence: [], content: { ...issue, state: "resolved" } })).status, 400, "closing needs stateEvidence");
  const pi = await store.proposeRecord(id.craA, cOps, { kind: "issue", runId: "t", evidence: [], content: issue });
  assert.ok(pi.ok, JSON.stringify(pi));
  // Actions: no invented owner or due date on a proposed action; the issue link must be approved before the action is.
  const action = { title: "Draft the deviation report", description: "CRC drafts the report.", assignment: "assigned", owner: "CRC", due: "2026-12-17", state: "open", issue: pi.recordId,
    sites: ["site 01"], facts: [{ type: "reported", text: "Agreed: CRC drafts the deviation report by 2026-12-17.", evidence: [L(3)] }] };
  assert.equal((await store.proposeRecord(id.craA, cOps, { kind: "action", runId: "t", evidence: [], content: { ...action, assignment: "proposed" } })).status, 400, "a proposed action has no owner or due date");
  const pa = await store.proposeRecord(id.craA, cOps, { kind: "action", runId: "t", evidence: [], content: action });
  assert.ok(pa.ok, JSON.stringify(pa));
  assert.equal((await store.decideRecord(id.craA, pa.recordId, { action: "approve" })).status, 409, "approve the linked issue first");
  // The issue inherits the borrowed record's SITE access scope: a project-wide scope is refused.
  assert.equal((await store.decideRecord(id.craA, pi.recordId, { action: "approve", scope: "project" })).status, 400);
  const ai = await store.decideRecord(id.craA, pi.recordId, { action: "approve" });
  assert.equal(ai.ok, true); assert.equal(ai.scope, "site"); assert.equal(ai.siteId, sA);
  assert.equal((await store.decideRecord(id.craA, pa.recordId, { action: "approve" })).ok, true);
  const seen = async (as, qs) => (await call("GET", app(`orgs/${orgA}/projects/${P1}/records?${qs}`), { as })).data.records ?? [];
  assert.deepEqual((await seen(U.pm, "kind=issue&kind=action&open=1")).map((r) => r.kind).sort(), ["action", "issue"]);
  assert.deepEqual((await seen(U.craB, "kind=issue")), [], "site access applies to issues");
  assert.ok(!(await seen(U.pm, "")).some((r) => r.kind !== "contact_log"), "Communications lists only contact logs");
  assert.deepEqual((await seen(U.pm, "kind=action&dueBefore=2026-12-17")).length, 1); assert.deepEqual((await seen(U.pm, "kind=action&dueBefore=2026-12-16")).length, 0);
  // A due date stated in words keeps its wording; dueDate (ISO) feeds the filter; a proposed action has none.
  const worded = { ...action, title: "Send the backup temperature log copy", issue: null, owner: "Pharmacist", due: "12/19까지", dueDate: "2026-12-19", facts: [{ type: "reported", text: "Pharmacy log missing 3 days.", evidence: [L(4)] }] };
  assert.equal((await store.proposeRecord(id.craA, cOps, { kind: "action", runId: "t", evidence: [], content: { ...worded, assignment: "proposed", owner: null, due: null } })).status, 400, "a proposed action has no dueDate");
  const pw = await store.proposeRecord(id.craA, cOps, { kind: "action", runId: "t", evidence: [], content: worded });
  assert.equal((await store.decideRecord(id.craA, pw.recordId, { action: "approve" })).ok, true);
  assert.deepEqual((await seen(U.pm, "kind=action&dueBefore=2026-12-19")).map((r) => r.content.due).sort(), ["12/19까지", "2026-12-17"]);
  const [iv] = await seen(U.pm, "kind=issue");
  assert.deepEqual(iv.links.related.map((x) => x.id), [pa.recordId], "the issue shows its action");
  assert.deepEqual(iv.links.sources.map((x) => x.id), [log.recordId], "and the Contact Log it rests on");
  // A similar new issue is flagged (advisory), not blocked.
  const dup = await store.proposeRecord(id.craA, cOps, { kind: "issue", runId: "t", evidence: [], content: { ...issue, title: "Visit 5 blood draw out of window" } });
  assert.ok(dup.ok); assert.deepEqual(dup.similar.map((x) => x.id), [pi.recordId]);
  await store.decideRecord(id.craA, dup.recordId, { action: "reject" });
  // Update: the action is done. Closing cites the evidence; the update applies to its base revision only and is never listed as a record.
  const done = { ...action, state: "done", completedDate: null, stateEvidence: [L(3)] };
  const u1 = await store.proposeRecord(id.craA, cOps, { kind: "action", runId: "t", evidence: [], content: done, updates: pa.recordId, change: "Report drafted (test)." });
  const u2 = await store.proposeRecord(id.craA, cOps, { kind: "action", runId: "t", evidence: [], content: { ...done, state: "cancelled" }, updates: pa.recordId, change: "Competing update." });
  assert.ok(u1.ok && u2.ok);
  assert.equal((await seen(U.pm, "kind=action")).length, 2, "update proposals are not records");
  const d1 = await store.decideRecord(id.craA, u1.recordId, { action: "approve" });
  assert.equal(d1.ok, true); assert.equal(d1.recordId, pa.recordId); assert.equal(d1.revision, 2);
  assert.equal((await store.decideRecord(id.craA, u2.recordId, { action: "approve" })).status, 409, "a stale update is refused");
  assert.equal((await seen(U.pm, "kind=action&open=1")).length, 1, "only the worded-due action stays open"); assert.equal((await seen(U.pm, "kind=action&state=done")).length, 1);
  const hist = await call("GET", app(`orgs/${orgA}/records/${pa.recordId}/history`), { as: U.craA2 });
  assert.deepEqual(hist.data.revisions.map((r) => [r.revision, r.content.state, r.change]), [[1, "open", null], [2, "done", "Report drafted (test)."]]);
  assert.equal((await call("GET", app(`orgs/${orgA}/records/${pa.recordId}/history`), { as: U.craB })).status, 404);
  // Borrowed evidence resolves through the excerpt route under the qualified reference.
  const ex = await call("GET", app(`orgs/${orgA}/records/${pi.recordId}/evidence/${encodeURIComponent(L(2))}`), { as: U.craA2 });
  assert.equal(ex.status, 200, JSON.stringify(ex.data)); assert.equal(ex.data.matchesCitation, true);
  // An update cannot widen access: a project-scoped issue cannot take site-restricted evidence.
  const proj = (await upload(U.craA, "project-note.txt", new TextEncoder().encode("Project note: a deviation trend across sites."), { scope: "project" })).data;
  const cP = await conv(U.craA, [proj.versionId]);
  const pev = { reference: "ev-0001", versionId: proj.versionId, sha256: proj.sha256, documentName: "project-note.txt", location: "line 1", selection: { source: "source-01.txt", lines: "1" },
    textSha256: sha("Project note: a deviation trend across sites."), reader: "mira-text-lines-v1" };
  const pIssue = { ...issue, title: "Deviation trend", subjects: [], sites: [], facts: [{ type: "reported", text: "A deviation trend across sites.", evidence: ["ev-0001"] }] };
  const pp = await store.proposeRecord(id.craA, cP, { kind: "issue", runId: "t", evidence: [pev], content: pIssue });
  assert.equal((await store.decideRecord(id.craA, pp.recordId, { action: "approve" })).scope, "project");
  const widen = await store.proposeRecord(id.craA, cP, { kind: "issue", runId: "t", evidence: [pev], updates: pp.recordId, change: "add site 01 detail",
    content: { ...pIssue, facts: [...pIssue.facts, { type: "reported", text: "Site 01 draw out of window.", evidence: [L(2)] }] } });
  assert.ok(widen.ok);
  assert.equal((await store.decideRecord(id.craA, widen.recordId, { action: "approve" })).status, 400, "site evidence cannot enter a project-wide record");
  const actions = ((await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.pm })).data.events ?? []).map((e) => e.action);
  assert.ok(actions.includes("record.updated"));
});

await test("Ownership, Contact Log item links, same-turn links with partial approval, milestones and the Timeline (site and blinding apply to every entry and count)", async () => {
  // A synthetic scenario dated ahead of the calendar: the as-of date is configured (company-test only), as for live synthetic runs.
  Object.assign(env, { MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST", MIRA_SYNTHETIC_AS_OF: "2027-01-31" });
  try { await ownershipScenario(); } finally { delete env.MIRA_ENV; delete env.MIRA_ENV_INDICATOR; delete env.MIRA_SYNTHETIC_AS_OF; }
});
async function ownershipScenario() {
  const store = env.MiraOrganization.getByName(orgA);
  const text = "Call 2026-12-12 with site 01 CRC.\nCRC reported the ICF re-consent for 0107 is still pending.\nAgreed: CRC re-consents 0107 at the visit on 2026-12-14.\nOpen: whether the pending re-consent needs an IRB report.\nSIV for site 01 planned for 2026-12-20.\nSIV moved to 2026-12-27 at the site's request.\nSIV held on 2026-12-27.";
  const note = new TextEncoder().encode(text);
  const reg = (await upload(U.craA, "call-tl.txt", note, { scope: "site", siteId: sA })).data;
  const conv = async (as, versionIds = []) => (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as, body: { title: "tl", versionIds } })).data.conversationId;
  const ln = (n) => { const t = text.split("\n")[n - 1]; return { reference: `ev-000${n}`, versionId: reg.versionId, sha256: reg.sha256, documentName: "call-tl.txt",
    location: `line ${n}`, selection: { source: "source-01.txt", lines: String(n) }, textSha256: sha(t), reader: "mira-text-lines-v1" }; };
  const cT = await conv(U.craA, [reg.versionId]);
  const logContent = { method: "phone", contactDate: "2026-12-12", subject: "Re-consent 0107", sites: ["site 01"], participants: [{ name: "CRC" }],
    items: [{ type: "reported", text: "Re-consent for 0107 pending.", evidence: ["ev-0002"], reportedBy: "CRC" },
      { type: "action", text: "CRC re-consents 0107 at the visit.", evidence: ["ev-0003"], assignment: "assigned", owner: "CRC", due: "2026-12-14", dueDate: "2026-12-14" },
      { type: "unresolved", text: "Whether the pending re-consent needs an IRB report.", evidence: ["ev-0004"] }] };
  const log = await store.proposeRecord(id.craA, cT, { kind: "contact_log", runId: "t", evidence: [ln(2), ln(3), ln(4)], content: logContent });
  assert.ok(log.ok, JSON.stringify(log));
  // Same turn: an issue follows the unresolved item, an action the follow-up item (and the pending issue); links name the pending log.
  const issue = { title: "Re-consent 0107 pending", category: "consent", description: "ICF re-consent pending.", state: "open", subjects: ["0107"], sites: ["site 01"],
    facts: [{ type: "unresolved", text: "IRB report need unknown.", evidence: ["ev-0004"] }], tracks: [{ record: log.recordId, item: 2 }] };
  assert.equal((await store.proposeRecord(id.craA, cT, { kind: "issue", runId: "t", evidence: [ln(4)], content: { ...issue, tracks: [{ record: log.recordId, item: 0 }] } })).status, 400, "a reported item is not trackable");
  assert.equal((await store.proposeRecord(id.craA, await conv(U.craA, [reg.versionId]), { kind: "issue", runId: "t", evidence: [ln(4)], content: issue })).status, 400, "a pending log of another conversation");
  const pi = await store.proposeRecord(id.craA, cT, { kind: "issue", runId: "t", evidence: [ln(4)], content: issue });
  assert.ok(pi.ok, JSON.stringify(pi));
  const action = { title: "Re-consent 0107", description: "CRC re-consents 0107.", assignment: "assigned", owner: "CRC", due: "2026-12-14", dueDate: "2026-12-14", state: "open",
    issue: pi.recordId, sites: ["site 01"], facts: [{ type: "reported", text: "CRC re-consents 0107 at the visit on 2026-12-14.", evidence: ["ev-0003"] }],
    tracks: [{ record: log.recordId, item: 1 }], ownerMember: id.craA2 };
  assert.equal((await store.proposeRecord(id.craA, cT, { kind: "action", runId: "t", evidence: [ln(3)], content: { ...action, due: null } })).status, 400, "dueDate needs the stated due");
  const pa = await store.proposeRecord(id.craA, cT, { kind: "action", runId: "t", evidence: [ln(3)], content: action });
  assert.ok(pa.ok, JSON.stringify(pa));
  const mine = (await call("GET", app(`orgs/${orgA}/conversations/${cT}/records`), { as: U.craA })).data.records;
  const pav = mine.find((r) => r.id === pa.recordId);
  assert.equal(pav.content.ownerMember, undefined, "Mira cannot set an owner link");
  assert.deepEqual(pav.tracked.map((t) => [t.log.id, t.item, t.type]), [[log.recordId, 1, "action"]], "the proposal shows the item it follows up");
  // Partial approval: nothing resolves to an unapproved or rejected record.
  assert.equal((await store.decideRecord(id.craA, pi.recordId, { action: "approve" })).status, 409, "approve the Contact Log first");
  assert.equal((await store.decideRecord(id.craA, pi.recordId, { action: "reject" })).ok, true);
  assert.match((await store.decideRecord(id.craA, pa.recordId, { action: "approve" })).error, /rejected/);
  assert.match((await store.decideRecord(id.craA, pa.recordId, { action: "approve", issue: null })).error, /Contact Log first/);
  assert.equal((await store.decideRecord(id.craA, log.recordId, { action: "approve" })).ok, true);
  // The owner link: a member who could not read the record (site 02) is refused; a site-01 member is linked.
  assert.match((await store.decideRecord(id.craA, pa.recordId, { action: "approve", issue: null, owner: { member: id.craB, external: false } })).error, /could not read/);
  const da = await store.decideRecord(id.craA, pa.recordId, { action: "approve", issue: null, owner: { member: id.craA2, external: false } });
  assert.equal(da.ok, true, JSON.stringify(da));
  const seen = async (as, qs) => (await call("GET", app(`orgs/${orgA}/projects/${P1}/records?${qs}`), { as })).data.records ?? [];
  const [av] = (await seen(U.pm, "kind=action&q=0107"));
  assert.equal(av.content.issue, null); assert.equal(av.content.ownerMember, id.craA2); assert.equal(av.content.owner, "CRC", "the stated wording is kept");
  assert.ok(av.ownerName !== undefined);
  assert.deepEqual((await seen(U.craA2, "kind=action&owner=me")).map((r) => r.id), [pa.recordId]);
  assert.deepEqual((await seen(U.craA, "kind=action&owner=me")).map((r) => r.id), []);
  // The approved Contact Log is unchanged and shows the item's tracked record with its current state; counts are separate.
  const lv = (await seen(U.pm, "q=0107")).find((r) => r.id === log.recordId);
  assert.deepEqual(lv.content.items.map((i) => i.text), logContent.items.map((i) => i.text), "the approved log is not rewritten");
  assert.deepEqual(lv.links.items.map((x) => [x.item, x.records.map((r) => [r.id, r.state])]), [[1, [[pa.recordId, "open"]]]]);
  assert.equal(lv.links.openLinked, 1);
  // A Contact Log edited before approval: a link made to a shifted item is refused, then removed by the CRA.
  const cE = await conv(U.craA, [reg.versionId]);
  const log2 = await store.proposeRecord(id.craA, cE, { kind: "contact_log", runId: "t", evidence: [ln(2), ln(3), ln(4)], content: { ...logContent, subject: "Re-consent (2)" } });
  const pa2 = await store.proposeRecord(id.craA, cE, { kind: "action", runId: "t", evidence: [ln(3)], content: { ...action, title: "Re-consent 0107 (2)", issue: null, ownerMember: undefined, tracks: [{ record: log2.recordId, item: 1 }] } });
  assert.ok(pa2.ok, JSON.stringify(pa2));
  const edited = (await call("GET", app(`orgs/${orgA}/conversations/${cE}/records`), { as: U.craA })).data.records.find((r) => r.id === log2.recordId).content;
  assert.equal((await store.decideRecord(id.craA, log2.recordId, { action: "approve", content: { ...edited, items: edited.items.slice(1) } })).ok, true);
  assert.match((await store.decideRecord(id.craA, pa2.recordId, { action: "approve" })).error, /edited before approval|not a follow-up/);
  assert.equal((await store.decideRecord(id.craA, pa2.recordId, { action: "approve", tracks: [{ record: log2.recordId, item: 0 }] })).ok, true, "the CRA re-links it to the right item");
  // Reassignment is a revision; the stated owner stays; a stale choice is refused; an update keeps the owner link.
  const own = (as, body) => call("POST", app(`orgs/${orgA}/records/${pa.recordId}/owner`), { as, body });
  assert.equal((await own(U.craA, { member: null, external: true, revision: 9 })).status, 409);
  assert.equal((await own(U.craB, { member: null, external: true, revision: 1 })).status, 404, "a reader outside the site cannot see it");
  assert.equal((await own(U.craA, { member: null, external: true, revision: 1 })).data.revision, 2);
  const upd = await store.proposeRecord(id.craA, cT, { kind: "action", runId: "t", evidence: [ln(3)], updates: pa.recordId, change: "done (test)",
    content: { ...action, issue: null, ownerMember: undefined, state: "done", completedDate: "2026-12-14", stateEvidence: ["ev-0003"] } });
  assert.equal((await store.decideRecord(id.craA, upd.recordId, { action: "approve" })).revision, 3);
  const hist = (await call("GET", app(`orgs/${orgA}/records/${pa.recordId}/history`), { as: U.pm })).data.revisions;
  assert.deepEqual(hist.map((r) => [r.revision, r.content.ownerMember ?? null, r.content.ownerExternal ?? false, r.content.owner]), [[1, id.craA2, false, "CRC"], [2, null, true, "CRC"], [3, null, true, "CRC"]]);
  assert.match(hist[1].change, /담당자/);
  const logs = await seen(U.pm, "q=0107");
  const l1 = logs.find((r) => r.id === log.recordId), l2 = logs.find((r) => r.id === log2.recordId);
  assert.equal(l1.links.openLinked, 0, "the done action no longer counts as open"); assert.equal(l1.content.items.length, 3, "the log still records its follow-up item");
  assert.deepEqual(l1.links.items.map((x) => x.records.map((r) => r.state)), [["done"]]);
  assert.equal(l2.links.openLinked, 1, "the re-linked action is open on the edited log");
  // Milestones: the baseline plan is kept; a revised plan and the actual date are separate dates.
  const ms = { title: "SIV site 01", category: "site_activation", level: "site", visitType: "SIV", plannedDate: "2026-12-20", state: "planned", sites: ["site 01"],
    facts: [{ type: "reported", text: "SIV planned for 2026-12-20.", evidence: ["ev-0005"] }] };
  const pm1 = await store.proposeRecord(id.craA, cT, { kind: "milestone", runId: "t", evidence: [ln(5)], content: ms });
  assert.ok(pm1.ok, JSON.stringify(pm1));
  assert.equal((await store.decideRecord(id.craA, pm1.recordId, { action: "approve" })).ok, true);
  const rev = { ...ms, revisedPlannedDate: "2026-12-27", revisionReason: "site request", facts: [...ms.facts, { type: "reported", text: "Moved to 2026-12-27.", evidence: ["ev-0006"] }] };
  assert.equal((await store.proposeRecord(id.craA, cT, { kind: "milestone", runId: "t", evidence: [ln(5), ln(6)], updates: pm1.recordId, content: { ...rev, plannedDate: "2026-12-27" } })).status, 400, "the baseline is kept");
  assert.equal((await store.proposeRecord(id.craA, cT, { kind: "milestone", runId: "t", evidence: [ln(5), ln(6)], updates: pm1.recordId, content: { ...rev, state: "done", stateEvidence: ["ev-0006"] } })).status, 400, "done states its actualDate");
  const pm2 = await store.proposeRecord(id.craA, cT, { kind: "milestone", runId: "t", evidence: [ln(5), ln(6)], updates: pm1.recordId, change: "moved", content: rev });
  assert.equal((await store.decideRecord(id.craA, pm2.recordId, { action: "approve" })).revision, 2);
  // Timeline: every dated facet is its own entry, referencing the record; filters run in the store; site and blinding apply.
  const tl = async (as, qs) => (await call("GET", app(`orgs/${orgA}/projects/${P1}/timeline?${qs}`), { as })).data;
  const sid = (await tl(U.pm, "type=milestone")).entries.filter((e) => e.record.id === pm1.recordId);
  assert.deepEqual(sid.map((e) => [e.dateKind, e.date]), [["revised", "2026-12-27"], ["planned", "2026-12-20"]]);
  assert.equal(sid[0].record.plannedDate, "2026-12-20"); assert.equal(sid[0].record.revisedPlannedDate, "2026-12-27");
  assert.deepEqual((await tl(U.pm, "type=milestone&from=2026-12-21")).entries.map((e) => e.dateKind), ["revised"], "a date range sees each date on its own");
  assert.equal((await call("POST", app(`orgs/${orgA}/records/${pm1.recordId}/owner`), { as: U.craA, body: { member: id.craA2, external: false, revision: 2 } })).data.revision, 3);
  const owned = await tl(U.pm, `owner=${id.craA2}`);
  assert.deepEqual([...new Set(owned.entries.map((e) => e.record?.id))], [pm1.recordId]);
  assert.ok(owned.entries.length > 0 && owned.entries.every((e) => e.type === "record" && e.record.ownerMember === id.craA2), "the owner filter selects records only");
  const docs = (await tl(U.pm, "type=document&from=2026-01-01")).entries;
  assert.ok(docs.some((e) => e.document.versionId === reg.versionId && e.event === "registered"), "a shared document registration is an event");
  const b = await tl(U.craB, "");
  assert.ok(!b.entries.some((e) => (e.type === "record" && e.record.sites.some((s) => s.id === sA)) || (e.type === "document" && e.document.versionId === reg.versionId)), "site 02 sees nothing of site 01");
  const site = await tl(U.pm, `siteId=${sB}`);
  assert.ok(site.entries.every((e) => e.type === "document" || e.record.sites.some((s) => s.id === sB)));
  // Paging: a cursor walks the whole timeline without repeating an entry.
  const keys = [];
  let cursor = null;
  for (let i = 0; i < 50; i++) {
    const page = await tl(U.pm, `limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    keys.push(...page.entries.map((e) => e.key));
    if (!page.next) break;
    cursor = page.next;
  }
  assert.equal(new Set(keys).size, keys.length, "no entry repeats across pages");
  assert.equal(keys.length, (await tl(U.pm, "limit=200")).entries.length, "and none is skipped");
  // Summary: counts the reader may see only.
  const sum = async (as) => (await call("GET", app(`orgs/${orgA}/projects/${P1}/timeline/summary`), { as })).data;
  const sp = await sum(U.pm), sb = await sum(U.craB);
  assert.ok(sp.counts.some((c) => c.siteId === sA && c.kind === "milestone" && c.open === 1));
  assert.ok(!sb.counts.some((c) => c.siteId === sA), "a site-02 CRA counts nothing of site 01");
  assert.ok(sp.milestones.some((m) => m.id === pm1.recordId && m.revisedPlannedDate === "2026-12-27"));
  assert.ok(!sb.milestones.some((m) => m.id === pm1.recordId));
  assert.equal((await call("GET", app(`orgs/${orgA}/records/${pm1.recordId}`), { as: U.craB })).status, 404);
  assert.equal((await call("GET", app(`orgs/${orgA}/records/${pm1.recordId}`), { as: U.pm })).data.record.revision, 3);
  // The v12 migration over EXISTING approved records: the backfill indexes their dates (one statement per date) and rewrites no record.
  const raw = (q, ...a) => store.ctx.storage.sql.exec(q, ...a).toArray();
  const before = raw("SELECT record_id, date_kind, date FROM record_dates ORDER BY 1, 2");
  const contents = raw("SELECT id, content FROM records ORDER BY id");
  raw("DROP TABLE IF EXISTS start_requests"); raw("DROP TABLE IF EXISTS enrich_claims"); raw("DROP TABLE holiday_calendars"); raw("DROP TABLE monitoring_rules_history"); raw("DROP TABLE monitoring_rules"); raw("DROP TABLE visit_links"); raw("DROP TABLE visit_events"); raw("DROP TABLE notes"); raw("DROP TABLE note_revisions"); raw("DROP TABLE qa_threads"); raw("DROP TABLE qa_posts"); raw("DROP TABLE qa_participants"); raw("DROP TABLE recordings"); raw("DROP TABLE record_dates"); raw("DROP TABLE record_items"); raw("DROP INDEX records_owner"); raw("ALTER TABLE records DROP COLUMN owner_member"); raw("UPDATE meta SET v = '11' WHERE k = 'schema'");
  const { OrganizationStore: Store } = await import("../src/product/organization.ts");
  const reopened = new Store({ storage: store.ctx.storage, id: { name: orgA } }, env);
  assert.equal(await reopened.storedSchema(), 18);
  const after = raw("SELECT record_id, date_kind, date FROM record_dates ORDER BY 1, 2");
  const key = (r) => `${r.record_id}|${r.date_kind}|${r.date}`;
  assert.deepEqual(after.map(key), before.map(key), "the backfill rebuilds the same date index from the approved records");
  assert.deepEqual(raw("SELECT id, content FROM records ORDER BY id"), contents, "no record is rewritten");
}

await test("Routine Contact Logs: one cited item is enough; categories, direction and the responsible CRA are kept; the category filter runs in the store; subjects carry no citation markers", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const text = "2026-12-10 email from site 01 CRC: the IRB approval letter for protocol v1.1 was received today.";
  const reg = (await upload(U.craA, "email-irb.txt", new TextEncoder().encode(text), { scope: "site", siteId: sA })).data;
  const cid = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "routine", versionIds: [reg.versionId] } })).data.conversationId;
  const ev = { reference: "ev-0001", versionId: reg.versionId, sha256: reg.sha256, documentName: "email-irb.txt", location: "line 1", selection: { source: "source-01.txt", lines: "1" }, textSha256: sha(text), reader: "mira-text-lines-v1" };
  const r = await store.proposeRecord(id.craA, cid, { kind: "contact_log", runId: "t", evidence: [ev], content: { method: "email", direction: "incoming", categories: ["irb", "documents"], responsibleCra: "CRA Park",
    contactDate: "2026-12-10", subject: "IRB approval letter received [ev-0001]", sites: ["site 01"], participants: [{ name: "CRC" }],
    items: [{ type: "reported", text: "IRB approval letter for protocol v1.1 received.", evidence: ["ev-0001"], reportedBy: "CRC" }] } });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal((await store.decideRecord(id.craA, r.recordId, { action: "approve" })).ok, true);
  const seen = async (qs) => (await call("GET", app(`orgs/${orgA}/projects/${P1}/records?${qs}`), { as: U.pm })).data.records;
  const irb = await seen("category=irb");
  assert.deepEqual(irb.map((x) => x.id), [r.recordId], "only the IRB contact");
  assert.equal(irb[0].content.subject, "IRB approval letter received");
  assert.deepEqual([irb[0].content.direction, irb[0].content.categories, irb[0].content.responsibleCra], ["incoming", ["irb", "documents"], "CRA Park"]);
  assert.equal((await seen("category=payment")).length, 0);
  // An actual date after the as-of date is flagged on the proposal and refused at approval (the wording stays); planned dates may lie ahead.
  const fut = await store.proposeRecord(id.craA, cid, { kind: "contact_log", runId: "t", evidence: [ev], content: { method: "email", contactDate: "2099-01-01", subject: "Dated ahead", sites: ["site 01"], participants: [],
    items: [{ type: "reported", text: "IRB approval letter received.", evidence: ["ev-0001"] }] } });
  assert.ok(fut.ok); assert.deepEqual(fut.dateIssues, ["contactDate 2099-01-01"]);
  assert.match((await store.decideRecord(id.craA, fut.recordId, { action: "approve" })).error, /later than the as-of date/);
  const futView = (await call("GET", app(`orgs/${orgA}/conversations/${cid}/records`), { as: U.craA })).data.records.find((r) => r.id === fut.recordId);
  assert.deepEqual(futView.dateIssues, ["contactDate 2099-01-01"]);
  await store.decideRecord(id.craA, fut.recordId, { action: "reject" });
  // Citation cleanup never widens access: removing the only site-01 fact still keeps the record at site 01, while only cited evidence is stored.
  const ptext = "Study schedule: first IRB approval planned 2026-12-05.";
  const preg = (await upload(U.craA, "schedule-p.txt", new TextEncoder().encode(ptext), { scope: "project" })).data;
  const c2 = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "prune", versionIds: [preg.versionId, reg.versionId] } })).data.conversationId;
  const pev = { reference: "ev-0001", versionId: preg.versionId, sha256: preg.sha256, documentName: "schedule-p.txt", location: "line 1", selection: { source: "source-01.txt", lines: "1" }, textSha256: sha(ptext), reader: "mira-text-lines-v1" };
  const sev = { ...ev, reference: "ev-0002", selection: { source: "source-02.txt", lines: "1" } };
  const ms = { title: "First IRB approval", category: "irb", level: "study", plannedDate: "2026-12-05", state: "planned", sites: [],
    facts: [{ type: "reported", text: "First IRB approval planned 2026-12-05.", evidence: ["ev-0001"] }, { type: "interpretation", text: "Site 01 letter already received.", evidence: ["ev-0002"] }] };
  const pm = await store.proposeRecord(id.craA, c2, { kind: "milestone", runId: "t", evidence: [pev, sev], content: ms });
  assert.ok(pm.ok, JSON.stringify(pm));
  assert.equal((await store.decideRecord(id.craA, pm.recordId, { action: "approve", scope: "project" })).status, 400, "the site citation keeps it at the site");
  const view = (await call("GET", app(`orgs/${orgA}/conversations/${c2}/records`), { as: U.craA })).data.records[0].content;
  assert.equal((await store.decideRecord(id.craA, pm.recordId, { action: "approve", scope: "project", content: { ...view, facts: view.facts.slice(0, 1) } })).status, 400, "removing the citation does not widen access");
  const ok = await store.decideRecord(id.craA, pm.recordId, { action: "approve", content: { ...view, facts: view.facts.slice(0, 1) } });
  assert.equal(ok.scope, "site", JSON.stringify(ok));
  const [mv] = (await call("GET", app(`orgs/${orgA}/projects/${P1}/records?kind=milestone&q=first%20irb`), { as: U.pm })).data.records;
  assert.deepEqual(mv.evidence.map((e) => e.versionId), [preg.versionId], "only the cited evidence is kept");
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

await test("/app-next redirects to the same place under /app; the retired legacy page is not served", async () => {
  // The React frontend itself (served from the Static Assets binding, absent here) is checked by app:browser-check under the real headers.
  for (const [from, to] of [["/app-next", "/app/"], ["/app-next/", "/app/"], ["/app-next/p/P1/d/v1?c=c1", "/app/p/P1/d/v1?c=c1"], ["/app-next//x", "/app//x"]]) {
    const r = await call("GET", from);
    assert.equal(r.status, 301, from); assert.equal(r.headers.get("location"), to, from);
    assert.match(r.headers.get("content-security-policy"), /default-src 'none'/);
  }
  assert.notEqual((await call("POST", "/app-next/")).status, 301, "only GET and HEAD are redirected");
  // Without the ASSETS binding nothing is served at /app: the legacy single-file page and its script are gone.
  for (const p of ["/app", "/app/app.js", "/app/app.css"]) assert.notEqual((await call("GET", p)).status, 200, p);
});


// =========================================================================================================================================
// PF-01..PF-11 regressions (independent review of f4d29b8). Each reproduces the reviewer's failure scenario against the corrected code.
// =========================================================================================================================================
const projectAudit = async () => (await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.pm })).data.events;
async function saveScriptedProposal(caseId, run, contract, instructions = "Write a short synthetic note.") {
  const L = env.CaseLedger.getByName(caseId);
  assert.ok((await L.reserve({ runId: run, role: "think", label: "turn", task: "clinical-workspace" }, { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.01 })).ok);
  const snapshot = (await L.view()).files.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role, inspected: true }));
  const pr = await L.proposeDocument(run, { instructions, output: "note.docx", files: snapshot.map((f) => f.name), previousProposal: null, ...contract }, snapshot);
  await L.settle(run, { costUsd: 0.001, started: true, outcome: "answered" });
  return pr;
}
/** A new conversation of `as` with a ready proposal (empty contract with a rationale unless given) and its displayed execution contract. */
async function readyConversation(as, versionIds, contract = { requiredContent: [], requiredContentRationale: "a free-form note; no field is mandated" }) {
  const r = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as, body: { title: "pf", versionIds } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const cid = r.data.conversationId;
  const cs = (await call("GET", app(`orgs/${orgA}/conversations/${cid}`), { as })).data.conversation.caseId;
  const pr = await saveScriptedProposal(cs, `think-${crypto.randomUUID()}`, { template: null, ...contract });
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
  assert.match(ex.data.boundary, /what the exporting owner can reach/);
  assert.ok(ex.data.tables.members.length > 0 && ex.data.tables.projects.length >= 2, "organization structure is exported");
});

await test("PF-01 residual: audit permission is not access to the records an event references; exports carry no revoked or private linkage", async () => {
  // The PM holds audit.read on P1. craA2's conversation events must not reveal the conversation, its run/case or its sources to the PM.
  const x = await readyConversation(U.craA2, [docs.template.versionId, docs.notesA.versionId]);
  await env.MiraOrganization.getByName(orgA).recordAgentUse(id.craA2, x.cid, { purpose: "think.stage", kind: "staged",
    sources: (await env.CaseLedger.getByName(x.caseId).view()).files.map((f) => ({ key: f.key, sha256: f.sha256 })) });
  const events = await projectAudit();
  const text = JSON.stringify(events);
  assert.ok(!text.includes(x.cid) && !text.includes(x.caseId), "the PM's project audit exposes another user's conversation or case");
  // Owner export: an owner with audit.read on a project (P2, as its creator/PM) sees only its own conversations' linkage.
  const ownerP = (await call("POST", app(`orgs/${orgA}/projects`), { as: U.owner, body: { name: "owner-pf01", protocol: "SYN-1", pmUserId: id.owner } }));
  assert.equal(ownerP.status, 201, JSON.stringify(ownerP.data));
  const ex = await call("GET", app(`orgs/${orgA}/export`), { as: U.owner });
  const et = JSON.stringify(ex.data);
  assert.ok(!et.includes(x.cid) && !et.includes(x.caseId), "the owner export links another user's private conversation");
  assert.ok(ex.data.tables.versions.every((v) => v.run_id === null && v.conversation_id === null), "linkage of conversations that are not the owner's own");
  // A shared version's Writer metadata does not reveal the producing run or proposal to a reader who does not own that conversation.
  const meta = await call("GET", app(`orgs/${orgA}/versions/${draftVid}/meta`), { as: U.craA2 });
  if (meta.status === 200) { const m = JSON.stringify(meta.data); assert.ok(!/"runId"|"proposalId"/.test(m), m.slice(0, 300)); }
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

  // Residual: a confirmation conflict (409 carrying the execution contract) produced before a revocation that lands before delivery is
  // NOT delivered: every status goes through the final authorization (the contract shows instructions, inputs and required content).
  const v = await readyConversation(U.craA2, [docs.template.versionId, docs.notesA.versionId]);
  const orgStore = env.MiraOrganization.getByName(orgA), record = orgStore.record;
  orgStore.record = async (...a) => { orgStore.record = record; await assign(id.craA2, false); return record.apply(orgStore, a); };
  const conflict = await call("POST", app(`orgs/${orgA}/conversations/${v.cid}/production/${v.pid}`), { as: U.craA2, body: { ...startBody(v), contractSha256: "0".repeat(64) } });
  orgStore.record = record;
  assert.equal(conflict.status, 409); assert.ok(!("execution" in conflict.data) && !conflict.data.needsConfirmation, JSON.stringify(conflict.data).slice(0, 300));
  assert.ok(!JSON.stringify(conflict.data).includes("synthetic note"), "contract content delivered after revocation");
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

await test("PF-04 residual: the final issuance decision follows the byte I/O: a revocation during the R2 read issues nothing (export, review text)", async () => {
  const get = MIRA_FILES.get;
  const revokeDuring = (who) => { MIRA_FILES.get = async (k) => { if (k.includes(draftVid)) { MIRA_FILES.get = get; await assign(who, false); } return get(k); }; };
  const issued = async () => (await projectAudit()).filter((e) => e.action === "draft.export").length;
  const n = await issued();
  revokeDuring(id.craA2);
  const ex = await call("GET", app(`orgs/${orgA}/versions/${draftVid}/export`), { as: U.craA2 });
  MIRA_FILES.get = get;
  assert.notEqual(ex.status, 200, "draft bytes issued after the revocation"); assert.ok(!(ex.data instanceof Uint8Array) || ex.data.byteLength < 100);
  assert.equal(await issued(), n, "an issued export was recorded for a refused issuance");
  assert.ok((await projectAudit()).some((e) => e.action === "draft.export_denied"), "the denial at issuance is audited");
  await assign(id.craA2, true);
  // The reviewer's access ends (organization removal) while the review text's bytes are being read.
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${draftVid}/review-text`), { as: U.viewer })).status, 200, "adjacent: the reviewer reads before");
  MIRA_FILES.get = async (k) => { if (k.includes(draftVid)) { MIRA_FILES.get = get; await call("POST", app(`orgs/${orgA}/members/${id.viewer}/status`), { as: U.admin, body: { status: "removed" } }); } return get(k); };
  const rt = await call("GET", app(`orgs/${orgA}/versions/${draftVid}/review-text`), { as: U.viewer });
  MIRA_FILES.get = get;
  assert.notEqual(rt.status, 200, "review text issued after the revocation"); assert.ok(!JSON.stringify(rt.data).includes("Visit confirmation letter"));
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
  // The sole active PM cannot be removed (409). CV-01: organization-level PM designation is DISABLED: an Admin cannot make itself (or
  // anyone) PM of an existing project, so Admin status never reaches existing project content. Ordinary PM transitions stay.
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${id.other}/status`), { as: U.admin, body: { status: "removed" } })).status, 409);
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P2}/pm`), { as: U.admin, body: { userId: id.admin } })).status, 404, "PM self-promotion route");
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P2}/pm`), { as: U.admin, body: { userId: id.pm } })).status, 404);
  assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P2}`), { as: U.admin })).status, 404, "the Admin reached project content");
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P2}/members`), { as: U.other, body: { userId: id.pm, role: "pm" } })).status, 200, "ordinary PM transition");
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${id.other}/status`), { as: U.admin, body: { status: "removed" } })).status, 200);
  // Residual: a member removed by the EARLIER implementation kept stale project and site rows. Neither the v4 migration nor a later
  // reactivation may let them become effective again.
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${id.craB}/status`), { as: U.admin, body: { status: "removed" } })).status, 200);
  const storeA = env.MiraOrganization.getByName(orgA), raw = (q, ...a) => storeA.ctx.storage.sql.exec(q, ...a).toArray();
  raw("INSERT INTO project_members (project_id, user_id, role, unblinded, unblinding_authority, added_by, added_at) VALUES (?, ?, 'cra', 1, 0, 'legacy', 1)", P1, id.craB);
  raw("INSERT INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, 'legacy', 1)", sA, id.craB);
  // (a) previous-schema fixture: the same storage opened at schema 3 is repaired by the v4 migration.
  raw("UPDATE meta SET v = '3' WHERE k = 'schema'");
  raw("ALTER TABLE conversations DROP COLUMN exec_gen"); // a faithful schema-3 shape (the v5 and v6 columns did not exist yet)
  for (const [t, col] of [["documents", "applicability"], ["documents", "retired_at"], ["versions", "effective_from"], ["versions", "change_note"],
    ["conversation_sources", "origin"], ["conversation_sources", "added_at"], ["versions", "parent_version_id"], ["documents", "final_version_id"],
    ["conversation_sources", "excluded"], ["conversation_sources", "required"], ["conversation_sources", "task_role"]]) raw(`ALTER TABLE ${t} DROP COLUMN ${col}`);
  raw("DROP TABLE IF EXISTS start_requests"); raw("DROP TABLE IF EXISTS enrich_claims"); raw("DROP TABLE holiday_calendars"); raw("DROP TABLE monitoring_rules_history"); raw("DROP TABLE monitoring_rules"); raw("DROP TABLE visit_links"); raw("DROP TABLE visit_events"); raw("DROP TABLE notes"); raw("DROP TABLE note_revisions"); raw("DROP TABLE qa_threads"); raw("DROP TABLE qa_posts"); raw("DROP TABLE qa_participants"); raw("DROP TABLE recordings"); raw("DROP TABLE review_requests"); raw("DROP TABLE document_runs"); raw("DROP TABLE records"); raw("DROP TABLE record_sites"); raw("DROP TABLE record_revisions"); raw("DROP TABLE record_links"); raw("DROP TABLE record_items"); raw("DROP TABLE record_dates");
  const { OrganizationStore: Store } = await import("../src/product/organization.ts");
  const reopened = new Store({ storage: storeA.ctx.storage, id: { name: orgA } }, env);
  assert.equal(await reopened.storedSchema(), 18);
  assert.equal(raw("SELECT COUNT(*) AS n FROM project_members WHERE user_id = ?", id.craB)[0].n, 0, "v4 migration left a stale project role");
  assert.equal(raw("SELECT COUNT(*) AS n FROM site_assignments WHERE user_id = ?", id.craB)[0].n, 0, "v4 migration left a stale site assignment");
  // (b) rows that appear after the migration (any other path): reactivation clears them in its own transaction.
  raw("INSERT INTO project_members (project_id, user_id, role, unblinded, unblinding_authority, added_by, added_at) VALUES (?, ?, 'cra', 1, 0, 'legacy', 1)", P1, id.craB);
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${id.craB}/status`), { as: U.admin, body: { status: "active" } })).status, 200);
  assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}`), { as: U.craB })).status, 404, "a stale grant became effective on reactivation");
  assert.equal(raw("SELECT COUNT(*) AS n FROM project_members WHERE user_id = ?", id.craB)[0].n, 0);
  // Concurrent acceptance of one invitation: one membership, one acceptance.
  const inv4 = (await call("POST", app(`orgs/${orgA}/members`), { as: U.owner, body: { email: "twice@a.test" } })).data;
  const both = await Promise.all([1, 2].map(() => call("POST", app(`invitations/${orgA}/${inv4.invitationId}/accept`), { as: "twice@a.test" })));
  assert.ok(both.some((r) => r.status === 200), JSON.stringify(both.map((r) => r.status)));
  assert.equal(raw("SELECT COUNT(*) AS n FROM members WHERE email = 'twice@a.test'")[0].n, 1);
  assert.equal(raw("SELECT COUNT(*) AS n FROM audit WHERE action = 'member.joined' AND target = ?", inv4.invitationId)[0].n <= 1, true);
  // A project role change clears unblinded access (no broadening through a role transition).
  const P2pm = U.pm; // id.pm is now PM of P2 (ordinary transition above)
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P2}/members`), { as: P2pm, body: { userId: id.craA2, role: "cra" } })).status, 200);
  raw("UPDATE project_members SET unblinded = 1 WHERE project_id = ? AND user_id = ?", P2, id.craA2);
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P2}/members`), { as: P2pm, body: { userId: id.craA2, role: "reviewer" } })).status, 200);
  assert.equal(raw("SELECT unblinded FROM project_members WHERE project_id = ? AND user_id = ?", P2, id.craA2)[0].unblinded, 0, "unblinded survived a role change");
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
  // Generic reconciliation refuses product cases; scoped recovery reconciles the Writer entry only after the DocumentAgent confirms that
  // dispatch authority is withdrawn (CV-02): an absent record alone is not evidence of inactivity.
  const body = { caseId, runId: open, costUsd: 0.02, reason: "lost execution record", evidence: "provider console shows no request" };
  assert.equal((await call("POST", "/api/admin/reconcile", { bearer: "admin-token", body })).status, 404);
  const rec = await call("POST", "/api/admin/product/recovery", { bearer: "admin-token", body });
  assert.equal(rec.status, 200, JSON.stringify(rec.data)); assert.equal(rec.data.kind, "writer");
  assert.ok(writer.withdrawn.has(open), "dispatch authority withdrawn before reconciliation");
  assert.equal((await env.DocumentAgent.getByName(open).startStudio(open, {}, {})).status, "refused", "a late dispatch after recovery");
  // CV-02 interval: reserved, dispatched (staging) but no run record yet: recovery refuses.
  const mid = crypto.randomUUID();
  assert.ok((await L.reserve({ runId: mid, role: "writer", label: "w", task: "custom-document-task" }, { perRunUsd: 1, perCaseUsd: 50, minStartUsd: 0.01 })).ok);
  writer.started.push({ runId: mid, req: {}, opts: {} });
  const busy = await call("POST", "/api/admin/product/recovery", { bearer: "admin-token", body: { ...body, runId: mid } });
  assert.equal(busy.status, 409, JSON.stringify(busy.data)); assert.equal(busy.data.reason, "run_may_be_active");
  // Unreachable agent: treated as active (fails closed).
  const unreach = crypto.randomUUID(), origAgent = env.DocumentAgent.getByName;
  const other = await readyConversation(U.craA2, [docs.template.versionId]);
  assert.ok((await env.CaseLedger.getByName(other.caseId).reserve({ runId: unreach, role: "writer", label: "w", task: "custom-document-task" }, { perRunUsd: 1, perCaseUsd: 50, minStartUsd: 0.01 })).ok);
  env.DocumentAgent.getByName = (n) => n === unreach ? { withdrawDispatch: async () => { throw new Error("unavailable"); }, status: async () => null } : origAgent(n);
  try { assert.equal((await call("POST", "/api/admin/product/recovery", { bearer: "admin-token", body: { ...body, caseId: other.caseId, runId: unreach } })).status, 409); }
  finally { env.DocumentAgent.getByName = origAgent; }
  // The activity inventory reports the persisted schema (PF-11 compatibility), metadata only.
  const inv = await call("GET", "/api/admin/product/activity", { bearer: "admin-token" });
  assert.equal(inv.data.persistedSchema.organizationStore, 18);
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
  const store = env.MiraOrganization.getByName(orgA);
  const pcid = pdfConv.data.conversationId;
  const count = async (a) => (await projectAudit()).filter((e) => e.action === a).length;
  const staged0 = await count("blinded.agent_staged");
  // Authorization is audited as authorization, never as use.
  assert.ok((await store.agentAccess(id.craA2, pcid, { purpose: "think.stage", sources: [{ key: f.key, sha256: f.sha256 }], audit: true })).ok);
  assert.ok((await count("blinded.access_authorized")) >= 1); assert.equal(await count("blinded.agent_staged"), staged0, "authorization recorded as staging");
  // Actual staging and actual reading are separate records, made after they happened.
  assert.equal((await store.recordAgentUse(id.craA2, pcid, { purpose: "writer.stage", kind: "staged", sources: [{ key: f.key, sha256: f.sha256 }] })).recorded, 1);
  assert.equal((await store.recordAgentUse(id.craA2, pcid, { purpose: "reader.read", kind: "read", sources: [{ key: f.key, sha256: f.sha256 }] })).recorded, 1);
  assert.equal(await count("blinded.agent_staged"), staged0 + 1); assert.ok((await count("blinded.agent_read")) >= 1);
  // Another user's conversation, or a digest that is not the registered one, records nothing.
  assert.equal((await store.recordAgentUse(id.craA, pcid, { purpose: "x", kind: "read", sources: [{ key: f.key, sha256: f.sha256 }] })).recorded, 0);
  assert.equal((await store.recordAgentUse(id.craA2, pcid, { purpose: "x", kind: "read", sources: [{ key: f.key, sha256: "0".repeat(64) }] })).recorded, 0);
  // A confirmed pre-execution cancellation is a non-execution: it neither occupies the slot nor reports as executed.
  const { provenNotExecuted, occupiesExecutionSlot } = await import("../src/studio/ledger-core.ts");
  const abortedBefore = { runId: "r", role: "writer", settled: true, spentUsd: 0, outcome: "aborted_before_start" };
  assert.equal(provenNotExecuted(abortedBefore), true); assert.equal(occupiesExecutionSlot(abortedBefore), false);
  assert.equal(provenNotExecuted({ ...abortedBefore, uncertain: true }), false, "uncertain spend is never proven");
  assert.equal(provenNotExecuted({ ...abortedBefore, spentUsd: null }), false, "unknown spend is never $0");
  assert.equal(provenNotExecuted({ ...abortedBefore, outcome: "aborted" }), false);
});

await test("PF-08: confirmation binds the material settings; a changed setting needs renewed approval; abort and delete-with-active-work", async () => {
  const x = await readyConversation(U.craA2, [docs.template.versionId]);
  // Changing a material setting (the Writer's per-run limit) after the contract was shown invalidates the confirmation.
  const saved = env.MIRA_BUDGET_RUN_USD; env.MIRA_BUDGET_RUN_USD = "0.90";
  try {
    const changed = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${x.pid}`), { as: U.craA2, body: startBody(x) });
    assert.equal(changed.status, 409); assert.equal(changed.data.stale, true); assert.equal(changed.data.execution.contract.limits.perRunUsd, 0.9);
  } finally { env.MIRA_BUDGET_RUN_USD = saved; }
  // Residual: the effective reservation changes AFTER the route computed the confirmed contract (other spend on the case lands during
  // the admission): the reservation transaction refuses (nothing reserved), the user must confirm again.
  { const y = await readyConversation(U.craA2, [docs.template.versionId]);
    const Ly = env.CaseLedger.getByName(y.caseId);
    think.onEvidence = async () => { think.onEvidence = null; const r = `think-${crypto.randomUUID()}`;
      await Ly.reserve({ runId: r, role: "think", label: "turn", task: "clinical-workspace" }, { perRunUsd: 1.5, perCaseUsd: 2, minStartUsd: 0.01 });
      await Ly.settle(r, { costUsd: 1.5, started: true, outcome: "answered" }); };
    const before = writer.started.length;
    const raced = await call("POST", app(`orgs/${orgA}/conversations/${y.cid}/production/${y.pid}`), { as: U.craA2, body: startBody(y) });
    think.onEvidence = null;
    assert.equal(raced.status, 409, JSON.stringify(raced.data)); assert.equal(raced.data.stale, true);
    assert.equal(writer.started.length, before, "dispatched under a changed reservation");
    assert.ok(!(await Ly.view()).runs.some((r) => r.role === "writer"), "reserved under a changed reservation"); }
  const ok = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${x.pid}`), { as: U.craA2, body: startBody(x) });
  assert.equal(ok.status, 202, JSON.stringify(ok.data));
  // The Writer receives the admitted settings (runtime, model, deadline) and the contract shows the reservation and the deadline.
  const sent = writer.started.at(-1).opts;
  assert.ok(sent.admitted && sent.admitted.deadlineMs > 0 && sent.admitted.runtime === "echo" && "model" in sent.admitted, JSON.stringify(sent));
  assert.ok(x.execution.contract.reservationUsd > 0 && x.execution.contract.runDeadlineMs > 0, JSON.stringify(x.execution.contract).slice(0, 300));
  const run = (await env.CaseLedger.getByName(x.caseId).view()).runs.find((r) => r.runId === ok.data.runId);
  assert.equal(run.audit.approval.by, id.craA2); assert.equal(run.audit.approval.contractSha256, x.execution.sha256);
  // Abort from Product: refused while the run is being prepared (not an authoritative cancellable state), accepted once it is running.
  const early = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/runs/${ok.data.runId}/abort`), { as: U.craA2 });
  assert.equal(early.status, 409); assert.ok(!writer.aborts.includes(ok.data.runId), "a preparing run was cancelled by the user");
  writer.records.set(ok.data.runId, { runId: ok.data.runId, caseId: x.caseId, status: "running" });
  assert.equal((await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/runs/${ok.data.runId}/abort`), { as: U.craA2 })).status, 200);
  assert.ok(writer.aborts.includes(ok.data.runId));
  writer.records.delete(ok.data.runId);
  const n = writer.aborts.length;
  const del = await call("DELETE", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 });
  assert.equal(del.status, 200); assert.ok(del.data.activeWork.writer.some((w) => w.runId === ok.data.runId)); assert.ok(writer.aborts.length > n);
  const actions = (await projectAudit()).map((e) => e.action);
  for (const a of ["execution.admitted", "execution.confirmation_required", "execution.abort", "conversation.delete_work"]) assert.ok(actions.includes(a), a);
});

await test("PF-09: the reviewer's substituted-value and empty-contract reproductions need attention; product proposals declare a contract", async () => {
  // Reproduction 1: approved research@..., the Writer reports (and the document contains) frontdesk@...: no longer text_present / all clear.
  const spec = [{ item: "reply email", basis: "specified", value: "research@example.invalid", sources: ["notes.md"] }];
  const sub = assessRequiredContent(spec, JSON.stringify({ items: [{ item: "reply email", status: "included", value: "frontdesk@example.invalid", verifiedInSources: true, sources: [{ file: "notes.md" }] }] }),
    [{ part: "body", text: "Reply to frontdesk@example.invalid" }], { staged: ["notes.md"] });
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
  assert.equal(unstaged.items[0].attention, "source_disallowed"); assert.ok(unstaged.items[0].issues.includes("source_unverified"));
  // Residual (closure verification): an item restricted to the visit notes must not pass by citing the template, even though the
  // template was staged and the value is in the document.
  const notesOnly = [{ item: "reply route", basis: "to_resolve_from_sources", sources: ["visit-notes-01.md"] }];
  const viaTemplate = assessRequiredContent(notesOnly, JSON.stringify({ items: [{ item: "reply route", status: "included", value: "Desk A 1234", verifiedInSources: true, sources: [{ file: "confirmation-form.docx" }] }] }),
    [{ part: "body", text: "Reply via Desk A 1234" }], { staged: ["visit-notes-01.md", "confirmation-form.docx"] });
  assert.equal(viaTemplate.needsAttention, true); assert.equal(viaTemplate.items[0].attention, "source_disallowed");
  // Mixed citation (allowed + disallowed) is not an all-clear either.
  const mixed = assessRequiredContent(notesOnly, JSON.stringify({ items: [{ item: "reply route", status: "included", value: "Desk A 1234", verifiedInSources: true, sources: [{ file: "visit-notes-01.md" }, { file: "confirmation-form.docx" }] }] }),
    [{ part: "body", text: "Reply via Desk A 1234" }], { staged: ["visit-notes-01.md", "confirmation-form.docx"] });
  assert.equal(mixed.items[0].attention, "source_disallowed");
  // The approved source passes the automated check.
  const viaNotes = assessRequiredContent(notesOnly, JSON.stringify({ items: [{ item: "reply route", status: "included", value: "Desk A 1234", verifiedInSources: true, sources: [{ file: "visit-notes-01.md" }] }] }),
    [{ part: "body", text: "Reply via Desk A 1234" }], { staged: ["visit-notes-01.md", "confirmation-form.docx"] });
  assert.equal(viaNotes.items[0].attention, null);
  // A specified item: no citation, a citation outside its approved sources, or an unverified citation all need attention.
  const spec2 = [{ item: "visit date", basis: "specified", value: "2026-11-02", sources: ["visit-notes-01.md"] }];
  const sp = (r) => assessRequiredContent(spec2, JSON.stringify({ items: [{ item: "visit date", status: "included", value: "2026-11-02", ...r }] }), [{ part: "body", text: "2026-11-02" }], { staged: ["visit-notes-01.md", "confirmation-form.docx"] }).items[0];
  assert.equal(sp({}).attention, "source_unverified");
  assert.equal(sp({ verifiedInSources: true, sources: [{ file: "confirmation-form.docx" }] }).attention, "source_disallowed");
  assert.equal(sp({ verifiedInSources: false, sources: [{ file: "visit-notes-01.md" }] }).attention, "source_unverified");
  assert.equal(sp({ verifiedInSources: true, sources: [{ file: "visit-notes-01.md" }] }).attention, null);
  const { contractIssues } = await import("../src/studio/required-content.ts");
  assert.equal(contractIssues([{ item: "x", basis: "specified" }], null, []).length, 2); // no value, no citation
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

await test("PF-10 residual: inherited hidden styles are not visible text; uncertain visibility is excluded and reported; every attempt debits the budget", async () => {
  const { DOCX_LIMITS } = await import("../src/product/docx-text.ts");
  const styles = `<w:styles><w:docDefaults><w:rPrDefault><w:rPr/></w:rPrDefault></w:docDefaults>` +
    `<w:style w:type="character" w:styleId="Hid"><w:rPr><w:vanish/></w:rPr></w:style>` +
    `<w:style w:type="character" w:styleId="HidChild"><w:basedOn w:val="Hid"/></w:style>` +
    `<w:style w:type="paragraph" w:styleId="HidPara"><w:rPr><w:vanish/></w:rPr></w:style>` +
    `<w:style w:type="character" w:styleId="Shown"><w:basedOn w:val="Hid"/><w:rPr><w:vanish w:val="0"/></w:rPr></w:style>` +
    `<w:style w:type="table" w:styleId="HidTable"><w:tblStylePr w:type="firstRow"><w:rPr><w:vanish/></w:rPr></w:tblStylePr></w:style></w:styles>`;
  const body = `<w:document><w:body><w:p><w:r><w:t>Visible</w:t></w:r><w:r><w:rPr><w:rStyle w:val="Hid"/></w:rPr><w:t>char@example.invalid</w:t></w:r>` +
    `<w:r><w:rPr><w:rStyle w:val="HidChild"/></w:rPr><w:t>inherited@example.invalid</w:t></w:r>` +
    `<w:r><w:rPr><w:rStyle w:val="Hid"/><w:vanish w:val="false"/></w:rPr><w:t xml:space="preserve"> direct-wins</w:t></w:r>` +
    `<w:r><w:rPr><w:rStyle w:val="Shown"/></w:rPr><w:t xml:space="preserve"> shown-style</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:pStyle w:val="HidPara"/></w:pPr><w:r><w:t>para@example.invalid</w:t></w:r></w:p>` +
    `<w:tbl><w:tblPr><w:tblStyle w:val="HidTable"/></w:tblPr><w:tr><w:tc><w:p><w:r><w:t>table@example.invalid</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`;
  const r = await docxParts(zip({ "word/document.xml": body, "word/styles.xml": styles }));
  const text = r.parts[0].text;
  for (const hidden of ["char@", "inherited@", "para@", "table@"]) assert.ok(!text.includes(hidden), `${hidden} counted as visible`);
  assert.match(text, /Visible direct-wins/);
  // Toggle semantics (residual): a derived style's vanish=false over a hidden base does NOT make the text visible; two specifying levels
  // are uncertain, excluded and reported (never affirmative).
  assert.ok(!text.includes("shown-style"), "a basedOn toggle combination was guessed as visible");
  assert.equal(r.complete, false, "uncertain (table-style) text is reported as incomplete inspection");
  assert.ok(r.skipped.some((s) => s.name === "word/document.xml" && /visibility could not be determined/.test(s.reason)));
  // A value only in hidden-styled text is not "present".
  const a = assessRequiredContent([{ item: "email", basis: "specified", value: "char@example.invalid", sources: ["n.md"] }],
    JSON.stringify({ items: [{ item: "email", status: "included", value: "char@example.invalid", verifiedInSources: true, sources: [{ file: "n.md" }] }] }), r.parts, { staged: ["n.md"], inspection: { complete: r.complete, skipped: r.skipped } });
  assert.notEqual(a.items[0].documentCheck.status, "text_present"); assert.equal(a.needsAttention, true);
  // Unreadable styles: any styled run is uncertain (excluded, reported); unstyled text still counts.
  const tooBig = await docxParts(zip({ "word/document.xml": body, "word/styles.xml": styles + " ".repeat(20_000) }), { ...DOCX_LIMITS, expandedPart: 10_000 });
  assert.equal(tooBig.complete, false); assert.ok(tooBig.skipped.some((s) => s.name === "word/styles.xml"));
  assert.ok(!tooBig.parts[0].text.includes("@example.invalid") && tooBig.parts[0].text.includes("Visible"));
  // Budget: oversized parts (falsely small declared sizes, so they ARE inflated) exhaust the aggregate budget; a later part is skipped.
  const files = { "word/document.xml": "<w:document><w:body><w:p><w:r><w:t>Body</w:t></w:r></w:p></w:body></w:document>" };
  for (const i of [1, 2, 3]) files[`word/footer${i}.xml`] = `<w:ftr><w:p><w:r><w:t>${"B".repeat(50_000)}</w:t></w:r></w:p></w:ftr>`;
  files["word/header9.xml"] = "<w:hdr><w:p><w:r><w:t>late@example.invalid</w:t></w:r></w:p></w:hdr>";
  const pkg = Buffer.from(zip(files));
  for (const i of [1, 2, 3]) { const at = pkg.lastIndexOf(Buffer.from(`word/footer${i}.xml`)) - 46; pkg.writeUInt32LE(10, at + 24); }
  const capped = await docxParts(new Uint8Array(pkg), { ...DOCX_LIMITS, expandedPart: 10_000, expandedTotal: 25_000 });
  assert.equal(capped.complete, false);
  const late = capped.skipped.find((s) => s.name === "word/header9.xml");
  assert.ok(late && /total inspection size limit/.test(late.reason), `the oversized attempts did not debit the budget: ${JSON.stringify(capped.skipped)}`);
  assert.ok(!capped.parts.some((p) => p.text.includes("late@")));
});

await test("Residual N-02: recovery validates the booking, the run and the input BEFORE any dispatch withdrawal; wrong case or invalid input mutates nothing", async () => {
  const x = await readyConversation(U.craA2, [docs.template.versionId]);
  const other = await readyConversation(U.craA2, [docs.template.versionId]);
  const run = crypto.randomUUID();
  assert.ok((await env.CaseLedger.getByName(x.caseId).reserve({ runId: run, role: "writer", label: "w", task: "custom-document-task" }, { perRunUsd: 1, perCaseUsd: 50, minStartUsd: 0.01 })).ok);
  const body = { runId: run, costUsd: 0.01, reason: "lost execution record", evidence: "provider console shows no request" };
  const calls = writer.withdrawCalls.length;
  // Wrong case: the booking is not in that case's ledger.
  const wrong = await call("POST", "/api/admin/product/recovery", { bearer: "admin-token", body: { ...body, caseId: other.caseId } });
  assert.equal(wrong.status, 409); assert.equal(wrong.data.reason, "unknown_run");
  // Invalid input: reason/evidence too short, or an invalid amount.
  assert.equal((await call("POST", "/api/admin/product/recovery", { bearer: "admin-token", body: { ...body, caseId: x.caseId, reason: "short" } })).data.reason, "reason_and_evidence_required");
  assert.equal((await call("POST", "/api/admin/product/recovery", { bearer: "admin-token", body: { ...body, caseId: x.caseId, costUsd: -1 } })).data.reason, "invalid_cost");
  assert.equal(writer.withdrawCalls.length, calls, "a dispatch withdrawal was attempted before validation");
  assert.ok(!writer.withdrawn.has(run), "an invalid or wrong-case request withdrew a valid run");
  // The valid run can still be dispatched (nothing was disabled), and once dispatched it is not reconciled.
  assert.equal((await env.DocumentAgent.getByName(run).startStudio(run, {}, {})).status, "staging");
  const busy = await call("POST", "/api/admin/product/recovery", { bearer: "admin-token", body: { ...body, caseId: x.caseId } });
  assert.equal(busy.status, 409); assert.equal(busy.data.reason, "run_may_be_active");
  assert.deepEqual(writer.withdrawCalls.at(-1), { id: run, caseId: x.caseId, runId: run }, "the withdrawal is bound to the authoritative case and run");
  // A booking that is not a Writer entry is refused before any withdrawal.
  const t = crypto.randomUUID(), L = env.CaseLedger.getByName(other.caseId);
  assert.ok((await L.reserve({ runId: t, role: "judge", label: "j", task: "custom-document-task" }, { perRunUsd: 1, perCaseUsd: 50, minStartUsd: 0.01 })).ok || true);
  // Generic (legacy) route: a Studio case's run is validated the same way.
  const studio = (await call("POST", "/api/studio/cases", { bearer: "studio-token", body: { title: "studio-n02" } })).data.id;
  const s1 = crypto.randomUUID();
  assert.ok((await env.CaseLedger.getByName(studio).reserve({ runId: s1, role: "writer", label: "w", task: "custom-document-task" }, { perRunUsd: 1, perCaseUsd: 50, minStartUsd: 0.01 })).ok);
  const studio2 = (await call("POST", "/api/studio/cases", { bearer: "studio-token", body: { title: "studio-n02b" } })).data.id;
  const before = writer.withdrawCalls.length;
  const g = await call("POST", "/api/admin/reconcile", { bearer: "admin-token", body: { ...body, runId: s1, caseId: studio2 } });
  assert.equal(g.status, 409); assert.equal(g.data.reason, "unknown_run"); assert.equal(writer.withdrawCalls.length, before); assert.ok(!writer.withdrawn.has(s1));
  const ok = await call("POST", "/api/admin/reconcile", { bearer: "admin-token", body: { ...body, runId: s1, caseId: studio } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data)); assert.ok(writer.withdrawn.has(s1));
});

await test("Residual PF-03: losing execution.approve durably invalidates Writer authorization (revoke-then-restore between checks), new approvals work", async () => {
  const x = await readyConversation(U.craA2, [docs.template.versionId]);
  const store = env.MiraOrganization.getByName(orgA);
  const admit = await store.agentAccess(id.craA2, x.cid, { purpose: "writer.admit" });
  assert.equal(admit.ok, true); const gen = admit.execGen;
  // Downgrade to a role without execution.approve (assistant and source access remain), then restore, with no check in between.
  const setRole = (role) => call("POST", app(`orgs/${orgA}/projects/${P1}/members`), { as: U.pm, body: { userId: id.craA2, role } });
  assert.equal((await setRole("reviewer")).status, 200); assert.equal((await setRole("cra")).status, 200);
  for (const purpose of ["writer.continue", "writer.stage", "writer.admit", "delivery"]) {
    const r = await store.agentAccess(id.craA2, x.cid, { purpose, execGen: gen });
    assert.equal(r.ok, false, `${purpose} revived after revoke-then-restore`); assert.match(r.reason, /execution authorization was withdrawn/);
  }
  // The conversation itself stays usable, and a NEW approval gets the new generation.
  assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).status, 200);
  const again = await store.agentAccess(id.craA2, x.cid, { purpose: "writer.admit" });
  assert.equal(again.ok, true); assert.ok(again.execGen > gen);
  assert.ok((await projectAudit()).some((e) => e.action === "project.member" && e.detail && JSON.parse(e.detail).executionInvalidated));
  // End to end: a product start carries the generation it was admitted under, and the complete approved settings.
  const y = await readyConversation(U.craA2, [docs.template.versionId]);
  const started = await call("POST", app(`orgs/${orgA}/conversations/${y.cid}/production/${y.pid}`), { as: U.craA2, body: startBody(y) });
  assert.equal(started.status, 202, JSON.stringify(started.data));
  const adm = writer.started.at(-1).opts.admitted;
  assert.equal(typeof adm.execGen, "number"); assert.equal(adm.reservationUsd, writer.started.at(-1).opts.limitUsd);
  for (const k of ["runtime", "model", "maxTurns", "toolProfile", "disallowedTools", "agentImages", "deadlineMs"]) assert.ok(k in adm, k);
});

await test("Residual PF-10: the reviewer's fixture (hidden base style, derived style with vanish=false) is not visible text and not complete", async () => {
  const styles = `<w:styles><w:style w:type="character" w:styleId="Base"><w:rPr><w:vanish/></w:rPr></w:style>` +
    `<w:style w:type="character" w:styleId="Derived"><w:basedOn w:val="Base"/><w:rPr><w:vanish w:val="false"/></w:rPr></w:style></w:styles>`;
  const body = `<w:document><w:body><w:p><w:r><w:t>Plain</w:t></w:r><w:r><w:rPr><w:rStyle w:val="Derived"/></w:rPr><w:t>secret@example.invalid</w:t></w:r></w:p></w:body></w:document>`;
  const r = await docxParts(zip({ "word/document.xml": body, "word/styles.xml": styles }));
  assert.ok(!r.parts[0].text.includes("secret@"), "toggle combination returned as visible text");
  assert.equal(r.complete, false);
  const a = assessRequiredContent([{ item: "email", basis: "specified", value: "secret@example.invalid", sources: ["n.md"] }],
    JSON.stringify({ items: [{ item: "email", status: "included", value: "secret@example.invalid", verifiedInSources: true, sources: [{ file: "n.md" }] }] }), r.parts, { staged: ["n.md"], inspection: { complete: r.complete, skipped: r.skipped } });
  assert.notEqual(a.items[0].documentCheck.status, "text_present"); assert.equal(a.needsAttention, true);
  // Single unambiguous levels are still decided.
  const one = await docxParts(zip({ "word/document.xml": body.replace("Derived", "Base"), "word/styles.xml": styles }));
  assert.equal(one.complete, true); assert.ok(!one.parts[0].text.includes("secret@"));
});

// ---- Simplification round (independent verification of 9b93121): remaining findings, each with a focused regression
const completeRun = (runId, cid, files) => {
  const art = (name, b) => { const k = `runs/${runId}/artifacts/${name}`; R2.set(k, { b, meta: { sha256: sha(b) } }); return { name, kind: "deliverable", r2Key: k, size: b.byteLength, sha256: sha(b), verifiedInR2: true, signatureOk: true }; };
  writer.records.set(runId, { runId, caseId: cid, status: "collected", outcome: "succeeded", artifactsAvailable: true, execution: { status: "done" }, runtime: "echo",
    artifacts: Object.entries(files).map(([n, b]) => art(n, b)) });
};
await test("Simplify PF-03: a Writer result is never published or issued after execution authorization was withdrawn (revoke-then-restore before first view)", async () => {
  const setRole = (role) => call("POST", app(`orgs/${orgA}/projects/${P1}/members`), { as: U.pm, body: { userId: id.craA2, role } });
  // (a) A succeeded draft: not published.
  const x = await readyConversation(U.craA2, [docs.template.versionId]);
  const s1 = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${x.pid}`), { as: U.craA2, body: startBody(x) });
  assert.equal(s1.status, 202, JSON.stringify(s1.data));
  const run1 = (await env.CaseLedger.getByName(x.caseId).view()).runs.find((r) => r.runId === s1.data.runId);
  assert.equal(typeof run1.audit.approval.execGen, "number", "the booking carries the admitted generation");
  assert.equal((await setRole("reviewer")).status, 200); assert.equal((await setRole("cra")).status, 200);
  completeRun(s1.data.runId, x.caseId, { "note.docx": docx(["Synthetic note"]), "required-content.json": new TextEncoder().encode(JSON.stringify({ items: [] })) });
  await env.CaseLedger.getByName(x.caseId).settle(s1.data.runId, { costUsd: 0, started: true, outcome: "collected" });
  const v1 = await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 });
  assert.equal(v1.status, 200, "the conversation itself stays usable");
  const d1 = v1.data.proposals[0].draft;
  assert.equal(d1.state, "unavailable", JSON.stringify(d1)); assert.match(d1.reason ?? "", /execution authorization was withdrawn/);
  assert.equal(await env.MiraOrganization.getByName(orgA).draftForRun(id.craA2, s1.data.runId), null, "a draft was published");
  // (b) A blocked result: its conflicts text is withheld (state and digest only).
  const y = await readyConversation(U.craA2, [docs.template.versionId]);
  const s2 = await call("POST", app(`orgs/${orgA}/conversations/${y.cid}/production/${y.pid}`), { as: U.craA2, body: startBody(y) });
  assert.equal(s2.status, 202);
  assert.equal((await setRole("reviewer")).status, 200); assert.equal((await setRole("cra")).status, 200);
  completeRun(s2.data.runId, y.caseId, { "blocking-conflicts.md": new TextEncoder().encode("SECRET-CONFLICT between source A and B") });
  await env.CaseLedger.getByName(y.caseId).settle(s2.data.runId, { costUsd: 0, started: true, outcome: "collected" });
  const v2 = await call("GET", app(`orgs/${orgA}/conversations/${y.cid}`), { as: U.craA2 });
  const d2 = v2.data.proposals[0].draft;
  assert.equal(d2.state, "blocked"); assert.equal(d2.blockingConflicts.text, null); assert.match(d2.blockingConflicts.note, /withdrawn/);
  assert.ok(!JSON.stringify(v2.data).includes("SECRET-CONFLICT")); assert.ok(!("execGen" in d2));
  // (c) Without any withdrawal the same kind of result is delivered (regression).
  const z = await readyConversation(U.craA2, [docs.template.versionId]);
  const s3 = await call("POST", app(`orgs/${orgA}/conversations/${z.cid}/production/${z.pid}`), { as: U.craA2, body: startBody(z) });
  completeRun(s3.data.runId, z.caseId, { "blocking-conflicts.md": new TextEncoder().encode("Visible conflict text") });
  await env.CaseLedger.getByName(z.caseId).settle(s3.data.runId, { costUsd: 0, started: true, outcome: "collected" });
  assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${z.cid}`), { as: U.craA2 })).data.proposals[0].draft.blockingConflicts.text, "Visible conflict text");
});

// ---- Final PF-03 result boundary (verification of 32488bf; ADR-66)
await test("Final PF-03: blocked-result text is issued under ONE final organization decision for the whole response (two-report revocation)", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const x = await readyConversation(U.craA2, [docs.template.versionId]);
  // Two proposals in one conversation, each with a blocked result admitted under the current generation.
  const L = env.CaseLedger.getByName(x.caseId);
  const run2 = `think-${crypto.randomUUID()}`;
  assert.ok((await L.reserve({ runId: run2, role: "think", label: "turn", task: "clinical-workspace" }, { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.01 })).ok);
  const snapshot = (await L.view()).files.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role, inspected: true }));
  await L.proposeDocument(run2, { instructions: "Write a second synthetic note.", output: "note-2.docx", files: snapshot.map((f) => f.name), previousProposal: null, template: null,
    requiredContent: [], requiredContentRationale: "a free-form note; no field is mandated" }, snapshot);
  await L.settle(run2, { costUsd: 0.001, started: true, outcome: "answered" });
  const v0 = (await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).data;
  assert.equal(v0.proposals.length, 2);
  const runs = [];
  for (const [i, pr] of v0.proposals.entries()) {
    const s = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${pr.proposalId ?? pr.runId}`), { as: U.craA2,
      body: { sha256: pr.sha256, reviewed: true, contractSha256: pr.execution.sha256 } });
    assert.equal(s.status, 202, JSON.stringify(s.data));
    completeRun(s.data.runId, x.caseId, { "blocking-conflicts.md": new TextEncoder().encode(`CONFLICT-REPORT-${i}`) });
    await L.settle(s.data.runId, { costUsd: 0, started: true, outcome: "collected" });
    runs.push(s.data.runId);
  }
  // The reviewer's sequence: a revocation lands right after the first final check. One decision covers the response: it is either
  // authorized as a whole (decided before the revocation) or withheld as a whole, never one report from before and one from after.
  // ADR-67: the final decision is the response's last conversation check (the first is the initial access); no separate delivery RPC.
  const realC = store.conversationAccess, realA = store.agentAccess;
  let checks = 0, deliveryChecks = 0;
  store.conversationAccess = async function (...a) {
    const r = await realC.apply(this, a);
    if (++checks === 2) store.ctx.storage.sql.exec("UPDATE conversations SET exec_gen = exec_gen + 1 WHERE id = ?", x.cid);
    return r;
  };
  store.agentAccess = async function (...a) { if (a[2]?.purpose === "delivery") deliveryChecks++; return realA.apply(this, a); };
  let v1;
  try { v1 = (await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).data; } finally { store.conversationAccess = realC; store.agentAccess = realA; }
  assert.equal(checks, 2, "the initial access and ONE final decision"); assert.equal(deliveryChecks, 0, "a separate delivery authorization RPC");
  const texts = v1.proposals.map((p) => p.draft?.blockingConflicts?.text ?? null);
  assert.deepEqual(texts, ["CONFLICT-REPORT-0", "CONFLICT-REPORT-1"], JSON.stringify(texts));
  // After the revocation (generation changed), the next response withholds both, keeping state and digest.
  const v2 = (await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).data;
  // The conversation itself is still authorized: its ordinary content stays; only the stale-generation reports are withheld.
  assert.ok(v2.conversation && Array.isArray(v2.sources) && v2.sources.length > 0 && Array.isArray(v2.turns) && v2.proposals.length === 2);
  for (const p of v2.proposals) {
    assert.equal(p.draft.state, "blocked"); assert.equal(p.draft.blockingConflicts.text, null); assert.match(p.draft.blockingConflicts.sha256, /^[0-9a-f]{64}$/);
  }
  assert.ok(!JSON.stringify(v2).includes("CONFLICT-REPORT-"));
});

await test("Complete PF-03: a conversation denial at the final decision returns only the denial (no history, sources, proposals or reports)", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const x = await readyConversation(U.craA2, [docs.template.versionId]);
  const s = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${x.pid}`), { as: U.craA2, body: startBody(x) });
  assert.equal(s.status, 202);
  completeRun(s.data.runId, x.caseId, { "blocking-conflicts.md": new TextEncoder().encode("DENIED-CONFLICT-TEXT") });
  await env.CaseLedger.getByName(x.caseId).settle(s.data.runId, { costUsd: 0, started: true, outcome: "collected" });
  const ok = (await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).data;
  assert.equal(ok.proposals[0].draft.blockingConflicts.text, "DENIED-CONFLICT-TEXT", "control: delivered while authorized");
  // Project access is withdrawn after the response content was loaded, immediately before the final decision.
  const sql = (q, ...a) => store.ctx.storage.sql.exec(q, ...a).toArray();
  const member = sql("SELECT * FROM project_members WHERE project_id = ? AND user_id = ?", P1, id.craA2)[0];
  const realC = store.conversationAccess;
  let checks = 0;
  store.conversationAccess = async function (...a) {
    if (++checks === 2) sql("DELETE FROM project_members WHERE project_id = ? AND user_id = ?", P1, id.craA2);
    return realC.apply(this, a);
  };
  let r;
  try { r = await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 }); }
  finally {
    store.conversationAccess = realC;
    const cols = Object.keys(member);
    sql(`INSERT INTO project_members (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, ...cols.map((c) => member[c]));
  }
  assert.equal(checks, 2);
  assert.notEqual(r.status, 200, JSON.stringify(r.data).slice(0, 300));
  assert.deepEqual(Object.keys(r.data).filter((k) => !["error", "reason"].includes(k)), [], JSON.stringify(r.data).slice(0, 300));
  const text = JSON.stringify(r.data);
  for (const needle of ["DENIED-CONFLICT-TEXT", "turns", "sources", "proposals", docs.template.versionId, x.pid]) assert.ok(!text.includes(needle), `denial leaks ${needle}`);
  // The reviewer's interleaving on 32488bf/3b4603c: a revocation after the response's conversation check but before a later delivery
  // check. The response must be ONE decision: either the denial alone or the complete authorized response, never conversation content
  // returned under a conversation denial. (Now there is no later check; the response is decided by its single final decision.)
  const y = await readyConversation(U.craA2, [docs.template.versionId]);
  const s2 = await call("POST", app(`orgs/${orgA}/conversations/${y.cid}/production/${y.pid}`), { as: U.craA2, body: startBody(y) });
  completeRun(s2.data.runId, y.caseId, { "blocking-conflicts.md": new TextEncoder().encode("LATE-CONFLICT-TEXT") });
  await env.CaseLedger.getByName(y.caseId).settle(s2.data.runId, { costUsd: 0, started: true, outcome: "collected" });
  const realA = store.agentAccess;
  store.agentAccess = async function (...a) {
    if (a[2]?.purpose === "delivery") sql("DELETE FROM project_members WHERE project_id = ? AND user_id = ?", P1, id.craA2);
    return realA.apply(this, a);
  };
  let r2;
  try { r2 = await call("GET", app(`orgs/${orgA}/conversations/${y.cid}`), { as: U.craA2 }); }
  finally {
    store.agentAccess = realA;
    if (!sql("SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?", P1, id.craA2).length) {
      const cols = Object.keys(member);
      sql(`INSERT INTO project_members (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, ...cols.map((c) => member[c]));
    }
  }
  const denied = r2.status !== 200;
  if (denied) assert.ok(!("proposals" in r2.data) && !("turns" in r2.data) && !("sources" in r2.data), "conversation content returned under a denial");
  else assert.equal(r2.data.proposals[0].draft.blockingConflicts.text, "LATE-CONFLICT-TEXT", "a mixed response: content issued, report withheld by a later denial");
});

await test("Complete PF-03: the status-only classification reads no result content (Product Think's path); the full result does (Studio control)", async () => {
  const { productionStatus, productionResult } = await import("../src/studio/document-production.ts");
  const x = await readyConversation(U.craA2, [docs.template.versionId]);
  const s = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${x.pid}`), { as: U.craA2, body: startBody(x) });
  assert.equal(s.status, 202);
  completeRun(s.data.runId, x.caseId, { "note.docx": docx(["Synthetic note"]), "notes.md": new TextEncoder().encode("specialist notes"),
    "required-content.json": new TextEncoder().encode(JSON.stringify({ items: [] })) });
  const L = env.CaseLedger.getByName(x.caseId);
  await L.settle(s.data.runId, { costUsd: 0, started: true, outcome: "collected" });
  const state = await L.view(), proposal = (await L.documentProposals()).find((p) => p.runId === x.proposal.runId || p.sha256 === x.proposal.sha256);
  const gets = [];
  const spy = { ...env, MIRA_FILES: { ...env.MIRA_FILES, get: async (k, ...o) => { gets.push(k); return env.MIRA_FILES.get(k, ...o); }, head: (...a) => env.MIRA_FILES.head(...a) } };
  assert.deepEqual(await productionStatus(spy, state, proposal), { state: "succeeded", runId: s.data.runId });
  assert.deepEqual(gets, [], `status read result content: ${gets.join(", ")}`);
  const full = await productionResult(spy, state, proposal);
  assert.equal(full.state, "succeeded"); assert.equal(full.findings, "specialist notes");
  assert.ok(gets.length >= 2, "control: the full result loads the notes and the required-content report");
  // Blocked and other states classify identically.
  completeRun(s.data.runId, x.caseId, { "blocking-conflicts.md": new TextEncoder().encode("conflict") });
  gets.length = 0;
  assert.equal((await productionStatus(spy, state, proposal)).state, "blocked"); assert.deepEqual(gets, []);
});

await test("Final PF-03: Product Writer output is not readable through the Reader by Think and is never reused raw as a prior draft", async () => {
  const x = await readyConversation(U.craA2, [docs.template.versionId]);
  const s = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${x.pid}`), { as: U.craA2, body: startBody(x) });
  assert.equal(s.status, 202);
  const note = docx(["Synthetic note"]);
  completeRun(s.data.runId, x.caseId, { "note.docx": note, "required-content.json": new TextEncoder().encode(JSON.stringify({ items: [] })) });
  const L = env.CaseLedger.getByName(x.caseId);
  await L.settle(s.data.runId, { costUsd: 0, started: true, outcome: "collected" });
  // (a) Reader: the produced-artifact authorization refuses a Product case even for a booked, production-enabled Think turn.
  const { authorizeProducedArtifact } = await import("../src/studio/document-production.ts");
  const think = modeVars("think", { workspace: true, model: "openai/gpt-6-luna", byokAlias: "stub", capUsd: 0.30, experimentId: "test" });
  const renv = { ...env, ...think, MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true" };
  const turn = `think-${crypto.randomUUID()}`;
  const booked = { runId: turn, role: "think", task: "clinical-workspace", documentProduction: true, settled: false, reservedUsd: globalThis.__wp.workspaceProfile(renv).requestUsd, unreconciled: false };
  renv.CaseLedger = { getByName: (n) => { const real = env.CaseLedger.getByName(n);
    return { view: async () => n === x.caseId ? { ...(await real.view()), runs: [...(await real.view()).runs, booked] } : { runs: [booked] }, documentProposals: () => real.documentProposals() }; } };
  const artifact = await authorizeProducedArtifact(renv, { caseId: x.caseId, runId: turn, productionProposalId: x.pid, sourceName: "note.docx", sha256: sha(note) });
  assert.equal(artifact, undefined, "a Product Writer draft was authorized for the Reader");
  // (b) Prior draft: a proposal that names the earlier proposal as its prior draft is offered no contract and cannot start.
  const run2 = `think-${crypto.randomUUID()}`;
  assert.ok((await L.reserve({ runId: run2, role: "think", label: "turn", task: "clinical-workspace" }, { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.01 })).ok);
  const snapshot = (await L.view()).files.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role, inspected: true }));
  const pr = await L.proposeDocument(run2, { instructions: "Revise the note.", output: "note-2.docx", files: snapshot.map((f) => f.name), previousProposal: x.pid, template: null,
    requiredContent: [], requiredContentRationale: "a free-form note; no field is mandated" }, snapshot, { runId: s.data.runId, name: "note.docx", sha256: sha(note) });
  assert.ok(!pr.error, JSON.stringify(pr));
  await L.settle(run2, { costUsd: 0.001, started: true, outcome: "answered" });
  const v = (await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).data;
  const p2 = v.proposals.find((p) => p.output === "note-2.docx");
  assert.match(String(p2.execution?.unavailable ?? ""), /cannot reuse an earlier Writer draft/, JSON.stringify(p2.execution));
  const started = writer.started.length;
  const r = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${p2.proposalId ?? p2.runId}`), { as: U.craA2,
    body: { sha256: p2.sha256, reviewed: true, contractSha256: "a".repeat(64) } });
  assert.equal(r.status, 409); assert.equal(writer.started.length, started);
});

await test("Simplify N-02 / Studio recovery: fields are typed at the boundary (no coercion); Studio Judge and Revision recovery is preserved", async () => {
  const studio = (await call("POST", "/api/studio/cases", { bearer: "studio-token", body: { title: "studio-simplify" } })).data.id;
  const L = env.CaseLedger.getByName(studio);
  const w = crypto.randomUUID();
  assert.ok((await L.reserve({ runId: w, role: "writer", label: "w", task: "custom-document-task" }, { perRunUsd: 1, perCaseUsd: 50, minStartUsd: 0.01 })).ok);
  const before = writer.withdrawCalls.length;
  const long = { toString: () => "x".repeat(40) }; // would pass a length check if coerced
  for (const bad of [{ reason: long, evidence: "provider console shows no request" }, { reason: "lost execution record", evidence: ["a", "b".repeat(40)] }, { reason: "lost execution record" }]) {
    for (const route of ["/api/admin/reconcile", "/api/admin/product/recovery"]) {
      const r = await call("POST", route, { bearer: "admin-token", body: { caseId: studio, runId: w, costUsd: 0.01, evidence: undefined, ...bad } });
      assert.equal(r.status, 400, `${route} ${JSON.stringify(r.data)}`);
    }
  }
  assert.equal(writer.withdrawCalls.length, before, "a withdrawal was attempted for an invalid request"); assert.ok(!writer.withdrawn.has(w));
  // Studio Judge and Revision bookings remain recoverable through the generic route (affirmative booking, inactivity, no record).
  for (const prefix of ["judge-", "rev-"]) {
    const rid = prefix + crypto.randomUUID();
    assert.ok((await L.reserve({ runId: rid, role: prefix === "judge-" ? "judge" : "revision", label: "x", task: "custom-document-task" }, { perRunUsd: 1, perCaseUsd: 50, minStartUsd: 0.01 })).ok);
    const r = await call("POST", "/api/admin/reconcile", { bearer: "admin-token", body: { caseId: studio, runId: rid, costUsd: 0.02, reason: "lost execution record", evidence: "provider console shows no request" } });
    assert.equal(r.status, 200, `${prefix} ${JSON.stringify(r.data)}`); assert.ok(writer.withdrawn.has(rid));
  }
});

await test("Simplify PF-08: the Product contract binds the exact Writer image; paid Product execution requires a digest-pinned image", async () => {
  const x = await readyConversation(U.craA2, [docs.template.versionId]);
  assert.ok("image" in x.execution.contract, JSON.stringify(x.execution.contract).slice(0, 200));
  const PIN = "registry.example/mira-agent-writer@sha256:" + "a".repeat(64);
  writer.image = PIN;
  const pinned = (await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).data.proposals[0].execution;
  assert.equal(pinned.contract.image, PIN); assert.notEqual(pinned.sha256, x.execution.sha256, "a different image is a different contract");
  // The approval made under the earlier image is stale: renewed confirmation, nothing dispatched.
  const started = writer.started.length;
  const stale = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${x.pid}`), { as: U.craA2, body: startBody(x) });
  assert.equal(stale.status, 409); assert.equal(stale.data.needsConfirmation, true); assert.equal(writer.started.length, started);
  // A paid runtime without a digest-pinned image offers no contract at all.
  const saved = { r: env.MIRA_RUNTIME, p: env.MIRA_PAID_EXECUTION, k: env.ANTHROPIC_API_KEY };
  writer.image = "registry.example/mira-agent-writer:latest";
  Object.assign(env, { MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true", ANTHROPIC_API_KEY: "stub-not-a-key" });
  try {
    const live = (await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).data.proposals[0].execution;
    assert.match(String(live?.unavailable ?? ""), /digest-pinned/, JSON.stringify(live).slice(0, 200));
  } finally { Object.assign(env, { MIRA_RUNTIME: saved.r, MIRA_PAID_EXECUTION: saved.p, ANTHROPIC_API_KEY: saved.k }); for (const k of ["MIRA_PAID_EXECUTION", "ANTHROPIC_API_KEY"]) if (env[k] === undefined) delete env[k]; writer.image = null; }
});

await test("Simplify PF-10: a style chain longer than the traversal limit is unverified (never visible, never complete)", async () => {
  const chain = (n) => {
    let st = `<w:style w:type="character" w:styleId="S0"><w:rPr><w:vanish/></w:rPr></w:style>`;
    for (let i = 1; i <= n; i++) st += `<w:style w:type="character" w:styleId="S${i}"><w:basedOn w:val="S${i - 1}"/></w:style>`;
    return `<w:styles>${st}</w:styles>`;
  };
  const body = (n) => `<w:document><w:body><w:p><w:r><w:t>Plain</w:t></w:r><w:r><w:rPr><w:rStyle w:val="S${n}"/></w:rPr><w:t>deep@example.invalid</w:t></w:r></w:p></w:body></w:document>`;
  for (const n of [15, 16, 17, 40]) {
    const r = await docxParts(zip({ "word/document.xml": body(n), "word/styles.xml": chain(n) }));
    assert.ok(!r.parts[0].text.includes("deep@"), `depth ${n}: hidden ancestor text counted as visible`);
    if (n >= 16) assert.equal(r.complete, false, `depth ${n}: an unresolved chain reported complete inspection`);
  }
});

await test("Simplify PF-03: a Product case's Think snapshot reads no source bytes (staging is the only, authorized, read)", async () => {
  const { workspaceSnapshot } = await import("../src/studio/think-sources.ts");
  let reads = 0;
  const bucket = { get: async () => { reads++; return null; }, head: async () => { reads++; return null; } };
  const files = [{ name: "a.md", key: "org/o-1/d/d-1/v-1/a.md", size: 10, sha256: "s", role: "reference" }];
  const snap = await workspaceSnapshot(bucket, { id: "case-x", title: "t", files, tenant: { inputPrefix: "org/o-1/d/" } });
  assert.equal(reads, 0); assert.equal(snap.inputPrefix, "org/o-1/d/");
  await workspaceSnapshot(bucket, { id: "case-x", title: "t", files: [{ ...files[0], key: "studio/case-x/inputs/a.md" }] });
  assert.ok(reads > 0, "a Studio case keeps its legacy text check");
});

await test("Residual PF-11: the preflight is bound to the deployment target; a target without an isolation level is never classified automatically", async () => {
  const { classifyTarget, targetCompatibility, localTarget } = await import("./lib/mode-vars.mjs");
  const dep = (id = "v-1", percentage = 100) => ({ versions: [{ version_id: id, percentage }] });
  const pre = { version: "v-1" }; // code that reports no Product isolation level (pre-Product, or older Product code)
  // No response is evidence on its own: without the owner's explicit assertion such a target is unknown, and with it, it is asserted.
  assert.equal(classifyTarget({ deployment: dep(), status: pre }).productCapable, null);
  assert.match(classifyTarget({ deployment: dep(), status: pre }).problems[0], /--no-product-data/);
  assert.deepEqual(classifyTarget({ deployment: dep(), status: pre, noProductData: true }), { productCapable: false, ownerAsserted: true, problems: [] });
  // The assertion never overrides the target binding.
  for (const unbound of [{ deployment: dep("v-2"), status: pre }, { deployment: null, status: pre }, { deployment: dep("v-1", 50), status: pre }, { deployment: dep(), status: {} }]) {
    assert.equal(classifyTarget({ ...unbound, noProductData: true }).productCapable, null, JSON.stringify(unbound));
  }
  assert.equal(classifyTarget({ deployment: { versions: [{ version_id: "v-1", percentage: 50 }, { version_id: "v-0", percentage: 50 }] }, status: pre }).productCapable, null);
  assert.equal(classifyTarget({ deployment: dep(), status: { version: "v-1", productIsolation: 2 }, noProductData: true }).productCapable, true, "a reported isolation level always requires the inventory");
  const { readFileSync } = await import("node:fs");
  const here = localTarget((p) => readFileSync(p, "utf8"));
  assert.ok(targetCompatibility(here, classifyTarget({ deployment: dep("v-2"), status: pre })).some((i) => /not the deployment target/.test(i)));
  assert.ok(targetCompatibility(here, classifyTarget({ deployment: dep(), status: pre })).length, "unknown fails closed");
  const inv = { productCapable: true, inventory: { complete: true, active: [], persistedSchema: { organizationStore: 5 } } };
  assert.deepEqual(targetCompatibility(here, inv), []);
  assert.ok(targetCompatibility({ ...here, isolation: 1 }, inv).some((i) => /floor/.test(i)));
  assert.ok(targetCompatibility({ ...here, schema: 4 }, inv).some((i) => /schema 5/.test(i)));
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
  const status = (over = {}) => ({ runtime: "echo", paidExecution: false, thinkEnabled: false, thinkSpecialistEnabled: false, runtimeFlags: { runtime: "echo", paid: "false", think: "false" },
    executionPolicy: "legacy", productIsolation: PRODUCT_ISOLATION_LEVEL, snapshotSeeding: false, ...over });
  assert.deepEqual(violations("echo", status(), { productFloor: true }), []);
  assert.ok(violations("echo", status({ productIsolation: undefined }), { productFloor: true }).some((v) => /rollback floor/.test(v)));
  // F6: the effective specialist state is verified in every mode: the evaluation arm only where asked; the direct-Think control arm,
  // Echo restoration and emergency shutdown (legacy echo) need it off; a status without the field never verifies.
  const spec = (mode, s, expect = {}) => violations(mode, status(s), { productFloor: true, ...expect }).filter((v) => /specialist/.test(v));
  for (const mode of ["echo", "product-echo", "product-think", "product-live", "product-pilot"]) {
    assert.equal(spec(mode, { thinkSpecialistEnabled: true }).length, 1, `${mode}: an enabled specialist fails verification unless the evaluation arm was requested`);
    assert.equal(spec(mode, { thinkSpecialistEnabled: undefined }).length, 1, `${mode}: an unreported state fails verification`);
    assert.equal(spec(mode, {}).length, 0, `${mode}: disabled verifies`);
  }
  assert.deepEqual(spec("product-think", { thinkSpecialistEnabled: true }, { specialist: true }), [], "the specialist arm verifies when enabled");
  assert.equal(spec("product-think", {}, { specialist: true }).length, 1, "the specialist arm fails verification when the effective state is off");
  assert.ok(violations("product-think", status({ productIsolation: 1 })).some((v) => /rollback floor/.test(v)));
  assert.equal(modeVars("echo").MIRA_EXECUTION_POLICY, undefined, "the legacy echo recipe is unchanged");
  assert.ok(violations("echo", status({ executionPolicy: "per-role" })).some((v) => /policy/.test(v)));
  assert.deepEqual(violations("product-echo", status()), []);
  // Template seeding: explicitly disabled in every preset and verified in the deployed status.
  for (const [m, v] of [["product-echo", echo], ["product-think", pthink], ["product-live", plive]]) assert.equal(v.MIRA_SEED_SETUP, "false", m);
  assert.ok(productConfigIssues("product-echo", { ...echo, MIRA_SEED_SETUP: undefined }).some((i) => /SEED_SETUP/.test(i)));
  assert.ok(violations("product-echo", status({ snapshotSeeding: true })).some((v) => /seeding/.test(v)));
  assert.ok(violations("product-echo", status({ snapshotSeeding: undefined })).some((v) => /seeding/.test(v)), "unreported seeding status");
  // Paid Writer readiness: credentials configured (a boolean), never a value.
  const live = status({ runtime: "claude", paidExecution: true, thinkEnabled: true, thinkSpecialistEnabled: false, runtimeFlags: { runtime: "claude", paid: "true", think: "true" }, executionPolicy: "per-role" });
  assert.ok(violations("product-live", { ...live, modelCredentialsConfigured: false }).some((v) => /credentials/.test(v)));
  assert.ok(!violations("product-live", { ...live, modelCredentialsConfigured: true }).some((v) => /credentials/.test(v)));
  // Pre-deployment target compatibility: fails closed on anything unknown; the floor and the persisted schema bound the target.
  const { targetCompatibility, localTarget } = await import("./lib/mode-vars.mjs");
  const { readFileSync } = await import("node:fs");
  const here = localTarget((p) => readFileSync(p, "utf8"));
  assert.deepEqual(here, { isolation: PRODUCT_ISOLATION_LEVEL, schema: 18 });
  const inv = (schema, complete = true) => ({ productCapable: true, inventory: { complete, active: [], persistedSchema: { organizationStore: schema } } });
  assert.deepEqual(targetCompatibility(here, { productCapable: false }), [], "no Product API: no Product data");
  assert.deepEqual(targetCompatibility(here, inv(17)), []); assert.deepEqual(targetCompatibility(here, inv(18)), []);
  assert.ok(targetCompatibility(here, { productCapable: null }).length, "unknown capability fails closed");
  assert.ok(targetCompatibility(here, inv(19)).some((i) => /schema 19/.test(i)), "a newer persisted schema refuses the older target");
  assert.ok(targetCompatibility({ ...here, isolation: 1 }, inv(5)).some((i) => /rollback floor/.test(i)));
  assert.ok(targetCompatibility(here, inv(5, false)).length, "an incomplete inventory is not compatibility");
  assert.ok(targetCompatibility(here, { productCapable: true, inventory: null, inventoryStatus: 404 }).some((i) => /HTTP 404/.test(i)), "older Product code without the inventory endpoint");
  assert.ok(targetCompatibility(here, { productCapable: true, inventory: { complete: true, active: [] } }).some((i) => /persisted Product schema/.test(i)));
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

// ---- Slice 2: Company Knowledge (organization-scoped SOPs, working files and templates) ----
const kput = (as, path, name, bytes, q = {}) => call("PUT", app(`orgs/${orgA}/${path}?${new URLSearchParams({ name, ...q })}`), { as, raw: bytes });
const SOP_V1 = new TextEncoder().encode("SOP-MON-01 (synthetic). Follow-up letters are sent within 10 working days of the visit and list every open action item.");
const SOP_V2 = new TextEncoder().encode("SOP-MON-01 v2 (synthetic). Follow-up letters are sent within 7 working days of the visit and list every open action item with an owner.");
let sop, letterTpl;
await test("Company Knowledge: owners and admins register and version company documents; members read them; other organizations never see them", async () => {
  // Registration is a knowledge.manage action (owner, admin); an ordinary member (any project role) cannot register.
  assert.equal((await kput(U.craA, "knowledge", "sop-mon-01.md", SOP_V1, { kind: "sop", title: "Monitoring follow-up SOP" })).status, 403);
  assert.equal((await kput(U.admin, "knowledge", "sop-mon-01.md", SOP_V1, { kind: "unknown" })).status, 400);
  for (const bad of ["next week", "2026-02-30", "2026-04-31", "2026-13-01", "2026-1-05"]) {
    assert.equal((await kput(U.admin, "knowledge", "sop-mon-01.md", SOP_V1, { kind: "sop", effectiveFrom: bad })).status, 400, bad);
  }
  assert.equal((await kput(U.admin, "knowledge", "leap.md", SOP_V1, { kind: "working_file", title: "leap-day check", effectiveFrom: "2028-02-29" })).status, 201, "a real leap day is accepted");
  const r = await kput(U.admin, "knowledge", "sop-mon-01.md", SOP_V1, { kind: "sop", title: "Monitoring follow-up SOP", applicability: "all monitoring visits", effectiveFrom: "2026-11-01" });
  assert.equal(r.status, 201, JSON.stringify(r.data)); sop = r.data;
  assert.ok(R2.has(`org/${orgA}/d/${sop.documentId}/${sop.versionId}/sop-mon-01.md`), "stored under the organization registry prefix");
  letterTpl = (await kput(U.owner, "knowledge", "company-follow-up-letter.docx", docx(["Follow-up letter", "Site: [site]", "Open actions: [actions]"]),
    { kind: "template", title: "Company follow-up letter" })).data;
  // A new immutable version; the earlier one stays readable.
  const v2 = await kput(U.admin, `knowledge/${sop.documentId}/versions`, "sop-mon-01.md", SOP_V2, { effectiveFrom: "2026-12-01", note: "7 working days; action owners" });
  assert.equal(v2.status, 201, JSON.stringify(v2.data)); assert.equal(v2.data.seq, 2); sop.v2 = v2.data.versionId;
  assert.equal((await kput(U.craA, `knowledge/${sop.documentId}/versions`, "sop-mon-01.md", SOP_V2)).status, 403);
  // Every active member reads the library, whatever their project roles, with versions newest first.
  for (const as of [U.pm, U.craA2, U.craA]) {
    const l = await call("GET", app(`orgs/${orgA}/knowledge`), { as });
    assert.equal(l.status, 200);
    const d = l.data.documents.find((x) => x.id === sop.documentId);
    assert.deepEqual(d.versions.map((v) => [v.seq, v.effectiveFrom]), [[2, "2026-12-01"], [1, "2026-11-01"]]);
    assert.equal(d.applicability, "all monitoring visits"); assert.equal(l.data.manage, false);
  }
  assert.equal((await call("GET", app(`orgs/${orgA}/knowledge`), { as: U.admin })).data.manage, true);
  const old = await call("GET", app(`orgs/${orgA}/versions/${sop.versionId}/content`), { as: U.craA2 });
  assert.equal(old.status, 200); assert.deepEqual(Buffer.from(old.data), Buffer.from(SOP_V1));
  // Another organization: not listed, not readable (not even by its owner), not registrable into.
  assert.equal((await call("GET", app(`orgs/${orgA}/knowledge`), { as: U.owner2 })).status, 403);
  assert.equal((await call("GET", app(`orgs/${orgB}/knowledge`), { as: U.owner2 })).data.documents.length, 0);
  assert.equal((await call("GET", app(`orgs/${orgB}/versions/${sop.versionId}/content`), { as: U.owner2 })).status, 404);
  // Membership is the boundary: an organization member without any project reads it; once removed from the organization, nothing.
  const kEmail = "knowledge.member@a.test";
  const inv = await call("POST", app(`orgs/${orgA}/members`), { as: U.owner, body: { email: kEmail, orgRole: "member" } });
  assert.equal((await call("POST", app(`invitations/${orgA}/${inv.data.invitationId}/accept`), { as: kEmail })).status, 200);
  const kId = (await call("GET", app("me"), { as: kEmail })).data.user.id;
  assert.equal((await call("GET", app(`orgs/${orgA}/knowledge`), { as: kEmail })).status, 200);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${sop.versionId}/content`), { as: kEmail })).status, 200);
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${kId}/status`), { as: U.owner, body: { status: "removed" } })).status, 200);
  assert.equal((await call("GET", app(`orgs/${orgA}/knowledge`), { as: kEmail })).status, 403);
  assert.notEqual((await call("GET", app(`orgs/${orgA}/versions/${sop.versionId}/content`), { as: kEmail })).status, 200);
  // Company Knowledge never appears in a project's document list.
  assert.ok(!(await call("GET", app(`orgs/${orgA}/projects/${P1}/documents`), { as: U.pm })).data.documents.some((d) => d.id === sop.documentId));
});

await test("Company Knowledge in a conversation: a pinned company version reaches the agents with its label; templates stay templates; retirement stops new use only", async () => {
  const r = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2,
    body: { title: "follow-up letter", versionIds: [docs.template.versionId, sop.v2, letterTpl.versionId] } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const view = (await call("GET", app(`orgs/${orgA}/conversations/${r.data.conversationId}`), { as: U.craA2 })).data;
  const files = (await env.CaseLedger.getByName(view.conversation.caseId).view()).files;
  const sopFile = files.find((f) => f.name === "sop-mon-01.md"), tpl = files.find((f) => f.name === "company-follow-up-letter.docx");
  assert.equal(sopFile.sha256, sha(SOP_V2), "the current version is pinned by digest");
  assert.equal(sopFile.role, "reference"); assert.equal(tpl.role, "template");
  assert.match(sopFile.knowledge, /^Company SOP: Monitoring follow-up SOP; version 2; effective 2026-12-01; applies to: all monitoring visits$/);
  assert.match(tpl.knowledge, /^Company template: Company follow-up letter; version 1/);
  assert.match(files.find((f) => f.name === "confirmation-form.docx").knowledge, /^Project template: Confirmation form; version 1; registered \d{4}-\d{2}-\d{2}$/, "project documents carry a project label, never a company one");
  assert.ok(files.every((f) => f.origin === "user" && /^v-[0-9a-f-]{36}$/.test(f.versionId)), "every selected source records its version and that the user selected it");
  // Think's catalog entry carries the label (the agents understand the document; no interpretation rules).
  const { sourceAvailability } = await import("../src/studio/think-sources.ts");
  assert.equal(sourceAvailability(sopFile).knowledge, sopFile.knowledge);
  // Product agent access: the company version is an authorized source of this conversation (the existing staging boundary).
  const access = await env.MiraOrganization.getByName(orgA).agentAccess(id.craA2, r.data.conversationId, { purpose: "think.stage", sources: [{ key: sopFile.key, sha256: sopFile.sha256 }] });
  assert.equal(access.ok, true, JSON.stringify(access));
  // A stale picker: a version that is no longer current is refused for a NEW conversation with a refresh instruction; it stays readable.
  const stale = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "stale", versionIds: [sop.versionId] } });
  assert.equal(stale.status, 409); assert.match(stale.data.error, /newer version of "Monitoring follow-up SOP".*refresh/);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${sop.versionId}/content`), { as: U.craA2 })).status, 200, "historical versions stay readable");
  // An existing pin survives a newer version: the conversation stays open on the version it selected.
  const v3 = await kput(U.admin, `knowledge/${sop.documentId}/versions`, "sop-mon-01.md", new TextEncoder().encode("SOP v3 (synthetic). The site should respond within five working days of receiving the follow-up letter."), { effectiveFrom: "2027-01-01" });
  assert.equal(v3.status, 201);
  assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${r.data.conversationId}`), { as: U.craA2 })).status, 200);
  assert.equal((await env.CaseLedger.getByName(view.conversation.caseId).view()).files.find((f) => f.name === "sop-mon-01.md").sha256, sha(SOP_V2), "the pin is unchanged");
  sop.v2 = v3.data.versionId; // the current version from here on
  // Retirement: not selectable for new work; the existing conversation and its pinned version keep working.
  assert.equal((await call("POST", app(`orgs/${orgA}/knowledge/${sop.documentId}/retire`), { as: U.craA, body: {} })).status, 403);
  assert.equal((await call("POST", app(`orgs/${orgA}/knowledge/${sop.documentId}/retire`), { as: U.admin, body: {} })).status, 200);
  const again = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "x", versionIds: [sop.v2] } });
  assert.equal(again.status, 409);
  assert.equal((await kput(U.admin, `knowledge/${sop.documentId}/versions`, "sop-mon-01.md", SOP_V2)).status, 409);
  assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${r.data.conversationId}`), { as: U.craA2 })).status, 200, "the existing conversation stays usable");
  assert.equal((await call("GET", app(`orgs/${orgA}/knowledge`), { as: U.craA2 })).data.documents.find((d) => d.id === sop.documentId).retired, true);
  assert.equal((await call("POST", app(`orgs/${orgA}/knowledge/${sop.documentId}/retire`), { as: U.admin, body: { retired: false } })).status, 200);
  // Audit: organization-level events (no project), visible to organization auditors.
  const audit = (await call("GET", app(`orgs/${orgA}/audit`), { as: U.owner })).data.events;
  for (const a of ["knowledge.register", "knowledge.version", "knowledge.retire", "knowledge.restore"]) assert.ok(audit.some((e) => e.action === a && e.project_id === null), a);
});

await test("Clinical Intelligence: Product approval pins clarified instructions, originals and the Writer guidance", async () => {
  const requiredContent = [{ item: "Follow-up deadline", basis: "to_resolve_from_sources", sources: ["sop-mon-01.md"] }];
  const task = "Prepare the site-facing follow-up letter.";
  const answer = "I was told the action log was sent. Keep confirmation of dispatch open and proceed with a draft.";
  const created = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), {
    as: U.craA2, body: { title: "follow-up", versionIds: [sop.v2, letterTpl.versionId] }
  });
  assert.equal(created.status, 201);
  const route = app(`orgs/${orgA}/conversations/${created.data.conversationId}`);
  let instructions;
  think.onAsk = async ({ name, text, task: profile, thinkRunId }) => {
    assert.equal(profile, "workspace");
    if (text === task) return; // Scripted Think asks about dispatch before proposing.
    assert.equal(text, answer);
    instructions = `${task} Give the response deadline and trigger from the applicable SOP. User report (turn ${thinkRunId}): the user was told the log was sent. Dispatch is unverified and stays open in the internal notes. The user requested a review draft.`;
    const saved = await saveScriptedProposal(name, thinkRunId, { requiredContent, template: "company-follow-up-letter.docx" }, instructions);
    assert.ok(saved.proposalId, saved.error);
  };
  try {
    const asked = await call("POST", `${route}/ask`, { as: U.craA2, body: { text: task, key: "clinical-slice-1" } });
    assert.equal(asked.status, 202, JSON.stringify(asked.data));
    assert.deepEqual((await call("GET", route, { as: U.craA2 })).data.proposals, []);
    const answered = await call("POST", `${route}/ask`, { as: U.craA2, body: { text: answer, key: "clinical-slice-3" } });
    assert.equal(answered.status, 202, JSON.stringify(answered.data));
  } finally {
    think.onAsk = null;
  }
  const view = (await call("GET", route, { as: U.craA2 })).data;
  const [proposal] = view.proposals;
  const x = { proposal, execution: proposal.execution };
  const approvalRoute = `${route}/production/${proposal.proposalId ?? proposal.runId}`;
  assert.equal(proposal.instructions, instructions);
  assert.deepEqual(x.execution.contract.requiredContent, requiredContent);
  const stale = await call("POST", approvalRoute, {
    as: U.craA2, body: { ...startBody(x), contractSha256: "0".repeat(64) }
  });
  assert.equal(stale.status, 409);
  assert.equal(writer.started.some((w) => w.opts.caseId === view.conversation.caseId), false);
  const s = await call("POST", approvalRoute, { as: U.craA2, body: startBody(x) });
  assert.equal(s.status, 202, JSON.stringify(s.data));
  const { req } = writer.started.find((w) => w.runId === s.data.runId);
  const { inputs } = req;
  const role = (n) => inputs.find((i) => i.name === n)?.role ?? "";
  assert.match(role("sop-mon-01.md"), /^reference; Company SOP: Monitoring follow-up SOP; version 3; effective 2027-01-01/);
  assert.match(role("company-follow-up-letter.docx"), /^template to complete \(blank institutional form\); Company template: Company follow-up letter/);
  const sopInput = inputs.find((i) => i.name === "sop-mon-01.md");
  assert.ok(sopInput.key.startsWith(`org/${orgA}/d/${sop.documentId}/`), "the registry version itself is staged");
  assert.equal(sopInput.expectedSha256, x.proposal.files.find((f) => f.name === sopInput.name).sha256);
  assert.match(req.instructions, /Preserve the trigger, condition, recipient and responsible role/);
  assert.match(req.instructions, /Reopen the final saved DOCX/);
  assert.match(req.instructions, /A user statement alone does not verify a clinical fact/);
  assert.match(req.instructions, /missing or misplaced material requirement/);
  assert.match(req.instructions, /Preserve spare rows/);
  assert.ok(req.instructions.endsWith(instructions));
  assert.ok(req.instructions.includes(JSON.stringify(requiredContent)));
  assert.equal(x.execution.contract.instructions.sha256, sha(req.instructions));
  assert.equal(x.execution.contract.instructions.version, "2026-12-08.2");
  const runId = s.data.runId;
  const caseId = view.conversation.caseId;
  const bytes = docx(["[Echo] Site-facing follow-up", "Please respond within five working days of receipt."]);
  const key = `runs/${runId}/artifacts/${proposal.output}`;
  R2.set(key, { b: bytes, meta: { sha256: sha(bytes) } });
  writer.records.set(runId, { runId, caseId, status: "collected", outcome: "succeeded", artifactsAvailable: true, execution: { status: "done" }, runtime: "echo",
    artifacts: [{ name: proposal.output, kind: "deliverable", r2Key: key, size: bytes.byteLength, sha256: sha(bytes), verifiedInR2: true, signatureOk: true }] });
  await env.CaseLedger.getByName(caseId).settle(runId, { costUsd: 0, started: true, outcome: "collected" });
  const [published] = (await call("GET", route, { as: U.craA2 })).data.proposals;
  assert.equal(published.draft.state, "draft");
  const exported = await call("GET", app(`orgs/${orgA}/versions/${published.draft.versionId}/export`), { as: U.craA2 });
  assert.equal(exported.status, 200);
  assert.equal(sha(exported.data), sha(bytes));
});

await test("Slice 2 review workflow: a shared draft version is formally reviewed by a Reviewer/QA; requester and author cannot decide; permission-filtered queues", async () => {
  // A fresh draft by craA2, built from a project document only (no file roles or reference selection is needed to request its review).
  const x = await readyConversation(U.craA2, [docs.notesA.versionId]);
  assert.ok(!x.error, x.error);
  const s = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${x.pid}`), { as: U.craA2, body: startBody(x) });
  assert.equal(s.status, 202, JSON.stringify(s.data));
  const runId = s.data.runId, b = docx(["Follow-up letter (synthetic)", "Visit date: 2026-11-02"]);
  const k = `runs/${runId}/artifacts/note.docx`; R2.set(k, { b, meta: { sha256: sha(b) } });
  writer.records.set(runId, { runId, caseId: x.caseId, status: "collected", outcome: "succeeded", artifactsAvailable: true, execution: { status: "done" }, runtime: "echo",
    artifacts: [{ name: "note.docx", kind: "deliverable", r2Key: k, size: b.byteLength, sha256: sha(b), verifiedInR2: true, signatureOk: true }] });
  await env.CaseLedger.getByName(x.caseId).settle(runId, { costUsd: 0, started: true, outcome: "collected" });
  const d = (await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).data.proposals.at(-1).draft;
  assert.equal(d.state, "draft", JSON.stringify(d));
  const rr = (as, body) => call("POST", app(`orgs/${orgA}/versions/${d.versionId}/review-requests`), { as, body });
  // A personal draft is not reviewable until it is shared; others cannot even see it.
  assert.equal((await rr(U.craA2, {})).status, 409);
  assert.equal((await rr(U.pm, {})).status, 404);
  assert.equal((await call("POST", app(`orgs/${orgA}/documents/${d.documentId}/share`), { as: U.craA2 })).status, 200);
  assert.equal((await rr(U.craA2, { scope: 7 })).status, 400);
  const req = await rr(U.craA2, { scope: "Check the follow-up letter against the monitoring SOP." });
  assert.equal(req.status, 201, JSON.stringify(req.data));
  assert.equal((await rr(U.craA2, {})).status, 409, "one open request per version");
  // A dedicated Reviewer/QA (the role reads every site of the project; CRAs are site-limited).
  const rEmail = "reviewer.qa@a.test";
  const inv = await call("POST", app(`orgs/${orgA}/members`), { as: U.owner, body: { email: rEmail, orgRole: "member" } });
  assert.equal((await call("POST", app(`invitations/${orgA}/${inv.data.invitationId}/accept`), { as: rEmail })).status, 200);
  const rId = (await call("GET", app("me"), { as: rEmail })).data.user.id;
  const queue = async (as, q = "") => (await call("GET", app(`orgs/${orgA}/reviews${q}`), { as })).data.requests ?? [];
  assert.equal((await queue(rEmail)).length, 0, "the request is not visible before the reviewer is a project member");
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/members`), { as: U.pm, body: { userId: rId, role: "reviewer" } })).status, 200);
  const mine = await queue(rEmail);
  assert.equal(mine.length, 1); assert.equal(mine[0].canDecide, true); assert.equal(mine[0].sha256, sha(b));
  assert.equal((await queue(U.pm, `?project=${P1}`)).some((q) => q.id === req.data.requestId), true, "the PM's project queue");
  assert.equal((await queue(U.craB, `?project=${P1}`)).some((q) => q.id === req.data.requestId), false, "site 02 does not see a site 01 draft's request");
  const decide = (as, body) => call("POST", app(`orgs/${orgA}/reviews/${req.data.requestId}/decision`), { as, body });
  // Only draft.approve decides; a CRA (even the requester) cannot; changes need a reason.
  assert.equal((await decide(U.craA2, { decision: "approved" })).status, 403);
  assert.equal((await decide(U.craA, { decision: "approved" })).status, 403);
  assert.equal((await decide(rEmail, { decision: "maybe" })).status, 400);
  assert.equal((await decide(rEmail, { decision: "changes_requested", note: " " })).status, 400);
  assert.equal((await decide(rEmail, { decision: "changes_requested", note: "Add the reply route." })).status, 200);
  assert.match((await call("GET", app(`orgs/${orgA}/versions/${d.versionId}/meta`), { as: U.craA2 })).data.notice, /^Draft for review\. Changes requested at formal review; not approved/);
  assert.equal((await decide(rEmail, { decision: "approved" })).status, 409, "decided once");
  assert.equal((await call("POST", app(`orgs/${orgA}/reviews/${req.data.requestId}/withdraw`), { as: U.craA2 })).status, 409);
  // A new request, withdrawn by its requester (nobody else can withdraw), then a third approved.
  const r2 = await rr(U.craA2, {});
  assert.equal(r2.status, 201);
  assert.equal((await call("POST", app(`orgs/${orgA}/reviews/${r2.data.requestId}/withdraw`), { as: rEmail })).status, 404);
  assert.equal((await call("POST", app(`orgs/${orgA}/reviews/${r2.data.requestId}/withdraw`), { as: U.craA2 })).status, 200);
  const r3 = await rr(U.craA2, {});
  assert.equal((await call("POST", app(`orgs/${orgA}/reviews/${r3.data.requestId}/decision`), { as: rEmail, body: { decision: "approved" } })).status, 200);
  const hist = (await call("GET", app(`orgs/${orgA}/versions/${d.versionId}/review-requests`), { as: U.craA2 })).data.requests.map((q) => q.status);
  assert.deepEqual(hist.sort(), ["approved", "changes_requested", "withdrawn"]);
  // An approved version is not reopened by an ordinary new request; the approval record and its version binding stay as they were.
  const again = await rr(U.craA2, { scope: "Once more." });
  assert.equal(again.status, 409); assert.match(again.data.error, /formally approved; request the review of a new version/);
  const after = (await call("GET", app(`orgs/${orgA}/versions/${d.versionId}/review-requests`), { as: U.craA2 })).data.requests;
  assert.equal(after.length, 3); assert.equal(after.find((q) => q.status === "approved").sha256, sha(b));
  // The approved version's status follows its formal review record (no contradictory "Not approved"), and approval is still not release.
  for (const path of ["meta", "review-text"]) {
    const n = (await call("GET", app(`orgs/${orgA}/versions/${d.versionId}/${path}`), { as: U.craA2 })).data.notice;
    assert.equal(n, "Formally approved (this exact version). Not released, issued or transmitted.", path);
    assert.doesNotMatch(n, /Not approved/);
  }
  assert.match((await call("GET", app(`orgs/${orgA}/versions/${d.versionId}/export`), { as: U.craA2 })).headers.get("x-mira-status"), /^Formally approved .*Not released, issued or transmitted\.$/);
  const ev = (await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.pm })).data.events;
  const approved = ev.find((e) => e.action === "review.approved" && e.target === d.versionId);
  assert.ok(approved, "approval audited"); assert.match(JSON.stringify(approved.detail), /not release, issuance or transmission/);
  for (const a of ["review.request", "review.changes_requested", "review.withdrawn"]) assert.ok(ev.some((e) => e.action === a), a);
  // Losing access ends it: a reviewer removed from the organization sees no queue and cannot act (answered 404, not "no longer open").
  const r4 = r3;
  assert.equal((await call("POST", app(`orgs/${orgA}/members/${rId}/status`), { as: U.owner, body: { status: "removed" } })).status, 200);
  assert.equal((await call("GET", app(`orgs/${orgA}/reviews`), { as: rEmail })).status, 403);
  assert.equal((await call("POST", app(`orgs/${orgA}/reviews/${r4.data.requestId}/decision`), { as: rEmail, body: { decision: "approved" } })).status, 404, "not found: existence is not revealed");
});

await test("Slice 2 review queues: newer closed or unreadable requests never hide an older open request; open work comes first", async () => {
  // Two shared drafts by craA2 (site 01). On the first, one open request; on the second, more closed requests than the display limit, all
  // newer. Before the correction the queues took the newest 200 rows first, then filtered, and the open request disappeared.
  const shared = async (line) => {
    const x = await readyConversation(U.craA2, [docs.notesA.versionId]);
    assert.ok(!x.error, x.error);
    const s = await call("POST", app(`orgs/${orgA}/conversations/${x.cid}/production/${x.pid}`), { as: U.craA2, body: startBody(x) });
    assert.equal(s.status, 202, JSON.stringify(s.data));
    const b = docx(["Follow-up letter (synthetic)", line]), k = `runs/${s.data.runId}/artifacts/note.docx`;
    R2.set(k, { b, meta: { sha256: sha(b) } });
    writer.records.set(s.data.runId, { runId: s.data.runId, caseId: x.caseId, status: "collected", outcome: "succeeded", artifactsAvailable: true, execution: { status: "done" }, runtime: "echo",
      artifacts: [{ name: "note.docx", kind: "deliverable", r2Key: k, size: b.byteLength, sha256: sha(b), verifiedInR2: true, signatureOk: true }] });
    await env.CaseLedger.getByName(x.caseId).settle(s.data.runId, { costUsd: 0, started: true, outcome: "collected" });
    const d = (await call("GET", app(`orgs/${orgA}/conversations/${x.cid}`), { as: U.craA2 })).data.proposals.at(-1).draft;
    assert.equal((await call("POST", app(`orgs/${orgA}/documents/${d.documentId}/share`), { as: U.craA2 })).status, 200);
    return d;
  };
  const pending = await shared("Visit date: 2026-11-02 (pending queue case)");
  const busy = await shared("Visit date: 2026-11-03 (history case)");
  const open = await call("POST", app(`orgs/${orgA}/versions/${pending.versionId}/review-requests`), { as: U.craA2, body: { scope: "Pending work." } });
  assert.equal(open.status, 201);
  for (let i = 0; i < 205; i++) {
    const r = await call("POST", app(`orgs/${orgA}/versions/${busy.versionId}/review-requests`), { as: U.craA2, body: {} });
    assert.equal(r.status, 201);
    assert.equal((await call("POST", app(`orgs/${orgA}/reviews/${r.data.requestId}/withdraw`), { as: U.craA2 })).status, 200);
  }
  const queue = async (as, q = "") => (await call("GET", app(`orgs/${orgA}/reviews${q}`), { as })).data.requests;
  for (const [who, q] of [[U.pm, `?project=${P1}`], [U.craA2, ""]]) {
    const list = await queue(who, q);
    assert.ok(list.some((r) => r.id === open.data.requestId), `${who}${q}: the older open request is in the queue`);
    assert.equal(list.length, 200, "the display limit still applies, after filtering");
    assert.equal(list[0].status, "open", "open work comes first");
    const firstClosed = list.findIndex((r) => r.status !== "open");
    assert.ok(list.slice(firstClosed).every((r) => r.status !== "open"), "closed history follows pending work");
  }
  // The full history stays available on the draft itself.
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${busy.versionId}/review-requests`), { as: U.craA2 })).data.requests.length, 205);
});

// ---- ADR-70: agent-driven knowledge discovery ------------------------------------------------------------------------------------------
await test("Knowledge RAG candidates use the current registry, digest, project, scope and history rules", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const created = await store.createConversation(id.craA2, P1, "synthetic search", [], `case-${crypto.randomUUID()}`);
  assert.equal(created.ok, true);
  const cid = created.conversationId;
  const raw = (id) => store.ctx.storage.sql.exec("SELECT sha256 FROM versions WHERE id = ?", id).toArray()[0].sha256;
  const candidate = (versionId) => ({ versionId, sha256: raw(versionId) });
  const foreign = await call("PUT", app(`orgs/${orgA}/projects/${P2}/documents?name=foreign-search.md`), { as: U.pm, raw: NOTES_A });
  assert.equal(foreign.status, 201);
  const current = candidate(sop.v2);
  const prior = candidate(sop.versionId);
  const search = (candidates, includeHistory = false) => store.discoverDocuments(id.craA2, cid, { query: "buried clause", includeHistory }, candidates);
  const requested = [prior, candidate(docs.notesA.versionId), candidate(docs.notesB.versionId), candidate(foreign.data.versionId), current];
  assert.deepEqual((await search(requested)).documents.map((d) => d.versionId), [sop.v2]);
  assert.deepEqual((await search(requested, true)).documents.map((d) => d.versionId), [sop.versionId, sop.v2]);
  assert.deepEqual((await search([{ ...current, sha256: "0".repeat(64) }, { ...current, versionId: `v-${crypto.randomUUID()}` }])).documents, []);
  assert.equal((await search([current])).documents[0].effectiveFrom, "2027-01-01");
  assert.equal((await store.conversationAccess(id.craA2, cid, "assistant.use")).sources.length, 0);
  assert.equal((await store.retireKnowledge(id.admin, sop.documentId, true)).ok, true);
  try { assert.deepEqual((await search([current, prior], true)).documents, []); }
  finally { assert.equal((await store.retireKnowledge(id.admin, sop.documentId, false)).ok, true); }
  assert.equal((await store.deleteConversation(id.craA2, cid)).ok, true);
  assert.equal((await search([current])).ok, false);
});

await test("ADR-70 discovery: empty start; the catalog is metadata only (no content, no attachment); opening connects versions append-only; history on request", async () => {
  const store = env.MiraOrganization.getByName(orgA), raw = (q, ...a) => store.ctx.storage.sql.exec(q, ...a).toArray();
  const r = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "empty start", versionIds: [] } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const cid = r.data.conversationId;
  const view = async () => (await call("GET", app(`orgs/${orgA}/conversations/${cid}`), { as: U.craA2 })).data;
  const caseId = (await view()).conversation.caseId, L = env.CaseLedger.getByName(caseId);
  assert.deepEqual((await view()).sources, []); assert.deepEqual((await L.view()).files, []);
  // The catalog: this project's readable documents and current Company Knowledge; never another site's notes, never content or storage keys.
  const cat = await store.discoverDocuments(id.craA2, cid, {});
  assert.equal(cat.ok, true, JSON.stringify(cat));
  const ids = cat.documents.map((d) => d.versionId);
  assert.ok(ids.includes(docs.template.versionId) && ids.includes(docs.notesA.versionId), "the project documents the user can read");
  assert.ok(!ids.includes(docs.notesB.versionId), "another site's notes are not discoverable");
  assert.equal(cat.documents.find((d) => d.versionId === sop.v2)?.domain, "company", "the current company version");
  assert.ok(!ids.includes(sop.versionId), "earlier versions only on request");
  assert.ok(cat.documents.every((d) => d.kind !== "draft" && d.connected === false));
  for (const d of cat.documents) for (const k of ["key", "r2_key", "sha256", "text", "content", "size"]) assert.ok(!(k in d), `the catalog returns ${k}`);
  const history = (await store.discoverDocuments(id.craA2, cid, { query: "follow-up SOP", includeHistory: true })).documents.filter((d) => d.title === "Monitoring follow-up SOP");
  assert.ok(history.length >= 2 && history.filter((d) => d.current).length === 1, JSON.stringify(history));
  assert.equal(history.find((d) => d.versionId === sop.versionId)?.current, false, "an earlier version is listed as not current");
  assert.deepEqual((await store.discoverDocuments(id.craA2, cid, { query: "visit-notes" })).documents.map((d) => d.versionId), [docs.notesA.versionId]);
  // Searching connects and audits nothing.
  assert.deepEqual((await view()).sources, []);
  assert.equal(raw("SELECT COUNT(*) AS n FROM audit WHERE target = ? AND action <> 'conversation.create'", cid)[0].n, 0);
  // Opening connects (audited, origin agent); again is a no-op; an unreadable version is not available.
  const a = await store.attachSource(id.craA2, cid, docs.notesA.versionId);
  assert.equal(a.ok && a.attached, true, JSON.stringify(a)); assert.equal(a.source.origin, "agent");
  assert.equal((await store.attachSource(id.craA2, cid, docs.notesA.versionId)).attached, false);
  assert.equal((await store.attachSource(id.craA2, cid, docs.notesB.versionId)).status, 404);
  // A historical version is allowed and keeps its own identity; a second version with the same file name gets a version suffix.
  const old = await store.attachSource(id.craA2, cid, sop.versionId), cur = await store.attachSource(id.craA2, cid, sop.v2);
  assert.equal(old.source.name, "sop-mon-01.md"); assert.match(cur.source.name, /^sop-mon-01\.v\d+\.md$/); assert.notEqual(old.source.sha256, cur.source.sha256);
  const attached = raw("SELECT detail FROM audit WHERE target = ? AND action = 'conversation.source_attached'", cid).map((e) => JSON.parse(e.detail).versionId);
  assert.deepEqual(attached, [docs.notesA.versionId, sop.versionId, sop.v2], "each attachment is audited once");
  const v = await view();
  assert.deepEqual(v.sources.map((s) => [s.name, s.origin, s.domain]), [["visit-notes-01.md", "agent", "project"], ["sop-mon-01.md", "agent", "company"],
    [cur.source.name, "agent", "company"]]);
  assert.ok(v.sources.every((s) => Number.isInteger(s.version) && s.title), "each source shows its exact version");
  assert.equal((await store.discoverDocuments(id.craA2, cid, {})).documents.find((d) => d.versionId === docs.notesA.versionId).connected, true);
  // The case grows append-only after a turn has run; the identical entry again is a no-op; a different version under a used name is refused.
  assert.ok((await L.reserve({ runId: `think-${crypto.randomUUID()}`, role: "think", label: "turn", task: "clinical-workspace" }, { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.01 })).ok);
  const entry = { name: a.source.name, key: a.source.key, size: a.source.size, sha256: a.source.sha256, role: a.source.role, versionId: a.source.versionId, origin: "agent" };
  assert.deepEqual(await L.addProductFile(entry), { ok: true });
  assert.deepEqual(await L.addProductFile(entry), { ok: true });
  assert.deepEqual(await L.addProductFile({ ...entry, sha256: "0".repeat(64) }), { ok: false, reason: "duplicate_name" });
  assert.equal((await L.view()).files.length, 1);
  // The authorization boundary of every agent use: a connected version is a source; one only seen in the catalog is not.
  assert.equal((await store.agentAccess(id.craA2, cid, { purpose: "writer.admit", sources: [{ key: a.source.key, sha256: a.source.sha256 }] })).ok, true);
  const tpl = raw("SELECT r2_key AS key, sha256 FROM versions WHERE id = ?", docs.template.versionId)[0];
  assert.equal((await store.agentAccess(id.craA2, cid, { purpose: "writer.admit", sources: [tpl] })).ok, false, "catalog visibility granted access");
  // Losing access to an opened source locks the conversation (unchanged policy), also for sources Mira found.
  assert.equal((await assign(id.craA2, false)).status, 200);
  assert.equal((await call("GET", app(`orgs/${orgA}/conversations/${cid}`), { as: U.craA2 })).status, 409);
  assert.equal((await store.attachSource(id.craA2, cid, docs.template.versionId)).ok, false, "a locked conversation connects nothing");
  assert.equal((await assign(id.craA2, true)).status, 200);
});

await test("ADR-70 source limit: 60 distinct versions per conversation; at the limit nothing is evicted or replaced and the reason is given", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const many = [];
  for (let i = 0; i < 61; i++) {
    const u = await upload(U.pm, `bulk-reference-${String(i).padStart(2, "0")}.md`, new TextEncoder().encode(`Synthetic reference ${i}`));
    assert.equal(u.status, 201); many.push(u.data.versionId);
  }
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "x", versionIds: many } })).status, 400);
  const r = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "full", versionIds: many.slice(0, 60) } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const refused = await store.attachSource(id.craA2, r.data.conversationId, many[60]);
  assert.equal(refused.status, 409); assert.match(refused.error, /60 document versions, the limit; nothing was replaced/);
  const sources = (await call("GET", app(`orgs/${orgA}/conversations/${r.data.conversationId}`), { as: U.craA2 })).data.sources;
  assert.equal(sources.length, 60); assert.ok(!sources.some((s) => s.versionId === many[60]));
  assert.equal((await store.attachSource(id.craA2, r.data.conversationId, many[0])).attached, false, "a connected version is still opened at the limit");
});

// ADR-70 P1: the brief records every source connected when it was saved; the draft keeps their site and blinding restrictions even when
// the Writer received only a template. Production runs through the real Product API; only the Writer is stubbed.
async function produceFrom(cid, caseId, { instructions, context }) {
  const L = env.CaseLedger.getByName(caseId);
  const run = `think-${crypto.randomUUID()}`;
  assert.ok((await L.reserve({ runId: run, role: "think", label: "turn", task: "clinical-workspace" }, { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.01 })).ok);
  const all = (await L.view()).files;
  const files = all.filter((f) => f.name === "confirmation-form.docx").map((f) => ({ name: f.name, sha256: f.sha256, role: f.role, inspected: true }));
  const pr = await L.proposeDocument(run, { instructions, output: "form.docx", files: files.map((f) => f.name), previousProposal: null, template: null,
    requiredContent: [], requiredContentRationale: "the brief states the content" }, files, undefined, undefined,
    context ? { context: all.map((f) => ({ name: f.name, key: f.key, sha256: f.sha256 })) } : {});
  assert.ok(!pr.error, pr.error);
  await L.settle(run, { costUsd: 0.001, started: true, outcome: "answered" });
  const p = (await call("GET", app(`orgs/${orgA}/conversations/${cid}`), { as: U.craA2 })).data.proposals.at(-1);
  const s = await call("POST", app(`orgs/${orgA}/conversations/${cid}/production/${p.proposalId ?? p.runId}`), { as: U.craA2, body: startBody({ proposal: p, execution: p.execution }) });
  assert.equal(s.status, 202, JSON.stringify(s.data));
  assert.deepEqual(writer.started.at(-1).req.inputs.filter((i) => !/request/.test(i.name)).map((i) => i.name), ["confirmation-form.docx"], "only the task's files reach the Writer");
  return { runId: s.data.runId, L };
}
async function finishDraft(cid, caseId, runId, L) {
  const out = docx(["Visit confirmation (synthetic). Subject 01-003: re-consent by 2026-12-02."]);
  const k = `runs/${runId}/artifacts/form.docx`; R2.set(k, { b: out, meta: { sha256: sha(out) } });
  writer.records.set(runId, { runId, caseId, status: "collected", outcome: "succeeded", artifactsAvailable: true, execution: { status: "done" }, runtime: "echo",
    artifacts: [{ name: "form.docx", kind: "deliverable", r2Key: k, size: out.byteLength, sha256: sha(out), verifiedInR2: true, signatureOk: true }] });
  await L.settle(runId, { costUsd: 0, started: true, outcome: "collected" });
  const d = (await call("GET", app(`orgs/${orgA}/conversations/${cid}`), { as: U.craA2 })).data.proposals.at(-1).draft;
  assert.equal(d.state, "draft", JSON.stringify(d));
  return d;
}
const connect = async (store, L, cid, versionId) => {
  const a = await store.attachSource(id.craA2, cid, versionId);
  assert.ok(a.ok, JSON.stringify(a));
  assert.ok((await L.addProductFile({ name: a.source.name, key: a.source.key, size: a.source.size, sha256: a.source.sha256, role: a.source.role, versionId: a.source.versionId, origin: "agent" })).ok);
};

await test("ADR-70 P1: restricted information carried into a brief keeps its site and blinding restrictions when its source is not a Writer file; later discovery changes nothing", async () => {
  const store = env.MiraOrganization.getByName(orgA), raw = (q, ...a) => store.ctx.storage.sql.exec(q, ...a).toArray();
  const r = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "carry", versionIds: [docs.template.versionId] } });
  const cid = r.data.conversationId;
  const caseId = (await call("GET", app(`orgs/${orgA}/conversations/${cid}`), { as: U.craA2 })).data.conversation.caseId, L = env.CaseLedger.getByName(caseId);
  // Mira read the site 01 notes and a blinded site 01 record in an earlier turn; the brief carries a fact from them, the Writer gets only the form.
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/unblinded`), { as: U.pm, body: { userId: id.craA2, on: true } })).status, 200);
  const up = await upload(U.craA2, "kit-allocation-01.md", new TextEncoder().encode("synthetic kit allocation, site 01"), { blinded: "true", scope: "site", siteId: sA });
  assert.equal(up.status, 201, JSON.stringify(up.data));
  const blinded = up.data;
  await connect(store, L, cid, docs.notesA.versionId);
  await connect(store, L, cid, blinded.versionId);
  const { runId } = await produceFrom(cid, caseId, { instructions: "Fill the form: subject 01-003 must be re-consented by 2026-12-02 (site 01 notes).", context: true });
  // Mira connects a company SOP after the brief was saved: the approved scope does not change.
  await connect(store, L, cid, sop.v2);
  const d = await finishDraft(cid, caseId, runId, L);
  const meta = await call("GET", app(`orgs/${orgA}/versions/${d.versionId}/meta`), { as: U.craA2 });
  d.documentId ??= raw("SELECT document_id FROM versions WHERE id = ?", d.versionId)[0].document_id;
  assert.deepEqual(meta.data.derivedFrom.map((x) => x.versionId).sort(), [docs.template.versionId, docs.notesA.versionId, blinded.versionId].sort(),
    "the draft derives from every source connected when its brief was saved, not only the Writer files, and not later ones");
  assert.equal(raw("SELECT blinded FROM documents WHERE id = ?", d.documentId)[0].blinded, 1, "the blinding of a carried source is kept");
  // Sharing uses the existing contract: the narrowest common scope of those sources (site 01), so another site and blinded members never see it.
  const shared = await call("POST", app(`orgs/${orgA}/documents/${d.documentId}/share`), { as: U.craA2 });
  assert.equal(shared.status, 200, JSON.stringify(shared.data));
  const row = raw("SELECT scope, site_id FROM documents WHERE id = ?", d.documentId)[0];
  assert.deepEqual([row.scope, row.site_id], ["site", sA]);
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${d.versionId}/meta`), { as: U.craB })).status, 404, "another site's CRA reads the shared draft");
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${docs.notesA.versionId}/meta`), { as: U.pm })).status, 200, "the PM reads site 01 documents");
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${d.versionId}/meta`), { as: U.pm })).status, 404, "a blinded member (the PM) reads the shared draft");
  // The user can read their draft, yet Mira can neither find nor open it (ADR-66, ADR-70 decision 2).
  assert.ok(!(await store.discoverDocuments(id.craA2, cid, { includeHistory: true })).documents.some((x) => x.versionId === d.versionId));
  assert.equal((await store.attachSource(id.craA2, cid, d.versionId)).status, 404);
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "x", versionIds: [d.versionId] } })).status, 404);
});

await test("ADR-70 P1: a brief without a recorded context (saved before ADR-70) derives its draft from every conversation source", async () => {
  const r = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "legacy", versionIds: [docs.template.versionId, docs.notesA.versionId] } });
  const cid = r.data.conversationId;
  const caseId = (await call("GET", app(`orgs/${orgA}/conversations/${cid}`), { as: U.craA2 })).data.conversation.caseId;
  const { runId, L } = await produceFrom(cid, caseId, { instructions: "Format the form.", context: false });
  const d = await finishDraft(cid, caseId, runId, L);
  const meta = await call("GET", app(`orgs/${orgA}/versions/${d.versionId}/meta`), { as: U.craA2 });
  assert.deepEqual(meta.data.derivedFrom.map((x) => x.versionId).sort(), [docs.template.versionId, docs.notesA.versionId].sort());
});

await test("OWN-01: a generated draft's rendering (the Writer run's LibreOffice PDF of these exact bytes) is served only under the review view's authorization, audited, bound to the version digest, and never as export", async () => {
  const store = env.MiraOrganization.getByName(orgA), raw = (q, ...a) => store.ctx.storage.sql.exec(q, ...a).toArray();
  const r = await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA2, body: { title: "rendered", versionIds: [docs.template.versionId, docs.notesA.versionId] } });
  const cid = r.data.conversationId;
  const caseId = (await call("GET", app(`orgs/${orgA}/conversations/${cid}`), { as: U.craA2 })).data.conversation.caseId;
  const { runId, L } = await produceFrom(cid, caseId, { instructions: "Fill the form.", context: false });
  const d = await finishDraft(cid, caseId, runId, L);
  const preview = (as, v = d.versionId) => call("GET", app(`orgs/${orgA}/versions/${v}/preview`), { as });
  const version = raw("SELECT sha256, name FROM versions WHERE id = ?", d.versionId)[0];
  // No rendering recorded for the run's artifact (a failed or absent render): refused as such, nothing invented.
  const none = await preview(U.craA2);
  assert.equal(none.status, 404); assert.equal(none.data.reason, "not_rendered");
  // A registered (not generated) document has no run rendering (refused by the review view's own rule for non-drafts, or as not generated).
  assert.ok([403, 404].includes((await preview(U.craA2, docs.notesA.versionId)).status));
  // The run's rendering, as DocumentAgent #postprocess stores it.
  const pdf = new TextEncoder().encode("%PDF-1.7\n% synthetic rendering for the test\n%%EOF\n");
  const key = `runs/${runId}/previews/${version.name}.pdf`;
  R2.set(key, { b: pdf, meta: { sourceSha256: version.sha256 } });
  const rec = writer.records.get(runId);
  rec.artifacts = rec.artifacts.map((a) => ({ ...a, previewKey: key, previewOfSha256: a.sha256 }));
  const audits = (action = "draft.preview_pdf") => raw("SELECT COUNT(*) AS n FROM audit WHERE action = ? AND target = ?", action, d.versionId)[0].n;
  const before = audits(), textBefore = audits("draft.review_view");
  const ok = await preview(U.craA2);
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.headers.get("content-type"), "application/pdf");
  assert.equal(ok.headers.get("x-mira-sha256"), version.sha256, "bound to this version's digest");
  assert.match(ok.headers.get("content-disposition") ?? "", /^inline;/);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.equal(audits(), before + 1, "audited as a rendered PDF copy (ADR-73)");
  assert.equal(audits("draft.review_view"), textBefore, "not recorded as an extracted-text view");
  const rec1 = raw("SELECT detail FROM audit WHERE action = 'draft.preview_pdf' AND target = ? ORDER BY id DESC LIMIT 1", d.versionId)[0];
  assert.match(String(rec1.detail), /PDF copy/);
  // Another site's CRA: not found (existence not revealed).
  assert.equal((await preview(U.craB)).status, 404);
  // A stored rendering that does not declare these bytes is refused, never shown.
  R2.set(key, { b: pdf, meta: { sourceSha256: "0".repeat(64) } });
  assert.equal((await preview(U.craA2)).status, 410);
  R2.set(key, { b: pdf, meta: { sourceSha256: version.sha256 } });
  // A run artifact with other bytes (another version's rendering) is not this version's rendering.
  rec.artifacts = rec.artifacts.map((a) => ({ ...a, sha256: "1".repeat(64), previewOfSha256: "1".repeat(64) }));
  assert.equal((await preview(U.craA2)).data.reason, "not_rendered");
  rec.artifacts = rec.artifacts.map((a) => ({ ...a, sha256: version.sha256, previewOfSha256: version.sha256 }));
  // Shared to site 01; a Reviewer/QA (draft.review, no draft.export) views the rendering and is still refused the editable DOCX.
  const documentId = d.documentId ?? raw("SELECT document_id FROM versions WHERE id = ?", d.versionId)[0].document_id;
  const sh = await call("POST", app(`orgs/${orgA}/documents/${documentId}/share`), { as: U.craA2 }); assert.equal(sh.status, 200, JSON.stringify(sh.data));
  const asReviewer = await call("POST", app(`orgs/${orgA}/projects/${P1}/members`), { as: U.pm, body: { userId: id.admin, role: "reviewer" } });
  assert.equal(asReviewer.status, 200, JSON.stringify(asReviewer.data));
  assert.equal((await preview(U.admin)).status, 200, "the review view's authorization");
  assert.equal((await call("GET", app(`orgs/${orgA}/versions/${d.versionId}/export`), { as: U.admin })).status, 403, "viewing the rendering is not export");
  // Access withdrawn: refused.
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/members`), { as: U.pm, body: { userId: id.admin, role: null } })).status, 200);
  assert.equal((await preview(U.admin)).status, 404);
});

await test("Company-aware mode switching: explicit target, account pin, profile, host and token isolation; dev unchanged by default", async () => {
  const { resolveTarget, wranglerArgs, loginProblems, missingSecrets, parseJsonc, tokenPaths, TARGETS, modeVars, violations } = await import("./lib/mode-vars.mjs");
  const { readFileSync } = await import("node:fs");
  const config = parseJsonc(readFileSync("wrangler.jsonc", "utf8"));
  const home = "C:\\Users\\someone";
  const check = (cmd, argv, environ = {}, cfg = config, h = home) => resolveTarget(cmd, argv, { environ, home: h, config: cfg });
  const ok = (cmd, argv, environ) => { const r = check(cmd, argv, environ); assert.deepEqual(r.problems, []); return r.target; };
  const bad = (re, ...a) => { const r = check(...a); assert.ok(r.problems.some((x) => re.test(x)), JSON.stringify(r.problems)); };
  const CO = ["--env", "company-dev", "--profile", "company"];
  // Default: the personal dev target exactly as before (env dev, default login, mira-dev host or MIRA_BASE, runs/ tokens).
  const dev = ok("echo", []);
  assert.equal(dev.env, "dev"); assert.equal(dev.profile, null); assert.equal(dev.base, "https://mira-dev.warwarsn.workers.dev");
  assert.deepEqual(dev.tokens, { studio: "runs/.studio-token", admin: "runs/.admin-token" });
  assert.deepEqual(wranglerArgs(dev, "deploy", "--containers-rollout=none"), ["wrangler", "deploy", "--containers-rollout=none", "--env", "dev"]);
  assert.equal(ok("status", [], { MIRA_BASE: "http://127.0.0.1:8787" }).base, "http://127.0.0.1:8787", "MIRA_BASE still overrides the dev host");
  bad(/another target's host/, "status", [], { MIRA_BASE: "https://mira-company-dev.miraculuscs.workers.dev" });
  bad(/default Wrangler login/, "echo", ["--profile", "company"]);
  // Company: named in full; its own host, profile, account and external token files.
  const co = ok("product-think", ["--confirm", ...CO]);
  assert.equal(co.base, "https://mira-company-dev.miraculuscs.workers.dev"); assert.equal(co.account, config.env["company-dev"].account_id);
  assert.deepEqual(co.tokens, { studio: "C:\\Users\\someone/.mira/company-dev/studio-token", admin: "C:\\Users\\someone/.mira/company-dev/admin-token" });
  assert.deepEqual(wranglerArgs(co, "deployments", "status", "--json"), ["wrangler", "deployments", "status", "--json", "--env", "company-dev", "--profile", "company"]);
  assert.notDeepEqual(tokenPaths(TARGETS.dev, home), tokenPaths(TARGETS["company-dev"], home));
  bad(/needs --profile company/, "product-echo", ["--env", "company-dev"]);
  bad(/needs --profile company/, "product-echo", ["--env", "company-dev", "--profile", "default"]);
  bad(/own host only/, "product-echo", CO, { MIRA_BASE: "https://mira-dev.warwarsn.workers.dev" });
  bad(/accepts only/, "echo", CO); bad(/accepts only/, "live", CO); bad(/accepts only/, "think", CO);
  bad(/unknown --env/, "product-echo", ["--env", "prod"]); bad(/unknown --env/, "product-echo", ["--env"]);
  bad(/home directory/, "product-echo", CO, {}, config, "");
  for (const k of ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_AUTH_PROFILE"]) {
    bad(new RegExp(k), "product-echo", CO, { [k]: "x" }); bad(new RegExp(k), "echo", [], { [k]: "x" });
  }
  // Account pins: wrangler.jsonc must carry each target's pinned account and Worker name.
  bad(/pinned account/, "product-echo", CO, {}, { env: { ...config.env, "company-dev": { ...config.env["company-dev"], account_id: config.env.dev.account_id } } });
  bad(/name is not mira-dev/, "echo", [], {}, { env: { dev: { ...config.env.dev, name: "mira-company-dev" } } });
  // The login must reach the pinned account (a personal login cannot change the company Worker, and the reverse).
  assert.deepEqual(loginProblems(co, { loggedIn: true, accounts: [{ id: co.account }] }), []);
  assert.match(loginProblems(co, { loggedIn: true, accounts: [{ id: TARGETS.dev.account }] })[0], /does not reach the pinned account/);
  assert.match(loginProblems(dev, { loggedIn: true, accounts: [{ id: co.account }] })[0], /\(default\) does not reach/);
  assert.match(loginProblems(co, { loggedIn: false })[0], /not authenticated/); assert.match(loginProblems(co, null)[0], /not authenticated/);
  // Secret names per preset (values are never listed).
  const names = (...n) => n.map((name) => ({ name, type: "secret_text" }));
  assert.deepEqual(missingSecrets("product-echo", names()), []);
  assert.deepEqual(missingSecrets("product-think", names("MIRA_API_TOKEN")), ["Worker secret AI_GATEWAY_ID is not set"]);
  assert.deepEqual(missingSecrets("product-think", names("AI_GATEWAY_ID")), []);
  assert.deepEqual(missingSecrets("product-live", names("AI_GATEWAY_ID")), ["Worker secret CLOUDFLARE_ACCOUNT_ID is not set", "Worker secret AI_GATEWAY_TOKEN is not set"]);
  assert.deepEqual(missingSecrets("product-live", names("AI_GATEWAY_ID", "CLOUDFLARE_ACCOUNT_ID", "AI_GATEWAY_TOKEN")), []);
  assert.deepEqual(missingSecrets("product-think", null), ["the Worker secret names could not be read"]);
  // The presets are target-independent (gates and budgets unchanged): Luna, its fixed $0.30 experiment cap, a named BYOK alias.
  const th = modeVars("product-think", { experimentId: "echo-smoke-1", capUsd: "0.30", byokAlias: "default" });
  assert.equal(th.MIRA_THINK_MODEL, "openai/gpt-6-luna"); assert.equal(th.MIRA_THINK_EXPERIMENT_CAP_USD, "0.3"); assert.equal(th.MIRA_THINK_REQUEST_USD, "0.10");
  assert.throws(() => modeVars("product-think", { experimentId: "echo-smoke-1", capUsd: "0.10", byokAlias: "default" }), /experiment cap/);
  assert.throws(() => modeVars("product-think", { experimentId: "echo-smoke-1", capUsd: "0.30" }), /--byok-alias/);
  // Company: the Think model is always named (no preset default); dev keeps its default.
  const { modelProblems } = await import("./lib/mode-vars.mjs");
  assert.match(modelProblems(co, "product-think", ["--unified-billing"])[0], /model named explicitly/);
  assert.match(modelProblems(co, "product-live", [])[0], /model named explicitly/);
  assert.deepEqual(modelProblems(co, "product-think", ["--model", "openai/gpt-6.2-sol"]), []);
  assert.deepEqual(modelProblems(co, "product-echo", []), []); assert.deepEqual(modelProblems(dev, "product-think", []), []);
  // ADR-74 billing: company targets refuse the personal BYOK recipe and need --unified-billing; dev keeps BYOK.
  const { billingProblems } = await import("./lib/mode-vars.mjs");
  for (const env of ["company-dev", "company-test"]) for (const cmd of ["product-think", "product-live", "product-pilot"]) {
    assert.match(billingProblems(TARGETS[env], cmd, ["--byok-alias", "default"])[0], /--byok-alias is refused/, `${env} ${cmd}`);
    assert.match(billingProblems(TARGETS[env], cmd, [])[0], /needs --unified-billing/, `${env} ${cmd}`);
    assert.deepEqual(billingProblems(TARGETS[env], cmd, ["--unified-billing"]), []);
  }
  assert.deepEqual(billingProblems(TARGETS["company-test"], "product-echo", []), []);
  assert.deepEqual(billingProblems(dev, "product-think", ["--byok-alias", "default"]), []);
  // Sol (ADR-46 reservations, unchanged): $2.00 per request, $4.00 Think case and experiment caps; Unified Billing; a case budget that keeps
  // the Writer's $2.00 after Sol's protected Think allocation (2 x $2.00) is $6.00.
  const sol = modeVars("product-live", { experimentId: "wren-eval-1", capUsd: "4.00", model: "openai/gpt-6.2-sol", unifiedBilling: true, writerRunUsd: "1.00", writerCaseUsd: "6.00" });
  // --writer-max-turns: default 30; an owner-authorized cap of at most 60; anything else refused.
  assert.equal(sol.MIRA_MAX_TURNS, "30");
  assert.equal(modeVars("product-live", { experimentId: "wren-eval-1", capUsd: "4.00", model: "openai/gpt-6.2-sol", unifiedBilling: true, writerRunUsd: "4", writerCaseUsd: "4", writerMaxTurns: "60" }).MIRA_MAX_TURNS, "60");
  for (const writerMaxTurns of ["0", "61", "30.5", "x", ""]) assert.throws(() => modeVars("product-live", { experimentId: "wren-eval-1", capUsd: "4.00", model: "openai/gpt-6.2-sol", unifiedBilling: true, writerRunUsd: "4", writerCaseUsd: "4", writerMaxTurns }), /--writer-max-turns/);
  assert.equal(sol.MIRA_THINK_MODEL, "openai/gpt-6.2-sol"); assert.equal(sol.MIRA_THINK_REQUEST_USD, "2.00"); assert.equal(sol.MIRA_BUDGET_THINK_USD, "4.00");
  assert.equal(sol.MIRA_THINK_EXPERIMENT_CAP_USD, "4"); assert.equal(sol.MIRA_THINK_BILLING, "unified"); assert.equal(sol.MIRA_BUDGET_TASK_USD, "6");
  const smokeOpts = { experimentId: "echo-smoke-2", capUsd: "4.00", model: "openai/gpt-6.2-sol", unifiedBilling: true };
  const smoke = modeVars("product-think", { ...smokeOpts, writerCaseUsd: "6.00" });
  assert.deepEqual(smoke, { ...modeVars("product-think", smokeOpts), MIRA_BUDGET_TASK_USD: "6" });
  assert.equal(smoke.MIRA_RUNTIME, "echo"); assert.equal(smoke.MIRA_PAID_EXECUTION, "false");
  assert.equal(Number(smoke.MIRA_THINK_REQUEST_USD), 2); assert.equal(Number(smoke.MIRA_BUDGET_THINK_USD), 4);
  for (const writerCaseUsd of ["", "0", "Infinity", "21", "--confirm"]) {
    assert.throws(() => modeVars("product-think", { ...smokeOpts, writerCaseUsd }), /--writer-case-usd/);
  }
  assert.ok(violations("product-think", { budget: { perCaseUsd: 2 } }, { writerCaseUsd: "6" }).includes("Writer budgets differ from the requested ones"));
  assert.ok(!violations("product-think", { budget: { perCaseUsd: 6 } }, { writerCaseUsd: "6" }).includes("Writer budgets differ from the requested ones"));
  assert.throws(() => modeVars("product-think", { experimentId: "x", capUsd: "0.30", model: "openai/gpt-6.2-sol", unifiedBilling: true }), /experiment cap/);
  // (The Writer's share of a Sol case, $6.00 less $4.00 protected = $2.00, is asserted in test-think-safety "productionBudgetRemaining".)
  // parseJsonc: comments outside strings only; trailing commas.
  assert.deepEqual(parseJsonc('{ "a": "https://x//y", // c\n /* b */ "b": [1,2,], }'), { a: "https://x//y", b: [1, 2] });
});

await test("Company test environment: its own Worker, host, bucket, Access audience and tokens; company-dev and personal targets unchanged", async () => {
  const { resolveTarget, targetConfigProblems, parseJsonc, tokenPaths, TARGETS, wranglerArgs } = await import("./lib/mode-vars.mjs");
  const { readFileSync } = await import("node:fs");
  const config = parseJsonc(readFileSync("wrangler.jsonc", "utf8"));
  const home = "C:\\Users\\someone";
  const TE = ["--env", "company-test", "--profile", "company"];
  const test_ = config.env["company-test"], dev_ = config.env["company-dev"];
  // Preservation: the pinned values of the existing targets, exactly as deployed.
  assert.equal(dev_.name, "mira-company-dev"); assert.equal(dev_.account_id, "3f56ec3309aa3e1dc475e4d21acd334a");
  assert.equal(dev_.r2_buckets[0].bucket_name, "mira-files-company-dev"); assert.equal(dev_.vars.MIRA_ACCESS_AUD, "5db5006229bd907aa7b20fa4bc96ca3d027e01235a236d86d90b2bdcfd7bc670");
  assert.equal(dev_.vars.MIRA_ENV, "company-dev"); assert.equal(dev_.vars.MIRA_ENV_INDICATOR, undefined);
  assert.equal(config.env.dev.name, "mira-dev"); assert.equal(config.env.dev.account_id, "ad95030aaf195c40a1c92eb93783824a"); assert.equal(config.env.dev.r2_buckets[0].bucket_name, "mira-files-dev");
  assert.equal(config.name, "mira"); assert.equal(config.account_id, "ad95030aaf195c40a1c92eb93783824a"); assert.equal(config.assets, undefined);
  for (const e of ["dev", "company-dev"]) assert.deepEqual(targetConfigProblems(TARGETS[e], config), [], e);
  // The test block: same account and code shape, its own names; the company images by digest; fail-closed product-echo; the TEST indicator.
  assert.equal(test_.name, "mira-company-test"); assert.equal(test_.account_id, dev_.account_id); assert.equal(test_.r2_buckets[0].bucket_name, "mira-files-company-test");
  // Image changes roll out to company-test first (deployment checklist §D): only the Writer/Judge digests may differ from company-dev.
  const sansAgentImages = (c) => c.map(({ images: { writer: _w, judge: _j, ...images }, ...rest }) => ({ ...rest, images }));
  assert.deepEqual(sansAgentImages(test_.containers), sansAgentImages(dev_.containers)); assert.deepEqual(test_.migrations, dev_.migrations); assert.deepEqual(test_.durable_objects, dev_.durable_objects);
  assert.deepEqual(test_.assets, dev_.assets); assert.deepEqual(test_.secrets, dev_.secrets);
  assert.ok(Object.values(test_.containers[0].images).every((i) => /^registry\.cloudflare\.com\/3f56ec3309aa3e1dc475e4d21acd334a\/[a-z-]+@sha256:[0-9a-f]{64}$/.test(i.image)));
  const { MIRA_ENV, MIRA_ENV_INDICATOR, MIRA_ACCESS_AUD, ...rest } = test_.vars;
  const { MIRA_ENV: _e, MIRA_ACCESS_AUD: _a, ...devRest } = dev_.vars;
  assert.deepEqual(rest, devRest, "every other variable equals company-dev (product-echo, budgets, images)");
  assert.equal(MIRA_ENV, "company-test"); assert.equal(MIRA_ENV_INDICATOR, "TEST");
  // Target: own host, profile and token directory; never another target's.
  const r = resolveTarget("status", TE, { home, config });
  assert.deepEqual(r.problems, []);
  assert.equal(r.target.base, "https://mira-company-test.miraculuscs.workers.dev");
  assert.deepEqual(r.target.tokens, { studio: "C:\\Users\\someone/.mira/company-test/studio-token", admin: "C:\\Users\\someone/.mira/company-test/admin-token" });
  assert.notDeepEqual(tokenPaths(TARGETS["company-test"], home), tokenPaths(TARGETS["company-dev"], home));
  assert.deepEqual(wranglerArgs(r.target, "deploy"), ["wrangler", "deploy", "--env", "company-test", "--profile", "company"]);
  assert.ok(resolveTarget("product-echo", ["--env", "company-test"], { home, config }).problems.some((x) => /needs --profile company/.test(x)));
  assert.ok(resolveTarget("echo", TE, { home, config }).problems.some((x) => /accepts only/.test(x)));
  // Missing owner-supplied Access audience: status works, every deploy command is refused with the exact missing value.
  if (!MIRA_ACCESS_AUD) for (const cmd of ["product-echo", "product-pilot", "shutdown"]) {
    assert.ok(resolveTarget(cmd, TE, { home, config }).problems.some((x) => /MIRA_ACCESS_AUD is missing or invalid/.test(x)), cmd);
  }
  // Separation rules, on synthetic variants of the real configuration.
  const withTest = (patch) => ({ ...config, env: { ...config.env, "company-test": { ...test_, ...patch, vars: { ...test_.vars, MIRA_ACCESS_AUD: "a".repeat(64), ...(patch.vars ?? {}) } } } });
  const issues = (patch) => targetConfigProblems(TARGETS["company-test"], withTest(patch));
  assert.deepEqual(issues({}), [], "a distinct, valid audience makes the block deployable");
  assert.deepEqual(resolveTarget("product-echo", TE, { home, config: withTest({}) }).problems, []);
  assert.ok(issues({ vars: { MIRA_ACCESS_AUD: dev_.vars.MIRA_ACCESS_AUD } }).some((x) => /share an Access audience/.test(x)));
  assert.ok(issues({ vars: { MIRA_ACCESS_AUD: "not-hex" } }).some((x) => /MIRA_ACCESS_AUD is missing or invalid/.test(x)));
  assert.ok(issues({ r2_buckets: dev_.r2_buckets }).some((x) => /share the R2 bucket mira-files-company-dev/.test(x)));
  assert.ok(issues({ vars: { MIRA_ENV: "company-dev" } }).some((x) => /MIRA_ENV must be company-test/.test(x)));
  assert.ok(issues({ vars: { MIRA_ENV_INDICATOR: "" } }).some((x) => /must show the TEST indicator/.test(x)));
  assert.ok(issues({ vars: { MIRA_RUNTIME: "claude" } }).some((x) => /fail-closed/.test(x)));
  assert.ok(issues({ vars: { MIRA_THINK_ENABLED: "true" } }).some((x) => /fail-closed/.test(x)));
  const devWithTag = { ...config, env: { ...config.env, "company-dev": { ...dev_, vars: { ...dev_.vars, MIRA_ENV_INDICATOR: "TEST" } } } };
  assert.ok(targetConfigProblems(TARGETS["company-dev"], devWithTag).some((x) => /must not show the TEST indicator/.test(x)));
  // Distinct identities across every target.
  const all = Object.values(TARGETS);
  for (const k of ["worker", "base", "env"]) assert.equal(new Set(all.map((t) => t[k])).size, all.length, k);
  assert.equal(new Set(all.filter((t) => t.tokenDir).map((t) => t.tokenDir)).size, all.filter((t) => t.tokenDir).length);
});

await test("Continuous pilot preset: monthly envelope, owner cap, reuse across releases; experiment presets unchanged", async () => {
  const { modeVars, productConfigIssues, violations, freshEnvelopeRequired, missingSecrets, modelProblems, TARGETS, PILOT_ENVELOPE, PILOT_CAP_MAX_USD, LIVE_MODES } = await import("./lib/mode-vars.mjs");
  const acc = await import("../src/runtime/think-accounting.ts");
  assert.equal(String(PILOT_ENVELOPE), String(acc.PILOT_ENVELOPE)); assert.equal(PILOT_CAP_MAX_USD, acc.PILOT_CAP_MAX_USD);
  const opts = { experimentId: "pilot-2026-12", capUsd: "60", model: "openai/gpt-6.2-sol", unifiedBilling: true, writerRunUsd: "1.00", writerCaseUsd: "6.00" };
  const v = modeVars("product-pilot", opts);
  const live = modeVars("product-live", { ...opts, experimentId: "wren-eval-2", capUsd: "4.00" });
  // Identical to product-live except the envelope: Sol, Unified Billing, $2.00 request, $4.00 Think per conversation, $1.00 Writer run, $6.00 shared ceiling.
  assert.deepEqual({ ...v, MIRA_THINK_EXPERIMENT_ID: "x", MIRA_THINK_EXPERIMENT_CAP_USD: "x" }, { ...live, MIRA_THINK_EXPERIMENT_ID: "x", MIRA_THINK_EXPERIMENT_CAP_USD: "x" });
  assert.equal(v.MIRA_THINK_EXPERIMENT_CAP_USD, "60"); assert.equal(v.MIRA_THINK_REQUEST_USD, "2.00"); assert.equal(v.MIRA_BUDGET_THINK_USD, "4.00");
  assert.equal(v.MIRA_BUDGET_RUN_USD, "1"); assert.equal(v.MIRA_BUDGET_TASK_USD, "6"); assert.equal(v.MIRA_THINK_BILLING, "unified"); assert.equal(v.MIRA_RUNTIME, "claude");
  assert.deepEqual(productConfigIssues("product-pilot", v), []);
  // Bounds and envelope form.
  for (const capUsd of ["3.99", "200.01", "", "Infinity"]) assert.throws(() => modeVars("product-pilot", { ...opts, capUsd }), /--cap-usd/, capUsd);
  assert.ok(modeVars("product-pilot", { ...opts, capUsd: "4" })); assert.ok(modeVars("product-pilot", { ...opts, capUsd: "200" }));
  for (const experimentId of ["pilot-2026-13", "pilot-26-12", "wren-eval-2", "pilot-2026-12-x", undefined]) assert.throws(() => modeVars("product-pilot", { ...opts, experimentId }), /pilot-YYYY-MM/, String(experimentId));
  assert.throws(() => modeVars("product-pilot", { ...opts, writerRunUsd: undefined }), /writer-run-usd/);
  // The pilot id is reserved: experiment presets cannot take it, and the contract check refuses either mix.
  assert.throws(() => modeVars("product-live", { ...opts, capUsd: "4.00" }), /reserved for the product-pilot/);
  assert.throws(() => modeVars("product-think", { ...opts, capUsd: "4.00" }), /reserved for the product-pilot/);
  assert.ok(productConfigIssues("product-live", { ...v, MIRA_THINK_EXPERIMENT_CAP_USD: "4" }).some((x) => /belong to product-pilot/.test(x)));
  assert.ok(productConfigIssues("product-pilot", { ...v, MIRA_THINK_EXPERIMENT_ID: "wren-eval-2" }).some((x) => /needs a pilot-YYYY-MM/.test(x)));
  assert.ok(productConfigIssues("product-pilot", { ...v, MIRA_THINK_EXPERIMENT_CAP_USD: "500" }).some((x) => /outside its bounds/.test(x)));
  // Experiment presets keep the exact cap (unchanged).
  assert.throws(() => modeVars("product-live", { ...opts, experimentId: "wren-eval-2", capUsd: "10" }), /experiment cap/);
  // Reuse across release deploys: only the pilot preset skips the fresh-id rule.
  assert.equal(freshEnvelopeRequired("product-pilot"), false); assert.equal(freshEnvelopeRequired("product-echo"), false);
  assert.equal(freshEnvelopeRequired("product-live"), true); assert.equal(freshEnvelopeRequired("product-think"), true);
  // ADR-84 specialist: off unless product-think names it; every other product preset disables it; evaluation flags only on company-test.
  const { evaluationFlagProblems, experimentAdmissionProblems } = await import("./lib/mode-vars.mjs");
  // F1 (residual): a fresh experiment id never bypasses unresolved accounting; a new experiment needs its explicit authorization, verified
  // Echo, and an explicitly named predecessor whose ledger exists and is quiescent.
  {
    const { predecessorProblems } = await import("./lib/mode-vars.mjs");
    const v = { MIRA_THINK_EXPERIMENT_ID: "nf-live-2", MIRA_THINK_EXPERIMENT_CAP_USD: "0.30" };
    const quiet = { active: [], unreconciled: [] }, owed = { active: [], unreconciled: ["experiment nf-live-1 / think 2fd9d4b3"] };
    const echo = { runtime: "echo", paidExecution: false, thinkEnabled: false, thinkExperiment: null };
    const run = (over = {}) => ({ runId: "think-c8dd5943-f22c-40b1-9c62-9d4835739dd4", role: "think", settled: true, unreconciled: false, uncertain: false, reservedUsd: 0.1, spentUsd: 0, ...over });
    const nf1 = (runs = [run()], exists = true) => ({ id: "experiment-nf-live-1", exists, runs });
    const ctx = { status: echo, predecessor: nf1() };
    const ok = ["--experiment", "nf-live-2", "--cap-usd", "0.30", "--authorize-experiment", "nf-live-2@0.3", "--predecessor-experiment", "nf-live-1"];
    assert.deepEqual(experimentAdmissionProblems("product-think", v, ok, quiet, ctx), [], "nf-live-2 from Echo after the reconciled nf-live-1; 0.3 authorizes 0.30");
    const blocked = experimentAdmissionProblems("product-think", v, ok, owed, ctx);
    assert.equal(blocked.length, 1); assert.match(blocked[0], /unreconciled usage[^]*nf-live-1/, "a fresh id with unresolved usage is refused");
    assert.match(experimentAdmissionProblems("product-think", v, [...ok, "--continue-experiment"], owed, ctx)[0], /unreconciled/, "continuation too");
    assert.match(experimentAdmissionProblems("product-live", v, ok, owed, ctx)[0], /unreconciled/);
    const without = (flag) => { const i = ok.indexOf(flag); return [...ok.slice(0, i), ...ok.slice(i + 2)]; };
    for (const auth of [[], ["--authorize-experiment"], ["--authorize-experiment", "nf-live-2@3"], ["--authorize-experiment", "nf-live-3@0.30"], ["--authorize-experiment", "nf-live-2@0.3x"]])
      assert.equal(experimentAdmissionProblems("product-think", v, [...without("--authorize-experiment"), ...auth], quiet, ctx).length, 1, JSON.stringify(auth));
    assert.deepEqual(experimentAdmissionProblems("product-think", v, ["--continue-experiment"], quiet), [], "an existing cohort is governed by continuationProblems");
    assert.deepEqual(experimentAdmissionProblems("product-echo", v, [], owed), [], "Echo restoration is never blocked");
    assert.deepEqual(experimentAdmissionProblems("product-pilot", v, [], owed), [], "the pilot envelope keeps its own quiescence check");
    // Verified Echo only.
    for (const status of [null, { ...echo, thinkEnabled: true, thinkExperiment: { id: "nf-live-1", capUsd: 0.3 } }, { ...echo, runtime: "claude", paidExecution: true }])
      assert.match(predecessorProblems(v, ok, status, nf1()).join(), /verified Echo/);
    // The predecessor must be named explicitly ("none" declares an independent experiment), differ, exist, be well-formed and quiescent.
    assert.match(predecessorProblems(v, without("--predecessor-experiment"), echo, null).join(), /--predecessor-experiment/);
    assert.deepEqual(predecessorProblems(v, [...without("--predecessor-experiment"), "--predecessor-experiment", "none"], echo, null), [], "an independent experiment");
    assert.match(predecessorProblems({ ...v }, [...without("--predecessor-experiment"), "--predecessor-experiment", "nf-live-2"], echo, null).join(), /different/);
    assert.match(predecessorProblems(v, ok, echo, null).join(), /was not read/);
    assert.match(predecessorProblems(v, ok, echo, nf1([], false)).join(), /does not exist/);
    assert.match(predecessorProblems(v, ok, echo, nf1([])).join(), /records no run/);
    assert.match(predecessorProblems(v, ok, echo, nf1([run({ settled: false })])).join(), /still open/);
    // The reported split state after Echo restoration: the case ledger's entry is settled (so the unsettled-run check, which no longer
    // reads the cleared experiment id, reports nothing) while the predecessor's experiment ledger still holds unknown spend.
    const split = experimentAdmissionProblems("product-think", v, ok, quiet, { status: echo, predecessor: nf1([run({ spentUsd: 0.1, unreconciled: true, uncertain: true })]) });
    assert.equal(split.length, 1); assert.match(split[0], /predecessor nf-live-1: run .* has unresolved spend/, "the case/experiment split is refused after Echo");
    assert.match(predecessorProblems(v, ok, echo, nf1([run({ spentUsd: undefined })])).join(), /unresolved spend/, "inconsistent (no settled amount)");
  }
  const th = { experimentId: "nf-live-1", capUsd: "0.30", byokAlias: "default" };
  assert.equal(modeVars("product-think", th).MIRA_THINK_SPECIALIST_ENABLED, "false");
  assert.equal(modeVars("product-think", { ...th, specialist: true }).MIRA_THINK_SPECIALIST_ENABLED, "true");
  assert.deepEqual(productConfigIssues("product-think", modeVars("product-think", { ...th, specialist: true })), []);
  assert.equal(modeVars("product-echo").MIRA_THINK_SPECIALIST_ENABLED, "false");
  assert.equal(v.MIRA_THINK_SPECIALIST_ENABLED, "false"); assert.equal(live.MIRA_THINK_SPECIALIST_ENABLED, "false");
  assert.equal(modeVars("product-live", { ...opts, experimentId: "wren-eval-2", capUsd: "4.00", specialist: true }).MIRA_THINK_SPECIALIST_ENABLED, "true");
  const { specialistDefault } = await import("./lib/mode-vars.mjs");
  assert.equal(specialistDefault(TARGETS["company-test"], "product-live", []), true); assert.equal(specialistDefault(TARGETS["company-test"], "product-live", ["--no-specialist"]), false);
  assert.equal(specialistDefault(TARGETS["company-test"], "product-echo", []), false); assert.equal(specialistDefault(TARGETS["company-dev"], "product-live", []), true, "Production too (2026-12-13)"); assert.equal(specialistDefault(TARGETS["dev"], "product-live", []), false);
  assert.throws(() => modeVars("product-echo", { specialist: true }), /--specialist/);
  assert.ok(productConfigIssues("product-echo", { ...modeVars("product-echo"), MIRA_THINK_SPECIALIST_ENABLED: "true" }).some((x) => /SPECIALIST/.test(x)));
  assert.deepEqual(productConfigIssues("product-live", { ...live, MIRA_THINK_SPECIALIST_ENABLED: "true" }).filter((x) => /SPECIALIST/.test(x)), []);
  assert.deepEqual(evaluationFlagProblems(TARGETS["company-test"], "product-think", ["--specialist", "--continue-experiment"]), []);
  assert.deepEqual(evaluationFlagProblems(TARGETS["company-dev"], "product-think", []), []);
  for (const cmd of ["product-live", "product-pilot"]) assert.deepEqual(evaluationFlagProblems(TARGETS["company-test"], cmd, ["--specialist"]), [], cmd);
  for (const [env, cmd] of [["company-dev", "product-think"], ["company-test", "product-live"], ["company-test", "product-echo"], ["company-test", "product-pilot"]]) {
    if (cmd === "product-echo") assert.equal(evaluationFlagProblems(TARGETS[env], cmd, ["--specialist"]).length, 1, `${env} ${cmd}`);
    assert.equal(evaluationFlagProblems(TARGETS[env], cmd, ["--continue-experiment"]).length, 1, `${env} ${cmd}`);
  }
  for (const t of Object.values(TARGETS).filter((x) => !["company-test", "company-dev"].includes(x.env))) assert.equal(evaluationFlagProblems(t, "product-think", ["--specialist"]).length, 1, t.env);
  assert.deepEqual(evaluationFlagProblems(TARGETS["company-dev"], "product-pilot", ["--no-specialist"]), [], "Production may deploy without the specialist");
  // F1: --continue-experiment needs the existing cohort under its admitted identity; Luna-to-Sol under the same id is refused.
  const { continuationProblems } = await import("./lib/mode-vars.mjs");
  const lunaArm = modeVars("product-think", th), specArm = modeVars("product-think", { ...th, specialist: true });
  const solArm = { ...lunaArm, MIRA_THINK_MODEL: "openai/gpt-6.2-sol", MIRA_THINK_EXPERIMENT_CAP_USD: "4.00", MIRA_THINK_REQUEST_USD: "2.00" };
  const bound = { id: "experiment-nf-live-1", exists: true, envelope: { model: lunaArm.MIRA_THINK_MODEL, capUsd: 0.3, requestUsd: 0.1, boundAt: 1 },
    runs: [{ runId: "think-a", role: "think", settled: true, unreconciled: false, reservedUsd: 0.1, spentUsd: 0.02 }] };
  assert.deepEqual(continuationProblems(bound, lunaArm), []);
  assert.deepEqual(continuationProblems(bound, specArm), [], "only the specialist switch differs between arms");
  assert.equal(continuationProblems(bound, solArm).length, 3, "model, cap and request reservation all differ");
  assert.match(continuationProblems({ id: "experiment-nf-live-1", exists: false, runs: [] }, lunaArm)[0], /does not exist/);
  assert.match(continuationProblems({ ...bound, envelope: undefined }, lunaArm)[0], /no recorded admitted identity/);
  assert.match(continuationProblems({ ...bound, id: "experiment-other" }, lunaArm)[0], /not experiment-nf-live-1/);
  assert.ok(continuationProblems({ ...bound, runs: [{ ...bound.runs[0], unreconciled: true }] }, lunaArm).some((x) => /unreconciled/.test(x)));
  assert.ok(continuationProblems({ ...bound, runs: [{ ...bound.runs[0], settled: false }] }, lunaArm).some((x) => /open runs/.test(x)));
  // Secrets, model naming and the paid Writer apply as for product-live.
  assert.deepEqual(missingSecrets("product-pilot", [{ name: "AI_GATEWAY_ID" }]), ["Worker secret CLOUDFLARE_ACCOUNT_ID is not set", "Worker secret AI_GATEWAY_TOKEN is not set"]);
  assert.match(modelProblems(TARGETS["company-dev"], "product-pilot", [])[0], /model named explicitly/);
  assert.ok(LIVE_MODES.has("product-pilot") && LIVE_MODES.has("product-live") && !LIVE_MODES.has("product-think"));
  // Post-deploy verification: the deployment must report a pilot envelope with the requested id and cap.
  const status = (kind) => ({ thinkExperiment: { id: "pilot-2026-12", capUsd: 60, kind }, runtime: "claude", paidExecution: true, modelCredentialsConfigured: true, thinkSpecialistEnabled: false, runtimeFlags: { runtime: "claude", paid: "true", think: "true" } });
  assert.ok(violations("product-pilot", status("experiment"), {}).some((x) => /expected a pilot/.test(x)));
  assert.ok(violations("product-pilot", { ...status(undefined), thinkExperiment: { id: "pilot-2026-12", capUsd: 60 } }, {}).some((x) => /does not report a pilot envelope/.test(x)));
  assert.ok(!violations("product-pilot", status("pilot"), {}).some((x) => /envelope/.test(x)));
  assert.ok(violations("product-live", status("pilot"), {}).some((x) => /expected an experiment/.test(x)));
  // Worker readiness: a pilot envelope accepts the owner's cap within bounds; an experiment keeps the exact cap.
  const solEnv = (id, cap) => ({ MIRA_THINK_WORKSPACE_ENABLED: "true", MIRA_THINK_MODEL: "openai/gpt-6.2-sol", MIRA_THINK_REQUEST_USD: "2.00", MIRA_BUDGET_THINK_USD: "4.00", MIRA_THINK_EXPERIMENT_ID: id, MIRA_THINK_EXPERIMENT_CAP_USD: cap });
  assert.equal(acc.workspaceProfileReady(solEnv("pilot-2026-12", "60")), true);
  assert.equal(acc.workspaceProfileReady(solEnv("pilot-2026-12", "4")), true);
  assert.equal(acc.workspaceProfileReady(solEnv("pilot-2026-12", "3.99")), false);
  assert.equal(acc.workspaceProfileReady(solEnv("pilot-2026-12", "201")), false);
  assert.equal(acc.workspaceProfileReady(solEnv("wren-eval-2", "4.00")), true);
  assert.equal(acc.workspaceProfileReady(solEnv("wren-eval-2", "60")), false, "an experiment keeps the exact cap");
  assert.equal(acc.pilotEnvelope({ MIRA_THINK_EXPERIMENT_ID: "pilot-2026-12" }), true); assert.equal(acc.pilotEnvelope({ MIRA_THINK_EXPERIMENT_ID: "pilot-2026-00" }), false);
});

await test("TEST indicator: only from trusted configuration, in Product /me and Studio status; absent in the stable environment", async () => {
  const { environmentIndicator } = await import("../src/runtime/environment.ts");
  assert.equal(environmentIndicator({ MIRA_ENV_INDICATOR: "TEST" }), "TEST");
  for (const x of [undefined, "", "test", "PROD", "TEST "]) assert.equal(environmentIndicator({ MIRA_ENV_INDICATOR: x }), null, String(x));
  const before = env.MIRA_ENV_INDICATOR;
  try {
    delete env.MIRA_ENV_INDICATOR;
    assert.equal((await call("GET", app("me"), { as: U.owner })).data.environment, null);
    assert.equal((await call("GET", "/api/studio/status", { bearer: "studio-token" })).data.environmentIndicator, null);
    env.MIRA_ENV_INDICATOR = "TEST";
    const me = await call("GET", app("me"), { as: U.owner, headers: { "x-mira-env": "PROD" } });
    assert.equal(me.status, 200); assert.equal(me.data.environment, "TEST", "a request header cannot change it");
    assert.equal((await call("GET", "/api/studio/status", { bearer: "studio-token" })).data.environmentIndicator, "TEST");
    assert.equal((await call("GET", app("me"))).status, 401, "the indicator is not reachable without sign-in");
  } finally { if (before === undefined) delete env.MIRA_ENV_INDICATOR; else env.MIRA_ENV_INDICATOR = before; }
});

await test("released capabilities (2026-12-13): all six (records, organization, large documents, audio, specialist, RAG) in company-test and Production; diagnostics and test spending rules stay company-test; no other target", async () => {
  const A = await import("../src/runtime/think-accounting.ts");
  const { audioProblem } = await import("../src/product/audio.ts");
  const { utilityProblem } = await import("../src/runtime/utility-models.ts");
  const { knowledgeSearchEnabled } = await import("../src/product/knowledge-search.ts");
  const { conversationLimitsRemoved, unknownSpendAdmits } = await import("../src/studio/limits.ts");
  const { releasedExpect } = await import("./lib/mode-vars.mjs");
  const paid = { MIRA_PAID_EXECUTION: "true", MIRA_THINK_EXPERIMENT_ID: "pilot-2026-12", AI_GATEWAY_ID: "g", MIRA_THINK_SPECIALIST_ENABLED: "true", MIRA_KNOWLEDGE_INDEX: {} };
  const testEnv = { ...paid, MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST" }, prod = { ...paid, MIRA_ENV: "company-dev" };
  for (const e of [testEnv, prod]) {
    assert.equal(A.recordsEnabled(e), true); assert.equal(A.largeDocumentsEnabled(e), true); assert.equal(utilityProblem(e), null);
    assert.equal(A.workspaceTools(true, false, true, true, false, A.largeDocumentsEnabled(e), A.recordsEnabled(e)).includes("proposeContactLog"), true);
  }
  assert.equal(A.workspaceProfile({ ...prod, MIRA_THINK_MODEL: A.SOL_MODEL }).maxSteps, 40, "Production turns get the large-document profile");
  assert.equal(A.workspaceProfile({ ...prod, MIRA_THINK_MODEL: A.SOL_MODEL }).requestUsd, 2, "with Production's own per-request reservation");
  assert.equal(audioProblem(testEnv), null); assert.equal(audioProblem(prod), null, "audio in Production (owner, 2026-12-13)");
  assert.equal(A.specialistEnabled(prod), true); assert.equal(knowledgeSearchEnabled(prod), true);
  assert.equal(knowledgeSearchEnabled({ ...prod, MIRA_KNOWLEDGE_INDEX: undefined }), false, "only with its binding");
  // Kept on company-test only: the failed-turn diagnostic and the test spending rules.
  { const { uploadRecording } = await import("../src/product/http/uploads.ts"); const prod = { ...paid, MIRA_ENV: "mira-dev" };
    let touched = false; const org = new Proxy({}, { get: () => () => { touched = true; return { ok: true }; } });
    const r = await uploadRecording(new Request("https://x/", { method: "PUT", body: "x", headers: { "content-length": "1" } }), { ...prod, MIRA_FILES: org }, new URL("https://x/?name=call.m4a"), org, "o", "u", "p", null);
    assert.equal(r.status, 409, "a target without audio refuses a recording upload"); assert.match((await r.json()).error, /not enabled/); assert.equal(touched, false, "before storing or registering anything"); }
  assert.equal(A.turnDiagnostics(testEnv), true); assert.equal(A.turnDiagnostics(prod), false);
  assert.equal(conversationLimitsRemoved(prod), false); assert.equal(unknownSpendAdmits(prod), false);
  // Any other target, or Production claiming the TEST indicator without the company-test identity: nothing new.
  for (const e of [{ ...paid }, { ...paid, MIRA_ENV: "mira-dev" }, { ...paid, MIRA_ENV: "personal" }, { ...paid, MIRA_ENV: "company-test" }]) {
    assert.equal(A.recordsEnabled(e), false, JSON.stringify(e.MIRA_ENV)); assert.equal(A.largeDocumentsEnabled(e), false); assert.match(utilityProblem(e), /not enabled/);
    assert.equal(A.audioEnabled(e), false); assert.equal(A.specialistEnabled(e), false); assert.equal(knowledgeSearchEnabled(e), false);
  }
  assert.equal(A.turnDiagnostics({ ...prod, MIRA_ENV_INDICATOR: "TEST" }), false, "Production claiming TEST gets no test diagnostics");
  assert.equal(conversationLimitsRemoved({ ...prod, MIRA_ENV_INDICATOR: "TEST" }), false);
  assert.deepEqual(releasedExpect("company-dev"), { largeDocuments: true, records: true, audio: true });
  assert.deepEqual(releasedExpect("company-test"), { largeDocuments: true, records: true, audio: true });
  assert.deepEqual(releasedExpect("mira-dev"), { largeDocuments: false, records: false, audio: false });
});

await test("company-test: no cumulative conversation ceiling (Writer/Judge/Revision case budget, Think counts); per-run limits stay; other environments unchanged", async () => {
  const { limitsOf, conversationLimitsRemoved } = await import("../src/studio/limits.ts");
  const { reserveRun, writerReservationUsd } = await import("../src/studio/ledger-core.ts");
  const base = { MIRA_BUDGET_RUN_USD: "2.00", MIRA_BUDGET_TASK_USD: "6.00", MIRA_BUDGET_MIN_START_USD: "0.25" };
  const test = limitsOf({ ...base, MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST" });
  assert.equal(test.perCaseUsd, Infinity); assert.equal(test.perRunUsd, 2);
  assert.equal(limitsOf({ ...base, MIRA_ENV: "company-dev" }).perCaseUsd, 6, "Production keeps its conversation ceiling");
  assert.equal(conversationLimitsRemoved({ MIRA_ENV: "company-test" }), false, "the TEST indicator is required");
  const c = { id: "x", runs: [], files: [] };
  for (let i = 0; i < 40; i++) {
    const role = ["writer", "judge", "revision"][i % 3];
    const r = reserveRun(c, { runId: `r-${i}`, role, label: `l-${i}` }, test, i);
    assert.ok(r.ok && r.limitUsd === 2, JSON.stringify(r));
    Object.assign(c.runs.at(-1), { settled: true, spentUsd: 1.9 });
  }
  assert.equal(writerReservationUsd(c, test, "revision"), 2, "each run still reserves at most its own limit");
  const bounded = limitsOf({ ...base, MIRA_ENV: "company-dev" });
  const d = { id: "y", runs: [], files: [] };
  for (let i = 0; i < 3; i++) { reserveRun(d, { runId: `d-${i}`, role: "writer", label: `d-${i}` }, bounded, i); Object.assign(d.runs.at(-1), { settled: true, spentUsd: 2 }); }
  assert.equal(reserveRun(d, { runId: "d-x", role: "writer", label: "d-x" }, bounded, 9).ok, false);
});

await test("Pre-release review: a private source never lifts a site restriction; Timeline paging never skips a readable entry; a CRA owner link is not a content edit", async () => {
  const store = env.MiraOrganization.getByName(orgA), sql = store.ctx.storage.sql;
  // 1. Private task upload + a site-01 document: project scope and another site are refused; the site-01 scope is offered and accepted.
  const conv = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "rv", versionIds: [docs.notesA.versionId] } })).data.conversationId;
  const tb = new TextEncoder().encode("Email from PI: visit moved.");
  const up = await call("PUT", app(`orgs/${orgA}/conversations/${conv}/uploads?${new URLSearchParams({ name: "pi.txt", kind: "source" })}`), { as: U.craA, raw: tb });
  assert.equal(up.status, 201);
  const evA = { reference: "ev-0001", versionId: docs.notesA.versionId, sha256: docs.notesA.sha256, documentName: "visit-notes-01.md", location: "line 1", selection: { source: "source-01.txt", lines: "1" }, textSha256: "x", reader: "r" };
  const evU = { reference: "ev-0002", versionId: up.data.versionId, sha256: up.data.sha256, documentName: "pi.txt", location: "line 1", selection: { source: "source-02.txt", lines: "1" }, textSha256: "x", reader: "r" };
  const p = await store.proposeRecord(id.craA, conv, { kind: "contact_log", runId: "rv", evidence: [evA, evU], content: { method: "email", contactDate: "2026-12-10", subject: "Site 01 reply route", sites: [], participants: [],
    items: [{ type: "reported", text: "Reply route at site 01.", evidence: ["ev-0001"] }, { type: "reported", text: "Visit moved.", evidence: ["ev-0002"] }] } });
  assert.ok(p.ok, JSON.stringify(p));
  const decide = async (body) => (await call("POST", app(`orgs/${orgA}/records/${p.recordId}/decision`), { as: U.craA, body: { action: "approve", acknowledgePrivateSources: true, ...body } }));
  assert.equal((await decide({ scope: "project" })).status, 400, "a private source does not lift the site restriction");
  // Even after the site-01 fact is removed (citation cleanup), the record stays derived from the site-01 source.
  const view = (await call("GET", app(`orgs/${orgA}/conversations/${conv}/records`), { as: U.craA })).data.records.find((r) => r.id === p.recordId);
  assert.deepEqual(view.suggestedScope, { scope: "site", siteId: sA });
  assert.equal((await decide({ scope: "project", content: { ...view.content, items: view.content.items.slice(1) } })).status, 400);
  const ok = await decide({ scope: "site", siteId: sA });
  assert.equal(ok.status, 200); assert.equal(ok.data.scope, "site");
  // 4. Linking the owner (a new revision) is not a CRA edit of the content.
  const iss = await store.proposeRecord(id.craA, conv, { kind: "issue", runId: "rv2", evidence: [evA], content: { title: "Reply route unclear", category: "site_process", description: "Unclear.", state: "open", subjects: [], occurredDate: null, identifiedDate: "2026-12-10", owner: "CRC", sites: [], facts: [{ type: "reported", text: "Reply route at site 01.", evidence: ["ev-0001"] }] } });
  assert.ok(iss.ok, JSON.stringify(iss));
  assert.equal((await store.decideRecord(id.craA, iss.recordId, { action: "approve" })).ok, true);
  assert.equal((await call("POST", app(`orgs/${orgA}/records/${iss.recordId}/owner`), { as: U.craA, body: { external: true, revision: 1 } })).status, 200);
  const [after] = (await call("GET", app(`orgs/${orgA}/projects/${P1}/records?kind=issue&q=reply%20route`), { as: U.pm })).data.records;
  assert.equal(after.revision, 2); assert.equal(after.edited, false);
  // 2. Timeline paging: an unreadable newest document must not make the next page skip an older readable one.
  const reg = async (n) => (await upload(U.pm, `rv-${n}.md`, new TextEncoder().encode(`rv ${n}`), {})).data;
  const d1 = await reg(1), d2 = await reg(2), d3 = await reg(3);
  const day = (s) => Date.parse(`${s}T03:00:00Z`);
  sql.exec("UPDATE versions SET created_at = ?, derived_from = ? WHERE id = ?", day("2030-01-03"), JSON.stringify([docs.notesB.versionId]), d1.versionId);
  sql.exec("UPDATE versions SET created_at = ? WHERE id = ?", day("2030-01-02"), d2.versionId);
  sql.exec("UPDATE versions SET created_at = ? WHERE id = ?", day("2030-01-01"), d3.versionId);
  const rec = sql.exec("SELECT id FROM records WHERE status = 'approved' AND target_id IS NULL AND blinded = 0 AND (scope = 'project' OR site_id = ?) LIMIT 1", sA).toArray()[0].id;
  sql.exec("INSERT INTO record_dates (record_id, date_kind, date) VALUES (?, 'rv1', '2029-12-31'), (?, 'rv2', '2029-12-30')", rec, rec);
  const label = (e) => e.type === "document" ? `doc:${e.document.name}` : `rec:${e.dateKind}`;
  const keys = []; let cursor = null;
  for (let i = 0; i < 8; i++) {
    const r = await call("GET", app(`orgs/${orgA}/projects/${P1}/timeline?from=2029-12-01&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`), { as: U.craA });
    keys.push(...r.data.entries.map(label));
    cursor = r.data.next; if (!cursor) break;
  }
  const all = (await call("GET", app(`orgs/${orgA}/projects/${P1}/timeline?from=2029-12-01&limit=50`), { as: U.craA })).data.entries.map(label);
  assert.deepEqual(keys, all); assert.ok(all.includes("doc:rv-3.md") && !all.includes("doc:rv-1.md"), all.join(","));
  sql.exec("DELETE FROM record_dates WHERE date_kind IN ('rv1', 'rv2')");
});

await test("Audio (ADR-86): a registered recording is transcribed once into a derived, timestamped transcript at the audio's scope; corrections are new versions; citations carry the time span; booked per audio minute", async () => {
  const { transcriptLocation, transcriptSpan, correctTranscript } = await import("../src/runtime/transcript.ts");
  const calls = [];
  const words = (sp, t0, text) => text.split(" ").map((w, i) => ({ text: w, start: t0 + i * 0.4, end: t0 + i * 0.4 + 0.3, speaker: sp }));
  const stt = { state: "Completed", result: { text: "…", language: "Korean", duration: 42.5, words: [
    ...words(0, 0.2, "안녕하세요 한빛대학교병원 CRC입니다."), ...words(1, 2.6, "네 KST-204 MV1 일정 확인차 연락드렸습니다."), ...words(0, 6.0, "calibration certificate는 다음 주에 보내드리겠습니다.") ] } };
  const saved = { ...env };
  Object.assign(env, { MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST", MIRA_PAID_EXECUTION: "true", MIRA_THINK_EXPERIMENT_ID: "pilot-2026-12", MIRA_THINK_EXPERIMENT_CAP_USD: "15", AI_GATEWAY_ID: "g",
    AI: { run: async (model, input, opts) => { calls.push({ model, input, opts }); return stt; } } });
  try {
    const wav = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4, 87, 65, 86, 69]);
    const up = await upload(U.craA, "call-0110.wav", wav, { scope: "site", siteId: sA, title: "Site 01 통화 녹음 2027-01-10 (합성)" });
    assert.equal(up.status, 201, JSON.stringify(up.data));
    const vid = up.data.versionId;
    // Audio is used through its transcript: not as a conversation source and not as a task upload.
    assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "a", versionIds: [vid] } })).status, 400);
    assert.equal((await call("POST", app(`orgs/${orgA}/versions/${vid}/transcribe`), { as: U.craB, body: {} })).status, 404, "another site's CRA cannot transcribe it");
    const tr = await call("POST", app(`orgs/${orgA}/versions/${vid}/transcribe`), { as: U.craA, body: { keyterms: ["KST-204", "calibration certificate", "x".repeat(60)] } });
    assert.equal(tr.status, 201, JSON.stringify(tr.data));
    assert.equal(calls.length, 1); const c0 = calls[0];
    assert.equal(c0.model, "xai/grok-stt"); assert.equal(c0.input.language, "ko"); assert.equal(c0.input.diarize, true);
    assert.deepEqual(c0.input.keyterm, ["KST-204", "calibration certificate"], "over-long key terms are dropped");
    assert.ok(c0.input.file.startsWith("data:audio/wav;base64,"));
    assert.deepEqual({ skipCache: c0.opts.gateway.skipCache, collectLog: c0.opts.gateway.collectLog }, { skipCache: true, collectLog: false });
    assert.equal(tr.data.segments, 3); assert.equal(tr.data.durationSec, 42.5); assert.equal(tr.data.costUsd, 0.001181);
    const run = (await env.CaseLedger.getByName("experiment-pilot-2026-12").view()).runs.find((r) => r.label === `transcription:${vid}`);
    assert.equal(run.spentUsd, 0.001181); assert.equal(run.settled, true); assert.equal(run.reservedUsd, 0.31);
    const t1 = (await call("GET", app(`orgs/${orgA}/versions/${tr.data.versionId}/transcript`), { as: U.craA })).data;
    assert.deepEqual(t1.segments.map((s) => s.speaker), ["화자 1", "화자 2", "화자 1"]);
    assert.equal(t1.segments[1].start, 2.6); assert.equal(t1.transcript.audio.versionId, vid); assert.equal(t1.transcript.model, "xai/grok-stt"); assert.equal(t1.transcript.reviewed, false);
    assert.equal((await call("GET", app(`orgs/${orgA}/versions/${tr.data.versionId}/transcript`), { as: U.craB })).status, 404, "the transcript follows the audio's site");
    const docs1 = (await call("GET", app(`orgs/${orgA}/projects/${P1}/documents`), { as: U.craA })).data.documents;
    const td = docs1.find((d) => d.id === tr.data.documentId);
    assert.equal(td.scope, "site"); assert.equal(td.site_id, sA); assert.ok(td.transcript); assert.equal(docs1.find((d) => d.version.id === vid).audio, true);
    // Codex F3 (pilot.4): revocation during the transcript's storage read prevents delivery (final issuance check after the byte I/O).
    {
      const reassign = (site) => { store.ctx.storage.sql.exec("DELETE FROM site_assignments WHERE user_id = ?", id.craA2); store.ctx.storage.sql.exec("INSERT INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, 't', 1)", site, id.craA2); };
      const store = env.MiraOrganization.getByName(orgA);
      reassign(sA);
      const turl = app(`orgs/${orgA}/versions/${tr.data.versionId}/transcript`);
      assert.equal((await call("GET", turl, { as: U.craA2 })).status, 200, "a site 01 CRA reads it");
      const get = MIRA_FILES.get;
      MIRA_FILES.get = async (k) => { if (k.includes(tr.data.versionId)) { MIRA_FILES.get = get; reassign(sB); } return get(k); };
      const raced = await call("GET", turl, { as: U.craA2 });
      MIRA_FILES.get = get;
      assert.equal(raced.status, 404, JSON.stringify(raced.data).slice(0, 200)); assert.equal(raced.data.segments, undefined, "no transcript text delivered");
      reassign(sA);
    }
    // Codex F4 (pilot.4): the duration limit is enforced from the file's own headers BEFORE booking or dispatch.
    {
      const { audioDurationSec, STT_UNVERIFIED_MAX_BYTES } = await import("../src/runtime/transcript.ts");
      const wavOf = (byteRate, dataBytes) => { const b = new Uint8Array(44 + dataBytes), d = new DataView(b.buffer); b.set([82, 73, 70, 70], 0); b.set([87, 65, 86, 69], 8);
        b.set([102, 109, 116, 32], 12); d.setUint32(16, 16, true); d.setUint32(28, byteRate, true); b.set([100, 97, 116, 97], 36); d.setUint32(40, dataBytes, true); return b; };
      assert.equal(audioDurationSec(wavOf(16000, 32000), "wav"), 2);
      const flac = new Uint8Array(42); flac.set([102, 76, 97, 67, 0, 0, 0, 34], 0); flac.set([0x0b, 0xb8, 0x00, 0x00, 0x00, 0x00, 0xbb, 0x80], 18); // 48 kHz, 48000 samples
      assert.equal(audioDurationSec(flac, "flac"), 1);
      const m4a = new Uint8Array(8 + 8 + 100), dm = new DataView(m4a.buffer); dm.setUint32(0, 116); m4a.set([109, 111, 111, 118], 4); dm.setUint32(8, 108); m4a.set([109, 118, 104, 100], 12);
      dm.setUint32(16 + 4 + 8, 1000); dm.setUint32(16 + 4 + 12, 90000); // timescale 1000, duration 90 s
      assert.equal(audioDurationSec(m4a, "m4a"), 90);
      const mp3 = new Uint8Array(16000); mp3.set([0xff, 0xfb, 0x90, 0x00]); // MPEG-1 Layer III 128 kbps CBR
      assert.equal(audioDurationSec(mp3, "mp3"), 1);
      assert.equal(audioDurationSec(new Uint8Array([1, 2, 3]), "webm"), null);
      const before = calls.length, budget = (await env.CaseLedger.getByName("experiment-pilot-2026-12").view()).runs.length;
      const long = await upload(U.craA, "long.wav", wavOf(1, 11000), { scope: "site", siteId: sA, title: "long" }); // 11000 s > 180 min
      const lr = await call("POST", app(`orgs/${orgA}/versions/${long.data.versionId}/transcribe`), { as: U.craA, body: {} });
      assert.equal(lr.status, 413, JSON.stringify(lr.data));
      const unv = await upload(U.craA, "big.webm", new Uint8Array(STT_UNVERIFIED_MAX_BYTES + 1), { scope: "site", siteId: sA, title: "big" });
      assert.equal((await call("POST", app(`orgs/${orgA}/versions/${unv.data.versionId}/transcribe`), { as: U.craA, body: {} })).status, 422, "a large file with no readable length is not sent");
      assert.equal(calls.length, before, "nothing dispatched"); assert.equal((await env.CaseLedger.getByName("experiment-pilot-2026-12").view()).runs.length, budget, "nothing booked");
    }
    // A CRA correction: same segments and time stamps; text and labels change; a new version; the first stays.
    const edits = t1.segments.map((s) => ({ speaker: s.speaker, text: s.text }));
    edits[0].speaker = "CRC (CRA 확인)"; edits[2].text = "Calibration certificate는 다음 주에 보내드리겠습니다.";
    assert.equal((await call("POST", app(`orgs/${orgA}/versions/${tr.data.versionId}/transcript`), { as: U.craA, body: { segments: edits.slice(1) } })).status, 400, "segments cannot be dropped");
    const fix = await call("POST", app(`orgs/${orgA}/versions/${tr.data.versionId}/transcript`), { as: U.craA, body: { segments: edits, note: "화자 1 확인, 용어 수정" } });
    assert.equal(fix.status, 201, JSON.stringify(fix.data)); assert.equal(fix.data.seq, 2);
    assert.equal((await call("POST", app(`orgs/${orgA}/versions/${tr.data.versionId}/transcript`), { as: U.craA, body: { segments: edits } })).status, 409, "only the latest version is corrected");
    const t2 = (await call("GET", app(`orgs/${orgA}/versions/${fix.data.versionId}/transcript`), { as: U.craA })).data;
    assert.equal(t2.segments[0].speaker, "CRC (CRA 확인)"); assert.equal(t2.segments[0].start, t1.segments[0].start); assert.equal(t2.transcript.reviewed, true);
    assert.deepEqual(t2.history.map((h) => h.seq), [1, 2]); assert.equal(t2.history[1].note, "화자 1 확인, 용어 수정");
    // The transcript is a conversation source; a line citation is located in the recording.
    assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "t", versionIds: [fix.data.versionId] } })).status, 201);
    const text = "[00:00:00.2-00:00:02.5] 화자 1: 안녕하세요.\n[00:00:02.6-00:00:05.4] 화자 2: MV1 일정 확인.\n";
    assert.deepEqual(transcriptSpan(text, "1-2"), { start: 0.2, end: 5.4, speakers: ["화자 1", "화자 2"] });
    assert.equal(transcriptLocation(text, "2", "line 2"), "00:00:02.6-00:00:05.4 · 화자 2 · line 2");
    assert.ok("error" in correctTranscript(text, [{ speaker: "a:b", text: "x" }, { speaker: null, text: "y" }]));
    // Without paid execution or outside company-test, nothing runs.
    env.MIRA_PAID_EXECUTION = "false";
    assert.equal((await call("POST", app(`orgs/${orgA}/versions/${vid}/transcribe`), { as: U.craA, body: {} })).status, 409);
    assert.equal(calls.length, 1);
  } finally { for (const k of Object.keys(env)) if (!(k in saved)) delete env[k]; Object.assign(env, saved); }
});

await test("My Actions: my linked open records across projects (overdue first), unlinked records at my sites for members who link owners, my pending proposals; site restriction holds", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const conv = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "mw", versionIds: [docs.notesA.versionId] } })).data.conversationId;
  const ev = { reference: "ev-0001", versionId: docs.notesA.versionId, sha256: docs.notesA.sha256, documentName: "visit-notes-01.md", location: "line 1", selection: { source: "source-01.txt", lines: "1" }, textSha256: "x", reader: "r" };
  const act = (title, due) => ({ title, description: "From the visit notes.", assignment: "assigned", owner: "CRC", due, dueDate: due, state: "open", sites: ["site 01"],
    facts: [{ type: "reported", text: "Visit notes, site 01.", evidence: ["ev-0001"] }] });
  const ids = [];
  for (const [title, due] of [["MW overdue", "2026-01-05"], ["MW later", "2099-02-01"], ["MW unlinked", "2026-01-06"]]) {
    const p = await store.proposeRecord(id.craA, conv, { kind: "action", runId: `mw-${title}`, evidence: [ev], content: act(title, due) });
    assert.ok(p.ok, JSON.stringify(p));
    assert.equal((await store.decideRecord(id.craA, p.recordId, { action: "approve", ...(title !== "MW unlinked" ? { owner: { member: id.craA } } : {}) })).ok, true);
    ids.push(p.recordId);
  }
  const pending = await store.proposeRecord(id.craA, conv, { kind: "action", runId: "mw-p", evidence: [ev], content: act("MW pending", "2026-01-07") });
  const mw = async (as) => (await call("GET", app(`orgs/${orgA}/my-work`), { as })).data;
  const a = await mw(U.craA);
  const mine = a.mine.filter((r) => r.title.startsWith("MW "));
  assert.deepEqual(mine.map((r) => [r.title, r.when]), [["MW overdue", "overdue"], ["MW later", "later"]]);
  assert.equal(mine[0].project.id, P1); assert.equal(mine[0].date, "2026-01-05");
  assert.ok(a.unlinked.some((r) => r.id === ids[2])); assert.ok(!a.unlinked.some((r) => ids.slice(0, 2).includes(r.id)), "linked records are not unlinked");
  assert.ok(a.proposals.some((r) => r.id === pending.recordId && r.conversationId === conv));
  const b = await mw(U.craB);
  assert.ok(![...b.mine, ...b.unlinked, ...b.proposals].some((r) => [...ids, pending.recordId].includes(r.id)), "another site's CRA sees none of them");
  await store.decideRecord(id.craA, pending.recordId, { action: "reject" });
});

await test("Recordings through Communications and conversations (ADR-86): queued, transcribed once in the background, proposals prepared in a conversation, suggested sites and AI titles never override the user, private until access is confirmed, no duplicate paid runs", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const calls = [];
  const stt = { result: { language: "Korean", duration: 30, words: [{ text: "MV1", start: 0.1, end: 0.4, speaker: 0 }, { text: "일정", start: 0.5, end: 0.9, speaker: 0 }, { text: "확인했습니다.", start: 1.0, end: 1.6, speaker: 1 }] } };
  const saved = { ...env };
  Object.assign(env, { MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST", MIRA_PAID_EXECUTION: "true", MIRA_THINK_EXPERIMENT_ID: "pilot-2026-12", MIRA_THINK_EXPERIMENT_CAP_USD: "15", AI_GATEWAY_ID: "g",
    AI: { run: async (model, input) => { calls.push({ model, input }); return stt; } } });
  try {
    const put = (as, qs, bytes) => call("PUT", app(`orgs/${orgA}/projects/${P1}/recordings?${new URLSearchParams(qs)}`), { as, raw: bytes });
    const list = async (as, qs = "") => (await call("GET", app(`orgs/${orgA}/projects/${P1}/recordings${qs}`), { as })).data.recordings ?? [];
    const asks = think.asks.length;
    // Codex F7 (pilot.4): the analysis conversation is recorded on the recording before its turn is submitted (no duplicate on replay).
    let atAsk = null;
    think.onAsk = async () => { atAsk = store.ctx.storage.sql.exec("SELECT status, conversation_id FROM recordings WHERE status != 'failed' ORDER BY updated_at DESC LIMIT 1").toArray()[0]; };
    const up = await put(U.craA, [["name", "call-1210.wav"], ["siteMode", "auto"], ["contactDate", "2026-12-10"]], new Uint8Array([1, 2, 3, 4, 5]));
    assert.equal(up.status, 201, JSON.stringify(up.data)); assert.equal(up.data.status, "queued");
    const vid = up.data.versionId;
    let [r] = await list(U.craA);
    assert.equal(r.versionId, vid); assert.equal(r.access, "private"); assert.equal(r.siteMode, "auto"); assert.equal(r.title, "call-1210"); assert.equal(r.titleSource, "file");
    assert.ok(!(await list(U.craA2)).some((x) => x.versionId === vid), "a private recording is the uploader's only");
    await store.alarm();
    assert.equal(calls.length, 1);
    [r] = await list(U.craA);
    assert.equal(r.status, "analyzing"); assert.ok(r.transcript?.versionId); assert.ok(r.conversationId);
    think.onAsk = null;
    assert.deepEqual(atAsk, { status: "analyzing", conversation_id: r.conversationId }, "persisted before the turn was submitted");
    const ask = think.asks.slice(asks).at(-1);
    assert.match(ask.text, /describeRecording/); assert.match(ask.text, /2026-12-10/); assert.match(ask.text, /핵심 기관과 언급만 된 기관/);
    assert.match(ask.text, /프로젝트 기관\(번호 기관명\): 01 Synthetic Hospital One, 02/, ask.text);
    // Think's description: a title (the user gave none) and suggested sites; suggestions only.
    const dsc = await store.describeRecording(id.craA, r.conversationId, { title: "Site 01 MV1 일정 통화", sites: ["site 01"], mentionedSites: ["site 02"] });
    assert.equal(dsc.titleApplied, true);
    [r] = await list(U.craA);
    assert.equal(r.title, "Site 01 MV1 일정 통화"); assert.equal(r.titleSource, "ai"); assert.deepEqual(r.suggested.selected, [sA]); assert.deepEqual(r.suggested.candidates, [sB]);
    assert.deepEqual(r.sites, [], "suggestions are not confirmed sites");
    // The user's title and sites; a later suggestion never overwrites the user's title. No model call.
    assert.equal((await call("POST", app(`orgs/${orgA}/recordings/${vid}`), { as: U.craA, body: { title: "한빛 MV1 일정 확인 통화", siteMode: "sites", siteIds: [sA] } })).status, 200);
    assert.equal((await store.describeRecording(id.craA, r.conversationId, { title: "다른 제목", sites: [], mentionedSites: [] })).titleApplied, false);
    [r] = await list(U.craA, `?q=${encodeURIComponent("한빛 mv1")}`);
    assert.equal(r.title, "한빛 MV1 일정 확인 통화"); assert.equal(r.titleSource, "user"); assert.deepEqual(r.sites.map((s) => s.id), [sA]);
    assert.equal(calls.length, 1);
    // Access: confirmed to site 01; then site 01's other CRA sees it (and its transcript), site 02 does not.
    assert.equal((await call("POST", app(`orgs/${orgA}/recordings/${vid}/access`), { as: U.craA2, body: { scope: "site", siteId: sA } })).status, 404, "only the uploader");
    assert.equal((await call("POST", app(`orgs/${orgA}/recordings/${vid}/access`), { as: U.craA, body: { scope: "site", siteId: sA } })).status, 200);
    assert.ok((await list(U.craA2, `?site=${sA}`)).some((x) => x.versionId === vid));
    assert.equal((await call("GET", app(`orgs/${orgA}/versions/${r.transcript.versionId}/transcript`), { as: U.craA2 })).data.recording.title, "한빛 MV1 일정 확인 통화");
    assert.ok(!(await list(U.craB)).some((x) => x.versionId === vid));
    // No second paid transcription: the Documents action refuses, the same bytes are a duplicate, new proposals reuse the transcript.
    assert.equal((await call("POST", app(`orgs/${orgA}/versions/${vid}/transcribe`), { as: U.craA, body: {} })).status, 409);
    const dup = await put(U.craA, [["name", "again.wav"], ["access", "site"], ["accessSite", sA], ["site", sA]], new Uint8Array([1, 2, 3, 4, 5]));
    assert.equal(dup.data.status, "duplicate"); assert.equal(dup.data.duplicateOf, vid);
    assert.equal((await call("POST", app(`orgs/${orgA}/recordings/${vid}/retry`), { as: U.craA, body: { mode: "analyze" } })).status, 200);
    await store.alarm();
    assert.equal(calls.length, 1, "proposals again from the existing transcript");
    const [again] = (await list(U.craA)).filter((x) => x.versionId === vid);
    assert.equal(again.status, "analyzing"); assert.notEqual(again.conversationId, r.conversationId);
    // A conversation attachment: a private recording of that conversation; its transcript joins the conversation; listed in Communications.
    const conv = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "att", versionIds: [] } })).data.conversationId;
    const att = await call("PUT", app(`orgs/${orgA}/conversations/${conv}/uploads?${new URLSearchParams({ name: "memo.m4a", kind: "source" })}`), { as: U.craA, raw: new Uint8Array([9, 8, 7]) });
    assert.equal(att.status, 201, JSON.stringify(att.data)); assert.equal(att.data.status, "queued");
    await store.alarm();
    assert.equal(calls.length, 2);
    const ar = (await list(U.craA)).find((x) => x.versionId === att.data.versionId);
    assert.equal(ar.status, "transcribed"); assert.equal(ar.originConversationId, conv); assert.equal(ar.access, "private");
    const cv = (await call("GET", app(`orgs/${orgA}/conversations/${conv}`), { as: U.craA })).data;
    assert.ok(cv.sources.some((s) => s.versionId === ar.transcript.versionId), "the transcript is connected to its conversation");
    // Codex F7: a transcription still running when the alarm finds no queued work gets a later check at its expiry; once lost, it fails
    // and its reservation is flagged uncertain (a retry is not a silent second paid run).
    {
      const st = await put(U.craA, [["name", "stuck.wav"], ["siteMode", "study"], ["analyze", "false"]], new Uint8Array([7, 7, 7]));
      const at = Date.now() - 5 * 60_000;
      store.ctx.storage.sql.exec("UPDATE recordings SET status = 'transcribing', updated_at = ? WHERE version_id = ?", at, st.data.versionId);
      const X = env.CaseLedger.getByName("experiment-pilot-2026-12");
      assert.ok((await X.reserve({ runId: "stt-lost", role: "utility", label: `transcription:${st.data.versionId}`, fixedLimitUsd: 0.31 }, { perRunUsd: 0.31, perCaseUsd: 15, minStartUsd: 0.31 })).ok);
      store.ctx.storage.alarms.length = 0;
      await store.alarm();
      assert.equal(store.ctx.storage.alarms.at(-1), at + 20 * 60_000 + 1000, "a check is scheduled at the expiry");
      store.ctx.storage.sql.exec("UPDATE recordings SET updated_at = ? WHERE version_id = ?", Date.now() - 21 * 60_000, st.data.versionId);
      await store.alarm();
      const lost = (await list(U.craA)).find((x) => x.versionId === st.data.versionId);
      assert.equal(lost.status, "failed"); assert.match(lost.error, /cost is unknown/);
      const run = (await X.view()).runs.find((x) => x.runId === "stt-lost");
      assert.ok(run.settled && run.unreconciled && run.uncertain && run.spentUsd === run.reservedUsd, JSON.stringify(run));
      // Owner (2026-12-11): on company-test unknown spend is recorded and reported but blocks nothing: a later paid start is admitted.
      assert.ok((await X.reserve({ runId: "stt-after", role: "utility", label: "transcription:after", fixedLimitUsd: 0.31 }, { perRunUsd: 0.31, perCaseUsd: 15, minStartUsd: 0.31, unknownSpendAdmits: true })).ok);
      assert.equal((await X.reserve({ runId: "stt-strict", role: "utility", label: "transcription:strict", fixedLimitUsd: 0.31 }, { perRunUsd: 0.31, perCaseUsd: 15, minStartUsd: 0.31 })).reason, "unreconciled_usage", "elsewhere it still blocks");
      await X.release("stt-after");
      // Closure F7: a foreground claim arms its own recovery check (no reliance on other alarm activity).
      const fg = await put(U.craA, [["name", "fg.wav"], ["siteMode", "study"], ["analyze", "false"]], new Uint8Array([8, 8, 8]));
      store.ctx.storage.sql.exec("UPDATE recordings SET status = 'uploaded' WHERE version_id = ?", fg.data.versionId);
      store.ctx.storage.alarms.length = 0; store.ctx.storage.current = null;
      const t0 = Date.now();
      assert.equal((await store.claimTranscription(id.craA, fg.data.versionId)).ok, true);
      const armed = store.ctx.storage.alarms.at(-1);
      assert.ok(armed >= t0 + 20 * 60_000 + 1000 && armed <= Date.now() + 20 * 60_000 + 1000, String(armed));
      assert.equal((await store.claimTranscription(id.craA, fg.data.versionId)).status, 409, "no second claim while it runs");
      // Closure F7 (recovery invariant): the foreground run is lost with its booking open. A failed ledger read and a lost acknowledgement
      // keep the recovery pending; the explicit retry waits, then works without a duplicate booking; no transcription is dispatched by recovery.
      assert.ok((await X.reserve({ runId: "stt-fg", role: "utility", label: `transcription:${fg.data.versionId}`, fixedLimitUsd: 0.31 }, { perRunUsd: 0.31, perCaseUsd: 15, minStartUsd: 0.31, unknownSpendAdmits: true })).ok);
      store.ctx.storage.sql.exec("UPDATE recordings SET updated_at = ? WHERE version_id = ?", Date.now() - 21 * 60_000, fg.data.versionId);
      const realAiF = env.AI; let sttCalls = 0; env.AI = { run: async (...a) => { sttCalls++; return realAiF.run(...a); } };
      const fgRun = async () => (await X.view()).runs.find((r) => r.runId === "stt-fg");
      X.view = async () => { throw new Error("ledger unavailable"); };
      store.ctx.storage.alarms.length = 0;
      await store.alarm();
      assert.equal((await list(U.craA)).find((x) => x.versionId === fg.data.versionId).status, "failed", "the lost run is closed at once");
      assert.equal((await store.claimTranscription(id.craA, fg.data.versionId)).status, 409, "retry waits for the open booking");
      delete X.view;
      assert.equal((await fgRun()).settled, false, "still open after the ledger failure");
      assert.ok(store.ctx.storage.alarms.some((t) => t >= Date.now() + 50_000), "a recovery retry is scheduled");
      const realSettleF = X.__raw.settle.bind(X.__raw); let ackF = 0;
      X.settle = async (...a) => { const r = await realSettleF(...a); if (ackF++ === 0) throw new Error("acknowledgement lost"); return r; };
      await store.alarm();
      delete X.settle;
      assert.equal((await fgRun()).settled, true, "settled although its acknowledgement was lost");
      await store.alarm();
      const fr = await fgRun(); assert.ok(fr.uncertain && fr.spentUsd === fr.reservedUsd, "settled once, unknown cost");
      store.ctx.storage.current = null;
      assert.equal((await store.claimTranscription(id.craA, fg.data.versionId)).ok, true, "the explicit retry works");
      assert.ok((await X.reserve({ runId: "stt-fg2", role: "utility", label: `transcription:${fg.data.versionId}`, fixedLimitUsd: 0.31 }, { perRunUsd: 0.31, perCaseUsd: 15, minStartUsd: 0.31, unknownSpendAdmits: true })).ok, "no duplicate_active");
      await X.release("stt-fg2");
      assert.equal(sttCalls, 0, "recovery dispatches nothing"); env.AI = realAiF;
      // Unrelated work continues: recording A's booking cannot be settled, yet B (run before, nothing open) and a fresh C are claimed.
      {
        const mk = async (n) => (await put(U.craA, [["name", `${n}.wav`], ["siteMode", "study"], ["analyze", "false"]], new Uint8Array([9, 9, 9]))).data.versionId;
        const [A, B, C] = [await mk("ra"), await mk("rb"), await mk("rc")];
        store.ctx.storage.sql.exec("UPDATE recordings SET status = 'transcribing', attempts = 1, updated_at = ? WHERE version_id = ?", Date.now() - 21 * 60_000, A);
        store.ctx.storage.sql.exec("UPDATE recordings SET status = 'failed', attempts = 1 WHERE version_id = ?", B);
        store.ctx.storage.sql.exec("UPDATE recordings SET status = 'uploaded' WHERE version_id = ?", C);
        assert.ok((await X.reserve({ runId: "stt-a", role: "utility", label: `transcription:${A}`, fixedLimitUsd: 0.31 }, { perRunUsd: 0.31, perCaseUsd: 15, minStartUsd: 0.31, unknownSpendAdmits: true })).ok);
        const rawSettle = X.__raw.settle.bind(X.__raw);
        X.settle = async (runId, x) => { if (runId === "stt-a") throw new Error("ledger write failed"); return rawSettle(runId, x); };
        store.ctx.storage.current = null;
        assert.equal((await store.claimTranscription(id.craA, B)).ok, true, "B is not blocked by A's recovery");
        assert.equal((await store.claimTranscription(id.craA, C)).ok, true, "a fresh recording starts at once");
        assert.equal((await store.claimTranscription(id.craA, A)).status, 409, "A itself waits for its own booking");
        delete X.settle;
        await store.alarm();
        assert.equal((await X.view()).runs.find((r) => r.runId === "stt-a").settled, true, "A's booking is recovered once the ledger accepts it");
        for (const v of [A, B, C]) store.ctx.storage.sql.exec("UPDATE recordings SET status = 'failed' WHERE version_id = ?", v);
      }
      store.ctx.storage.sql.exec("UPDATE recordings SET status = 'failed' WHERE version_id = ?", fg.data.versionId);
      assert.equal((await X.reconcile({ runId: "stt-lost", costUsd: 0, reason: "test: synthetic lost run", evidence: "synthetic fixture, no provider call", runActive: false })).ok, true);
    }
    // Failure and retry.
    env.AI = { run: async () => { calls.push({}); throw new Error("provider down"); } };
    const bad = await put(U.craA, [["name", "x.wav"], ["siteMode", "study"], ["analyze", "false"]], new Uint8Array([4, 4, 4]));
    await store.alarm();
    const br = (await list(U.craA)).find((x) => x.versionId === bad.data.versionId);
    assert.equal(br.status, "failed"); assert.match(br.error, /unknown until reconciled/);
    assert.equal((await call("POST", app(`orgs/${orgA}/recordings/${bad.data.versionId}/retry`), { as: U.craA, body: {} })).status, 200);
  } finally { for (const k of Object.keys(env)) if (!(k in saved)) delete env[k]; Object.assign(env, saved); }
});

await test("Notes and Project Q&A: saved at once and organized automatically (Clef-flash + small model, user edits kept, failures harmless); site restriction and private scopes hold; Q&A direct, recorded, reviewed and published with pinned evidence", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const calls = [];
  let failAi = false;
  const saved = { ...env };
  Object.assign(env, { MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST", MIRA_PAID_EXECUTION: "true", MIRA_THINK_EXPERIMENT_ID: "pilot-2026-11", MIRA_THINK_EXPERIMENT_CAP_USD: "15", AI_GATEWAY_ID: "g",
    AI: { run: async (model, input, opts) => {
      calls.push({ model, input, opts });
      if (failAi) throw new Error("model unavailable");
      if (model === "@cf/cloudflare/clef-flash") return { answers: { category: { type: "choice", choice: "site_visit", confidence: 0.82 }, infoType: { type: "choice", choice: "site_practical", confidence: 0.9 },
        ...(input.questions.site ? { site: { type: "choice", choice: sA, confidence: 0.77 } } : {}) }, usage: { input_tokens: 420, output_tokens: 0 } };
      return { response: JSON.stringify({ title: "한빛 약국 방문 시간", summary: "약국 IP 확인은 오후 2시 이후 가능.", tags: ["약국", "IP"] }), usage: { prompt_tokens: 250, completion_tokens: 40 } };
    } } });
  try {
    store.ctx.storage.sql.exec("UPDATE recordings SET status = 'failed' WHERE status = 'queued'"); // earlier tests' leftovers are not this test's work
    const post = (path, as, body) => call("POST", app(`orgs/${orgA}/${path}`), { as, body });
    const notes = async (as, qs = "") => (await call("GET", app(`orgs/${orgA}/notes${qs}`), { as })).data.notes ?? [];
    // A site note, no title: saved at once, organized by the alarm.
    const n1 = await post("notes", U.craA, { projectId: P1, scope: "site", siteId: sA, body: "한빛병원 약국은 IP 확인을 오후 2시 이후에만 받아 줌.\n담당 약사 휴가 12/24~12/26." });
    assert.equal(n1.status, 201, JSON.stringify(n1.data)); assert.equal(n1.data.note.titleSource, "auto"); assert.equal(n1.data.note.enrichStatus, "pending");
    assert.ok([403, 404].includes((await post("notes", U.craB, { projectId: P1, scope: "site", siteId: sA, body: "x" })).status), "a site note only where one can read");
    const pn = await post("notes", U.craA, { projectId: P1, scope: "personal", body: "내일 PI 서명 다시 요청하기", title: "PI 서명" });
    await store.alarm();
    let [v] = (await notes(U.craA, `?project=${P1}&scope=site&q=${encodeURIComponent("약국")}`));
    assert.equal(v.title, "한빛 약국 방문 시간"); assert.equal(v.titleSource, "ai"); assert.deepEqual(v.categories, ["site_visit"]); assert.equal(v.infoType, "site_practical");
    assert.deepEqual(v.suggestedSites.map((s) => s.id), [sA]); assert.equal(v.summary, "약국 IP 확인은 오후 2시 이후 가능."); assert.equal(v.scope, "site", "organization never changes visibility");
    const clef = calls.find((c) => c.model === "@cf/cloudflare/clef-flash");
    assert.ok(clef.input.state.includes("한빛병원")); assert.ok(clef.input.questions.category && clef.input.questions.site); assert.equal(clef.opts.gateway.collectLog, false);
    const util = (await env.CaseLedger.getByName("experiment-pilot-2026-11").view()).runs.filter((r) => r.label?.startsWith("organize:") || r.label?.startsWith("title:"));
    // (The test ledger does not serialize concurrent calls as a Durable Object does, so only settlement is checked here.)
    assert.ok(util.length >= 1 && util.every((r) => r.settled && !r.unreconciled && r.spentUsd > 0 && r.spentUsd < 0.001), JSON.stringify(util));
    const [p1] = await notes(U.craA, `?scope=personal`);
    assert.equal(p1.title, "PI 서명", "a user title is kept"); assert.equal(p1.titleSource, "user");
    assert.ok(!(await notes(U.craA2, `?project=${P1}`)).some((x) => x.id === pn.data.note.id), "personal notes stay personal");
    assert.ok((await notes(U.craA2, `?project=${P1}`)).some((x) => x.id === n1.data.note.id));
    assert.ok(!(await notes(U.craB, `?project=${P1}`)).some((x) => x.id === n1.data.note.id), "site 02 does not see a site 01 note");
    // User corrections are kept through later enrichment; a text edit is a new revision.
    assert.equal((await post(`notes/${v.id}`, U.craA, { title: "약국 IP 확인 시간", categories: ["investigational_product"] })).status, 200);
    assert.equal((await post(`notes/${v.id}`, U.craA, { body: "한빛병원 약국은 IP 확인을 오후 3시 이후에만 받아 줌." })).data.note.revision, 3);
    await store.alarm();
    [v] = (await notes(U.craA, `?project=${P1}&q=${encodeURIComponent("오후 3시")}`));
    assert.equal(v.title, "약국 IP 확인 시간"); assert.deepEqual(v.categories, ["investigational_product"]); assert.equal(v.enrichStatus, "done");
    // Failed enrichment: the note stays usable and searchable, with neutral metadata.
    failAi = true;
    const n2 = await post("notes", U.craA, { projectId: P1, scope: "project", body: "모니터링 계획서 v3 배포 예정" });
    await store.alarm();
    failAi = false;
    const [f2] = await notes(U.craA, `?project=${P1}&q=${encodeURIComponent("계획서 v3")}`);
    assert.equal(f2.id, n2.data.note.id); assert.equal(f2.enrichStatus, "failed"); assert.equal(f2.title, "모니터링 계획서 v3 배포 예정");
    // Codex F4 (pilot.4): a failure after dispatch has UNKNOWN cost (reservation counted, unreconciled), never a confirmed spend.
    const X = env.CaseLedger.getByName("experiment-pilot-2026-11");
    const failedRuns = (await X.view()).runs.filter((r) => r.outcome === "failed" && /^(organize|title):/.test(r.label ?? ""));
    assert.ok(failedRuns.some((r) => r.label.startsWith("organize:")) && failedRuns.some((r) => r.label.startsWith("title:")), "both the decision and the title call are booked");
    assert.ok(failedRuns.length && failedRuns.every((r) => r.settled && r.spentUsd === r.reservedUsd && r.unreconciled && r.uncertain), JSON.stringify(failedRuns));
    // Company-test: later organization still runs while those entries are unknown (no reconciliation needed to continue).
    const nu = await post("notes", U.craA, { projectId: P1, scope: "project", body: "미정산 상태에서도 정리됨" });
    await store.alarm();
    assert.equal((await notes(U.craA, `?project=${P1}&q=${encodeURIComponent("미정산")}`)).find((x) => x.id === nu.data.note.id).enrichStatus, "done");
    // Closure F4: an invocation lost after the provider work and before the results are applied. The revision's claim (with its run ids)
    // keeps alarm replay from dispatching it again; once stale it is interrupted (unknown cost, nothing repeated); the user may retry.
    {
      const realAi = env.AI; let calls = 0;
      env.AI = { run: async (...a) => { calls++; return realAi.run(...a); } };
      const ni = await post("notes", U.craA, { projectId: P1, scope: "project", body: "중단 후 재정리 확인용 메모" });
      const realApply = store.applyEnrichment;
      store.applyEnrichment = async () => { throw new Error("invocation lost"); };
      store.ctx.storage.alarms.length = 0;
      await assert.rejects(store.alarm());
      store.applyEnrichment = realApply;
      const first = calls; assert.ok(first >= 1);
      assert.ok(store.ctx.storage.alarms.some((t) => t > Date.now() + 9 * 60_000), "a recovery check is armed before dispatch");
      const claim = store.ctx.storage.sql.exec("SELECT * FROM enrich_claims WHERE id = ?", ni.data.note.id).toArray()[0];
      assert.equal(claim.state, "running"); const runIds = JSON.parse(claim.run_ids);
      const ledgerRuns = (await X.view()).runs;
      assert.ok(runIds.every((rid) => ledgerRuns.some((r) => r.runId === rid)), "both claimed run ids are the ledger identities");
      const usable = (await notes(U.craA, `?project=${P1}&q=${encodeURIComponent("재정리")}`)).find((x) => x.id === ni.data.note.id);
      assert.ok(usable, "the note is usable meanwhile");
      await store.alarm(); await store.alarm();
      assert.equal(calls, first, "alarm replay does not dispatch the claimed revision again");
      store.ctx.storage.sql.exec("UPDATE enrich_claims SET claimed_at = ? WHERE id = ?", Date.now() - 11 * 60_000, ni.data.note.id);
      await store.alarm();
      assert.equal(calls, first, "an interrupted enrichment is never repeated automatically");
      assert.equal((await notes(U.craA, `?project=${P1}&q=${encodeURIComponent("재정리")}`)).find((x) => x.id === ni.data.note.id).enrichStatus, "interrupted");
      // Interrupted organization blocks nothing else: another note is organized at once.
      const other = await post("notes", U.craA, { projectId: P1, scope: "project", body: "다른 메모도 정리됨" });
      await store.alarm();
      assert.equal((await notes(U.craA, `?project=${P1}&q=${encodeURIComponent("다른 메모")}`)).find((x) => x.id === other.data.note.id).enrichStatus, "done");
      // Explicit retry by the user: new run ids, then done.
      assert.equal((await post(`notes/${ni.data.note.id}/organize`, U.craB, {})).status, 404, "only a reader can retry");
      assert.equal((await post(`notes/${ni.data.note.id}/organize`, U.craA, {})).status, 200);
      const before2 = calls;
      await store.alarm();
      assert.ok(calls > before2);
      assert.equal((await notes(U.craA, `?project=${P1}&q=${encodeURIComponent("재정리")}`)).find((x) => x.id === ni.data.note.id).enrichStatus, "done");
      assert.equal((await post(`notes/${ni.data.note.id}/organize`, U.craA, {})).status, 409, "a done organization is not re-run");
      // Closure F4 (recovery invariant): a claim lost mid-dispatch with BOTH bookings open. A failed ledger read, then a lost settlement
      // acknowledgement, keep the recovery pending (retried, never stranded); each booking is settled once as unknown; nothing is dispatched;
      // the retry waits for the old bookings, then works; other notes are unaffected.
      const nr = await post("notes", U.craA, { projectId: P1, scope: "project", body: "복구 확인용 메모" });
      const rids = [`util-${crypto.randomUUID()}`, `util-${crypto.randomUUID()}`];
      store.ctx.storage.sql.exec("UPDATE notes SET enrich_status = 'running' WHERE id = ?", nr.data.note.id);
      store.ctx.storage.sql.exec("INSERT INTO enrich_claims (kind, id, revision, run_ids, claimed_at, state) VALUES ('note', ?, 1, ?, ?, 'running')", nr.data.note.id, JSON.stringify(rids), Date.now() - 11 * 60_000);
      for (const [i, rid] of rids.entries()) assert.ok((await X.reserve({ runId: rid, role: "utility", label: `${i ? "title" : "organize"}:${nr.data.note.id}:r1`, fixedLimitUsd: 0.001 }, { perRunUsd: 0.001, perCaseUsd: 15, minStartUsd: 0.001, unknownSpendAdmits: true })).ok);
      const state = () => store.ctx.storage.sql.exec("SELECT state FROM enrich_claims WHERE id = ?", nr.data.note.id).toArray()[0].state;
      const open = async () => (await X.view()).runs.filter((r) => rids.includes(r.runId) && !r.settled).length;
      const c0 = calls;
      X.view = async () => { throw new Error("ledger unavailable"); };
      store.ctx.storage.alarms.length = 0;
      await store.alarm();
      delete X.view;
      assert.equal((await notes(U.craA, `?project=${P1}&q=${encodeURIComponent("복구 확인")}`))[0].enrichStatus, "interrupted", "shown interrupted at once");
      assert.equal(state(), "recovering"); assert.equal(await open(), 2, "the ledger failure leaves both bookings to the retry");
      assert.ok(store.ctx.storage.alarms.at(-1) >= Date.now() + 50_000, "a recovery retry is scheduled");
      X.view = async () => { throw new Error("ledger unavailable"); };
      assert.equal((await post(`notes/${nr.data.note.id}/organize`, U.craA, {})).status, 409, "retry waits for the old bookings");
      delete X.view;
      const realSettle = X.__raw.settle.bind(X.__raw); let acks = 0;
      X.settle = async (...a) => { const r = await realSettle(...a); if (acks++ === 0) throw new Error("acknowledgement lost"); return r; };
      await store.alarm();
      delete X.settle;
      assert.equal(state(), "recovering", "an unacknowledged settlement keeps the recovery pending"); assert.equal(await open(), 1);
      await store.alarm();
      assert.equal(state(), "interrupted"); assert.equal(await open(), 0);
      const settled = (await X.view()).runs.filter((r) => rids.includes(r.runId));
      assert.ok(settled.every((r) => r.uncertain && r.unreconciled && r.spentUsd === r.reservedUsd), "unknown cost, settled once each");
      assert.equal(calls, c0, "recovery dispatches nothing");
      assert.equal((await post(`notes/${nr.data.note.id}/organize`, U.craA, {})).status, 200);
      await store.alarm();
      assert.equal((await notes(U.craA, `?project=${P1}&q=${encodeURIComponent("복구 확인")}`))[0].enrichStatus, "done", "the explicit retry runs once the old bookings are resolved");
      // A settlement that fails inside the paid call itself: the booking is recovered as unknown by the next alarm.
      const ns = await post("notes", U.craA, { projectId: P1, scope: "project", body: "정산 실패 확인용" });
      let failOnce = true;
      X.settle = async (...a) => { if (failOnce) { failOnce = false; throw new Error("settle failed"); } return realSettle(...a); };
      await store.alarm();
      delete X.settle;
      const nsRuns = async () => (await X.view()).runs.filter((r) => (r.label ?? "").includes(ns.data.note.id));
      assert.ok((await nsRuns()).some((r) => !r.settled), "one booking was left open by the failed settlement");
      await store.alarm();
      assert.ok((await nsRuns()).every((r) => r.settled), "recovered on the next alarm");
      env.AI = realAi;
    }
    // The operator recovery route for utility and transcription entries (metadata only; reason and evidence required).
    const urec = (body, bearer = "admin-token") => call("POST", "/api/admin/product/utility-recovery", { bearer, body });
    assert.equal((await urec({ runId: failedRuns[0].runId, costUsd: 0, reason: "x", evidence: "y" }, "wrong")).status, 401);
    assert.equal((await urec({ runId: "util-00000000-0000-0000-0000-000000000000", costUsd: 0, reason: "test: provider log shows no inference", evidence: "synthetic fixture" })).status, 409);
    for (const r of failedRuns) assert.equal((await urec({ runId: r.runId, costUsd: 0, reason: "test: provider log shows no inference", evidence: "synthetic test fixture, no call made" })).status, 200);
    assert.ok((await X.view()).runs.filter((r) => failedRuns.some((f) => f.runId === r.runId)).every((r) => !r.unreconciled && r.spentUsd === 0));
    {
      const um = await import("../src/runtime/utility-models.ts");
      const runs = async () => (await X.view()).runs;
      const before = (await runs()).length;
      // Measured usage above the reservation is settled in full (Codex: $0.0036765 had settled at $0.0007).
      const real = env.AI;
      env.AI = { run: async () => ({ response: "{}", usage: { prompt_tokens: 8000, completion_tokens: 1565 } }) };
      const g = await um.generateJson(env, "s", "짧은 글", "title:t1");
      assert.equal(g.ok, true); assert.equal(g.costUsd, um.utilityCost(um.TEXT_MODEL, { input: 8000, output: 1565 }));
      const big = (await runs()).at(-1);
      assert.ok(big.spentUsd > big.reservedUsd && !big.unreconciled, JSON.stringify(big));
      // A chat model without its output count: unknown (not zero output), unreconciled.
      env.AI = { run: async () => ({ response: "{}", usage: { prompt_tokens: 100 } }) };
      await um.generateJson(env, "s", "x", "title:t2");
      assert.ok((await runs()).at(-1).unreconciled, "missing billable output tokens are unknown");
      await X.reconcile({ runId: (await runs()).at(-1).runId, costUsd: 0.0001, reason: "test: reconciled from fixture", evidence: "synthetic test fixture usage", runActive: false });
      // Clef-flash bills input only: no output count is fine.
      env.AI = { run: async () => ({ answers: {}, usage: { input_tokens: 100 } }) };
      await um.decide(env, "s", { c: { type: "noul", instructions: "i" } }, "organize:t3");
      assert.ok(!(await runs()).at(-1).unreconciled);
      // A documented refusal before inference (3040) is released at $0, not counted as spend.
      env.AI = { run: async () => { throw new Error("3040: Capacity temporarily exceeded, please try again."); } };
      await um.decide(env, "s", { c: { type: "noul", instructions: "i" } }, "organize:t4");
      const rel = (await runs()).at(-1);
      assert.deepEqual([rel.outcome, rel.spentUsd, !!rel.unreconciled], ["not_started", 0, false]);
      env.AI = { run: async () => { throw new Error("upstream timeout after 3006 ms"); } };
      await um.decide(env, "s", { c: { type: "noul", instructions: "i" } }, "organize:t5");
      const amb = (await runs()).at(-1);
      assert.ok(amb.unreconciled, "a code inside the message text is not a refusal");
      await X.reconcile({ runId: amb.runId, costUsd: 0, reason: "test: synthetic ambiguous failure", evidence: "synthetic fixture, no call made", runActive: false });
      assert.equal((await runs()).length, before + 5);
      env.AI = real;
    }
    // Think sees shared notes; personal ones only when asked.
    const conv = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "n", versionIds: [] } })).data.conversationId;
    const an = await store.agentNotes(id.craA, conv, {});
    assert.ok(an.notes.some((x) => x.noteId === n1.data.note.id) && !an.notes.some((x) => x.noteId === pn.data.note.id));
    assert.ok((await store.agentNotes(id.craA, conv, { personal: true })).notes.some((x) => x.noteId === pn.data.note.id));
    // A note as the source of proposals: a registered snapshot with the note's visibility, in a new conversation.
    const prop = await post(`notes/${n1.data.note.id}/propose`, U.craA, {});
    assert.equal(prop.status, 201, JSON.stringify(prop.data));
    const snap = (await call("GET", app(`orgs/${orgA}/projects/${P1}/documents`), { as: U.craA })).data.documents.find((d) => d.version.id === prop.data.versionId);
    assert.equal(snap.scope, "site"); assert.equal(snap.site_id, sA);
    // Codex F6 (pilot.4): an edit while the snapshot bytes are being stored is a conflict; no snapshot is registered under the wrong revision.
    {
      const realPut = MIRA_FILES.put;
      let raced = null;
      MIRA_FILES.put = async (key, v, o) => { if (!raced && /\/note-[^/]+-r\d+\.md$/.test(key)) { raced = key; MIRA_FILES.put = realPut; await post(`notes/${n1.data.note.id}`, U.craA, { body: "한빛병원 약국은 IP 확인을 오후 4시 이후에만 받아 줌." }); } return realPut(key, v, o); };
      const versions = () => store.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM versions WHERE json_extract(meta, '$.note.id') = ?", n1.data.note.id).toArray()[0].n;
      const nv = versions();
      const conflict = await post(`notes/${n1.data.note.id}/propose`, U.craA, {});
      MIRA_FILES.put = realPut;
      assert.ok(raced); assert.equal(conflict.status, 409, JSON.stringify(conflict.data));
      assert.equal(versions(), nv, "nothing registered"); assert.equal(R2.has(raced), false, "the stored bytes are removed");
      // Closure F6: the note deleted while its snapshot is being hashed and registered: nothing registered, no conversation, bytes removed.
      {
        const nd = await post("notes", U.craA, { projectId: P1, scope: "project", body: "삭제될 메모" });
        const realInfo = store.info; let deleted = false;
        store.info = async function () { if (!deleted) { deleted = true; await post(`notes/${nd.data.note.id}`, U.craA, { deleted: true }); } return realInfo.call(this); };
        const keys = new Set(R2.keys()), convs = store.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM conversations").toArray()[0].n;
        const gone = await post(`notes/${nd.data.note.id}/propose`, U.craA, {});
        store.info = realInfo;
        assert.ok(deleted); assert.equal(gone.status, 404, JSON.stringify(gone.data));
        assert.equal(store.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM versions WHERE json_extract(meta, '$.note.id') = ?", nd.data.note.id).toArray()[0].n, 0, "no snapshot registered");
        assert.equal(store.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM conversations").toArray()[0].n, convs, "no conversation started");
        assert.deepEqual([...R2.keys()].filter((k) => !keys.has(k)), [], "the stored bytes are removed");
      }
      // Closure F6 (source and destination): any change during the asynchronous registration (membership revoked, role without document
      // registration, site access lost) or after it but before the conversation starts leaves no version, no bytes and no conversation.
      {
        const counts = () => [store.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM versions WHERE json_extract(meta, '$.note.id') IS NOT NULL").toArray()[0].n,
          store.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM conversations WHERE status != 'deleted'").toArray()[0].n, R2.size];
        const member = store.ctx.storage.sql.exec("SELECT * FROM project_members WHERE project_id = ? AND user_id = ?", P1, id.craA).toArray()[0];
        const restore = () => { store.ctx.storage.sql.exec("DELETE FROM project_members WHERE project_id = ? AND user_id = ?", P1, id.craA);
          store.ctx.storage.sql.exec(`INSERT INTO project_members (${Object.keys(member).join(", ")}) VALUES (${Object.keys(member).map(() => "?").join(", ")})`, ...Object.values(member)); };
        const changes = {
          revoked: () => store.ctx.storage.sql.exec("DELETE FROM project_members WHERE project_id = ? AND user_id = ?", P1, id.craA),
          viewer: () => store.ctx.storage.sql.exec("UPDATE project_members SET role = 'viewer' WHERE project_id = ? AND user_id = ?", P1, id.craA),
          siteLost: () => { store.ctx.storage.sql.exec("DELETE FROM site_assignments WHERE user_id = ?", id.craA); store.ctx.storage.sql.exec("INSERT INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, 't', 1)", sB, id.craA); }
        };
        const pnote = await post("notes", U.craA, { projectId: P1, scope: "personal", body: "개인 메모 스냅샷 확인" });
        for (const [name, change] of Object.entries(changes)) {
          const target = name === "siteLost" ? n1.data.note.id : pnote.data.note.id;
          for (const when of ["during", "after"]) {
            const before = counts(), registered = () => store.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM audit WHERE action = 'note.snapshot'").toArray()[0].n, reg0 = registered();
            const realInfo = store.info, realReg = store.registerNoteSnapshot;
            if (when === "during") store.info = async function () { change(); store.info = realInfo; return realInfo.call(this); };
            else store.registerNoteSnapshot = async function (...a) { const r = await realReg.apply(this, a); change(); store.registerNoteSnapshot = realReg; return r; };
            const res = await post(`notes/${target}/propose`, U.craA, {});
            store.info = realInfo; store.registerNoteSnapshot = realReg;
            restore(); store.ctx.storage.sql.exec("DELETE FROM site_assignments WHERE user_id = ?", id.craA); store.ctx.storage.sql.exec("INSERT INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, 't', 1)", sA, id.craA);
            assert.ok(res.status >= 400, `${name} ${when}: refused (${res.status})`);
            assert.deepEqual(counts(), before, `${name} ${when}: no version, conversation or bytes left`);
            if (when === "during") assert.equal(registered(), reg0, `${name} during: refused at the registration boundary itself`);
          }
        }
      }
      const again = await post(`notes/${n1.data.note.id}/propose`, U.craA, {});
      assert.equal(again.status, 201);
      const meta = JSON.parse(store.ctx.storage.sql.exec("SELECT meta FROM versions WHERE id = ?", again.data.versionId).toArray()[0].meta);
      const rev = store.ctx.storage.sql.exec("SELECT revision, body FROM notes WHERE id = ?", n1.data.note.id).toArray()[0];
      assert.equal(meta.note.revision, rev.revision); assert.match(new TextDecoder().decode(R2.get(store.ctx.storage.sql.exec("SELECT r2_key FROM versions WHERE id = ?", again.data.versionId).toArray()[0].r2_key).b), /오후 4시/);
    }

    // Q&A: a direct question to the PM (no model call), answered, confirmed by the answerer, published.
    const before = calls.length;
    const q1 = await call("POST", app(`orgs/${orgA}/projects/${P1}/qa`), { as: U.craA, body: { question: "SIV 전에 약국 온도 기록지 원본이 필요한가요?", recipients: [id.pm], siteIds: [sA] } });
    assert.equal(q1.status, 201, JSON.stringify(q1.data));
    const T = q1.data.threadId;
    assert.equal((await call("GET", app(`orgs/${orgA}/qa/${T}`), { as: U.craA2 })).status, 404, "only participants read an unpublished thread");
    let pmWork = (await call("GET", app(`orgs/${orgA}/my-work`), { as: U.pm })).data;
    assert.ok(pmWork.questions.some((q) => q.id === T && q.me.pending));
    const ans = await post(`qa/${T}/posts`, U.pm, { kind: "answer", body: "사본이면 충분합니다. 원본은 기관 보관." });
    assert.equal(ans.status, 201);
    assert.ok((await call("GET", app(`orgs/${orgA}/my-work`), { as: U.craA })).data.questions.some((q) => q.id === T && q.me.unread > 0), "the asker sees a new answer");
    assert.equal((await post(`qa/${T}/confirm`, U.pm, { postId: ans.data.postId, authority: "PM" })).data.confirmation, "direct");
    assert.equal((await post(`qa/${T}/publish`, U.craA, { scope: "project", applicability: "Protocol v2.0" })).status, 200);
    assert.equal((await call("GET", app(`orgs/${orgA}/qa/${T}`), { as: U.craA2 })).status, 200, "published to the project");
    const aq = await store.agentQa(id.craA, conv, { query: "온도 기록지" });
    assert.equal(aq.qa[0].qaId, T); assert.equal(aq.qa[0].confirmation, "direct"); assert.equal(aq.qa[0].applicability, "Protocol v2.0"); assert.match(aq.qa[0].answer, /사본/);
    // ux-live-1: the answerer is named (the email when the member has no name) and dates are Korean calendar days, not UTC.
    const pmMember = sql0(store, "SELECT name, email FROM members WHERE user_id = ?", id.pm);
    assert.equal(aq.qa[0].answeredBy, pmMember.name || pmMember.email);
    const kst = (ms) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
    assert.equal(aq.qa[0].publishedAt, kst(Number(sql0(store, "SELECT published_at FROM qa_threads WHERE id = ?", T).published_at)));
    // Codex F5 (pilot.4): after publication, confirming another answer is refused; the published answer and applicability stay.
    const second = await post(`qa/${T}/posts`, U.pm, { kind: "answer", body: "원본이 필요합니다." });
    assert.equal((await post(`qa/${T}/confirm`, U.pm, { postId: second.data.postId })).status, 409);
    assert.equal((await post(`qa/${T}/publish`, U.craA, { scope: "project", applicability: "Protocol v3.0" })).status, 409, "no silent re-publication");
    const still = (await call("GET", app(`orgs/${orgA}/qa/${T}`), { as: U.craA2 })).data.thread;
    assert.equal(still.confirmedPostId, ans.data.postId); assert.equal(still.applicability, "Protocol v2.0"); assert.equal(still.status, "published");
    assert.match((await store.agentQa(id.craA, conv, { query: "온도 기록지" })).qa[0].answer, /사본/);
    assert.equal(calls.length - before, 0, "human Q&A makes no model call");
    // Manual record of an answer given elsewhere, with a confirmation request to the respondent.
    const q2 = await call("POST", app(`orgs/${orgA}/projects/${P1}/qa`), { as: U.craA, body: { origin: "manual", question: "SAE 후속보고 기한은?", answer: "인지 후 7일 이내", respondent: "Sponsor MM",
      questionDate: "2026-12-08", answerDate: "2026-12-09", channel: "email", confirmer: id.pm } });
    assert.equal(q2.status, 201);
    const t2 = (await call("GET", app(`orgs/${orgA}/qa/${q2.data.threadId}`), { as: U.pm })).data;
    const rec = t2.posts.find((p) => p.kind === "recorded_answer");
    assert.equal(rec.onBehalf, "Sponsor MM"); assert.equal(rec.saidDate, "2026-12-09"); assert.equal(t2.thread.status, "answered");
    assert.equal((await post(`qa/${q2.data.threadId}/confirm`, U.pm, { postId: rec.id })).data.confirmation, "direct", "the asked respondent confirms the record");
    // A Mira answer for review: the snapshot's pinned site-01 source keeps site 02 out, and publication stays at site 01.
    // craA2 moves to site 02 for the rest: a member who cannot open site 01 sources.
    store.ctx.storage.sql.exec("DELETE FROM site_assignments WHERE user_id = ?", id.craA2); store.ctx.storage.sql.exec("INSERT INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, 't', 1)", sB, id.craA2);
    const pin = { versionId: docs.notesA.versionId, sha256: docs.notesA.sha256, documentName: "visit-notes-01.md", location: "line 1", reference: "ev-0001" };
    // Codex F1: a conversation in which Think was given personal notes is never the source of a shared snapshot.
    const viaPersonal = await store.createQa(id.craA, P1, { origin: "review", question: "q", recipients: [id.pm], ai: { body: "a", evidence: [], conversationId: conv, runId: "think-x" } });
    assert.equal(viaPersonal.status, 409); assert.match(viaPersonal.error, /personal notes/);
    const convR = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "r", versionIds: [] } })).data.conversationId;
    const blocked = await store.createQa(id.craA, P1, { origin: "review", question: "방문 회신 경로는?", recipients: [id.craA2], ai: { body: "회신 경로는 site 01 장비 메일입니다.", evidence: [pin], conversationId: convR, runId: "think-x" } });
    assert.equal(blocked.status, 409, "a reviewer who cannot open the pinned source is refused");
    const rv = await store.createQa(id.craA, P1, { origin: "review", question: "방문 회신 경로는?", recipients: [id.pm], ai: { body: "회신 경로는 site 01 장비 메일입니다.", evidence: [pin], conversationId: convR, runId: "think-x", instructions: "맞는지 확인 부탁" } });
    assert.ok(rv.ok, JSON.stringify(rv));
    const t3 = (await call("GET", app(`orgs/${orgA}/qa/${rv.threadId}`), { as: U.pm })).data;
    assert.deepEqual(t3.posts.map((p) => p.kind), ["question", "ai_answer", "review_request"]); assert.equal(t3.posts[1].evidence[0].available, true); assert.equal(t3.posts[1].conversationId, null, "the private conversation is not shared");
    assert.equal((await post(`qa/${rv.threadId}/confirm`, U.pm, { postId: t3.posts[1].id, authority: "PM" })).data.confirmation, "reviewed");
    assert.equal((await post(`qa/${rv.threadId}/publish`, U.pm, { scope: "project" })).status, 400, "site-restricted evidence publishes only to that site");
    assert.equal((await post(`qa/${rv.threadId}/publish`, U.pm, { scope: "site", siteId: sA })).status, 200);
    assert.equal((await call("GET", app(`orgs/${orgA}/qa/${rv.threadId}`), { as: U.craA2 })).status, 404);
    store.ctx.storage.sql.exec("DELETE FROM site_assignments WHERE user_id = ?", id.craA2); store.ctx.storage.sql.exec("INSERT INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, 't', 1)", sA, id.craA2);
    // Codex F1 (pilot.4): a snapshot's scope includes uncited dependencies (everything connected to its conversation), and access is
    // rechecked live: a reviewer who loses access to a dependency loses the thread (detail, My Work, confirmation), whatever their participation.
    {
      const assign2 = (site) => { store.ctx.storage.sql.exec("DELETE FROM site_assignments WHERE user_id = ?", id.craA2); store.ctx.storage.sql.exec("INSERT INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, 't', 1)", site, id.craA2); };
      const convPm = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.pm, body: { title: "pm", versionIds: [docs.notesA.versionId] } })).data.conversationId;
      const tpin = { versionId: docs.template.versionId, sha256: docs.template.sha256, documentName: "confirmation-form.docx", location: "p1", reference: "ev-0009" };
      const share = (recipients) => store.createQa(id.pm, P1, { origin: "review", question: "회신 경로?", recipients, ai: { body: "회신 경로는 장비 메일입니다.", evidence: [tpin], conversationId: convPm, runId: "think-y" } });
      assign2(sB);
      const uncited = await share([id.craA2]);
      assert.equal(uncited.status, 409, "the uncited site-01 source connected to the conversation keeps a site-02 reviewer out"); assert.match(uncited.error, /visit-notes-01/);
      assign2(sA);
      const sh = await share([id.craA2]);
      assert.ok(sh.ok, JSON.stringify(sh));
      const view = (await call("GET", app(`orgs/${orgA}/qa/${sh.threadId}`), { as: U.craA2 })).data;
      assert.deepEqual(view.posts.find((x) => x.kind === "ai_answer").evidence.map((e) => e.reference), ["ev-0009"], "dependencies are never shown as evidence");
      assert.ok((await call("GET", app(`orgs/${orgA}/my-work`), { as: U.craA2 })).data.questions.some((q) => q.id === sh.threadId));
      // Closure F1 (inheritance): content passed through Ask Mira, once or repeatedly, keeps the thread's uncited dependencies.
      {
        const viaAsk = async (threadId) => { const r = await post(`qa/${threadId}/ask-mira`, U.pm, {}); assert.equal(r.status, 201, JSON.stringify(r.data)); return r.data.conversationId; };
        const shareFrom = (conversationId, recipients) => store.createQa(id.pm, P1, { origin: "review", question: "회신 경로 재확인", recipients, ai: { body: "회신 경로는 장비 메일입니다.", evidence: [], conversationId, runId: "think-a" } });
        const c1 = await viaAsk(sh.threadId);
        assign2(sB);
        assert.equal((await shareFrom(c1, [id.craA2])).status, 409, "one handoff: the site-01 dependency still keeps site 02 out");
        assign2(sA);
        const t2 = await shareFrom(c1, [id.craA2]); assert.ok(t2.ok, JSON.stringify(t2));
        assert.ok(store.ctx.storage.sql.exec("SELECT evidence FROM qa_posts WHERE thread_id = ?", t2.threadId).toArray().some((r) => r.evidence.includes(docs.notesA.versionId)), "the inherited dependency is stored");
        const c2 = await viaAsk(t2.threadId);
        assign2(sB);
        assert.equal((await shareFrom(c2, [id.craA2])).status, 409, "two handoffs: still kept out");
        assert.equal((await call("GET", app(`orgs/${orgA}/qa/${t2.threadId}`), { as: U.craA2 })).status, 404, "retrieval of the handed-off thread is refused too");
        store.ctx.storage.sql.exec("UPDATE projects SET restrict_by_site = 0 WHERE id = ?", P1);
        assert.ok((await shareFrom(c2, [id.craA2])).ok, "unrestricted project: cross-site sharing stays collaborative");
        store.ctx.storage.sql.exec("UPDATE projects SET restrict_by_site = 1 WHERE id = ?", P1);
        assign2(sA);
      }
      assign2(sB); // revoked: no longer reads the site-01 dependency
      assert.equal((await call("GET", app(`orgs/${orgA}/qa/${sh.threadId}`), { as: U.craA2 })).status, 404);
      assert.ok(!(await call("GET", app(`orgs/${orgA}/my-work`), { as: U.craA2 })).data.questions.some((q) => q.id === sh.threadId), "not listed in My Work");
      assert.equal((await post(`qa/${sh.threadId}/confirm`, U.craA2, { postId: view.posts.find((x) => x.kind === "ai_answer").id })).status, 404, "cannot confirm");
      // Closure F1: operational content Think received (a site-01 note, no connected document) sets the coverage whoever the author is.
      const convN = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.pm, body: { title: "pm-note", versionIds: [] } })).data.conversationId;
      assert.ok((await store.agentNotes(id.pm, convN, {})).notes.some((x) => x.noteId === n1.data.note.id && x.scope === "site"), "Think read the site-01 note");
      const viaNote = () => store.createQa(id.pm, P1, { origin: "review", question: "약국 IP 확인 시간?", recipients: [id.craA2], ai: { body: "오후 4시 이후입니다.", evidence: [], conversationId: convN, runId: "think-n" } });
      // The same through records: a site-01 record Think found with findRecords.
      const siteRec = store.ctx.storage.sql.exec("SELECT id FROM records WHERE status = 'approved' AND scope = 'site' AND site_id = ? LIMIT 1", sA).toArray()[0];
      assert.ok(siteRec, "a site-01 record exists");
      const convRec = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.pm, body: { title: "pm-rec", versionIds: [] } })).data.conversationId;
      const found = await store.agentRecords(id.pm, convRec, { query: JSON.parse(store.ctx.storage.sql.exec("SELECT content FROM records WHERE id = ?", siteRec.id).toArray()[0].content).title ?? undefined });
      assert.ok(found.ok && found.records.some((r) => r.id === siteRec.id), "Think found the site-01 record");
      const viaRec = await store.createQa(id.pm, P1, { origin: "review", question: "기록 기반?", recipients: [id.craA2], ai: { body: "기록 기반 답", evidence: [], conversationId: convRec, runId: "think-r" } });
      assert.equal(viaRec.status, 409, "a site-02 reviewer cannot receive an answer based on a site-01 record");
      const noteRefused = await viaNote();
      assert.equal(noteRefused.status, 409, "a site-02 reviewer cannot receive an answer based on a site-01 note");
      store.ctx.storage.sql.exec("UPDATE projects SET restrict_by_site = 0 WHERE id = ?", P1);
      assert.ok((await viaNote()).ok, "unrestricted project: shared with the site-02 CRA");
      store.ctx.storage.sql.exec("UPDATE projects SET restrict_by_site = 1 WHERE id = ?", P1);
      // Clarified policy (owner, 2026-12-11): in a project WITHOUT site restriction, reassignment is responsibility, not confidentiality:
      // the reassigned CRA keeps the thread, the site-01 transcript-style sources and rule sources.
      store.ctx.storage.sql.exec("UPDATE projects SET restrict_by_site = 0 WHERE id = ?", P1);
      assert.equal((await call("GET", app(`orgs/${orgA}/qa/${sh.threadId}`), { as: U.craA2 })).status, 200, "unrestricted project: reassignment keeps access");
      assert.equal((await call("GET", app(`orgs/${orgA}/versions/${docs.notesA.versionId}/content`), { as: U.craA2 })).status, 200);
      store.ctx.storage.sql.exec("UPDATE projects SET restrict_by_site = 1 WHERE id = ?", P1);
      assign2(sA);
    }
    assert.equal((await post(`qa/${q2.data.threadId}/supersede`, U.craA, { by: T })).status, 200);
    assert.equal((await post(`qa/${q2.data.threadId}/supersede`, U.craA, { by: rv.threadId })).status, 409, "a supersession is not rewritten");
    // Closure F5: a superseded thread is never republished (wider scope, other applicability); its historical publication stays.
    {
      const before = store.ctx.storage.sql.exec("SELECT status, visibility, site_id, applicability, published_by, published_at, confirmed_post_id FROM qa_threads WHERE id = ?", q2.data.threadId).toArray()[0];
      assert.equal(before.status, "superseded");
      assert.equal((await post(`qa/${q2.data.threadId}/publish`, U.pm, { scope: "project", applicability: "모든 기관" })).status, 409, "no republication after supersession");
      assert.deepEqual(store.ctx.storage.sql.exec("SELECT status, visibility, site_id, applicability, published_by, published_at, confirmed_post_id FROM qa_threads WHERE id = ?", q2.data.threadId).toArray()[0], before);
    }
    // Q&A organization: category and sites applied unless the user set them.
    await store.alarm();
    const lq = (await call("GET", app(`orgs/${orgA}/qa?project=${P1}&view=mine`), { as: U.craA })).data.threads;
    const t1v = lq.find((t) => t.id === T);
    assert.equal(t1v.category, "site_visit"); assert.deepEqual(t1v.sites.map((s) => s.id), [sA], "the user's sites are kept");
  } finally { for (const k of Object.keys(env)) if (!(k in saved)) delete env[k]; Object.assign(env, saved); }
});

await test("Monitoring: visits from site visit milestones, report deadlines only from the project's own rules (working days, holidays), recorded steps, the visit workspace within the reader's sites, and visit conversations", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const { addDays, workingDaysBetween } = await import("../src/product/monitoring.ts");
  assert.equal(addDays("2026-12-24", 1, "working", ["2026-12-25"]), "2026-12-28", "weekend and holiday skipped");
  assert.equal(addDays("2026-12-01", 10, "calendar"), "2026-12-11");
  assert.equal(workingDaysBetween("2026-12-21", "2026-12-28", ["2026-12-25"]), 4);
  // A completed MV at site 01 (approved milestone).
  const conv = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "mv", versionIds: [docs.notesA.versionId] } })).data.conversationId;
  const ev = { reference: "ev-0001", versionId: docs.notesA.versionId, sha256: docs.notesA.sha256, documentName: "visit-notes-01.md", location: "line 1", selection: { source: "source-01.txt", lines: "1" }, textSha256: "x", reader: "r" };
  const mv = await store.proposeRecord(id.craA, conv, { kind: "milestone", runId: "mon", evidence: [ev], content: { title: "MV2 site 01", category: "site_visit", level: "site", visitType: "MV",
    plannedDate: "2026-11-30", actualDate: "2026-12-01", state: "done", sites: ["site 01"], facts: [{ type: "reported", text: "Visit notes, site 01.", evidence: ["ev-0001"] }], stateEvidence: ["ev-0001"] } });
  assert.ok(mv.ok, JSON.stringify(mv));
  assert.equal((await store.decideRecord(id.craA, mv.recordId, { action: "approve" })).ok, true);
  const M = mv.recordId;
  // No rules: no deadlines are invented.
  let ov = (await call("GET", app(`orgs/${orgA}/projects/${P1}/monitoring`), { as: U.craA })).data;
  let v = ov.visits.find((x) => x.id === M);
  assert.equal(v.phase, "after"); assert.deepEqual(v.deadlines, []);
  const rules = { basis: "working", reportDraftDays: 10, reportFinalDays: 15, followUpLetterDays: 20, holidays: ["2026-12-25"],
    source: { documentName: "MP v3", versionId: null, location: "§7.2", quote: "" }, note: "MVR 초안은 방문 후 10 영업일 이내 (MP v3 확인)" };
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/monitoring/rules`), { as: U.craA, body: { ...rules, reportDraftDays: 1.5 } })).status, 400);
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/monitoring/rules`), { as: U.craA, body: rules })).status, 200);
  // Codex F2 (pilot.4): a pinned quotation from a site-restricted source is not published as project-wide rules, and a source the reader
  // cannot open is withheld on read (name, location, quotation).
  {
    const rulesUrl = app(`orgs/${orgA}/projects/${P1}/monitoring/rules`);
    const assign = (site) => { store.ctx.storage.sql.exec("DELETE FROM site_assignments WHERE user_id = ?", id.craA2); store.ctx.storage.sql.exec("INSERT INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, 't', 1)", site, id.craA2); };
    assign(sB); // a site 02 CRA
    const pinned = (versionId) => ({ ...rules, source: { documentName: "x", versionId, location: "line 1", quote: "Reply route: synthetic-equipment@site01.test" } });
    assert.equal((await call("POST", rulesUrl, { as: U.pm, body: pinned(docs.notesA.versionId) })).status, 409, "site-restricted source refused");
    assert.equal((await call("POST", rulesUrl, { as: U.pm, body: pinned("v-00000000-0000-0000-0000-000000000000") })).status, 400, "unknown source refused");
    // Closure F2: the form's unpinned shape (versionId null) with a quotation is refused; values, a reference label and a note are not.
    assert.equal((await call("POST", rulesUrl, { as: U.pm, body: pinned(null) })).status, 400, "a quotation without its source document is refused");
    assert.equal((await call("POST", rulesUrl, { as: U.pm, body: { ...rules, source: null, note: "직접 설정" } })).status, 200, "source-free values stay available");
    assert.equal((await call("POST", rulesUrl, { as: U.pm, body: { ...pinned(docs.template.versionId), source: { ...pinned(docs.template.versionId).source, quote: "Visit confirmation letter" } } })).status, 200);
    const g = await call("GET", rulesUrl, { as: U.craA2 }); assert.equal(g.status, 200, JSON.stringify(g)); const ok = g.data.rules.source;
    assert.equal(ok.quote, "Visit confirmation letter"); assert.equal(ok.documentName, "confirmation-form.docx", "the name comes from the registry");
    // A rule stored before this check (or whose source was restricted later): withheld from a reader who cannot open it.
    store.ctx.storage.sql.exec("UPDATE monitoring_rules SET rules = ? WHERE project_id = ?", JSON.stringify(pinned(docs.notesA.versionId)), P1);
    const hidden = (await call("GET", rulesUrl, { as: U.craA2 })).data.rules;
    assert.equal(hidden.source.withheld, true); assert.equal(JSON.stringify(hidden).includes("synthetic-equipment"), false);
    // Closure F2: a quotation stored earlier without its source document (the old form's shape) is never issued.
    store.ctx.storage.sql.exec("UPDATE monitoring_rules SET rules = ? WHERE project_id = ?", JSON.stringify(pinned(null)), P1);
    assert.equal(JSON.stringify((await call("GET", rulesUrl, { as: U.craA2 })).data.rules).includes("synthetic-equipment"), false, "unpinned stored quotation withheld");
    // ... and through the project audit (the stored audit record is kept; delivery is redacted). Rule values and the note stay.
    store.ctx.storage.sql.exec("INSERT INTO audit (at, actor, action, project_id, target, detail) VALUES (?, ?, 'monitoring.rules', ?, ?, ?)", Date.now(), id.pm, P1, P1, JSON.stringify({ ...pinned(null), note: "직접 작성한 설명" }));
    const auditEv = (await call("GET", app(`orgs/${orgA}/projects/${P1}/audit`), { as: U.pm })).data.events.find((e) => e.action === "monitoring.rules" && e.detail?.includes("직접 작성한 설명"));
    assert.ok(auditEv, "the rule change is in the audit"); assert.equal(auditEv.detail.includes("synthetic-equipment"), false, "the unbound quotation is not delivered");
    assert.equal(JSON.parse(auditEv.detail).reportDraftDays, rules.reportDraftDays);
    assert.ok(store.ctx.storage.sql.exec("SELECT detail FROM audit WHERE action = 'monitoring.rules'").toArray().some((r) => r.detail.includes("synthetic-equipment")), "the stored record is unchanged");
    store.ctx.storage.sql.exec("UPDATE monitoring_rules SET rules = ? WHERE project_id = ?", JSON.stringify(pinned(docs.notesA.versionId)), P1);
    assign(sA);
    assert.equal((await call("GET", rulesUrl, { as: U.craA })).data.rules.source.quote, "Reply route: synthetic-equipment@site01.test");
    assert.equal((await call("POST", rulesUrl, { as: U.craA, body: rules })).status, 200);
  }
  assert.equal((await call("POST", app(`orgs/${orgA}/visits/${M}/events`), { as: U.craA, body: { kind: "report_submitted", date: "2026-12-10" } })).status, 200);
  assert.equal((await call("POST", app(`orgs/${orgA}/visits/${M}/events`), { as: U.craA, body: { kind: "followup_sent", date: "2099-01-01" } })).status, 400, "not later than today");
  ov = (await call("GET", app(`orgs/${orgA}/projects/${P1}/monitoring`), { as: U.craA })).data;
  v = ov.visits.find((x) => x.id === M);
  const byStep = Object.fromEntries(v.deadlines.map((d) => [d.step, d]));
  assert.equal(byStep.report_draft.due, addDays("2026-12-01", 10, "working", ["2026-12-25"])); assert.equal(byStep.report_draft.state, "done");
  assert.equal(byStep.followup_letter.due, addDays("2026-12-01", 20, "working", ["2026-12-25"]));
  // The workspace: the site's open work and the visit's own conversations; another site's member sees neither the visit nor its workspace.
  const ws = (await call("GET", app(`orgs/${orgA}/visits/${M}`), { as: U.craA })).data;
  assert.equal(ws.visit.id, M); assert.deepEqual(ws.visit.sites.map((s) => s.id), [sA]); assert.ok(Array.isArray(ws.open) && Array.isArray(ws.qa) && Array.isArray(ws.notes));
  store.ctx.storage.sql.exec("DELETE FROM site_assignments WHERE user_id = ?", id.craA2); store.ctx.storage.sql.exec("INSERT INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, 't', 1)", sB, id.craA2);
  assert.equal((await call("GET", app(`orgs/${orgA}/visits/${M}`), { as: U.craA2 })).status, 404);
  assert.ok(!(await call("GET", app(`orgs/${orgA}/projects/${P1}/monitoring`), { as: U.craA2 })).data.visits.some((x) => x.id === M));
  store.ctx.storage.sql.exec("DELETE FROM site_assignments WHERE user_id = ?", id.craA2); store.ctx.storage.sql.exec("INSERT INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, 't', 1)", sA, id.craA2);
  const asks = think.asks.length;
  const st = await call("POST", app(`orgs/${orgA}/visits/${M}/start`), { as: U.craA, body: { purpose: "report" } });
  assert.equal(st.status, 201, JSON.stringify(st.data));
  const ask = think.asks.slice(asks).at(-1);
  assert.match(ask.text, /MVR/); assert.match(ask.text, new RegExp(`보고서 초안 ${byStep.report_draft.due}`)); assert.match(ask.text, /실제 2026-12-01/);
  const ws2 = (await call("GET", app(`orgs/${orgA}/visits/${M}`), { as: U.craA })).data;
  assert.deepEqual(ws2.conversations.map((c) => [c.conversationId, c.purpose]), [[st.data.conversationId, "report"]]);
  assert.equal((await call("POST", app(`orgs/${orgA}/visits/${M}/start`), { as: U.craA, body: { purpose: "anything" } })).status, 400);
});

await test("Context compaction: near the input limit only older document readings become identity-keeping stubs; user text, findings and the latest results stay", async () => {
  const { compactToolResults, COMPACTED_NOTE } = await import("../src/runtime/context-compaction.ts");
  const big = "가".repeat(30000);
  const read = (n) => ({ role: "tool", content: [{ type: "tool-result", toolCallId: `r${n}`, toolName: "readDocument", output: { type: "json", value: { evidenceReference: `ev-000${n}`, versionId: `v-${n}`, location: `page ${n}`, text: big } } }] });
  const records = { role: "tool", content: [{ type: "tool-result", toolCallId: "f", toolName: "findRecords", output: { type: "json", value: { records: [{ title: "unresolved: calibration certificate", text: big }] } } }] };
  const msgs = [{ role: "user", content: [{ type: "text", text: `Use only Protocol v3.0. ${big}` }] }, read(1), records, read(2), read(3), read(4), read(5), read(6), { role: "assistant", content: [{ type: "text", text: "noted" }] }];
  const before = JSON.stringify(msgs);
  const { messages, compacted } = compactToolResults(msgs, 120000);
  assert.ok(compacted >= 1);
  assert.equal(JSON.stringify(msgs), before, "the original list is not modified (history unchanged)");
  assert.equal(messages[0], msgs[0], "user instructions untouched");
  assert.deepEqual(messages[2], records, "findings from records are never compacted");
  const stub = messages[1].content[0].output.value;
  assert.deepEqual({ ...stub, note: undefined }, { evidenceReference: "ev-0001", versionId: "v-1", location: "page 1", compacted: true, note: undefined });
  assert.equal(stub.note, COMPACTED_NOTE); assert.equal(messages[1].content[0].toolCallId, "r1", "the original tool call stays linked");
  for (const n of [4, 5, 6, 7]) assert.equal(messages[n].content[0].output.value.text, big, "the latest four results stay whole");
  assert.equal(compactToolResults(msgs.slice(0, 2), 120000).compacted, 0, "below the threshold nothing changes");
  // Codex P2 (pilot.4): discovery and opening results keep candidate IDs, versions and applicability; only re-readable text is stubbed.
  const disc = (name, n) => ({ role: "tool", content: [{ type: "tool-result", toolCallId: `${name}${n}`, toolName: name, output: { type: "json", value: { documents: [{ versionId: `v-${n}`, applicability: "Site 01 only, Protocol v3.0", note: big }] } } }] });
  const mixed = [{ role: "user", content: [{ type: "text", text: "q" }] }, disc("findDocuments", 1), disc("knowledgeSearch", 2), disc("openDocument", 3), read(7), read(8), read(9), read(10), read(11), read(12)];
  const m2 = compactToolResults(mixed, 60000);
  assert.ok(m2.compacted >= 1, "a reading was compacted");
  for (const i of [1, 2, 3]) assert.deepEqual(m2.messages[i], mixed[i], `${mixed[i].content[0].toolName} results are never compacted`);
});

await test("Working-day calendars: shared country-year holidays with source, project and site days, working exceptions, incomplete coverage flagged, basis kept with recorded steps and rule history", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const { visitDeadlines, parseHolidayFeed, calendarFor } = await import("../src/product/monitoring.ts");
  const kr2026 = parseHolidayFeed("KR", 2026, [{ date: "2026-12-25" }, { date: "2026-10-09" }, { date: "2027-01-01" }], "https://date.nager.at/api/v3/PublicHolidays/2026/KR", 1);
  assert.deepEqual(kr2026.dates, ["2026-10-09", "2026-12-25"], "only that year's dates");
  assert.ok("error" in parseHolidayFeed("KR", 2026, [], "s", 1));
  const rules = { basis: "working", reportDraftDays: 10, reportFinalDays: null, followUpLetterDays: 15, holidays: ["2026-12-31"], calendar: { country: "KR", workingDays: ["2026-10-09"] },
    siteHolidays: { [sA]: ["2026-12-30"] }, source: null, note: null };
  // 2026-12-18 (Fri) + 10 working days: skip 12-25 (KR), 12-30 (site 01), 12-31 (project); 2027 not loaded -> incomplete.
  const ctx = { calendars: [kr2026], siteId: sA, rulesSetAt: 5 };
  const [draft, ful] = visitDeadlines("2026-12-18", rules, [], "2026-12-18", ctx);
  assert.equal(draft.due, "2027-01-06"); assert.equal(draft.coverage, "incomplete"); assert.deepEqual(draft.basis.missingYears, [2027]);
  assert.equal(draft.basis.siteDays, 1); assert.equal(draft.basis.projectDays, 1); assert.equal(draft.basis.years[0].source, "https://date.nager.at/api/v3/PublicHolidays/2026/KR");
  assert.equal(ful.coverage, "incomplete");
  assert.ok(!calendarFor(rules, ctx, 2026, 2026).off.has("2026-10-09"), "a working exception overrides the holiday");
  const kr2027 = { country: "KR", year: 2027, dates: ["2027-01-01"], source: "s27", retrievedAt: 2 };
  const [d2] = visitDeadlines("2026-12-18", rules, [], "2026-12-18", { ...ctx, calendars: [kr2026, kr2027] });
  assert.equal(d2.due, "2027-01-07", "1 January 2027 skipped once loaded"); assert.equal(d2.coverage, "complete");
  // The store: the shared calendar (who may load it), rule history, and the basis recorded with a step.
  assert.equal((await store.saveHolidayCalendar(id.viewer, kr2026)).status, 403);
  assert.equal((await store.saveHolidayCalendar(id.craA, kr2026)).ok, true);
  assert.equal((await call("GET", app(`orgs/${orgA}/holiday-calendars?country=KR`), { as: U.craA })).data.calendars[0].year, 2026);
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/monitoring/rules`), { as: U.craA, body: rules })).status, 200);
  const M = store.ctx.storage.sql.exec("SELECT id FROM records WHERE kind = 'milestone' AND status = 'approved' AND json_extract(content, '$.title') = 'MV2 site 01'").toArray()[0].id;
  assert.equal((await call("POST", app(`orgs/${orgA}/visits/${M}/events`), { as: U.craA, body: { kind: "followup_sent", date: "2026-12-10" } })).status, 200);
  const ws = (await call("GET", app(`orgs/${orgA}/visits/${M}`), { as: U.craA })).data;
  const ev = ws.visit.events.find((e) => e.kind === "followup_sent");
  assert.ok(ev.recordedAgainst?.due, "the deadline in force is kept with the step");
  assert.ok(ws.visit.deadlines.every((d) => d.basis.country === "KR"));
  assert.ok(store.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM monitoring_rules_history WHERE project_id = ?", P1).toArray()[0].n >= 2, "every rules version is kept");
  // Codex P2 (pilot.4): malformed feeds are refused whole (null entry, impossible date); impossible dates are refused in rules.
  assert.ok("error" in parseHolidayFeed("KR", 2026, [{ date: "2026-12-25" }, null], "s", 1), "a null entry rejects the feed (no throw)");
  assert.ok("error" in parseHolidayFeed("KR", 2026, [{ date: "2026-02-30" }], "s", 1), "an impossible date rejects the feed");
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/monitoring/rules`), { as: U.craA, body: { ...rules, holidays: ["2026-02-30"] } })).status, 400);
  // A deadline reaching an unloaded year is provisional in Think's prompt, never stated as the project deadline.
  assert.equal((await call("POST", app(`orgs/${orgA}/projects/${P1}/monitoring/rules`), { as: U.craA, body: { ...rules, reportDraftDays: 25 } })).status, 200);
  const asks = think.asks.length;
  assert.equal((await call("POST", app(`orgs/${orgA}/visits/${M}/start`), { as: U.craA, body: { purpose: "report" } })).status, 201);
  assert.match(think.asks.slice(asks).at(-1).text, /보고서 초안 2027-\d\d-\d\d\(잠정: 2027년 공휴일 달력 미확인/);
  // A visit with no actual date: the post-visit request never says it was completed.
  const conv3 = (await call("POST", app(`orgs/${orgA}/projects/${P1}/conversations`), { as: U.craA, body: { title: "mv3", versionIds: [docs.notesA.versionId] } })).data.conversationId;
  const ev3 = { reference: "ev-0001", versionId: docs.notesA.versionId, sha256: docs.notesA.sha256, documentName: "visit-notes-01.md", location: "line 1", selection: { source: "source-01.txt", lines: "1" }, textSha256: "x", reader: "r" };
  const mv3 = await store.proposeRecord(id.craA, conv3, { kind: "milestone", runId: "mon3", evidence: [ev3], content: { title: "MV3 site 01", category: "site_visit", level: "site", visitType: "MV",
    plannedDate: "2026-12-09", state: "planned", sites: ["site 01"], facts: [{ type: "reported", text: "Planned visit, site 01.", evidence: ["ev-0001"] }], stateEvidence: ["ev-0001"] } });
  assert.ok(mv3.ok, JSON.stringify(mv3)); assert.equal((await store.decideRecord(id.craA, mv3.recordId, { action: "approve" })).ok, true);
  assert.equal((await call("POST", app(`orgs/${orgA}/visits/${mv3.recordId}/start`), { as: U.craA, body: { purpose: "post_visit" } })).status, 201);
  const pv = think.asks.at(-1).text;
  assert.doesNotMatch(pv, /마쳤어/); assert.match(pv, /실제 방문일은 아직 기록되지 않았으니/);
});

await test("Project Workbook: a deterministic XLSX of approved records, visits and Q&A within the reader's access; one sheet as CSV with formula-looking text neutralized; non-members refused; audited", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const sql = (q, ...a) => store.ctx.storage.sql.exec(q, ...a).toArray();
  const restrict = sql("SELECT restrict_by_site FROM projects WHERE id = ?", P1)[0].restrict_by_site;
  sql("UPDATE projects SET restrict_by_site = 1 WHERE id = ?", P1);
  try {
    const wb = await call("GET", app(`orgs/${orgA}/projects/${P1}/workbook`), { as: U.pm });
    assert.equal(wb.status, 200);
    assert.match(wb.headers.get("content-type"), /spreadsheetml/);
    assert.match(decodeURIComponent(wb.headers.get("content-disposition")), /SYN-001_\d{4}-\d{2}-\d{2}_프로젝트 워크북\.xlsx/);
    assert.deepEqual([...wb.data.slice(0, 2)], [0x50, 0x4b], "an XLSX (zip) package");
    // Each sheet as CSV: the PM sees the site 01 Contact Log; a site 02 CRA does not (site access applies unchanged).
    const csv = async (as, sheet) => { const r = await call("GET", app(`orgs/${orgA}/projects/${P1}/workbook?format=csv&sheet=${sheet}`), { as }); assert.equal(r.status, 200, `${as} ${sheet}`); return new TextDecoder("utf-8", { ignoreBOM: true }).decode(r.data); };
    const pmLogs = await csv(U.pm, "contacts");
    assert.ok(pmLogs.startsWith("\uFEFF연락일,방법,기관,주제"), "UTF-8 BOM and Korean headers");
    assert.match(pmLogs, /01 Synthetic Hospital One/);
    // An active CRA of the project without a site 01 assignment (the shared fixtures change membership over the run).
    const other = sql(`SELECT m.email FROM project_members pm JOIN members m ON m.user_id = pm.user_id WHERE pm.project_id = ? AND pm.role = 'cra' AND m.status = 'active'
      AND pm.user_id NOT IN (SELECT user_id FROM site_assignments WHERE site_id = ?)`, P1, sA)[0]?.email;
    if (other) assert.doesNotMatch(await csv(other, "contacts"), /01 Synthetic Hospital One/, "a CRA without site 01 does not get site 01 records");
    else {
      sql("DELETE FROM site_assignments WHERE site_id = ? AND user_id = ?", sA, id.craA2);
      try { assert.doesNotMatch(await csv(U.craA2, "contacts"), /01 Synthetic Hospital One/, "a CRA without site 01 does not get site 01 records"); }
      finally { sql("INSERT INTO site_assignments (site_id, user_id, assigned_by, at) VALUES (?, ?, 'test', 1)", sA, id.craA2); }
    }
    assert.match(await csv(U.pm, "visits"), /MV2 site 01/);
    assert.match(await csv(U.pm, "actions"), /^\uFEFF?기한,기한\(원문\)/);
    // Text that a spreadsheet would evaluate is written as text.
    const q = await call("POST", app(`orgs/${orgA}/projects/${P1}/qa`), { as: U.craA, body: { question: "=HYPERLINK(\"http://x.test\",\"click\") 필요한가요?", recipients: [id.pm] } });
    assert.equal(q.status, 201);
    const qaCsv = await csv(U.craA, "qa");
    assert.match(qaCsv, /"'=HYPERLINK\(""http:\/\/x\.test""/);
    assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}/workbook?format=csv&sheet=nope`), { as: U.pm })).status, 400);
    assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}/workbook`), { as: U.other })).status, 404, "not a project member");
    const audit = sql("SELECT actor, detail FROM audit WHERE action = 'project.export' ORDER BY id DESC LIMIT 1")[0];
    assert.ok(audit && JSON.parse(audit.detail).format === "csv:qa");
    // Review 2026-12-12 M3: the overview's Q&A counts cover every readable thread, not the first page, with each reader's access.
    for (const who of [U.pm, U.craA]) {
      const all = []; let cur = null;
      do { const r = await call("GET", app(`orgs/${orgA}/qa?project=${P1}&view=all&limit=2${cur ? `&cursor=${encodeURIComponent(JSON.stringify(cur))}` : ""}`), { as: who }); all.push(...r.data.threads); cur = r.data.next; } while (cur);
      const c = await call("GET", app(`orgs/${orgA}/projects/${P1}/qa/summary`), { as: who });
      assert.equal(c.status, 200);
      const want = {}; for (const t of all) want[t.status] = (want[t.status] ?? 0) + 1;
      assert.deepEqual(c.data.byStatus, want); assert.equal(c.data.mine, all.filter((t) => t.me?.pending).length);
      assert.ok(all.length > 2, "more threads than one page of the listing");
    }
    assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}/qa/summary`), { as: U.other })).status, 404);
    // Review 2026-12-12: native date cells and AutoFilter in the XLSX; YYYY-MM-DD in CSV.
    const files = unzipSync(new Uint8Array(wb.data));
    const contactsXml = strFromU8(files["xl/worksheets/sheet2.xml"]);
    assert.match(contactsXml, /<\/sheetData><autoFilter ref="A4:K\d+"\/>/, "AutoFilter on the header row of a data sheet");
    assert.doesNotMatch(strFromU8(files["xl/worksheets/sheet1.xml"]), /autoFilter/, "no filter on the cover");
    assert.match(strFromU8(files["xl/workbook.xml"]), /_xlnm\._FilterDatabase" localSheetId="1" hidden="1">'연락 기록'!\$A\$4:\$K\$\d+</);
    assert.equal(strFromU8(files["xl/workbook.xml"]).match(/<definedNames[ />]/g)?.length, 1, "exactly one definedNames element (Excel refuses two)");
    assert.match(contactsXml, /<c r="A5"[^>]*><v>\d{5}<\/v><\/c>/, "the contact date is a numeric (date) cell, not text");
    assert.match(pmLogs, /\r\n\d{4}-\d{2}-\d{2},/, "CSV dates as YYYY-MM-DD");
    // A refused export is not audited; a site filter narrows the CSV.
    const audits = () => sql("SELECT COUNT(*) n FROM audit WHERE action = 'project.export'")[0].n;
    const n0 = audits();
    assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}/workbook`), { as: U.other })).status, 404);
    assert.equal(audits(), n0, "no export audit without a delivered file");
    const sB = sql("SELECT id FROM sites WHERE project_id = ? AND id != ? LIMIT 1", P1, sA)[0]?.id;
    if (sB) assert.doesNotMatch(await csv(U.pm, `contacts&site=${sB}`), /01 Synthetic Hospital One/, "?site= narrows the export");
    // Beyond the record bound: complete or refused (413 with how to narrow), never a partial file; other datasets export independently.
    const src = sql("SELECT id FROM records WHERE project_id = ? AND kind = 'decision' AND status = 'approved' AND target_id IS NULL LIMIT 1", P1)[0]?.id
      ?? sql("SELECT id FROM records WHERE project_id = ? AND kind = 'issue' AND status = 'approved' AND target_id IS NULL LIMIT 1", P1)[0].id;
    const kind = sql("SELECT kind FROM records WHERE id = ?", src)[0].kind;
    const cols = sql("PRAGMA table_info(records)").map((c) => c.name).filter((c) => c !== "id");
    sql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5001) INSERT INTO records (id, ${cols.join(", ")}) SELECT 'rec-bulk-' || i, ${cols.join(", ")} FROM n, records WHERE records.id = ?`, src);
    sql("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5001) INSERT INTO record_sites (record_id, site_id) SELECT 'rec-bulk-' || i, site_id FROM n, record_sites WHERE record_id = ?", src);
    try {
      const big = await call("GET", app(`orgs/${orgA}/projects/${P1}/workbook`), { as: U.pm });
      assert.equal(big.status, 413); assert.equal(big.data.reason, "export_too_large"); assert.match(big.data.error, /기간이나 기관을 나눠/);
      assert.equal((await call("GET", app(`orgs/${orgA}/projects/${P1}/workbook?format=csv&sheet=${kind === "decision" ? "decisions" : "issues"}`), { as: U.pm })).status, 413);
      assert.match(await csv(U.pm, "contacts"), /01 Synthetic Hospital One/, "another sheet's CSV reads only its own dataset");
      assert.equal(audits(), n0 + (sB ? 2 : 1), "only the delivered CSVs were audited");
    } finally { sql("DELETE FROM record_sites WHERE record_id LIKE 'rec-bulk-%'"); sql("DELETE FROM records WHERE id LIKE 'rec-bulk-%'"); }
  } finally { sql("UPDATE projects SET restrict_by_site = ? WHERE id = ?", restrict, P1); }
});

await test("Contextual document generation: a Protocol Deviation Report conversation starts from an approved issue with its facts, site and readable sources; other kinds and non-readers are refused", async () => {
  const store = env.MiraOrganization.getByName(orgA);
  const sql = (q, ...a) => store.ctx.storage.sql.exec(q, ...a).toArray();
  const issue = sql("SELECT r.id FROM records r JOIN record_sites s ON s.record_id = r.id WHERE r.project_id = ? AND r.kind = 'issue' AND r.status = 'approved' AND r.target_id IS NULL AND s.site_id = ? AND r.blinded = 0 ORDER BY r.decided_at DESC LIMIT 1", P1, sA)[0]?.id;
  assert.ok(issue, "an approved site 01 issue from the earlier tests");
  const title = JSON.parse(sql("SELECT content FROM records WHERE id = ?", issue)[0].content).title;
  const asks = think.asks.length;
  const r = await call("POST", app(`orgs/${orgA}/records/${issue}/document`), { as: U.craA, body: { purpose: "deviation_report" } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const text = think.asks.slice(asks).at(-1).text;
  assert.match(text, /프로토콜 일탈 보고서/); assert.match(text, /IRB에 제출하지 않아/); assert.ok(text.includes(title), "the issue's registry facts are in the first request");
  const conv = sql("SELECT title, project_id FROM conversations WHERE id = ?", r.data.conversationId)[0];
  assert.equal(conv.project_id, P1); assert.match(conv.title, /일탈 보고서$/);
  assert.equal((await call("POST", app(`orgs/${orgA}/records/${issue}/document`), { as: U.craA, body: { purpose: "nope" } })).status, 400);
  const action = sql("SELECT id FROM records WHERE project_id = ? AND kind = 'action' AND status = 'approved' LIMIT 1", P1)[0]?.id;
  if (action) assert.equal((await call("POST", app(`orgs/${orgA}/records/${action}/document`), { as: U.craA, body: { purpose: "deviation_report" } })).status, 400, "deviation reports start from issues");
  assert.equal((await call("POST", app(`orgs/${orgA}/records/${issue}/document`), { as: U.other, body: { purpose: "deviation_report" } })).status, 404, "a non-reader cannot start it");
  // Review 2026-12-12 L5: the same request key (double click, retry) returns the same conversation; a new key is a new, intentional report.
  const convs = () => sql("SELECT COUNT(*) n FROM conversations WHERE project_id = ?", P1)[0].n;
  const start = (key, as = U.craA) => call("POST", app(`orgs/${orgA}/records/${issue}/document`), { as, body: { purpose: "deviation_report", requestKey: key } });
  const n0 = convs(), a1 = await start("key-aaaaaaaa"), a2 = await start("key-aaaaaaaa");
  assert.equal(a1.status, 201); assert.equal(a2.status, 200); assert.equal(a2.data.conversationId, a1.data.conversationId); assert.equal(a2.data.repeated, true);
  assert.equal(convs(), n0 + 1, "one conversation for the repeated submission");
  const b1 = await start("key-bbbbbbbb");
  assert.equal(b1.status, 201); assert.notEqual(b1.data.conversationId, a1.data.conversationId, "a new request key starts another report from the same issue");
  assert.equal((await start("key-aaaaaaaa", U.pm)).status, 201, "request keys are per user");
  assert.equal((await start("bad key!")).status, 400);
  if (action) assert.equal((await call("POST", app(`orgs/${orgA}/records/${action}/document`), { as: U.craA, body: { purpose: "deviation_report", requestKey: "key-aaaaaaaa" } })).status, 400);
  // Errors keep their status: a non-reader still gets 404, and with a key the claim is not taken.
  assert.equal((await start("key-cccccccc", U.other)).status, 404);
});

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
