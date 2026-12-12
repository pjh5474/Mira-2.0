// The clinical Skills as bundled text (one source of truth: the SKILL.md files under skills/clinical), turned into Think manifest entries.
// Worker-side only (Markdown imports are bundled by the wrangler Text rule). The same files can later be staged into a Claude Code container.
import { parseSkill } from "agents/skills";
import type { SkillManifestEntry } from "agents/skills";
import CORE from "../../skills/clinical/core/SKILL.md";
import TIMELINE from "../../skills/clinical/utilities/document-timeline/SKILL.md";
import TIMELINE_SCHEMA from "../../skills/clinical/utilities/document-timeline/references/extraction-schema.md";
import SITE_READINESS from "../../skills/clinical/site-readiness/SKILL.md";
import MONITORING_FOLLOW_UP from "../../skills/clinical/monitoring-follow-up/SKILL.md";
import ISSUE_DEVIATION_CAPA from "../../skills/clinical/issue-deviation-capa/SKILL.md";
import PDF from "../../skills/document/think/pdf/SKILL.md";
import DOCX from "../../skills/document/think/docx/SKILL.md";
import XLSX from "../../skills/document/think/xlsx/SKILL.md";
import { DOCUMENT_SKILL_TEXTS } from "../tasks/clinical-documents";

const FILES: { markdown: string; resources?: { path: string; content: string }[] }[] = [
  { markdown: CORE },
  { markdown: TIMELINE, resources: [{ path: "references/extraction-schema.md", content: TIMELINE_SCHEMA }] }
];

/** Manifest entries for Think's `skills.manifest()`. A file that does not parse is a build-time bug: it throws instead of being skipped. */
export function clinicalSkillEntries(includeWorkspace = false): SkillManifestEntry[] {
  const files = includeWorkspace
    ? [...FILES, { markdown: SITE_READINESS }, { markdown: MONITORING_FOLLOW_UP }, { markdown: ISSUE_DEVIATION_CAPA }, ...DOCUMENT_SKILL_TEXTS.map((markdown) => ({ markdown }))]
    : FILES;
  return entries(files);
}

export function technicalSkillEntries(): SkillManifestEntry[] {
  return entries([PDF, DOCX, XLSX].map((markdown) => ({ markdown })));
}

function entries(files: typeof FILES): SkillManifestEntry[] {
  return files.map((f) => {
    const r = parseSkill(f.markdown);
    if (!r.ok) throw new Error(`Skill does not parse: ${JSON.stringify(r.error)}`);
    if (r.warnings.length) throw new Error(`Skill has warnings: ${JSON.stringify(r.warnings)}`);
    return { name: r.value.name, description: r.value.description, body: r.value.body, ...(f.resources ? { resources: f.resources } : {}) };
  });
}
