// The container file boundary. ContainerHarness exposes no file API, so files cross through
// ctx.container.exec() with binary stdin/stdout streams. The container never receives storage credentials.
import type { ArtifactRecord } from "../tasks/types";

export const WORKSPACE = "/workspace";
export const runDir = (runId: string) => `${WORKSPACE}/runs/${runId}`;
export const dirs = (runId: string) => ({
  root: runDir(runId),
  input: `${runDir(runId)}/input`, // originals, read-only
  work: `${runDir(runId)}/work`, // scratch copies and scripts
  output: `${runDir(runId)}/output` // deliverables: the ONLY directory collected as deliverables
});

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_INTERMEDIATE_FILES = 20;

/** Reject path tricks; allow Unicode (Korean) names. */
export function safeName(name: string): string {
  // eslint-disable-next-line no-control-regex
  if (!name || name.length > 200 || /[\\/\u0000-\u001f]/.test(name) || name === "." || name === ".." || name.startsWith("-")) {
    throw new Error(`unsafe file name: ${JSON.stringify(name)}`);
  }
  return name;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes as unknown as ArrayBuffer);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function run(c: Container, cmd: string[], user?: string): Promise<{ code: number; out: string; err: string }> {
  const p = await c.exec(cmd, { stdout: "pipe", stderr: "pipe", ...(user ? { user } : {}) });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exitCode]);
  return { code, out, err };
}

export async function writeFile(c: Container, path: string, bytes: Uint8Array, user = "agent"): Promise<void> {
  // path is passed as $1, never interpolated into the script
  const p = await c.exec(["sh", "-c", 'mkdir -p "$(dirname "$1")" && cat > "$1"', "sh", path], {
    stdin: "pipe",
    stdout: "ignore",
    stderr: "pipe",
    user
  });
  const w = p.stdin!.getWriter();
  await w.write(bytes);
  await w.close();
  const [code, err] = await Promise.all([p.exitCode, new Response(p.stderr).text()]);
  if (code !== 0) throw new Error(`write ${path} failed (${code}): ${err.slice(0, 200)}`);
}

export async function readFile(c: Container, path: string): Promise<Uint8Array> {
  const p = await c.exec(["cat", "--", path], { stdout: "pipe", stderr: "ignore" });
  const buf = new Uint8Array(await new Response(p.stdout).arrayBuffer());
  if ((await p.exitCode) !== 0) throw new Error(`read ${path} failed`);
  return buf;
}

export interface StageFile {
  name: string;
  bytes: Uint8Array;
}

/** Create the run directories, copy originals in read-only, write skills and the brief, then drop the .staged marker. */
export async function stageRun(
  c: Container,
  runId: string,
  files: StageFile[],
  skills: Record<string, string>,
  brief: string
): Promise<void> {
  const d = dirs(runId);
  let r = await run(c, ["sh", "-c", 'mkdir -p "$@" && chown -R agent:agent /workspace', "sh", d.input, d.work, d.output]);
  if (r.code !== 0) throw new Error(`mkdir failed: ${r.err.slice(0, 200)}`);
  for (const f of files) await writeFile(c, `${d.input}/${safeName(f.name)}`, f.bytes);
  r = await run(c, ["chmod", "-R", "a-w", d.input]); // originals are read-only
  if (r.code !== 0) throw new Error(`chmod failed: ${r.err.slice(0, 200)}`);
  const enc = new TextEncoder();
  for (const [id, text] of Object.entries(skills)) {
    await writeFile(c, `${WORKSPACE}/.claude/skills/${safeName(id)}/SKILL.md`, enc.encode(text));
  }
  await writeFile(c, `${d.root}/BRIEF.md`, enc.encode(brief));
  await writeFile(c, `${d.root}/.staged`, enc.encode("ok\n")); // the agent is told to wait for this
}

export interface Collected {
  artifacts: ArtifactRecord[];
  error?: string;
}

function isZip(b: Uint8Array) {
  return b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
}
const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
  docx: isZip,
  xlsx: isZip,
  pptx: isZip,
  pdf: (b) => b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46
};

