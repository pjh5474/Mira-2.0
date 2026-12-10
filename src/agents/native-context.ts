/**
 * Native Think conversation context for Product conversations: eligible history (ADR-81), compaction and conversation search (ADR-82)
 * and working memory (ADR-83). Plain functions over the installed Think session and the agent's SQLite. ProjectAgent keeps the lifecycle
 * hooks, the booked-turn binding, the eligibility admission and the metered model path; it passes them in explicitly.
 */
import type { LanguageModel, ToolSet, UIMessage } from "ai";
import { convertToModelMessages, streamText, tool } from "ai";
import { truncateOlderMessages } from "agents/chat";
import { z } from "zod";

/** Share of the per-call input ceiling (admission counts two characters per token) that Product history may use. */
export const HISTORY_INPUT_SHARE = 0.25;
export const MEMORY_MAX_TOKENS = 1500;
const MEMORY_DESCRIPTION = "Mira's own working notes for this conversation: preferences, working methods, current objective, material clarifications with turn references, evidence pointers (document, version and location, never a conclusion alone) and open questions. Not evidence, verification, approval or a human decision";
const SEARCH_DESCRIPTION = "Earlier messages of this conversation that are no longer shown; search by a distinctive word or phrase";
const SEARCH_HIT_CHARS = 1500;
const SEARCH_RESULT_CHARS = 6000;
/** Native overlay message ids (`agents/sessions` COMPACTION_PREFIX). */
const COMPACTION_PREFIX = "compaction_";
const SUMMARY_PREFIX = "Summary of earlier eligible exchanges, conversation context only; reopen originals for material claims";
const COMPACTION_OUTPUT_TOKENS = 1200;
const COMPACTION_INSTRUCTIONS = [
  "Summarize the earlier part of this clinical research conversation so the assistant can continue the same work. Write in the conversation's language.",
  "Keep the user's objectives, material clarifications with their turn references, decisions stated by the user, document names and versions mentioned, open questions and what remains unresolved.",
  "Keep evidence attribution exactly: copy document names, version IDs, locations (page, section, paragraph, table, cell) and evidence references verbatim with the statement they support, and keep deadline triggers and conditions with the requirement they belong to.",
  "Keep who said what and of what kind: original source text, the assistant's interpretation or calculation, user-provided information, decisions a person confirmed, and unresolved points. User statements and the assistant's earlier conclusions are not verified evidence. Do not add facts, approvals or conclusions that are not in the text. Write only the summary."
].join("\n");
/** An earlier reply that relied on a source missing from the current authorized catalog is not replayed. */
const WITHHELD_REPLY = "[Earlier reply withheld: a source it relied on is not available in this conversation now. Reopen current sources instead.]";

/** Provenance of each overlay Mira stores, and working-memory writes. Created with the agent's other tables. */
export const NATIVE_CONTEXT_TABLES = [
  "CREATE TABLE IF NOT EXISTS think_compaction (id TEXT PRIMARY KEY, run_id TEXT NOT NULL, runs TEXT NOT NULL, ids TEXT NOT NULL, at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS think_memory (seq INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, content TEXT NOT NULL, at INTEGER NOT NULL)"
];

/** A native message admitted for this turn: it belongs to a settled, answered booked request. */
export type AdmittedMessage = { runId: string; role: "user" | "assistant"; pointers?: { name: string; versionId?: string }[]; withheld?: boolean };
export type Admitted = Map<string, AdmittedMessage>;
type HistoryItem = { kind: "exchange" | "summary"; runs: string[]; ids: string[]; messages: UIMessage[] };
type Awaitable<T> = T | Promise<T>;
/** The parts of Think's session this module uses. */
export type ContextSession = {
  historyBatches(options: { leafId: string; newestFirst: true }): AsyncIterable<unknown[]>;
  getMessage(id: string): Promise<unknown>;
  compact(leafId: string): Promise<unknown>;
  getCompactions(): Awaitable<{ id: string; toMessageId: string; summary: string }[]>;
  search(query: string, options: { limit: number }): Promise<{ id: string; role: string; content: string }[]>;
};
/** The summary the native compaction function returns while Mira's compaction is in progress. */
export type PendingCompaction = { fromMessageId: string; toMessageId: string; summary: string } | null;

