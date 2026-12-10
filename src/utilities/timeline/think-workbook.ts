import type { ThinkWorkspace } from "@cloudflare/think";
import { z } from "zod";
import { buildXlsx, XLSX_MIME } from "../../export/xlsx";
import type { WorkspaceSource } from "../../studio/think-sources";
import { parseWhen } from "./model";

const label = (max: number) => z.string().trim().min(1).max(max);
const evidence = z.strictObject({ source: z.string().regex(/^source-[0-9]{2}\.txt$/), quote: label(350) });
export const TimelineWorkbookInput = z.strictObject({
  rows: z.array(z.strictObject({
    family: label(80), version: label(60), site: label(80), role: label(80), date: label(60),
    qualification: z.string().max(250), evidence
  })).min(1).max(16),
  questions: z.array(label(300)).max(10)
});
export type WorkbookInput = z.infer<typeof TimelineWorkbookInput>;
type Source = { path: string; name: string; sha256: string };
const lf = (text: string) => text.replace(/\r\n?/g, "\n");
export function workbookIdentity(input: WorkbookInput): string {
  return JSON.stringify([input.rows.map((r) => [r.family, r.version, r.site, r.role, r.date, r.qualification, r.evidence.source, lf(r.evidence.quote)]), input.questions]);
}
export const timelineRoot = (runId: string) => `/workspace/timeline-inputs/${runId}`;
/**
 * The path a confined workspace tool actually opened, relative to the run's root, or null when it lies outside that root. Same
 * resolution as the pinned @cloudflare/computer confinement (normalizeRootedPath): empty and "." segments drop, ".." pops, a relative
 * path resolves against the root. "././source-02.txt" and "${root}/x/../source-02.txt" are therefore "source-02.txt"; another run's root is null.
 */
export function canonicalSourcePath(root: string, input: string) {
  const normalize = (path: string) => {
    const parts: string[] = [];
    for (const part of path.split("/")) {
      if (part === "" || part === ".") continue;
      if (part === "..") parts.pop(); else parts.push(part);
    }
    return `/${parts.join("/")}`;
  };
  const base = normalize(root);
  const absolute = normalize(input.startsWith("/") ? input : `${base}/${input}`);
  return absolute.startsWith(`${base}/`) ? absolute.slice(base.length + 1) : null;
}
export const timelineName = "document-timeline.xlsx";
export const workspaceWorkbookName = "workbook.xlsx";
export const timelineKey = (caseId: string, runId: string, name = timelineName) => `studio/${caseId}/think/${runId}/${name}`;
export const digest = async (bytes: ArrayBuffer) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function readPublishedWorkbook(bucket: Pick<R2Bucket, "get">, caseId: string, runId: string,
  artifact: { name: string; size: number; sha256: string }) {
  const obj = await bucket.get(timelineKey(caseId, runId, artifact.name));
  if (!obj || obj.size !== artifact.size) return { ok: false as const, error: "stored workbook missing or damaged" };
  const bytes = await obj.arrayBuffer();
  if (bytes.byteLength !== artifact.size || await digest(bytes) !== artifact.sha256) return { ok: false as const, error: "stored workbook failed integrity check" };
  return { ok: true as const, bytes };
}

export async function saveTimelineWorkbook(bucket: Pick<R2Bucket, "get" | "put">, key: string, inputHash: string,
  render: () => Promise<Uint8Array<ArrayBuffer>>, checkActive: () => void) {
  let saved = await bucket.get(key);
  if (!saved) {
    const bytes = await render();
    const sha256 = await digest(bytes.buffer);
    checkActive();
    await bucket.put(key, bytes, { onlyIf: { etagDoesNotMatch: "*" }, customMetadata: { inputHash, sha256 }, httpMetadata: { contentType: XLSX_MIME } });
    saved = await bucket.get(key);
  }
  if (!saved || saved.customMetadata?.inputHash !== inputHash) throw new Error("workbook read-back failed");
  const bytes = await saved.arrayBuffer();
  const sha256 = await digest(bytes);
  if (bytes.byteLength !== saved.size || sha256 !== saved.customMetadata.sha256) throw new Error("workbook integrity check failed");
  checkActive();
  return { sha256, size: saved.size };
}

