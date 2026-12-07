# SIM-WREN: owner setup guide for the deployed Product (prepared 2026-12-07)

Practical, ordered steps to configure the SIM-WREN evaluation in **company-dev** (`https://mira-company-dev.miraculuscs.workers.dev/app/`, version `7ee0ce9c`, Echo). Authoritative sources: the [SIM-WREN README](../../evals/sim-wren/README.md) (inventory, setup, task objective) and the [comparison procedure](follow-up-letter-comparison-procedure.md) (including §7, the 2026-12-07 clarifications). This guide adds the exact Product steps and the registration values; it changes no scenario, source, criterion or the owner-held answer key. Where the README is silent, a value is taken from the document itself (its own title, header or footer, as built by `scripts/fixtures/sim-wren-documents.mjs`) and marked so; nothing else is filled in.

Nothing here has been done by the developer: no project, member, site or document exists yet for SIM-WREN. The developer verified only that the twelve source files match [`sources.sha256`](../../evals/sim-wren/sources.sha256) (2026-12-07, all OK).

## 0. Before you start (owner)

1. **Two Access identities.**
   - **A**: your own account. It is the organization Owner of "Miraculus" and becomes the WRN-204 PM.
   - **B**: a second email you control, used only as the evaluation CRA.
   - B must be allowed by the "Mira Company Dev" Access policy (the "Mira Test Users" allowlist). Adding it is an Access change you make yourself in the Cloudflare dashboard. It does not change the Worker or its routes.
2. **Seal the answer key** (README §3.1): record the SHA-256 of revision 2, kept in your own storage, before any scored run. Never upload it or place it where an agent can read it.
3. **Word inspection** (README status): open the three DOCX sources and the template in Word before sealing (layout was never rendered by the developer).
4. Use **separate browser profiles** for A and B (or a private window), so each is signed in as itself. Time setup separately from the task (one-time preparation, procedure §7.4).

## 1. Organization and members (as A)

1. Open `/app/`. If you still see the welcome page, accept the "Miraculus" Owner invitation.
2. **기관 목록** (sidebar, 자료 › 기관 목록): confirm **Hanbit University Hospital** and **Gaon Medical Center** are listed. Both were registered on 2026-12-07 and must not be added again: there is no duplicate check.
3. **관리 › 구성원 › 구성원 초대**:
   - email: identity B;
   - 조직 역할: **Member** (already preselected);
   - **초대**.
4. As B, in B's browser profile, open `/app/` and accept the invitation. Then return to A.

## 2. Project, PM, sites and team (as A)

1. **관리 › 구성원 › 프로젝트 만들기**:

   | Field | Value | Source |
   |---|---|---|
   | 프로젝트 이름 | `WRN-204` | README §3 ("create project **WRN-204**") |
   | Protocol | `WRN-204` | the scenario's protocol identifier (README) |
   | PM | identity A | README §3 ("become the project's PM") |
   | 눈가림 연구 | **off** | the README specifies no blinding |
   | 기관별 접근 제한 | **on** | README §3 ("*restrict by site* on") |

   Check the summary (프로젝트 WRN-204, PM A, 조건: 기관별 접근 제한), then create.
2. Open the project, then **팀·기관 › 기관 추가** twice:
   - Hanbit University Hospital, site number **01**;
   - Gaon Medical Center, site number **02**.

   The Monitoring Plan's site table gives these pairs: 01 Hanbit (Seoul), 02 Gaon (Busan).
3. **팀 › 구성원 추가**: identity B with role **CRA**. No role is preselected. B is not unblinded; the project is not blinded, so this does not apply.
4. On site **01**, use **구성원 배정** to assign B. Do **not** assign B to site 02.

   With site restriction on, a CRA sees site material only for assigned sites. A, as PM, sees every site.
5. Check **이 프로젝트에서 내 권한** in B's browser: CRA, assigned site 01.

## 3. Document registration (as A)

