// Document Timeline: the deterministic (E1) core. Pure functions, no Cloudflare imports, no model.
// Input = facts that an extractor (E2, or a human) read from documents WITH their source references; output = timeline rows, explicit
// conflicts/missing items, and applicable-version lookups. This module never invents a value: gaps and conflicts become findings.

export const DATE_ROLES = ["created", "registered", "submitted", "received", "approved", "effective", "site_implemented"] as const;
export type DateRole = (typeof DATE_ROLES)[number];

export interface SourceRef { file: string; location: string; quote: string }
/** A statement of one date about one document version (the statement's source may be a different document, e.g. an activation register). */
export interface Fact {
  family: string;             // what the document is a version of, e.g. "protocol", "icf-master", "irb-form-pd"
  version?: string;           // as printed, e.g. "v1.0", "2.0"
  siteId?: string;            // undefined = study-level
  role: DateRole;
  value: string;              // ISO 8601: "2032-06-21" or "2032-06-21T08:00" or with offset "+09:00"
  status: "confirmed" | "interpretation"; // confirmed = the source itself states this role for this version
  source: SourceRef;
}
/** Weak signals that are NEVER dates of a role: file-name dates, file-system times, words like FINAL. */
export interface Clue { kind: "filename_date" | "filesystem_time" | "status_word" | "filename_version"; value: string; source?: SourceRef }
export interface ExtractedDocument {
  file: string; docType: string; title?: string; family?: string; version?: string; studyId?: string; siteId?: string; issuer?: string;
  facts: Fact[]; clues: Clue[];
}

// ------------------------------------------------------------------------------------------------ time handling
export interface Interval { start: number; end: number; precision: "day" | "minute"; naive: boolean }
// Seconds are NOT supported: a value with seconds is refused rather than silently collapsed to its minute.
const RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?\s*(Z|[+-]\d{2}:?\d{2})?$/;

/** Parse an ISO-8601 date or date-time. Date-only values cover the whole day. Values without an offset use `defaultOffsetMin` (study documents are KST: +540). */
export function parseWhen(s: string, defaultOffsetMin = 540): Interval | null {
  const m = RE.exec(s.trim());
  if (!m) return null;
  const [, y, mo, d, hh, mi, off] = m;
  const Y = +y!, M = +mo!, D = +d!;
  if (M < 1 || M > 12 || D < 1 || D > 31) return null;
  if (hh !== undefined && (+hh > 23 || +mi! > 59)) return null;
  if (off && off !== "Z" && (+off.slice(1, 3) > 14 || +off.slice(-2) > 59)) return null;
  if (hh === undefined && off) return null; // an offset on a date-only value has no meaning
  const check = new Date(Date.UTC(Y, M - 1, D));
  if (check.getUTCMonth() !== M - 1 || check.getUTCDate() !== D) return null;
  let offMin = defaultOffsetMin, naive = true;
  if (off) { naive = false; offMin = off === "Z" ? 0 : (off.startsWith("-") ? -1 : 1) * (+off.slice(1, 3) * 60 + +off.slice(-2)); }
  const base = Date.UTC(Y, M - 1, D, hh ? +hh : 0, mi ? +mi : 0) - offMin * 60_000;
  return hh !== undefined ? { start: base, end: base + 60_000, precision: "minute", naive } : { start: base, end: base + 86_400_000, precision: "day", naive };
}
export type Order = "before" | "after" | "ambiguous";
/** a vs b: "before" only when a is certainly earlier (a ends no later than b starts). Overlap (same day, minute inside a day) is ambiguous. */
export function compare(a: Interval, b: Interval): Order {
  if (a.end <= b.start) return "before";
  if (a.start >= b.end) return "after";
  return "ambiguous";
}
export const sameInstant = (a: Interval, b: Interval) => a.start === b.start && a.end === b.end;

/** "v1.0", "1.0", "Version 2.1" -> [1,0] / [2,1]; anything else -> null (never guessed). */
export function versionParts(v?: string): number[] | null {
  if (!v) return null;
  const m = /^(?:v|ver\.?|version)?\s*(\d+(?:\.\d+)*)$/i.exec(v.trim());
  return m ? m[1]!.split(".").map(Number) : null;
}
export function compareVersions(a?: string, b?: string): number | null {
  const x = versionParts(a), y = versionParts(b);
  if (!x || !y) return null;
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; }
  return 0;
}
/** Canonical version: numeric parts with trailing zeros trimmed to at least major.minor, so "1", "1.0" and "v1.0.0" are ONE version (never two rows that compare equal). */
const normVersion = (v?: string) => {
  const p = versionParts(v);
  if (!p) return v?.trim().toLowerCase() ?? "";
  const q = [...p];
  while (q.length > 2 && q[q.length - 1] === 0) q.pop();
  while (q.length < 2) q.push(0);
  return q.join(".");
};
const normFamily = (f: string) => f.trim().toLowerCase().replace(/\s+/g, "-");