export async function stageTimeline(env: Env, workspace: ThinkWorkspace, caseId: string, runId: string): Promise<Source[]> {
  const c = await env.CaseLedger.getByName(caseId).view();
  const files = c.files.filter((f) => /\.(txt|md)$/i.test(f.name));
  if (!files.length || files.length > 8 || files.some((f) => f.size > 6144) || files.reduce((sum, f) => sum + f.size, 0) > 16000) {
    throw new Error("Timeline needs 1–8 registered text files, at most 6 KiB each and 16,000 bytes total");
  }
  const root = timelineRoot(runId);
  await workspace.fs.mkdir(root, { recursive: true });
  const sources: Source[] = [];
  for (const [i, file] of files.entries()) {
    if (!file.key.startsWith(`studio/${caseId}/inputs/`)) throw new Error("invalid case source");
    const object = await env.MIRA_FILES.get(file.key);
    if (!object || object.size !== file.size) throw new Error("registered source is unavailable");
    const bytes = await object.arrayBuffer();
    if (await digest(bytes) !== file.sha256) throw new Error("registered source changed");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (text.includes("\0") || !text.trim()) throw new Error("registered text source is invalid");
    const path = `source-${String(i + 1).padStart(2, "0")}.txt`;
    await workspace.fs.writeFile(`${root}/${path}`, lf(text));
    sources.push({ path, name: file.name, sha256: file.sha256 });
  }
  await workspace.fs.writeFile(`${root}/sources.txt`, JSON.stringify({
    title: c.title, sources, unavailableFormats: c.files.filter((f) => !files.includes(f)).map((f) => f.name)
  }, null, 2));
  return sources;
}

export async function makeTimelineWorkbook(workspace: ThinkWorkspace, runId: string, sources: Source[], input: WorkbookInput) {
  const sourceText = new Map<string, string>();
  const rows = [];
  const refs = [];
  for (const [i, row] of input.rows.entries()) {
    const source = sources.find((s) => s.path === row.evidence.source);
    if (!source) throw new Error("evidence source is outside this request");
    if (!sourceText.has(source.path)) sourceText.set(source.path, await workspace.fs.readFile(`${timelineRoot(runId)}/${source.path}`, { encoding: "utf8" }));
    const text = sourceText.get(source.path)!;
    const quote = lf(row.evidence.quote);
    const location = quoteLocation(text, quote);
    const date = parseWhen(row.date, 0);
    const displayed = date?.precision === "day" ? new Date(date.start) : row.date;
    rows.push([row.family, row.version, row.site, row.role, displayed, row.qualification, i + 1]);
    refs.push([i + 1, source.name, source.sha256, location, quote]);
  }
  const columns = (...headers: string[]) => headers.map((header) => ({ header, width: header === "Exact quote" ? 65 : 24 }));
  return buildXlsx([
    { name: "Timeline", note: "Synthetic case. Agent draft for CRA review. Matching text establishes provenance. Date roles, associations and clinical conclusions need review.",
      columns: columns("Family", "Version", "Site or scope", "Date role", "Date", "Qualification", "Evidence ID"), rows },
    { name: "Sources", columns: columns("Evidence ID", "Registered file", "Original SHA-256", "Text location", "Exact quote (LF)"), rows: refs },
    { name: "Open questions", columns: columns("Unresolved item"), rows: input.questions.map((q) => [q]) }
  ]);
}

function quoteLocation(text: string, quote: string) {
  const at = text.indexOf(quote);
  if (at < 0) throw new Error("evidence quote does not occur in this source");
  const first = text.slice(0, at).split("\n").length;
  const last = first + quote.split("\n").length - 1;
  return text.indexOf(quote, at + 1) >= 0 ? "Repeated quote" : first === last ? `Line ${first}` : `Lines ${first}–${last}`;
}

