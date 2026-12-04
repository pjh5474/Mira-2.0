import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { modeVars, verifyMode } from '../../scripts/lib/mode-vars.mjs';

const dir = 'runs/docprod-sim-linden-01';
const caseId = 'case-6bab942c-d0ca-4484-9115-ae10be2ac1a7';
const prior = '9e7f9289-0611-47d8-9a7d-1cd4a4fe03e5';
const exactDigest = 'a641f2491850a2c3a32d5710288bb3982cf7a309342ef39a79364a040738aae7';
const file = 'site-visit-follow-up.docx';
const output = 'site-visit-follow-up-revised.docx';
const base = 'https://mira-dev.warwarsn.workers.dev';
const write = (name, data) => fs.writeFileSync(dir + '/' + name + '.json', JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
const local = (name) => JSON.parse(fs.readFileSync(dir + '/' + name + '.json', 'utf8').replace(/^\uFEFF/, ''));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const reject = (condition, error) => { if (!condition) throw new Error(error); };

async function request(role, path, options = {}, binary = false) {
  const token = fs.readFileSync('runs/.' + role + '-token', 'utf8').trim();
  const r = await fetch(base + path, { ...options, redirect: 'error', signal: AbortSignal.timeout(20000), headers: { authorization: 'Bearer ' + token, ...options.headers } });
  return { status: r.status, value: binary ? Buffer.from(await r.arrayBuffer()) : await r.json() };
}
const studioCase = '/api/studio/cases/' + caseId;
const status = async () => {
  const r = await request('studio', '/api/studio/status');
  reject(r.status === 200, 'Studio status unavailable');
  return r.value;
};
const ledger = () => request('admin', '/api/admin/ledger/' + caseId);
const checkLedger = async () => {
  const l = await ledger();
  const rows = l.value.runs;
  reject(l.status === 200 && l.value.id === caseId && rows?.length === 4 &&
    rows.every(r => r.settled && !r.unreconciled && !r.uncertain && Number.isFinite(r.spentUsd)) &&
    rows.filter(r => r.role === 'think').length === 2 &&
    rows.some(r => r.runId === prior && r.outcome === 'collected' && r.spentUsd === 0.133834) &&
    rows.some(r => r.role === 'judge' && r.runId === 'judge-e426c4c7-3286-4c4e-8f9a-e96bf393cd51' && r.spentUsd === 0),
  'Case ledger changed or open accounting remains');
  return l.value;
};
const checkStatus = (s, runtime) => reject(s.runtime === runtime && s.paidExecution === (runtime === 'claude') &&
  s.thinkEnabled === false && s.thinkExperiment === null && s.budget.perRunUsd === 1 && s.budget.perCaseUsd === 2 &&
  (runtime !== 'claude' || s.judgeEnabled === false && s.writerModel === 'claude-sonnet-5-5'), 'Runtime or budget mismatch');

if (process.argv[2] === 'prepare') {
  const s = await status();
  checkStatus(s, 'echo');
  const l = await checkLedger();
  const inventory = local('formatting-hold-container-inventory').instances;
  const terminal = local('formatting-prior-cloudflare-instances');
  const placements = terminal.map((v) => {
    const earlier = inventory.find((instance) => instance.id === v.Id);
    reject(earlier?.state === 'inactive' && v.Name === earlier.name && ['stopped', 'failed'].includes(v.Status?.state), 'Prior placement unresolved');
    const seconds = Math.ceil((Date.parse(v.Status.updated_at) - Date.parse(earlier.created)) / 1000);
    reject(seconds > 0, 'Prior elapsed time unavailable');
    return { instanceId: v.Id, name: v.Name, state: v.Status.state, createdAt: earlier.created, terminalAt: v.Status.updated_at, provisionedSeconds: seconds };
  });
  const rateUsdPerSecond = 0.00006112;
  const priorSeconds = placements.reduce((total, r) => total + r.provisionedSeconds, 0);
  const plannedAdditionalSeconds = 22 * 60;
  const estimateUsd = (priorSeconds + plannedAdditionalSeconds) * rateUsdPerSecond;
  reject(placements.length === 3 && priorSeconds + plannedAdditionalSeconds <= 4400 && estimateUsd < .30, 'Conservative compute allocation does not fit');
  write('formatting-compute-admission', { checkedAt: new Date(), attribution: 'Actual provider charges unknown. Every observed prior placement is charged full provisioned rates from instance creation to terminal timestamp; allowance for fourth is reserved in full before dispatch.', placements, rateUsdPerSecond, priorSeconds, priorEstimateUsd: priorSeconds * rateUsdPerSecond, plannedAdditionalSeconds, estimateUsd, allowanceUsd: 0.30, bufferUsd: .30 - estimateUsd, caseModelCeilingUsd: 2, writerPerRunUsd: 1, caseSpendBeforeUsd: l.runs.reduce((sum, r) => sum + r.spentUsd, 0), controls: { deadlineAfterStagingMinutes: 8, abortIfStillStagingOrUnsettledAfterMinutes: 14, networkAndTerminationBufferMinutes: 8, judgeDisabled: true } });
  const bytes = fs.readFileSync(dir + '/draft-site-visit-follow-up.docx');
  reject(digest(bytes) === exactDigest, 'Preserved source digest changed');
  const artifact = await request('studio', studioCase + '/runs/' + prior + '/artifacts/' + file, {}, true);
  reject(artifact.status === 200 && artifact.value.equals(bytes), 'Authenticated original artifact bytes changed');
  const before = await request('studio', studioCase);
  reject(before.status === 200 && Array.isArray(before.value.files) && !before.value.files.some(f => f.name === file), 'Case input already exists or cannot be checked');
  const ack = await request('studio', studioCase + '/ack', { method: 'POST' });
  reject(ack.status === 200 && typeof ack.value.ackId === 'string', 'Case upload acknowledgment failed');
  const upload = await request('studio', studioCase + '/files?' + new URLSearchParams({ name: file, role: 'reference', ack: ack.value.ackId }), { method: 'PUT', headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }, body: bytes });
  reject(upload.status === 200 || upload.status === 201, 'Case upload failed HTTP ' + upload.status);
  const downloaded = await request('studio', studioCase + '/files?name=' + file, {}, true);
  const after = await request('studio', studioCase);
  const stored = after.value.files?.find(f => f.name === file);
  reject(after.status === 200 && stored?.role === 'reference' && stored.sha256 === exactDigest && stored.size === bytes.length &&
    downloaded.status === 200 && downloaded.value.equals(bytes), 'Registered source digest or role differs');
  write('formatting-source-receipt', { originalWriterRunId: prior, caseId, filename: file, sha256: exactDigest, size: bytes.length, role: stored.role, matchesPreservedAndAuthenticatedArtifact: true });
  console.log(JSON.stringify({ priorSeconds, plannedAdditionalSeconds, estimateUsd, registeredSha256: exactDigest }));
}
if (process.argv[2] === 'live') {
  checkStatus(await status(), 'echo');
  await checkLedger();
  reject(local('formatting-source-receipt').sha256 === exactDigest && local('formatting-compute-admission').estimateUsd < .30, 'Compute or source receipt unavailable');
  const vars = { ...modeVars('live'), MIRA_RUN_DEADLINE_MIN: '8', MIRA_JUDGE_ENABLED: 'false' };
  const args = ['wrangler', 'deploy', '--env', 'dev', '--containers-rollout=none', ...Object.entries(vars).flatMap(([k, v]) => ['--var', k + ':' + v])];
  const r = spawnSync('npx', args, { encoding: 'utf8', shell: true });
  process.stdout.write(r.stdout ?? '');
  process.stderr.write(r.stderr ?? '');
  const version = /Current Version ID:\s*([0-9a-f-]{8,})/i.exec((r.stdout ?? '') + (r.stderr ?? ''))?.[1];
  reject(r.status === 0 && version, 'Live deployment unverified');
  const s = await verifyMode(async () => { const r = await status(); checkStatus(r, 'claude'); return r; }, 'live', { version }, { wait: () => new Promise(resolve => setTimeout(resolve, 8000)) });
  write('formatting-live-status', s);
  console.log('Verified isolated Writer phase ' + version);
}
if (process.argv[2] === 'dispatch') {
  reject(!fs.existsSync(dir + '/formatting-dispatch-attempt.json'), 'A paid dispatch was already attempted');
  const s = await status();
  checkStatus(s, 'claude');
  reject(s.version === local('formatting-live-status').version, 'Live version changed');
  await checkLedger();
  const source = await request('studio', studioCase + '/files?name=' + file, {}, true);
  reject(source.status === 200 && digest(source.value) === exactDigest, 'Approved input bytes changed');
  const instructions = 'Use the sole provided file ' + file + ' as the existing populated draft. It is the byte-identical preserved result of Writer run ' + prior + ', SHA-256 ' + exactDigest + '. Make exactly one formatting change in a copy: bold only the existing disposition text “Open – not verified. Human review required.” Preserve its exact stored wording, punctuation and spaces. Leave the entire evidence summary and every other text value unchanged. Preserve all other formatting, document structure, table properties, headers, footers, page settings, and the blank human review and signature fields. Leave the provided input unchanged. Save the editable result as ' + output + '. Use the installed Document Skills and choose your own editing method. Verify the targeted bold and unchanged text, render or visually check the existing layout where available, and record the editing method, checks and any limitations in notes.md. The requested deliverables are the DOCX and notes.';
  const body = { task: 'custom-document-task', instructions, files: [file] };
  const send = (confirmPaid) => request('studio', studioCase + '/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, confirmPaid }) });
  const offer = await send(false);
  reject(offer.status === 409 && offer.value.needsConfirmation === true && offer.value.role === 'writer' && offer.value.perRunLimitUsd === 1 && offer.value.remainingUsd >= 1 && offer.value.remainingUsd <= 1.8, 'Expected bounded Writer reservation unavailable');
  write('formatting-dispatch-attempt', { at: new Date(), caseId, originalWriterRunId: prior, sha256: exactDigest, offer: offer.value, request: { ...body, confirmPaid: true } });
  const r = await send(true);
  write('formatting-dispatch-response', r);
  reject(r.status === 202 && /^[0-9a-f-]{36}$/.test(r.value.runId), 'Paid dispatch response requires reconciliation without retry');
  console.log('One Writer run accepted: ' + r.value.runId);
}
if (process.argv[2] === 'watch') {
  const attempt = local('formatting-dispatch-attempt');
  const cutoffAt = Date.parse(attempt.at) + 14 * 60 * 1000;
  const runId = local('formatting-dispatch-response').value.runId;
  const started = '/runs/' + runId;
  while (true) {
    const observed = await Promise.all([ledger(), request('admin', '/api/tasks/' + runId)]).catch(() => []);
    const [l, r] = observed;
    const row = l?.status === 200 && l.value.runs.find(x => x.runId === runId);
    if (row?.settled && r?.status === 200) {
      write('formatting-final-case-ledger', l.value);
      write('formatting-writer-run', r.value);
      console.log(JSON.stringify({ status: r.value.status, outcome: r.value.outcome, spentUsd: row.spentUsd, uncertain: row.uncertain }));
      break;
    }
    if (Date.now() >= cutoffAt && !fs.existsSync(dir + '/formatting-abort-attempt.json')) {
      write('formatting-abort-attempt', { at: new Date(), runId });
      const result = await request('studio', studioCase + started + '/abort', { method: 'POST' });
      write('formatting-abort-response', result);
      console.log('Operator abort requested at compute guard window');
    }
    await new Promise(resolve => setTimeout(resolve, 4000));
  }
}
if (process.argv[2] === 'collect') {
  const runId = local('formatting-dispatch-response').value.runId;
  const r = local('formatting-writer-run');
  const path = studioCase + '/runs/' + runId;
  const parsed = await request('studio', path);
  reject(parsed.status === 200, 'Writer Studio view unavailable');
  write('formatting-studio-run', parsed.value);
  for (const name of [output, 'notes.md']) {
    const delivered = r.artifacts?.find(a => a.name === name && a.kind === 'deliverable');
    if (!delivered) { console.log('No recorded deliverable: ' + name); continue; }
    const art = await request('studio', path + '/artifacts/' + name, {}, true);
    reject(art.status === 200 && digest(art.value) === delivered.sha256 && art.value.length === delivered.size, 'Artifact authentication differs for ' + name);
    fs.writeFileSync(dir + '/formatting-' + name, art.value, { flag: 'wx' });
    if (delivered.previewKey) {
      const pdf = await request('studio', path + '/previews/' + name, {}, true);
      reject(pdf.status === 200 && pdf.value.subarray(0,4).toString() === '%PDF', 'Recorded preview unavailable for ' + name);
      fs.writeFileSync(dir + '/formatting-preview-' + name + '.pdf', pdf.value, { flag: 'wx' });
    }
  }
  const original = await request('studio', studioCase + '/runs/' + prior + '/artifacts/' + file, {}, true);
  reject(original.status === 200 && digest(original.value) === exactDigest &&
    digest(fs.readFileSync(dir + '/draft-site-visit-follow-up.docx')) === exactDigest, 'The original draft hash changed');
}
if (process.argv[2] === 'stop') {
  const runId = local('formatting-dispatch-response').value.runId;
  const stopped = '/api/echo/' + runId;
  const echo = await status();
  checkStatus(echo, 'echo');
  const state = await request('admin', stopped + '/state', { method: 'POST' });
  reject(state.status === 200 && !state.value.ledgerPending && !state.value.ledgerFailed, 'Writer state or settlement unavailable');
  write('formatting-pre-stop-state', state.value);
  if (state.value.containerRunning) {
    const end = await request('admin', stopped + '/stop', { method: 'POST' });
    write('formatting-stop-response', end);
  }
  const check = await request('admin', stopped + '/state', { method: 'POST' });
  reject(check.status === 200 && check.value.containerRunning === false && !check.value.ledgerPending && !check.value.ledgerFailed, 'Writer stop remains unverified');
  write('formatting-final-container-state', check.value);
  write('formatting-echo-status-1', echo);
  const twice = await status();
  checkStatus(twice, 'echo');
  reject(twice.version === echo.version, 'Echo version changed while verifying');
  write('formatting-echo-status-2', twice);
  console.log('Echo verified twice at ' + twice.version + ' and Writer container stopped');
}
