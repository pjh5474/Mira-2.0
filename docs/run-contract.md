# Run contract (minimal)

Request:
```json
{
  "task": "protocol-deviation-report",
  "taskSkill": "skills/tasks/protocol-deviation-report",
  "sources": ["inputs/D02_....pdf"],
  "templates": ["inputs/D11_....docx"],
  "context": "optional project/site text",
  "instructions": "verbatim user instructions",
  "budget": { "maxTurns": 60, "maxUsd": 10, "maxMinutes": 30 }
}
```
Result: `status` (done | failed | budget_exceeded), `artifacts[]` (path, bytes, sha256; each must exist, be retrievable and open), `reviewNotes`, `model`, `durationSeconds`, `usage` (tokens, cost when available).
Execution completion is not document quality; success is reported only when the expected artifacts exist, are retrieved and open.