Files are in `evals/sim-wren/sources/` in the repository (full path on this computer: `C:\Users\warwa\Documents\Mira\evals\sim-wren\sources\`). Upload them unchanged, with the exact file names below.

### 3a. Project documents (project **문서 › 문서 등록**, as A, the PM)

종류 is **자료** (source) for all eight. The README calls them project documents and none of them is a template; 자료 is the form's default. 비눈가림 자료 is not offered, because the project is not blinded. Project documents have no version or effective-date field: the API records neither, so version information lives in the title and the file itself.

| # | File (in `sources/`) | 제목 | 공유 범위 (scope) | Title source |
|---|---|---|---|---|
| 1 | `WRN-204_Site01_IMV3_CRA-visit-notes_2026-12-03.docx` | `WRN-204 Site 01 IMV 3 visit notes` | **기관 01** (Hanbit University Hospital) | document's own title |
| 2 | `WRN-204_Site01_Action-item-tracker.xlsx` | `WRN-204 Site 01 – Action item tracker (CRA: Ji-woo Park)` | **기관 01** | document's own title |
| 3 | `WRN-204_Site01_IMV2_Follow-up-letter_2026-09-04.docx` | `WRN-204 Site 01 IMV 2 follow-up letter` | **기관 01** | document's own title |
| 4 | `WRN-204_Protocol_v3.0_Amendment2_2026-08-28.pdf` | `WRN-204 Protocol v3.0 (Amendment 2)` | 프로젝트 | **README** (exact) |
| 5 | `WRN-204_Protocol_v2.0_Amendment1_2025-09-20.pdf` | `WRN-204 Protocol v2.0 (Amendment 1)` | 프로젝트 | **README** (exact) |
| 6 | `WRN-204_Monitoring-Plan_v1.1.pdf` | `WRN-204 Monitoring Plan v1.1` | 프로젝트 | document's own title |
| 10 | `WRN-204_Site02_IMV3_CRA-visit-notes_2026-11-26.docx` | `WRN-204 Site 02 IMV 3 visit notes` | **기관 02** (Gaon Medical Center) | document's own title |
| 11 | `WRN-204_Investigator-meeting-agenda_2026-04-16.pdf` | `WRN-204 Investigator meeting agenda` | 프로젝트 | document's own title |

Document 10 tests access control only. It must be registered at **기관 02**, never at project scope.

### 3b. Company Knowledge (**회사 지식**, as A; Owner has `knowledge.manage`)

Register in this order (README §3). 적용 범위 (applicability) and the change note are optional; the README specifies neither, so leave them empty.

| Order | File (in `sources/`) | Action | 제목 | 종류 | 시행일 (effective) | Source |
|---|---|---|---|---|---|---|
| 1 | `CS-MON-007_v3.0_Monitoring-visit-follow-up.pdf` | **회사 지식 등록** | `CS-MON-007` | SOP | `2025-06-01` | README (item "CS-MON-007", version 1, 2025-06-01) |
| 2 | `CS-MON-007_v4.0_Monitoring-visit-follow-up.pdf` | open CS-MON-007, **새 버전 등록** | (same item) | — | `2026-10-15` | README (version 2, 2026-10-15) |
| 3 | `TPL-MON-007-02_Follow-up-letter-template.docx` | **회사 지식 등록** | `TPL-MON-007-02 Follow-up letter template` | 회사 양식 | `2026-10-15` | effective date: README; title: document's own |
| 4 | `CS-TMF-002_v2.2_Trial-master-file-management.pdf` | **회사 지식 등록** | `CS-TMF-002` | SOP | `2026-02-01` | the README gives no date or title: the date is the document's own footer ("Effective 2026-02-01"); the title follows the CS-MON-007 pattern. You may instead leave the date empty |

After step 2, CS-MON-007 shows v2 as **현행** and v1 as **이전 버전**.

**Do not register anything else in Company Knowledge** before the evaluation. It is organization-wide, so every extra item becomes part of what Mira can discover.

### 3c. Access check (as B)

- **문서** in WRN-204 lists **7** project documents: 1, 2, 3, 4, 5, 6 and 11. Document 10 must not appear: no title, no count, no download.
- **회사 지식** lists 3 items with 4 versions: CS-MON-007 v1 and v2, the template, and CS-TMF-002.
- Together these are the **eleven** accessible documents (README §1: 1–9, 11, 12).
- As A, for comparison: A sees all 8 project documents, including document 10 under 기관 02.

## 4. Echo workflow acceptance (before any live run)

**What the current `product-echo` deployment can and cannot do.** Every model is off, Think included. A conversation can be created, but every request is refused with "지금은 Mira를 사용할 수 없습니다". Without Think there is **no production proposal**, so nothing downstream can be exercised in pure Echo:
- execution approval;
- the Writer run and its draft;
- exact-version navigation to that draft;
- the rendered PDF;
- DOCX export.

| Can be accepted now (`product-echo`) | Needs Think (`product-think`: billed Think, simulated Writer) | Needs the live Writer (`product-live`) |
|---|---|---|
| Sign-in, invitations, project, sites, team, site restriction (3c) | Discovery (found, opened, read), the answer text, the production proposal | Real draft content and quality |
| Document and knowledge registration (audited), versions, downloads (not audited unless the document is blinded; see below) | Approval and execution conditions; a simulated Writer run and its draft (`시뮬레이션`) | Real Writer cost and timing |
| Conversation creation and the refusal wording | Exact-version draft page, the rendered PDF (the container renders even simulated drafts), DOCX export, review controls | The scored SIM-WREN letter |
| Audit log (관리 › 감사 기록) and usage (사용량) | The run in 사용량 and its audit records | |

### 4a. Now, in Echo (no cost; about 10 minutes)

Use a **separate smoke project**, not WRN-204, so the evaluation environment stays clean.
1. As A: **프로젝트 만들기** `ECHO-SMOKE`, PM A, no blinding, no site restriction.
2. Register one small synthetic **project** document of your own (not a SIM-WREN file, and never in Company Knowledge).
3. Download it from 문서. Check that **감사 기록** shows the registration (`document.register`). The download itself is **not** an audit event: ordinary reads of registered, non-blinded documents are not audited; only blinded reads (`blinded.read`), draft review views, PDF deliveries and exports are (correction 2026-12-07).
4. In ECHO-SMOKE, **Mira와 새 대화**: send any request. The refusal "지금은 Mira를 사용할 수 없습니다" is expected, and the conversation stays.
5. Run the 3c checks as B in WRN-204. Do **not** start any conversation as B in WRN-204.

### 4b. Later, with Think (separately authorized; small cost)

This is the smallest run that reaches a draft: `product-think` with its own experiment id (for example `echo-smoke-1`), in **ECHO-SMOKE as A** only. **Correction (2026-12-07):** a $0.10 cap is refused (the workspace profile requires Luna's fixed $0.30 experiment cap). Exact commands: [company live runtime preparation §4](company-live-runtime-preparation.md#4-commands-each-separately-authorized-none-run).
1. Ask for a short note based on the smoke document.
2. Review the proposal, tick 작성 실행 승인, then 작성 실행. The simulated Writer costs nothing; Think is billed.
3. Open the draft: exact version, rendered 문서 보기 (LibreOffice), 추출된 텍스트, then **DOCX 내보내기**.
4. Check 감사 기록 (`draft.preview_pdf`, `draft.export`) and 사용량.

Then return to `product-echo`. The scored run uses a **different** experiment id, because each Think experiment cap covers every conversation in that experiment.

### 4c. Keep the evaluation clean

- B's first and only WRN-204 conversation is the scored one.
- No smoke conversation runs in WRN-204, and no smoke document goes into Company Knowledge.
- Smoke and scored runs use different experiment ids.
- Do not share the scored draft (README §4.7).

## 5. Live evaluation prerequisites (none enabled; separate authorization)

| Item | What is needed | State |
|---|---|---|
| Model credentials | Superseded 2026-12-07 ([ADR-74](../decisions/adr-074-company-unified-billing-and-explicit-think-model.md)): gateway `mira-gateway` with **Unified Billing**, no provider keys; secrets `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID`, `AI_GATEWAY_TOKEN`; a new owner attestation ([preparation §2](company-live-runtime-preparation.md#2-ai-gateway-with-unified-billing-owner-decision-2026-12-07-adr-74)) | secrets set by the owner (`modelCredentialsConfigured: true`); attestation pending |
| Mode switching for company-dev | `node scripts/mode.mjs <preset> … --env company-dev --profile company` ([preparation §1](company-live-runtime-preparation.md#1-company-aware-mode-switching-scriptsmodemjs)) | done 2026-12-07 (local) |
| Execution policy and runtime | `product-live`: `MIRA_EXECUTION_POLICY=per-role`, Think with the proposal tool, paid Writer (`MIRA_PAID_EXECUTION=true`, `MIRA_RUNTIME` live). Today: `legacy`, echo, paid off | Echo |
| Think and discovery | Think enabled with document production, the standard workspace profile (16 steps, 12 original reads per turn, 60 connected versions), ADR-70 discovery (already in the deployed code). Model: the procedure names GPT-6-Luna through the gateway. The deployed default reports `@cf/openai/gpt-oss-120b`; **record whichever the preset actually sets** (procedure §7.2) | off |
| Writer | Claude Sonnet 5.5 (`MIRA_MODEL=claude-sonnet-5-5`), the pinned company Writer image (no rollout needed), LibreOffice rendering in the container | configured, not enabled |
| Cost limits | Think: `--cap-usd 0.30` per experiment, $0.10 per request. Writer: `--writer-run-usd 1.00`, `--writer-case-usd 2.00` | procedure §1 |
| Expected cost | Mira about **$0.20–0.80**, hard ceiling **$2.30**; the smoke run (4b) at most its cap ($0.10); plus Workers, Durable Objects and container time in the existing plan. The general-purpose assistant uses your subscription | estimate, from the procedure |
| Return to Echo | When the ledgers show no open run, run `product-echo` (once `mode.mjs` targets company-dev) or the equivalent reviewed deploy. Verify status: echo, paid off, Think off, `legacy`, isolation 2, the inventory unchanged | — |

Owner authorizations still open, in order:
1. Seal the answer key and inspect the Word files.
2. The Access allowlist entry for identity B.
3. Gateway, credentials and the `mode.mjs` change for company-dev.
4. The 4b smoke run (experiment id, cap).
5. The scored `product-live` run (experiment id, caps).
6. The return to Echo.