/**
 * Copy files out of the container into R2 by LISTING the real filesystem (never trusting the agent's text),
 * then re-read each object from R2 and compare size and hash.
 */
export async function collect(c: Container, runId: string, bucket: R2Bucket): Promise<Collected> {
  const d = dirs(runId);
  const artifacts: ArtifactRecord[] = [];
  const targets: { dir: string; kind: ArtifactRecord["kind"]; prefix: string }[] = [
    { dir: d.output, kind: "deliverable", prefix: "artifacts" },
    { dir: d.work, kind: "intermediate", prefix: "intermediate" }
  ];
  for (const t of targets) {
    const l = await run(c, ["find", t.dir, "-maxdepth", "1", "-type", "f", "-printf", "%s\\t%f\\n"]);
    if (l.code !== 0) return { artifacts, error: `list ${t.dir} failed: ${l.err.slice(0, 200)}` };
    let rows = l.out
      .split("\n")
      .filter(Boolean)
      .map((x) => {
        const i = x.indexOf("\t");
        return { size: Number(x.slice(0, i)), name: x.slice(i + 1) };
      });
    if (t.kind === "intermediate") rows = rows.filter((x) => /\.(docx|xlsx|pdf)$/i.test(x.name)).slice(0, MAX_INTERMEDIATE_FILES);
    for (const row of rows) {
      if (row.size === 0 || row.size > MAX_FILE_BYTES) {
        if (t.kind === "deliverable") return { artifacts, error: `${row.name}: unusable size ${row.size}` };
        continue;
      }
      const bytes = await readFile(c, `${t.dir}/${row.name}`);
      const sha = await sha256Hex(bytes);
      const key = `runs/${runId}/${t.prefix}/${row.name}`;
      await bucket.put(key, bytes, { customMetadata: { sha256: sha } });
      const back = await bucket.get(key);
      const backBytes = back ? new Uint8Array(await back.arrayBuffer()) : null;
      const verified = !!backBytes && backBytes.length === bytes.length && (await sha256Hex(backBytes)) === sha;
      const ext = row.name.split(".").pop()?.toLowerCase() ?? "";
      artifacts.push({
        name: row.name,
        kind: t.kind,
        size: bytes.length,
        sha256: sha,
        r2Key: key,
        signatureOk: MAGIC[ext] ? MAGIC[ext](bytes) : null,
        verifiedInR2: verified
      });
    }
  }
  return { artifacts };
}

const PROBE = [
  "echo '--- user/node'; id; node -v; npm -v",
  "echo '--- soffice'; soffice --version 2>&1 | head -1",
  "echo '--- pdftoppm'; pdftoppm -v 2>&1 | head -1",
  "echo '--- python libs'; python3 -c 'import docx, fitz, openpyxl, lxml, PIL, pdfplumber; print(\"ok\")' 2>&1 | tail -1",
  "echo '--- docx npm'; npm ls -g docx 2>&1 | tail -2",
  "echo '--- ko fonts'; fc-list :lang=ko 2>&1 | head -3",
  "echo '--- skills'; ls ~/.claude/skills 2>&1"
].join("; ");

/** Facts about the container's document toolchain, recorded verbatim (truncated). Never fails the run. */
export async function probeToolchain(c: Container): Promise<string> {
  try {
    const r = await run(c, ["sh", "-c", PROBE], "agent");
    return (r.out + (r.err ? `\n[stderr] ${r.err}` : "")).slice(0, 3000);
  } catch (e) {
    return `probe failed: ${(e as Error).message}`;
  }
}

