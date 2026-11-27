// One small Durable Object per case. It is the single serialization point for the shared budget (reservations cannot race), and it
// records acknowledgements, uploaded reference files and the lineage of runs (writer -> judge -> revision). Bytes stay in R2.
import { DurableObject } from "cloudflare:workers";

export type Role = "writer" | "judge" | "revision";
export interface CaseFile { name: string; key: string; size: number; sha256: string; role: "template" | "reference" | "evidence"; ackId: string; at: number }
export interface CaseRun {
  runId: string; role: Role; label: string; parentRunId?: string; startedAt: number;
  reservedUsd: number;            // held while the run is active
  spentUsd: number | null;        // set at settlement (estimate, max with CLI-reported cost)
  settled: boolean; unreconciled: boolean; outcome?: string; note?: string;
  /** What the run was given (for lineage and for the Judge/revision to receive the ORIGINAL instructions verbatim). */
  task?: string; instructions?: string; inputNames?: string[];
}
export interface CaseState {
  id: string; title: string; createdAt: number;
  acks: { id: string; at: number; expiresAt: number; remaining: number; text: string }[];
  files: CaseFile[]; runs: CaseRun[];
  /** An evaluation baseline: the purge route refuses it (set when a preserved run is imported). */
  protectedCase?: boolean; // purge needs this to be EXACTLY false (create sets it); missing = legacy/unknown = refused
}
export interface Limits { perRunUsd: number; perCaseUsd: number; minStartUsd: number }
export interface BudgetView { perCaseUsd: number; spentUsd: number; reservedUsd: number; remainingUsd: number; unreconciled: boolean; estimate: true }

const ACK_TTL_MS = 30 * 60 * 1000;
const ACK_MAX_FILES = 20;
export const ACK_TEXT = "업로드하는 모든 파일이 실제 임상시험 정보 및 개인정보를 포함하지 않는 가상 테스트 자료임을 확인합니다.";

export function budgetOf(c: CaseState, perCaseUsd: number): BudgetView {
  const spent = c.runs.reduce((n, r) => n + (r.settled ? (r.spentUsd ?? 0) : 0), 0);
  const reserved = c.runs.reduce((n, r) => n + (r.settled ? 0 : r.reservedUsd), 0);
  return { perCaseUsd, spentUsd: round(spent), reservedUsd: round(reserved), remainingUsd: round(Math.max(0, perCaseUsd - spent - reserved)), unreconciled: c.runs.some((r) => r.settled && r.unreconciled), estimate: true };
}
const round = (n: number) => Math.round(n * 10000) / 10000;

