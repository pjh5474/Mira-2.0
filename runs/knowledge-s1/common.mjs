// Shared helpers for the Knowledge Stage 1 (PACE-LANTERN, QVA-462) read-only verification and evidence preservation. GET requests and R2/wrangler reads only.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
export const B = "https://mira-dev.warwarsn.workers.dev", D = "runs/knowledge-s1";
export const FROZEN = { manifestSha256: "86b1620c14422cf6d96813731a44c669c45f3484a96cb95e3ceeeb0ca1b6d9a6", criteriaDigestFileSha256: "3cce63650bd141c9c01a7fc955dfcd131a4f777a4ee411972390bb3df611904a" };
export const sha = (b) => createHash("sha256").update(b).digest("hex");
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
export const get = async (p, admin) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + (admin ? ad : st) } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return r.json(); };
export const getRaw = async (p) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + st } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return Buffer.from(await r.arrayBuffer()); };
/** Parse a sha256sum-style manifest ("<hash>  name" or "<hash> *name") or a JSON list/object of {name, sha256}. */
export function parseManifest(text) {
  const m = new Map(); const t = text.trim();
  if (t.startsWith("{") || t.startsWith("[")) {
    const j = JSON.parse(t); const arr = Array.isArray(j) ? j : j.members ?? j.files ?? Object.entries(j).map(([name, v]) => ({ name, sha256: typeof v === "string" ? v : v.sha256 }));
    for (const f of arr) if (f?.name && /^[0-9a-f]{64}$/.test(f.sha256 ?? "")) m.set(f.name, f.sha256);
    parseManifest.meta = { members: Array.isArray(j.members) ? j.members : null, target: j.target ?? null, scopeSha256: j.frozen_scope?.sha256 ?? null };
  } else for (const l of t.split(/\r?\n/)) { const x = /^([0-9a-f]{64})\s+\*?(.+?)\s*$/i.exec(l); if (x) m.set(x[2].replace(/^.*[\\/]/, ""), x[1].toLowerCase()); }
  return m;
}
export const argv = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
