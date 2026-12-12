// Background organization of notes and Q&A (titles, summaries, categories) and recovery of lost background bookings (enrichment and
// transcription). Runs from the store's alarm; never blocks a save, and a user's own edits always win over a generated value.
import { NOT_FOUND, fail, id } from "./common";
import { type EnrichResult } from "../organization";
import * as Notes from "./notes";
import * as Qa from "./qa";
import type { OrgCtx } from "./context";

/** A transcription still marked running after this long belonged to a lost invocation. */
export const STALE_TRANSCRIPTION_MS = 20 * 60_000;
/** An enrichment claim not applied within 10 minutes is a lost invocation (its utility calls take seconds). */
export const STALE_ENRICHMENT_MS = 10 * 60_000;
/** A failed ledger call during recovery is retried after a minute. */
export const RECOVERY_RETRY_MS = 60_000;
/** The ledger label of an enrichment call (claimed run ids, closure F4). */
/** Organization that can never run here (utility models not enabled in this environment) ends as "off", with no retry offered; a transient
 *  reason (paid execution switched off for a while, the Gateway not configured) stays "failed", so the note can be organized again later. */
export const enrichOff = (r: { meta?: unknown }) => (r.meta as { skipped?: string } | undefined)?.skipped === "not enabled in this environment";
export const ENRICH_LABEL = /^(organize|title):(note|qa)-[0-9a-f-]{36}:r\d+$/;

/** Items waiting for enrichment (the alarm): text and the project's sites only; never access. */
export async function pendingEnrichment(db: OrgCtx, limit = 8) {
  const sites = (projectId: unknown) => (projectId ? db.sql<{ id: string; site_number: string; institution_name: string }>("SELECT id, site_number, institution_name FROM sites WHERE project_id = ? ORDER BY site_number", String(projectId)) : []);
  const notes = db.sql("SELECT * FROM notes WHERE enrich_status = 'pending' AND deleted = 0 ORDER BY updated_at LIMIT ?", limit)
    .map((n) => ({ kind: "note" as const, id: String(n.id), revision: Number(n.revision), text: `${n.title_source === "user" ? `${n.title}\n` : ""}${n.body}`, userFields: JSON.parse(String(n.user_fields)) as string[], sites: sites(n.project_id) }));
  const threads = db.sql("SELECT * FROM qa_threads WHERE enrich_status = 'pending' ORDER BY updated_at LIMIT ?", limit)
    .map((t) => ({ kind: "qa" as const, id: String(t.id), revision: 0, text: String(t.question), userFields: JSON.parse(String(t.user_fields)) as string[], sites: sites(t.project_id) }));
  return [...notes, ...threads];
}

/** pending -> running for each item, with a durable claim (run ids for its utility calls); items no longer pending are skipped. */
export function claimEnrichment<T extends { kind: "note" | "qa"; id: string; revision: number }>(db: OrgCtx, items: T[]): (T & { runIds: [string, string] })[] {
  const now = Date.now(), out: (T & { runIds: [string, string] })[] = [];
  db.storage.transactionSync(() => {
    for (const item of items) {
      const table = item.kind === "note" ? "notes" : "qa_threads";
      const ok = db.sql<{ id: string }>(`UPDATE ${table} SET enrich_status = 'running' WHERE id = ? AND enrich_status = 'pending'${item.kind === "note" ? " AND revision = ?" : ""} RETURNING id`, item.id, ...(item.kind === "note" ? [item.revision] : []));
      if (!ok.length) continue;
      const runIds: [string, string] = [`util-${crypto.randomUUID()}`, `util-${crypto.randomUUID()}`];
      db.sql("INSERT OR REPLACE INTO enrich_claims (kind, id, revision, run_ids, claimed_at, state) VALUES (?, ?, ?, ?, ?, 'running')", item.kind, item.id, item.revision, JSON.stringify(runIds), now);
      out.push({ ...item, runIds });
    }
  });
  return out;
}

/** Whether any open booking matches (an item's own interrupted work); an unreadable ledger counts as open (its reservation would fail anyway). */
export async function bookingOpen(db: OrgCtx, match: (label: string) => boolean) {
  const xid = (db.env as { MIRA_THINK_EXPERIMENT_ID?: string }).MIRA_THINK_EXPERIMENT_ID;
  if (!xid) return false;
  try {
    const view = await db.env.CaseLedger.getByName(`experiment-${xid}`).view().catch((e: Error) => { if (/unknown case/.test(String(e?.message))) return null; throw e; });
    return (view?.runs ?? []).some((r) => !r.settled && match(r.label ?? ""));
  } catch { return true; }
}

