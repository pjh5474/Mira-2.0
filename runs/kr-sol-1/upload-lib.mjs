// kr-sol-1 upload rules (owner approval 2026-12-10, after the Gate 2 halt on a stale poll). Pure decisions with injected I/O, so they are
// tested offline (runs/kr-sol-1/upload.test.mjs); index.mjs wires them to the AI Search REST API.

const ACTIVE = new Set(["queued", "running"]);
const ms = (t) => { const v = Date.parse(t ?? ""); return Number.isFinite(v) ? v : null; };

/** The newest timestamp among the logs recorded with the first error: a log newer than this belongs to the retry. */
export function errorWatermark(firstErrorLogs) {
  const times = (Array.isArray(firstErrorLogs) ? firstErrorLogs : []).map((l) => ms(l?.timestamp)).filter((t) => t !== null);
  return times.length ? Math.max(...times) : null;
}

/**
 * One observation after an accepted retry. The item already showed a terminal error before the retry, so:
 * - completed is always the retry's own outcome (accepted even if queued or running was never observed);
 * - queued or running means the retry has visibly started;
 * - any other terminal state (error, skipped, outdated) is the retry's outcome only once the retry visibly started, or a log newer than the
 *   first error's logs exists; otherwise it is the stale state of the first attempt and polling continues.
 */
export function retryObservation(item, logs, watermark, startedBefore) {
  if (item?.status === "completed") return { done: true, basis: "completed" };
  if (ACTIVE.has(item?.status)) return { done: false, started: true };
  const newer = (Array.isArray(logs) ? logs : []).filter((l) => { const t = ms(l?.timestamp); return t !== null && watermark !== null && t > watermark; });
  if (startedBefore) return { done: true, basis: "new-attempt-after-start" };
  if (newer.length) return { done: true, basis: "new-attempt-log", newerLogs: newer.length };
  return { done: false, stale: true };
}

/** Polls after an accepted retry, within the existing 10-minute cap; a persisting stale state ends as "stale-timeout", never as a result. */
export async function pollAfterRetry({ get, logs, watermark, minutes = 10, interval = 5000, now = Date.now, sleep }) {
  const until = now() + minutes * 60_000;
  const observations = [];
  let started = false;
  for (;;) {
    const item = await get();
    const needLogs = item?.status !== "completed" && !ACTIVE.has(item?.status) && !started;
    const o = retryObservation(item, needLogs ? await logs() : [], watermark, started);
    observations.push({ status: item?.status ?? null, ...(o.stale ? { stale: true } : {}), ...(o.started ? { started: true } : {}) });
    if (o.started) started = true;
    if (o.done) return { item, basis: o.basis, observations };
    if (now() >= until) return { item, basis: "stale-timeout", timedOut: true, observations };
    await sleep(interval);
  }
}

/** Pacing: wait until the instance has nothing queued or running, then a fixed gap (both within the cap). */
export async function settle({ stats, gapMs, minutes = 10, interval = 5000, now = Date.now, sleep }) {
  const until = now() + minutes * 60_000;
  for (;;) {
    const s = await stats();
    if ((s?.queued ?? 0) === 0 && (s?.running ?? 0) === 0) break;
    if (now() >= until) return { settled: false };
    await sleep(interval);
  }
  await sleep(gapMs);
  return { settled: true };
}

const digestOf = (key) => /^v-[0-9a-f-]{36}-([0-9a-f]{64})\.[a-z]+$/.exec(key ?? "")?.[1] ?? null;

/**
 * Before upload --resume: every item recorded in uploads.json is read back live and must be the approved fixture (same id, key, version id,
 * digest of the local bytes, size) and completed with chunks; the instance must hold exactly those items (no partial later upload).
 */
export function resumeProblems({ planned, first, readback, localDigests, instanceKeys }) {
  const problems = [];
  const recorded = first?.items ?? [];
  const prefix = planned.slice(0, recorded.length).map((p) => p.id);
  if (JSON.stringify(recorded.map((i) => i.id)) !== JSON.stringify(prefix)) problems.push(`uploads.json is not the start of the approved order (${recorded.map((i) => i.id)})`);
  for (const entry of recorded) {
    const p = planned.find((x) => x.id === entry.id), live = readback.find((r) => r.id === entry.id);
    if (!p || !live) { problems.push(`${entry.id}: no approved fixture or no read-back`); continue; }
    if (entry.key !== p.key || live.key !== p.key) problems.push(`${entry.id}: key differs from the approved key`);
    if (!live.key?.startsWith(`${p.versionId}-`)) problems.push(`${entry.id}: version id differs`);
    if (digestOf(live.key) !== localDigests[entry.id]) problems.push(`${entry.id}: digest differs from the local fixture`);
    if (live.file_size !== p.size) problems.push(`${entry.id}: size ${live.file_size} differs from ${p.size}`);
    if (live.itemId !== entry.itemId) problems.push(`${entry.id}: item id differs from the recorded upload`);
    if (live.status !== "completed" || !(Number.isInteger(live.chunks_count) && live.chunks_count > 0)) problems.push(`${entry.id}: not completed with chunks (${live.status}, ${live.chunks_count})`);
  }
  const want = recorded.map((i) => i.key).sort(), have = [...(instanceKeys ?? [])].sort();
  if (JSON.stringify(want) !== JSON.stringify(have)) problems.push(`the instance holds ${have.length} items, not exactly the ${want.length} recorded`);
  return problems;
}

