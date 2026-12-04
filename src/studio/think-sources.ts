import type { ThinkWorkspace } from "@cloudflare/think";
import { z } from "zod";
import { digest, timelineRoot } from "../utilities/timeline/think-workbook";
import type { CaseFile, CaseState, TextReadingIssue } from "./ledger-core";
import { ORIGINAL_FILE_BYTES } from "../runtime/document-reader";

const MAX_SOURCE_BYTES = 6144;
const MAX_TOTAL_BYTES = 16000;
const MAX_READABLE = 8;
export const representationBodyLimit = 16000;
const label = (max: number) => z.string().trim().min(1).max(max);
export const representationInput = z.strictObject({
  name: label(180), originalSha256: z.string().regex(/^[a-f0-9]{64}$/),
  reader: label(100), locations: label(140), limitations: label(240),
  text: z.string().min(1).max(MAX_SOURCE_BYTES)
});
export const binarySource = (name: string) => /\.(pdf|docx|xlsx)$/i.test(name);
const directSource = (name: string) => /\.(txt|md)$/i.test(name);
export const boundedOriginalText = (name: string, size: number) => directSource(name) && size <= MAX_SOURCE_BYTES;
export function validSourceText(text: string) {
  const bytes = new TextEncoder().encode(text);
  return !!text.trim() && !text.includes("\0") && bytes.length <= MAX_SOURCE_BYTES &&
    new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes) === text;
}

function decodeSourceText(bytes: ArrayBuffer): { text: string; issue: null } | { issue: TextReadingIssue } {
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return { issue: "invalid_utf8" }; }
  if (text.includes("\0")) return { issue: "nul_byte" };
  if (!text.trim()) return { issue: "empty_text" };
  return { text: text.replace(/\r\n?/g, "\n"), issue: null };
}

export async function inspectOriginalText(bucket: R2Bucket, file: Pick<CaseFile, "key" | "size" | "sha256">): Promise<TextReadingIssue | null> {
  const object = await bucket.get(file.key);
  if (!object || object.size !== file.size) return "source_unavailable";
  const bytes = await object.arrayBuffer();
  if (await digest(bytes) !== file.sha256) return "source_unavailable";
  return decodeSourceText(bytes).issue;
}

/** Old registrations lack a text check. Resolve them without replacing the original or rewriting previous snapshots. */
export async function checkLegacyText(bucket: R2Bucket, caseId: string, files: CaseFile[], inputPrefix = `studio/${caseId}/inputs/`) {
  const checked: CaseFile[] = [];
  for (const file of files) {
    if (file.textReadingIssue === undefined && boundedOriginalText(file.name, file.size)) {
      const textReadingIssue = file.key.startsWith(inputPrefix) ? await inspectOriginalText(bucket, file) : "source_unavailable";
      checked.push({ ...file, textReadingIssue });
    } else checked.push(file);
  }
  return checked;
}

export function sourceAvailability(file: CaseFile, originals = false) {
  const { name, size, sha256, role, at, ackId, representation, textReadingIssue, knowledge } = file;
  const reading = representation && { sha256: representation.sha256, size: representation.size,
    reader: representation.reader, locations: representation.locations, limitations: representation.limitations };
  const access = directSource(name) ? size > MAX_SOURCE_BYTES ? "too_large" : textReadingIssue ? "unreadable" : "direct"
    : reading ? "prepared" : binarySource(name) ? originals ? size <= ORIGINAL_FILE_BYTES ? "original" : "too_large" : "needs_representation" : "unsupported";
  const reason = textReadingIssue && {
    invalid_utf8: "The original is not valid UTF-8.",
    empty_text: "The original has no readable text.",
    nul_byte: "The original contains a NUL byte.",
    source_unavailable: "The original bytes are unavailable or failed integrity verification."
  }[textReadingIssue];
  return { name, size, sha256, role, at, ackId, access, ...(reason ? { reason } : {}), representation: reading, ...(knowledge ? { knowledge } : {}) };
}

/** Registered names are citation labels; only the staged path (or a documentId for originals) opens a source in this turn's workspace. */
export const SOURCE_ACCESS_NOTE = "Open a text source with read at its path. Open an original with readDocument by its documentId. A registered name identifies the source for citation and is not a workspace path. Paths are assigned per turn, so use this catalog rather than names from earlier messages.";

export type WorkspaceSource =Omit<ReturnType<typeof sourceAvailability>, "ackId" | "at"> & { alias: string | null; documentId?: string };
/** `designated`: case file names the user designated for this request (pinned with the snapshot's own entries). Absent without a designation. */
export type WorkspaceSnapshot = { title: string; files: CaseFile[]; originals?: boolean; designated?: string[]; /** Product cases: the organization document prefix (absent: Studio uploads). */ inputPrefix?: string };
export const DESIGNATION_NOTE = "The user designated the sources marked designated:true for this request. Every document production proposal stages them for the Writer as originals automatically; list other files in files only as additional evidence. Designation does not change what a source is: a template stays a template.";

