// Context management for long Think turns (owner, 2026-12-11): near the per-call input limit, older DOCUMENT READINGS in the step's message
// list are replaced by a stub. This is context management only: nothing is deleted from history, the recorded readings and evidence
// references (think_reader) are unchanged, the original tool call stays in the conversation so the source can be re-read through the
// normal authorized tools, and the stub keeps the reading's exact identity. Never compacted: user and assistant messages, the latest
// results, and every non-reading tool (records, Q&A, notes, citations, proposals), which carry findings and applicability constraints.

import { estimateInputTokens } from "./think-accounting";

/** Tools whose results are document TEXT that can be read again with the same call. Discovery and opening results (findDocuments,
 *  knowledgeSearch, openDocument) are never compacted: they carry candidate IDs, versions and applicability that choose the source. */
export const COMPACTABLE_TOOLS = new Set(["readDocument", "extractDocument", "read", "grep"]);
const IDENTITY = ["evidenceReference", "reference", "name", "documentName", "versionId", "sha256", "location", "page", "pages", "source", "path"];
const KEEP_LATEST = 4;
export const COMPACTED_NOTE = "Earlier reading removed from this step's context to stay within the input limit. The reading and its citation stay recorded and valid; call the same tool again with the same arguments to read the text.";

type Part = { type: string; toolName?: string; output: { type: string; value: unknown } };
type Message = { role: string; content: unknown };

/** Returns the messages with older large document readings stubbed while the estimate is above `start` of the limit (down to `target`). */
export function compactToolResults<M extends Message>(messages: M[], limit: number, start = 0.75, target = 0.6): { messages: M[]; compacted: number } {
  if (estimateInputTokens(messages) <= limit * start) return { messages, compacted: 0 };
  const out = messages.map((m) => (m.role === "tool" && Array.isArray(m.content) ? { ...m, content: [...(m.content as Part[])] } : m)) as M[];
  const results: [number, number][] = [];
  out.forEach((m, i) => { if (m.role === "tool" && Array.isArray(m.content)) (m.content as Part[]).forEach((p, j) => { if (p.type === "tool-result") results.push([i, j]); }); });
  const latest = new Set(results.slice(-KEEP_LATEST).map(([i, j]) => `${i}:${j}`));
  let compacted = 0;
  for (const [i, j] of results) {
    if (estimateInputTokens(out) <= limit * target) break;
    if (latest.has(`${i}:${j}`)) continue;
    const content = out[i]!.content as Part[];
    const part = content[j]!;
    if (!COMPACTABLE_TOOLS.has(part.toolName ?? "") || JSON.stringify(part.output).length < 4000) continue;
    const v = part.output.value;
    const identity = v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(IDENTITY.filter((k) => k in (v as object)).map((k) => [k, (v as Record<string, unknown>)[k]])) : {};
    content[j] = { ...part, output: { type: "json", value: { ...identity, compacted: true, note: COMPACTED_NOTE } } };
    compacted++;
  }
  return { messages: out, compacted };
}