/**
 * The combined item list: one entry per approved fixture, in the approved order, each from exactly one source. Earlier items take their
 * status from the resume read-back; their retry use carries over from uploads.json (never reset). Any omission, duplicate, unknown or
 * misidentified item is a problem, and the list is then not written.
 */
export function combineItems({ planned, first, readback, second }) {
  const problems = [];
  const earlier = (first?.items ?? []).map((e) => {
    const live = readback.find((r) => r.id === e.id) ?? {};
    return { id: e.id, key: live.key, itemId: e.itemId, status: live.status, chunks_count: live.chunks_count ?? null, file_size: live.file_size ?? null,
      retriesUsed: e.syncStatus !== undefined ? 1 : 0, firstError: e.firstError ?? null, source: "uploads.json + index/resume-readback.json" };
  });
  const later = (second?.items ?? []).map((e) => ({ id: e.id, key: e.key, itemId: e.itemId, status: e.status, chunks_count: e.chunks_count ?? null,
    file_size: e.file_size ?? null, retriesUsed: e.syncStatus !== undefined ? 1 : 0, firstError: e.firstError ?? null, source: "index/uploads-2.json" }));
  const all = [...earlier, ...later];
  const ids = all.map((i) => i.id);
  for (const id of new Set(ids)) if (ids.filter((x) => x === id).length > 1) problems.push(`${id}: duplicated`);
  for (const p of planned) if (!ids.includes(p.id)) problems.push(`${p.id}: missing`);
  for (const i of all) {
    const p = planned.find((x) => x.id === i.id);
    if (!p) { problems.push(`${i.id}: not an approved fixture`); continue; }
    if (i.key !== p.key) problems.push(`${i.id}: key differs from the approved key`);
    if (i.status !== "completed") problems.push(`${i.id}: ${i.status}`);
    if (i.retriesUsed > 1) problems.push(`${i.id}: more than one retry`);
  }
  const itemIds = all.map((i) => i.itemId);
  if (new Set(itemIds).size !== itemIds.length) problems.push("an item id appears twice");
  const keys = all.map((i) => i.key);
  if (new Set(keys).size !== keys.length) problems.push("a key appears twice");
  if (!problems.length && JSON.stringify(ids) !== JSON.stringify(planned.map((p) => p.id))) problems.push("not in the approved order");
  return { items: problems.length ? null : all, problems };
}

/**
 * Dashboard reconciliation (2026-12-10): the owner uploaded the items after K05 through the Cloudflare dashboard, under their index keys.
 * Every approved fixture must be in the instance exactly once, completed with chunks, with the approved key, the local bytes' sha256 (in the
 * key) and size; items recorded by the script must keep their recorded item ids; nothing else may be there.
 * Retries: ours come from our records (dashboard items: none); the service's own are read from each item's logs and reported apart.
 */
export function reconcileItems({ planned, recorded, live, logsById, local }) {
  const problems = [];
  const byKey = new Map();
  for (const i of live) byKey.set(i.key, [...(byKey.get(i.key) ?? []), i]);
  for (const i of live) if (!planned.some((p) => p.key === i.key)) problems.push(`unapproved item in the instance: ${i.key}`);
  const items = [];
  for (const p of planned) {
    const found = byKey.get(p.key) ?? [];
    if (found.length !== 1) { problems.push(`${p.id}: ${found.length} items with the approved key`); continue; }
    const it = found[0], rec = recorded.find((r) => r.id === p.id), l = local[p.id];
    if (digestOf(it.key) !== l?.sha256) problems.push(`${p.id}: digest differs from the local fixture`);
    // The item checksum is not documented and is not the MD5, SHA-1 or SHA-256 of the bytes, the key or the name (checked 2026-12-10 on
    // K01, uploaded byte-verified by the script): it is recorded, never compared. Content identity rests on the sha256 in the key and the size.
    if (it.file_size !== p.size) problems.push(`${p.id}: size ${it.file_size} differs from ${p.size}`);
    if (it.status !== "completed" || !(Number.isInteger(it.chunks_count) && it.chunks_count > 0)) problems.push(`${p.id}: not completed with chunks (${it.status}, ${it.chunks_count})`);
    if (rec && rec.itemId !== it.id) problems.push(`${p.id}: item id differs from the recorded upload`);
    if (rec && rec.retriesUsed > 1) problems.push(`${p.id}: more than one retry`);
    const logs = logsById[it.id] ?? [];
    items.push({ id: p.id, key: it.key, itemId: it.id, status: it.status, chunks_count: it.chunks_count, file_size: it.file_size, checksum: it.checksum,
      source: rec ? rec.source : "dashboard upload (owner, 2026-12-10)", retriesUsed: rec ? rec.retriesUsed : 0, firstError: rec?.firstError?.error ?? null,
      createdAt: it.created_at ?? null,
      serviceLog: { errors: logs.filter((x) => x.action === "error").map((x) => x.errorType ?? x.message ?? "error"),
        indexedAt: logs.filter((x) => x.action !== "error").map((x) => x.timestamp).sort().at(-1) ?? null,
        processingTimeMs: logs.filter((x) => x.action !== "error").map((x) => x.processingTimeMs ?? null).at(0) ?? null } });
  }
  if (live.length !== planned.length) problems.push(`the instance holds ${live.length} items, not ${planned.length}`);
  return { items: problems.length ? null : items, problems };
}
