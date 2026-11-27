// Echo-only self-test with SIMULATED usage (no container, no model): case ledger reservations under concurrency, reconciliation,
// failed/aborted accounting, the guard's decision function and the price table. Run through the admin route; the temporary case
// and its index entry are removed afterwards.
import { estimateCostUsd, guardDecision, hasPrice } from "../runtime/pricing";
import type { Limits } from "./case";

export async function selfTest(env: Env) {
  const checks: { name: string; pass: boolean; detail?: unknown }[] = [];
  const check = (name: string, pass: boolean, detail?: unknown) => checks.push({ name, pass, ...(detail !== undefined ? { detail } : {}) });
  const limits: Limits = { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.25 };
  const id = `case-${crypto.randomUUID()}`;
  const L = env.CaseLedger.getByName(id);
  await L.create(id, "self-test");
  const run = (n: string, role: "writer" | "judge" | "revision" = "writer") => ({ runId: `r-${n}`, role, label: n });

  // 1. three concurrent starts compete for $2.00 with $1.00 per run: exactly two succeed (serialized reservations)
  const three = await Promise.all([L.reserve(run("a"), limits), L.reserve(run("b"), limits), L.reserve(run("c"), limits)]);
  check("concurrent reservations never over-commit the case budget", three.filter((r) => r.ok).length === 2 && three.filter((r) => !r.ok && r.reason === "budget_exhausted").length === 1, three.map((r) => (r.ok ? r.limitUsd : r.reason)));
  const winners = three.map((r, i) => [r, ["r-a", "r-b", "r-c"][i]] as const).filter(([r]) => r.ok).map(([, n]) => n);

  // 2. settle one run at a simulated $0.30 (reserved $1.00 returns, $0.30 is spent): the next run gets min($1.00, remaining)
  await L.settle(winners[0]!, { costUsd: 0.3, started: true, outcome: "collected" });
  const d = await L.reserve(run("d"), limits);
  check("remaining budget caps the next run", d.ok && Math.abs(d.limitUsd - 0.7) < 1e-6, d);

  // 3. a started run whose usage cannot be read counts its whole reservation and blocks paid starts until reconciled
  await L.settle(winners[1]!, { costUsd: null, started: true, outcome: "container_lost" });
  const e = await L.reserve(run("e"), limits);
  check("unreadable usage blocks further paid starts", !e.ok && e.reason === "unreconciled_usage", e);
  await L.reconcile({ runId: winners[1]!, costUsd: 0.4, reason: "selftest: simulated provider billing lookup", evidence: "selftest: simulated billing record", runActive: false });
  await L.settle("r-d", { costUsd: 0.2, started: true, outcome: "aborted:budget_limit_reached" });
  const v = await L.view();
  const spent = v.runs.reduce((n, r) => n + (r.settled ? r.spentUsd ?? 0 : 0), 0);
  check("failed/aborted runs count in cumulative spending", Math.abs(spent - 0.9) < 1e-6, { spent });

  // 4. minimum start amount: spend the case down to $0.20 remaining and a new start is refused
  const f = await L.reserve(run("f"), limits);
  check("a start with enough budget succeeds", f.ok, f);
  if (f.ok) await L.settle("r-f", { costUsd: 0.9, started: true, outcome: "collected" });
  const g = await L.reserve(run("g"), limits);
  check("below the minimum start amount a paid run is refused", !g.ok && g.reason === "budget_exhausted", g);

  // 5. a start that failed before anything ran returns its reservation
  await L.release("r-g").catch(() => undefined);
  const id2 = `case-${crypto.randomUUID()}`;
  const other = await env.CaseLedger.getByName(id2).create(id2, "other").then((c2) => c2.runs.length === 0).catch(() => false);
  check("ledger objects are per case (a fresh case starts with no runs or spending)", other === true);
  await env.MIRA_FILES.delete(`studio/index/${id2}.json`);
  // purge fails closed: unknown case refused, created case (flag explicitly false) allowed, protected/imported baseline refused
  const ghost = `case-${crypto.randomUUID()}`;
  const ghostRefused = await env.CaseLedger.getByName(ghost).purge().then(() => false).catch(() => true);
  const id3 = `case-${crypto.randomUUID()}`;
  await env.CaseLedger.getByName(id3).create(id3, "purgeable");
  const created = (await env.CaseLedger.getByName(id3).view().catch(() => null))?.protectedCase === false;
  const purged = await env.CaseLedger.getByName(id3).purge().then(() => true).catch(() => false);
  check("purge: unknown/uninitialized case is refused; a created case is explicitly unprotected and purgeable", ghostRefused && created && purged, { ghostRefused, created, purged });
  await env.MIRA_FILES.delete(`studio/index/${id3}.json`);

  // 6. acknowledgement is enforced by the server
  const noAck = await L.addFile("not-an-ack", { name: "a.txt", key: "k", size: 1, sha256: "0", role: "reference" });
  check("upload without a valid acknowledgement is refused", !noAck.ok && noAck.reason === "ack_required", noAck);
  const ack = await L.ack();
  const ok1 = await L.addFile(ack.ackId, { name: "a.txt", key: "k", size: 1, sha256: "0", role: "reference" });
  const dup = await L.addFile(ack.ackId, { name: "a.txt", key: "k2", size: 1, sha256: "0", role: "reference" });
  check("valid acknowledgement allows one upload; duplicate names are refused", ok1.ok && !dup.ok && dup.reason === "duplicate_name", { ok1, dup });

  // 7. guard decision function (the same one the live guard uses) and the price table
  const grace = 90_000;
  check("guard: below limit continues", guardDecision(0.4, 1, 10_000, grace) === null);
  check("guard: at/over limit aborts", guardDecision(1.0, 1, 10_000, grace) === "budget_limit_reached" && guardDecision(1.2, 1, 10_000, grace) === "budget_limit_reached");
  check("guard: unreadable usage within grace continues, after grace fails closed", guardDecision(null, 1, 30_000, grace) === null && guardDecision(null, 1, 120_000, grace) === "usage_unavailable");
  const baseline = estimateCostUsd("claude-sonnet-5-5", { inputTokens: 24, outputTokens: 11216, cacheReadTokens: 530144, cacheCreationTokens: 63420 });
  check("price table reproduces the Gate 2 upper estimate ($0.419 at 1h writes)", baseline !== null && Math.abs(baseline - 0.4187) < 0.002, baseline);
  check("unknown model has no price (paid start refused)", !hasPrice("claude-unknown-9") && estimateCostUsd("claude-unknown-9", { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 }) === null);
  // the live agent's decision seam, with simulated usage
  const seam = env.DocumentAgent.getByName(`selftest-${crypto.randomUUID()}`);
  const s1 = await seam.guardSimulate("claude-sonnet-5-5", { inputTokens: 0, outputTokens: 100_000, cacheReadTokens: 0, cacheCreationTokens: 0 }, 5_000, 0.9);
  const s2 = await seam.guardSimulate("claude-sonnet-5-5", null, 200_000, 0.9);
  check("DocumentAgent guard seam aborts at the limit and fails closed without usage", s1.abort === "budget_limit_reached" && s2.abort === "usage_unavailable", { s1, s2 });

  // remediation checks (accounting recovery, duplicates, zero budget, deadline decision)
  const id4 = `case-${crypto.randomUUID()}`;
  const M = env.CaseLedger.getByName(id4);
  await M.create(id4, "remediation");
  const ra = await M.reserve({ runId: "u-a", role: "writer", label: "x" }, limits);
  const dupActive = await M.reserve({ runId: "u-b", role: "writer", label: "x" }, limits);
  check("an identical active run (same role, label and parent) is refused as a duplicate", ra.ok && !dupActive.ok && dupActive.reason === "duplicate_active", dupActive);
  await M.markUncertain("u-a", "selftest: start response lost");
  const relU = await M.release("u-a");
  const blockedU = await M.reserve({ runId: "u-c", role: "judge", label: "y" }, limits);
  check("an uncertain start keeps its reservation, cannot be released, and blocks further paid starts", relU === "refused_uncertain" && !blockedU.ok && blockedU.reason === "unreconciled_usage", { relU, blockedU });
  const active = await M.reconcile({ runId: "u-a", costUsd: 0, reason: "selftest: provider billing checked", evidence: "selftest: evidence reference 1", runActive: true });
  const closed = await M.reconcile({ runId: "u-a", costUsd: 0.1, reason: "selftest: provider billing checked", evidence: "selftest: evidence reference 1", runActive: false });
  const again = await M.reconcile({ runId: "u-a", costUsd: 0.1, reason: "selftest: provider billing checked", evidence: "selftest: evidence reference 1", runActive: false });
  const late = await M.settle("u-a", { costUsd: 0.05, started: true, outcome: "late" });
  check("reconciliation is refused for a possibly active run, audited, idempotent, and not lowered or raised by late reports", !active.ok && active.reason === "run_may_be_active" && closed.ok && closed.applied && again.ok && !again.applied && late.applied === "noop", { active, closed, again, late });
  const zero = await env.CaseLedger.getByName(id4).reserve({ runId: "u-z", role: "writer", label: "z" }, { perRunUsd: 0, perCaseUsd: 2, minStartUsd: 0.25 });
  check("an explicitly zero budget refuses every start", !zero.ok && zero.reason === "budget_zero", zero);
  await env.MIRA_FILES.delete(`studio/index/${id4}.json`);

  // Real-runtime concurrency (each call below is a separate RPC to the case Durable Object, issued at once): reservation and settlement
  // must stay atomic. Correct because every ledger method is load -> pure logic -> save with NO external I/O between (input gates); the only
  // external call, the R2 index write, happens after the state is persisted.
  const id5 = `case-${crypto.randomUUID()}`;
  const S = env.CaseLedger.getByName(id5);
  await S.create(id5, "concurrency");
  const many = await Promise.all(Array.from({ length: 12 }, (_, i) => S.reserve({ runId: `c-${i}`, role: "writer", label: `l${i}` }, limits)));
  check("12 concurrent reservations on a $2.00 case with $1.00 runs: exactly 2 succeed, the rest are budget_exhausted", many.filter((r) => r.ok).length === 2 && many.filter((r) => !r.ok && r.reason === "budget_exhausted").length === 10, many.map((r) => (r.ok ? "ok" : r.reason)));
  const okIds = many.map((r, i) => [r, `c-${i}`] as const).filter(([r]) => r.ok).map(([, n]) => n);
  const settles = await Promise.all(Array.from({ length: 8 }, () => S.settle(okIds[0]!, { costUsd: 0.3, started: true, outcome: "collected" })));
  check("8 concurrent identical settlements: exactly one is applied, none double counts", settles.filter((r) => r.applied === "first").length === 1 && settles.filter((r) => r.applied === "noop").length === 7, settles.map((r) => r.applied));
  const mixed = await Promise.all([S.settle(okIds[1]!, { costUsd: 0.4, started: true, outcome: "collected" }), ...Array.from({ length: 6 }, (_, i) => S.reserve({ runId: `m-${i}`, role: "judge", label: `m${i}` }, limits))]);
  const view = await S.view();
  const total = view.runs.reduce((n, r) => n + (r.settled ? (r.spentUsd ?? 0) : r.reservedUsd), 0);
  check("settlement interleaved with 6 concurrent reservations: committed spend plus reservations never exceed the case budget", total <= 2 + 1e-9 && mixed.slice(1).filter((r) => (r as { ok: boolean }).ok).length >= 0, { total, runs: view.runs.length });
  const same = await Promise.all(Array.from({ length: 6 }, (_, i) => env.CaseLedger.getByName(id5).reserve({ runId: `d-${i}`, role: "revision", label: "same", parentRunId: "p" }, { ...limits, perCaseUsd: 50 })));
  check("6 concurrent identical starts: exactly one is admitted", same.filter((r) => r.ok).length === 1 && same.filter((r) => !r.ok && r.reason === "duplicate_active").length === 5, same.map((r) => (r.ok ? "ok" : r.reason)));
  const id6 = `case-${crypto.randomUUID()}`;
  const U = env.CaseLedger.getByName(id6);
  await U.create(id6, "concurrent-reconcile");
  await U.reserve({ runId: "q-1", role: "writer", label: "q" }, limits);
  await U.markUncertain("q-1", "selftest");
  const recs = await Promise.all(Array.from({ length: 5 }, () => U.reconcile({ runId: "q-1", costUsd: 0.4, reason: "selftest: concurrent reconcile", evidence: "selftest: concurrent evidence", runActive: false })));
  const after = (await U.view()).runs[0];
  check("5 concurrent identical reconciliations: exactly one is applied, one audit record, spend recorded once", recs.filter((r) => r.ok && r.applied).length === 1 && recs.filter((r) => r.ok && !r.applied).length === 4 && after?.reconciliations?.length === 1 && after.spentUsd === 0.4, recs.map((r) => (r.ok ? `ok:${r.applied}` : r.reason)));
  await env.MIRA_FILES.delete(`studio/index/${id6}.json`);
  const uc = await S.markUncertain("c-extra", "x");
  await env.MIRA_FILES.delete(`studio/index/${id5}.json`);
  check("markUncertain on an unknown run is a no-op", uc === false);

  await env.MIRA_FILES.delete(`studio/index/${id}.json`);
  return { passed: checks.filter((c) => c.pass).length, total: checks.length, checks };
}
