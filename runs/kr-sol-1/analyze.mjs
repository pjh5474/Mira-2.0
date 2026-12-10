// kr-sol-1 offline analysis (no network). Reads the preserved turns and the registry snapshot.
//   node runs/kr-sol-1/analyze.mjs report                         analysis/report.json: product-level comparison and retrieval contribution
//   node runs/kr-sol-1/analyze.mjs blind --sealed <file outside the repository>
//                                                                 analysis/blind-packets.json (no arm, block, timing, cost or search data);
//                                                                 the packet-to-arm mapping goes ONLY to the sealed file
// Product-level comparison keeps every scheduled scored turn of each arm, including arm-B turns that fell back to metadata. Failed or
// incomplete attempts are listed separately and never replaced. Retrieval contribution classifies each findDocuments call from its actual
// tool output (contentSearch and returned versions), and the turn from its calls and the versions it opened.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

const here = new URL(".", import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, here), "utf8"));
const has = (p) => existsSync(new URL(p, here));

/**
 * The metadata half of findDocuments (OrganizationStore.discoverDocuments) replayed on the registry snapshot: same words (8, lower-case,
 * whitespace split), same fields, same membership, same order (score, then registration time, newest first). Returns version ids.
 */
export function replayMetadata(snapshot, query, includeHistory = false) {
  const words = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  const found = [];
  const consider = (versionId, at, fields) => {
    const hay = fields.map((f) => f ?? "").join(" ").toLowerCase();
    const score = words.filter((w) => hay.includes(w)).length;
    if (!words.length || score) found.push({ versionId, score, at });
  };
  for (const d of snapshot.documents) consider(d.version.id, d.created_at, [d.title, d.version.name, d.kind, null, null, ""]);
  for (const d of snapshot.knowledge) {
    if (d.retired && !includeHistory) continue;
    for (const v of includeHistory ? d.versions : d.versions.slice(0, 1)) consider(v.id, v.createdAt, [d.title, v.name, d.kind, d.applicability, v.note, ""]);
  }
  return found.sort((x, y) => y.score - x.score || y.at - x.at).map((x) => x.versionId);
}

const parseInput = (input) => { try { return JSON.parse(input) ?? {}; } catch { return {}; } };

/** Each findDocuments call with its class. Activity rows (knowledgeSearch) are matched in order to calls that attempted a search. */
export function classifyCalls(calls, activity, snapshot) {
  const rows = (activity ?? []).filter((a) => a.tool === "knowledgeSearch").map((a) => String(a.detail ?? ""));
  let r = 0;
  return calls.map((call) => {
    const { query, includeHistory } = parseInput(call.input);
    const out = call.output ?? {};
    const state = out.error ? "error" : out.contentSearch ?? null;
    const row = ["hybrid", "empty", "unavailable"].includes(state) ? rows[r++] ?? null : null;
    const metadata = replayMetadata(snapshot, query, includeHistory === true);
    const returned = out.versionIds ?? [];
    const hybridOnly = state === "hybrid" ? returned.filter((v) => !metadata.includes(v)) : [];
    const kind = state === null ? "unexercised" : state === "hybrid" ? "accepted" : state === "empty" ? (row?.startsWith("hybrid") ? "rejected" : "empty")
      : state === "limit" ? "limit" : state === "error" ? "error" : "fallback";
    // Replay fidelity: without accepted candidates the tool returns exactly the metadata ranking.
    const replayExact = state === "hybrid" ? null : JSON.stringify(returned) === JSON.stringify(metadata.slice(0, returned.length)) && returned.length === Math.min(metadata.length, 40);
    return { query: query ?? null, includeHistory: includeHistory === true, contentSearch: state, activity: row, kind, returned, metadata: metadata.slice(0, 40), hybridOnly, replayExact };
  });
}

/**
 * Pre-declared before any run (2026-12-10): the rank window is the first 5 results of a findDocuments call. Hybrid candidate identities are
 * inferred (returned minus the metadata replay of the same query); the tool output does not label them.
 *   hybrid-contributed: an opened version that an accepted call returned and its metadata replay did not contain at all;
 *   hybrid-promoted: an opened version that an accepted call returned within the first 5 while its metadata replay ranked it below 5;
 *   hybrid-accepted-metadata-sufficient: otherwise, with at least one accepted call.
 */
