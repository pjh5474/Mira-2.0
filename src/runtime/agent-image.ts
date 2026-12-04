// Prebuilt agent images (owner decision 2026-12-03): Writer/Revision and Judge containers start from a digest-pinned custom image instead of
// installing the toolchain at every run. One fresh container per run is unchanged. The SDK route is `image: { kind: "custom", image }` at
// agents@0.34.1; the image's entrypoint is the SDK's own bundled daemon (written by scripts/agent-image/prepare.mjs at build time).
//
// Task Skills are baked per role, exactly as setupFor() installs them today, so a Judge image never contains the Writer's task Skills.
// Editing a task Skill therefore needs a rebuild: the deployment declares each image's Skills digest, and a run whose declared digest differs
// from the code's is refused before its container starts (no silent fallback to the runtime setup).
import { JUDGE_TASK_SKILLS } from "./setup";
import { TASK_SKILLS } from "../tasks/skills";

export type ImageRole = "writer" | "judge";
/** Revision runs use the Writer environment, as setupFor() does. */
export const imageRoleOf = (role: "writer" | "judge" | "revision"): ImageRole => (role === "judge" ? "judge" : "writer");

/** The task Skills baked into a role's image: the same selection as setupFor(). Sorted by id. */
export function taskSkillsFor(role: ImageRole): [string, string][] {
  return Object.entries(TASK_SKILLS).filter(([id]) => role === "writer" || JUDGE_TASK_SKILLS.includes(id)).sort(([a], [b]) => a.localeCompare(b));
}

/** SHA-256 over the role's task Skills (ids and exact text), the identity the image manifest and the deployment declare. */
export async function skillsDigest(role: ImageRole): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(taskSkillsFor(role)));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const prebuiltImages = (env: { MIRA_AGENT_IMAGES?: string }) => env.MIRA_AGENT_IMAGES === "prebuilt";

/** The manifest baked into an image at /opt/mira-image.json. */
export interface ImageManifest { schema: "mira.agent-image/1"; role: ImageRole; skillsSha256: string; skills: string[]; claudeCode: string; daemonVersion: string; documentSkillsCommit: string }

/**
 * Pre-start check (before any container or model work). With prebuilt images on, the role's image must be configured and the deployment's
 * declared Skills digest for it must equal the code's; otherwise the run is refused with the reason.
 */
export async function checkAgentImage(env: { MIRA_AGENT_IMAGES?: string; MIRA_AGENT_IMAGE_SKILLS?: string }, images: Record<string, string> | undefined,
  role: "writer" | "judge" | "revision"): Promise<{ ok: true; image: string; skillsSha256: string } | { ok: true; image: null } | { ok: false; reason: string }> {
  if (!prebuiltImages(env)) return { ok: true, image: null };
  const r = imageRoleOf(role);
  const image = images?.[r];
  if (!image) return { ok: false, reason: `prebuilt agent images are on but no ${r} image is configured` };
  let declared: Record<string, string> = {};
  try { declared = JSON.parse(env.MIRA_AGENT_IMAGE_SKILLS ?? "{}"); } catch { /* refused below */ }
  const expected = await skillsDigest(r);
  if (declared[r] !== expected) return { ok: false, reason: `the ${r} image's declared task Skills digest does not match the code's task Skills: rebuild and redeploy the image` };
  return { ok: true, image, skillsSha256: expected };
}

/** Post-start evidence: the running container's image and its baked manifest against what the run expected. */
export function imageObservation(expected: { image: string; skillsSha256: string; role: ImageRole }, observedImage: string | undefined, manifestText: string | null) {
  let manifest: Partial<ImageManifest> | null = null;
  try { manifest = manifestText ? JSON.parse(manifestText) : null; } catch { manifest = null; }
  const imageMatches = observedImage === expected.image;
  const skillsMatch = manifest?.role === expected.role && manifest?.skillsSha256 === expected.skillsSha256;
  // "unavailable": nothing was observable (no container to inspect), which is not evidence about the image. It still fails closed (ok false).
  const state: "match" | "mismatch" | "unavailable" = observedImage == null && manifestText == null ? "unavailable" : imageMatches && skillsMatch ? "match" : "mismatch";
  return { image: observedImage ?? null, imageMatches, skillsMatch, manifest, ok: imageMatches && skillsMatch, state };
}
