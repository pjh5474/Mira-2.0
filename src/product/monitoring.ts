// Monitoring Intelligence: deterministic visit deadline arithmetic from a project's own monitoring rules (owner, 2026-12-11: no built-in
// 10/15/20-day targets; the rules come from the project's governing documents, set by a member and citing their source) and a working-day
// calendar: the organization's shared country-year public holiday calendars (loaded from a public source, kept with their source and
// retrieval time), the project's own non-working days and working-day exceptions, and site exceptions. A deadline whose span is not
// covered by the country calendar is marked incomplete instead of treating unknown holidays as working days. Pure.

export interface MonitoringRules {
  basis: "working" | "calendar";
  /** Days after the visit (actual date) for each step; null when the project's documents set none. */
  reportDraftDays: number | null; reportFinalDays: number | null; followUpLetterDays: number | null;
  /** The project's own non-working dates (company days, YYYY-MM-DD) besides weekends and the country calendar. */
  holidays: string[];
  /** The country whose public holidays apply (ISO 3166 alpha-2), null for none; workingDays are dates worked despite a holiday. */
  calendar?: { country: string | null; workingDays?: string[] } | null;
  /** Site-specific non-working dates (site id -> dates). */
  siteHolidays?: Record<string, string[]> | null;
  /** withheld: issued to a reader who cannot open the source (name, location and quotation removed). */
  source: { documentName: string; versionId: string | null; location: string; quote: string; withheld?: boolean } | null;
  note: string | null;
}
export interface CalendarYear { country: string; year: number; dates: string[]; source: string; retrievedAt: number }
export interface DeadlineContext { calendars: CalendarYear[]; siteId?: string | null; rulesSetAt?: number | null }
export const VISIT_EVENTS = ["report_submitted", "report_approved", "followup_sent", "other"] as const;
export type VisitEvent = (typeof VISIT_EVENTS)[number];

