// Product Think tools for communication sources and Operational Records (Slice 3, first kind: Contact Log). Factories with explicit
// dependencies (agent modularity assessment): the agent keeps the read allowance, the admission predicate and the evidence table; this
// module declares the tools.
//
// - citeText: the text counterpart of readDocument. It cites a passage of a connected text source (a note now; an email or transcript later)
//   by quoting it; the passage is located in the registered, digest-checked bytes and recorded as an ordinary evidence reference (ev-NNNN)
//   on a think_reader row, with selection { lines } and reader TEXT_READER_ID. Nothing here is specific to contact logs.
// - proposeContactLog: saves a PROPOSED record in the organization store. Only the CRA's explicit approval makes it shared knowledge.
// - findRecords: approved records of the project that the user may read, from any conversation (owner decision 2026-12-11).
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { evidenceRecord, recordEvidence, type EvidenceSelection } from "./evidence-reference";
import { locateQuote, readLines, sourceText, TEXT_READER_ID, TEXT_SOURCE } from "../runtime/text-lines";
import { TRANSCRIPT_NAME, TRANSCRIPT_READER_ID, transcriptLocation, transcriptSpan } from "../runtime/transcript";
import { CONTACT_METHODS, ContactLogContent, type RecordEvidence } from "../product/communication-record";
import { mapRefs, ProposeAction, ProposeDecision, ProposeIssue, ProposeMilestone, RECORD_KINDS, recordRefs } from "../product/operational-records";
import type { CaseFile } from "../studio/ledger-core";

type Sql = Pick<SqlStorage, "exec">;
export type RecordToolDeps = {
  env: Env;
  sql: Sql;
  runId: string;
  tenant: { orgId: string; projectId: string; userId: string; conversationId: string };
  /** The booked catalog, LIVE (openDocument appends to both during the turn): entry i describes files[i] (alias source-NN.txt for text). */
  files: CaseFile[];
  sources: readonly { alias: string | null }[];
  maxReads: number;
  admitted: (signal?: AbortSignal) => boolean;
  digest: (text: string) => Promise<string>;
  /** Registers a cited excerpt with the turn (proposal evidence scope). */
  onCited?: (reference: string, cited: { source: { name: string; sha256: string }; location: string; text: string; limitations: string }) => void;
};

export const RECORD_TOOLS = ["citeText", "proposeContactLog", "findRecords", "proposeIssue", "proposeAction", "proposeDecision", "proposeMilestone", "describeRecording", "findNotes", "findProjectQa"] as const;

