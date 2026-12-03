// Container startup timing (pure; S3 workflow candidate 6). Separates provisioning, runtime installation, harness readiness and staging
// from facts the run already has: the Worker's submit and staged times, and a container-side read of process 1's start and the setup log.
// Clocks: Worker milliseconds versus container epoch seconds, so every phase is approximate to about one second.

/** Epoch seconds (container clock). A prebuilt image writes no setup log: only containerStartAt is then present. */
export interface StartupFacts { containerStartAt: number | null; setupStartAt: number | null; setupEndAt: number | null; steps: Record<string, number> }

export function parseStartup(raw: string): StartupFacts {
  const num = (re: RegExp) => { const m = re.exec(raw); return m ? Number(m[1]) : null; };
  const steps: Record<string, number> = {};
  for (const m of raw.matchAll(/^([a-z][a-z0-9-]*) (\d+)s rc=0$/gm)) steps[m[1]!] = Number(m[2]);
  return { containerStartAt: num(/^pid1 (\d+)$/m), setupStartAt: num(/^setup-start (\d+)$/m), setupEndAt: num(/^setup-end (\d+)$/m), steps };
}

export interface StartupBreakdown {
  /** submit → container process 1 (scheduling, image pull, boot) */ provisioningS: number | null;
  /** container start → first Mira setup step (the SDK preset's own install: harness daemon and Claude CLI); null with a prebuilt image */ presetInstallS: number | null;
  /** Mira's setup steps (apt, pip, npm, Skills) */ setupS: number | null;
  /** last setup step (or container start) → inputs staged: daemon start, session, staging */ readinessS: number | null;
  /** R2 → container input staging inside the staged time */ stagingS: number | null;
  steps: Record<string, number>;
}

export function startupBreakdown(t: { submittedAt?: number; stagedAt?: number; stageMs?: number; startup?: StartupFacts }): StartupBreakdown | null {
  const f = t.startup;
  if (!f || !t.submittedAt) return null;
  const sec = (ms: number | undefined) => (ms === undefined ? null : ms / 1000);
  const d = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.round(b - a));
  const submitted = sec(t.submittedAt), staged = sec(t.stagedAt);
  return {
    provisioningS: d(submitted, f.containerStartAt),
    presetInstallS: d(f.containerStartAt, f.setupStartAt),
    setupS: d(f.setupStartAt, f.setupEndAt),
    readinessS: d(f.setupEndAt ?? f.containerStartAt, staged),
    stagingS: t.stageMs === undefined ? null : Math.round(t.stageMs / 100) / 10,
    steps: f.steps
  };
}

/**
 * Arguments of the echo round-trip script (`roundtrip.py <input> <work> <output>`). The script edits a copy at <work>/edited.docx and finally
 * copies it to <output>/edited.docx, so <work> and <output> must differ (a same-file copy fails: the S3 echo defect of deployment 71121956).
 * With a per-binding directory the edited copy stays there and the renders go to its render/ subdirectory.
 */
export function roundtripArgs(d: { input: string; work: string; output: string }, name: string, outDir?: string) {
  const work = outDir ?? d.work;
  const output = outDir ? `${outDir}/render` : d.output;
  return { args: [`${d.input}/${name}`, work, output], mkdir: outDir ? output : null, edited: `${work}/edited.docx` };
}
