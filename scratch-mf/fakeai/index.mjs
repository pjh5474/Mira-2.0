import { WorkerEntrypoint } from "cloudflare:workers";
export class FakeAI extends WorkerEntrypoint { async run(model, inputs, options){ return { echoed: model, inputs }; } }
export default { fetch(){ return new Response("fakeai"); } };