export const RANK_WINDOW = 5;
export function openedRanks(calls, opened) {
  return opened.map((versionId) => ({ versionId, calls: calls.filter((c) => c.kind === "accepted").map((c) => {
    const returned = c.returned.indexOf(versionId), metadata = c.metadata.indexOf(versionId);
    return { query: c.query, returnedRank: returned < 0 ? null : returned + 1, metadataRank: metadata < 0 ? null : metadata + 1 };
  }).filter((r) => r.returnedRank !== null) }));
}
export function classifyTurn(calls, opened) {
  const accepted = calls.filter((c) => c.kind === "accepted");
  const ranks = openedRanks(calls, opened);
  const contributed = [...new Set(accepted.flatMap((c) => c.hybridOnly))].filter((v) => opened.includes(v));
  if (contributed.length) return { class: "hybrid-contributed", contributed, ranks };
  const promoted = ranks.filter((o) => o.calls.some((r) => r.returnedRank <= RANK_WINDOW && (r.metadataRank ?? Infinity) > RANK_WINDOW)).map((o) => o.versionId);
  if (promoted.length) return { class: "hybrid-promoted", contributed: promoted, ranks };
  if (accepted.length) return { class: "hybrid-accepted-metadata-sufficient", contributed, ranks };
  for (const k of ["rejected", "empty", "fallback", "error"]) if (calls.some((c) => c.kind === k)) return { class: k === "fallback" || k === "error" ? "metadata-fallback" : `search-${k}`, contributed };
  if (calls.some((c) => c.kind === "limit")) return { class: "metadata-fallback", contributed };
  return { class: "unexercised", contributed };
}

/** A block's executed turns: accepted turns of record.json, then those of its continuation record-2.json (files suffixed -2). */
function blockTurns(block) {
  const out = [], refused = [];
  if (!has(`turns/${block}/record.json`)) return { arm: null, turns: out, refused };
  const first = read(`turns/${block}/record.json`);
  for (const t of first.turns) (t.ask?.status === 202 ? out.push({ turn: t, base: t.question }) : refused.push({ block, question: t.question, reason: t.ask?.body?.reason ?? `HTTP ${t.ask?.status}` }));
  if (has(`turns/${block}/record-2.json`)) for (const t of read(`turns/${block}/record-2.json`).turns) out.push({ turn: t, base: `${t.question}-2`, continued: true });
  return { arm: first.arm, turns: out, refused };
}

function turnRow(block, arm, turn, snapshot, base = turn.question) {
  const view = read(`turns/${block}/${base}-view.json`);
  const trace = read(`turns/${block}/${base}-trace.json`).body?.transcript ?? [];
  const t = view.turns[0] ?? {};
  const activity = t.activity ?? [];
  const calls = classifyCalls(trace.flatMap((m) => m.tools ?? []).filter((x) => x.name === "findDocuments"), activity, snapshot);
  // Opened versions from the trace's exact openDocument inputs (the turn view shows file names only).
  const opened = [...new Set(trace.flatMap((m) => m.tools ?? []).filter((x) => x.name === "openDocument" && x.state === "output-available" && !x.error)
    .map((x) => parseInput(x.input).versionId).filter((v) => /^v-/.test(v ?? "")))];
  const reads = activity.filter((a) => a.tool === "readDocument" || (a.tool === "read" && /\.txt$|\.md$/.test(a.detail ?? "") && a.detail !== "sources.txt"));
  const readKeys = reads.filter((a) => a.ok).map((a) => `${a.tool}:${a.detail}`);
  return {
    block, arm, question: turn.question, conversationId: turn.conversationId, state: turn.state ?? t.state ?? "unknown", elapsedMs: t.elapsedMs ?? null,
    settledUsd: view.usage?.think?.settledUsd ?? null, unknownSpend: view.usage?.think?.unknownSpendRuns ?? null,
    discoveryCalls: calls.length, searchCalls: calls.filter((c) => c.contentSearch !== null).length, limitCalls: calls.filter((c) => c.kind === "limit").length,
    opened, readsOk: readKeys.length, readsFailed: reads.filter((a) => !a.ok).length, readsRepeated: readKeys.length - new Set(readKeys).size,
    citations: (t.citations ?? []).length, citationsUnresolved: (t.citations ?? []).filter((c) => c.status !== "resolved").length, calls, ...classifyTurn(calls, opened),
  };
}

