// Shared by OrganizationStore and its feature modules: result helpers, the row type and the Seoul calendar date.
export type Fail = { ok: false; status: 400 | 403 | 404 | 409; error: string };
export const fail = (status: Fail["status"], error: string): Fail => ({ ok: false, status, error });
export const DENIED = fail(403, "not permitted");
export const NOT_FOUND = fail(404, "not found");
export const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
export type Row = Record<string, SqlStorageValue>;
/** The product's calendar day for system timestamps and overdue checks (Korea). */
export const seoulDate = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
/** ADR-70: the most distinct document versions one conversation can use (selected by the user and opened by Mira together). */
export const CONVERSATION_SOURCES = 60;
/** Company Knowledge kinds: a procedure (SOP), a working file (guidance, checklist, work instruction) or a blank company template. */
export type KnowledgeKind = "sop" | "working_file" | "template";
export const KNOWLEDGE_KINDS: readonly KnowledgeKind[] = ["sop", "working_file", "template"];
