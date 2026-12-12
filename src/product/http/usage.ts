// Usage for the Product API: per-run accounting from the case registry (measured, reserved and unknown spend kept apart) by scope.
import { provenNotExecuted, type CaseRun } from "../../studio/ledger-core";
import { json, out } from "./shared";

/**
 * PF-07: a run's accounting state, from its case ledger (the authoritative settlement record). Reservations are bookings, not cost; a
 * settled run with known spend has an (estimated) cost; uncertain or unreconciled runs have UNKNOWN spend, never zero.
 */
export function runAccounting(r: CaseRun) {
  const state = !r.settled ? (r.uncertain ? "unknown" : "active") : r.uncertain || r.unreconciled || r.spentUsd === null ? "unknown" : "settled";
  // PF-07: executed follows the Core lifecycle's proven non-execution (provenNotExecuted: released, refused before start, or a confirmed
  // pre-launch cancellation such as aborted_before_start, all at a known $0). Anything else that settled may have executed.
  return { state, executed: r.settled ? !provenNotExecuted(r) : null, reservedUsd: !r.settled ? r.reservedUsd : 0,
    settledUsd: state === "settled" ? r.spentUsd ?? 0 : 0, reconciled: !!r.reconciliations?.length } as const;
}

export type UsageRow = { runs: number; executed: number; active: number; reservedUsd: number; settledUsd: number; unknownSpendRuns: number; reconciledRuns: number };

export const emptyUsage = (): UsageRow => ({ runs: 0, executed: 0, active: 0, reservedUsd: 0, settledUsd: 0, unknownSpendRuns: 0, reconciledRuns: 0 });

export function addRun(row: UsageRow, r: CaseRun) {
  const a = runAccounting(r);
  row.runs++; if (a.executed) row.executed++; if (a.state === "active") row.active++; if (a.state === "unknown") row.unknownSpendRuns++; if (a.reconciled) row.reconciledRuns++;
  row.reservedUsd = Math.round((row.reservedUsd + a.reservedUsd) * 1e6) / 1e6; row.settledUsd = Math.round((row.settledUsd + a.settledUsd) * 1e6) / 1e6;
}

/** Organization or project usage, derived now from the authorized conversations' case ledgers (PF-07). Unreadable ledgers are reported. */
export async function usage(env: Env, scope: Awaited<ReturnType<DurableObjectStub<import("../organization").OrganizationStore>["usageScope"]>>) {
  if (!scope.ok) return out(scope);
  const groups = new Map<string, UsageRow & { project_id: string; user_id?: string; role: string }>();
  const unavailable: string[] = [];
  for (const c of scope.conversations) {
    let runs: CaseRun[];
    try { runs = (await env.CaseLedger.getByName(c.case_id).view()).runs; } catch { unavailable.push(c.id); continue; }
    for (const r of runs) {
      const k = [c.project_id, scope.attributed ? c.user_id : "", r.role].join("|");
      const g = groups.get(k) ?? { project_id: c.project_id, ...(scope.attributed ? { user_id: c.user_id } : {}), role: r.role, ...emptyUsage() };
      addRun(g, r);
      groups.set(k, g);
    }
  }
  return json({ ok: true, rows: [...groups.values()], complete: unavailable.length === 0, unavailableConversations: unavailable,
    note: "Derived from the case ledgers. Amounts are estimates, not provider billing. reservedUsd: active bookings (not cost). settledUsd: known spend of settled runs. unknownSpendRuns: settled or uncertain runs whose spend is unknown (not zero)." });
}
