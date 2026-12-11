// tl-live-1: ownership, item links, milestones and Timeline live check on company-test (f82596d5), through the signed-in page (runs/nf-live-3/drive.mjs).
//   node runs/ia-live-1/flow.mjs <step> [args]   steps: sites | register | new <key> <title> [versionId] | ask <key> <text> | wait <key> | view <key>
//   | records <key> | decide <recordId> <json> | list [query-string] | evidence <recordId> <ref>
import { readFileSync, writeFileSync } from "node:fs";
import { app, ctl } from "../nf-live-3/ctl.mjs";
const S = new URL("./state.json", import.meta.url);
const state = (() => { try { return JSON.parse(readFileSync(S, "utf8")); } catch { return {}; } })();
const save = () => writeFileSync(S, JSON.stringify(state, null, 1));
const keep = (name, v) => writeFileSync(new URL(`./${name}.json`, import.meta.url), JSON.stringify(v, null, 1));
const ORG = "o-22c58508-b3bc-4cf5-a27e-099569b18fec", PROJECT = "p-32fa45aa-fd60-4022-bb1f-7a9b1c11bc02";
const call = async (m, p, b) => { const r = await app(m, p, b); return { status: r.status, data: r.json }; };
const o = (p) => `orgs/${ORG}/${p}`;
const [step, ...args] = process.argv.slice(2);
let out;
if (step === "sites") { const r = await call("GET", o(`projects/${PROJECT}`)); out = { status: r.status, sites: r.data.sites, role: r.data.me?.role, actions: r.data.me?.actions }; }
else if (step === "register") {
  const b64 = readFileSync(new URL(args[1], import.meta.url)).toString("base64");
  const r = await ctl("/eval", { expr: `
    const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), (c) => c.charCodeAt(0));
    const q = new URLSearchParams({ name: ${JSON.stringify(args[1].replace("./", ""))}, title: ${JSON.stringify(args[2] ?? args[1])}, ...(${JSON.stringify(args[0])} === "project" ? { scope: "project" } : { scope: "site", siteId: ${JSON.stringify(args[0])} }) });
    const r = await fetch("/api/app/orgs/${ORG}/projects/${PROJECT}/documents?" + q, { method: "PUT", credentials: "same-origin", headers: { "x-mira-app": "1" }, body: bytes });
    return { status: r.status, json: await r.json().catch(() => null) };` });
  state.docs = { ...(state.docs ?? {}), [args[1]]: r.json }; save(); out = r;
} else if (step === "new") {
  const [key, title, ...vids] = args;
  const r = await call("POST", o(`projects/${PROJECT}/conversations`), { title, versionIds: vids });
  state[key] = { conversationId: r.data.conversationId }; save(); out = r;
} else if (step === "ask") {
  const [key, text] = args; const k = `cl-${Date.now()}`;
  out = await call("POST", o(`conversations/${state[key].conversationId}/ask`), { text, key: k }); state[key].lastKey = k; save();
} else if (step === "wait") {
  const started = Date.now();
  for (;;) {
    const r = await call("GET", o(`conversations/${state[args[0]].conversationId}`));
    const last = r.data?.turns?.at(-1);
    if (!last) { await new Promise((res) => setTimeout(res, 5_000)); continue; }
    if (last && !["running", "queued", "pending", "streaming", "in_progress", "accepted"].includes(last.state)) { out = { state: last.state, seconds: Math.round((Date.now() - started) / 1000) }; break; }
    if (Date.now() - started > 1_200_000) { out = { state: "timeout" }; break; }
    await new Promise((res) => setTimeout(res, 10_000));
  }
} else if (step === "view") {
  const r = await call("GET", o(`conversations/${state[args[0]].conversationId}`)); keep(`${args[0]}-view`, r.data);
  out = { status: r.status, turns: r.data.turns?.map((t) => ({ state: t.state, notice: t.notice, reply: t.reply, citations: t.citations?.map((c) => [c.reference, c.status, c.documentName, c.location]) })) };
} else if (step === "records") { const r = await call("GET", o(`conversations/${state[args[0]].conversationId}/records`)); keep(`${args[0]}-records`, r.data); out = r; }
else if (step === "decide") { out = await call("POST", o(`records/${args[0]}/decision`), JSON.parse(args[1])); }
else if (step === "list") { const r = await call("GET", o(`projects/${PROJECT}/records${args[0] ? `?${args[0]}` : ""}`)); keep(`list-${(args[1] ?? "x")}`, r.data); out = { status: r.status, ids: r.data.records?.map((x) => [x.id, x.kind, x.state, x.revision, x.content.title ?? x.content.subject, x.sites.map((s) => s.label)]), next: r.data.next }; }
else if (step === "timeline") { const r = await call("GET", o(`projects/${PROJECT}/timeline${args[0] ? `?${args[0]}` : ""}`)); keep(`timeline-${args[1] ?? "x"}`, r.data); out = { status: r.status, entries: r.data.entries?.map((e) => [e.date, e.type === "record" ? `${e.dateKind} ${e.record.kind} ${e.record.title} [${e.record.state}]` : `${e.event} ${e.document.title}`]), next: r.data.next }; }
else if (step === "summary") { const r = await call("GET", o(`projects/${PROJECT}/timeline/summary`)); keep("summary", r.data); out = { status: r.status, today: r.data.today, counts: r.data.counts, milestones: r.data.milestones?.length }; }
else if (step === "owner") { out = await call("POST", o(`records/${args[0]}/owner`), JSON.parse(args[1])); }
else if (step === "me") { const r = await call("GET", "me"); out = r; }
else if (step === "history") { out = await call("GET", o(`records/${args[0]}/history`)); }
else if (step === "evidence") { out = await call("GET", o(`records/${args[0]}/evidence/${args[1]}`)); }
console.log(JSON.stringify(out, null, 1));
