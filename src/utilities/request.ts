// ONE validation contract for a utility request, shared by direct invocation (Studio form/API) and Think delegation. Pure module.
// - Closed, typed arguments (no free-form parameter map): an applicable-version LOOKUP carries typed queries; an INVENTORY request carries none.
// - A lookup is never silently downgraded to an inventory (and an inventory never silently becomes a lookup): malformed queries are refused.
// - Source files are identified by opaque ids that exist only for files of THIS case; names are labels, never selectors the model invents.
import { z } from "zod";
import { UTILITIES, parseQueries, type Query, type UtilityContract } from "./contracts";
import { parseWhen } from "./timeline/model";

export const INTENTS = ["inventory", "lookup"] as const;
export type Intent = (typeof INTENTS)[number];

/** Opaque id of a case file: position + content-hash prefix. Stable for the life of the case (files are append-only). */
export const caseFileId = (f: { sha256: string }, index: number) => `f${index + 1}-${f.sha256.slice(0, 8)}`;
export const caseFileIds = (files: { name: string; sha256: string }[]) => files.map((f, i) => ({ id: caseFileId(f, i), name: f.name }));

const QueryZ = z.object({
  family: z.string().min(1).max(80).describe("Family of the document whose version is requested, e.g. protocol, icf-master or icf-site. A supporting register or notice does not supply the target family."),
  siteId: z.string().min(1).max(80).describe("Explicit site identifier verbatim, including leading zeros and punctuation. Clarify missing or ambiguous identifiers."),
  eventDate: z.string().min(8).max(32).describe("event date YYYY-MM-DD")
}).strict();

/** The schema the Think action advertises to the model (JSON Schema is generated from this; extra keys are rejected). */
export const StartUtilityInput = z.object({
  utilityId: z.enum(Object.keys(UTILITIES) as [string, ...string[]]),
  intent: z.enum(INTENTS).describe("inventory = timeline and document list only; lookup = also answer which version applied at a site on a date (needs queries)"),
  fileIds: z.array(z.string().min(1).max(40)).min(1).max(40).describe("Opaque ids from listCaseFiles for relevant case files whose extensions are listed in the utility's accepts field."),
  queries: z.array(QueryZ).max(20).optional().describe("required for lookup, forbidden for inventory: one entry per requested family, site and date")
}).strict();
export type StartUtilityInputT = z.infer<typeof StartUtilityInput>;

export interface NormalizedRequest { utilityId: string; intent: Intent; files: string[]; queries: Query[]; params: Record<string, string> }
export type Normalized = { ok: true; request: NormalizedRequest } | { ok: false; errors: string[] };

const queryLine = (q: Query) => `${q.family} | ${q.siteId} | ${q.eventDate}`;
const ext = (n: string) => (n.split(".").pop() ?? "").toLowerCase();

/**
 * Validate and normalize ONE request against the contract and the case's files. `files` are case file NAMES; `queries` are typed queries or the
 * Studio's text form ("family | site | date" per line), which is parsed here so both entries share the same checks.
 */
export function normalizeRequest(a: { utilityId: string; files: string[]; intent?: Intent; queries?: Query[] | string }, caseFiles: { name: string }[]): Normalized {
  const errors: string[] = [];
  const contract: UtilityContract | undefined = UTILITIES[a.utilityId];
  if (!contract) return { ok: false, errors: ["unknown utility"] };
  let queries: Query[];
  if (typeof a.queries === "string") {
    const p = parseQueries(a.queries);
    errors.push(...p.errors);
    queries = p.queries;
  } else queries = a.queries ?? [];
  const intent: Intent = a.intent ?? (queries.length || (typeof a.queries === "string" && a.queries.trim()) ? "lookup" : "inventory");
  if (intent === "inventory" && (queries.length || (typeof a.queries === "string" && a.queries.trim()))) errors.push("an inventory request carries no queries (use intent lookup)");
  if (intent === "lookup" && !queries.length) errors.push("a lookup needs at least one query: document family, site and event date");
  const seen = new Set<string>();
  for (const [i, q] of queries.entries()) {
    const label = `query ${i + 1}`;
    if (!q.family.trim() || !q.siteId.trim()) errors.push(`${label}: family and site are required`);
    if (/[|\r\n]/.test(q.family + q.siteId + q.eventDate)) errors.push(`${label}: '|' and line breaks are not allowed`);
    if (!/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})?/.test(q.eventDate.trim()) || !parseWhen(q.eventDate)) errors.push(`${label}: event date must be a valid ISO date (YYYY-MM-DD)`);
    const k = queryLine(q).toLowerCase();
    if (seen.has(k)) errors.push(`${label}: duplicate of an earlier query`);
    seen.add(k);
  }
  const names = new Set(caseFiles.map((f) => f.name));
  if (a.files.length < contract.inputs.min || a.files.length > contract.inputs.max) errors.push(`choose ${contract.inputs.min}-${contract.inputs.max} files`);
  if (new Set(a.files).size !== a.files.length) errors.push("the same file is listed twice");
  for (const n of a.files) {
    if (!names.has(n)) errors.push("a selected file is not part of this case");
    else if (!contract.inputs.accept.includes(ext(n))) errors.push(`file type .${ext(n)} is not accepted by this utility (${contract.inputs.accept.join(", ")})`);
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, request: { utilityId: a.utilityId, intent, files: a.files, queries, params: queries.length ? { queries: queries.map(queryLine).join("\n") } : {} } };
}

/** Think form: typed input with opaque file ids -> the same normalization. Unknown ids are refused, never matched by name. */
export function normalizeThinkInput(input: unknown, caseFiles: { name: string; sha256: string }[]): Normalized {
  const p = StartUtilityInput.safeParse(input);
  if (!p.success) return { ok: false, errors: p.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "input"}: ${i.message}`) };
  const byId = new Map(caseFileIds(caseFiles).map((f) => [f.id, f.name]));
  const unknown = p.data.fileIds.filter((id) => !byId.has(id));
  if (unknown.length) return { ok: false, errors: [`unknown file id(s): ${unknown.slice(0, 5).join(", ")} (use ids from listCaseFiles)`] };
  return normalizeRequest({ utilityId: p.data.utilityId, intent: p.data.intent, files: p.data.fileIds.map((id) => byId.get(id)!), queries: p.data.queries }, caseFiles);
}
