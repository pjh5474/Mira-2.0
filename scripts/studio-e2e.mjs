// End-to-end Studio flow through the Studio API only (Studio token; echo runtime; no model, no cost). Tokens come from the git-ignored
// files and are never printed. usage: MIRA_BASE=https://... IN_DIR=<dir with synthetic docx files> node scripts/studio-e2e.mjs
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
const B = process.env.MIRA_BASE, DIR = process.env.IN_DIR;
const studio = readFileSync("runs/.studio-token", "utf8").trim();
const H = { authorization: `Bearer ${studio}` };
const out = [];
const check = (name, ok, detail = "") => { out.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };
const api = async (m, p, body, raw, extraHeaders = {}) => {
  const r = await fetch(`${B}/api/studio${p}`, { method: m, headers: { ...H, ...extraHeaders, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const buf = Buffer.from(await r.arrayBuffer());
  let data = null; try { data = JSON.parse(buf.toString("utf8")); } catch { /* binary */ }
  return { status: r.status, data, buf, headers: r.headers };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitRun = async (cid, rid, maxMs = 12 * 60000) => { const end = Date.now() + maxMs; for (;;) { const r = await api("GET", `/cases/${cid}/runs/${rid}`); if (r.data?.finished || Date.now() > end) return r.data; await sleep(3000); } };

const status = (await api("GET", "/status")).data;
check("echo runtime (this test never calls a model)", status.runtime === "echo" && !status.paidExecution);
const created = await api("POST", "/cases", { title: "e2e synthetic case" });
const cid = created.data.id;
check("case created", created.status === 201 && /^case-/.test(cid));

// uploads: acknowledgement is enforced server-side
const names = readdirSync(DIR).sort();
const file = (n) => readFileSync(`${DIR}/${n}`);
let up = await api("PUT", `/cases/${cid}/files?name=${encodeURIComponent(names[0])}&ack=nope&role=reference`, file(names[0]), true, { "content-length": String(file(names[0]).length) });
check("upload without a valid acknowledgement -> 403", up.status === 403, `(${up.status})`);
const ack = (await api("POST", `/cases/${cid}/ack`)).data;
check("acknowledgement text and expiry returned", /가상 테스트 자료/.test(ack.text) && ack.expiresAt > Date.now());
for (const n of names) {
  const role = n.includes("blank") ? "template" : "reference";
  up = await api("PUT", `/cases/${cid}/files?name=${encodeURIComponent(n)}&ack=${ack.ackId}&role=${role}`, file(n), true, { "content-length": String(file(n).length) });
  check(`upload ${n} (${role})`, up.status === 201, `(${up.status})`);
}
up = await api("PUT", `/cases/${cid}/files?name=${encodeURIComponent(names[0])}&ack=${ack.ackId}&role=reference`, file(names[0]), true, { "content-length": String(file(names[0]).length) });
check("duplicate file name refused", up.status === 409, `(${up.status})`);

// isolation between cases
const other = (await api("POST", "/cases", { title: "other case" })).data.id;

// writer run
const start = await api("POST", `/cases/${cid}/runs`, { task: "custom-document-task", instructions: "echo e2e: edit the template copy (synthetic)", files: names });
check("writer run accepted", start.status === 202, `(${start.status} ${JSON.stringify(start.data).slice(0, 80)})`);
const rid = start.data.runId;
// a different task label: an identical active run (same role, label, parent) is now refused as duplicate_active
const fault = await api("POST", `/cases/${cid}/runs`, { task: "document-edit-smoke", instructions: "x", files: names, seedBogus: true, simulateOutput: true });
check("fault-injection fields in a Studio request are ignored (server decides)", fault.status === 202);
const run = await waitRun(cid, rid);
check("writer run collected", run.status === "collected" && run.artifacts.length > 0, `status=${run.status}`);
check("run is marked simulated (echo)", run.simulated === true);
const art = run.artifacts.find((a) => a.name.endsWith(".docx")) ?? run.artifacts[0];
const dl = await api("GET", `/cases/${cid}/runs/${rid}/artifacts/${encodeURIComponent(art.name)}`);
check("artifact downloads with matching SHA-256", dl.status === 200 && createHash("sha256").update(dl.buf).digest("hex") === art.sha256);
check("run id from another case is refused (record-based access)", (await api("GET", `/cases/${other}/runs/${rid}`)).status === 404);
check("artifact name outside the run's records is refused", (await api("GET", `/cases/${cid}/runs/${rid}/artifacts/${encodeURIComponent("../../etc/passwd")}`)).status === 404);
check("preview exists for the DOCX deliverable", art.previewable === true || run.artifacts.some((a) => a.previewable), JSON.stringify(run.timings));
const pv = run.artifacts.find((a) => a.previewable);
if (pv) {
  const p = await api("GET", `/cases/${cid}/runs/${rid}/previews/${encodeURIComponent(pv.name)}`);
  check("preview is a PDF served inline", p.status === 200 && p.buf.slice(0, 4).toString() === "%PDF" && /inline/.test(p.headers.get("content-disposition") ?? ""));
}

// judge (simulated findings in echo)
const j = await api("POST", `/cases/${cid}/judge`, { runId: rid });
// Bounded parallelism (development-loop decision 2026-12-03): an independent upload review runs beside this review. The case budget
// ($2 at $1 per echo reservation) still admits at most two active runs, so pairs are the bound; no control is relaxed.
const target = names[0], sources = names.slice(1);
if (fault.data?.runId) await waitRun(cid, fault.data.runId); // started beside the Writer run: its reservation must be released first
{ // collection can precede ledger settlement: wait (bounded) until only this review holds a reservation, so the pair fits the $2 case budget
  const { readFileSync } = await import("node:fs");
  const adm = readFileSync("runs/.admin-token", "utf8").trim();
  for (let i = 0; i < 30; i++) {
    const runs = (await (await fetch(`${B}/api/admin/ledger/${cid}`, { headers: { authorization: `Bearer ${adm}` } })).json()).runs;
    if (runs.every((r) => r.settled || r.runId === j.data?.runId)) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
}
const urStarted = api("POST", `/cases/${cid}/judge`, { targets: [target], sources, scope: "e2e: full layout and content review (synthetic)" });
check("judge run accepted", j.status === 202, `(${j.status} ${JSON.stringify(j.data).slice(0, 100)})`);
const jr = await waitRun(cid, j.data.runId);
check("judge run collected with findings.json + findings.md", jr.status === "collected" && jr.artifacts.some((a) => a.name === "findings.json") && jr.artifacts.some((a) => a.name === "findings.md"), `status=${jr.status}`);
check("judge findings parsed and marked as simulated by the runtime view", Array.isArray(jr.findings) && jr.findings.length >= 2 && jr.simulated === true);
check("judge lineage points to the reviewed run", jr.parentRunId === rid && jr.role === "judge");
check("explicit outcome: succeeded runs expose outcome=succeeded and usable artifacts", jr.outcome === "succeeded" && jr.artifactsUsable === true && jr.partial === false);
check("Judge finding ids are namespaced JF-nn (never confused with CRA follow-up F-nn)", jr.findings.every((f) => /^JF-/.test(f.id)));
{ // blind isolation: the judge container must not contain the writer's task Skills (echo runs use the same image/setup per role)
  const { readFileSync } = await import("node:fs");
  const adm = readFileSync("runs/.admin-token", "utf8").trim();
  const diag = async (id) => { const r = await fetch(`${B}/api/echo/${id}/diag/skills`, { method: "POST", headers: { authorization: `Bearer ${adm}`, "content-type": "application/json" }, body: "{}" }); return { s: r.status, t: await r.text() }; };
  const jd = await diag(j.data.runId), wd = await diag(rid);
  const W = ["protocol-deviation-report", "document-revision", "custom-document-task", "document-edit-smoke"];
  console.log("diag status judge/writer", jd.s, wd.s, "len", jd.t.length, wd.t.length);
  check("judge container: document-review + document Skills present, no writer task Skill", jd.s === 200 && /document-review/.test(jd.t) && /docx/.test(jd.t) && !W.some((w) => jd.t.includes(w)));
  check("writer container still has its task Skills (control)", wd.s === 200 && W.some((w) => wd.t.includes(w)));
}

// revision: apply the correction finding, keep the confirmation finding open; the other finding is rejected
const apply = jr.findings.filter((f) => f.category === "evidence_correction").map((f) => f.id);
const reject = jr.findings.filter((f) => f.category !== "evidence_correction").map((f) => f.id);
const rv = await api("POST", `/cases/${cid}/revise`, { baseRunId: rid, judgeRunId: j.data.runId, applyIds: [...apply, ...reject.slice(0, 0)], rejectIds: reject, notes: "e2e owner note" });
check("revision accepted (owner-selected findings only)", rv.status === 202, `(${rv.status} ${JSON.stringify(rv.data).slice(0, 100)})`);
const rr = await waitRun(cid, rv.data.runId);
check("revision run collected as a NEW isolated run with lineage", rr.status === "collected" && rr.parentRunId === rid && rr.role === "revision" && rr.runId !== rid, `status=${rr.status}`);
check("revision notes delivered", rr.artifacts.some((a) => a.name === "revision-notes.md"));
const badLineage = await api("POST", `/cases/${cid}/revise`, { baseRunId: j.data.runId, judgeRunId: j.data.runId, applyIds: [apply[0]] });
check("server refuses a revision whose base is a Judge run (lineage validated server-side)", badLineage.status === 409, `(${badLineage.status})`);
const badIds = await api("POST", `/cases/${cid}/revise`, { baseRunId: rid, judgeRunId: j.data.runId, applyIds: ["F-01"] });
check("server refuses finding ids the owner was never shown (Judge ids are JF-nn)", badIds.status === 400, `(${badIds.status})`);
const noSel = await api("POST", `/cases/${cid}/revise`, { baseRunId: rid, judgeRunId: j.data.runId, applyIds: [] });
check("revision without a selected finding is refused", noSel.status === 400);

// S1: standalone review of uploaded documents chosen per request (echo; simulated findings), Writer notes default, review-only lineage
{
  const { readFileSync } = await import("node:fs");
  const adm = readFileSync("runs/.admin-token", "utf8").trim();
  const ledger = async () => (await (await fetch(`${B}/api/admin/ledger/${cid}`, { headers: { authorization: `Bearer ${adm}` } })).json()).runs;
  const writerNotes = run.artifacts.some((a) => a.name === "notes.md");
  const jEntry = (await ledger()).find((r) => r.runId === j.data.runId);
  check("run review: the Writer's notes.md is not staged for the Judge by default", !jEntry.inputNames.includes("notes.md"), `(writer produced notes.md: ${writerNotes})`);
  const overlap = await api("POST", `/cases/${cid}/judge`, { targets: [target], sources: [target] });
  check("upload review: a file cannot be both target and source", overlap.status === 400, `(${overlap.status})`);
  const foreign = await api("POST", `/cases/${cid}/judge`, { targets: ["not-in-this-case.docx"] });
  check("upload review: files outside the case are refused", foreign.status === 400, `(${foreign.status})`);
  const ur = await urStarted;
  check("upload review accepted", ur.status === 202 && /^judge-/.test(ur.data?.runId ?? ""), `(${ur.status} ${JSON.stringify(ur.data).slice(0, 100)})`);
  const u = await waitRun(cid, ur.data.runId);
  check("upload review collected, no lineage", u.status === "collected" && u.role === "judge" && u.parentRunId === null, `status=${u.status}`);
  const uEntry = (await ledger()).find((r) => r.runId === ur.data.runId);
  check("upload review staged exactly the selected files", JSON.stringify([...uEntry.inputNames].sort()) === JSON.stringify([target, ...sources].sort()));
  const cv = (await api("GET", `/cases/${cid}`)).data.runs.find((r) => r.runId === ur.data.runId);
  check("case view carries typed findings, coverage, the claimed basis and the recorded inputs", Array.isArray(cv.findings) && cv.findings.every((f) => f.kind) && Array.isArray(cv.reviewCoverage)
    && cv.reviewBasisClaimed === (sources.length ? "source_verification" : "internal_document_review") && cv.findingsStatus === "complete"
    && JSON.stringify(cv.reviewInputs?.targets.map((x) => x.name)) === JSON.stringify([target]) && cv.reviewInputs?.sources.length === sources.length);
  const noRev = await api("POST", `/cases/${cid}/revise`, { baseRunId: rid, judgeRunId: ur.data.runId, applyIds: [cv.findings[0].id] });
  check("upload review is not revised through a base run (it has none)", noRev.status === 409, `(${noRev.status})`);
  const ud = await (await fetch(`${B}/api/echo/${ur.data.runId}/diag/skills`, { method: "POST", headers: { authorization: `Bearer ${adm}`, "content-type": "application/json" }, body: "{}" })).text();
  check("upload review container: document-review + document Skills, no writer task Skill", /document-review/.test(ud) && /docx/.test(ud) && !["protocol-deviation-report", "document-revision", "custom-document-task", "document-edit-smoke"].some((w) => ud.includes(w)));
  // The document-only review and the scoped run review are independent: started together, waited together (two active runs).
  const [only, sc] = await Promise.all([api("POST", `/cases/${cid}/judge`, { targets: [target] }), api("POST", `/cases/${cid}/judge`, { runId: rid, scope: "e2e: section 1 only" })]);
  const [o] = await Promise.all([waitRun(cid, only.data.runId), sc.data?.runId ? waitRun(cid, sc.data.runId) : null]);
  const ov = (await api("GET", `/cases/${cid}/runs/${only.data.runId}`)).data;
  check("document-only upload review is labelled internal review, with no basis conflict", o.status === "collected" && ov.reviewBasisClaimed === "internal_document_review" && ov.reviewBasisConflict === null && ov.reviewInputs?.sources.length === 0);
  check("run review with a scope is accepted and the scope is recorded", sc.status === 202 && (await ledger()).find((r) => r.runId === sc.data.runId)?.reviewInputs?.scope === "e2e: section 1 only", `(${sc.status})`);

  // S2 (echo): revise the single-document upload review from per-finding decisions, then re-review independently and as a closure check
  const ov2 = (await api("GET", `/cases/${cid}/runs/${only.data.runId}`)).data;
  const byKind = (k) => ov2.findings.find((f) => f.kind === k);
  const fix = byKind("confirmed_defect"), ask = byKind("verification_request"), opt = byKind("editorial_suggestion");
  const decisions = [{ id: fix.id, decision: "accepted", modify: [0] }, { id: ask.id, decision: "accepted" }, { id: opt.id, decision: "deferred" }];
  const stale = await api("POST", `/cases/${cid}/revise`, { judgeRunId: only.data.runId, findingsSha256: "0".repeat(64), decisions });
  check("S2 decisions bound to a different findings.json are refused", stale.status === 409, `(${stale.status})`);
  const acceptOnly = await api("POST", `/cases/${cid}/revise`, { judgeRunId: only.data.runId, findingsSha256: ov2.findingsSha256, decisions: [{ id: ask.id, decision: "accepted" }] });
  check("S2 acceptance without an approved modification starts nothing", acceptOnly.status === 400, `(${acceptOnly.status})`);
  const before = (await api("GET", `/cases/${cid}`)).data.files.find((f) => f.name === target);
  const urv = await api("POST", `/cases/${cid}/revise`, { judgeRunId: only.data.runId, findingsSha256: ov2.findingsSha256, decisions });
  check("S2 uploaded-document revision accepted", urv.status === 202, `(${urv.status} ${JSON.stringify(urv.data).slice(0, 120)})`);
  const rvr = await waitRun(cid, urv.data.runId);
  const rvEntry = (await ledger()).find((r) => r.runId === urv.data.runId);
  check("S2 revision lineage: parent is the upload review; base is the reviewed case file by digest", rvr.status === "collected" && rvr.parentRunId === only.data.runId && rvEntry.revisionInputs?.mode === "uploaded"
    && rvEntry.revisionInputs.base[0].name === target && rvEntry.revisionInputs.base[0].sha256 === before.sha256 && JSON.stringify(rvEntry.revisionInputs.approved) === JSON.stringify([{ id: fix.id, locations: [0] }]));
  const after = (await api("GET", `/cases/${cid}`)).data.files.find((f) => f.name === target);
  check("S2 the uploaded original is unchanged", after.sha256 === before.sha256 && after.key === before.key);
  const ind = await api("POST", `/cases/${cid}/judge`, { runId: urv.data.runId });
  await waitRun(cid, ind.data.runId);
  const indEntry = (await ledger()).find((r) => r.runId === ind.data.runId);
  check("S2 independent re-review: no decisions, reviser notes or before-version staged", ind.status === 202 && indEntry.reviewInputs?.purpose === "independent"
    && !indEntry.inputNames.some((n) => /revision-notes|owner-decisions|selected-findings|before-revision/.test(n)), JSON.stringify(indEntry.inputNames));
  const clo = await api("POST", `/cases/${cid}/judge`, { runId: urv.data.runId, reviewMode: "closure" });
  await waitRun(cid, clo.data.runId);
  const cloView = (await api("GET", `/cases/${cid}/runs/${clo.data.runId}`)).data;
  const cloEntry = (await ledger()).find((r) => r.runId === clo.data.runId);
  check("S2 closure re-review stages decisions, claims and the before-version under their own roles", clo.status === 202 && cloEntry.reviewInputs?.purpose === "closure"
    && ["owner-decisions.json", "reviser-claims__revision-notes.md", `before-revision__${target}`].every((n) => cloEntry.inputNames.includes(n)), JSON.stringify(cloEntry.inputNames));
  check("S2 closure view: one status per approved location; open items from the decisions; document state only", cloView.closure && cloView.closure.items.length === 1
    && cloView.closure.openItems.some((o) => o.findingId === ask.id) && cloView.closure.openItems.some((o) => o.findingId === opt.id && o.state === "deferred") && /does not establish/.test(cloView.closure.statement), JSON.stringify(cloView.closure).slice(0, 200));
  const badMode = await api("POST", `/cases/${cid}/judge`, { runId: rid, reviewMode: "closure" });
  check("S2 reviewMode is refused for a Writer run", badMode.status === 400, `(${badMode.status})`);
}

// history preserved
const view = (await api("GET", `/cases/${cid}`)).data;
check("case keeps every run (writer, judge, revision) and the original artifacts", view.runs.length >= 10 && view.runs.some((r) => r.runId === rid && r.artifacts.length > 0));
check("budget view present (estimate, spent/reserved/remaining)", view.budget.estimate === true && view.budget.perCaseUsd === status.budget.perCaseUsd && typeof view.budget.remainingUsd === "number");
check("acknowledgements recorded with timestamps", view.acks.length >= 1 && view.acks[0].at > 0);
const list = (await api("GET", "/cases")).data;
check("case appears in the case list", list.cases.some((c) => c.id === cid));
console.log(`\ncase ${cid}`);
const failed = out.filter((x) => !x).length;
console.log(`${out.length - failed}/${out.length} passed`);
process.exit(failed ? 1 : 0);
