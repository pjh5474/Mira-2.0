import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const root = "runs/timeline-demo-02/";
const read = (name) => JSON.parse(readFileSync(root + name, "utf8"));
const save = (name, content, options) => writeFileSync(root + name, content, options);
const node = process.execPath;
const mode = (name, args) => {
  const execution = spawnSync(node, ["scripts/mode.mjs", ...args], { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
  const log = execution.stdout + execution.stderr;
  save(name, log);
  process.stdout.write(log);
  return { status: execution.status, log };
};
const studio = (args) => spawnSync(node, [root + "studio.mjs", ...args], { stdio: "inherit" }).status;
const verified = (log, enabled) => new RegExp(`verified: version=([0-9a-f-]{36}), runtime=echo, paid Claude execution=off, Think=${enabled ? "ON" : "off"}`).exec(log)?.[1];

const provider = read("provider-confirmation.json");
if (!existsSync(root + "case-accounting-before.json") || provider.byokOnly !== true || provider.openAiDefault !== true || provider.payloadLogging !== false || provider.responseCaching !== false || provider.gatewayRetries !== false) {
  throw Error("Required case evidence or owner Gateway attestation is missing");
}
const starting = read("starting-echo.json")[0].body.version;
save("think-enable-attempt.txt", new Date().toISOString(), { flag: "wx" });
let needsRestoration = true;
let runExit = 1;
try {
  const enabled = mode("timeline-enable.log", ["think", "--confirm", "--timeline", "--experiment", "timeline-demo-02", "--cap-usd", "0.10", "--model", "openai/gpt-6-luna", "--byok-alias", "default"]);
  const version = verified(enabled.log, true);
  if (enabled.status !== 0 || !version) {
    if (!/Current Version ID|Uploaded mira-dev|Deployed mira-dev/i.test(enabled.log)) {
      needsRestoration = studio(["starting-echo", starting]) !== 0;
    }
    throw Error("Timeline activation failed. The Studio request was not sent.");
  }
  runExit = studio(["run", version]) ?? 1;
} finally {
  if (needsRestoration) {
    let restored = mode("echo-restore.log", ["echo"]);
    if (restored.status !== 0 || !verified(restored.log, false)) {
      restored = mode("echo-emergency.log", ["shutdown", "--confirm"]);
    }
    const version = verified(restored.log, false);
    if (restored.status !== 0 || !version) throw Error("Echo restoration is unverified");
    mode("echo-status.log", ["status"]);
    if (studio(["restored", version]) !== 0) throw Error("Two additional exact-version echo reads failed");
  }
}
process.exitCode = runExit;
