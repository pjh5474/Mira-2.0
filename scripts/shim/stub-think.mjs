// Fake Think base class for testing ProjectAgent's own logic (gate, two-ledger reservation, settlement) without a model or Cloudflare.
export class Think {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.name = ctx.id.name; this.messages = []; }
  async submitMessages(messages, opts) { const h = globalThis.__think ?? (globalThis.__think = { submitted: [] }); if (h.throws) throw new Error(h.throws); h.submitted.push({ messages, opts }); return { submissionId: "sub-1", status: "queued" }; }
  async pendingApprovals() { return []; }
  async approveExecution() { return { approved: true }; }
  async rejectExecution() { return { rejected: true }; }
  async inspectSubmission() { return null; }
}
export const action = (config) => ({ config });
export const skills = { manifest: (m) => m };
