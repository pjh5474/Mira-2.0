// Fake harness: records calls; behaviour is set per test through globalThis.__harness.
export const CALLS = [];
export class ContainerHarness {
  constructor(opts) { this.opts = opts; }
  async submit(prompt, o) { CALLS.push(["submit", o?.operationId]); if (globalThis.__harness?.submitGate) await globalThis.__harness.submitGate; if (globalThis.__harness?.submitThrows) throw new Error(globalThis.__harness.submitThrows); }
  async abort(o) { CALLS.push(["abort", o?.operationId]); if (globalThis.__harness?.abortHangs) await new Promise(() => {}); if (globalThis.__harness?.abortGate) await globalThis.__harness.abortGate; if (globalThis.__harness?.abortWithdraws) globalThis.__harness.pending = (globalThis.__harness.pending ?? []).filter((p) => p.operationId !== o?.operationId); return true; }
  async stop() { CALLS.push(["stop"]); }
  async pending() { if (globalThis.__harness?.pendingHangs) await new Promise(() => {}); const q = globalThis.__harness?.pendingQueue; if (q?.length) { const next = q.shift(); if (next.gate) await next.gate; return next.value; } return globalThis.__harness?.pending ?? []; }
  session() { return { wait: async () => { if (globalThis.__harness?.waitGate) await globalThis.__harness.waitGate; return globalThis.__harness?.result ?? { status: "done" }; }, events: async () => ({ start() {}, stop: async () => {} }), messages: async () => globalThis.__harness?.messages ?? [] }; }
  async container() { if (globalThis.__harness?.containerHangs) await new Promise(() => {}); return { running: !!globalThis.__harness?.containerRunning, runtimeId: globalThis.__harness?.runtimeId }; }
  async messages() { return globalThis.__harness?.messages ?? []; }
}
export const claudeCode = () => ({ image: "stub", env: {} });
export const echoAgent = () => ({ image: "stub", env: {} });
export class ContainerEgress {}
