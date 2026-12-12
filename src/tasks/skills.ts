// Task Skills are plain markdown bundled with the Worker and baked into the setup snapshot as user-level Skills
// (~/.claude/skills, see src/runtime/setup.ts), so they exist before the CLI starts. Document Skills (docx/pdf/xlsx) are
// installed in the same snapshot. Editing a task Skill changes the setup key: rebuild the template (docs/development.md).
import customDocumentTask from "../../skills/tasks/custom-document-task/SKILL.md";
import documentReview from "../../skills/tasks/document-review/SKILL.md";
import documentRevision from "../../skills/tasks/document-revision/SKILL.md";
import documentEditSmoke from "../../skills/tasks/document-edit-smoke/SKILL.md";
import protocolDeviationReport from "../../skills/tasks/protocol-deviation-report/SKILL.md";
import { CLINICAL_DOCUMENT_SKILLS } from "./clinical-documents";

export const TASK_SKILLS: Record<string, string> = {
  "document-edit-smoke": documentEditSmoke,
  "custom-document-task": customDocumentTask,
  "document-review": documentReview,
  "document-revision": documentRevision,
  "protocol-deviation-report": protocolDeviationReport,
  // Shared clinical writing Skills (clinical-core and one per document type), named by the run brief when a document type is selected.
  ...CLINICAL_DOCUMENT_SKILLS
};

/** Task Skills a user may pick as the WRITER task in the Studio. Review and revision are started by their own routes. */
export const WRITER_TASKS = ["protocol-deviation-report", "document-edit-smoke", "custom-document-task"] as const;
