// S4 read-only fixture rehash (2026-12-04): global manifest, controls, frozen scopes, package manifests and sidecars, archives and every
// archive member against its package manifest. Never opens owner-only/. Starts nothing.  node runs/s4/rehash.mjs [fixture root]
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
const R = (process.argv[2] ?? "C:/Users/warwa/Documents/Mira-S4-Independent-2026-12-04").split(String.fromCharCode(92)).join("/");
const FROZEN = { fixtureManifest: "933c758674f6ae517917eae0cb1f9d0add3f1ec13a357fe9b9c96f58918d85c1", sealedScoringManifest: "41b620f5ab037dbb6836e10c93930f15a16c0b0477361e76dd8ade5c2f3feb2c" };
const sha = (b) => createHash("sha256").update(b).digest("hex");
let bad = 0; const note = (ok, m) => { if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${m}`); };
const gm = readFileSync(`${R}/s4-fixture-manifest.json`);
note(sha(gm) === FROZEN.fixtureManifest, `fixture manifest ${sha(gm).slice(0, 12)}… equals the frozen seal`);
const sealLine = readFileSync(`${R}/sealed-scoring-manifest.sha256`, "utf8").trim();
note(sealLine.startsWith(FROZEN.sealedScoringManifest), `sealed-scoring-manifest.sha256 records ${sealLine.slice(0, 12)}… for owner-only/sealed-scoring-manifest.json (frozen seal; the sealed file itself is not opened here)`);
const g = JSON.parse(gm.toString("utf8"));
for (const f of [...g.controls, ...g.frozen_files, ...g.package_manifest_files]) { const b = readFileSync(`${R}/${f.file}`); note(sha(b) === f.sha256 && b.length === f.bytes, `${f.file}`); }
let members = 0;
for (const [id, s] of Object.entries(g.scenarios)) {
  const pm = JSON.parse(readFileSync(`${R}/${s.manifest}`, "utf8"));
  const z = readFileSync(`${R}/${s.archive.file}`); note(sha(z) === s.archive.sha256 && z.length === s.archive.bytes, `${id}: archive`);
  const files = unzipSync(new Uint8Array(z)); const names = Object.keys(files).filter((n) => !n.endsWith("/")).map((n) => [n.replace(/^.*\//, ""), files[n]]);
  note(names.length === pm.members.length && pm.members.length === pm.member_count, `${id}: ${names.length} archive member(s), manifest ${pm.members.length}/${pm.member_count}`);
  for (const m of pm.members) { const e = names.find(([n]) => n === m.name); members++; note(!!e && sha(e[1]) === m.sha256 && e[1].length === m.bytes, `${id}: ${m.name}`); }
  const sc = readFileSync(`${R}/${s.scope_or_request.file}`); note(sha(sc) === s.scope_or_request.sha256, `${id}: scope ${s.scope_or_request.file}`);
}
console.log(`\n${bad ? "FAIL" : "PASS"}: ${Object.keys(g.scenarios).length} packages, ${members} members, ${bad} problem(s)`);
process.exit(bad ? 1 : 0);