function report() {
  const snapshot = read("registry/registry-snapshot.json");
  const rows = [], attempts = [], refusals = [];
  for (const block of ["A1", "B1", "B2", "A2"]) {
    const bt = blockTurns(block);
    refusals.push(...bt.refused);
    for (const { turn, base, continued } of bt.turns) {
      if (!has(`turns/${block}/${base}-view.json`)) { attempts.push({ block, question: turn.question, reason: "no preserved view" }); continue; }
      const row = { ...turnRow(block, bt.arm, turn, snapshot, base), ...(continued ? { continued: true } : {}) };
      rows.push(row);
      if (row.state !== "answered") attempts.push({ block, question: turn.question, reason: `state ${row.state}` });
    }
  }
  const mean = (xs) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  const arm = (a) => {
    const r = rows.filter((x) => x.arm === a);
    return { scheduled: 12, preserved: r.length, answered: r.filter((x) => x.state === "answered").length,
      meanSettledUsd: mean(r.map((x) => x.settledUsd).filter(Number.isFinite)), meanElapsedMs: mean(r.map((x) => x.elapsedMs).filter(Number.isFinite)),
      meanReadsOk: mean(r.map((x) => x.readsOk)), readsFailed: r.reduce((n, x) => n + x.readsFailed, 0), readsRepeated: r.reduce((n, x) => n + x.readsRepeated, 0) };
  };
  const b = rows.filter((x) => x.arm === "B");
  const classes = Object.fromEntries([...new Set(b.map((x) => x.class))].map((k) => [k, b.filter((x) => x.class === k).length]));
  const fidelity = rows.flatMap((x) => x.calls).filter((c) => c.replayExact !== null);
  const out = {
    note: "Product-level: every scheduled scored turn of each arm, including arm-B metadata fallback. Quality scores come from the blinded review, not from this file. Hybrid candidate identities are inferred as returned minus the metadata replay; the rank window (5) was declared before the run.",
    productLevel: { A: arm("A"), B: arm("B") },
    retrievalContribution: { bTurns: b.length, classes, workerSearchAttempts: b.reduce((n, x) => n + x.searchCalls, 0), limitCalls: b.reduce((n, x) => n + x.limitCalls, 0),
      byQuestion: Object.fromEntries([...new Set(b.map((x) => x.question))].map((q) => [q, b.filter((x) => x.question === q).map((x) => ({ block: x.block, class: x.class, contributed: x.contributed }))])) },
    replayFidelity: { checkedCalls: fidelity.length, exact: fidelity.filter((c) => c.replayExact).length },
    failedOrIncomplete: attempts, admissionRefusals: refusals,
    deviations: ["B1-Q05 and B2-Q06 were refused by the cohort request limit (no run, no spend) and re-asked in fresh conversations",
      "B1 Q05, Q07, Q14, B2 and A2 ran on the corrected candidate (candidate-2.json): the smoke, A1 and B1 Q06, Q11, Q02 ran on 8db32d4"],
    turns: rows,
  };
  mkdirSync(new URL("analysis/", here), { recursive: true });
  writeFileSync(new URL("analysis/report.json", here), JSON.stringify(out, null, 2) + "\n", { flag: "wx" });
  console.log(JSON.stringify({ productLevel: out.productLevel, retrievalContribution: { ...out.retrievalContribution, byQuestion: undefined }, replayFidelity: out.replayFidelity, failedOrIncomplete: attempts.length }, null, 2));
}

function blind(sealed) {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  assert(sealed && isAbsolute(sealed), "--sealed <absolute path outside the repository>");
  const rel = relative(root, resolve(sealed));
  assert(rel.startsWith("..") || isAbsolute(rel), "The sealed mapping must be outside the repository");
  assert(!existsSync(sealed), "The sealed mapping exists; never overwritten");
  const questions = JSON.parse(readFileSync(new URL("../../evals/knowledge-retrieval/questions.json", import.meta.url), "utf8")).questions;
  const packets = [], mapping = [];
  for (const block of ["A1", "B1", "B2", "A2"]) {
    const bt = blockTurns(block);
    const record = { arm: bt.arm };
    for (const { turn, base } of bt.turns) {
      const view = has(`turns/${block}/${base}-view.json`) ? read(`turns/${block}/${base}-view.json`) : null;
      const t = view?.turns?.[0];
      // A truncated preview is replaced by the preserved full reply; a packet without its full reply is marked incomplete, never scored as whole.
      const full = t?.replyTruncated && has(`turns/${block}/${base}-reply.json`) ? read(`turns/${block}/${base}-reply.json`) : null;
      const fullText = full?.status === 200 && typeof full.body?.text === "string" && full.body.chars === t.replyChars ? full.body.text : null;
      const packetId = `R-${randomUUID().slice(0, 8)}`;
      packets.push({ packetId, questionId: turn.question, question: questions.find((q) => q.id === turn.question).text,
        state: t?.state ?? "not preserved", reply: fullText ?? t?.reply ?? null, replyComplete: !t?.replyTruncated || fullText !== null,
        citations: (t?.citations ?? []).map(({ reference, status, documentName, versionId, location }) => ({ reference, status, documentName, versionId, location })) });
      mapping.push({ packetId, block, arm: record.arm, conversationId: turn.conversationId });
    }
  }
  // Fisher-Yates over the packets; the mapping keeps its own order.
  for (let i = packets.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [packets[i], packets[j]] = [packets[j], packets[i]]; }
  mkdirSync(new URL("analysis/", here), { recursive: true });
  writeFileSync(sealed, JSON.stringify(mapping, null, 2) + "\n", { flag: "wx" });
  writeFileSync(new URL("analysis/blind-packets.json", here), JSON.stringify(packets, null, 2) + "\n", { flag: "wx" });
  console.log(`${packets.length} blinded packets written; mapping sealed outside the repository.`);
}

if (/[\\/]kr-sol-1[\\/]analyze\.mjs$/.test(process.argv[1] ?? "")) {
  const [command, flag, value] = process.argv.slice(2);
  if (command === "report") report();
  else if (command === "blind" && flag === "--sealed") blind(value);
  else throw new Error("usage: report | blind --sealed <file outside the repository>");
}
