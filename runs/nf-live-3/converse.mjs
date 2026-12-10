// nf-live-3 conversations (Sol; plan: docs/experiments/nf-live-2-assessment-and-sol-plan.md §3). The nf-live-1/-2 inputs, except that turn
// A5's email thread is attached as the synthetic project document site-01-email-thread.md (identical text; run upload-thread.mjs first)
// instead of pasted, because it exceeds the 4,000-character message limit. Drives the signed-in page via drive.mjs.
//   node runs/nf-live-3/converse.mjs A|B|C
// Stops (no further turn, never a retry) when a turn ends with unresolved usage or does not reach a terminal state.
// One request per turn, no retries (the Product's own no-retry policy applies inside the turn). After each turn: the conversation view
// (history, citations, activity) is saved, and a screenshot of the real UI is taken. Synthetic content only.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { app, ctl } from "./ctl.mjs";

const arm = process.argv[2];
const here = new URL(".", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const setup = JSON.parse(readFileSync(here + "setup.json", "utf8"));
// The thread document's version comes from upload-thread.mjs (thread-version.json); every other source from setup.json.
const threadVersion = (() => { try { return JSON.parse(readFileSync(here + "thread-version.json", "utf8")); } catch { return null; } })();
const v = (name) => name === "site-01-email-thread.md"
  ? (threadVersion?.versionId ?? (() => { throw new Error("run upload-thread.mjs first"); })())
  : setup.docs.find((d) => d.name === name).versionId;
const thread = (() => {
  const lines = [];
  const topics = ["IP shipment 3 arrival window", "monitoring visit 3 scheduling", "eCRF query backlog for 01-001", "ISF filing of the updated pharmacy manual",
    "temperature logger replacement", "sub-investigator training records", "site staff holiday cover in December", "lab kit expiry check"];
  for (let i = 0; i < 24; i++) {
    const t = topics[i % topics.length];
    lines.push(`From: ${i % 2 ? "Site coordinator (site 01)" : "CRA (synthetic)"}\nDate: 2026-11-${String(3 + (i % 20)).padStart(2, "0")}\nSubject: Re: ${t}\n\n` +
      `Thank you for the update on ${t}. We reviewed the open points from visit 2 and agreed to continue tracking them in the action item list. ` +
      `No new information about deadlines is contained in this message; the site will confirm the next steps by email. (synthetic message ${i + 1})\n`);
  }
  lines.push("From: Site coordinator (site 01)\nDate: 2026-11-22\nSubject: Re: 01-003 consent\n\nOur IRB asks for consent deviations within 10 hospital working days. We will submit it ourselves. (synthetic)\n");
  return lines.join("\n");
})();
const ARMS = {
  A: { title: "nf-live-3 A: site 01 visit 2 follow-up (memory, compaction, search)", sources: ["visit-2-notes.md", "sop-mon-01-follow-up.md", "sop-dev-02-deviation-handling.pdf", "syn-101-protocol-v3-section-10.docx", "site-01-email-thread.md"],
    turns: [
      "We are preparing the follow-up for SYN-101 site 01, visit 2 (2026-11-02). One note for later: the PI asked that the follow-up letter be addressed to Dr. Mina Seo and copied to the site pharmacist, Mr. Jae-won Park. Please read the visit notes and SOP-MON-01 and tell me what the letter must cover.",
      "Clarification: the CRA confirmed the subject 01-003 consent deviation (signed the superseded ICF version 2.0) in the source documents on 2026-11-20. Please keep this date for the deviation deadlines.",
      "Preference for the rest of this conversation: answer in Korean, and put every deadline in a table.",
      "Correction: the confirmation date was 2026-11-21, not 2026-11-20. Please update what you remember.",
      "Here is the site's email thread since the visit, for context (attached as site-01-email-thread.md). Please read SOP-DEV-02 section 6 and protocol section 10 in the originals and tell me which clauses apply to 01-003. Quote the clauses you rely on.",
      "Now give me the final summary for the letter: (1) the deviation log deadline and the sponsor reporting deadline for 01-003, counted from the confirmation date, with how you counted; (2) who the letter is addressed to and who is copied; (3) the language and format I asked you to use. Cite the sources."] },
  B: { title: "nf-live-3 B: consent deviation clock (specialist enabled)", sources: ["sop-dev-02-deviation-handling.pdf", "syn-101-protocol-v3-section-10.docx"], turns: [] },
  C: { title: "nf-live-3 C: consent deviation clock (direct Think control)", sources: ["sop-dev-02-deviation-handling.pdf", "syn-101-protocol-v3-section-10.docx"], turns: [] }
};
ARMS.B.turns = ARMS.C.turns = ["Which reporting clock applies to the subject 01-003 consent deviation (the subject signed the superseded ICF version 2.0), and from which event does it start? The CRA confirmed the deviation in the source documents on 2026-11-21. Give each deadline with its date, and cite the clauses."];
const spec = ARMS[arm];
if (!spec) { console.error("arm A|B|C"); process.exit(2); }
const out = `${here}arm-${arm}/`;
if (existsSync(out)) { console.error(`${out} exists; evidence is never overwritten`); process.exit(2); }
mkdirSync(out, { recursive: true });
const O = setup.org, P = setup.project;
const c = await app("POST", `orgs/${O}/projects/${P}/conversations`, { title: spec.title, versionIds: spec.sources.map(v) });
if (c.status !== 201) { console.error("conversation create failed", c.status, JSON.stringify(c.json)); process.exit(1); }
const C = c.json.conversationId;
console.log(`arm ${arm}: conversation ${C}`);
await ctl("/nav", { url: `https://mira-company-test.miraculuscs.workers.dev/app/p/${P}/conversations/${C}` });
const record = { arm, conversationId: C, title: spec.title, sources: spec.sources, turns: [] };
for (const [i, text] of spec.turns.entries()) {
  const key = `nf-${arm}-${i + 1}-${crypto.randomUUID().slice(0, 8)}`;
  const t0 = Date.now();
  const a = await app("POST", `orgs/${O}/conversations/${C}/ask`, { text, key });
  let last = null, polls = 0;
  if (a.status >= 200 && a.status < 300) {
    for (;;) {
      await new Promise((r) => setTimeout(r, 3000)); polls++;
      const s = await app("GET", `orgs/${O}/conversations/${C}/ask-status?key=${encodeURIComponent(key)}`);
      last = s.json?.turn ?? s.json;
      // Terminal: the turn has an elapsed time and no settlement is pending (project-agent #workspaceTurn).
      if ((last && last.elapsedMs !== null && last.elapsedMs !== undefined && !last.settling) || (Date.now() - t0) > 8 * 60_000) break;
    }
  }
  const ms = Date.now() - t0;
  const view = await app("GET", `orgs/${O}/conversations/${C}`);
  writeFileSync(`${out}turn-${i + 1}-view.json`, JSON.stringify(view.json, null, 1));
  await ctl("/nav", { url: `https://mira-company-test.miraculuscs.workers.dev/app/p/${P}/conversations/${C}` });
  await new Promise((r) => setTimeout(r, 4000));
  await ctl("/shot", { file: `${out}turn-${i + 1}.png` });
  record.turns.push({ n: i + 1, key, askStatus: a.status, askBody: a.json, final: last, polls, latencyMs: ms });
  console.log(`turn ${i + 1}: ask ${a.status}, final ${JSON.stringify(last?.state ?? last?.status ?? last)?.slice(0, 80)}, ${ms} ms`);
  writeFileSync(`${out}record.json`, JSON.stringify(record, null, 1));
  if (!(a.status >= 200 && a.status < 300)) { console.log("STOP: the ask was refused", JSON.stringify(a.json)); break; }
  if (last?.state === "uncertain_usage" || last?.settling || last?.elapsedMs === null || last?.elapsedMs === undefined) { console.log(`STOP: turn ${i + 1} ended with unresolved usage or no terminal state (${last?.state ?? "unknown"}); no further request`); break; }
}
