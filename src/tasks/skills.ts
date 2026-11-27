// Task Skills are plain markdown bundled with the Worker and baked into the setup snapshot as user-level Skills
// (~/.claude/skills, see src/runtime/setup.ts), so they exist before the CLI starts. Document Skills (docx/pdf/xlsx) are
// installed in the same snapshot. Editing a task Skill changes the setup key: rebuild the template (docs/development.md).
import documentEditSmoke from "../../skills/tasks/document-edit-smoke/SKILL.md";
import protocolDeviationReport from "../../skills/tasks/protocol-deviation-report/SKILL.md";

export const TASK_SKILLS: Record<string, string> = {
  "document-edit-smoke": documentEditSmoke,
  "protocol-deviation-report": protocolDeviationReport
};
