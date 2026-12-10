// Knowledge retrieval evaluation: offline scorer and metadata-discovery baseline (no network, no model, no Cloudflare call).
//
//   node --import ./scripts/shim/register.mjs scripts/knowledge-retrieval-score.mjs verify          landmark literals occur in the corpus
//   node scripts/knowledge-retrieval-score.mjs metadata [--history] [--out f]                       arm A: today's metadata discovery
//   node scripts/knowledge-retrieval-score.mjs score <results.json> [...]                            metrics for one or more arm results
//   node scripts/knowledge-retrieval-score.mjs self-test                                             scorer checks on synthetic results
//
// Arms (docs/research/knowledge-retrieval-and-markdown-conversion.md §8): A metadata discovery; B native AI Search (document-level
// indexing, search only); C AI Search followed by original Reader verification (citations from Reader text only). Every arm writes:
//   { "arm": "...", "notes": "...", "results": [{ "questionId": "Q01", "documents": ["K01" | file name, ...ranked],
//     "passages": [{ "document": "K01", "text": "...", "location": "Page 4" }], "citations": [{ "document": "K01", "location": "Page 4", "quote": "..." }],
//     "reads": 0, "queries": 1, "latencyMs": 0, "costUsd": 0, "unindexed": ["K14"] }] }
// Absence from retrieval is never scored as absence of a requirement: unindexed or failed documents are reported per arm.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { basename } from "node:path";

const ROOT = new URL("../evals/knowledge-retrieval/", import.meta.url);
const read = (rel) => JSON.parse(readFileSync(new URL(rel, ROOT), "utf8"));
const manifest = read("corpus/manifest.json"), questions = read("questions.json").questions, key = read("evaluator/key.json");
const byId = new Map(manifest.documents.map((d) => [d.id, d]));
const idOf = (ref) => byId.has(ref) ? ref : manifest.documents.find((d) => basename(d.path) === basename(String(ref)))?.id ?? null;
const squash = (s) => String(s ?? "").replace(/\s+/g, "");
const landmark = new Map(key.landmarks.map((l) => [l.id, l]));
const pageOf = (loc) => /(?:page|p\.?)\s*(\d+)/i.exec(String(loc ?? ""))?.[1] ?? null;
const sameLocation = (got, want) => {
  const a = pageOf(got), b = pageOf(want);
  if (a || b) return a === b;
  return !!got && squash(got).toLowerCase().includes(squash(want).toLowerCase().replace(/^\[|\]$/g, "").slice(0, 12));
};

/** Arm A: the matching and ordering of OrganizationStore.discoverDocuments (src/product/organization.ts), over the registry metadata only. */
export function metadataDiscovery(query, { includeHistory = false } = {}) {
  const words = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  const families = new Map();
  for (const d of manifest.documents) families.set(d.document, [...(families.get(d.document) ?? []), d]);
  const found = [];
  for (const versions of families.values()) {
    const ordered = [...versions].sort((a, b) => (a.status === "superseded") - (b.status === "superseded") || String(b.effectiveFrom).localeCompare(String(a.effectiveFrom)));
    for (const v of includeHistory ? ordered : ordered.slice(0, 1)) {
      const hay = [v.title, basename(v.path), v.kind, v.applicability, v.changeNote, ""].join(" ").toLowerCase();
      const score = words.filter((w) => hay.includes(w)).length;
      if (words.length && !score) continue;
      found.push({ score, at: v.effectiveFrom, id: v.id });
    }
  }
  found.sort((x, y) => y.score - x.score || String(y.at).localeCompare(String(x.at)));
  return found.slice(0, 40).map((f) => f.id);
}

