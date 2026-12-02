# Task A Direct Evidence and Standalone Review: owner Studio procedure

Prepared 2026-12-02 (Phase 0). **Do not start until Claude Code reports that the `mode:live` deployment is complete and verified,** after your explicit Phase 1 go. Claude Code never operates Studio or starts a run.

**Background:**
- [Proposal, section 10](../research/taska-targeted-improvement-proposal.md#10-execution-decisions-and-phase-0-2026-12-02)
- Pre-execution records: `runs/taska-direct-evidence-01/pre-execution-record.md` and `runs/taska-review-01/pre-execution-record.md`
- Prepared hashes: [`taska-direct-evidence-01-prepared.sha256`](taska-direct-evidence-01-prepared.sha256) · [`taska-review-01-prepared.sha256`](taska-review-01-prepared.sha256)

## Files you will use

| What | Where |
| --- | --- |
| The 24 packet files | `C:\Users\user\Documents\independent-eval\NLX-441-202\task-a-agent-input\` (hashes verified 24/24) |
| Letter instructions | `C:\Users\user\Documents\nomadcoders\Mira\runs\taska-direct-evidence-01\prepared\letter-instructions.txt` |
| Handoff instructions | `C:\Users\user\Documents\nomadcoders\Mira\runs\taska-direct-evidence-01\prepared\handoff-instructions.txt` |
| Review instructions | `C:\Users\user\Documents\nomadcoders\Mira\runs\taska-review-01\prepared\review-instructions.txt` |
| The 2 documents under review | `C:\Users\user\Documents\nomadcoders\Mira\runs\taska-review-01\prepared\documents-under-review\` |

**To copy instructions,** open the `.txt` file in Notepad, then press Ctrl+A and Ctrl+C, and paste into Studio with Ctrl+V. Do not type, edit or reformat anything. The server trims only leading and trailing whitespace, and Claude Code checks the recorded hash after each run.

## Rules for every run

- **Check the paid confirmation** ("유료 실행 확인"). It should show model `claude-sonnet-5-5` and a per-run limit of about $1. If it shows anything else, click "취소" and tell Claude Code.
- **Only these steps.** Do not click "Judge 검토" or any revision control. Do not start other runs, retries or utilities.
- **If Studio shows an error or refusal,** stop and tell Claude Code. Do not resubmit until it confirms the conditions for the one allowed pre-start resubmission.
- **After each run finishes** (실행 이력 shows it complete), tell Claude Code and wait for its gate check before the next run.

## Experiment 1: Direct Evidence (two runs)

1. **Create the case.** On the case list, under "새 케이스", enter the name `Task A Direct Evidence 01` and click "만들기".
2. **Upload the references.**
   1. In "문서 업로드", tick the confirmation box ("업로드하는 모든 파일이 … 가상 테스트 자료임을 확인합니다").
   2. Set the role to **"참고 문서"**.
   3. Click "파일 선택" and select the **22** packet files, which are all except `A-16g-wf-let-01.docx` and `A-16h-wf-ho-02.docx`.
   4. Click "업로드".
3. **Upload the templates.**
   1. Tick the confirmation box again; each batch needs it.
   2. Set the role to **"대상 서식(빈 양식)"**.
   3. Select `A-16g-wf-let-01.docx` and `A-16h-wf-ho-02.docx`.
   4. Click "업로드".
4. **Check the file list.** "업로드한 문서" should show 24 files. Tell Claude Code "Experiment 1 case uploaded". It checks names, roles and hashes read-only and confirms.
5. **Run 1, the letter.**
   1. In "작업 시작", set "작업 종류" to **"사용자 지정 요청"**.
   2. Paste the whole of `letter-instructions.txt` into "요청 내용".
   3. Under "사용할 문서", untick **`A-16h-wf-ho-02.docx`**. 23 files stay ticked, including `A-16g-wf-let-01.docx`.
   4. Click "작업 시작", check the confirmation, and click "확인하고 유료 실행".
6. **Wait for the gate.** When the run completes, tell Claude Code and wait for its gate result.
7. **Run 2, the handoff.**
   1. Set the task to "사용자 지정 요청" again.
   2. Paste `handoff-instructions.txt`.
   3. Untick **`A-16g-wf-let-01.docx`**. 23 files stay ticked, including `A-16h-wf-ho-02.docx`.
   4. Start and confirm.
8. When it completes, tell Claude Code and wait for the gate.

## Experiment 2: Standalone Review (one run)

**Starts only after:**
- both Experiment 1 gates pass;
- Claude Code confirms that the owner-only reference path, SHA-256 and freeze timestamp, and the Grok evaluation's preservation details, are recorded.

1. **Create a separate case.** Under "새 케이스", enter `Document Review 01` and click "만들기".
2. **Upload everything as references.**
   1. Tick the confirmation box and set the role to **"참고 문서"**.
   2. Select all **24** packet files, including both templates, and upload.
   3. Tick the box again, keep "참고 문서", and select the **2** files in `documents-under-review\`. Upload.
   4. "업로드한 문서" should show 26 files, all labelled "참고 문서".
3. **Tell Claude Code "Review case uploaded"** and wait for its read-only check.
4. **Start the review.**
   1. Set the task to **"사용자 지정 요청"**.
   2. Paste the whole of `review-instructions.txt`.
   3. Leave **all 26** files ticked.
   4. Start and confirm.
5. **When it completes,** tell Claude Code. Do not open Judge or revision controls.

## After the runs

Claude Code captures and verifies the evidence, restores echo, and verifies the restored deployment. It then prepares, without any further model calls:
- the frozen review output and its mechanical checks;
- the blind bundle in `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-direct-evidence-blind\`, with the arm mapping in `C:\Users\user\Documents\Codex\2026-12-02\mira-task-a-owner-only\`.

You then run the independent evaluator sessions.
