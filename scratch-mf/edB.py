def load(p): return open(p,encoding="utf8",newline="").read().replace("\r\n","\n")
def save(p,t): open(p,"w",encoding="utf8",newline="").write(t)
def rep(t,a,b):
    assert t.count(a)==1,(t.count(a),a[:80])
    return t.replace(a,b)
BS=chr(92)
# ---- xlsx aggregate limits
p="src/export/xlsx.ts"; t=load(p)
t=rep(t,"const MAX_SHEETS = 20, MAX_ROWS = 20000, MAX_CELL_CHARS = 32000;","const MAX_SHEETS = 20, MAX_ROWS = 20000, MAX_CELL_CHARS = 32000;\n/** Aggregate ceilings checked BEFORE anything is allocated (Workers memory is 128 MB; the workbook is materialized, compressed and read back). */\nconst MAX_COLUMNS = 60, MAX_TOTAL_CELLS = 200_000, MAX_TOTAL_CHARS = 4_000_000;")
t=rep(t,"  const used = new Set<string>();\n  const out = sheets.map((s) => {","""  let cells = 0, chars = 0;
  for (const s of sheets) {
    if (s.columns.length > MAX_COLUMNS) throw new Error(`sheet "${s.name}" exceeds ${MAX_COLUMNS} columns`);
    cells += Math.max(s.columns.length, 1) * (s.rows.length + 4);
    for (const r of s.rows) for (const v of r) { const x = typeof v === "object" && v !== null && !(v instanceof Date) ? v.value : v; if (typeof x === "string") chars += Math.min(x.length, MAX_CELL_CHARS); }
    if (cells > MAX_TOTAL_CELLS || chars > MAX_TOTAL_CHARS) throw new Error(`workbook exceeds the aggregate limit (${MAX_TOTAL_CELLS} cells, ${MAX_TOTAL_CHARS} characters)`);
  }
  const used = new Set<string>();
  const out = sheets.map((s) => {""")
save(p,t)
# ---- model.ts
p="src/utilities/timeline/model.ts"; t=load(p)
old="const RE = /^(\\d{4})-(\\d{2})-(\\d{2})(?:[T ](\\d{2}):(\\d{2})(?::\\d{2})?)?\\s*(Z|[+-]\\d{2}:?\\d{2})?$/;"
new="// Seconds are NOT supported: a value with seconds is refused rather than silently collapsed to its minute.\nconst RE = /^(\\d{4})-(\\d{2})-(\\d{2})(?:[T ](\\d{2}):(\\d{2}))?\\s*(Z|[+-]\\d{2}:?\\d{2})?$/;"
t=rep(t,old,new)
t=rep(t,"  if (M < 1 || M > 12 || D < 1 || D > 31) return null;","  if (M < 1 || M > 12 || D < 1 || D > 31) return null;\n  if (hh !== undefined && (+hh > 23 || +mi! > 59)) return null;\n  if (off && off !== \"Z\" && (+off.slice(1, 3) > 14 || +off.slice(-2) > 59)) return null;\n  if (hh === undefined && off) return null; // an offset on a date-only value has no meaning")
t=rep(t,"const normVersion = (v?: string) => (versionParts(v)?.join(\".\") ?? v?.trim().toLowerCase() ?? \"\");","""/** Canonical version: numeric parts with trailing zeros trimmed to at least major.minor, so "1", "1.0" and "v1.0.0" are ONE version (never two rows that compare equal). */
const normVersion = (v?: string) => {
  const p = versionParts(v);
  if (!p) return v?.trim().toLowerCase() ?? "";
  const q = [...p];
  while (q.length > 2 && q[q.length - 1] === 0) q.pop();
  while (q.length < 2) q.push(0);
  return q.join(".");
};""")
t=rep(t,"  for (const d of docs) {\n    const fam = normFamily(d.family ?? d.docType);\n    for (const f of d.facts) {","""  // Study identity: facts of different studies must never be merged into one row. When more than one study is present the timeline says so
  // (high finding) and applicable-version lookups refuse to answer (see lookupApplicable).
  const studies = [...new Set(docs.filter((d) => d.facts.length).map((d) => d.studyId ?? ""))];
  const mixedStudies = studies.length > 1;
  if (mixedStudies) findings.push({ kind: "conflict", severity: "high", subject: "study identity", detail: `Documents with facts belong to ${studies.length} different or unstated studies (${studies.map((s) => s || "(not stated)").join(", ")}); they were not separated into study-specific timelines.`, question: "Provide documents of ONE study per timeline, or state the study of each document.", refs: [] });
  for (const d of docs) {
    const fam = normFamily(d.family ?? d.docType);
    for (const f of d.facts) {""")
