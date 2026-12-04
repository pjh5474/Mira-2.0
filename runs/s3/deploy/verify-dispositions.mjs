// Re-evaluates the two discrepant assertions of the second deployed S3 check against the retained results (no new run).
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const r = JSON.parse(readFileSync("runs/s3/deploy/s3-deployed-check-2.json", "utf8"));
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const digest = { "plv-followup-letter-template.docx": sha("runs/s3/fixture-plover/plv-followup-letter-template.docx"), "plv-action-log-template.docx": sha("runs/s3/fixture-plover/plv-action-log-template.docx") };
const w1 = r.results.find((x) => x.name.startsWith("W1 verification level")).detail;
const inh = r.results.find((x) => x.name.startsWith("F7 the revision inherits")).detail;
const out = {
  source: "runs/s3/deploy/s3-deployed-check-2.json", deployment: r.deployment, case: r.case, originalResult: `${r.passed}/${r.total}`,
  w1: { corrected: "no hard failure and level not 'failed' (limited is truthful: templates without content controls)", pass: w1.failed.length === 0 && w1.level === "limited", observed: w1 },
  inherited: { corrected: "every binding inherited; template digest equals the case file digest, or null for a template-less output", pass: inh.mode === "bound" && inh.bindings.length === 3
    && inh.bindings.every((b) => b.basis === "inherited" && b.templateSha256 === (b.template ? digest[b.template] : null)), observed: inh }
};
writeFileSync("runs/s3/deploy/assertion-dispositions.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify({ original: out.originalResult, w1: out.w1.pass, inherited: out.inherited.pass }));
