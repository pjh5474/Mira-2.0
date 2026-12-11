// Monitoring Intelligence: deterministic visit deadline arithmetic from a project's own monitoring rules (owner, 2026-12-11: no built-in
// 10/15/20-day targets; the rules come from the project's governing documents, set by a member and citing their source). Pure.

export interface MonitoringRules {
  basis: "working" | "calendar";
  /** Days after the visit (actual date) for each step; null when the project's documents set none. */
  reportDraftDays: number | null; reportFinalDays: number | null; followUpLetterDays: number | null;
  /** Non-working dates (YYYY-MM-DD) besides weekends: the project's holiday calendar. */
  holidays: string[];
  source: { documentName: string; versionId: string | null; location: string; quote: string } | null;
  note: string | null;
}
export const VISIT_EVENTS = ["report_submitted", "report_approved", "followup_sent", "other"] as const;
export type VisitEvent = (typeof VISIT_EVENTS)[number];

const day = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** The date `n` working days (or calendar days) after `from`, skipping weekends and the given holidays for working days. */
export function addDays(from: string, n: number, basis: "working" | "calendar", holidays: string[] = []) {
  const d = day(from);
  if (basis === "calendar") { d.setUTCDate(d.getUTCDate() + n); return iso(d); }
  const off = new Set(holidays);
  let left = n;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6 && !off.has(iso(d))) left--;
  }
  return iso(d);
}
/** Working days from `from` to `to` (exclusive of from, inclusive of to); negative when `to` is earlier. */
export function workingDaysBetween(from: string, to: string, holidays: string[] = []) {
  if (to === from) return 0;
  const sign = to > from ? 1 : -1, off = new Set(holidays);
  const d = day(from);
  let n = 0;
  while (iso(d) !== to) { d.setUTCDate(d.getUTCDate() + sign); const w = d.getUTCDay(); if (w !== 0 && w !== 6 && !off.has(iso(d))) n += sign; }
  return n;
}

export interface Deadline { step: "report_draft" | "report_final" | "followup_letter"; due: string; doneOn: string | null; state: "done" | "done_late" | "overdue" | "due" | "upcoming"; daysLeft: number | null }
/**
 * The visit's report deadlines from its actual date and the rules. `done` events come from what the CRA recorded (report submitted,
 * approved, follow-up letter sent). Nothing is computed without an actual visit date or a rule.
 */
export function visitDeadlines(actualDate: string | null, rules: MonitoringRules | null, events: { kind: string; date: string }[], asOf: string): Deadline[] {
  if (!actualDate || !rules) return [];
  const steps: [Deadline["step"], number | null, string][] = [["report_draft", rules.reportDraftDays, "report_submitted"], ["report_final", rules.reportFinalDays, "report_approved"],
    ["followup_letter", rules.followUpLetterDays, "followup_sent"]];
  const out: Deadline[] = [];
  for (const [step, n, kind] of steps) {
    if (n === null || n === undefined) continue;
    const due = addDays(actualDate, n, rules.basis, rules.holidays);
    const doneOn = events.filter((e) => e.kind === kind).map((e) => e.date).sort()[0] ?? null;
    const daysLeft = doneOn ? null : rules.basis === "working" ? workingDaysBetween(asOf, due, rules.holidays) : Math.round((day(due).getTime() - day(asOf).getTime()) / 86400000);
    out.push({ step, due, doneOn, daysLeft, state: doneOn ? (doneOn <= due ? "done" : "done_late") : asOf > due ? "overdue" : daysLeft !== null && daysLeft <= 2 ? "due" : "upcoming" });
  }
  return out;
}

export function rulesProblem(r: unknown): string | null {
  const x = r as Partial<MonitoringRules> | null;
  if (!x || (x.basis !== "working" && x.basis !== "calendar")) return "basis must be working or calendar";
  for (const k of ["reportDraftDays", "reportFinalDays", "followUpLetterDays"] as const) {
    const v = x[k];
    if (v !== null && v !== undefined && (!Number.isInteger(v) || v < 0 || v > 120)) return `${k} must be a whole number of days (0-120) or empty`;
  }
  if (!Array.isArray(x.holidays) || x.holidays.some((h) => typeof h !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(h)) || x.holidays.length > 200) return "holidays must be dates (YYYY-MM-DD)";
  return null;
}
