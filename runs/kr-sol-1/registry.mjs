// kr-sol-1 registry preparation through the existing Product APIs (Product Echo; no model call, no AI Search call).
// The owner runs runs/nf-live-3/drive.mjs and signs in to company-test; every Product call is made by the signed-in page itself.
//   node runs/kr-sol-1/registry.mjs prepare --org <orgId>    register the 18 frozen fixtures into a fresh synthetic project
//   node runs/kr-sol-1/registry.mjs verify                   read the registry back; write registry.json and registry-snapshot.json
// The organization must hold no Company Knowledge before preparation, so discovery sees exactly this corpus. Within a document family the
// older version is registered first (the registry treats the highest sequence as current): K02 before K01, K13 before K12.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { app, ctl } from "../nf-live-3/ctl.mjs";
import { baseName, fixtureBytes, hasEvidence, manifest, plan, readEvidence, writeEvidence } from "./common.mjs";

const KINDS = { sop: "sop", working_file: "working_file", template: "template" };
const company = manifest.filter((d) => d.scope === "company");
const projectDocs = manifest.filter((d) => d.scope !== "company");
/** Company document families, oldest version first; the family title and applicability are the current version's. */
const families = [...new Set(company.map((d) => d.document))].map((document) => {
  const versions = company.filter((d) => d.document === document).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  assert.equal(versions.filter((v) => v.status === "current").length, 1, `${document} needs exactly one current version`);
  assert.equal(versions.at(-1).status, "current", `${document}: the current version must be the newest`);
  return { document, versions, current: versions.at(-1) };
});

async function product(method, path, body, expected = 200) {
  const r = await app(method, path, body);
  assert.equal(r.status, expected, `${method} ${path} returned HTTP ${r.status}: ${JSON.stringify(r.json).slice(0, 300)}`);
  return r.json;
}
/** A raw-byte PUT made by the signed-in page (the Product upload routes take the file as the request body). */
async function putBytes(path, params, bytes) {
  const r = await ctl("/eval", { expr: `
    const bytes = Uint8Array.from(atob(${JSON.stringify(bytes.toString("base64"))}), (c) => c.charCodeAt(0));
    const q = new URLSearchParams(${JSON.stringify(params)});
    const r = await fetch("/api/app/${path}?" + q, { method: "PUT", credentials: "same-origin", headers: { "x-mira-app": "1" }, body: bytes });
    let j = null; try { j = await r.json(); } catch {}
    return { status: r.status, json: j };` });
  assert.equal(r.status, 201, `PUT ${path} ${params.name}: HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`);
  return r.json;
}

async function prepare(orgId) {
  assert.match(orgId ?? "", /^o-[0-9a-f-]{36}$/, "--org <orgId> required");
  assert(!hasEvidence("registry/setup.json"), "Registry preparation already recorded");
  const who = await product("GET", "me");
  assert.equal(who.environment, "TEST");
  const knowledge = await product("GET", `orgs/${orgId}/knowledge`);
  assert.equal(knowledge.manage, true, "The signed-in user must manage Company Knowledge in this organization");
  assert.deepEqual(knowledge.documents, [], "Use an organization without Company Knowledge, so discovery sees exactly the frozen corpus");
  const { projectId } = await product("POST", `orgs/${orgId}/projects`, { name: "KST-204 (kr-sol-1 synthetic)", protocol: "KST-204", pmUserId: who.user.id }, 201);
  const setup = { orgId, projectId, at: new Date().toISOString(), registered: [] };
  writeEvidence("registry/setup.json", setup);
  const record = (doc, r) => {
    assert.equal(r.sha256, doc.sha256, `Registered digest differs for ${doc.id}`);
    setup.registered.push({ id: doc.id, documentId: r.documentId, versionId: r.versionId, sha256: r.sha256, size: r.size });
    writeEvidence("registry/setup.json", setup, { update: true });
  };
  for (const family of families) {
    let documentId;
    for (const doc of family.versions) {
      const params = { name: baseName(doc), effectiveFrom: doc.effectiveFrom, note: doc.changeNote ?? "", applicability: doc.applicability ?? "" };
      const r = documentId
        ? await putBytes(`orgs/${orgId}/knowledge/${documentId}/versions`, params, fixtureBytes(doc))
        : await putBytes(`orgs/${orgId}/knowledge`, { ...params, kind: KINDS[doc.kind], title: family.current.title }, fixtureBytes(doc));
      documentId ??= r.documentId;
      record(doc, r);
    }
  }
  for (const doc of projectDocs) record(doc, await putBytes(`orgs/${orgId}/projects/${projectId}/documents`, { name: baseName(doc), title: doc.title }, fixtureBytes(doc)));
  console.log(`Registered ${setup.registered.length} versions into project ${projectId}; no model request was sent.`);
}

