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
import { CONTACT_METHODS, ContactLogContent, referencesOf, type RecordEvidence } from "../product/communication-record";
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

export const RECORD_TOOLS = ["citeText", "proposeContactLog", "findRecords"] as const;

export const RECORD_CONTEXT = "\nCommunication records: to log a call, meeting, email, message or visit contact, open the note and cite each passage you rely on with citeText (quote it exactly; it returns an ev- reference). Save the record with proposeContactLog. Keep the item types distinct: reported (what someone said; name who), verified (only when checked against a named record you cited), interpretation (a reading, yours or the author's), decision (agreed by the parties), unresolved, action. An open question or problem is an unresolved item even when someone will follow it up: keep the unresolved item and add the follow-up as a separate action whose followsUp is that item's index. Every action says whether the source assigns it (assigned: owner and due exactly as stated, null when the source does not state them) or you suggest it (proposed: no owner, no due date). Never invent an owner or a deadline. List in sites only the sites the contact is materially about; put sites mentioned in passing or of uncertain relevance in mentionedSites. Never present a reported statement as verified. Leave dates, participants and method null or unknown when the source does not state them, and flag possible safety, deviation, consent or privacy matters for review. A proposal is not a record until the CRA approves it. Approved Contact Logs are shared project knowledge: use findRecords for earlier communications, commitments and open items at a site. They are CRA-approved accounts of what was communicated, not proof of the facts.";

export function recordTools(d: RecordToolDeps): ToolSet {
  const store = () => d.env.MiraOrganization.getByName(d.tenant.orgId);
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
        const reading = readLines(text, located.lines);
        if ("error" in reading) return { error: "unreadable", detail: reading.error };
        const sourceRef = { name: file.name, sha256: file.sha256, versionId: file.versionId };
        const textSha = await d.digest(reading.text);
        // The allowance check, the row and the reference are taken in one synchronous step after the last await but the digest.
        if (!d.admitted(options.abortSignal)) throw new Error("citation is not admitted");
        const n = d.sql.exec<{ n: number }>("SELECT COUNT(*) n FROM think_reader WHERE run_id = ?", d.runId).one().n;
        if (n >= d.maxReads) return { error: "read_limit", detail: "This turn's read allowance is used up. Continue in a new message." };
        const now = Date.now();
        d.sql.exec("INSERT INTO think_reader (run_id, ordinal, source, started_at, finished_at, processing_ms) VALUES (?,?,?,?,?,0)", d.runId, n + 1, path, now, now);
        const reference = await recordEvidence(d.sql, { runId: d.runId, ordinal: n + 1, origin: "turn", source: sourceRef, selection: { source: path, lines: located.lines } as EvidenceSelection,
          reading, admitted: () => d.admitted(options.abortSignal), digest: async () => textSha, reader: TEXT_READER_ID });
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
        for (const reference of referencesOf(content)) {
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
            (personal.length ? " It cites a source only this user can open (a task upload): say so, because other members would not be able to open that evidence." : "") };
      }
    }),
    findRecords: tool({
      description: "Search the project's APPROVED communication records (Contact Logs from any conversation in this project that the user may read). Filter by sites (site numbers or institution names), contact-date range (YYYY-MM-DD), methods and words (a topic, a person, a commitment). Returns at most 10 records, newest contact first: dates, method, participants, reported statements, decisions, unresolved items and follow-up actions, with their cited sources. Narrow the filters rather than paging through everything.",
      inputSchema: z.strictObject({ query: z.string().max(200).optional(), sites: z.array(z.string().max(120)).max(20).optional(),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        methods: z.array(z.enum(CONTACT_METHODS)).max(8).optional() }),
      execute: async (input, options) => {
        if (!d.admitted(options.abortSignal)) throw new Error("record search is not admitted");
        const r = await store().agentRecords(d.tenant.userId, d.tenant.conversationId, { ...input, limit: 10 }).catch(() => null);
        if (!r || !r.ok || !("records" in r)) return { error: "records_unavailable", detail: "The records could not be searched." };
        return { records: r.records.map((x) => ({ recordId: x.id, approvedAt: x.decidedAt ? new Date(x.decidedAt).toISOString().slice(0, 10) : null, approvedBy: x.approvedBy,
          concernsSites: x.sites.map((s) => s.label), ...x.content, evidence: x.evidence.map((e) => ({ reference: e.reference, documentName: e.documentName, versionId: e.versionId, location: e.location })) })),
          ...("more" in r ? { more: r.more } : {}),
          note: "CRA-approved accounts of communications. Reported items remain what someone said, not verified facts; contactDate is when it was communicated, occurredDate when the event itself happened. Refer to a record by its contact date and subject. To rely on a source passage, open its versionId and read it; ev- references in records belong to the conversation that cited them and cannot be cited here." };
      }
    })
  };
}

async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