export const RECORD_CONTEXT = "\nInformation authority: governing documents (protocol, SOP, monitoring plan, PMP, IRB rules) come first; published project Q&A (findProjectQa) and approved decisions are confirmed knowledge that must still apply today; Contact Logs, issues, actions and milestones (findRecords) are operational records; notes (findNotes) are informal; personal notes only when the user asks about their own. Retrieve what the request needs, not everything; relevance is not authority; show conflicts instead of resolving them.\nCommunication records: a call or meeting recording is used through its transcript (a .transcript.txt source: one segment per line, [start-end] speaker label: text). Cite it with citeText like a note; the citation carries the time span. Speaker labels (화자 1, 화자 2) are automatic separation, not identities: name a speaker only when the transcript itself or another source establishes who it is, otherwise refer to the label; a transcript may contain recognition errors, so flag doubtful terms, numbers and negations for the CRA to check against the recording. To log a call, meeting, email, message or visit contact, open the note and cite each passage you rely on with citeText (quote it exactly; it returns an ev- reference). Save the record with proposeContactLog. Short routine contacts (an IRB document received, a payment or contract follow-up, a visit date confirmed) are records too: one or two cited items are enough; do not invent findings to fill item types. Give its operational categories, the direction when the source shows it, and the responsible CRA only as stated. Never put ev- references in a subject or title. Keep the item types distinct: reported (what someone said; name who), verified (only when checked against a named record you cited), interpretation (a reading, yours or the author's), decision (agreed by the parties), unresolved, action. An open question or problem is an unresolved item even when someone will follow it up: keep the unresolved item and add the follow-up as a separate action whose followsUp is that item's index. Every action says whether the source assigns it (assigned: owner and due exactly as stated, null when the source does not state them) or you suggest it (proposed: no owner, no due date). Never invent an owner or a deadline. Use the project and site facts you are given (site numbers, names, members) instead of reading documents to look them up. Never cite a document of another site only to identify or confirm a site (the evidence a record cites decides who may read it); use the site names as the source and the project state them. List in sites only the sites the contact is materially about; put sites mentioned in passing or of uncertain relevance in mentionedSites. Never present a reported statement as verified. Leave dates, participants and method null or unknown when the source does not state them, and flag possible safety, deviation, consent or privacy matters for review. A proposal is not a record until the CRA approves it. Approved Contact Logs are shared project knowledge: use findRecords for earlier communications, commitments and open items at a site. They are CRA-approved accounts of what was communicated, not proof of the facts. Issues, actions and decisions: propose them with proposeIssue, proposeAction and proposeDecision when a communication or document raises a problem to track, a task someone must do, or a decision the parties made. First search with findRecords (kinds issue, action, decision; open) for an existing record about the same matter: if one exists, propose an UPDATE (updates: its recordId, the whole new content, change: what changed) instead of a new record. Rest every fact on evidence: an ev- reference you cited in this conversation, or rec-<id>:ev-NNNN copied from an approved record found with findRecords (no need to reopen the note). Closing a record (an action done or cancelled, an issue resolved or closed) needs stateEvidence that shows it. A promise, plan or agreement to do something never closes a record (it stays open, with the stated due). A completion that someone only reports in a contact may close a record only as reported: say in a reported fact who reported it, and do not present it as verified. An action is assigned only when a source states who took it on; otherwise it is proposed, with no owner and no due date. Never invent owners or deadlines. A decision is what the parties decided, never your own recommendation. Link actions and decisions to their issue (issue: recordId). When an issue, action or decision follows up a Contact Log item (an action, unresolved or decision item), say so with tracks: [{record: the Contact Log's recordId, item: the item's 0-based index}] (also for a Contact Log you proposed earlier in this conversation); only links you are sure of, never merely because both cite the same note. The Contact Log itself stays as approved; its items are never closed or rewritten. dueDate (YYYY-MM-DD) only when the source states a calendar date; keep a vague or relative deadline in due alone. Owners are exactly as stated (owner text); the CRA links owners to project members, never you. Milestones (proposeMilestone): planned dates only as a plan or schedule states them; when a source changes the plan, propose an update with revisedPlannedDate (the original plannedDate stays); an actual date only as a source states it. An unresolved question inside a Contact Log stays there; an issue tracks a problem that needs follow-up across contacts. In your reply, refer to approved records by their date and title: rec-<id>:ev-NNNN references belong in record proposals only, and never shorten them to ev-NNNN (a bare ev- in a reply means a citation you made in this conversation).";

