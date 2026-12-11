// Persistent evidence references (evidence traceability G3/G4). One record per citable original selection, kept on the existing
// think_reader row of that selection: the Reader record that already counts the read. No separate evidence store.
//
// A reference is conversation-unique (`ev-0007`), so it means the same selection in any later turn, in a compaction summary, in working
// memory, in a specialist finding or in a production brief. The older turn-local file names (`source-01-part-02.txt`) were only unique
// inside their own turn: they are recognized so the interface can show them as unavailable, and they never resolve to a record.
//
// The excerpt itself is not stored. It is read again on demand from the pinned original (same version, digest and selection), and the
// digest of the text extracted at citation time tells the user whether the new extraction is identical to what Mira read.
export const EVIDENCE_REFERENCE = /^ev-\d{4,6}$/;
const IN_TEXT = /\bev-\d{4,6}\b|\bsource-\d{2}-part-\d{2}\.txt\b/g;
/** The Reader that produced the recorded text; a different value on re-extraction means the parser contract changed. */
export const READER_ID = "mira-original-v1";

/** Columns added to think_reader; earlier tables are migrated in place and their rows have no reference. */
const COLUMNS = [["reference", "TEXT"], ["origin", "TEXT"], ["document_name", "TEXT"], ["version_id", "TEXT"], ["sha256", "TEXT"],
  ["selection", "TEXT"], ["location", "TEXT"], ["limitations", "TEXT"], ["text_sha256", "TEXT"], ["text_chars", "INTEGER"], ["reader", "TEXT"]] as const;

type Sql = Pick<SqlStorage, "exec">;
export function migrateEvidenceColumns(sql: Sql) {
  const have = sql.exec<{ name: string }>("PRAGMA table_info(think_reader)").toArray().map((c) => c.name);
  for (const [col, def] of COLUMNS) if (!have.includes(col)) sql.exec(`ALTER TABLE think_reader ADD COLUMN ${col} ${def}`);
  sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS think_reader_reference ON think_reader(reference) WHERE reference IS NOT NULL");
}

export type EvidenceOrigin = "turn" | "specialist";
/** `lines` (1-based "N" or "N-M"): a line range of a registered text source (notes, emails, transcripts), read by TEXT_READER_ID. */
export type EvidenceSelection = { source: string; page?: number; block?: number; table?: number; range?: string; lines?: string };
type Reading = { location: string; text: string; limitations: string };

async function digest(text: string) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const textDigest = digest;

/** A selection is citable when it selected a part (not an outline) and returned text. */
export function citable(selection: EvidenceSelection, reading: Reading) {
  return !!(selection.page || selection.block || selection.table || selection.range || selection.lines) && !!reading.text.trim() && reading.text !== "No text layer content on this page.";
}

/**
 * Gives the completed selection (run, ordinal) its conversation-unique reference and records what it cites. Called only after the
 * Reader returned the reading. The text digest is computed before the synchronous numbering and update, so no other reference can be
 * assigned in between.
 *
 * F5 (residual): `admitted` is rechecked after the digest, synchronously with the numbering and the update. A reading whose request was
 * cancelled, expired or finalized (or whose specialist grant closed) while the digest was computed gets no reference (null), so an
 * interrupted earlier read can never take an identifier that a later reply already published as unavailable.
 */
export async function recordEvidence(sql: Sql, a: { runId: string; ordinal: number; origin: EvidenceOrigin;
  source: { name: string; sha256: string; versionId?: string }; selection: EvidenceSelection; reading: Reading; admitted: () => boolean; digest?: (text: string) => Promise<string>; reader?: string }): Promise<string | null> {
  const textSha256 = await (a.digest ?? digest)(a.reading.text);
  if (!a.admitted()) return null;
  const last = sql.exec<{ n: number | null }>("SELECT MAX(CAST(substr(reference, 4) AS INTEGER)) n FROM think_reader WHERE reference IS NOT NULL").one().n ?? 0;
  const reference = `ev-${String(last + 1).padStart(4, "0")}`;
  sql.exec(`UPDATE think_reader SET reference=?, origin=?, document_name=?, version_id=?, sha256=?, selection=?, location=?, limitations=?, text_sha256=?,
    text_chars=?, reader=? WHERE run_id=? AND ordinal=? AND reference IS NULL AND failure IS NULL`, reference, a.origin, a.source.name, a.source.versionId ?? null,
    a.source.sha256, JSON.stringify(a.selection), a.reading.location, a.reading.limitations || null, textSha256, a.reading.text.length, a.reader ?? READER_ID, a.runId, a.ordinal);
  const stored = sql.exec<{ reference: string | null }>("SELECT reference FROM think_reader WHERE run_id=? AND ordinal=?", a.runId, a.ordinal).toArray()[0];
  if (stored?.reference !== reference) throw new Error("the evidence reference could not be recorded");
  return reference;
}

