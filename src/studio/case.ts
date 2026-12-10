// One small Durable Object per case. It is the single serialization point for the shared budget (reservations cannot race), and it
// records acknowledgements, uploaded reference files and the lineage of runs (writer -> judge -> revision). Bytes stay in R2.
import { DurableObject } from "cloudflare:workers";

import {
  budgetOf, markUncertain, reconcileRun, releaseRun, reserveRun, settleRun,
  type CaseFile, type CaseRun, type CaseState, type CaseTenant, type Limits, type ReadingRepresentation, type ReconcileInput, type ReconcileResult, type ReserveInput, type ReserveResult, type Role, type Settle, type SettleResult
} from "./ledger-core";
export { budgetOf };
export type { BudgetView, CaseFile, CaseRun, CaseState, Limits, Role } from "./ledger-core";
import { approvedSkills, draftContent, type SkillDraftInput, type SkillRevision } from "./authored-skills";
import { ProductionInput, readyProposal, type ProductionProposal, MAX_PROPOSALS_PER_TURN, proposalIdOf } from "./document-production";
import { sha256Hex } from "../runtime/workspace";
import { contractIssues } from "./required-content";

const ACK_TTL_MS = 30 * 60 * 1000;
const ACK_MAX_FILES = 20;
const SKILL_REVISIONS_KEY = "skill-revisions";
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
    if (!c.id.startsWith("case-") || c.tenant) return; // product (tenant) cases are never listed in Studio; internal ledgers (experiment envelopes) are not cases and never appear in the Studio list
    try {
      await this.env.MIRA_FILES.put(`studio/index/${c.id}.json`, JSON.stringify({ id: c.id, title: c.title, createdAt: c.createdAt, runs: c.runs.length, files: c.files.length }));
    } catch { /* the index is rebuilt by the next mutation */ }
  }

  async create(id: string, title: string, options?: { ifMissing?: boolean; tenant?: CaseTenant }): Promise<CaseState> {
    const existing = await this.ctx.storage.get<CaseState>("case");
    if (existing) {
      if (options?.ifMissing && existing.id === id) return existing;
      throw new Error("case exists");
    }
    if (options?.tenant && !/^org\/[0-9a-z-]{1,64}\/d\/$/.test(options.tenant.inputPrefix)) throw new Error("invalid tenant prefix");
    const c: CaseState = { id, title: title.slice(0, 120), createdAt: Date.now(), acks: [], files: [], runs: [], protectedCase: false, ...(options?.tenant ? { tenant: options.tenant } : {}) };
    await this.#save(c);
    return c;
  }

  async view(): Promise<CaseState> {
    return this.#load();
  }

  /** PF-02: ownership classification for operator routes: null (no case), true (product tenant case) or false (Studio case). */
  async tenancy(): Promise<boolean | null> {
    const c = await this.ctx.storage.get<CaseState>("case");
    return c ? !!c.tenant : null;
  }

  async accountingView() {
    const c = await this.ctx.storage.get<CaseState>("case");
    if (!c) return null;
    return { id: c.id, protectedCase: c.protectedCase ?? null, ...(c.envelope ? { envelope: c.envelope } : {}), runs: c.runs.map(({ instructions: _instructions, ...run }) => run) };
  }

  async skillRevisions(): Promise<SkillRevision[]> {
    return (await this.ctx.storage.get<SkillRevision[]>(SKILL_REVISIONS_KEY)) ?? [];
  }

  async documentProposals() {
    return await this.ctx.storage.get<ProductionProposal[]>("document-proposals") ?? [];
  }

  async proposeDocument(runId: string, input: ProductionInput, snapshot: ProductionProposal["files"], priorDraft?: ProductionProposal["priorDraft"],
    scope?: ProductionProposal["scope"], extra: Pick<ProductionProposal, "designated" | "request" | "binding" | "context" | "evidence"> = {}) {
    // `template` is Think's raw choice; the resolved binding (with its digest and basis) is what the proposal records and the digest covers.
    const { files: names, template: _template, ...brief } = ProductionInput.parse(input);
    const unique = [...new Set(names)];
    const files = unique.map((name) => snapshot.find((file) => file.name === name));
    if (files.some((file) => !file)) return { error: "Select only sources in the booked case snapshot" };
    if (files.length === 0 && brief.previousProposal === null) return { error: "Select sources or an earlier draft" };
    // Optional fields enter the hashed content only when present, so earlier proposals keep their exact digests. The first proposal of a
    // turn has exactly the historical content; later ones also carry their proposal ID, which binds the digest to that slot.
    const base = { runId, ...brief, files: files.map((file) => file!), ...(priorDraft ? { priorDraft } : {}),
      ...(scope && Object.keys(scope).length ? { scope } : {}),
      ...(extra.designated?.length ? { designated: extra.designated } : {}), ...(extra.request ? { request: extra.request } : {}),
      ...(extra.binding ? { binding: extra.binding } : {}), ...(extra.context ? { context: extra.context } : {}), ...(extra.evidence?.length ? { evidence: extra.evidence } : {}) };
    return this.ctx.storage.transaction(async (txn) => {
      const state = await txn.get<CaseState>("case");
      const entries = await txn.get<ProductionProposal[]>("document-proposals") ?? [];
      if (state?.protectedCase !== false || !state.runs.some((run) =>
        run.runId === runId && run.role === "think" && run.task === "clinical-workspace" && !run.settled)) {
        return { error: "No booked workspace turn in this case" };
      }
      const turn = entries.filter((item) => item.runId === runId);
      const same = turn.find((item) => {
        const { sha256: _digest, proposalId: _id, ...content } = item;
        return JSON.stringify(content) === JSON.stringify(base);
      });
      if (same) return { proposalId: proposalIdOf(same), sha256: same.sha256 };
      if (turn.length >= MAX_PROPOSALS_PER_TURN) return { error: `At most ${MAX_PROPOSALS_PER_TURN} production proposals per turn` };
      if (turn.some((item) => item.output.toLowerCase() === brief.output.toLowerCase())) {
        return { error: "Another proposal in this turn already uses this output name" };
      }
      if (brief.previousProposal && (!priorDraft || !entries.some((item) => proposalIdOf(item) === brief.previousProposal && readyProposal(state, item)))) {
        return { error: "Select an earlier production proposal in this case" };
      }
      if (base.files.some((file) => !state.files.some((current) =>
        current.name === file.name && current.sha256 === file.sha256 && current.role === file.role))) {
        return { error: "Selected case sources changed" };
      }
      // PF-09: a product conversation's proposal declares its required-content contract explicitly and validly (basis-specific fields,
      // sources among the files the Writer receives). Studio proposals keep the earlier optional contract.
      if (state.tenant) {
        const issues = contractIssues(brief.requiredContent, brief.requiredContentRationale, base.files.map((file) => file.name));
        if (issues.length) return { error: `Declare the required-content contract: ${issues.slice(0, 5).join("; ")}` };
      }
      if (entries.length >= 12) {
        const invalid = entries.findIndex((item) =>
          state.runs.some((run) => run.runId === item.runId && run.settled) && !readyProposal(state, item));
        if (invalid < 0) return { error: "Case usable production proposal limit reached" };
        const [archived] = entries.splice(invalid, 1);
        const run = state.runs.find((entry) => entry.runId === archived!.runId)!;
        run.archivedProduction = { sha256: archived!.sha256, output: archived!.output };
        await txn.put("case", state);
      }
      const proposalId = turn.length ? `${runId}-p${turn.length + 1}` : runId;
      const content = turn.length ? { proposalId, ...base } : base;
      const sha256 = await sha256Hex(new TextEncoder().encode(JSON.stringify(content)));
      entries.push({ ...content, sha256 });
      await txn.put("document-proposals", entries);
      return { proposalId, sha256 };
    });
  }

  /** Called only by the booked drafting tool. The original proposal is immutable. */
  async proposeSkill(runId: string, model: string, input: SkillDraftInput) {
    const content = await draftContent(input);
    if (!content) return { error: "Provide a valid user-prefixed name, description and short Markdown body" };
    return this.ctx.storage.transaction(async (txn) => {
      const state = await txn.get<CaseState>("case");
      const booked = state?.runs.find((run) => run.runId === runId && run.role === "think" && run.task === "clinical-workspace" && !run.settled);
      if (state?.protectedCase !== false || !booked || !state.id.startsWith("case-")) return { error: "No eligible drafting run in this case" };
      const revisions = (await txn.get<SkillRevision[]>(SKILL_REVISIONS_KEY)) ?? [];
      const existing = revisions.find((revision) => revision.runId === runId);
      if (existing && existing.sha256 === content.sha256) return { revisionId: runId, sha256: existing.sha256, status: "pending owner review" };
      if (existing) return { error: "This turn has already proposed a revision" };
      if (revisions.length >= 20) return { error: "This case has reached its Skill proposal limit" };
      const heads = approvedSkills(revisions);
      const previous = heads.get(content.name);
      if (input.revise !== !!previous) return { error: previous ? "Use revise for an approved user Skill" : "No approved user Skill has that name" };
      if (previous?.sha256 === content.sha256) return { error: "The revision has no content changes" };
      if (!previous && heads.size >= 6) return { error: "This case has reached its approved Skill limit" };
      revisions.push({ ...content, runId, model, parent: previous ? { runId: previous.runId, sha256: previous.sha256 } : null,
        createdAt: Date.now(), review: null });
      await txn.put(SKILL_REVISIONS_KEY, revisions);
      return { revisionId: runId, sha256: content.sha256, status: "pending owner review" };
    });
  }

  /** The Studio owner selects an exact digest. The transaction checks for a newer approved parent. */
  async reviewSkill(runId: string, sha256: string, decision: "approved" | "rejected") {
    return this.ctx.storage.transaction(async (txn) => {
      const state = await txn.get<CaseState>("case");
      if (state?.protectedCase !== false) return { error: "Skill review is unavailable for this case" };
      const revisions = (await txn.get<SkillRevision[]>(SKILL_REVISIONS_KEY)) ?? [];
      const draft = revisions.find((revision) => revision.runId === runId && revision.sha256 === sha256);
      if (!draft) return { error: "No matching Skill revision" };
      if (draft.review) return draft.review.decision === decision ? { ok: true } : { error: "This revision has already been reviewed" };
      const run = state.runs.find((entry) => entry.runId === runId);
      if (!run?.settled || state.runs.some((entry) => entry.task === "clinical-workspace" && !entry.settled)) return { error: "Wait for the current Think turn to settle" };
      if (decision === "approved") {
        if (run.outcome !== "answered" || run.unreconciled || run.uncertain) return { error: "Only a settled, answered drafting turn can be approved" };
        const heads = approvedSkills(revisions);
        const head = heads.get(draft.name);
        if (head?.runId !== (draft.parent?.runId ?? undefined)) return { error: "The approved Skill has changed since this proposal" };
        if (!head && heads.size >= 6) return { error: "This case has reached its approved Skill limit" };
      }
      draft.review = { decision, at: Date.now(), by: "studio-owner" };
      await txn.put(SKILL_REVISIONS_KEY, revisions);
      return { ok: true };
    });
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

  /**
   * Product cases only: register a reference to an existing registry version (bytes stay where they are, under the organization's prefix).
   * Append-only (ADR-70): Mira can connect further versions during the conversation; an entry is never replaced or removed, so every
   * earlier turn, proposal and run keeps the exact version it pinned. Registering the identical entry again is a no-op (a retried open).
   */
  async addProductFile(f: Pick<CaseFile, "name" | "key" | "size" | "sha256" | "role" | "knowledge" | "versionId" | "origin">): Promise<{ ok: true } | { ok: false; reason: string }> {
    const c = await this.#load();
    if (!c.tenant) return { ok: false, reason: "not a product case" };
    if (!f.key.startsWith(c.tenant.inputPrefix)) return { ok: false, reason: "outside the organization's document prefix" };
    const same = c.files.find((x) => x.name.toLowerCase() === f.name.toLowerCase());
    if (same) return same.key === f.key && same.sha256 === f.sha256 ? { ok: true } : { ok: false, reason: "duplicate_name" };
    c.files.push({ ...f, ackId: "product", at: Date.now() });
    await this.#save(c);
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