export function workspaceCatalog(snapshot: WorkspaceSnapshot): WorkspaceSource[] {
  let count = 0, total = 0;
  const designated = new Set(snapshot.designated ?? []);
  return snapshot.files.map((file, index) => withDesignation(designated, file.name, (() => {
    const { ackId: _ackId, at: _at, ...info } = sourceAvailability(file, snapshot.originals);
    if (info.access === "original") return { ...info, alias: null, documentId: `document-${String(index + 1).padStart(2, "0")}` };
    if (info.access !== "direct" && info.access !== "prepared") return { ...info, alias: null };
    const size = info.representation?.size ?? info.size;
    if (size > MAX_SOURCE_BYTES || count >= MAX_READABLE || total + size > MAX_TOTAL_BYTES) return { ...info, access: "turn_limit", alias: null };
    count++;
    total += size;
    return { ...info, alias: `source-${String(index + 1).padStart(2, "0")}.txt` };
  })()));
}
const withDesignation = <T extends object>(designated: Set<string>, name: string, entry: T): T & { designated?: true } =>
  designated.has(name) ? { ...entry, designated: true as const } : entry;

export async function stageWorkspaceSources(env: Env, workspace: ThinkWorkspace, caseId: string, runId: string, snapshot: WorkspaceSnapshot) {
  return (await stageWorkspaceSourcesChecked(env, workspace, caseId, runId, snapshot)).catalog;
}

/**
 * Stages the readable sources and returns the catalog together with the identities ACTUALLY placed in the workspace (PF-07: only these may
 * be recorded as staged; an original that is opened later through the Reader is not staged here). PF-03: `recheck` (product turns) is the
 * current authorization, called before each source is read and again after the read, before its text crosses into the workspace; a
 * refusal stops the staging (sources staged before it stay staged and are returned in the error's `staged`).
 */
export async function stageWorkspaceSourcesChecked(env: Env, workspace: ThinkWorkspace, caseId: string, runId: string, snapshot: WorkspaceSnapshot,
  recheck?: () => Promise<void>): Promise<{ catalog: WorkspaceSource[]; staged: { key: string; sha256: string }[] }> {
  const staged: { key: string; sha256: string }[] = [];
  try { return { catalog: await stage(), staged }; }
  catch (e) { throw Object.assign(e as Error, { staged }); }
  async function stage() {
  const root = timelineRoot(runId);
  const catalog = workspaceCatalog(snapshot);
  await workspace.fs.mkdir(root, { recursive: true });
  for (const [index, info] of catalog.entries()) {
    if (!info.alias) continue;
    const file = snapshot.files[index]!;
    const rep = file.representation;
    if (!file.key.startsWith(snapshot.inputPrefix ?? `studio/${caseId}/inputs/`) || (rep && !rep.key.startsWith(`studio/${caseId}/representations/`))) {
      throw new Error("invalid case source");
    }
    await recheck?.();
    if (rep && (await env.MIRA_FILES.head(file.key))?.size !== file.size) throw new Error("original source is unavailable");
    const object = await env.MIRA_FILES.get(rep?.key ?? file.key);
    if (!object || object.size !== (rep?.size ?? file.size)) throw new Error("registered reading bytes are unavailable");
    const bytes = await object.arrayBuffer();
    const value = decodeSourceText(bytes);
    if (await digest(bytes) !== (rep?.sha256 ?? file.sha256) || value.issue) throw new Error("registered reading bytes are invalid");
    await recheck?.();
    await workspace.fs.writeFile(`${root}/${info.alias}`, value.text);
    staged.push({ key: file.key, sha256: file.sha256 });
  }
  // One compact JSON object per source line keeps a full case catalog within the native read tool's 120-line window.
  const entries = catalog.map((info) => JSON.stringify(info.alias ? { ...info, path: info.alias } : info));
  await workspace.fs.writeFile(`${root}/sources.txt`, [`{"title":${JSON.stringify(snapshot.title)},`, `"howToOpen":${JSON.stringify(SOURCE_ACCESS_NOTE)},`,
    ...(snapshot.designated?.length ? [`"designation":${JSON.stringify(DESIGNATION_NOTE)},`] : []),
    `"sources":[`, ...entries.map((entry, i) => entry + (i < entries.length - 1 ? "," : "")), "]}"].join("\n"));
  return catalog;
  }
}

// Product cases (tenant): no pre-staging read of source text. Staging is the only read of their bytes (authorized per read, digest and text
// verified there); a Studio case keeps its legacy text check.
export const workspaceSnapshot = async (bucket: R2Bucket, { id, title, files, tenant }: CaseState, originals = false): Promise<WorkspaceSnapshot> => ({
  title, files: tenant ? files : await checkLegacyText(bucket, id, files), ...(originals ? { originals } : {}), ...(tenant ? { inputPrefix: tenant.inputPrefix } : {})
});