const USAGE_PY = [
  "import json,glob,os",
  "best={}",
  "n=0",
  "fs=set(f for h in ('/home/agent','/root',os.path.expanduser('~')) for f in glob.glob(h+'/**/.claude/projects/**/*.jsonl', recursive=True))",
  "for f in fs:",
  "  n+=1",
  "  for line in open(f, encoding='utf8', errors='replace'):",
  "    try: o=json.loads(line)",
  "    except Exception: continue",
  "    m=o.get('message') or {}",
  "    if isinstance(m,dict) and m.get('usage') and m.get('id'): best[m['id']]=m['usage']",
  "g=lambda u,k: int(u.get(k) or 0)",
  "print(json.dumps({'files':n,'messages':len(best),'inputTokens':sum(g(u,'input_tokens') for u in best.values()),'outputTokens':sum(g(u,'output_tokens') for u in best.values()),'cacheReadTokens':sum(g(u,'cache_read_input_tokens') for u in best.values()),'cacheCreationTokens':sum(g(u,'cache_creation_input_tokens') for u in best.values())}))"
].join("\n");

type SessionUsage =
  | { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheCreationTokens: number; messages: number }
  | { error: string };

/** Sum per-message usage (incl. cache tokens) from Claude Code's session JSONL. UNVERIFIED format/location: Gate 1 confirms. */
export async function readSessionUsage(c: Container): Promise<SessionUsage> {
  try {
    const r = await run(c, ["python3", "-c", USAGE_PY]);
    if (r.code !== 0) return { error: r.err.slice(0, 200) };
    const j = JSON.parse(r.out) as Record<string, number>;
    if (!j.messages) return { error: `no usage found in ${j.files} session file(s)` };
    return {
      inputTokens: j.inputTokens!, outputTokens: j.outputTokens!,
      cacheReadTokens: j.cacheReadTokens!, cacheCreationTokens: j.cacheCreationTokens!, messages: j.messages
    };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

const TRACE_PY = [
  "import json,glob,sys",
  "for f in sys.argv[1:]:",
  "  seen=set()",
  "  for line in open(f, encoding='utf8', errors='replace'):",
  "    try: o=json.loads(line)",
  "    except Exception: continue",
  "    ts=o.get('timestamp','')[11:23]; m=o.get('message') or {}; c=m.get('content')",
  "    if not isinstance(c,list): continue",
  "    for b in c:",
  "      if not isinstance(b,dict): continue",
  "      t=b.get('type')",
  "      if t=='tool_use': print(ts,'TOOL',b.get('name'),json.dumps(b.get('input'),ensure_ascii=False)[:220])",
  "      elif t=='tool_result':",
  "        inner=b.get('content'); img=isinstance(inner,list) and any(isinstance(x,dict) and x.get('type')=='image' for x in inner)",
  "        print(ts,'RESULT','IMAGE' if img else '', 'error' if b.get('is_error') else '', (json.dumps(inner,ensure_ascii=False)[:120] if not img else ''))",
  "      elif t=='text' and m.get('role')=='assistant': print(ts,'SAY',b.get('text','')[:200].replace(chr(10),' '))",
  "    u=m.get('usage'); mid=m.get('id')",
  "    if u and mid and mid not in seen:",
  "      seen.add(mid); print(ts,'USAGE',m.get('model'),'in',u.get('input_tokens'),'out',u.get('output_tokens'),'cache_read',u.get('cache_read_input_tokens'),'cache_create',u.get('cache_creation_input_tokens'))"
].join("\n");

/** Claude Code's own session logs: copy the raw JSONL to R2 (evidence) and return a compact readable summary. Never throws. */
export async function readSessionTrace(c: Container, bucket: R2Bucket, runId: string): Promise<{ summary: string; keys: string[] }> {
  try {
    const l = await run(c, ["find", "/home", "/root", "-path", "*/.claude/projects/*", "-name", "*.jsonl", "-size", "-20M"]);
    const files = l.out.split("\n").filter(Boolean).slice(0, 6);
    const keys: string[] = [];
    for (const [i, f] of files.entries()) {
      const key = `runs/${runId}/trace/session-${i}.jsonl`;
      await bucket.put(key, await readFile(c, f));
      keys.push(key);
    }
    if (files.length === 0) return { summary: "no session log found", keys };
    const r = await run(c, ["python3", "-c", TRACE_PY, ...files]);
    return { summary: (r.out + (r.err ? `\n[stderr] ${r.err}` : "")).slice(0, 30000), keys };
  } catch (e) {
    return { summary: `trace failed: ${(e as Error).message}`, keys: [] };
  }
}