export const WorkspaceWorkbookInput = z.strictObject({
  sheets: z.array(z.strictObject({
    name: label(31),
    columns: z.array(z.strictObject({ header: label(60), width: z.number().int().min(10).max(64).optional() })).min(1).max(10),
    rows: z.array(z.array(z.union([z.string().max(350), z.number(), z.boolean(), z.null(),
      z.strictObject({ date: z.iso.date() }),
      z.strictObject({ evidence: z.array(z.number().int().min(1).max(16)).min(1).max(8) })
    ])).max(10)).min(1).max(30)
  })).min(1).max(3),
  evidence: z.array(z.strictObject({ source: z.string().regex(/^(?:source-[0-9]{2}(?:-part-[0-9]{2})?\.txt|ev-[0-9]{4,6})$/), quote: label(350) })).min(1).max(16)
});
type WorkspaceWorkbook = z.infer<typeof WorkspaceWorkbookInput>;
export type WorkbookExcerpt = { source: WorkspaceSource; location: string; text: string; limitations: string };

export async function makeWorkspaceWorkbook(workspace: ThinkWorkspace, runId: string, sources: WorkspaceSource[], input: WorkspaceWorkbook,
  excerpts = new Map<string, WorkbookExcerpt>()) {
  if (input.sheets.some((sheet) => sheet.name.toLowerCase() === "sources" || sheet.rows.some((row) => row.length !== sheet.columns.length))) {
    throw new Error("Each workbook row needs the same width as its header, and Sources is reserved for evidence.");
  }
  const refs = [];
  for (const [index, ref] of input.evidence.entries()) {
    const excerpt = excerpts.get(ref.source);
    const source = excerpt?.source ?? sources.find((entry) => entry.alias === ref.source);
    if (!source) throw new Error("evidence source is outside this request");
    const text = excerpt?.text ?? await workspace.fs.readFile(`${timelineRoot(runId)}/${ref.source}`, { encoding: "utf8" });
    const quote = lf(ref.quote);
    if (!text.includes(quote)) throw new Error(`evidence E${index + 1} quote does not occur in ${ref.source}`);
    refs.push([`E${index + 1}`, source.name, source.sha256, source.representation?.sha256 ?? null,
      excerpt ? `${excerpt.location} · ${quoteLocation(text, quote)} in reading result` : quoteLocation(text, quote),
      quote, excerpt?.location ?? source.representation?.locations ?? "Original text lines", excerpt?.limitations ?? source.representation?.limitations ?? null]);
  }
  const sheets = input.sheets.map((sheet) => {
    const rows = sheet.rows.map((row) => row.map((cell) => {
      if (cell === null || typeof cell !== "object") return cell;
      if ("date" in cell) {
        if (cell.date < "1900-01-01") throw new Error("Excel date cells must be on or after 1900-01-01");
        return new Date(cell.date + "T00:00:00Z");
      }
      if (cell.evidence.some((id) => id > refs.length)) throw new Error("evidence reference has no Sources entry");
      return cell.evidence.map((id) => `E${id}`).join(", ");
    }));
    const columns = sheet.columns.map((column, i) => ({
      ...column, width: column.width ?? Math.min(44, Math.max(14, column.header.length + 3,
        ...rows.map((row) => typeof row[i] === "string" ? Array.from(String(row[i])).length + 3 : 14)))
    }));
    return { name: sheet.name, columns, rows };
  });
  return buildXlsx([...sheets, {
    name: "Sources",
    columns: ["Evidence ID", "Original file", "Original SHA-256", "Representation SHA-256", "Reading location", "Exact quote", "Available locations", "Limitations"]
      .map((header) => ({ header, width: header === "Exact quote" ? 64 : 26 })),
    rows: refs
  }]);
}

export { XLSX_MIME };