function scoreQuestion(q, r) {
  const docs = (r?.documents ?? []).map(idOf).filter(Boolean);
  const rank = (id) => { const i = docs.indexOf(id); return i < 0 ? Infinity : i + 1; };
  const recall = (k) => q.requiredDocuments.filter((d) => rank(d) <= k).length / q.requiredDocuments.length;
  const lastRequired = Math.max(...q.requiredDocuments.map(rank));
  const distractorAbove = q.distractors.filter((d) => rank(d) < lastRequired && rank(d) <= 5);
  const applicable = q.applicable ? rank(q.applicable.document) < Math.min(...q.applicable.not.map(rank)) && rank(q.applicable.document) !== Infinity : null;
  const passages = (r?.passages ?? []).map((p) => ({ ...p, id: idOf(p.document) }));
  const found = (ids) => ids.map((lid) => {
    const l = landmark.get(lid);
    const hit = passages.find((p) => p.id === l.doc && squash(p.text).includes(squash(l.literal)));
    return { id: lid, found: !!hit, located: hit && hit.location !== undefined ? sameLocation(hit.location, l.location) : null };
  });
  const pass = found(q.passages), cond = found(q.conditions);
  const distractorPassages = key.landmarks.filter((l) => l.id.startsWith("D") && q.distractors.includes(l.doc))
    .filter((l) => passages.some((p) => p.id === l.doc && squash(p.text).includes(squash(l.literal)))).map((l) => l.id);
  const cites = (r?.citations ?? []).map((c) => {
    const id = idOf(c.document);
    const supports = [...q.passages, ...q.conditions].map((x) => landmark.get(x)).find((l) => l.doc === id && squash(c.quote).includes(squash(l.literal)));
    return { correct: !!supports && sameLocation(c.location, supports.location), supports: supports?.id ?? null };
  });
  const cited = new Set(cites.filter((c) => c.correct).map((c) => c.supports));
  return {
    questionId: q.id, recall1: recall(1), recall3: recall(3), recall5: recall(5), allRequired5: recall(5) === 1, distractorAbove,
    applicableVersion: applicable, passageRecall: pass.length ? pass.filter((x) => x.found).length / pass.length : null,
    conditionRecall: cond.length ? cond.filter((x) => x.found).length / cond.length : null,
    locationAccuracy: (() => { const l = [...pass, ...cond].filter((x) => x.located !== null); return l.length ? l.filter((x) => x.located).length / l.length : null; })(),
    distractorPassages, citations: cites.length, citationPrecision: cites.length ? cites.filter((c) => c.correct).length / cites.length : null,
    citedRequired: r?.citations ? q.passages.filter((x) => cited.has(x)).length / q.passages.length : null,
    reads: r?.reads ?? null, queries: r?.queries ?? null, latencyMs: r?.latencyMs ?? null, costUsd: r?.costUsd ?? null, answered: !!r
  };
}

export function score(run) {
  const per = questions.map((q) => scoreQuestion(key.questions.find((k) => k.id === q.id), run.results.find((r) => r.questionId === q.id)));
  const mean = (f) => { const v = per.map(f).filter((x) => x !== null && x !== undefined); return v.length ? +(v.reduce((a, b) => a + Number(b), 0) / v.length).toFixed(3) : null; };
  return { arm: run.arm, questions: per.length, answered: per.filter((x) => x.answered).length,
    docRecall1: mean((x) => x.recall1), docRecall3: mean((x) => x.recall3), docRecall5: mean((x) => x.recall5), allRequired5: mean((x) => x.allRequired5),
    distractorAboveRequired: per.filter((x) => x.distractorAbove.length).length, applicableVersion: mean((x) => x.applicableVersion),
    passageRecall: mean((x) => x.passageRecall), conditionRecall: mean((x) => x.conditionRecall), locationAccuracy: mean((x) => x.locationAccuracy),
    distractorPassages: per.reduce((a, x) => a + x.distractorPassages.length, 0), citationPrecision: mean((x) => x.citationPrecision), citedRequired: mean((x) => x.citedRequired),
    readsPerQuestion: mean((x) => x.reads), queriesPerQuestion: mean((x) => x.queries), latencyMs: mean((x) => x.latencyMs),
    costUsd: per.some((x) => x.costUsd !== null) ? +per.reduce((a, x) => a + (x.costUsd ?? 0), 0).toFixed(5) : null,
    unindexed: [...new Set(run.results.flatMap((r) => r.unindexed ?? []))], perQuestion: per };
}