export function recordTools(d: RecordToolDeps): ToolSet {
  const store = () => d.env.MiraOrganization.getByName(d.tenant.orgId);
  // Issues, actions and decisions: one implementation, three schemas. Bare ev- references are this conversation's citations (resolved
  // here); rec-<id>:ev-NNNN references are borrowed from approved records and resolved by the store under the user's authorization.
  const operational = (kind: "issue" | "action" | "decision" | "milestone", schema: typeof ProposeIssue | typeof ProposeAction | typeof ProposeDecision | typeof ProposeMilestone, description: string) => tool({
    description,
    inputSchema: schema as typeof ProposeIssue,
    execute: async (input, options) => {
      if (!d.admitted(options.abortSignal)) throw new Error("record proposal is not admitted");
      const { updates, change, ...content } = input as typeof input & { updates?: string | null; change?: string | null };
      const evidence: RecordEvidence[] = [];
      for (const reference of recordRefs(kind, content as never).filter((x) => !x.includes(":"))) {
        const r = evidenceRecord(d.sql, reference);
        if (!r) return { error: "evidence_reference_unknown", detail: `Not saved. ${reference} is not an evidence reference of this conversation (borrowed ones are written rec-<id>:ev-NNNN).` };
        if (!r.versionId) return { error: "evidence_not_registered", detail: `Not saved. ${reference} does not cite a registered document version.` };
        evidence.push({ reference, versionId: r.versionId, sha256: r.sha256, documentName: r.documentName, location: r.location, selection: r.selection as Record<string, unknown>,
          textSha256: r.textSha256, reader: r.reader });
      }
      const saved = await store().proposeRecord(d.tenant.userId, d.tenant.conversationId, { kind, content, evidence, runId: d.runId, updates: updates ?? null, change: change ?? null })
        .catch(() => ({ ok: false as const, error: "the record could not be saved" }));
      if (!saved.ok || !("recordId" in saved)) return { error: "not_saved", detail: "error" in saved ? saved.error : "the record could not be saved" };
      return { recordId: saved.recordId, status: "proposed", ...(updates ? { updates } : {}), sources: saved.sources.map((s) => ({ name: s.name, visibility: s.visibility, site: s.site })),
        ...(saved.similar.length ? { similarExisting: saved.similar } : {}),
        ...(saved.dateIssues.length ? { dateIssues: saved.dateIssues, asOf: saved.asOf } : {}),
        note: (updates ? "Update proposed. The CRA approves it as the record's next revision." : "Proposed. The CRA approves, edits or rejects it in this conversation.") +
          (saved.similar.length ? " Approved open records with similar titles exist (similarExisting): if one is the same matter, tell the user and propose an update of it instead." : "") +
          (saved.dateIssues.length ? ` Actual dates later than the as-of date ${saved.asOf} (dateIssues): the CRA cannot approve this until they are corrected; tell the user.` : "") };
    }
  });
  return {
    citeText: tool({
      description: "Cite a passage of a connected text source (a .txt or .md note, message or transcript you opened; path from openDocument such as source-03.txt). Give the exact passage as quote (a sentence or a few lines). Returns the evidence reference (ev-NNNN), its line location and the cited lines. Use it for every statement you put into a record.",
      inputSchema: z.strictObject({ path: z.string().regex(/^source-\d{2}\.txt$/), quote: z.string().min(8).max(2000) }),
      execute: async ({ path, quote }, options) => {
        if (!d.admitted(options.abortSignal)) throw new Error("citation is not admitted");
        const index = d.sources.findIndex((s) => s.alias === path);
        const file = index >= 0 ? d.files[index] : undefined;
        if (!file || !TEXT_SOURCE.test(file.name)) return { error: "unknown_source", detail: `${path} is not a text source of this conversation (see sources.txt).` };
        if (!file.versionId) return { error: "not_registered", detail: "Only registered document versions can be cited." };
        const auth = await store().agentAccess(d.tenant.userId, d.tenant.conversationId, { purpose: "think.stage", sources: [{ key: file.key, sha256: file.sha256 }], audit: true })
          .catch(() => ({ ok: false as const, reason: "product authorization could not be established" }));
        if (!auth.ok) return { error: "refused", detail: `Product authorization refused: ${auth.reason}` };
        const object = await d.env.MIRA_FILES.get(file.key);
        const bytes = object && object.size === file.size ? new Uint8Array(await object.arrayBuffer()) : null;
        if (!bytes || await sha256(bytes) !== file.sha256) return { error: "unavailable", detail: "The registered source is unavailable or failed its integrity check." };
        const text = sourceText(bytes);
        if (text === null) return { error: "unreadable", detail: "The source is not readable UTF-8 text." };
        const located = locateQuote(text, quote);
        if ("error" in located) return { error: located.error, detail: { not_found: "The quote is not in the source: copy the passage exactly as it appears.",
          ambiguous: "The quote appears more than once: quote a longer passage.", too_long: "Quote at most 40 lines.", too_short: "Quote at least a short sentence." }[located.error] };
        const lineReading = readLines(text, located.lines);
        if ("error" in lineReading) return { error: "unreadable", detail: lineReading.error };
        // A transcript line range is also located in the recording: its time span, the speaker labels (hints) and the audio version.
        const transcript = TRANSCRIPT_NAME.test(file.name) ? await store().transcriptOf(d.tenant.userId, file.versionId).catch(() => null) : null;
        const span = transcript?.ok ? transcriptSpan(text, located.lines) : null;
        const audio = transcript?.ok && span ? { versionId: String((transcript as unknown as { transcript: { audio: { versionId: string } } }).transcript.audio.versionId), start: span.start, end: span.end } : null;
        const reading = audio ? { ...lineReading, location: transcriptLocation(text, located.lines, lineReading.location),
          limitations: "A machine transcript of a recording, possibly corrected by a CRA. It records what was said as transcribed; speaker labels are automatic separation, not identities; it does not by itself verify the facts." } : lineReading;
        const sourceRef = { name: file.name, sha256: file.sha256, versionId: file.versionId };
        const textSha = await d.digest(reading.text);
        // The allowance check, the row and the reference are taken in one synchronous step after the last await but the digest.
        if (!d.admitted(options.abortSignal)) throw new Error("citation is not admitted");
        const n = d.sql.exec<{ n: number }>("SELECT COUNT(*) n FROM think_reader WHERE run_id = ?", d.runId).one().n;
        if (n >= d.maxReads) return { error: "read_limit", detail: "This turn's read allowance is used up. Continue in a new message." };
        const now = Date.now();
        d.sql.exec("INSERT INTO think_reader (run_id, ordinal, source, started_at, finished_at, processing_ms) VALUES (?,?,?,?,?,0)", d.runId, n + 1, path, now, now);
        const reference = await recordEvidence(d.sql, { runId: d.runId, ordinal: n + 1, origin: "turn", source: sourceRef,
          selection: { source: path, lines: located.lines, ...(audio ? { audio } : {}) } as EvidenceSelection,
          reading, admitted: () => d.admitted(options.abortSignal), digest: async () => textSha, reader: audio ? TRANSCRIPT_READER_ID : TEXT_READER_ID });
        if (!reference) throw new Error("citation is not admitted");
        await store().recordAgentUse(d.tenant.userId, d.tenant.conversationId, { purpose: "think.cite", kind: "read", sources: [{ key: file.key, sha256: file.sha256 }] });
        d.onCited?.(reference, { source: sourceRef, location: reading.location, text: reading.text, limitations: reading.limitations });
        return { evidenceReference: reference, name: file.name, versionId: file.versionId, location: reading.location, text: reading.text, limitations: reading.limitations };
      }
    }),
    proposeContactLog: tool({
      description: "Propose one Contact Log record for the CRA to review: one contact (call, email, meeting, visit or message). Every item except an interpretation cites ev- references from citeText or readDocument in this conversation. The CRA approves, edits or rejects it; until then it is only a proposal.",
      inputSchema: ContactLogContent,
      execute: async (content, options) => {
        if (!d.admitted(options.abortSignal)) throw new Error("record proposal is not admitted");
        const evidence: RecordEvidence[] = [];
        for (const reference of recordRefs("contact_log", content)) {
          const r = evidenceRecord(d.sql, reference);
          if (!r) return { error: "evidence_reference_unknown", detail: `Not saved. ${reference} is not an evidence reference of this conversation.` };
          if (!r.versionId) return { error: "evidence_not_registered", detail: `Not saved. ${reference} does not cite a registered document version.` };
          evidence.push({ reference, versionId: r.versionId, sha256: r.sha256, documentName: r.documentName, location: r.location, selection: r.selection as Record<string, unknown>,
            textSha256: r.textSha256, reader: r.reader });
        }
        const saved = await store().proposeRecord(d.tenant.userId, d.tenant.conversationId, { kind: "contact_log", content, evidence, runId: d.runId })
          .catch(() => ({ ok: false as const, error: "the record could not be saved" }));
        if (!saved.ok || !("recordId" in saved)) return { error: "not_saved", detail: "error" in saved ? saved.error : "the record could not be saved" };
        const personal = saved.sources.filter((s) => s.visibility === "personal");
        return { recordId: saved.recordId, status: "proposed", sources: saved.sources.map((s) => ({ name: s.name, visibility: s.visibility, site: s.site })),
          note: "Proposed. The CRA reviews it in this conversation and approves, edits or rejects it. Tell the user what to check." +
            (personal.length ? " It cites a source only this user can open (a task upload): say so, because other members would not be able to open that evidence." : "") +
            (saved.dateIssues.length ? ` Actual dates later than the as-of date ${saved.asOf} (${saved.dateIssues.join(", ")}): the CRA cannot approve it until they are corrected; tell the user.` : ""),
          ...(saved.dateIssues.length ? { dateIssues: saved.dateIssues, asOf: saved.asOf } : {}) };
      }
    }),
    proposeIssue: operational("issue", ProposeIssue, "Propose an ISSUE for the CRA to approve: a problem to track across contacts (a possible deviation, safety matter, consent problem, data or pharmacy issue). With updates: <recordId>, propose the new revision of an existing issue (state changes such as resolved need stateEvidence)."),
    proposeAction: operational("action", ProposeAction, "Propose an ACTION for the CRA to approve: a task someone must do. assigned only when a source states who took it on (owner and due exactly as stated, else null); proposed when it is your suggestion (no owner, no due date). Link it to its issue. With updates: <recordId>, propose the new revision (done or cancelled need stateEvidence and completedDate as stated)."),
    proposeDecision: operational("decision", ProposeDecision, "Propose a DECISION record for the CRA to approve: what the parties decided, as a source states it (never your own recommendation). Link it to its issue. With updates: <recordId>, propose the new revision (for example superseded)."),
    proposeMilestone: operational("milestone", ProposeMilestone, "Propose a MILESTONE for the CRA to approve: a study-level (level study: contract, kick-off, protocol, EDC set-up, first IRB approval, first patient in, periodic reports, last patient out, database lock, close-out) or site-level (level site: contract, IRB approval, SIV, a monitoring visit MV, close-out visit COV, first subject enrolled) milestone, with plannedDate as the plan states it. Cite the plan, schedule, note or record that states each date. With updates: <recordId>, record a changed plan in revisedPlannedDate (plus revisionReason; the original plannedDate is never changed) or the actualDate when it happened (state done, with stateEvidence)."),
    describeRecording: tool({
      description: "Describe the call or meeting RECORDING whose transcript this conversation uses, once: a short display title (about 20 characters; the matter and the site, never subject numbers or personal names; ignored when the user already titled it) and the sites it concerns: sites = sites the communication is materially about, mentionedSites = sites only mentioned or of uncertain relevance (leave both empty when unclear). These are suggestions the CRA confirms; they grant no access.",
      inputSchema: z.strictObject({ title: z.string().max(80).nullable(), sites: z.array(z.string().max(120)).max(20), mentionedSites: z.array(z.string().max(120)).max(20) }),
      execute: async (x, options) => {
        if (!d.admitted(options.abortSignal)) throw new Error("recording description is not admitted");
        const r = await store().describeRecording(d.tenant.userId, d.tenant.conversationId, x).catch((e) => ({ ok: false as const, error: String((e as Error).message) }));
        return r.ok ? { saved: true, titleApplied: (r as { titleApplied: boolean }).titleApplied, note: "Saved as suggestions for the CRA. Mention them in your reply." }
          : { error: (r as { error: string }).error };
      }
    }),
    findNotes: tool({
      description: "Search the project's NOTES the user may read: informal Project and Site notes (practical site information, observations, reminders shared with the team). They are informal reference, never governing or confirmed knowledge: a note never overrides a protocol, SOP, plan or approved record, and a conflict must be shown, not resolved. Personal notes are searched only when personal is true, which you set only when the user asks about their own notes or reminders.",
      inputSchema: z.strictObject({ query: z.string().max(200).optional(), sites: z.array(z.string().max(120)).max(10).optional(), personal: z.boolean().optional() }),
      execute: async (x, options) => {
        if (!d.admitted(options.abortSignal)) throw new Error("note search is not admitted");
        const r = await store().agentNotes(d.tenant.userId, d.tenant.conversationId, x).catch(() => null);
        return r?.ok ? { notes: (r as { notes: unknown[] }).notes, note: "Informal notes (author and date shown). Cite them only through a registered document; mention them as notes." } : { error: "notes are unavailable" };
      }
    }),
    findProjectQa: tool({
      description: "Search PUBLISHED project Q&A the user may read: questions with a confirmed answer, who answered (answeredBy, answerKind recorded_answer = recorded by a CRA from another channel), the confirmation (direct = confirmed by the answerer, recorded, reviewed = a person accepted Mira's answer), the stated authority, applicability and the date. Confirmed knowledge, not governing documents: check that an answer still applies (protocol version, later amendments, policy changes) before relying on it, say when it may be outdated, and never let it override the applicable protocol, SOP or plan.",
      inputSchema: z.strictObject({ query: z.string().max(200).optional(), sites: z.array(z.string().max(120)).max(10).optional() }),
      execute: async (x, options) => {
        if (!d.admitted(options.abortSignal)) throw new Error("Q&A search is not admitted");
        const r = await store().agentQa(d.tenant.userId, d.tenant.conversationId, x).catch(() => null);
        return r?.ok ? { qa: (r as { qa: unknown[] }).qa } : { error: "Q&A is unavailable" };
      }
    }),
    findRecords: tool({
      description: "Search the project's APPROVED records that the user may read, from any conversation: Contact Logs (default), issues, actions and decisions (kinds). Filter by sites (site numbers or institution names), date range (YYYY-MM-DD; contact date, issue awareness date, action due date, decision date), methods (contact logs), states, open (not closed), dueBefore (actions) and words. Returns at most 10 records, newest first, with their content, links and citations as rec-<id>:ev-NNNN references you can cite in proposals. Narrow the filters rather than paging through everything.",
      inputSchema: z.strictObject({ query: z.string().max(200).optional(), sites: z.array(z.string().max(120)).max(20).optional(),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        methods: z.array(z.enum(CONTACT_METHODS)).max(8).optional(), kinds: z.array(z.enum(RECORD_KINDS)).max(5).optional(),
        states: z.array(z.string().regex(/^[a-z_]{2,20}$/)).max(8).optional(), open: z.boolean().optional(), dueBefore: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
      execute: async (input, options) => {
        if (!d.admitted(options.abortSignal)) throw new Error("record search is not admitted");
        const r = await store().agentRecords(d.tenant.userId, d.tenant.conversationId, { ...input, limit: 10 }).catch(() => null);
        if (!r || !r.ok || !("records" in r)) return { error: "records_unavailable", detail: "The records could not be searched." };
        // Every reference is returned qualified (rec-<id>:ev-NNNN), so it can be cited from this conversation without colliding with its own ev- references.
        const q = (id: string) => (ref: string) => (ref.includes(":") ? ref : `${id}:${ref}`);
        return { records: r.records.map((x) => ({ recordId: x.id, kind: x.kind, revision: x.revision, approvedAt: x.decidedAt ? new Date(x.decidedAt).toISOString().slice(0, 10) : null, approvedBy: x.approvedBy,
          concernsSites: x.sites.map((s) => s.label), ...qualifyContent(x.kind, x.content, q(x.id)),
          ...(x.kind === "contact_log" ? { items: ((qualifyContent(x.kind, x.content, q(x.id)).items ?? []) as Record<string, unknown>[]).map((it, index) => ({ index, ...it,
            trackedBy: x.links?.items.find((l) => l.item === index)?.records ?? [] })) } : {}),
          ...(x.tracked.length ? { tracks: x.tracked.map((t) => ({ record: t.log.id, item: t.item, title: t.log.title })) } : {}),
          ...(x.links ? { links: { issue: x.links.issue, related: x.links.related, sources: x.links.sources } } : {}),
          evidence: x.evidence.map((e) => ({ reference: q(x.id)(e.reference), documentName: e.documentName, versionId: e.versionId, location: e.location })) })),
          ...("more" in r ? { more: r.more } : {}),
          note: "CRA-approved records. Reported facts remain what someone said, not verified facts; contactDate is when it was communicated, occurredDate when the event itself happened. Refer to a record by its date and subject or title. Cite a record's evidence in your proposals with the rec-<id>:ev-NNNN references shown; to quote a passage yourself, open its versionId and use citeText." };
      }
    })
  };
}

function qualifyContent(kind: string, content: unknown, fn: (ref: string) => string) {
  try { return mapRefs(kind, content as never, fn) as Record<string, unknown>; } catch { return content as Record<string, unknown>; }
}

async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
