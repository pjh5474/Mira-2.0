// Offline check of the Stage 2 decisions against the stored findings.json with the server's own pure validators (no network, no state).
// usage: node runs/s2-a/check-stage2.mts
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { validateFindings, resolveDecisions, selectionDocument } from "../../src/studio/findings.ts";
const raw = readFileSync("runs/s2-a/paid-artifacts/findings.json");
const v = validateFindings(JSON.parse(raw.toString("utf8"))) as any;
if (!v.ok) throw new Error("findings invalid: " + v.errors);
const target = "NRV-118_Site07_RMV4_Followup_Letter_DRAFT.docx";
const decisions = JSON.parse(readFileSync("runs/s2-a/stage2-decisions.json", "utf8"));
const r = resolveDecisions(v.findings, decisions, [target]) as any;
console.log("findingsSha256", createHash("sha256").update(raw).digest("hex"));
if (!r.ok) { console.log("REFUSED", r.status, r.error, r.ids ?? ""); process.exit(1); }
const doc = selectionDocument({ judgeRunId: "judge-c60cbcca-a76e-4ae1-9166-f7aadc10f402", findingsSha256: "(bound by server)", mode: "uploaded", base: [{ name: target, sha256: "f17a067a9b8adbf182df0b026b05bfe31bc7b546114799290cf5d0a38487da35" }] }, r.value);
for (const c of doc.approvedChanges) console.log(c.id, "scope", c.scope, "approved", JSON.stringify(c.approvedLocations.map((l: any) => [l.index, l.location])), "NOT approved", JSON.stringify(c.notApprovedLocations), "instruction chars", c.instruction?.length);
console.log("accepted w/o modification", JSON.stringify(doc.acceptedWithoutModification.map((x: any) => x.id)), "rejected", JSON.stringify(doc.rejectedFindingIds), "deferred", JSON.stringify(doc.deferredFindingIds), "undecided", JSON.stringify(doc.undecidedFindingIds));