// ------------------------------------------------------------------------------------------------ findings
export type FindingKind = "conflict" | "missing" | "order" | "clue_only" | "name_mismatch" | "unprovided_reference" | "unparseable";
export interface Finding { kind: FindingKind; severity: "high" | "medium" | "low"; subject: string; detail: string; question: string; refs: SourceRef[] }

export interface RoleCell {
  role: DateRole; state: "confirmed" | "interpretation" | "conflict" | "missing";
  value?: string; alternatives: Fact[]; corroboratedBy: number;
}
export interface TimelineRow { key: string; family: string; version: string; siteId: string; cells: Record<DateRole, RoleCell>; files: string[] }

export interface BuildOptions {
  /** Roles that must be present, by document family (study-level) and, for site_implemented, per site. Defaults below. */
  requiredRoles?: Record<string, DateRole[]>;
  /** Sites for which site-level roles are expected (from the case or the request). Sites that appear in facts are always included. */
  sites?: string[];
  defaultOffsetMin?: number;
}
export const DEFAULT_REQUIRED: Record<string, DateRole[]> = {
  protocol: ["approved", "effective", "site_implemented"],
  "icf-master": ["approved", "effective"],
  "icf-site": ["approved", "site_implemented"],
  "irb-form-pd": ["effective"]
};
const ROLE_ORDER: [DateRole, DateRole, string][] = [
  ["submitted", "received", "received is earlier than submitted"],
  ["submitted", "approved", "approved is earlier than submitted"],
  ["approved", "effective", "effective is earlier than approved"]
];

const emptyCell = (role: DateRole): RoleCell => ({ role, state: "missing", alternatives: [], corroboratedBy: 0 });
const refOf = (f: Fact) => f.source;

export interface Timeline { rows: TimelineRow[]; findings: Finding[]; inventory: ExtractedDocument[]; mixedStudies?: boolean }