async function verify() {
  const setup = readEvidence("registry/setup.json");
  const { orgId, projectId } = setup;
  const knowledge = await product("GET", `orgs/${orgId}/knowledge`);
  const docs = await product("GET", `orgs/${orgId}/projects/${projectId}/documents`);
  const project = await product("GET", `orgs/${orgId}/projects/${projectId}`);
  const versions = [];
  assert.equal(knowledge.documents.length, families.length, "Unexpected Company Knowledge documents");
  for (const family of families) {
    const entry = knowledge.documents.find((d) => d.versions.some((v) => v.sha256 === family.current.sha256));
    assert(entry, `${family.document} not registered`);
    assert(!entry.retired && entry.title === family.current.title && entry.kind === KINDS[family.current.kind] &&
      entry.applicability === family.current.applicability, `${family.document}: document metadata differs`);
    assert.equal(entry.versions.length, family.versions.length, `${family.document}: version count`);
    // versions arrive highest sequence first: the newest (current) version leads, then the older ones in order.
    [...family.versions].reverse().forEach((doc, i) => {
      const v = entry.versions[i];
      assert(v.seq === family.versions.length - i && v.sha256 === doc.sha256 && v.name === baseName(doc) && v.effectiveFrom === doc.effectiveFrom &&
        v.note === (doc.changeNote ?? ""), `${doc.id}: version ${i} differs (sequence, digest, name, effective date or note)`);
      versions.push({ id: doc.id, versionId: v.id, sha256: v.sha256 });
    });
  }
  assert.equal(docs.documents.length, projectDocs.length, "Unexpected project documents");
  for (const doc of projectDocs) {
    const entry = docs.documents.find((d) => d.version.sha256 === doc.sha256);
    assert(entry && entry.title === doc.title && entry.version.name === baseName(doc) && entry.kind === "source" && entry.scope === "project" &&
      !entry.blinded, `${doc.id}: project document differs`);
    versions.push({ id: doc.id, versionId: entry.version.id, sha256: entry.version.sha256 });
  }
  for (const r of setup.registered) assert(versions.some((v) => v.versionId === r.versionId && v.id === r.id), `${r.id}: read-back differs from registration`);
  const registry = { orgId, projectId, experiment: plan.experiment, namespace: plan.namespace, instance: plan.instance, versions };
  writeEvidence("registry/registry.json", registry);
  writeEvidence("registry/registry-snapshot.json", { at: new Date().toISOString(), project: project.project ?? null, knowledge: knowledge.documents, documents: docs.documents });
  const out = execFileSync(process.execPath, ["scripts/knowledge-rag-readiness.mjs", fileURLToPath(new URL("registry/registry.json", import.meta.url))], { encoding: "utf8" });
  writeEvidence("registry/index-plan.json", JSON.parse(out));
  console.log(`Registry verified: ${versions.length} versions, ${families.length} company families, ${projectDocs.length} project documents.`);
}

const [command, flag, value] = process.argv.slice(2);
if (command === "prepare" && flag === "--org") await prepare(value);
else if (command === "verify") await verify();
else throw new Error("usage: prepare --org <orgId> | verify");