export const messageText = (message?: UIMessage) => message?.parts.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n") ?? "";
const summaryMessage = (id: string, runs: string[], summary: string): UIMessage =>
  ({ id, role: "assistant", parts: [{ type: "text", text: `${SUMMARY_PREFIX} (turns ${runs.join(", ")}):\n${summary}` }] });
/** Think 0.24's stepped read-time truncation window (`MODEL_RECENT_WINDOW` = 4 plus the `truncationStep` remainder); the SDK does not export it. */
const nativeKeepRecent = (count: number, step: number) =>
  count <= 4 ? 4 : step === Number.POSITIVE_INFINITY ? count : 4 + (count - 4) % (Number.isFinite(step) ? Math.max(1, Math.floor(step)) : 1);

/**
 * ADR-81 / ADR-82: the admitted history on the native active path ending at `leafId`, newest first, with overlays applied by the SDK.
 * Each admitted message contributes its text only, and a user message only with its own reply. An overlay is used only when Mira
 * recorded it and every message it covers is still admitted; a recorded overlay that fails that test is bypassed by reading its
 * covered rows by id (the SDK cannot withdraw one overlay but keeps the rows). An unrecorded overlay is never used (`unverified`).
 */
async function readHistory(session: ContextSession, sql: SqlStorage, leafId: string, admitted: Admitted) {
  const items: HistoryItem[] = [];
  let unverified = false;
  let reply: { runId: string; message: UIMessage } | undefined;
  const consider = (message: UIMessage) => {
    const entry = admitted.get(message.id);
    if (!entry || message.role !== entry.role) return;
    const text = messageText(message);
    if (entry.role === "assistant") {
      const body = entry.withheld ? WITHHELD_REPLY : text + (entry.pointers?.length
        ? "\nPreviously consulted versions (reopen in this turn if relevant): " + JSON.stringify(entry.pointers) : "");
      reply = { runId: entry.runId, message: { id: message.id, role: "assistant", parts: [{ type: "text", text: body }] } };
      return;
    }
    if (reply?.runId !== entry.runId) return;
    const user: UIMessage = { id: message.id, role: "user", parts: [{ type: "text", text: `User message from turn ${entry.runId}:\n${text}` }] };
    items.push({ kind: "exchange", runs: [entry.runId], ids: [message.id, reply.message.id], messages: [user, reply.message] });
    reply = undefined;
  };
  for await (const batch of session.historyBatches({ leafId, newestFirst: true })) {
    for (const message of batch as UIMessage[]) {
      if (!message.id.startsWith(COMPACTION_PREFIX)) { consider(message); continue; }
      const record = sql.exec<{ runs: string; ids: string }>("SELECT runs, ids FROM think_compaction WHERE id = ?", message.id.slice(COMPACTION_PREFIX.length)).toArray()[0];
      if (!record) { unverified = true; continue; }
      const runs: string[] = JSON.parse(record.runs);
      const ids: string[] = JSON.parse(record.ids);
      if (runs.length && ids.every((id) => admitted.has(id) && !admitted.get(id)!.withheld)) {
        items.push({ kind: "summary", runs, ids, messages: [summaryMessage(message.id, runs, messageText(message))] });
        continue;
      }
      for (const id of [...ids].reverse()) {
        const original = await session.getMessage(id);
        if (original) consider(original as UIMessage);
      }
    }
  }
  return { items, unverified };
}

/**
 * ADR-82: one summary of admitted items that no longer fit, made by `model` (the turn's metered model; the call is an invocation of the
 * booked request and is never retried) and stored with the native `session.compact()`, plus Mira's provenance record.
 */