/** Merge facts into rows (family x version x site), detect conflicts, missing required roles, order problems and clue-only statuses. */
export function buildTimeline(docs: ExtractedDocument[], opts: BuildOptions = {}): Timeline {
  const off = opts.defaultOffsetMin ?? 540;
  const findings: Finding[] = [];
  const rowMap = new Map<string, TimelineRow>();
  const get = (family: string, version: string, siteId: string) => {
    const key = `${family}|${version}|${siteId}`;
    let r = rowMap.get(key);
    if (!r) { r = { key, family, version, siteId, cells: Object.fromEntries(DATE_ROLES.map((x) => [x, emptyCell(x)])) as Record<DateRole, RoleCell>, files: [] }; rowMap.set(key, r); }
    return r;
  };
  // Study identity: facts of different studies must never be merged into one row. When more than one study is present the timeline says so
  // (high finding) and applicable-version lookups refuse to answer (see lookupApplicable).
  const studies = [...new Set(docs.filter((d) => d.facts.length).map((d) => d.studyId ?? ""))];
  const mixedStudies = studies.length > 1;
  if (mixedStudies) findings.push({ kind: "conflict", severity: "high", subject: "study identity", detail: `Documents with facts belong to ${studies.length} different or unstated studies (${studies.map((s) => s || "(not stated)").join(", ")}); they were not separated into study-specific timelines.`, question: "Provide documents of ONE study per timeline, or state the study of each document.", refs: [] });
  for (const d of docs) {
    const fam = normFamily(d.family ?? d.docType);
    for (const f of d.facts) {
      if (!(DATE_ROLES as readonly string[]).includes(f.role)) continue;
      const iv = parseWhen(f.value, off);
      if (!iv) { findings.push({ kind: "unparseable", severity: "medium", subject: `${f.family} ${f.version ?? ""} ${f.role}`.trim(), detail: `Value "${f.value}" is not an ISO date; it was not used.`, question: "Provide the date in a readable form or confirm it from the source.", refs: [refOf(f)] }); continue; }
      const row = get(normFamily(f.family), normVersion(f.version), f.siteId ?? "*");
      if (!row.files.includes(f.source.file)) row.files.push(f.source.file);
      row.cells[f.role].alternatives.push(f);
    }
    void fam;
  }
  for (const row of rowMap.values()) {
    for (const role of DATE_ROLES) {
      const c = row.cells[role];
      if (c.alternatives.length === 0) continue;
      const distinct: Fact[] = [];
      for (const f of c.alternatives) {
        const fi = parseWhen(f.value, off)!;
        if (!distinct.some((g) => sameInstant(parseWhen(g.value, off)!, fi))) distinct.push(f);
      }
      if (distinct.length > 1) {
        c.state = "conflict";
        findings.push({ kind: "conflict", severity: "high", subject: `${row.family} ${row.version} (${row.siteId === "*" ? "study" : row.siteId}) ${role}`, detail: `Different values from different sources: ${distinct.map((f) => `${f.value} [${f.source.file} ${f.source.location}]`).join(" vs ")}. None was chosen.`, question: "Which source is authoritative for this date?", refs: distinct.map(refOf) });
      } else {
        const confirmed = c.alternatives.find((f) => f.status === "confirmed");
        c.value = distinct[0]!.value;
        c.state = confirmed ? "confirmed" : "interpretation";
        c.corroboratedBy = c.alternatives.length - 1;
        if (!confirmed) findings.push({ kind: "clue_only", severity: "low", subject: `${row.family} ${row.version} (${row.siteId === "*" ? "study" : row.siteId}) ${role}`, detail: "The date is an interpretation (the source does not state this role explicitly).", question: "Confirm the role of this date from the document or the responsible person.", refs: c.alternatives.map(refOf) });
      }
    }
  }
  const rows = [...rowMap.values()].sort((a, b) => a.family.localeCompare(b.family) || (compareVersions(a.version, b.version) ?? a.version.localeCompare(b.version)) || a.siteId.localeCompare(b.siteId));

  // order checks, per row, using study-level values as fallback for site rows
  const studyRow = (r: TimelineRow) => rowMap.get(`${r.family}|${r.version}|*`);
  const valueOf = (r: TimelineRow, role: DateRole) => {
    const own = r.cells[role];
    if (own.state === "confirmed" || own.state === "interpretation") return own;
    const s = studyRow(r);
    return s && (s.cells[role].state === "confirmed" || s.cells[role].state === "interpretation") ? s.cells[role] : undefined;
  };
  const flagged = new Set<string>();
  for (const r of rows) {
    for (const [first, second, msg] of ROLE_ORDER) {
      const a = valueOf(r, first), b = valueOf(r, second);
      if (!a?.value || !b?.value) continue;
      const ia = parseWhen(a.value, off)!, ib = parseWhen(b.value, off)!;
      if (compare(ib, ia) === "before") findings.push({ kind: "order", severity: "high", subject: `${r.family} ${r.version} (${r.siteId === "*" ? "study" : r.siteId})`, detail: `${msg}: ${first}=${a.value}, ${second}=${b.value}.`, question: "Check both dates against their sources.", refs: [...a.alternatives, ...b.alternatives].map(refOf) });
    }
    if (r.siteId !== "*") {
      const si = r.cells.site_implemented, ap = valueOf(r, "approved"), ef = valueOf(r, "effective");
      if (si.value) {
        const s = parseWhen(si.value, off)!;
        for (const [name, other] of [["approved", ap], ["effective", ef]] as const) {
          if (other?.value && compare(s, parseWhen(other.value, off)!) === "before") findings.push({ kind: "order", severity: name === "approved" ? "high" : "medium", subject: `${r.family} ${r.version} (${r.siteId})`, detail: `Site implementation (${si.value}) is earlier than ${name} (${other.value}).`, question: "Was the version applied before it was approved/effective, or is a date wrong?", refs: [...si.alternatives, ...other.alternatives].map(refOf) });
        }
      }
    }
  }
  void flagged;

  // required roles
  const req = { ...DEFAULT_REQUIRED, ...(opts.requiredRoles ?? {}) };
  const familyVersions = new Map<string, Set<string>>();
  for (const r of rows) { if (!familyVersions.has(r.family)) familyVersions.set(r.family, new Set()); familyVersions.get(r.family)!.add(r.version); }
  const sites = new Set<string>(opts.sites ?? []);
  for (const r of rows) if (r.siteId !== "*") sites.add(r.siteId);
  for (const [family, versions] of familyVersions) {
    const roles = req[family];
    if (!roles) continue;
    for (const version of versions) {
      for (const role of roles) {
        if (role === "site_implemented") {
          for (const site of sites) {
            const r = rowMap.get(`${family}|${version}|${site}`);
            if (!r || r.cells.site_implemented.state === "missing") findings.push({ kind: "missing", severity: "high", subject: `${family} ${version} (${site}) site_implemented`, detail: "No source states when this version was implemented at this site. The effective date alone does not establish site application.", question: "Provide the site activation or implementation record for this version.", refs: [] });
          }
        } else {
          const r = rowMap.get(`${family}|${version}|*`);
          if (!r || r.cells[role].state === "missing") findings.push({ kind: "missing", severity: "medium", subject: `${family} ${version} ${role}`, detail: `No source states the ${role} date for this version.`, question: `Provide the document or record that states the ${role} date.`, refs: [] });
        }
      }
    }
  }

  // inventory-level checks: clues, file-name vs content, references to documents that were not provided
  const provided = new Set(docs.filter((d) => d.version !== undefined).map((d) => `${normFamily(d.family ?? d.docType)}|${normVersion(d.version)}`));
  for (const d of docs) {
    const fam = normFamily(d.family ?? d.docType);
    const hasApproval = d.facts.some((f) => f.role === "approved" && normFamily(f.family) === fam);
    const statusWord = d.clues.find((c) => c.kind === "status_word");
    if (statusWord && !hasApproval) findings.push({ kind: "clue_only", severity: "medium", subject: `${d.file}`, detail: `"${statusWord.value}" appears as a status clue, but no approval date or approval document was found. A status word, a PDF, or a notice is not proof of approval.`, question: "Provide the approval record for this document.", refs: statusWord.source ? [statusWord.source] : [] });
    const fd = d.clues.find((c) => c.kind === "filename_date");
    if (fd && d.facts.length === 0) findings.push({ kind: "clue_only", severity: "medium", subject: `${d.file}`, detail: `The only date is in the file name (${fd.value}); no date was stated inside the document.`, question: "Which role (created, submitted, approved, effective) does this date have, and is it stated in the document?", refs: fd.source ? [fd.source] : [] });
    const fv = d.clues.find((c) => c.kind === "filename_version");
    if (fv && d.version && normVersion(fv.value) !== normVersion(d.version)) findings.push({ kind: "name_mismatch", severity: "medium", subject: `${d.file}`, detail: `File name suggests version ${fv.value}, the document states ${d.version}.`, question: "Which version is this file?", refs: fv.source ? [fv.source] : [] });
  }
  const referenced = new Map<string, SourceRef>();
  for (const d of docs) for (const f of d.facts) { const k = `${normFamily(f.family)}|${normVersion(f.version)}`; if (f.version && !provided.has(k) && !referenced.has(k)) referenced.set(k, f.source); }
  for (const [k, ref] of referenced) findings.push({ kind: "unprovided_reference", severity: "low", subject: k.replace("|", " "), detail: "A source states dates for this version, but no document of this version was provided.", question: "Provide the document (or confirm it is not needed).", refs: [ref] });

  findings.sort((a, b) => ({ high: 0, medium: 1, low: 2 })[a.severity] - ({ high: 0, medium: 1, low: 2 })[b.severity]);
  return { rows, findings, inventory: docs, ...(mixedStudies ? { mixedStudies: true } : {}) };
}

