export const JOBS = [];
export class LifecycleCapability {
  constructor(name) { this.name = name; this.lifecycle = { jobs: { push: async (j) => { JOBS.push(j); }, cancel: async () => {} } }; }
}
export const Lifecycle = { install() { const h = { use() { return h; }, jobs: { push: async (j) => { JOBS.push(j); }, cancel: async () => {} } }; return h; } };
