import { DurableObject } from "cloudflare:workers";
export class Counter extends DurableObject { async inc(){ const n=(await this.ctx.storage.get("n"))??0; await this.ctx.storage.put("n",n+1); return n+1; } }
export default { async fetch(req, env){ const s=env.C.getByName("x"); const r = await env.AI.run("m", {a:1}); return Response.json({n: await s.inc(), r}); } }