// ------------------------------------------------------------------------------------------------ applicable-version lookup
export interface LookupQuery { family: string; siteId: string; eventDate: string }
export interface LookupResult {
  query: LookupQuery; status: "determined" | "cannot_determine" | "none_applicable";
  version?: string; basis: SourceRef[]; reasons: string[]; questions: string[];
}

/**
 * Which version of a document family applied at a site on an event date? A version applies only when its SITE IMPLEMENTATION is certainly
 * on or before the event; newer versions whose site implementation is unknown or overlaps the event make the answer "cannot determine"
 * instead of defaulting to the newest or the oldest version.
 */
export function lookupApplicable(tl: Timeline, q: LookupQuery, defaultOffsetMin = 540): LookupResult {
  const fam = normFamily(q.family);
  const ev = parseWhen(q.eventDate, defaultOffsetMin);
  const out: LookupResult = { query: q, status: "cannot_determine", basis: [], reasons: [], questions: [] };
  if (!ev) { out.reasons.push(`Event date "${q.eventDate}" is not a readable ISO date.`); out.questions.push("Provide the event date as YYYY-MM-DD (optionally with time)."); return out; }
  const versions = [...new Set(tl.rows.filter((r) => r.family === fam).map((r) => r.version))];
  if (tl.mixedStudies) { out.reasons.push("The documents belong to more than one study; the applicable version cannot be determined across studies."); out.questions.push("Provide documents of one study only."); return out; }
  if (versions.includes("")) { out.reasons.push("A document of this family has no version identifier; the applicable version cannot be determined."); out.questions.push("State the version of every document of this family."); return out; }
  if (versions.length === 0) { out.reasons.push(`No facts about "${q.family}" are available.`); out.questions.push("Provide the document family and its version history."); return out; }
  type Status = { version: string; state: "applied" | "not_yet" | "unknown"; reason: string; refs: SourceRef[] };
  const st: Status[] = versions.map((version) => {
    const site = tl.rows.find((r) => r.family === fam && r.version === version && r.siteId === q.siteId);
    const study = tl.rows.find((r) => r.family === fam && r.version === version && r.siteId === "*");
    const si = site?.cells.site_implemented;
    if (si?.state === "conflict") return { version, state: "unknown" as const, reason: `v${version}: site implementation date has conflicting sources`, refs: si.alternatives.map(refOf) };
    // A site implementation is decisive only when it is CONFIRMED by a source, not contradicted by the study-level effective date, and not an interpretation.
    const efc = study?.cells.effective;
    if (si?.value && si.state === "interpretation") return { version, state: "unknown" as const, reason: `v${version}: the site implementation date (${si.value}) is an interpretation, not stated by a source`, refs: si.alternatives.map(refOf) };
    if (si?.value && efc?.state === "conflict") return { version, state: "unknown" as const, reason: `v${version}: the effective date has conflicting sources`, refs: [...si.alternatives, ...efc.alternatives].map(refOf) };
    if (si?.value && efc?.value && compare(parseWhen(si.value, defaultOffsetMin)!, parseWhen(efc.value, defaultOffsetMin)!) === "before") return { version, state: "unknown" as const, reason: `v${version}: site implementation (${si.value}) precedes the effective date (${efc.value}); the records contradict each other`, refs: [...si.alternatives, ...efc.alternatives].map(refOf) };
    if (si?.value) {
      const iv = parseWhen(si.value, defaultOffsetMin)!;
      const o = compare(iv, ev);
      const refs = si.alternatives.map(refOf);
      if (o === "before") return { version, state: "applied" as const, reason: `v${version}: implemented at the site ${si.value}`, refs };
      if (o === "after") return { version, state: "not_yet" as const, reason: `v${version}: implemented at the site ${si.value}, after the event`, refs };
      return { version, state: "unknown" as const, reason: `v${version}: site implementation (${si.value}) and the event date overlap; the order cannot be established at this precision`, refs };
    }
    const ef = study?.cells.effective;
    if (ef?.value) {
      const o = compare(parseWhen(ef.value, defaultOffsetMin)!, ev);
      if (o === "after") return { version, state: "not_yet" as const, reason: `v${version}: effective ${ef.value}, after the event (site implementation not stated)`, refs: ef.alternatives.map(refOf) };
      return { version, state: "unknown" as const, reason: `v${version}: effective ${ef.value} but no source states when it was implemented at ${q.siteId}`, refs: ef.alternatives.map(refOf) };
    }
    return { version, state: "unknown" as const, reason: `v${version}: neither a site implementation date nor an effective date is stated`, refs: [] };
  });
  const applied = st.filter((s) => s.state === "applied").sort((a, b) => (compareVersions(b.version, a.version) ?? 0));
  const unknown = st.filter((s) => s.state === "unknown");
  const unorderable = st.some((s, _i, arr) => arr.some((o) => o !== s && compareVersions(s.version, o.version) === null));
  if (unorderable) { out.reasons.push("Version identifiers cannot be ordered (not numeric)."); out.questions.push("Confirm the order of the versions."); return out; }
  const best = applied[0];
  const newerUnknown = unknown.filter((u) => !best || (compareVersions(u.version, best.version) ?? 0) > 0);
  if (newerUnknown.length) {
    out.reasons.push(...newerUnknown.map((u) => u.reason));
    out.questions.push(...newerUnknown.map((u) => `Provide the ${q.siteId} implementation record for v${u.version}.`));
    out.basis = [...(best?.refs ?? []), ...newerUnknown.flatMap((u) => u.refs)];
    if (best) out.reasons.push(`The newest version known to be applied is v${best.version}, but a newer version may also have applied.`);
    return out;
  }
  if (!best) { out.status = "none_applicable"; out.reasons.push(...st.map((s) => s.reason)); out.basis = st.flatMap((s) => s.refs); return out; }
  out.status = "determined"; out.version = best.version; out.basis = best.refs;
  out.reasons.push(best.reason, ...st.filter((s) => s !== best).map((s) => s.reason));
  return out;
}