t=rep(t,"export interface Timeline { rows: TimelineRow[]; findings: Finding[]; inventory: ExtractedDocument[] }","export interface Timeline { rows: TimelineRow[]; findings: Finding[]; inventory: ExtractedDocument[]; mixedStudies?: boolean }")
t=rep(t,"  return { rows, findings, inventory: docs };","  return { rows, findings, inventory: docs, ...(mixedStudies ? { mixedStudies: true } : {}) };")
t=rep(t,"  if (versions.length === 0) {","  if (tl.mixedStudies) { out.reasons.push(\"The documents belong to more than one study; the applicable version cannot be determined across studies.\"); out.questions.push(\"Provide documents of one study only.\"); return out; }\n  if (versions.includes(\"\")) { out.reasons.push(\"A document of this family has no version identifier; the applicable version cannot be determined.\"); out.questions.push(\"State the version of every document of this family.\"); return out; }\n  if (versions.length === 0) {")
t=rep(t,"    if (si?.value) {\n      const iv = parseWhen(si.value, defaultOffsetMin)!;","""    // A site implementation is decisive only when it is CONFIRMED by a source, not contradicted by the study-level effective date, and not an interpretation.
    const efc = study?.cells.effective;
    if (si?.value && si.state === "interpretation") return { version, state: "unknown" as const, reason: `v${version}: the site implementation date (${si.value}) is an interpretation, not stated by a source`, refs: si.alternatives.map(refOf) };
    if (si?.value && efc?.state === "conflict") return { version, state: "unknown" as const, reason: `v${version}: the effective date has conflicting sources`, refs: [...si.alternatives, ...efc.alternatives].map(refOf) };
    if (si?.value && efc?.value && compare(parseWhen(si.value, defaultOffsetMin)!, parseWhen(efc.value, defaultOffsetMin)!) === "before") return { version, state: "unknown" as const, reason: `v${version}: site implementation (${si.value}) precedes the effective date (${efc.value}); the records contradict each other`, refs: [...si.alternatives, ...efc.alternatives].map(refOf) };
    if (si?.value) {
      const iv = parseWhen(si.value, defaultOffsetMin)!;""")
save(p,t)
# ---- extract.ts
p="src/utilities/timeline/extract.ts"; t=load(p)
t=rep(t,"""// representation, never authoritative evidence: every fact must carry a quote that really occurs in the text it was read from, and that
// quote must contain the date. Rejected facts are reported (never silently dropped, never repaired).""","""// representation, never authoritative evidence: every fact must carry a quote that really occurs in the text it was read from, and that
// quote must contain the date. This is SYNTACTIC grounding only: it proves the characters exist, NOT that the quote supports the stated role, version,
// site or time (negation, other dates, tables). Document-level metadata (family, version, study, site) is not grounded at all. Consequential
// facts need CRA confirmation. Rejected and truncated facts are reported (never silently dropped, never repaired).""")
t=rep(t,"  site_implemented: /적용|시행|implement|activat|개시|도입/i","  site_implemented: /적용|implement|activat|개시|도입/i // 시행 is the STUDY-level effective word; it does not confirm a site implementation")
t=rep(t,'    if (!dateForms(value).some((form) => norm(quote).includes(form))) { reject("the quote does not contain the date"); continue; }','    if (!containsDate(norm(quote), dateForms(value))) { reject("the quote does not contain the date"); continue; }')
t=rep(t,"/** Ways a date commonly appears","""/** A date form occurs only as a whole date: not glued to a neighbouring digit ("2032.6.2" must not match inside "2032.6.21" or "12032.6.2"). */
export function containsDate(quote: string, forms: string[]): boolean {
  for (const f of forms) {
    for (let i = quote.indexOf(f); i >= 0; i = quote.indexOf(f, i + 1)) {
      const before = quote[i - 1], after = quote[i + f.length];
      if (!(before && /"""+BS+"""d/.test(before)) && !(after && /"""+BS+"""d/.test(after))) return true;
    }
  }
  return false;
}

/** Ways a date commonly appears""")
t=rep(t,"  const list = Array.isArray(r.facts) ? (r.facts as RawFact[]).slice(0, 200) : [];","  const all = Array.isArray(r.facts) ? (r.facts as RawFact[]) : [];\n  const list = all.slice(0, 200);\n  if (all.length > 200) rejected.push({ fact: {}, reason: `${all.length - 200} facts beyond the first 200 were not read (truncated)` });")
save(p,t)
print("ok")
