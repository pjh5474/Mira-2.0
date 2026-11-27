// Extraction boundary for Document Timeline. A model (E2) proposes facts; THIS module decides what is accepted. Converted text is a derived
// representation, never authoritative evidence: every fact must carry a quote that really occurs in the text it was read from, and that
// quote must contain the date. This is SYNTACTIC grounding only: it proves the characters exist, NOT that the quote supports the stated role, version,
// site or time (negation, other dates, tables). Document-level metadata (family, version, study, site) is not grounded at all. Consequential
// facts need CRA confirmation. Rejected and truncated facts are reported (never silently dropped, never repaired).
import { DATE_ROLES, parseWhen, type Clue, type DateRole, type ExtractedDocument, type Fact } from "./model.ts";

export interface RawFact { family?: unknown; version?: unknown; siteId?: unknown; role?: unknown; value?: unknown; status?: unknown; quote?: unknown; location?: unknown }
export interface RawExtraction { docType?: unknown; title?: unknown; family?: unknown; version?: unknown; studyId?: unknown; siteId?: unknown; issuer?: unknown; facts?: unknown }
export interface Rejected { fact: RawFact; reason: string }

const norm = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
const str = (v: unknown, max = 300): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** A date form occurs only as a whole date: not glued to a neighbouring digit ("2032.6.2" must not match inside "2032.6.21" or "12032.6.2"). */
export function containsDate(quote: string, forms: string[]): boolean {
  for (const f of forms) {
    for (let i = quote.indexOf(f); i >= 0; i = quote.indexOf(f, i + 1)) {
      const before = quote[i - 1], after = quote[i + f.length];
      if (!(before && /\d/.test(before)) && !(after && /\d/.test(after))) return true;
    }
  }
  return false;
}

/** Ways a date commonly appears in Korean and English documents. */
export function dateForms(iso: string): string[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return [];
  const [y, mo, d] = [m[1]!, m[2]!, m[3]!], mn = String(+mo), dn = String(+d);
  return [`${y}-${mo}-${d}`, `${y}.${mo}.${d}`, `${y}/${mo}/${d}`, `${y}. ${mo}. ${d}`, `${y}. ${mn}. ${dn}`, `${y}.${mn}.${dn}`, `${y}년 ${mn}월 ${dn}일`, `${y}년${mn}월${dn}일`, `${y}년 ${mo}월 ${d}일`, `${y}${mo}${d}`].map(norm);
}
const ROLE_WORDS: Record<DateRole, RegExp> = {
  created: /작성|created|prepared|드래프트|draft date|issued|발행|발급/i,
  registered: /등록|registered|logged|registration/i,
  submitted: /제출|submitted|submission|신청/i,
  received: /접수|received|receipt/i,
  approved: /승인|approved|approval|통과/i,
  effective: /시행|발효|효력|effective|in force/i,
  site_implemented: /적용|implement|activat|개시|도입/i // 시행 is the STUDY-level effective word; it does not confirm a site implementation
};

/** Validate a model's raw extraction against the text it was read from. */
export function validateExtraction(file: string, raw: unknown, sourceText: string): { doc: ExtractedDocument; rejected: Rejected[] } {
  const r = (raw && typeof raw === "object" ? raw : {}) as RawExtraction;
  const text = norm(sourceText);
  const docType = str(r.docType) ?? "unknown";
  const doc: ExtractedDocument = {
    file, docType, ...(str(r.title) ? { title: str(r.title)! } : {}), ...(str(r.family) ? { family: str(r.family)! } : {}), ...(str(r.version) ? { version: str(r.version)! } : {}),
    ...(str(r.studyId) ? { studyId: str(r.studyId)! } : {}), ...(str(r.siteId) ? { siteId: str(r.siteId)! } : {}), ...(str(r.issuer) ? { issuer: str(r.issuer)! } : {}),
    facts: [], clues: cluesFromFileName(file)
  };
  const rejected: Rejected[] = [];
  const all = Array.isArray(r.facts) ? (r.facts as RawFact[]) : [];
  const list = all.slice(0, 200);
  if (all.length > 200) rejected.push({ fact: {}, reason: `${all.length - 200} facts beyond the first 200 were not read (truncated)` });
  for (const f of list) {
    const reject = (reason: string) => rejected.push({ fact: f ?? {}, reason });
    if (!f || typeof f !== "object") { reject("not an object"); continue; }
    const role = str(f.role), value = str(f.value, 40), quote = str(f.quote, 400), family = str(f.family) ?? doc.family ?? doc.docType;
    if (!role || !(DATE_ROLES as readonly string[]).includes(role)) { reject(`unknown date role "${String(f.role)}"`); continue; }
    if (!value || !parseWhen(value)) { reject(`"${String(f.value)}" is not an ISO date`); continue; }
    if (!quote) { reject("no supporting quote"); continue; }
    if (!text.includes(norm(quote))) { reject("the quote does not occur in the source text"); continue; }
    if (!containsDate(norm(quote), dateForms(value))) { reject("the quote does not contain the date"); continue; }
    const wordOk = ROLE_WORDS[role as DateRole].test(quote);
    const asked = str(f.status);
    const fact: Fact = {
      family, ...(str(f.version) ?? doc.version ? { version: (str(f.version) ?? doc.version)! } : {}), ...(str(f.siteId) ?? doc.siteId ? { siteId: (str(f.siteId) ?? doc.siteId)! } : {}),
      role: role as DateRole, value, status: asked === "confirmed" && wordOk ? "confirmed" : "interpretation",
      source: { file, location: str(f.location, 120) ?? "(location not given)", quote }
    };
    doc.facts.push(fact);
  }
  return { doc, rejected };
}

