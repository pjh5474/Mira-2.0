// How the Studio presents deterministic verification (pure). Structure is not meaning: "structural_ok" never says a document is correct,
// and a form whose protected fields cannot be identified automatically is "limited", never fully verified.
export interface VCheck { artifact: string; name: string; pass: boolean; hard: boolean; na?: boolean; detail?: string }

/**
 *  failed         at least one hard check failed.
 *  limited        no hard failure, but something could not be checked (a check was not applicable, a soft check failed, or a DOCX deliverable
 *                 has no check results), so protected-field verification is incomplete.
 *  structural_ok  every performed check passed and every DOCX deliverable was checked against the template (structure only).
 *  not_performed  no verification ran (no DOCX template, or the step was unavailable).
 */
export type VerificationLevel = "failed" | "limited" | "structural_ok" | "not_performed";

export interface VerificationSummary {
  level: VerificationLevel;
  failed: string[];
  limitedBecause: string[];
  /** Deliverables that no check covered (non-DOCX files are never verified by this step). */
  notPerformedFor: string[];
  scope: string;
}

const LEGACY_NA = /^template has no content controls/;

export function summarizeVerification(v: { checks?: VCheck[]; scope?: string } | null | undefined, deliverables: string[]): VerificationSummary {
  const scope = v?.scope ?? "no deterministic verification was performed";
  const checks = v?.checks ?? [];
  const covered = new Set(checks.map((c) => c.artifact));
  const notPerformedFor = deliverables.filter((n) => !covered.has(n));
  if (checks.length === 0) return { level: "not_performed", failed: [], limitedBecause: [], notPerformedFor: deliverables, scope };
  const failed = checks.filter((c) => c.hard && !c.pass && !c.na).map((c) => `${c.artifact}: ${c.name}`);
  const limitedBecause: string[] = [];
  for (const c of checks) {
    if (c.na || LEGACY_NA.test(c.name)) limitedBecause.push(`${c.artifact}: ${c.name}`);
    else if (!c.hard && !c.pass) limitedBecause.push(`${c.artifact}: ${c.name} (soft check failed)`);
  }
  for (const n of notPerformedFor) if (n.toLowerCase().endsWith(".docx")) limitedBecause.push(`${n}: no check results for this DOCX`);
  const level: VerificationLevel = failed.length ? "failed" : limitedBecause.length ? "limited" : "structural_ok";
  return { level, failed, limitedBecause, notPerformedFor, scope };
}
