// Runs the Worker's own simulated-usage selfTest (src/studio/selftest.ts, normally POST /api/admin/selftest on a deployed Worker)
// against the REAL CaseLedger and DocumentAgent classes under Node with stubs. No Cloudflare, no model, no cost.
//   node --import ./scripts/shim/register.mjs scripts/test-selftest-shim.mjs
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const ROOT = process.env.MIRA_SRC_ROOT || process.cwd();
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);
const { CaseLedger } = await imp("src/studio/case.ts");
const { DocumentAgent } = await imp("src/agents/document-agent.ts");
const { selfTest } = await imp("src/studio/selftest.ts");

const store = () => { const m = new Map(); return { get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async (k) => m.delete(k), deleteAll: async () => m.clear() }; };
const R2 = { put: async () => {}, delete: async () => {}, get: async () => null, head: async () => null, list: async () => ({ objects: [], truncated: false }) };
// A Durable Object runs one storage-bound call at a time (input gates); plain Node would interleave concurrent async methods.
// Emulate that by queueing every method call per instance. Real DO concurrency is only verified by the DEPLOYED selftest.
const serialized = (obj) => { let tail = Promise.resolve(); return new Proxy(obj, { get(o, k) { const v = o[k]; if (typeof v !== "function") return v; return (...a) => { const r = tail.then(() => v.apply(o, a)); tail = r.catch(() => undefined); return r; }; } }); };
const ledgers = new Map(), agents = new Map();
const env = {
  MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_FILES: R2,
  CaseLedger: { getByName: (id) => { if (!ledgers.has(id)) ledgers.set(id, serialized(new CaseLedger({ storage: store(), id: { name: id } }, env))); return ledgers.get(id); } },
  DocumentAgent: { getByName: (id) => { if (!agents.has(id)) agents.set(id, new DocumentAgent({ id: { name: id }, storage: store(), waitUntil() {}, container: { running: false }, exports: { ContainerEgress: {} } }, env)); return agents.get(id); } }
};
const res = await selfTest(env);
for (const c of res.checks ?? res.results ?? []) console.log(`${c.pass ? "PASS" : "FAIL"}  ${c.name}`);
const list = res.checks ?? res.results ?? [];
const failed = list.filter((c) => !c.pass).length;
console.log(`\n${list.length - failed}/${list.length} selftest checks passed (simulated usage; real classes, stubbed platform)`);
process.exit(failed ? 1 : 0);