/** File-name signals. They are CLUES only: they can raise a question, never supply a date, a version or an approval. */
export function cluesFromFileName(file: string): Clue[] {
  const base = file.replace(/^.*[\\/]/, "");
  const out: Clue[] = [];
  const ref = (q: string) => ({ file, location: "file name", quote: q });
  const d = /(?<![0-9])(20\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?![0-9])/.exec(base);
  if (d) out.push({ kind: "filename_date", value: `${d[1]}-${d[2]}-${d[3]}`, source: ref(d[0]) });
  const v = /(?:^|[^A-Za-z0-9])(v(?:er)?\.?\s?\d+(?:\.\d+)*)(?![0-9A-Za-z])/i.exec(base);
  if (v) out.push({ kind: "filename_version", value: v[1]!.replace(/\s/g, ""), source: ref(v[1]!) });
  const s = /(final|draft|signed|approved|최종|초안|승인|서명|old|구판)/i.exec(base);
  if (s) out.push({ kind: "status_word", value: s[1]!, source: ref(s[1]!) });
  return out;
}

/** The extractor seam. `echo` is used in echo mode (no model); a real implementation (Workers AI / provider model) is added behind the paid gate. */
export interface Extractor {
  readonly kind: "echo" | "model";
  extract(input: { file: string; text: string }): Promise<{ raw: unknown; usage?: { inputTokens: number; outputTokens: number } }>;
}

/**
 * ECHO SIMULATION: returns a FIXED synthetic extraction (no document is read, no model runs), like the echo Judge's fixed findings. It exists
 * to exercise the whole path (run record, ledger, workbook, previews, downloads) at no cost. Output is labelled simulated everywhere.
 */
export function echoFixture(): ExtractedDocument[] {
  const f = (family: string, version: string, siteId: string | undefined, role: DateRole, value: string, file: string): Fact => ({ family, version, ...(siteId ? { siteId } : {}), role, value, status: "confirmed", source: { file, location: "(simulated)", quote: `(simulated) ${role} ${value}` } });
  const d = (file: string, docType: string, version: string | undefined, facts: Fact[], siteId?: string): ExtractedDocument => ({ file, docType, ...(version ? { version } : {}), ...(siteId ? { siteId } : {}), facts, clues: [] });
  return [
    d("(simulated) protocol v1.0", "protocol", "v1.0", [f("protocol", "v1.0", undefined, "approved", "2032-03-01", "(simulated) protocol v1.0"), f("protocol", "v1.0", undefined, "effective", "2032-04-19", "(simulated) protocol v1.0")]),
    d("(simulated) protocol v2.0", "protocol", "v2.0", [f("protocol", "v2.0", undefined, "approved", "2032-05-30", "(simulated) protocol v2.0"), f("protocol", "v2.0", undefined, "effective", "2032-06-21", "(simulated) protocol v2.0")]),
    d("(simulated) site ALPHA register", "activation register", undefined, [f("protocol", "v1.0", "SIM-ALPHA", "site_implemented", "2032-04-26", "(simulated) site ALPHA register"), f("protocol", "v2.0", "SIM-ALPHA", "site_implemented", "2032-06-21T08:00+09:00", "(simulated) site ALPHA register")], "SIM-ALPHA"),
    d("(simulated) site BETA register", "activation register", undefined, [f("protocol", "v1.0", "SIM-BETA", "site_implemented", "2032-05-03", "(simulated) site BETA register")], "SIM-BETA")
  ];
}
