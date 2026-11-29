// One small Durable Object per case. It is the single serialization point for the shared budget (reservations cannot race), and it
// records acknowledgements, uploaded reference files and the lineage of runs (writer -> judge -> revision). Bytes stay in R2.
import { DurableObject } from "cloudflare:workers";

import {
  budgetOf, markUncertain, reconcileRun, releaseRun, reserveRun, settleRun,
  type CaseFile, type CaseRun, type CaseState, type Limits, type ReadingRepresentation, type ReconcileInput, type ReconcileResult, type ReserveInput, type ReserveResult, type Role, type Settle, type SettleResult
} from "./ledger-core";
export { budgetOf };
export type { BudgetView, CaseFile, CaseRun, CaseState, Limits, Role } from "./ledger-core";

const ACK_TTL_MS = 30 * 60 * 1000;
const ACK_MAX_FILES = 20;
export const ACK_TEXT = "업로드하는 모든 파일이 실제 임상시험 정보 및 개인정보를 포함하지 않는 가상 테스트 자료임을 확인합니다.";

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
    if (!c.id.startsWith("case-")) return; // internal ledgers (experiment envelopes) are not cases and never appear in the Studio list
    try {
      await this.env.MIRA_FILES.put(`studio/index/${c.id}.json`, JSON.stringify({ id: c.id, title: c.title, createdAt: c.createdAt, runs: c.runs.length, files: c.files.length }));
    } catch { /* the index is rebuilt by the next mutation */ }
  }

  async create(id: string, title: string, options?: { ifMissing: boolean }): Promise<CaseState> {
    const existing = await this.ctx.storage.get<CaseState>("case");
    if (existing) {
      if (options?.ifMissing && existing.id === id) return existing;
      throw new Error("case exists");
    }
    const c: CaseState = { id, title: title.slice(0, 120), createdAt: Date.now(), acks: [], files: [], runs: [], protectedCase: false };
    await this.#save(c);
    return c;
  }

  async view(): Promise<CaseState> {
    return this.#load();
  }

  async accountingView() {
    const c = await this.ctx.storage.get<CaseState>("case");
    if (!c) return null;
    return { id: c.id, protectedCase: c.protectedCase ?? null, runs: c.runs.map(({ instructions: _instructions, ...run }) => run) };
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

  async attachRepresentation(ackId: string, name: string, sha256: string, representation: ReadingRepresentation): Promise<boolean> {
    const c = await this.#load();
    const original = c.files.find((file) => file.name === name && file.sha256 === sha256);
    const ack = c.acks.find((value) => value.id === ackId && value.expiresAt >= Date.now() && value.remaining > 0);
    if (!ack || !original || original.representation || !representation.key.startsWith(`studio/${c.id}/representations/`)) return false;
    ack.remaining--;
    original.representation = representation;
    await this.#save(c);
    return true;
  }

  /** Serialized by this object (single writer), so concurrent starts cannot both claim the same remaining budget. Logic: ledger-core.ts. */
  async reserve(run: ReserveInput, limits: Limits): Promise<ReserveResult> {
    const c = await this.#load();
    const r = reserveRun(c, run, limits, Date.now());
    if (r.ok) await this.#save(c);
    return r;
  }

  /** Confirmed failure before any execution was accepted: the reservation is returned. Refused for uncertain or settled runs. */
  async release(runId: string): Promise<string> {
    const c = await this.#load();
    const r = releaseRun(c, runId);
    if (r === "released") await this.#save(c);
    return r;
  }

  /** The start outcome is unknown: keep the reservation and flag it (blocks further paid starts until settled or reconciled). */
  async markUncertain(runId: string, note: string): Promise<boolean> {
    const c = await this.#load();
    const ok = markUncertain(c, runId, note);
    if (ok) await this.#save(c);
    return ok;
  }

  /** Idempotent settlement (first report wins; a later report can only raise the spend). */
  async settle(runId: string, s: Settle): Promise<SettleResult> {
    const c = await this.#load();
    const r = settleRun(c, runId, s);
    if (r.applied === "first" || r.applied === "raised") await this.#save(c);
    return r;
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
    const out = { runIds: c.runs.filter((r) => r.outcome !== "imported").map((r) => r.runId), inputKeys: c.files.flatMap((f) => f.representation ? [f.key, f.representation.key] : [f.key]) };
    await this.ctx.storage.deleteAll();
    return out;
  }

  /** Operator-only (admin route). Rules and the audit record: ledger-core.ts reconcileRun. */
  async reconcile(a: ReconcileInput): Promise<ReconcileResult> {
    const c = await this.#load();
    const r = reconcileRun(c, a, Date.now());
    if (r.ok && r.applied) await this.#save(c);
    return r;
  }
}