const day = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** The date `n` working days (or calendar days) after `from`, skipping weekends and the given holidays for working days; `from` is not counted. */
export function addDays(from: string, n: number, basis: "working" | "calendar", holidays: Iterable<string> = []) {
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
export function workingDaysBetween(from: string, to: string, holidays: Iterable<string> = []) {
  if (to === from) return 0;
  const sign = to > from ? 1 : -1, off = new Set(holidays);
  const d = day(from);
  let n = 0;
  while (iso(d) !== to) { d.setUTCDate(d.getUTCDate() + sign); const w = d.getUTCDay(); if (w !== 0 && w !== 6 && !off.has(iso(d))) n += sign; }
  return n;
}

export interface CalendarBasis { basis: "working" | "calendar"; country: string | null; years: { year: number; source: string; retrievedAt: number }[]; missingYears: number[];
  projectDays: number; siteDays: number; workingExceptions: number; rulesSetAt: number | null }
/** The non-working dates for a span (country calendar for its years, project and site days, minus working exceptions) and their basis. */
export function calendarFor(rules: MonitoringRules, ctx: DeadlineContext, fromYear: number, toYear: number): { off: Set<string>; basis: CalendarBasis } {
  const country = rules.calendar?.country ?? null;
  const years: CalendarBasis["years"] = [], missing: number[] = [], off = new Set<string>(rules.holidays ?? []);
  const site = ctx.siteId ? rules.siteHolidays?.[ctx.siteId] ?? [] : [];
  for (const d of site) off.add(d);
  if (country && rules.basis === "working") for (let y = fromYear; y <= toYear; y++) {
    const c = ctx.calendars.find((x) => x.country === country && x.year === y);
    if (!c) { missing.push(y); continue; }
    for (const d of c.dates) off.add(d);
    years.push({ year: y, source: c.source, retrievedAt: c.retrievedAt });
  }
  const working = rules.calendar?.workingDays ?? [];
  for (const d of working) off.delete(d);
  return { off, basis: { basis: rules.basis, country, years, missingYears: missing, projectDays: (rules.holidays ?? []).length, siteDays: site.length, workingExceptions: working.length, rulesSetAt: ctx.rulesSetAt ?? null } };
}

export interface Deadline { step: "report_draft" | "report_final" | "followup_letter"; due: string; doneOn: string | null; state: "done" | "done_late" | "overdue" | "due" | "upcoming";
  daysLeft: number | null; coverage: "complete" | "incomplete"; basis: CalendarBasis }
/**
 * The visit's report deadlines from its actual date and the rules. `done` events come from what the CRA recorded (report submitted,
 * approved, follow-up letter sent). Nothing is computed without an actual visit date or a rule.
 */
export function visitDeadlines(actualDate: string | null, rules: MonitoringRules | null, events: { kind: string; date: string }[], asOf: string, ctx: DeadlineContext = { calendars: [] }): Deadline[] {
  if (!actualDate || !rules) return [];
  const steps: [Deadline["step"], number | null, string][] = [["report_draft", rules.reportDraftDays, "report_submitted"], ["report_final", rules.reportFinalDays, "report_approved"],
    ["followup_letter", rules.followUpLetterDays, "followup_sent"]];
  const out: Deadline[] = [];
  const y0 = Number(actualDate.slice(0, 4));
  for (const [step, n, kind] of steps) {
    if (n === null || n === undefined) continue;
    // The span is computed with the calendar of the years it may reach (one more year of margin), then checked for coverage of its real end.
    const wide = calendarFor(rules, ctx, y0, y0 + 1);
    const due = addDays(actualDate, n, rules.basis, wide.off);
    const { basis } = calendarFor(rules, ctx, y0, Math.max(y0, Number(due.slice(0, 4))));
    const doneOn = events.filter((e) => e.kind === kind).map((e) => e.date).sort()[0] ?? null;
    const daysLeft = doneOn ? null : rules.basis === "working" ? workingDaysBetween(asOf, due, wide.off) : Math.round((day(due).getTime() - day(asOf).getTime()) / 86400000);
    out.push({ step, due, doneOn, daysLeft, coverage: basis.missingYears.length ? "incomplete" : "complete", basis,
      state: doneOn ? (doneOn <= due ? "done" : "done_late") : asOf > due ? "overdue" : daysLeft !== null && daysLeft <= 2 ? "due" : "upcoming" });
  }
  return out;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar date in YYYY-MM-DD form (2026-02-30 and 2026-13-01 are refused). */
export const isDate = (h: unknown): h is string => typeof h === "string" && DATE.test(h) && !Number.isNaN(day(h).getTime()) && iso(day(h)) === h;
const dates = (v: unknown, max = 400) => Array.isArray(v) && v.length <= max && v.every(isDate);
export function rulesProblem(r: unknown): string | null {
  const x = r as Partial<MonitoringRules> | null;
  if (!x || (x.basis !== "working" && x.basis !== "calendar")) return "basis must be working or calendar";
  for (const k of ["reportDraftDays", "reportFinalDays", "followUpLetterDays"] as const) {
    const v = x[k];
    if (v !== null && v !== undefined && (!Number.isInteger(v) || v < 0 || v > 120)) return `${k} must be a whole number of days (0-120) or empty`;
  }
  if (!dates(x.holidays, 200)) return "holidays must be dates (YYYY-MM-DD)";
  if (x.calendar !== undefined && x.calendar !== null) {
    if (x.calendar.country !== null && !(typeof x.calendar.country === "string" && /^[A-Z]{2}$/.test(x.calendar.country))) return "calendar.country must be a two-letter country code or null";
    if (x.calendar.workingDays !== undefined && !dates(x.calendar.workingDays, 100)) return "calendar.workingDays must be dates";
  }
  if (x.siteHolidays !== undefined && x.siteHolidays !== null && (typeof x.siteHolidays !== "object" || Object.entries(x.siteHolidays).some(([k, v]) => !/^s-[0-9a-f-]{36}$/.test(k) || !dates(v, 100))))
    return "siteHolidays must map site ids to dates";
  return null;
}
/** A public-holiday response ({ date } items) for one country and year as a calendar, or a problem. */
export function parseHolidayFeed(country: string, year: number, feed: unknown, source: string, retrievedAt: number): CalendarYear | { error: string } {
  if (!Array.isArray(feed) || !feed.length) return { error: "the holiday source returned no dates" };
  // A malformed entry (null, no date, an impossible date) rejects the whole response: the stored calendar is kept rather than replaced.
  const raw = feed.map((x) => (x && typeof x === "object" ? (x as { date?: unknown }).date : undefined));
  if (raw.some((d) => !isDate(d))) return { error: "the holiday source returned a malformed entry" };
  const list = (raw as string[]).filter((d) => d.startsWith(`${year}-`));
  if (!list.length) return { error: "no dates for that year" };
  return { country, year, dates: [...new Set(list)].sort(), source, retrievedAt };
}