async function compactHistory(a: { session: ContextSession; sql: SqlStorage; runId: string; leafId: string; older: HistoryItem[]; model: LanguageModel;
  maxInputTokens: number; maxOutputTokens: number; providerOptions: Record<string, Record<string, unknown>>; pending: (result: PendingCompaction, live: () => boolean) => void;
  signal: AbortSignal; active: () => boolean }): Promise<HistoryItem> {
  // F3: the summary call carries the turn's cancellation and the booked request's absolute deadline (it runs before Think's own turn
  // timeout exists); an abort reaches the in-flight provider request, whose usage then stays unknown (never a guessed zero).
  if (a.signal.aborted) throw new Error("the turn was cancelled or its deadline passed");
  const chronological = [...a.older].reverse();
  const source = chronological.flatMap((item) => item.messages).map((m) => `${m.role === "user" ? "USER" : "MIRA"}: ${messageText(m)}`).join("\n\n");
  if (source.length > a.maxInputTokens) throw new Error("history to compact exceeds the summary input share");
  const callsBefore = a.sql.exec<{ n: number }>("SELECT COUNT(*) n FROM think_call WHERE run_id = ?", a.runId).one().n;
  const result = streamText({ model: a.model, system: COMPACTION_INSTRUCTIONS, prompt: source, maxOutputTokens: Math.min(COMPACTION_OUTPUT_TOKENS, a.maxOutputTokens),
    maxRetries: 0, providerOptions: a.providerOptions as never, abortSignal: a.signal });
  const summary = (await result.text).trim();
  if (!summary) throw new Error("empty summary");
  // F4: only a summary that finished normally and whose usage is established may replace originals. A summary stopped by its output
  // limit, cancelled, failed or without terminal usage is never published; the caller falls back to the originals with the notice.
  if (await result.finishReason !== "stop") throw new Error("the summary did not finish normally");
  const calls = a.sql.exec<{ state: string; finish: string | null }>("SELECT state, finish FROM think_call WHERE run_id = ? ORDER BY n", a.runId).toArray();
  const call = calls[callsBefore];
  if (calls.length !== callsBefore + 1 || call?.state !== "usage" || call.finish !== "completed") throw new Error("the summary invocation has no established, completed usage");
  const runs = [...new Set(chronological.flatMap((item) => item.runs))];
  const ids = chronological.flatMap((item) => item.ids);
  const from = ids[0];
  const to = ids.at(-1);
  if (!from || !to) throw new Error("nothing to compact");
  // F4 (residual): the publication is fenced at the native write. The turn must still be live (not cancelled, not past its deadline) and
  // its booked request still active: before the summary is offered, inside the native compaction callback (the caller checks `live`),
  // and again immediately before Mira records the overlay's provenance. An overlay stored by an interrupted publication stays
  // unrecorded, so readHistory never uses it (`unverified`: the existing originals' fallback with its notice).
  const live = () => !a.signal.aborted && a.active();
  if (!live()) throw new Error("the turn ended before the summary was published");
  a.pending({ fromMessageId: from, toMessageId: to, summary }, live);
  try {
    if (!await a.session.compact(a.leafId)) throw new Error("the session did not store the compaction");
  } finally { a.pending(null, () => false); }
  const record = (await a.session.getCompactions()).filter((c) => c.toMessageId === to && c.summary === summary).at(-1);
  if (!record) throw new Error("compaction record unavailable");
  if (!live()) throw new Error("the turn ended during publication; the stored overlay stays unverified");
  a.sql.exec("INSERT OR REPLACE INTO think_compaction (id, run_id, runs, ids, at) VALUES (?,?,?,?,?)", record.id, a.runId, JSON.stringify(runs), JSON.stringify(ids), Date.now());
  return { kind: "summary", runs, ids, messages: [summaryMessage(`${COMPACTION_PREFIX}${record.id}`, runs, summary)] };
}

/**
 * The model-facing Product history: admitted items newest first within `budgetChars`; when older items do not fit, they are compacted
 * (or, when compaction fails, dropped whole and reported as `omitted`). Think's read-time truncation and conversion shape the result.
 */
export async function productHistory(a: { session: ContextSession; sql: SqlStorage; runId: string; leafId: string; admitted: Admitted; budgetChars: number;
  truncationStep: number; model: LanguageModel; maxInputTokens: number; maxOutputTokens: number; providerOptions: Record<string, Record<string, unknown>>;
  pending: (result: PendingCompaction, live: () => boolean) => void; signal: AbortSignal; active: () => boolean }) {
  const { items, unverified } = await readHistory(a.session, a.sql, a.leafId, a.admitted);
  let used = 0;
  let cut = items.length;
  for (let i = 0; i < items.length; i++) {
    const size = items[i]!.messages.reduce((n, m) => n + messageText(m).length, 0);
    if (used + size > a.budgetChars) { cut = i; break; }
    used += size;
  }
  const kept = items.slice(0, cut);
  const older = items.slice(cut);
  const compacted = older.length ? await compactHistory({ ...a, older }).catch(() => undefined) : undefined;
  const history = [...(compacted ? [compacted] : []), ...kept.reverse()].flatMap((item) => item.messages);
  // The current request follows the history, so the native full-fidelity window counts it.
  const keepRecent = nativeKeepRecent(history.length + 1, a.truncationStep) - 1;
  const truncated = truncateOlderMessages(history, { keepRecent, toolOutputs: false }) as UIMessage[];
  return { messages: await convertToModelMessages(truncated), omitted: unverified || (older.length > 0 && !compacted), compacted: !!compacted };
}

