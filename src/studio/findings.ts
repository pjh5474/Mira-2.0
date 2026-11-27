// Judge findings validation and revision lineage checks (pure; no Cloudflare imports). The server decides what a revision may apply:
// the Studio's selection UI is a convenience, never the control.
import type { RunOutcome } from "../runtime/lifecycle.ts";

export const CATEGORIES = ["evidence_correction", "human_confirmation", "missing_evidence", "unresolved_contradiction", "format_defect", "submission_blocker"] as const;
export const SEVERITIES = ["blocker", "major", "minor"] as const;
export const CONFIDENCES = ["high", "medium", "low"] as const;
export type Category = (typeof CATEGORIES)[number];

/**
 * Judge finding ids are namespaced to JF-nn so they can never be confused with the CRA follow-up list ids (F-nn) that the writer's
 * deliverables use. `originalId` keeps what the Judge wrote; the frozen findings.json is never rewritten.
 */
export function canonicalId(original: string): string {
  const m = /^F-?0*(\d{1,4})$/i.exec(original.trim());
  if (m) return `JF-${String(Number(m[1])).padStart(2, "0")}`;
  return `JF-${original.trim().replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 36)}`;
}

export interface ValidFinding {
  id: string; originalId: string; category: Category; severity: (typeof SEVERITIES)[number]; confidence?: string;
  artifact?: string; location?: string; claim?: string; problem?: string; recommendation?: string;
  evidence: { file?: string; location?: string; quote?: string }[];
}
export type FindingsResult = { ok: true; findings: ValidFinding[] } | { ok: false; errors: string[] };

const str = (v: unknown, max: number): string | undefined => (typeof v === "string" ? v.slice(0, max) : undefined);

/** Strict schema check of the Judge's findings.json. Any malformed, duplicate or unknown-category finding rejects the whole file. */
export function validateFindings(raw: unknown): FindingsResult {
  const errors: string[] = [];
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { findings?: unknown }).findings)) return { ok: false, errors: ["findings.json has no findings array"] };
  const list = (raw as { findings: unknown[] }).findings;
  if (list.length > 200) return { ok: false, errors: ["too many findings (limit 200)"] };
  const out: ValidFinding[] = [];
  const seen = new Set<string>();
  list.forEach((f, i) => {
    const at = `finding #${i + 1}`;
    if (!f || typeof f !== "object") { errors.push(`${at}: not an object`); return; }
    const o = f as Record<string, unknown>;
    const idRaw = typeof o.id === "string" ? o.id.trim() : "";
    if (!idRaw) { errors.push(`${at}: missing id`); return; }
    if (!/^[A-Za-z0-9._-]{1,40}$/.test(idRaw)) { errors.push(`${at}: invalid id`); return; }
    const id = canonicalId(idRaw);
    if (seen.has(id)) { errors.push(`${at}: duplicate id ${idRaw}`); return; }
    seen.add(id);
    if (!(CATEGORIES as readonly unknown[]).includes(o.category)) { errors.push(`${at} (${idRaw}): invalid category`); return; }
    if (!(SEVERITIES as readonly unknown[]).includes(o.severity)) { errors.push(`${at} (${idRaw}): invalid severity`); return; }
    if (o.confidence !== undefined && !(CONFIDENCES as readonly unknown[]).includes(o.confidence)) { errors.push(`${at} (${idRaw}): invalid confidence`); return; }
    if (typeof o.problem !== "string" || !o.problem.trim()) { errors.push(`${at} (${idRaw}): problem required`); return; }
    if (o.evidence !== undefined && !Array.isArray(o.evidence)) { errors.push(`${at} (${idRaw}): evidence must be an array`); return; }
    const evidence = ((o.evidence as unknown[] | undefined) ?? []).slice(0, 20).map((e) => {
      const x = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
      return { ...(str(x.file, 300) !== undefined ? { file: str(x.file, 300)! } : {}), ...(str(x.location, 300) !== undefined ? { location: str(x.location, 300)! } : {}), ...(str(x.quote, 1000) !== undefined ? { quote: str(x.quote, 1000)! } : {}) };
    });
    out.push({
      id, originalId: idRaw, category: o.category as Category, severity: o.severity as ValidFinding["severity"],
      ...(typeof o.confidence === "string" ? { confidence: o.confidence } : {}),
      ...(str(o.artifact, 300) !== undefined ? { artifact: str(o.artifact, 300)! } : {}), ...(str(o.location, 300) !== undefined ? { location: str(o.location, 300)! } : {}),
      ...(str(o.claim, 2000) !== undefined ? { claim: str(o.claim, 2000)! } : {}), problem: o.problem.slice(0, 4000),
      ...(str(o.recommendation, 2000) !== undefined ? { recommendation: str(o.recommendation, 2000)! } : {}), evidence
    });
  });
  return errors.length ? { ok: false, errors: errors.slice(0, 10) } : { ok: true, findings: out };
}

export interface RunLite { runId: string; role: string; parentRunId?: string }

/**
 * Server-side lineage rules for a revision: both runs belong to this case's records, the base is a writer or revision run (never a
 * Judge run), the Judge run reviewed exactly this base, and both finished as succeeded.
 */
export function checkRevisionLineage(
  caseRuns: RunLite[],
  base: { runId?: string; outcome?: RunOutcome; artifactsAvailable?: boolean } | null,
  judge: { runId?: string; outcome?: RunOutcome; artifactsAvailable?: boolean } | null
): { ok: true } | { ok: false; error: string; status: number } {
  const b = caseRuns.find((r) => r.runId === base?.runId);
  const j = caseRuns.find((r) => r.runId === judge?.runId);
  if (!b || !j) return { ok: false, error: "unknown base or judge run in this case", status: 404 };
  if (b.role === "utility" || b.role === "think") return { ok: false, error: "the base run is not a document run", status: 409 };
  if (b.role === "judge") return { ok: false, error: "the base run must be a writer or revision run, not a Judge run", status: 409 };
  if (j.role !== "judge") return { ok: false, error: "the findings run is not a Judge run", status: 409 };
  if (j.parentRunId !== b.runId) return { ok: false, error: "the Judge run did not review this base run (lineage mismatch)", status: 409 };
  if (!base?.artifactsAvailable || base.outcome !== "succeeded") return { ok: false, error: "the base run did not finish successfully; partial artifacts cannot be revised", status: 409 };
  if (!judge?.artifactsAvailable || judge.outcome !== "succeeded") return { ok: false, error: "the Judge run did not finish successfully", status: 409 };
  return { ok: true };
}

/** A Judge review needs a finished, successful writer or revision run. */
export function checkJudgeTarget(target: { role: string } | undefined, rec: { outcome?: RunOutcome; artifactsAvailable?: boolean } | null): { ok: true } | { ok: false; error: string; status: number } {
  if (!target) return { ok: false, error: "unknown run in this case", status: 404 };
  if (target.role === "judge") return { ok: false, error: "a Judge run cannot be reviewed", status: 409 };
  if (target.role === "utility" || target.role === "think") return { ok: false, error: "only document runs are reviewed by the Judge", status: 409 };
  if (!rec?.artifactsAvailable || rec.outcome !== "succeeded") return { ok: false, error: "the run did not finish successfully; partial artifacts are not reviewed by the normal workflow", status: 409 };
  return { ok: true };
}

/** Which selected ids are unknown. Rejecting these instead of silently dropping them. */
export function unknownIds(selected: string[], findings: { id: string }[]): string[] {
  const known = new Set(findings.map((f) => f.id));
  return selected.filter((s) => !known.has(s));
}
