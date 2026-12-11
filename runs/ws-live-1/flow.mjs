// ws-live-1: Document Workspace live check on company-test (product-pilot), through the signed-in page (runs/nf-live-3/drive.mjs).
//   node runs/ws-live-1/flow.mjs <step> [args]   Each step prints a compact JSON summary and saves the full responses under runs/ws-live-1/.
import { readFileSync, writeFileSync } from "node:fs";
import { app, ctl } from "../nf-live-3/ctl.mjs";
const S = new URL("./state.json", import.meta.url);
const state = (() => { try { return JSON.parse(readFileSync(S, "utf8")); } catch { return {}; } })();
const save = () => writeFileSync(S, JSON.stringify(state, null, 1));
const keep = (name, v) => writeFileSync(new URL(`./${name}.json`, import.meta.url), JSON.stringify(v, null, 1));
const ORG = "o-22c58508-b3bc-4cf5-a27e-099569b18fec", PROJECT = "p-32fa45aa-fd60-4022-bb1f-7a9b1c11bc02";
const call = async (m, p, b) => { const r = await app(m, p, b); return { status: r.status, data: r.json }; };
const o = (p) => `orgs/${ORG}/${p}`;
const upload = (conv, file, kind) => ctl("/eval", { expr: `return (async () => {
  const b64 = ${JSON.stringify(readFileSync(file).toString("base64"))};
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const q = new URLSearchParams({ name: ${JSON.stringify(file.split("/").pop())}, kind: ${JSON.stringify(kind)} });
  const r = await fetch("/api/app/orgs/${ORG}/conversations/${conv}/uploads?" + q, { method: "PUT", credentials: "same-origin", headers: { "x-mira-app": "1" }, body: bytes });
  return { status: r.status, json: await r.json().catch(() => null) };
})()` });
/** A paid start: show the contract (409), then start with its digest. */
async function start(path, body) {
  const first = await call("POST", path, { confirmPaid: true, ...body });
  if (first.status !== 409 || !first.data?.execution) return first;
  return call("POST", path, { confirmPaid: true, ...body, contractSha256: first.data.execution.sha256 });
}
const [step, ...args] = process.argv.slice(2);
const out = {};
if (step === "new") {
  const [key, title] = args;
  const r = await call("POST", o(`projects/${PROJECT}/conversations`), { title, versionIds: [] });
  state[key] = { conversationId: r.data.conversationId }; save(); Object.assign(out, r);
} else if (step === "view") {
  const r = await call("GET", o(`conversations/${state[args[0]].conversationId}`)); keep(`${args[0]}-view`, r.data);
  Object.assign(out, { status: r.status, sources: r.data.sources?.map((s) => [s.name, s.versionId, s.domain, s.role, s.excluded, s.required, s.template, (s.warnings ?? []).join("; ")]),
    turns: r.data.turns?.map((t) => [t.runId, t.state, (t.reply ?? "").slice(0, 300)]), proposals: r.data.proposals?.map((p) => ({ id: p.proposalId ?? p.runId, output: p.output, state: p.production?.state ?? p.state, draft: p.draft, files: p.files?.map((f) => f.name) })), usage: r.data.usage });
} else if (step === "find") {
  const r = await call("GET", o(`knowledge`)); const docs = await call("GET", o(`projects/${PROJECT}/documents`));
  Object.assign(out, { knowledge: r.data.documents?.map((d) => [d.title, d.kind, d.versions.map((v) => `${v.seq}:${v.id}:${v.name}`).join(",")]), project: docs.data.documents?.map((d) => [d.title, d.kind, d.version.id, d.version.name]) });
} else if (step === "connect") {
  const [key, vid] = args; Object.assign(out, await call("POST", o(`conversations/${state[key].conversationId}/sources`), { versionId: vid }));
} else if (step === "control") {
  const [key, vid, json] = args; Object.assign(out, await call("POST", o(`conversations/${state[key].conversationId}/sources/${vid}`), JSON.parse(json)));
  out.data = out.data?.sources?.map((s) => [s.name, s.excluded, s.required, s.template, (s.warnings ?? []).join("; ")]) ?? out.data;
} else if (step === "upload") {
  const [key, file, kind] = args; Object.assign(out, await upload(state[key].conversationId, file, kind ?? "source"));
} else if (step === "ask") {
  const [key, text] = args; Object.assign(out, await call("POST", o(`conversations/${state[key].conversationId}/ask`), { text, key: crypto.randomUUID() }));
} else if (step === "approve") {
  const [key, proposalId, sha] = args;
  const p = o(`conversations/${state[key].conversationId}/production/${proposalId}`);
  const first = await call("POST", p, { sha256: sha, reviewed: true, confirmPaid: true });
  keep(`${key}-contract-${proposalId}`, first.data);
  Object.assign(out, first.status === 409 && first.data?.execution ? await call("POST", p, { sha256: sha, reviewed: true, confirmPaid: true, contractSha256: first.data.execution.sha256 }) : first);
} else if (step === "workdoc") {
  const [key, vid] = args; const r = await call("POST", o(`conversations/${state[key].conversationId}/documents`), { versionId: vid });
  if (r.data?.versionId) { state[key].v1 = r.data.versionId; save(); } Object.assign(out, r);
} else if (step === "life") {
  const r = await call("GET", o(`versions/${args[0]}/lifecycle`)); keep(`life-${args[0]}`, r.data);
  Object.assign(out, { status: r.status, versions: r.data.versions?.map((v) => [v.seq, v.id, v.parentVersionId, v.name, v.sha256?.slice(0, 12), v.meta?.origin]), final: r.data.document?.finalVersionId,
    reviews: r.data.reviews?.map((x) => [x.versionId, x.runId, x.status, x.outcome, x.findingsStatus, x.findings?.length ?? null, x.findingsSha256?.slice(0, 12)]),
    revisions: r.data.revisions?.map((x) => [x.runId, x.baseVersionId, x.state, x.publishedVersionId, x.reason]) });
} else if (step === "findings") {
  const r = await call("GET", o(`versions/${args[0]}/lifecycle`)); const rv = r.data.reviews.find((x) => x.runId === args[1]);
  Object.assign(out, { sha: rv?.findingsSha256, findings: rv?.findings?.map((f) => ({ id: f.id, sev: f.severity, kind: f.kind, problem: f.problem, rec: f.recommendation, locs: f.affectedLocations })) });
} else if (step === "judge") {
  const [vid, scope] = args; Object.assign(out, await start(o(`versions/${vid}/judge`), scope ? { scope } : {}));
} else if (step === "revise") {
  const [vid, json] = args; Object.assign(out, await start(o(`versions/${vid}/revise`), JSON.parse(json)));
} else if (step === "final") {
  Object.assign(out, await call("POST", o(`versions/${args[0]}/final`), { final: true }));
} else if (step === "text") {
  const r = await call("GET", o(`versions/${args[0]}/review-text`)); keep(`text-${args[0]}`, r.data);
  Object.assign(out, { status: r.status, sha: r.data.sha256, text: r.data.parts?.map((p) => p.text).join("\n").slice(0, Number(args[1] ?? 4000)) });
} else if (step === "preview") {
  Object.assign(out, await ctl("/eval", { expr: `return (async () => { const r = await fetch("/api/app/${o(`versions/${args[0]}/preview`)}", { credentials: "same-origin", headers: { "x-mira-app": "1" } });
    return { status: r.status, type: r.headers.get("content-type"), sha: r.headers.get("x-mira-sha256"), bytes: (await r.arrayBuffer()).byteLength }; })()` }));
} else if (step === "nav") {
  await ctl("/nav", { url: args[0] }); await new Promise((r) => setTimeout(r, Number(args[2] ?? 6000)));
  Object.assign(out, await ctl("/shot", { file: new URL(`./${args[1]}.png`, import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1") }));
} else if (step === "eval") {
  Object.assign(out, { value: await ctl("/eval", { expr: "return " + args[0] }) });
} else throw new Error(`unknown step ${step}`);
console.log(JSON.stringify(out, null, 1).slice(0, Number(process.env.MAX ?? 6000)));
