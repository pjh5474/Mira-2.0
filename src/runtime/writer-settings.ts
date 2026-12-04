// PF-08: the effective execution settings of a Writer-family run, derived in ONE place. The execution contract the user approves states
// them, the admitted settings carry them to the agent, the agent refuses a start (and a staging) whose effective settings differ, and the
// harness configuration is built from the same derivation. A deployment can therefore never silently substitute agent-local settings for
// the approved ones (e.g. an approved lean tool profile running as full).
import { LEAN_DISALLOWED_TOOLS } from "./setup";

export interface WriterSettings {
  runtime: "claude" | "echo";
  model: string | null;
  maxTurns: number | null;
  toolProfile: "lean" | "full" | null;
  disallowedTools: string[] | null;
  agentImages: string | null;
}
export type WriterRole = "writer" | "judge" | "revision";

export function writerSettings(env: Pick<Env, "MIRA_RUNTIME" | "MIRA_MODEL" | "MIRA_JUDGE_MODEL" | "MIRA_MAX_TURNS" | "MIRA_TOOL_PROFILE" | "MIRA_AGENT_IMAGES">, role: WriterRole = "writer"): WriterSettings {
  const live = env.MIRA_RUNTIME === "claude";
  const lean = env.MIRA_TOOL_PROFILE === "lean";
  return {
    runtime: live ? "claude" : "echo",
    model: live ? (role === "judge" ? env.MIRA_JUDGE_MODEL || env.MIRA_MODEL || "claude-sonnet-5-5" : env.MIRA_MODEL || "claude-sonnet-5-5") : null,
    maxTurns: live ? Number(env.MIRA_MAX_TURNS) || 60 : null,
    toolProfile: live ? (lean ? "lean" : "full") : null,
    disallowedTools: live ? ["WebFetch", "WebSearch", ...(lean || role === "judge" ? LEAN_DISALLOWED_TOOLS : [])] : null,
    agentImages: env.MIRA_AGENT_IMAGES ?? null
  };
}

/** The material settings that differ between what was admitted and what would run now (empty: identical). */
export function settingsMismatch(admitted: Partial<WriterSettings>, effective: WriterSettings): string[] {
  return (Object.keys(effective) as (keyof WriterSettings)[]).filter((k) => JSON.stringify(admitted[k] ?? null) !== JSON.stringify(effective[k] ?? null));
}
