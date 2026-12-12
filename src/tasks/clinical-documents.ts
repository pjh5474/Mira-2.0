// Shared clinical writing Skills (owner, 2026-12-12): one SKILL.md per document type under skills/clinical/, used unchanged by Think (the
// Planner, as a clinical Skill), the Writer and Revision (installed in their image) and the Judge (installed in its image). The run brief names
// the selected Skill, so every role applies the same guidance and the record shows which one (name and SHA-256 of its text).
// clinical-core goes with them because each document Skill builds on it. Generic GCP-level guidance only: company, institution and project
// requirements stay in the Knowledge sources.
import CORE from "../../skills/clinical/core/SKILL.md";
import MVR from "../../skills/clinical/mvr-writing/SKILL.md";
import FOLLOW_UP from "../../skills/clinical/follow-up-letter-writing/SKILL.md";
import DEVIATION from "../../skills/clinical/deviation-report-writing/SKILL.md";
import CAPA from "../../skills/clinical/capa-writing/SKILL.md";

export const DOCUMENT_TYPES = ["monitoring-visit-report", "follow-up-letter", "protocol-deviation-report", "capa-plan"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

const SKILL_OF: Record<DocumentType, string> = {
  "monitoring-visit-report": "mvr-writing",
  "follow-up-letter": "follow-up-letter-writing",
  "protocol-deviation-report": "deviation-report-writing",
  "capa-plan": "capa-writing"
};

/** Installed with the task Skills in the Writer/Revision and Judge images (ids = Skill names). */
export const CLINICAL_DOCUMENT_SKILLS: Record<string, string> = {
  "clinical-core": CORE, "mvr-writing": MVR, "follow-up-letter-writing": FOLLOW_UP, "deviation-report-writing": DEVIATION, "capa-writing": CAPA
};

/** The document Skill texts for Think's clinical manifest (clinical-core is already part of it). */
export const DOCUMENT_SKILL_TEXTS = [MVR, FOLLOW_UP, DEVIATION, CAPA];

export const isDocumentType = (value: unknown): value is DocumentType => (DOCUMENT_TYPES as readonly unknown[]).includes(value);

export type DocumentSkill = { documentType: DocumentType; name: string; sha256: string };

export async function documentSkill(documentType: DocumentType): Promise<DocumentSkill> {
  const name = SKILL_OF[documentType];
  const bytes = new TextEncoder().encode(CLINICAL_DOCUMENT_SKILLS[name]!);
  const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { documentType, name, sha256 };
}

/** One line per role. The Writer's line is part of its instructions, which Judge and Revision receive verbatim; their own line says how to use it. */
export const writerSkillLine = (s: DocumentSkill) =>
  `Document type: ${s.documentType}. Apply the clinical-core Skill and the ${s.name} Skill (SHA-256 ${s.sha256.slice(0, 12)}) to this document; the brief, the supplied sources and the template govern where they are more specific.`;
export const judgeSkillLine = (s: DocumentSkill) =>
  `The writer applied the ${s.name} Skill for this ${s.documentType}. Use its review checks, with clinical-core, as additional review criteria; findings still rest on the supplied sources.`;
export const revisionSkillLine = (s: DocumentSkill) =>
  `Keep the revised document consistent with the ${s.name} Skill and clinical-core, which the original writer applied for this ${s.documentType}.`;
