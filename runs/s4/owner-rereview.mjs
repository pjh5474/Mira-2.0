// OWNER-RUN ONLY. Issues the supported Studio request for the re-review of a revision run with a frozen scope:
//   POST /api/studio/cases/<case>/judge  { runId, reviewMode, scope }  using the Studio token, with the normal paid confirmation.
// Step 1 (no --confirm-paid): asks the server for its paid confirmation and prints it; nothing starts.
// Step 2 (--confirm-paid): sends the identical body with confirmPaid: true; the server reserves and starts the run.
//   node runs/s4/owner-rereview.mjs --case <caseId> --run <revision runId> --mode closure|independent --scope-file <frozen scope> [--confirm-paid]
// Every request body and response is written to runs/s4/owner-requests/. The developer session does not run this file.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev";
const argv = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
const C = argv("--case"), R = argv("--run"), mode = argv("--mode"), file = argv("--scope-file"), confirm = process.argv.includes("--confirm-paid");
if (!C || !R || !["closure", "independent"].includes(mode) || !file) { console.error("usage: --case <id> --run <revision runId> --mode closure|independent --scope-file <path> [--confirm-paid]"); process.exit(2); }
const raw = readFileSync(file), scope = raw.toString("utf8");
const body = { runId: R, reviewMode: mode, scope, ...(confirm ? { confirmPaid: true } : {}) };
const token = readFileSync("runs/.studio-token", "utf8").trim();
const res = await fetch(`${B}/api/studio/cases/${C}/judge`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
const data = await res.json().catch(() => null);
mkdirSync("runs/s4/owner-requests", { recursive: true });
const at = new Date().toISOString().replace(/[:.]/g, "-");
writeFileSync(`runs/s4/owner-requests/${at}-${mode}-${confirm ? "confirm" : "ask"}.json`, JSON.stringify({ at, case: C, scopeFile: file, scopeFileSha256: createHash("sha256").update(raw).digest("hex"), request: body, status: res.status, response: data }, null, 1));
console.log(`scope file ${file} (${raw.length} bytes, SHA-256 ${createHash("sha256").update(raw).digest("hex").slice(0, 12)}…)`);
if (res.status === 409 && data?.needsConfirmation) {
  console.log(`\nPAID CONFIRMATION REQUIRED (nothing started)\n  model: ${data.model}\n  per-run limit: $${data.perRunLimitUsd?.toFixed(2)}\n  case remaining: $${data.remainingUsd?.toFixed(2)}\n  review mode: ${mode}\nTo start this paid re-review, run the same command again with --confirm-paid.`);
} else if (res.ok) {
  console.log(`\nSTARTED: ${res.status} ${JSON.stringify(data).slice(0, 300)}`);
} else {
  console.log(`\nREFUSED: ${res.status} ${JSON.stringify(data)}`);
}