async function verify() {
  const { docxParts } = await import("../src/product/docx-text.ts");
  const texts = new Map(), skipped = [];
  for (const d of manifest.documents) {
    const bytes = readFileSync(new URL(d.path, ROOT));
    if (d.path.endsWith(".txt")) texts.set(d.id, bytes.toString("utf8"));
    else if (d.path.endsWith(".docx")) texts.set(d.id, (await docxParts(new Uint8Array(bytes)))?.parts.map((p) => p.text).join("\n") ?? "");
    else if (d.path.endsWith(".pdf")) {
      try { texts.set(d.id, execFileSync("pdftotext", ["-enc", "UTF-8", "-layout", new URL(d.path, ROOT).pathname.replace(/^\/([A-Z]:)/, "$1"), "-"]).toString("utf8")); }
      catch { skipped.push(`${d.id} (pdftotext unavailable)`); }
    }
  }
  let bad = 0;
  for (const l of key.landmarks) {
    if (!texts.has(l.doc)) continue;
    const ok = squash(texts.get(l.doc)).includes(squash(l.literal));
    if (!ok) { bad++; console.log(`MISSING ${l.id} ${l.doc} ${l.location}: ${l.literal}`); }
  }
  for (const d of manifest.documents) if (!existsSync(new URL(d.path, ROOT))) { bad++; console.log(`MISSING FILE ${d.id} ${d.path}`); }
  console.log(`${key.landmarks.length - bad}/${key.landmarks.length} landmarks found in the reference extraction${skipped.length ? `; not checked: ${skipped.join(", ")}` : ""}`);
  return bad === 0;
}

function selfTest() {
  const assert = (c, m) => { if (!c) { console.log("FAIL " + m); process.exitCode = 1; } else console.log("PASS " + m); };
  const perfect = { arm: "oracle", results: key.questions.map((q) => ({ questionId: q.id, documents: [...q.requiredDocuments, ...q.distractors],
    passages: [...q.passages, ...q.conditions].map((id) => { const l = landmark.get(id); return { document: l.doc, text: `... ${l.literal} ...`, location: l.location }; }),
    citations: q.passages.map((id) => { const l = landmark.get(id); return { document: l.doc, location: l.location, quote: l.literal }; }), reads: 1 })) };
  const s = score(perfect);
  assert(s.docRecall5 === 1 && s.allRequired5 === 1 && s.passageRecall === 1 && s.conditionRecall === 1 && s.locationAccuracy === 1 && s.citationPrecision === 1 && s.citedRequired === 1 && s.applicableVersion === 1 && s.distractorAboveRequired === 0, "an oracle run scores 1 on every metric");
  const wrong = { arm: "distractors-first", results: key.questions.map((q) => ({ questionId: q.id, documents: [...q.distractors, ...q.requiredDocuments],
    passages: key.landmarks.filter((l) => l.id.startsWith("D") && q.distractors.includes(l.doc)).map((l) => ({ document: l.doc, text: l.literal, location: l.location })),
    citations: [{ document: q.requiredDocuments[0], location: "Page 99", quote: "not in any landmark" }] })) };
  const w = score(wrong);
  assert(w.distractorAboveRequired > 0 && w.passageRecall === 0 && w.citationPrecision === 0 && w.applicableVersion === 0 && w.distractorPassages > 0, "distractors first, distractor passages and wrong citations are penalized");
  const moved = { arm: "wrong-page", results: perfect.results.map((r) => ({ ...r, passages: r.passages.map((p) => ({ ...p, location: /Page/.test(p.location) ? "Page 9" : p.location })) })) };
  assert(score(moved).locationAccuracy < 1, "a right passage at the wrong page is not location-accurate");
  assert(score({ arm: "empty", results: [] }).answered === 0, "missing results are unanswered, not zero-risk");
  const a = metadataDiscovery("Monitoring Visit Report template");
  assert(a.includes("K12") && !a.includes("K13"), "metadata discovery returns only the current version of a document by default");
  assert(metadataDiscovery("Monitoring Visit Report template", { includeHistory: true }).includes("K13"), "with history it also returns the superseded version");
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "verify") process.exit((await verify()) ? 0 : 1);
else if (cmd === "metadata") {
  const history = args.includes("--history");
  const run = { arm: history ? "A-metadata-history" : "A-metadata", notes: "Offline replica of discoverDocuments over registry metadata; query = the question's first 8 words (in a live turn Think chooses the query).",
    results: questions.map((q) => ({ questionId: q.id, documents: metadataDiscovery(q.text, { includeHistory: history }), passages: [], queries: 1, reads: 0, costUsd: 0 })) };
  const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
  if (out) writeFileSync(out, JSON.stringify(run, null, 1));
  const { perQuestion, ...summary } = score(run);
  console.log(JSON.stringify(summary, null, 1));
} else if (cmd === "score") {
  for (const f of args) { const { perQuestion, ...summary } = score(JSON.parse(readFileSync(f, "utf8"))); console.log(JSON.stringify({ file: f, ...summary }, null, 1)); }
} else if (cmd === "self-test") selfTest();
else { console.log("usage: verify | metadata [--history] [--out f] | score <results.json...> | self-test"); process.exit(2); }