/** The full record of one reference, for trusted code only (the excerpt route re-reads the original with it). */
export type EvidenceRecord = { reference: string; runId: string; origin: EvidenceOrigin; documentName: string; versionId: string | null; sha256: string;
  selection: EvidenceSelection; location: string; limitations: string | null; textSha256: string; textChars: number; reader: string };
export function evidenceRecord(sql: Sql, reference: string): EvidenceRecord | null {
  if (!EVIDENCE_REFERENCE.test(reference)) return null;
  const r = sql.exec<Record<string, string | number | null>>(`SELECT run_id, reference, origin, document_name, version_id, sha256, selection, location, limitations,
    text_sha256, text_chars, reader FROM think_reader WHERE reference = ? AND failure IS NULL AND finished_at IS NOT NULL`, reference).toArray()[0];
  if (!r) return null;
  return { reference, runId: String(r.run_id), origin: r.origin === "specialist" ? "specialist" : "turn", documentName: String(r.document_name),
    versionId: (r.version_id as string | null) ?? null, sha256: String(r.sha256), selection: JSON.parse(String(r.selection)) as EvidenceSelection,
    location: String(r.location), limitations: (r.limitations as string | null) ?? null, textSha256: String(r.text_sha256), textChars: Number(r.text_chars), reader: String(r.reader) };
}

/**
 * The citations of one reply, in order of first appearance: what the interface may show. A resolved citation carries the document name,
 * version and location, never the run, grant or storage key. Anything else that looks like a reference is returned as unavailable, so it
 * stays visibly different from a valid citation.
 */
export type Citation =
  | { reference: string; status: "resolved"; documentName: string; versionId: string | null; location: string; limitations: string | null;
      origin: EvidenceOrigin; earlierTurn: boolean }
  | { reference: string; status: "unavailable"; reason: "not_found" | "turn_local" };
/** When a booked request was admitted (think_req.created_at), or undefined when it has no record here. */
const bookedAt = (sql: Sql, runId: string) => sql.exec<{ created_at: number }>("SELECT created_at FROM think_req WHERE run_id = ?", runId).toArray()[0]?.created_at;
/**
 * F5: a reply may cite only what was available when it was published: readings of its own request, or of a request booked before it.
 * A reference that did not resolve then can never resolve later to a reading of a later turn (one request runs at a time, so a later
 * request is booked after this one). The existing run identity orders them; no other publication metadata is needed.
 */
export function replyCitations(sql: Sql, runId: string, reply: string | undefined | null): Citation[] {
  if (!reply) return [];
  const own = bookedAt(sql, runId);
  const available = (r: EvidenceRecord) => r.runId === runId || (own !== undefined && (bookedAt(sql, r.runId) ?? Infinity) < own);
  const seen = new Set<string>();
  const out: Citation[] = [];
  for (const [match] of reply.matchAll(IN_TEXT)) {
    if (seen.has(match) || out.length >= 40) continue;
    seen.add(match);
    if (!EVIDENCE_REFERENCE.test(match)) { out.push({ reference: match, status: "unavailable", reason: "turn_local" }); continue; }
    const found = evidenceRecord(sql, match);
    const r = found && available(found) ? found : null;
    out.push(r ? { reference: match, status: "resolved", documentName: r.documentName, versionId: r.versionId, location: r.location, limitations: r.limitations,
      origin: r.origin, earlierTurn: r.runId !== runId } : { reference: match, status: "unavailable", reason: "not_found" });
  }
  return out;
}
