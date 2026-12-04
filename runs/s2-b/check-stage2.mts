// Offline check of the Stage 2 decisions against the stored findings.json with the server's own pure validators (no network, no state).
// usage: node runs/s2-b/check-stage2.mts
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { validateFindings, resolveDecisions, selectionDocument } from "../../src/studio/findings.ts";
const raw = readFileSync("runs/s2-b/paid-artifacts/findings.json");
const v = validateFindings(JSON.parse(raw.toString("utf8"))) as any;
if (!v.ok) throw new Error("findings invalid: " + v.errors);
const target = "NRV-118_Site07_IP_Reconciliation_Memo_DRAFT.docx";
const decisions = JSON.parse(readFileSync("runs/s2-b/stage2-decisions.json", "utf8"));
const r = resolveDecisions(v.findings, decisions, [target]) as any;
console.log("findingsSha256", createHash("sha256").update(raw).digest("hex"));
if (!r.ok) { console.log("REFUSED", r.status, r.error, r.ids ?? ""); process.exit(1); }
const doc = selectionDocument({ judgeRunId: "judge-efa40daa-36bc-41ad-890e-080c8c80a0d4", findingsSha256: "(bound by server)", mode: "uploaded", base: [{ name: target, sha256: "40f029605aeff482db3ac5618224802143a5f84606660dc3551ac46b7c6657dd" }] }, r.value);
for (const c of doc.approvedChanges) console.log(c.id, "scope", c.scope, "approved", JSON.stringify(c.approvedLocations.map((l: any) => [l.index, l.location])), "NOT approved", JSON.stringify(c.notApprovedLocations), "instruction chars", c.instruction?.length);
console.log("accepted w/o modification", JSON.stringify(doc.acceptedWithoutModification.map((x: any) => x.id)), "rejected", JSON.stringify(doc.rejectedFindingIds), "deferred", JSON.stringify(doc.deferredFindingIds), "undecided", JSON.stringify(doc.undecidedFindingIds));
for (const a of doc.acceptedWithoutModification) console.log("accepted w/o modification detail", JSON.stringify(a).slice(0, 300));
console.log("instruction byte-exact:", doc.approvedChanges[0]?.instruction === decisions[0].instruction, JSON.stringify(doc.approvedChanges[0]?.instruction));
console.log("approved location count:", doc.approvedChanges.reduce((n: number, c: any) => n + c.approvedLocations.length, 0));