export class CaseLedger extends DurableObject<Env> {
  async #load(): Promise<CaseState> {
    const c = await this.ctx.storage.get<CaseState>("case");
    if (!c) throw new Error("unknown case");
    return c;
  }
  async #save(c: CaseState): Promise<void> {
    await this.ctx.storage.put("case", c);
    // Listing index: a small summary object per case (R2 listing is the Studio's case list). Best effort: the case state above is
    // already durable, so an R2 hiccup must not make a budget mutation look like it failed.
    try {
      await this.env.MIRA_FILES.put(`studio/index/${c.id}.json`, JSON.stringify({ id: c.id, title: c.title, createdAt: c.createdAt, runs: c.runs.length, files: c.files.length }));
    } catch { /* the index is rebuilt by the next mutation */ }
  }

  async create(id: string, title: string): Promise<CaseState> {
    if (await this.ctx.storage.get("case")) throw new Error("case exists");
    const c: CaseState = { id, title: title.slice(0, 120), createdAt: Date.now(), acks: [], files: [], runs: [], protectedCase: false };
    await this.#save(c);
    return c;
  }

  async view(): Promise<CaseState> {
    return this.#load();
  }

  /** A fresh acknowledgement authorizes one upload batch (30 minutes, up to 20 files). Recorded with its timestamp and text. */
  async ack(): Promise<{ ackId: string; expiresAt: number; text: string }> {
    const c = await this.#load();
    const now = Date.now();
    const a = { id: crypto.randomUUID(), at: now, expiresAt: now + ACK_TTL_MS, remaining: ACK_MAX_FILES, text: ACK_TEXT };
    c.acks.push(a);
    await this.#save(c);
    return { ackId: a.id, expiresAt: a.expiresAt, text: a.text };
  }

  /** Read-only check used before a file body is accepted, so refused uploads cost nothing. addFile re-checks atomically. */
  async ackStatus(ackId: string): Promise<{ ok: true } | { ok: false; reason: string }> {
    const a = (await this.#load()).acks.find((x) => x.id === ackId);
    if (!a) return { ok: false, reason: "ack_required" };
    if (Date.now() > a.expiresAt) return { ok: false, reason: "ack_expired" };
    if (a.remaining <= 0) return { ok: false, reason: "ack_exhausted" };
    return { ok: true };
  }

  /** Server-side enforcement of the acknowledgement: no valid, unexpired, unexhausted acknowledgement means no upload. */
  async addFile(ackId: string, f: Omit<CaseFile, "ackId" | "at">): Promise<{ ok: true } | { ok: false; reason: string }> {
    const c = await this.#load();
    const a = c.acks.find((x) => x.id === ackId);
    if (!a) return { ok: false, reason: "ack_required" };
    if (Date.now() > a.expiresAt) return { ok: false, reason: "ack_expired" };
    if (a.remaining <= 0) return { ok: false, reason: "ack_exhausted" };
    if (c.files.some((x) => x.name === f.name)) return { ok: false, reason: "duplicate_name" };
    a.remaining--;
    c.files.push({ ...f, ackId, at: Date.now() });
    await this.#save(c);
    return { ok: true };
  }

  /**
   * Reserve budget for one run. Serialized by this object, so concurrent starts cannot both claim the same remaining budget.
   * Refused when usage accounting is unreconciled or less than the minimum start amount remains.
   */
  async reserve(run: { runId: string; role: Role; label: string; parentRunId?: string; task?: string; instructions?: string; inputNames?: string[] }, limits: Limits): Promise<{ ok: true; limitUsd: number } | { ok: false; reason: string; remainingUsd: number }> {
    const c = await this.#load();
    const b = budgetOf(c, limits.perCaseUsd);
    if (b.unreconciled) return { ok: false, reason: "unreconciled_usage", remainingUsd: b.remainingUsd };
    if (b.remainingUsd < limits.minStartUsd) return { ok: false, reason: "budget_exhausted", remainingUsd: b.remainingUsd };
    const limitUsd = round(Math.min(limits.perRunUsd, b.remainingUsd));
    c.runs.push({ ...run, startedAt: Date.now(), reservedUsd: limitUsd, spentUsd: null, settled: false, unreconciled: false });
    await this.#save(c);
    return { ok: true, limitUsd };
  }

  /** The start itself failed: the reservation is returned (nothing ran). */
  async release(runId: string): Promise<void> {
    const c = await this.#load();
    const r = c.runs.find((x) => x.runId === runId);
    if (!r || r.settled) return;
    r.settled = true; r.spentUsd = 0; r.outcome = "not_started";
    await this.#save(c);
  }

  /**
   * Settle a run. Failed, aborted and cancelled runs count. `costUsd` null with `started` true means usage could not be read: the
   * whole reservation is counted as spent and the case is marked unreconciled, which blocks further paid starts.
   */
  async settle(runId: string, s: { costUsd: number | null; started: boolean; outcome: string; note?: string }): Promise<void> {
    const c = await this.#load();
    const r = c.runs.find((x) => x.runId === runId);
    if (!r || r.settled) return;
    r.settled = true; r.outcome = s.outcome; if (s.note) r.note = s.note;
    if (s.costUsd === null && s.started) { r.spentUsd = r.reservedUsd; r.unreconciled = true; } else r.spentUsd = s.costUsd ?? 0;
    await this.#save(c);
  }

  /** Admin-only: register a run that already finished elsewhere (e.g. the preserved Gate 2 baseline) as a settled run of this case. */
  async importRun(r: { runId: string; role: Role; label: string; task: string; instructions: string; inputNames: string[]; spentUsd: number }): Promise<void> {
    const c = await this.#load();
    c.protectedCase = true; // always, so re-importing marks a case imported before the flag existed
    if (c.runs.some((x) => x.runId === r.runId)) { await this.#save(c); return; }
    c.runs.push({ runId: r.runId, role: r.role, label: r.label, startedAt: Date.now(), reservedUsd: 0, spentUsd: r.spentUsd, settled: true, unreconciled: false, outcome: "imported", task: r.task, instructions: r.instructions, inputNames: r.inputNames });
    await this.#save(c);
  }

  /** Operator-only (admin route): forget this case entirely. Refused for protected evaluation baselines. */
  async purge(): Promise<{ runIds: string[]; inputKeys: string[] }> {
    const c = await this.#load();
    if (c.protectedCase !== false || c.runs.some((r) => r.outcome === "imported")) throw new Error("protected_case"); // fail closed: missing metadata never authorizes a purge
    const out = { runIds: c.runs.filter((r) => r.outcome !== "imported").map((r) => r.runId), inputKeys: c.files.map((f) => f.key) };
    await this.ctx.storage.deleteAll();
    return out;
  }

  /** Operator action: mark a run's usage as reconciled with a known amount (e.g. after reading provider billing). */
  async reconcile(runId: string, costUsd: number): Promise<void> {
    const c = await this.#load();
    const r = c.runs.find((x) => x.runId === runId);
    if (!r) throw new Error("unknown run");
    r.spentUsd = costUsd; r.unreconciled = false;
    await this.#save(c);
  }
}
