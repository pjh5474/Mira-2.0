// Budget configuration parsing (pure). An explicitly configured 0 means "no spending": it must never fall back to a positive default,
// and an unparseable or negative value fails closed to 0.
export function parseBudget(raw: string | number | undefined | null, dflt: number): number {
  if (raw === undefined || raw === null || String(raw).trim() === "") return dflt;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** Wall-clock deadline in milliseconds (MIRA_RUN_DEADLINE_MIN, default 30 minutes). 0 or invalid input disables nothing: it falls back to the default. */
export function parseDeadlineMs(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 60_000) : 30 * 60_000;
}
