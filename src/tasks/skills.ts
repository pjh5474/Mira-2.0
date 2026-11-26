// Task Skills are plain markdown bundled with the Worker and written into the run's project-level
// .claude/skills at staging. Document Skills (docx/pdf/xlsx) are installed once in the container snapshot.
import protocolDeviationReport from "../../skills/tasks/protocol-deviation-report/SKILL.md";

export const TASK_SKILLS: Record<string, string> = {
  "protocol-deviation-report": protocolDeviationReport
};
