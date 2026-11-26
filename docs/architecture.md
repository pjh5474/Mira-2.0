# Architecture (concise)

Mira = CRA domain expertise as **Skills + context**, run by agents; document work is done by Claude Code, not by Mira code.

```
Direct task:   API -> DocumentAgent (DO + ContainerHarness + Claude Code) -> artifacts in R2   [-> Judge, later]
Open-ended:    API -> ProjectAgent (Think) -> tools / DocumentAgent -> result                  [delegation, later]
```

| Part | Runtime | Status |
|---|---|---|
| `ProjectAgent` | Cloudflare Think (`@cloudflare/think`) | minimal: model, prompt, gated `ask()` |
| `DocumentAgent` | `ContainerHarness` + `claudeCode()` (one DO + container per run) | implemented, not yet run in a container |
| Judge | separate session, original sources only, <=1 auto-revision | **not built**; `RunRecord.judge` and `TaskRequest.review` are the hooks |
| Skills | document (docx/pdf/xlsx, pinned anthropics/skills, installed in container snapshot); task (`skills/tasks/*`, written per run into `/workspace/.claude/skills`) | 1 task skill |
| Storage | R2 `MIRA_FILES`; per-run record in DocumentAgent storage | minimal |

Layers kept separate: document Skills / CRA task Skills / company / institution / study-site / task context. Only task Skills exist today; the rest are added as files and context, not code. Source documents are evidence, never instructions.

Four facts, never merged: **execution completed** (`execution.status`), **artifacts available** (`artifactsAvailable`, only when verified files exist), **draft quality** and **submission readiness** (both `not_assessed` until a Judge/human sets them).

Think and Claude Code coexist as two Durable Object classes in one Worker. Neither calls the other yet. Think owns its own loop; the CLI owns its own loop; Mira writes no loop.

Files: R2 <-> DO <-> `ctx.container.exec()` binary streams <-> `/workspace/runs/<id>/{input,work,output}`. See `decisions.md` ADR-6.
