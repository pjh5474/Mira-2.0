// kr-sol-1 Gate 1 read-only checks: permissions and conversation isolation (company-test, Product Echo). No model request, no write.
//   node runs/kr-sol-1/isolation.mjs      writes registry/isolation-2.json once
// registry/isolation.json is the first run: its member check read userId where the API returns user_id (a script error; the data showed one
// active owner). It is kept unchanged; isolation-2.json is the complete run with the corrected field.
import assert from "node:assert/strict";
import { app } from "../nf-live-3/ctl.mjs";
import { hasEvidence, operator, readEvidence, writeEvidence } from "./common.mjs";

const { orgId, projectId } = readEvidence("registry/registry.json");
const org = readEvidence("registry/org.json");
const { conversations } = readEvidence("conversations.json");
const out = { at: new Date().toISOString(), orgId, projectId, checks: [] };
const check = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`); };
assert(!hasEvidence("registry/isolation-2.json"), "Isolation checks were already recorded");

// Permissions of the signed-in owner in the evaluation organization.
const me = (await app("GET", "me")).json;
const membership = me.organizations.find((o) => o.id === orgId);
check("signed-in identity is a TEST user linked to the evaluation organization", me.environment === "TEST" && !!membership, membership ? { role: membership.role ?? membership.orgRole ?? null } : null);
const members = await app("GET", `orgs/${orgId}/members`);
const memberRows = members.json?.members ?? [];
check("the evaluation organization has exactly one member, its owner", members.status === 200 && memberRows.length === 1 && memberRows[0].user_id === org.userId && memberRows[0].org_role === "owner" && memberRows[0].status === "active",
  { status: members.status, count: memberRows.length });
const knowledge = await app("GET", `orgs/${orgId}/knowledge`);
check("Company Knowledge holds exactly the 10 registered families and is managed by the owner", knowledge.json?.documents?.length === 10 && knowledge.json?.manage === true, { families: knowledge.json?.documents?.length });

// Conversations: 26, neutral titles, empty, one case each, private to the creator.
const list = await app("GET", `orgs/${orgId}/projects/${projectId}/conversations`);
const listed = list.json?.conversations ?? [];
const ids = new Set(conversations.map((c) => c.conversationId));
check("the project lists exactly the 26 prepared conversations", list.status === 200 && listed.length === 26 && listed.every((c) => ids.has(c.id ?? c.conversationId)), { listed: listed.length });
check("titles are neutral (no arm, block or question)", listed.every((c) => /^kr-sol-1 conversation \d\d$/.test(c.title)), listed.map((c) => c.title).slice(0, 3));
check("every conversation has its own case", new Set(conversations.map((c) => c.caseId)).size === 26, { cases: new Set(conversations.map((c) => c.caseId)).size });
let empty = 0;
for (const c of conversations) {
  const v = await app("GET", `orgs/${orgId}/conversations/${c.conversationId}`);
  if (v.status === 200 && v.json.turns.length === 0 && v.json.sources.length === 0 && v.json.usage.think.runs === 0 && v.json.conversation.caseId === c.caseId) empty++;
}
check("every conversation is empty: no turn, no preselected source, no Think run", empty === 26, { empty });

// Cross-organization: the conversations and the evaluation knowledge are invisible from the owner's other organization.
for (const other of org.otherOrganizations) {
  const c = conversations[0];
  const cross = await app("GET", `orgs/${other}/conversations/${c.conversationId}`);
  check(`conversation not reachable through another organization (${other.slice(0, 10)}…)`, cross.status === 404 || cross.status === 403, { status: cross.status });
  const otherKnowledge = await app("GET", `orgs/${other}/knowledge`);
  const titles = JSON.stringify(otherKnowledge.json?.documents ?? []);
  check("the other organization's Company Knowledge does not contain the evaluation corpus", !/HCR-SOP|kr-sol-1|Controlled document register/.test(titles), { status: otherKnowledge.status, families: otherKnowledge.json?.documents?.length ?? null });
}

// Operator credentials: no access to Product case content.
const sample = conversations[0];
const studioCase = await operator(`/api/studio/cases/${sample.caseId}`, "studio");
const adminRequests = await operator(`/api/admin/think/${sample.caseId}/requests`);
const adminLedger = await operator(`/api/admin/ledger/${sample.caseId}`);
const studioList = await operator("/api/studio/cases", "studio");
const listedCases = (studioList.body?.cases ?? []).map((x) => x.id);
check("Studio and operator credentials are refused for a Product case", [studioCase.status, adminRequests.status, adminLedger.status].every((s) => s === 404),
  { studio: studioCase.status, requests: adminRequests.status, ledger: adminLedger.status });
check("the Studio case list does not contain the evaluation cases", !conversations.some((c) => listedCases.includes(c.caseId)), { studioCases: listedCases.length });

// The evaluation trace route is not served by the deployed Echo version (it is added by the candidate and gated on a Think experiment).
const trace = await app("GET", `orgs/${orgId}/conversations/${sample.conversationId}/trace`);
check("the trace route is not served under Echo", trace.status === 404, { status: trace.status });

out.allPassed = out.checks.every((c) => c.ok);
writeEvidence("registry/isolation-2.json", out);
assert(out.allPassed, "At least one isolation or permission check failed");
console.log(`All ${out.checks.length} checks passed.`);