/**
 * ADR-83: the published working memory is the newest write of an eligible turn (settled, known cost, both acknowledgements, answered);
 * the turn in progress also sees its own writes. A failed, cancelled, refused or unreconciled turn never publishes its writes.
 */
export const readWorkingMemory = (sql: SqlStorage, activeRunId: string | undefined) =>
  sql.exec<{ content: string }>(`SELECT m.content FROM think_memory m JOIN think_req r ON r.run_id = m.run_id
    WHERE m.run_id = ? OR (r.settle_kind = 'settle' AND r.cost_known = 1 AND r.exp_ack = 1 AND r.case_ack = 1 AND r.outcome = 'answered')
    ORDER BY m.seq DESC LIMIT 1`, activeRunId ?? "").toArray()[0]?.content ?? "";

export const recordWorkingMemory = (sql: SqlStorage, runId: string, content: string) =>
  void sql.exec("INSERT INTO think_memory (run_id, content, at) VALUES (?,?,?)", runId, content, Date.now());

/** ADR-82: native full-text session search, of which only this turn's admitted, non-withheld messages reach the model. */
export async function searchConversation(session: ContextSession, admitted: Admitted | null, query: string): Promise<string> {
  if (!admitted) return "No earlier conversation is available in this turn.";
  const hits = (await session.search(query, { limit: 50 })).filter((hit) => {
    const entry = admitted.get(hit.id);
    return !!entry && entry.role === hit.role && !entry.withheld;
  });
  let out = "";
  for (const hit of hits) {
    const entry = admitted.get(hit.id)!;
    const line = `[turn ${entry.runId}, ${entry.role === "user" ? "user" : "Mira"}] ${hit.content.slice(0, SEARCH_HIT_CHARS)}`;
    if (out.length + line.length > SEARCH_RESULT_CHARS) break;
    out += (out ? "\n\n" : "") + line;
  }
  return out ? `Earlier eligible text of this conversation (context only; reopen originals for material claims):\n${out}` : "No matching earlier exchange.";
}

/**
 * ADR-82 / ADR-83: the two native context blocks of a Product conversation. `working_memory` is writable and re-read every turn
 * (`whenChanged: "remind"`); `conversation_search` is a search-only provider.
 */
export const productContextBlocks = (memory: { get: () => string; set: (content: string) => Promise<void> }, search: (query: string) => Promise<string>) => [
  { label: "working_memory", description: MEMORY_DESCRIPTION, maxTokens: MEMORY_MAX_TOKENS, whenChanged: "remind" as const,
    provider: { get: async () => memory.get(), set: memory.set } },
  { label: "conversation_search", description: SEARCH_DESCRIPTION, provider: { get: async () => "", search } }
];

/**
 * Think's native `set_context` and `search_context`, declared with the strict schemas the Responses request check requires. Writes and
 * limits stay with the native context blocks (setBlock / appendToBlock -> the working-memory provider); search uses the same provider.
 */
export const productContextTools = (blocks: { setBlock(label: string, content: string): Promise<{ tokens: number; maxTokens?: number }>; appendToBlock(label: string, content: string): Promise<{ tokens: number; maxTokens?: number }> },
  search: (query: string) => Promise<string>): ToolSet => ({
  set_context: tool({
    description: "Write to your working_memory context block: replace (default) or append. Writes are kept for this conversation once this turn completes.",
    inputSchema: z.strictObject({ label: z.literal("working_memory"), content: z.string(), action: z.enum(["replace", "append"]).optional() }),
    execute: async ({ content, action }) => {
      try {
        const block = action === "append" ? await blocks.appendToBlock("working_memory", content) : await blocks.setBlock("working_memory", content);
        return `Written to working_memory. Usage: ${block.tokens}/${block.maxTokens ?? MEMORY_MAX_TOKENS} tokens`;
      } catch (error) { return `Error: ${error instanceof Error ? error.message : String(error)}`; }
    }
  }),
  search_context: tool({
    description: "Search earlier messages of this conversation that are no longer shown. ONLY the conversation_search block is searchable.",
    inputSchema: z.strictObject({ label: z.literal("conversation_search"), query: z.string().min(1) }),
    execute: async ({ query }) => search(query)
  })
});