/**
 * Accounting recovery (closure F4/F7), one invariant for transcription and enrichment: a ledger booking whose execution is no longer
 * active (its recording is not transcribing, or is stale; its enrichment claim is no longer running, or is stale) is recorded as unknown
 * cost. A stale execution is closed (recording failed, note or thread interrupted) at once, but its recovery is complete only once the
 * ledger has acknowledged every such booking; until then this returns false and the alarm retries. Repeating it is safe (an entry
 * already settled, e.g. after a lost acknowledgement, is left as it is) and it never dispatches anything.
 */
export async function recoverBookings(db: OrgCtx) {
  const now = Date.now();
  for (const c of db.sql<{ kind: string; id: string; revision: number; run_ids: string }>("SELECT kind, id, revision, run_ids FROM enrich_claims WHERE state = 'running' AND claimed_at < ?", now - STALE_ENRICHMENT_MS)) {
    db.sql("UPDATE enrich_claims SET state = 'recovering' WHERE kind = ? AND id = ? AND revision = ?", c.kind, c.id, c.revision);
    if (c.kind === "note") db.sql("UPDATE notes SET enrich_status = 'interrupted', enrich_meta = ? WHERE id = ? AND revision = ? AND enrich_status = 'running'",
      JSON.stringify({ error: "organization was interrupted; its cost is unknown", runIds: JSON.parse(c.run_ids) }), c.id, c.revision);
    else db.sql("UPDATE qa_threads SET enrich_status = 'interrupted' WHERE id = ? AND enrich_status = 'running'", c.id);
  }
  const stale = db.sql<{ version_id: string }>("SELECT version_id FROM recordings WHERE status = 'transcribing' AND updated_at < ?", now - STALE_TRANSCRIPTION_MS).map((r) => r.version_id);
  db.sql(`UPDATE recordings SET status = 'failed', error = 'processing was interrupted; its cost is unknown', updated_at = ? WHERE status = 'transcribing' AND updated_at < ?`, now, now - STALE_TRANSCRIPTION_MS);
  void stale;
  const xid = (db.env as { MIRA_THINK_EXPERIMENT_ID?: string }).MIRA_THINK_EXPERIMENT_ID;
  if (!xid) { db.sql("UPDATE enrich_claims SET state = 'interrupted' WHERE state = 'recovering'"); return true; }
  try {
    const X = db.env.CaseLedger.getByName(`experiment-${xid}`);
    // A ledger that does not exist yet has no bookings (anything else unreadable is a failure, retried).
    const view = await X.view().catch((e: Error) => { if (/unknown case/.test(String(e?.message))) return null; throw e; });
    const open = (view?.runs ?? []).filter((r) => !r.settled && r.role === "utility");
    if (open.length) {
      const activeRecordings = new Set(db.sql<{ version_id: string }>("SELECT version_id FROM recordings WHERE status = 'transcribing'").map((r) => r.version_id));
      // Enrichment bookings are recognized by their label (organize:/title:<item>:r<revision>), not by a claim row that a later claim
      // of the same item could replace: a booking is live only while a running claim holds its run id.
      const running = new Set(db.sql<{ run_ids: string }>("SELECT run_ids FROM enrich_claims WHERE state = 'running'").flatMap((c) => JSON.parse(c.run_ids) as string[]));
      for (const r of open) {
        const rec = /^transcription:(v-[0-9a-f-]{36})$/.exec(r.label ?? "")?.[1];
        const enrichment = ENRICH_LABEL.test(r.label ?? "");
        const orphan = rec ? !activeRecordings.has(rec) : enrichment ? !running.has(r.runId) : false;
        if (orphan) await X.settle(r.runId, { costUsd: null, started: true, outcome: "lost", uncertain: true, note: `${rec ? "transcription" : "organization"} interrupted or unacknowledged; cost unknown` });
      }
    }
    db.sql("UPDATE enrich_claims SET state = 'interrupted' WHERE state = 'recovering'");
    return true;
  } catch { return false; }
}

