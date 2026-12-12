// ADR-70: agent-driven knowledge discovery in a Product conversation, with the REAL ProjectAgent in workerd, a scripted model (FakeAI) and
// the test-only organization stand-in (FakeOrganization in entry.ts). The scripts stand in for the model's choices: these tests verify
// the discovery -> opening -> reading -> proposal interaction, its authorization records, version provenance and the Writer inputs. They
// are not evidence of agent reasoning or document quality. No network, no model, no deployment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { start } from "./harness.mjs";
import { modeVars } from "../lib/mode-vars.mjs";

const mode = { workspace: true, model: "openai/gpt-6-luna", byokAlias: "default", experimentId: "rt", capUsd: 0.30 };
// Product conversations run on Sol in company-test and Production (owner, 2026-12-12): the knowledge-search test, whose seven searches fill a
// large input, runs on Sol's input share. (The money-ceiling tests stay on Luna: the fake Sol stream reports no usage, so a settled Sol run
// keeps its $2.00 reservation, as unknown spend should, and a $4.00 case admits only two requests in the harness.)
const SOL_MODE = { workspace: true, model: "openai/gpt-6.2-sol", byokAlias: "default", experimentId: "rt", capUsd: 4.00 };
const tenant = { orgId: "o-1", projectId: "p-1", userId: "u-1", conversationId: "c-1", inputPrefix: "org/o-1/d/" };
const docx = Buffer.from("PK\u0003\u0004 synthetic binary template, not readable as text").toString("base64");
const v = (n) => `v-00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SOP_LABEL = "Company SOP: Monitoring follow-up SOP; version 2; effective 2026-12-01; applies to: all monitoring visits";
const DOCS = {
  notes: { versionId: v(1), name: "visit-2-notes-site-01.md", title: "Visit 2 notes, site 01", text: "Visit 2 on 2026-11-18 at site 01. Finding 1: subject 0105 signed ICF version 2 after version 3 was approved. Action: re-consent by 2026-12-02." },
  plan: { versionId: v(2), name: "monitoring-plan.md", title: "Monitoring Plan", text: "Follow-up letters are sent within 10 working days of each visit." },
  sop: { versionId: v(3), name: "sop-mon-01.md", title: "Monitoring follow-up SOP", domain: "company", knowledge: SOP_LABEL, text: "Follow-up letters list every open action with an owner and a due date." },
  letterTpl: { versionId: v(4), name: "company-follow-up-letter.docx", title: "Company follow-up letter", domain: "company", kind: "template", role: "template", base64: docx },
  protocol: { versionId: v(5), name: "protocol-syn-101.md", title: "Protocol SYN-101", text: "Section 10.1: subjects are re-consented on the current approved ICF before the next study procedure." },
  deviationSop: { versionId: v(6), name: "sop-qa-04-deviations.md", title: "Protocol deviation SOP", domain: "company", text: "Consent deviations are important deviations and are reported within 5 working days." },
  deviationForm: { versionId: v(7), name: "deviation-report-form.docx", title: "Deviation report form", domain: "company", kind: "template", role: "template", base64: docx },
  other: { versionId: v(8), name: "visit-1-notes-site-02.md", title: "Visit 1 notes, site 02", text: "Site 02 notes (unrelated)." },
  handoff: { versionId: v(9), name: "site-01-consent-handoff.md", title: "Site 01 consent handoff", text: "The site handoff lists the notice as pending. No outgoing correspondence is attached." },
  tracker: { versionId: v(10), name: "site-01-notice-tracker.md", title: "Site 01 notice tracker", text: "The notice tracker lists the same notice as sent. The dispatch address and underlying correspondence are unavailable." }
};
const folderOf = (orgId) => `k${createHash("sha256").update(orgId).digest("hex").slice(0, 16)}`;
const use = (name, args) => ({ kind: "tool", name, args });
const brief = (output, files, template) => ({ instructions: `Prepare ${output} from the inspected sources.`, output, files, template, previousProposal: null,
  requiredContent: [], requiredContentRationale: "A synthetic scripted brief; the scripted test checks inputs, not content." });

const VARS = { ...modeVars("think", mode), AI_GATEWAY_ID: "gw-rt", MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true" };
/** `resume`: reopen an existing conversation over the same persisted local state (a workerd restart); nothing is created or configured. */
test("kr-sol-1 trace: the transcript keeps each findDocuments query and result as identities; a rejected candidate is hybrid in activity and empty in the output", async (t) => {
  const scope = { ...tenant, orgId: `o-${v(22).slice(2)}`, projectId: `p-${v(23).slice(2)}` };
  const folder = folderOf(scope.orgId);
  const planKey = `${folder}/${DOCS.plan.versionId}-${createHash("sha256").update(DOCS.plan.text).digest("hex")}.md`;
  const staleKey = `${folder}/${DOCS.notes.versionId}-${"f".repeat(64)}.md`; // an indexed key whose digest the registry does not hold
  const run = async (key, query) => {
    const vars = { ...VARS, MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST", TEST_KNOWLEDGE_KEYS: JSON.stringify([key]) };
    const c = await conversation(t, { vars, scope });
    const { json } = await c.turn("Find it.", [use("findDocuments", { query }), { kind: "text", text: "Done." }]);
    const tools = (await c.h.agent(c.id, "transcript", 30)).flatMap((m) => m.tools).filter((x) => x.name === "findDocuments");
    const activity = (await c.history())[0].activity.filter((a) => a.tool === "knowledgeSearch");
    return { json: json[0], tools, activity };
  };
  const accepted = await run(planKey, "buried timing clause");
  assert.equal(accepted.tools.length, 1);
  assert.equal(JSON.parse(accepted.tools[0].input).query, "buried timing clause");
  assert.deepEqual(accepted.tools[0].output, { contentSearch: "hybrid", total: accepted.json.total, truncated: false, versionIds: accepted.json.documents.map((d) => d.versionId) });
  assert.deepEqual(accepted.tools[0].output.versionIds, [DOCS.plan.versionId]);
  assert.match(accepted.activity[0].detail, /^hybrid \d+ms$/);
  assert.doesNotMatch(JSON.stringify(accepted.tools[0].output), /title|never expose|sha256/);
  const rejected = await run(staleKey, "site visit notes");
  assert.equal(rejected.json.contentSearch, "empty");
  assert.equal(rejected.tools[0].output.contentSearch, "empty");
  assert.match(rejected.activity[0].detail, /^hybrid \d+ms$/, "the search returned the candidate; the registry refused it");
  assert.ok(!rejected.tools[0].output.versionIds.includes(DOCS.notes.versionId) || rejected.json.documents.some((d) => d.versionId === DOCS.notes.versionId),
    "a refused candidate appears only if the metadata words match it");
});

async function conversation(t, { selected = [], persist, resume, vars = VARS, scope = tenant } = {}) {
  const h = await start(vars, persist);
  t.after(() => h.stop());
  const id = resume?.id ?? `case-${crypto.randomUUID()}`;
  if (!resume) {
    await h.post(`/t/org-case/${id}`, { tenant: scope });
    for (const d of selected) assert.deepEqual(await h.post(`/t/org-file/${id}`, { ...d, origin: "user" }), { ok: true });
    await h.post(`/t/org/${scope.orgId}?m=configure`, { args: [{ refuseFrom: null, catalog: Object.values(DOCS) }] });
  }
  let turns = resume?.turns ?? 0;
  const turn = async (text, steps) => {
    const before = (await h.calls()).length;
    await h.script(steps);
    const a = await h.agent(id, "ask", text, `k${++turns}`, "workspace");
    assert.equal(a.accepted, true, JSON.stringify(a));
    await h.until(async () => { const r = (await h.ledger(id)).runs.filter((x) => x.role === "think"); return r.length === turns && r.every((x) => x.settled); });
    const calls = (await h.calls()).slice(before);
    const outputs = calls.at(-1).inputs.body.input.filter((i) => i.type === "function_call_output").map((i) => i.output);
    return { calls, outputs, json: outputs.map((o) => { try { return JSON.parse(o); } catch { return o; } }) };
  };
  /**
   * A turn without known usage (a provider failure or a missing usage report). Its terminal state is returned before and after the
   * operator reconciliation that the budget requires before this conversation accepts another request (PF-06).
   */
  const ended = async (text, steps) => {
    await h.script(steps);
    const key = `k${++turns}`;
    const a = await h.agent(id, "ask", text, key, "workspace");
    assert.equal(a.accepted, true, JSON.stringify(a));
    const before = await h.until(async () => { const r = await h.agent(id, "workspaceRequest", key); return r && r.state !== "in_progress" && !r.settling ? r : null; });
    await h.script([{ kind: "text", text: "must not be used" }]);
    const blocked = await h.agent(id, "ask", "blocked", `${key}-blocked`, "workspace");
    assert.equal(blocked.accepted, false, "unknown usage blocks the conversation until it is reconciled");
    await h.reset();
    const reconciled = await h.agent(id, "reconcileRequest", { runId: a.thinkRunId, costUsd: 0.001, reason: "synthetic operator reconciliation for N1", evidence: "local scripted provider log" });
    assert.equal(reconciled.ok, true, JSON.stringify(reconciled));
    return { before, after: await h.agent(id, "workspaceRequest", key) };
  };
  return { h, id, turn, ended, turns: () => turns, org: () => h.post(`/t/org/o-1?m=calls`, { args: [] }), proposals: () => h.post(`/t/ledger-proposals/${id}`, {}),
    history: () => h.agent(id, "workspaceHistory") };
}

test("Knowledge RAG: existing discovery yields only approved registry metadata and falls back after errors and quota", async (t) => {
  const scope = { ...tenant, orgId: `o-${v(20).slice(2)}`, projectId: `p-${v(21).slice(2)}` };
  const folder = folderOf(scope.orgId);
  const planKey = `${folder}/${DOCS.plan.versionId}-${createHash("sha256").update(DOCS.plan.text).digest("hex")}.md`;
  // Another organization's folder (dropped by the adapter) and a digest the registry does not hold (dropped by the registry).
  const vars = { ...VARS, ...modeVars("think", SOL_MODE), MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST",
    TEST_KNOWLEDGE_KEYS: JSON.stringify([planKey, planKey, `${folderOf("o-other")}/${DOCS.notes.versionId}-${createHash("sha256").update(DOCS.notes.text ?? "").digest("hex")}.md`,
      `${folder}/${DOCS.notes.versionId}-${"f".repeat(64)}.md`]),
    // 2026-12-11: the accepted version's chunk is returned as a passage with its page hint; rejected candidates' text never is.
    TEST_KNOWLEDGE_TEXT: JSON.stringify({ [planKey]: "# plan.md\n## Metadata\n- Title=x\n\n## Contents\n### Page 3\nThe buried timing clause applies to visit 2." }) };
  const c = await conversation(t, { vars, scope });
  const { json } = await c.turn("Find the plan.", [
    use("findDocuments", { query: "buried timing clause" }),
    use("findDocuments", { query: "offline route" }),
    use("findDocuments", { query: "Monitoring Plan" }), use("findDocuments", { query: "Monitoring Plan" }), use("findDocuments", { query: "Monitoring Plan" }),
    use("findDocuments", { query: "Monitoring Plan" }), use("findDocuments", { query: "Monitoring Plan" }),
    { kind: "text", text: "Discovery results received." },
  ]);
  assert.equal(json[0].contentSearch, "hybrid");
  assert.deepEqual(json[0].documents.map((d) => d.versionId), [DOCS.plan.versionId]);
  assert.doesNotMatch(JSON.stringify(json[0]), /never expose|sha256|scoring_details|Metadata/);
  assert.deepEqual(json[0].documents[0].passages, [{ text: "[p.3]\nThe buried timing clause applies to visit 2.", pages: [3], clipped: false },
    { text: "[p.3]\nThe buried timing clause applies to visit 2.", pages: [3], clipped: false }]);
  assert.match(json[0].note, /navigation aids with page hints/);
  assert.equal(json[1].contentSearch, "unavailable");
  // MAX_KNOWLEDGE_SEARCHES (6 since 2026-12-11) counts attempts, including the unavailable one: searches 3-6 run, the 7th is refused.
  for (const i of [2, 3, 4, 5]) assert.equal(json[i].contentSearch, "hybrid", `search ${i + 1}`);
  assert.equal(json[6].contentSearch, "limit");
  assert.ok(json[6].documents.some((d) => d.versionId === DOCS.plan.versionId));
  assert.deepEqual((await c.h.ledger(c.id)).files, []);
  const searches = (await c.history())[0].activity.filter((activity) => activity.tool === "knowledgeSearch");
  assert.equal(searches.length, 6);
  assert.match(searches[0].detail, /^hybrid \d+ms$/, "the Product view keeps the search state for the rejected-candidate distinction");
  assert.match(searches[1].detail, /^unavailable \d+ms$/);
  // 2026-12-13: each query sent is a known-cost utility entry on the envelope ledger at the list price; the refused 7th sends none.
  const envelope = await c.h.ledger(`experiment-${vars.MIRA_THINK_EXPERIMENT_ID ?? "rt"}`).catch(() => null);
  const booked = (envelope?.runs ?? []).filter((r) => r.role === "utility" && r.label.startsWith("knowledge-search:"));
  assert.equal(booked.length, 6, "six queries sent, six entries");
  assert.ok(booked.every((r) => r.settled && !r.unreconciled && r.spentUsd === 0.00075), "settled at the hybrid query price, known");
});

test("Scenario A: a Follow-up Letter without selected documents: Mira finds, opens and reads the sources and proposes with only the files the letter needs", async (t) => {
  const c = await conversation(t);
  const { calls, outputs, json } = await c.turn("Prepare the follow-up letter for visit 2 at site 01.", [
    use("findDocuments", { query: "visit 2 follow-up letter" }),
    use("openDocument", { versionId: DOCS.notes.versionId }), use("openDocument", { versionId: DOCS.sop.versionId }), use("openDocument", { versionId: DOCS.letterTpl.versionId }),
    use("read", { path: "source-01.txt" }), use("read", { path: "source-02.txt" }),
    use("proposeDocument", brief("follow-up-letter-visit-2.docx", [DOCS.notes.name, DOCS.sop.name, DOCS.letterTpl.name], DOCS.letterTpl.name)),
    { kind: "text", text: "Brief saved for your review." }]);
  // The product instructions and the discovery tools; never the Studio prompt.
  const body = JSON.stringify(calls[0].inputs.body);
  assert.match(body, /assistant of a clinical research associate/); assert.ok(!body.includes("You are Mira for one synthetic clinical study"));
  assert.match(body, /Check applicable procedure versions and source locations/);
  const proposalTool = calls[0].inputs.body.tools.find((tool) => tool.name === "proposeDocument");
  assert.match(proposalTool.description, /trigger, calendar, responsible role and any condition/);
  assert.match(proposalTool.description, /belongs in the document, in internal notes or in a separate deliverable/);
  assert.deepEqual(calls[0].inputs.body.tools.map((x) => x.name).filter((n) => /Documents?$/.test(n)).sort(), ["findDocuments", "openDocument", "proposeDocument"]);
  // The catalog answer is metadata; the openings give the paths; the reads return the content.
  const [found, notes, sop, tpl, read1, read2, proposed] = json;
  assert.ok(found.documents.some((d) => d.versionId === DOCS.notes.versionId) && /metadata only/.test(found.note));
  assert.equal(notes.path, "source-01.txt"); assert.equal(notes.connected, "now"); assert.equal(sop.path, "source-02.txt"); assert.equal(sop.label, SOP_LABEL);
  assert.equal(tpl.path, undefined); assert.match(tpl.note, /can be given to the Writer/);
  assert.ok(outputs[4].includes("re-consent by 2026-12-02") && outputs[5].includes("owner and a due date"), JSON.stringify([read1, read2]).slice(0, 300));
  assert.ok(proposed.proposalId, JSON.stringify(proposed).slice(0, 400));
  // The Writer receives the files chosen for this letter, pinned by digest; nothing was designated; unopened catalog documents are absent.
  const [p] = await c.proposals();
  assert.deepEqual(p.files.map((f) => f.name), [DOCS.notes.name, DOCS.sop.name, DOCS.letterTpl.name]);
  // P1: the brief records every source connected when it was saved (here the same three), the basis of the draft's access scope.
  assert.deepEqual(p.context.map((f) => f.name), [DOCS.notes.name, DOCS.sop.name, DOCS.letterTpl.name]);
  assert.ok(p.files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256)) && !(p.designated ?? []).length);
  // Each connection is recorded once with its version (origin agent); opening is audited as opening; inspection comes from the reads.
  const files = (await c.h.ledger(c.id)).files;
  assert.deepEqual(files.map((f) => [f.name, f.versionId, f.origin]), [[DOCS.notes.name, DOCS.notes.versionId, "agent"], [DOCS.sop.name, DOCS.sop.versionId, "agent"],
    [DOCS.letterTpl.name, DOCS.letterTpl.versionId, "agent"]]);
  const org = await c.org();
  assert.deepEqual(org.filter((x) => x.call === "attachSource").map((x) => x.versionId), [DOCS.notes.versionId, DOCS.sop.versionId, DOCS.letterTpl.versionId]);
  assert.deepEqual(org.filter((x) => x.call === "record").map((x) => [x.detail.versionId, x.detail.access]), [[DOCS.notes.versionId, "text_staged"], [DOCS.sop.versionId, "text_staged"]]);
  const [turn] = await c.history();
  assert.deepEqual(turn.sources.map((s) => [s.name, s.consulted]), [[DOCS.notes.name, true], [DOCS.sop.name, true], [DOCS.letterTpl.name, false]]);
  assert.deepEqual(turn.activity.filter((a) => a.tool === "openDocument").map((a) => a.detail), [DOCS.notes.name, DOCS.sop.name, DOCS.letterTpl.name]);
});

test("Scenarios B and C: monitoring preparation without a Writer run, then a protocol-deviation assessment and a report; earlier versions and the saved brief stay fixed", async (t) => {
  const c = await conversation(t, { selected: [DOCS.plan] });
  // B: conversational preparation. The user's selection is starting context (selectedByUser); Mira finds the visit notes itself.
  const b = await c.turn("What should I prepare for the next monitoring visit at site 01?", [
    use("read", { path: "sources.txt" }), use("openDocument", { versionId: DOCS.plan.versionId }), use("findDocuments", { query: "site 01 visit notes" }),
    use("openDocument", { versionId: DOCS.notes.versionId }), use("read", { path: "source-01.txt" }), use("read", { path: "source-02.txt" }),
    { kind: "text", text: "Prepare the re-consent check for subject 0105 and the follow-up letter timeline." }]);
  assert.match(b.outputs[0], /selectedByUser/); assert.match(b.outputs[0], /monitoring-plan\.md/);
  assert.ok(!b.outputs[0].includes("source-01.txt"), "the catalog suggests no path before opening");
  assert.equal(b.json[1].connected, "earlier"); assert.equal(b.json[3].connected, "now");
  assert.deepEqual(await c.proposals(), [], "no document work was proposed");
  // C: the conversation turns to a deviation assessment and a report. Earlier connections are listed (openedByMira); the protocol and the
  // deviation SOP are found now; the report brief names only what it needs (not the monitoring plan).
  const cc = await c.turn("Subject 0105 was consented on the old ICF. Is that a protocol deviation? If so, prepare the deviation report.", [
    use("read", { path: "sources.txt" }), use("findDocuments", { query: "protocol deviation consent" }),
    use("openDocument", { versionId: DOCS.notes.versionId }), use("openDocument", { versionId: DOCS.protocol.versionId }),
    use("openDocument", { versionId: DOCS.deviationSop.versionId }), use("openDocument", { versionId: DOCS.deviationForm.versionId }),
    use("read", { path: "source-02.txt" }), use("read", { path: "source-03.txt" }), use("read", { path: "source-04.txt" }),
    use("proposeDocument", brief("deviation-report-0105.docx", [DOCS.notes.name, DOCS.protocol.name, DOCS.deviationSop.name, DOCS.deviationForm.name], DOCS.deviationForm.name)),
    use("openDocument", { versionId: DOCS.letterTpl.versionId }),
    { kind: "text", text: "This is an important deviation; the report brief is ready for your review." }]);
  assert.match(cc.outputs[0], /openedByMira/);
  assert.equal(cc.json[2].path, "source-02.txt", "an earlier connection keeps its catalog position and is opened again in this turn");
  assert.ok(cc.outputs[7].includes("Section 10.1") && cc.outputs[8].includes("important deviations"));
  const proposals = await c.proposals();
  assert.equal(proposals.length, 1);
  assert.deepEqual(proposals[0].files.map((f) => f.name), [DOCS.notes.name, DOCS.protocol.name, DOCS.deviationSop.name, DOCS.deviationForm.name]);
  // Provenance: each turn's booked catalog keeps the versions it had (turn 1: two; turn 2: grew to seven while it ran). A version opened
  // after the brief was saved is connected, but the saved brief and its pinned inputs are unchanged.
  const [t1, t2] = await c.history();
  assert.deepEqual(t1.sources.map((s) => s.name), [DOCS.plan.name, DOCS.notes.name]);
  assert.deepEqual(t2.sources.map((s) => s.name), [DOCS.plan.name, DOCS.notes.name, DOCS.protocol.name, DOCS.deviationSop.name, DOCS.deviationForm.name, DOCS.letterTpl.name]);
  assert.equal((await c.proposals())[0].sha256, proposals[0].sha256);
  // P1: the brief's context is every source connected when it was saved (the Monitoring Plan included, the later company template not).
  assert.deepEqual(proposals[0].context.map((f) => f.name), [DOCS.plan.name, DOCS.notes.name, DOCS.protocol.name, DOCS.deviationSop.name, DOCS.deviationForm.name]);
  assert.ok(!proposals[0].files.some((f) => f.name === DOCS.letterTpl.name || f.name === DOCS.plan.name));
});

test("ADR-70 boundaries: catalog-only, unknown and refused versions are never staged; a refused opening is not recorded as opened", async (t) => {
  const c = await conversation(t);
  const r = await c.turn("Check the site 01 notes.", [
    use("openDocument", { versionId: v(99) }), use("read", { path: "source-01.txt" }),
    use("findDocuments", {}), use("openDocument", { versionId: DOCS.notes.versionId }),
    { kind: "text", text: "ok" }]);
  assert.equal(r.json[0].error, "not_available"); assert.ok(!r.outputs[1].includes("Visit 2"), "a path was readable without an opening");
  assert.equal(r.json[2].documents.length, Object.keys(DOCS).length);
  assert.equal(r.json[3].path, "source-01.txt");
  assert.deepEqual((await c.h.ledger(c.id)).files.map((f) => f.versionId), [DOCS.notes.versionId], "the catalog search connected nothing");
  // A revocation during an opening: the authorization is refused, nothing is staged, recorded or audited as opened.
  await c.h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: (await c.org()).filter((x) => x.call === "agentAccess" || x.call === "attachSource").length + 3 }] });
  const s = await c.turn("And the protocol?", [use("openDocument", { versionId: DOCS.protocol.versionId }), use("read", { path: "source-02.txt" }), { kind: "text", text: "ok" }]);
  assert.equal(s.json[0].error, "open_refused", JSON.stringify(s.json[0]));
  assert.ok(!s.outputs[1].includes("Section 10.1"));
  const org = await c.org();
  assert.equal(org.filter((x) => x.call === "record" && x.detail.versionId === DOCS.protocol.versionId).length, 0);
  assert.equal(org.filter((x) => x.call === "recordAgentUse" && x.keys.some((k) => k.includes(DOCS.protocol.name))).length, 0);
});

test("Slice 3: evidence-first clarification retains several attributed turns for the first proposal and leaves its authority fixed", async (t) => {
  const c = await conversation(t);
  const objective = "Prepare a Site 01 review draft about the consent finding and applicable notification.";
  const audience = "Use an internal PM review draft. I recall that the relevant email was sent.";
  const disposition = "The site rule is unavailable. Proceed with a limited draft and leave notification and classification unresolved.";
  const first = await c.turn(objective, [
    use("findDocuments", { query: "consent notification procedure" }),
    use("openDocument", { versionId: DOCS.notes.versionId }), use("read", { path: "source-01.txt" }),
    use("openDocument", { versionId: DOCS.protocol.versionId }), use("read", { path: "source-02.txt" }),
    { kind: "text", text: "The visit note is not enough to establish notification. Who will review the draft, and can you provide the correspondence?" }
  ]);
  const prompt = JSON.stringify(first.calls[0].inputs.body);
  assert.match(prompt, /ask for the applicable document/);
  assert.match(prompt, /supported review draft/);
  assert.match(prompt, /require a separate approval/);
  assert.match(first.outputs[2], /subject 0105/);
  assert.deepEqual(await c.proposals(), []);

  const review = await c.turn(audience, [
    use("openDocument", { versionId: DOCS.deviationSop.versionId }), use("read", { path: "source-03.txt" }),
    use("openDocument", { versionId: DOCS.handoff.versionId }), use("read", { path: "source-04.txt" }),
    use("openDocument", { versionId: DOCS.tracker.versionId }), use("read", { path: "source-05.txt" }),
    { kind: "text", text: "The site handoff says pending and the tracker says sent. Without the dispatch evidence I cannot confirm notification. The SOP describes a reporting clock, but the applicable site procedure is unavailable. An internal draft can flag both and leave classification to an authorized reviewer." }
  ]);
  assert.match(review.outputs[3], /notice as pending/);
  assert.match(review.outputs[5], /notice as sent/);
  const [initial, answer] = await c.history();
  const instructions = `${objective} Audience: internal PM. User statement (turn ${answer.runId}): the user recalls an email was sent. The site handoff says pending and the tracker says sent. Dispatch evidence and the site procedure are unavailable. Leave classification and notification unresolved. The user requested a limited draft.`;
  const proposal = { ...brief("consent-review.docx", [DOCS.notes.name, DOCS.protocol.name, DOCS.deviationSop.name, DOCS.handoff.name, DOCS.tracker.name], null), instructions,
    requiredContent: [{ item: "Classification", basis: "owner_reserved" }],
    requiredContentRationale: undefined };
  const final = await c.turn(disposition, [
    use("read", { path: "sources.txt" }),
    use("openDocument", { versionId: DOCS.notes.versionId }), use("read", { path: "source-01.txt" }),
    use("proposeDocument", proposal),
    { kind: "text", text: "A limited draft is ready for approval. Notification and classification are unresolved." }
  ]);
  const base = final.calls[0].inputs.body.input;
  assert.deepEqual(base.filter((message) => message.role === "user").map((message) => JSON.stringify(message)).filter((text) => [objective, audience, disposition].some((item) => text.includes(item))).length, 3);
  const history = JSON.stringify(base);
  assert.ok(history.indexOf(objective) < history.indexOf(audience) && history.indexOf(audience) < history.indexOf(disposition));
  assert.match(history, new RegExp(initial.runId));
  assert.match(history, new RegExp(answer.runId));
  assert.match(history, /Previously consulted versions/);
  assert.match(history, new RegExp(DOCS.notes.versionId));
  assert.match(final.outputs[0], /visit-2-notes-site-01/);
  const [saved] = await c.proposals();
  assert.equal(saved.instructions, instructions);
  assert.equal(saved.request.sha256, createHash("sha256").update(disposition).digest("hex"));
  assert.deepEqual((await c.h.ledger(c.id)).runs.filter((run) => run.role === "writer"), []);

  const amendment = await c.turn("Change the saved proposal using my earlier recollection as verification.", [
    use("proposeDocument", { ...proposal, previousProposal: saved.runId }),
    { kind: "text", text: "That proposal still has its original scope and approval." }
  ]);
  const next = JSON.stringify(amendment.calls[0].inputs.body.input);
  // ADR-81: history continues after a proposal is approvable; the proposal's authority is fixed by its digest, not by what the model sees.
  assert.ok(next.includes(audience) && next.includes(disposition), "native history continues after the first approvable proposal");
  assert.equal(amendment.json[0].error, "prior_draft_unavailable");
  assert.deepEqual(await c.proposals(), [saved]);

  const other = `case-${crypto.randomUUID()}`;
  await c.h.post(`/t/org-case/${other}`, { tenant: { ...tenant, conversationId: "c-2" } });
  await c.h.script([{ kind: "text", text: "No prior clarification in this conversation." }]);
  const otherTurn = await c.h.agent(other, "ask", "What is my current task?", "k1", "workspace");
  assert.equal(otherTurn.accepted, true);
  await c.h.until(async () => (await c.h.ledger(other)).runs.some((run) => run.runId === otherTurn.thinkRunId && run.settled));
  const otherInput = JSON.stringify((await c.h.calls()).at(-1).inputs.body.input);
  assert.ok(!otherInput.includes(answer.runId) && !otherInput.includes(audience) && !otherInput.includes(DOCS.handoff.versionId));
});

test("Studio is unchanged: a Studio workspace turn keeps the Studio prompt and has no discovery tools", async (t) => {
  const h = await start({ ...modeVars("think", mode), AI_GATEWAY_ID: "gw-rt", MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true" });
  t.after(() => h.stop());
  const id = `case-${crypto.randomUUID()}`;
  await h.post(`/t/case/${id}`, { create: true });
  await h.script([{ kind: "text", text: "ok" }]);
  assert.equal((await h.agent(id, "ask", "Hello.", "k1", "workspace")).accepted, true);
  await h.until(async () => { const r = (await h.ledger(id)).runs.filter((x) => x.role === "think"); return r.length > 0 && r.every((x) => x.settled); });
  const call = (await h.calls()).at(-1);
  assert.match(JSON.stringify(call.inputs.body), /You are Mira for one synthetic clinical study/);
  assert.ok(!call.inputs.body.tools.some((x) => x.name === "findDocuments" || x.name === "openDocument"));
});

test("ADR-70 P2: repeated and parallel openings of one version in a step share one opening, one catalog entry and one path; the proposal is valid", async (t) => {
  const c = await conversation(t);
  const open = { name: "openDocument", args: { versionId: DOCS.notes.versionId } };
  const r = await c.turn("Prepare the follow-up letter.", [
    { kind: "tools", calls: [open, open, { name: "openDocument", args: { versionId: DOCS.letterTpl.versionId } }, open] }, use("openDocument", { versionId: DOCS.notes.versionId }),
    use("read", { path: "source-01.txt" }),
    use("proposeDocument", brief("follow-up-letter.docx", [DOCS.notes.name, DOCS.letterTpl.name], DOCS.letterTpl.name)), { kind: "text", text: "ok" }]);
  const notes = r.json.filter((o) => o.versionId === DOCS.notes.versionId);
  assert.equal(notes.length, 4);
  assert.ok(notes.every((o) => o.path === "source-01.txt"), JSON.stringify(notes));
  assert.ok(r.json.at(-1).proposalId, JSON.stringify(r.json.at(-1)).slice(0, 300));
  assert.deepEqual((await c.h.ledger(c.id)).files.map((f) => f.name), [DOCS.notes.name, DOCS.letterTpl.name]);
  const org = await c.org();
  assert.equal(org.filter((x) => x.call === "attachSource" && x.versionId === DOCS.notes.versionId).length, 1, "one connection");
  assert.equal(org.filter((x) => x.call === "recordAgentUse").length, 1, "one staging");
  const [turn] = await c.history();
  assert.deepEqual(turn.sources.map((s) => s.name), [DOCS.notes.name, DOCS.letterTpl.name], "one catalog entry per version");
});

test("ADR-70 P2: a case entry recorded before ADR-70 (same key and digest, no versionId) is the canonical entry when Mira opens that version", async (t) => {
  const c = await conversation(t, { selected: [{ ...DOCS.notes, legacy: true }, DOCS.letterTpl] });
  const r = await c.turn("Prepare the follow-up letter.", [use("openDocument", { versionId: DOCS.notes.versionId }), use("read", { path: "source-01.txt" }),
    use("proposeDocument", brief("follow-up-letter.docx", [DOCS.notes.name, DOCS.letterTpl.name], DOCS.letterTpl.name)), { kind: "text", text: "ok" }]);
  assert.equal(r.json[0].path, "source-01.txt"); assert.equal(r.json[0].connected, "earlier");
  assert.ok(r.outputs[1].includes("re-consent by 2026-12-02"));
  assert.ok(r.json[2].proposalId, JSON.stringify(r.json[2]).slice(0, 300));
  const files = (await c.h.ledger(c.id)).files;
  assert.deepEqual(files.map((f) => [f.name, f.versionId ?? null]), [[DOCS.notes.name, null], [DOCS.letterTpl.name, DOCS.letterTpl.versionId]], "no second entry");
  const [turn] = await c.history();
  assert.equal(turn.sources.filter((s) => s.name === DOCS.notes.name).length, 1);
});

test("Product request limits: a product conversation takes more than two Think requests (case and evaluation-run ledgers); the money ceilings still apply", async (t) => {
  const c = await conversation(t);
  const questions = ["First question.", "Second question.", "Third question.", "Fourth question.", "Fifth question.", "Sixth question."];
  for (const text of questions) await c.turn(text, [{ kind: "text", text: "ok", usage: { p: 400, c: 20 } }]);
  const last = (await c.h.calls()).at(-1).inputs.body;
  const lastInput = JSON.stringify(last.input);
  // ADR-81: no fixed exchange count. Every eligible exchange that fits the input share is replayed.
  assert.ok(questions.every((text) => lastInput.includes(text)));
  assert.doesNotMatch(lastInput, /Earlier exchanges fell outside the current context window/);
  const runs = (await c.h.ledger(c.id)).runs.filter((r) => r.role === "think");
  assert.equal(runs.length, questions.length);
  assert.ok(runs.every((r) => r.reservedUsd === 0.1 || r.settled), "the per-request reservation is unchanged");
  const turns = await c.history();
  assert.equal(turns.length, questions.length);
});

const userTexts = (input) => input.filter((m) => m.role === "user").map((m) => JSON.stringify(m));

test("ADR-81 N1: Product history is read from the native session: early clarification, attribution and full replies past the preview survive; failed turns and tool payloads do not, and unknown usage blocks until reconciled; a restart keeps it; a revocation stops the turn before the provider", async (t) => {
  const persist = mkdtempSync(join(tmpdir(), "think-rt-n1-"));
  const c = await conversation(t, { persist });
  const long = `N1-LONG-START ${"A narrative sentence without source quotations. ".repeat(160)}N1-LONG-END`;
  assert.ok(long.length > 4000 && long.length < 10_000, "longer than the UI preview, shorter than Think's older-text cap");
  const first = await c.turn("N1-OBJECTIVE: prepare the site 01 consent follow-up.", [
    use("openDocument", { versionId: DOCS.notes.versionId }), use("read", { path: "source-01.txt" }), { kind: "text", text: long }]);
  assert.match(first.outputs[1], /subject 0105 signed ICF version 2/);
  await c.turn("N1-CLARIFICATION: the audience is the internal PM.", [{ kind: "text", text: "N1-REPLY-2" }]);
  const failed = await c.ended("N1-FAILED-REQUEST", [{ kind: "error", message: "synthetic provider failure" }]);
  assert.notEqual(failed.after.state, "answered");
  const unknown = await c.ended("N1-UNKNOWN-REQUEST", [{ kind: "text", text: "N1-UNKNOWN-REPLY", usage: null }]);
  assert.equal(unknown.before.state, "uncertain_usage");
  for (const n of [5, 6, 7]) await c.turn(`N1-Q${n}`, [{ kind: "text", text: `N1-REPLY-${n}` }]);
  const [one] = await c.history();
  const check = (input, label) => {
    const text = JSON.stringify(input);
    for (const marker of ["N1-OBJECTIVE", "N1-CLARIFICATION", "N1-LONG-END", "N1-REPLY-2", "N1-Q5", "N1-Q7"]) assert.ok(text.includes(marker), `${label}: ${marker} is replayed`);
    assert.ok(text.indexOf("N1-OBJECTIVE") < text.indexOf("N1-CLARIFICATION") && text.indexOf("N1-CLARIFICATION") < text.indexOf("N1-Q7"), `${label}: order`);
    assert.ok(text.includes(`User message from turn ${one.runId}`), `${label}: user attribution`);
    assert.match(text, new RegExp(`Previously consulted versions.{0,300}${DOCS.notes.versionId}`), `${label}: source-version pointer`);
    // Unknown usage blocks the conversation until an operator reconciles it; a reconciled answered reply is settled and eligible
    // (the pre-existing rule). A failed turn never is.
    assert.ok(text.includes("N1-UNKNOWN-REPLY"), `${label}: reconciled answered reply`);
    for (const absent of ["N1-FAILED-REQUEST", "synthetic provider failure", "signed ICF version 2", "[Earlier response shortened", "fell outside"]) {
      assert.ok(!text.includes(absent), `${label}: ${absent} must not reach the provider`);
    }
    assert.equal(input.filter((m) => m.type === "function_call" || m.type === "function_call_output").length, 0, `${label}: no historical tool calls or results`);
  };
  const eighth = await c.turn("N1-Q8", [{ kind: "text", text: "N1-REPLY-8" }]);
  check(eighth.calls[0].inputs.body.input, "before restart");
  assert.equal(userTexts(eighth.calls[0].inputs.body.input).length, 7, "six admitted exchanges and the current request");
  await c.h.stop();

  const r = await conversation(t, { persist, resume: { id: c.id, turns: c.turns() } });
  const ninth = await r.turn("N1-Q9", [{ kind: "text", text: "N1-REPLY-9" }]);
  check(ninth.calls[0].inputs.body.input, "after restart");
  assert.ok(JSON.stringify(ninth.calls[0].inputs.body.input).includes("N1-REPLY-8"));

  const access = (await r.org()).filter((x) => x.call === "agentAccess").length;
  await r.h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: access + 1 }] });
  const before = (await r.h.calls()).length;
  await r.h.script([{ kind: "text", text: "must not be used" }]);
  const refused = await r.h.agent(r.id, "ask", "N1-AFTER-REVOCATION", "k-revoked", "workspace");
  assert.equal(refused.accepted, true, JSON.stringify(refused));
  await r.h.until(async () => (await r.org()).filter((x) => x.call === "agentAccess").length > access);
  await r.h.sleep(2000);
  assert.equal((await r.h.calls()).length, before, "a revoked conversation reaches no provider, so no earlier text is replayed");
});

test("F2: Product authorization is rechecked before every provider dispatch: a revocation after preparation reaches no provider; between model steps it stops the next step", async (t) => {
  const c = await conversation(t);
  const dispatchChecks = async () => (await c.org()).filter((x) => x.call === "dispatchAccess").length;
  // 1. Revoked after the turn was prepared (staging authorized), before its first model call: no provider call, a proven zero.
  await c.h.post(`/t/org/o-1?m=configure`, { args: [{ refuseDispatchFrom: 1, catalog: Object.values(DOCS) }] });
  const before = (await c.h.calls()).length;
  await c.h.script([{ kind: "text", text: "F2-MUST-NOT-BE-SENT" }]);
  const a = await c.h.agent(c.id, "ask", "F2-AFTER-PREPARATION", "f2-1", "workspace");
  assert.equal(a.accepted, true, JSON.stringify(a));
  const first = await c.h.until(async () => { const r = await c.h.agent(c.id, "workspaceRequest", "f2-1"); return r && r.elapsedMs !== null && !r.settling ? r : null; });
  assert.equal((await c.h.calls()).length, before, "no provider call after the revocation");
  assert.notEqual(first.state, "answered");
  assert.ok((await c.org()).some((x) => x.call === "agentAccess" && x.purpose === "think.stage"), "the turn was prepared (staging authorized) before the refusal");
  assert.equal(await dispatchChecks(), 1);
  const run1 = (await c.h.ledger(c.id)).runs.find((r) => r.runId === a.thinkRunId);
  assert.equal(run1.settled, true); assert.equal(run1.spentUsd, 0); assert.ok(!run1.uncertain && !run1.unreconciled, "no dispatch row: the reservation is released as a proven zero");

  // 2. Revoked between model steps: the first step (a tool call) is dispatched; the second step is refused before the provider.
  await c.h.reset(); // the unsent scripted reply of case 1 must not be consumed here
  await c.h.post(`/t/org/o-1?m=configure`, { args: [{ refuseDispatchFrom: 2 }] });
  const before2 = (await c.h.calls()).length;
  await c.h.script([use("ls", { path: "." }), { kind: "text", text: "F2-SECOND-STEP-MUST-NOT-BE-SENT" }]);
  const b = await c.h.agent(c.id, "ask", "F2-BETWEEN-STEPS", "f2-2", "workspace");
  assert.equal(b.accepted, true, JSON.stringify(b));
  const second = await c.h.until(async () => { const r = await c.h.agent(c.id, "workspaceRequest", "f2-2"); return r && r.elapsedMs !== null && !r.settling ? r : null; });
  const sent = (await c.h.calls()).slice(before2);
  assert.equal(sent.length, 1, "only the step authorized before the revocation reached the provider");
  assert.notEqual(second.state, "answered");
  assert.ok(!JSON.stringify(second.reply ?? "").includes("F2-SECOND-STEP"), "the refused step produced no reply");
  assert.equal(await dispatchChecks(), 3, "one check per dispatch attempt (1 before, 2 in this turn)");
  const run2 = (await c.h.ledger(c.id)).runs.find((r) => r.runId === b.thinkRunId);
  assert.equal(run2.settled, true); assert.ok(!run2.uncertain && !run2.unreconciled, "the dispatched step's usage is measured; the refused step adds nothing");
});

test("ADR-81 N1: older replies get Think's native read-time truncation, and when compaction fails, exchanges beyond the input share are dropped whole with a notice", async (t) => {
  const c = await conversation(t);
  const big = `N1-BIG-START ${"x".repeat(12_000)} N1-BIG-END`;
  await c.turn("N1-B1", [{ kind: "text", text: big }]);
  for (const n of [2, 3, 4, 5, 6]) await c.turn(`N1-B${n}`, [{ kind: "text", text: `ok ${n}` }]);
  const seventh = JSON.stringify((await c.turn("N1-B7", [{ kind: "text", text: "ok 7" }])).calls[0].inputs.body.input);
  // Six exchanges and the request: 13 messages, so Think keeps 4 + (13 - 4) % 8 = 5 at full fidelity and caps older text at 10,000 characters.
  assert.ok(seventh.includes("N1-BIG-START") && !seventh.includes("N1-BIG-END") && /\[truncated \d+ chars\]/.test(seventh), "native truncation of an older long reply");
  const huge = (n) => `N1-HUGE-${n} ${"y".repeat(15_000)}`;
  await c.turn("N1-B8", [{ kind: "text", text: huge(8) }]);
  // The standard Luna profile allows 16,000 characters of history (25% of 32,000 tokens at two characters each). At the ninth turn the
  // admitted history no longer fits. ADR-82 compacts it with one metered call; an empty summary fails that compaction, which is not
  // retried, and the turn falls back to dropping whole exchanges with the notice.
  const last = await c.turn("N1-B9", [{ kind: "text", text: "" }, { kind: "text", text: "ok 9" }]);
  assert.equal(last.calls.length, 2, "one summary call (not retried), then the turn");
  const tenth = JSON.stringify(last.calls[1].inputs.body.input);
  assert.ok(tenth.includes("N1-HUGE-8") && tenth.includes("N1-B8"));
  assert.ok(!tenth.includes("N1-BIG-START") && !tenth.includes("N1-B1\n") && !tenth.includes("N1-B1\""), "the oldest exchange no longer fits the share");
  assert.match(tenth, /Earlier exchanges fell outside the current context window/);
});

test("ADR-70 P2 residual: when the staging record fails after the text reached the workspace, a retry stages and records again before reporting the path", async (t) => {
  const c = await conversation(t);
  await c.h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: null, catalog: Object.values(DOCS), failUseOnce: true }] });
  const r = await c.turn("Check the site 01 notes.", [use("openDocument", { versionId: DOCS.notes.versionId }), use("openDocument", { versionId: DOCS.notes.versionId }),
    { kind: "text", text: "ok" }]);
  assert.ok(!r.outputs[0].includes("source-01.txt"), `the failed opening reported a path: ${r.outputs[0]}`);
  assert.equal(r.json[1].path, "source-01.txt", JSON.stringify(r.json[1]));
  const org = await c.org();
  assert.deepEqual(org.filter((x) => x.call === "recordAgentUse").map((x) => !!x.failed), [true, false], "the retry recorded the staging");
  assert.deepEqual(org.filter((x) => x.call === "record").map((x) => [x.detail.versionId, x.detail.access]), [[DOCS.notes.versionId, "text_staged"]], "the retry recorded the opening");
});

test("Contact Log (company TEST): a text source opened during the turn is cited by quote as an ordinary evidence reference", async (t) => {
  const c = await conversation(t, { vars: { ...VARS, MIRA_ENV: "company-test", MIRA_ENV_INDICATOR: "TEST" } });
  const { json } = await c.turn("Log the visit 2 note.", [
    use("openDocument", { versionId: DOCS.notes.versionId }),
    use("citeText", { path: "source-01.txt", quote: "subject 0105 signed ICF version 2" }),
    use("citeText", { path: "source-01.txt", quote: "this sentence is not in the note" }),
    { kind: "text", text: "Cited." },
  ]);
  assert.equal(json[0].path, "source-01.txt");
  assert.match(json[1].evidenceReference, /^ev-\d{4}$/, JSON.stringify(json[1]));
  assert.equal(json[1].location, "line 1"); assert.equal(json[1].versionId, DOCS.notes.versionId);
  assert.equal(json[2].error, "not_found");
});
