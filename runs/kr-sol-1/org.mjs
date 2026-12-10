// kr-sol-1 Gate 1: a fresh evaluation organization on company-test (owner-approved 2026-12-10).
//   node runs/kr-sol-1/org.mjs create     operator bootstrap (POST /api/admin/product/orgs) with an owner invitation for the signed-in
//                                          identity, accepted by the signed-in page; writes registry/org.json (no email is stored or printed)
// Requires the signed-in browser driver (runs/nf-live-3/drive.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { app } from "../nf-live-3/ctl.mjs";
import { hasEvidence, writeEvidence } from "./common.mjs";

const BASE = "https://mira-company-test.miraculuscs.workers.dev";
const NAME = "kr-sol-1 evaluation (synthetic)";

async function create() {
  assert(!hasEvidence("registry/org.json"), "The evaluation organization was already created");
  const me = await app("GET", "me");
  assert.equal(me.status, 200, "Sign in first");
  assert.equal(me.json.environment, "TEST", "company-test only");
  assert(me.json.user?.id && me.json.email, "The signed-in identity has no Mira user or verified email");
  const before = me.json.organizations.map((o) => o.id);
  const token = readFileSync(join(homedir(), ".mira", "company-test", "admin-token"), "utf8").trim();
  const r = await fetch(`${BASE}/api/admin/product/orgs`, { method: "POST", signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ name: NAME, ownerEmail: me.json.email }) });
  const created = await r.json().catch(() => null);
  assert.equal(r.status, 201, `bootstrap HTTP ${r.status} ${JSON.stringify(created)}`);
  const record = { at: new Date().toISOString(), name: NAME, orgId: created.orgId, ownerInvitation: created.ownerInvitation, userId: me.json.user.id, otherOrganizations: before };
  writeEvidence("registry/org.json", record);
  const accept = await app("POST", `invitations/${created.orgId}/${created.ownerInvitation}/accept`, {});
  record.accept = { status: accept.status };
  writeEvidence("registry/org.json", record, { update: true });
  assert(accept.status >= 200 && accept.status < 300, `accept HTTP ${accept.status} ${JSON.stringify(accept.json)}`);
  const after = await app("GET", "me");
  const org = after.json.organizations.find((o) => o.id === created.orgId);
  assert(org, "The new organization is not linked to the signed-in user");
  const knowledge = await app("GET", `orgs/${created.orgId}/knowledge`);
  const projects = await app("GET", `orgs/${created.orgId}/projects`);
  record.readBack = { organization: org, knowledgeStatus: knowledge.status, knowledgeDocuments: knowledge.json?.documents?.length ?? null, manage: knowledge.json?.manage ?? null,
    projectsStatus: projects.status, projects: projects.json?.projects?.length ?? null };
  writeEvidence("registry/org.json", record, { update: true });
  assert.equal(knowledge.json?.documents?.length, 0, "The new organization must have no Company Knowledge");
  assert.equal(knowledge.json?.manage, true, "The owner must manage Company Knowledge");
  console.log(`Created ${created.orgId} (${NAME}); owner accepted; Company Knowledge empty; projects ${record.readBack.projects}.`);
}

const [command] = process.argv.slice(2);
if (command === "create") await create();
else throw new Error("usage: create");
