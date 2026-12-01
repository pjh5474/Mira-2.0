// Starts the real-SDK test worker locally (workerd via wrangler, local mode only) and gives tests a small client. No network, no model, no deploy.
import { unstable_dev } from "wrangler";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function start(vars = {}, persistTo) {
  const persist = persistTo ?? mkdtempSync(join(tmpdir(), "think-rt-"));
  const worker = await unstable_dev("scripts/think-rt/entry.ts", {
    config: "scripts/think-rt/wrangler.test.jsonc", local: true, persistTo: persist, ip: "127.0.0.1", port: 0,
    vars, experimental: { disableExperimentalWarning: true, disableDevRegistry: true, testMode: false, enableContainers: false }, logLevel: "error"
  });
  const post = async (path, body = {}) => (await worker.fetch(`http://t${path}`, { method: "POST", body: JSON.stringify(body) })).json();
  const get = async (path) => (await worker.fetch(`http://t${path}`)).json();
  let stopped;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  return {
    worker, post, get, sleep,
    script: (steps) => post("/t/script", { steps }),
    reset: () => post("/t/reset"),
    calls: () => get("/t/calls"),
    newCase: async () => { const id = `case-${crypto.randomUUID()}`; await post(`/t/case/${id}`, { create: true }); return id; },
    addFile: (id, name) => post(`/t/file/${id}`, { file: { name, sha256: [...name].map((c) => c.charCodeAt(0).toString(16)).join('').padEnd(64, '0').slice(0, 64) } }),
    ledger: (id) => get(`/t/ledger/${id}`),
    agent: (id, m, ...args) => post(`/t/agent/${id}?m=${m}`, { args }),
    until: async (f, ms = 20000) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error("timeout"); await sleep(250); } },
    persist,
    stop: () => (stopped ??= worker.stop())
  };
}
