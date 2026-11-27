// Task Skills are plain markdown bundled with the Worker and written into the run's project-level
// .claude/skills at staging. Document Skills (docx/pdf/xlsx) are installed once in the container snapshot.
import documentEditSmoke from "../../skills/tasks/document-edit-smoke/SKILL.md";
import protocolDeviationReport from "../../skills/tasks/protocol-deviation-report/SKILL.md";

export const TASK_SKILLS: Record<string, string> = {
  "document-edit-smoke": documentEditSmoke,
  "protocol-deviation-report": protocolDeviationReport
};
