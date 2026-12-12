// Automatic organization of notes and Q&A threads (owner decision 2026-12-11): one Clef-flash call with typed questions (operational
// category, information type, the site it concerns among the project's sites) and, only when the user gave no title, one small generative
// call (title, one-line summary, tags), run concurrently. Results are applied directly as editable metadata; uncertain or failed answers
// leave neutral values. Nothing here touches visibility, access, blinding or any clinical judgement.

import type { EnrichResult } from "./organization";
import { confidentChoice, decide, generateJson, utilityProblem, type DecisionQuestion } from "../runtime/utility-models";

export const NOTE_CATEGORIES: Record<string, string> = {
  irb: "IRB/ethics submissions and approvals", contract: "Contracts and budgets", site_visit: "Site visits and monitoring", enrollment: "Subject screening and enrollment",
  edc_query: "EDC data and queries", safety: "Safety events (AE/SAE) and reporting", protocol_training: "Protocol, amendments and training", payment: "Payments and invoices",
  cra_change: "CRA or staff changes", documents: "Essential documents and document exchange", investigational_product: "Investigational product, storage and accountability", other: "None of the above"
};
export const INFO_TYPES: Record<string, string> = {
  reminder: "A personal reminder or to-do", site_practical: "Practical information about a site (contacts, logistics, habits)", reference: "Reference information for the project",
  observation: "An informal observation", discussion_topic: "A topic to discuss later", idea: "A work idea", other: "None of the above"
};
const TITLE_SYSTEM = "You organize short clinical-trial work notes written in Korean or English. Reply with one JSON object: {\"title\": a concise title of at most 30 characters, \"summary\": one sentence of at most 100 characters, \"tags\": up to 4 short keywords}. Write the title, summary and tags in the SAME language as the note: a Korean note gets a Korean summary, never an English one. The summary restates only what the note says, as faithfully as possible; a short note may be summarized nearly word for word. Never add a status, plan, date, cause, outcome or judgement the note does not state (do not add 예정, 완료, 확정, 필요, scheduled, confirmed when the note does not say so), and keep the note's own uncertainty and status words exactly (예정, 확정 아님, 미확인, 요청, possibly, not confirmed): never state a plan or rumour as a fact. Never include subject or patient identifiers, phone numbers or e-mail addresses. Do not invent facts.";

/**
 * Deterministic faithfulness checks on the generated summary (owner, 2026-12-12): a summary in another language than the note, or one that
 * adds a status or certainty word the note does not contain, is not kept (the note stays without a summary rather than a misleading one).
 */
const STATUS_WORDS = ["예정", "완료", "확정", "필요", "승인", "결정", "취소", "연기", "지연", "해결", "scheduled", "completed", "confirmed", "approved", "required", "cancelled", "resolved"];
const hangul = (t: string) => (t.match(/[\uAC00-\uD7A3]/g) ?? []).length, latin = (t: string) => (t.match(/[A-Za-z]/g) ?? []).length;
export function faithfulSummary(note: string, summary: string): boolean {
  // A note with any Korean (CRA notes mix Korean with English terms) must not get a summary without Korean; an all-English note, no Korean one.
  if (hangul(note) > 0 && hangul(summary) === 0 && latin(summary) > 0) return false;
  if (hangul(note) === 0 && hangul(summary) > 0) return false;
  const n = note.toLowerCase(), s = summary.toLowerCase();
  return !STATUS_WORDS.some((w) => s.includes(w) && !n.includes(w));
}

/** runIds: the claimed ledger identities of the two utility calls (closure F4), recoverable and never reused by a later dispatch. */
type Item = { kind: "note" | "qa"; id: string; revision: number; text: string; userFields: string[]; sites: { id: string; site_number: string; institution_name: string }[]; runIds?: [string, string] };

export async function enrich(env: Env, item: Item): Promise<EnrichResult> {
  const base = { kind: item.kind, id: item.id, revision: item.revision };
  const problem = utilityProblem(env as never);
  if (problem) return { ...base, ok: false, meta: { skipped: problem } };
  const questions: Record<string, DecisionQuestion> = {
    category: { type: "choice", instructions: "Which operational topic of a clinical trial is this mainly about?", criteria: NOTE_CATEGORIES }
  };
  if (item.kind === "note") questions.infoType = { type: "choice", instructions: "What kind of information is this note?", criteria: INFO_TYPES };
  if (item.sites.length) questions.site = { type: "choice", instructions: "Which study site is this mainly about? Choose none when it is not about one site or it is unclear.",
    criteria: { ...Object.fromEntries(item.sites.map((s) => [s.id, `Site ${s.site_number} ${s.institution_name}`])), none: "No single site, or unclear" } };
  const wantTitle = !item.userFields.includes("title");
  // Each call stands on its own: a failure of one (even of its settlement) never discards the other's paid result.
  const settledResult = <T,>(x: PromiseSettledResult<T>): T | { ok: false; error: string } => x.status === "fulfilled" ? x.value : { ok: false as const, error: String((x.reason as Error)?.message ?? x.reason).slice(0, 160) };
  const [ds, gs] = await Promise.allSettled([
    decide(env as never, item.text, questions, `organize:${item.id}:r${item.revision}`, item.runIds?.[0]),
    wantTitle || item.kind === "note" ? generateJson<{ title?: unknown; summary?: unknown; tags?: unknown }>(env as never, TITLE_SYSTEM, item.text, `title:${item.id}:r${item.revision}`, item.runIds?.[1]) : Promise.resolve(null)
  ]);
  const d = settledResult(ds), g = settledResult(gs);
  const out: EnrichResult = { ...base, ok: d.ok || !!g?.ok, meta: { decision: d.ok ? { ms: d.ms, costUsd: d.costUsd, answers: Object.fromEntries(Object.entries(d.answers).map(([k, a]) => [k, { choice: a.choice ?? null, confidence: a.confidence ?? null }])) } : { error: d.error }, text: g ? (g.ok ? { ms: g.ms, costUsd: g.costUsd } : { error: g.error }) : null } };
  if (d.ok) {
    // Ordinary, editable metadata: a plausible best guess is more useful than an empty field (owner decision); "other" stays empty.
    const category = confidentChoice(d.answers.category, 0.25);
    out.categories = category ? [category] : [];
    if (item.kind === "note") out.infoType = confidentChoice(d.answers.infoType, 0.25);
    const site = item.sites.length ? confidentChoice(d.answers.site, 0.5, "none") : null;
    out.sites = site ? [site] : [];
  }
  if (g?.ok) {
    const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
    if (wantTitle) out.title = str(g.value.title, 60) || null;
    if (item.kind === "note") { const sum = str(g.value.summary, 160); out.summary = sum && faithfulSummary(item.text, sum) ? sum : null; if (sum && !out.summary) out.meta = { ...(out.meta as Record<string, unknown>), summaryDropped: true }; }
    out.tags = Array.isArray(g.value.tags) ? g.value.tags.map((t) => str(t, 30)).filter(Boolean).slice(0, 4) : undefined;
  }
  return out;
}