/** Explicit retry of an interrupted or failed organization (the user's choice; nothing repeats automatically). */
export async function retryEnrichment(db: OrgCtx, actor: string, kind: "note" | "qa", id: string) {
  const row = kind === "note" ? db.one("SELECT * FROM notes WHERE id = ?", id) : db.one("SELECT * FROM qa_threads WHERE id = ?", id);
  if (!row || !(kind === "note" ? Notes.noteReadable(db, actor, row) : Qa.qaReadable(db, actor, row))) return NOT_FOUND;
  if (row.enrich_status !== "interrupted" && row.enrich_status !== "failed") return fail(409, "organization is not interrupted or failed");
  // Usable once the interrupted run's bookings are recorded (otherwise its open booking would refuse the new one as a duplicate).
  // Recovery runs (best effort, for everything); the retry waits only for this item's own open bookings (unrelated failures never block it).
  await recoverBookings(db);
  if (await bookingOpen(db, (l) => l.startsWith(`organize:${id}:`) || l.startsWith(`title:${id}:`))) {
    await db.storage.setAlarm(Date.now() + RECOVERY_RETRY_MS);
    return fail(409, "the interrupted run's cost is still being recorded; try again in a minute");
  }
  db.sql(`UPDATE ${kind === "note" ? "notes" : "qa_threads"} SET enrich_status = 'pending' WHERE id = ?`, id);
  await db.storage.setAlarm(Date.now() + 1000);
  return { ok: true as const };
}

/** Applies enrichment results, skipping every field the user set and any note edited since (its revision changed). */
export async function applyEnrichment(db: OrgCtx, r: EnrichResult) {
  db.sql("UPDATE enrich_claims SET state = 'applied' WHERE kind = ? AND id = ? AND revision = ? AND state IN ('running', 'recovering')", r.kind, r.id, r.revision);
  if (r.kind === "note") {
    const n = db.one("SELECT revision, user_fields FROM notes WHERE id = ?", r.id);
    if (!n || Number(n.revision) !== r.revision) { // edited meanwhile: its own enrichment follows (a claim left running is released)
      db.sql("UPDATE notes SET enrich_status = 'pending' WHERE id = ? AND enrich_status = 'running'", r.id);
      return;
    }
    const u = new Set(JSON.parse(String(n.user_fields)) as string[]);
    const title = !u.has("title") && !!r.title;
    db.sql(`UPDATE notes SET enrich_status = ?, enrich_meta = ?, title = CASE WHEN ? THEN ? ELSE title END, title_source = CASE WHEN ? THEN 'ai' ELSE title_source END, summary = COALESCE(?, summary),
      categories = CASE WHEN ? THEN ? ELSE categories END, tags = CASE WHEN ? THEN ? ELSE tags END, info_type = CASE WHEN ? THEN ? ELSE info_type END, suggested_sites = COALESCE(?, suggested_sites) WHERE id = ?`,
      r.ok ? "done" : enrichOff(r) ? "off" : "failed", JSON.stringify(r.meta ?? null), title ? 1 : 0, r.title ?? null, title ? 1 : 0, r.summary ?? null,
      !u.has("categories") && r.categories ? 1 : 0, JSON.stringify(r.categories ?? []), !u.has("tags") && r.tags ? 1 : 0, JSON.stringify(r.tags ?? []),
      !u.has("infoType") && r.infoType !== undefined ? 1 : 0, r.infoType ?? null, r.sites ? JSON.stringify(r.sites) : null, r.id);
  } else {
    const t = db.one("SELECT user_fields FROM qa_threads WHERE id = ?", r.id);
    if (!t) return;
    const u = new Set(JSON.parse(String(t.user_fields)) as string[]);
    const title = !u.has("title") && !!r.title;
    db.sql(`UPDATE qa_threads SET enrich_status = ?, title = CASE WHEN ? THEN ? ELSE title END, title_source = CASE WHEN ? THEN 'ai' ELSE title_source END,
      category = CASE WHEN ? THEN ? ELSE category END, tags = CASE WHEN ? THEN ? ELSE tags END, sites = CASE WHEN ? THEN ? ELSE sites END WHERE id = ?`,
      r.ok ? "done" : enrichOff(r) ? "off" : "failed", title ? 1 : 0, r.title ?? null, title ? 1 : 0, !u.has("category") && r.categories ? 1 : 0, r.categories?.[0] ?? null,
      !u.has("tags") && r.tags ? 1 : 0, JSON.stringify(r.tags ?? []), !u.has("sites") && r.sites?.length ? 1 : 0, JSON.stringify(r.sites ?? []), r.id);
  }
}
