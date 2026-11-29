import { formatSkill, parseSkill, parseSkillName, workspace } from "agents/skills";
import { z } from "zod";
import { sha256Hex } from "../runtime/workspace";

const encoder = new TextEncoder();

export const SkillDraftInput = z.strictObject({
  name: z.string().regex(/^user-[a-z0-9]+(?:-[a-z0-9]+)*$/).max(64),
  description: z.string().trim().min(1).max(240).regex(/^[^\r\n\u0000-\u001f]+$/),
  body: z.string().trim().min(1).max(2800).refine((body) => encoder.encode(body).byteLength <= 2800 && !/[\u0000-\u0008\u000b-\u001f]/.test(body),
    "Use a short Markdown body with LF line endings and no control characters"),
  revise: z.boolean().describe("True only to revise an existing approved user Skill of the same name")
});
export type SkillDraftInput = z.infer<typeof SkillDraftInput>;

export type SkillRevision = {
  runId: string;
  model: string;
  name: string;
  markdown: string;
  sha256: string;
  parent: { runId: string; sha256: string } | null;
  createdAt: number;
  review: { decision: "approved" | "rejected"; by: "studio-owner"; at: number } | null;
};

export async function draftContent(input: SkillDraftInput) {
  const result = SkillDraftInput.safeParse(input);
  if (!result.success) return null;
  const { name, description, body } = result.data;
  const parsed = parseSkillName(name);
  if (!parsed.ok) return null;
  const markdown = formatSkill({ name: parsed.value, description, body, metadata: {}, allowedTools: [], extraFields: {} });
  const roundTrip = parseSkill(markdown, { directory: name });
  if (!roundTrip.ok || roundTrip.warnings.length) return null;
  return { name, markdown, sha256: await sha256Hex(encoder.encode(markdown)) };
}

export function approvedSkills(revisions: SkillRevision[]) {
  const heads = new Map<string, SkillRevision>();
  for (const revision of revisions) if (revision.review?.decision === "approved") heads.set(revision.name, revision);
  return heads;
}

/** Expose only approved SKILL.md bytes through the native Workspace source's read-only filesystem contract. */
export function approvedSkillSource(load: () => Promise<SkillRevision[]>) {
  const root = "/workspace/.agents/approved";
  let files = new Map<string, string>();
  return workspace({ fs: {
    find: async () => {
      files = new Map();
      for (const { name, markdown } of approvedSkills(await load()).values()) files.set(`${root}/${name}/SKILL.md`, markdown);
      return Array.from(files.keys(), (path) => ({ path, type: "file" }));
    },
    readFile: async (path) => {
      const markdown = files.get(path);
      if (markdown === undefined) throw new Error("ENOENT: approved Skill file not found");
      return new Blob([markdown]).stream();
    }
  } }, { id: "mira-case-approved", root });
}
