import { Miniflare } from "miniflare";
const mf = new Miniflare({ workers: [{
  name: "main", modules: true, compatibilityDate: "2026-11-06", compatibilityFlags: ["nodejs_compat"],
  script: `import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
export class Counter extends DurableObject { async inc(){ const n=(await this.ctx.storage.get("n"))??0; await this.ctx.storage.put("n",n+1); return n+1; } }
export default { async fetch(req, env){ const s=env.C.getByName("x"); const r = await env.AI.run("m", {a:1}); return Response.json({n: await s.inc(), r}); } }`,
  durableObjects: { C: { className: "Counter", useSQLite: true } },
  serviceBindings: { AI: { name: "fakeai", entrypoint: "FakeAI" } }
}, {
  name: "fakeai", modules: true, compatibilityDate: "2026-11-06",
  script: `import { WorkerEntrypoint } from "cloudflare:workers";
export class FakeAI extends WorkerEntrypoint { async run(model, inputs, options){ return { echoed: model, inputs }; } }
export default { fetch(){ return new Response("fakeai"); } }`
}]});
const r = await mf.dispatchFetch("http://x/"); console.log(r.status, await r.text());
await mf.dispose();
