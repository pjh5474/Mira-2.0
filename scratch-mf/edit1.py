import os
os.chdir(r"C:\Users\user\Documents\nomadcoders\Mira")
def load(p): return open(p,encoding="utf8",newline="").read().replace("\r\n","\n")
def save(p,t): open(p,"w",encoding="utf8",newline="").write(t)
def rep(t,a,b):
    assert t.count(a)==1,(t.count(a),a[:70])
    return t.replace(a,b)
p="src/utilities/service.ts"; t=load(p)
t=rep(t,'import { DOCUMENT_TIMELINE, UTILITIES, parseQueries, unavailableReason, type UtilityContract } from "./contracts";','import { DOCUMENT_TIMELINE, UTILITIES, unavailableReason, type UtilityContract } from "./contracts";\nimport { normalizeRequest, type NormalizedRequest } from "./request";')
t=rep(t,'  | { ok: true; runId: string; record: UtilityRecord }','  | { ok: true; runId: string; record: UtilityRecord; accountingPending?: boolean }')
t=rep(t,'''  const files = a.files.map((n) => a.caseState.files.find((f) => f.name === n));
  if (files.length < contract.inputs.min || files.length > contract.inputs.max || files.some((f) => !f)) return { ok: false, status: 400, error: `choose ${contract.inputs.min}-${contract.inputs.max} uploaded files of this case` };
''','''  // ONE validation for every entry (Studio form/API and the Think action): closed arguments, a lookup is never downgraded to an inventory.
  const norm = normalizeRequest({ utilityId: a.utilityId, files: a.files, queries: a.params.queries }, a.caseState.files);
  if (!norm.ok) return { ok: false, status: 400, error: "invalid_request", reason: norm.errors.join("; ") };
''')
old_start=t.index("  const startedAt = Date.now();\n  try {\n    const record = await execute(")
old_end=t.index("async function execute(")
new_block='''  const startedAt = Date.now();
  let record: UtilityRecord;
  try {
    record = await execute(a, norm.request, contract, runId, runtime, startedAt);
  } catch (e) {
    // The executor failed before any model could have run (echo/deterministic only in this increment): record why.
    record = { runId, caseId: a.caseState.id, utilityId: contract.id, role: "utility", simulated: runtime === "echo", status: "failed", outcome: "failed", error: (e as Error).message.slice(0, 300), startedAt, finishedAt: Date.now(), inputFiles: a.files, queryErrors: [], summary: { documents: 0, rows: 0, conflicts: 0, missing: 0, other: 0 }, lookups: [], unresolved: [], artifacts: [], costUsd: 0, executors: [] };
    await a.env.MIRA_FILES.put(utilityKey(a.caseState.id, runId, "record.json"), JSON.stringify(record)).catch(() => undefined);
  }
  // Accounting is separate from publication: a settlement error never rewrites a successfully published record (it is reported as pending).
  const settled = await ledger.settle(runId, { costUsd: record.costUsd, started: false, outcome: record.outcome === "succeeded" ? "collected" : "failed" }).then(() => true, () => false);
  return { ok: true, runId, record, ...(settled ? {} : { accountingPending: true }) };
}

'''
# preserve the original failed-record literal: re-read it from the old block to avoid typos
old=t[old_start:old_end]
import re
m=re.search(r"const record: UtilityRecord = (\{ runId, caseId.*?\});\n", old, re.S)
assert m
lit=m.group(1)
new_block=new_block.replace(re.search(r"record = (\{ runId, caseId.*?\});\n    await", new_block, re.S).group(1), lit)
t=t[:old_start]+new_block+t[old_end:]
t=rep(t,'async function execute(a: StartArgs, contract: UtilityContract, runId: string, runtime: "echo" | "claude", startedAt: number): Promise<UtilityRecord> {','async function execute(a: StartArgs, req: NormalizedRequest, contract: UtilityContract, runId: string, runtime: "echo" | "claude", startedAt: number): Promise<UtilityRecord> {')
t=rep(t,'  const { queries, errors: queryErrors } = parseQueries(a.params.queries);\n','  const queries = req.queries, queryErrors: string[] = []; // malformed queries are refused before this point\n')
save(p,t)
print("ok")
