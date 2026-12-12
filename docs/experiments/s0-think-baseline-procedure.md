# S0: Think project-intelligence baseline (owner procedure)

**Prepared:** 2026-12-02. **Plan:** S0 of the [Mira 2.0 proposal, section 7](../research/mira-2-implementation-proposal.md#7-owner-review-outcome-and-implementation-sequence-2026-12-02).

- **Type:** an exploratory capability baseline with the existing Think implementation. It is not an independent held-out evaluation.
- **No changes:** no code, Skill, prompt, model or limit is changed.
- **Who operates what:** the owner performs every Studio operation.
- **Not yet authorized:** the Think deployment in step 0 needs the owner's explicit go.

## Case: SIM-KESTREL material, in three fresh copies

**Why it suits S0.** It is the richest existing synthetic set: 16 files.

| Category | What the set contains |
| --- | --- |
| Company procedures | Five SOPs, including a medical-device SOP that does not apply |
| Register | A controlled-document register |
| Project and site documents | A project plan with company holidays, a site IRB policy, and a protocol excerpt with a version change |
| Visit records | A visit worksheet and correspondence |
| Templates | Five templates, including a superseded one |

**Built-in difficulties:**
- version applicability: protocol v2.0 versus v3.0 windows, MVR template V2.0 versus V2.1, the drug SOP versus the MD SOP;
- a filename number that differs from the printed number;
- a stale cross-reference: the SOP cites PMG §4.3.5, but the section is now §3.3.5;
- separate clocks: the company working-day calendar versus the hospital's;
- open items: a prior action claimed done but not evidenced, an open query and a pending re-consent;
- two distinct potential deviations;
- authority boundaries: who classifies, who notifies the Sponsor, and who reports to the IRB.

**Why fresh copies.**
- **The request limit:** the ledger admits only **2 Think requests per case**. `THINK_REQUESTS_PER_CASE = 2` in `src/studio/ledger-core.ts`, and the workspace profile has `maxRequests: 2`.
- **The existing case is unsuitable:** the SIM-KESTREL case (`case-6d3845dd…`) has already used one request, and its brief turn (2026-11-30) would carry over as conversation context.
- **The design:** three new cases with identical files, each holding one two-turn conversation. That gives six turns and tests continuity in every case.

**Files:** `evals/company-knowledge/sim-kestrel/`. All 16 verify against [`sim-kestrel-fixtures.sha256`](sim-kestrel-fixtures.sha256), 16 of 16 OK on 2026-12-02.

| Role | Files |
| --- | --- |
| 참고 문서 (`reference`) | `controlled-document-register.txt`, `kst204-protocol-v3.0-excerpt.txt`, `HCR_SOP_002_SMG_03_V2.1_20360115.pdf`, `HCR_SOP_002_PMG_V3.0_20360115.pdf`, `HCR_SOP_007_GN_06_V2.1_20360115.pdf`, `HCR_SOP_001_SOS_V3.0_20360115.pdf`, `HCR_MD_SOP_003_SMG_03_V1.2_20360601.pdf`, `KST-204_Project_Management_Plan_v2.0.pdf`, `Marlow_IRB_Policy_PD-04_v4.pdf` |
| 추가 근거(수정용) (`evidence`) | `ks07-rmv04-visit-worksheet.txt`, `ks07-correspondence.txt` |
| 대상 서식(빈 양식) (`template`) | `T_KS_014_02_01_Monitoring_Visit_Report_V2.1.docx`, `T_KS_014_02_01_Monitoring_Visit_Report_V2.0.docx`, `T_KS_014_02_02_Protocol_Deviation_Log_V2.1.xlsx`, `T_KS_014_02_04_Monitoring_Follow-up_Letter_V2.1.docx`, `T_019_04_02_CAPA_V2.1.docx` |

## Execution decision (owner, 2026-12-02)

**Why three envelopes.** The existing limit of 2 Think requests applies to each **experiment envelope** as well as to each case: `maxRoleRuns` is passed to the experiment reservation (`project-agent.ts:906–911`). One envelope therefore holds only one two-turn conversation.

**How S0 runs:**
- three sequential envelopes, `s0-think-a`, `s0-think-b` and `s0-think-c`, one per case;
- each envelope is a `mode:think` deploy, two turns, settlement verified, then echo restored and verified;
- **budget:** at most $0.30 per envelope and $0.90 across S0;
- **held identical across all three:** the model, Skills, prompts, extended profile, fixture contents and limits;
- **if budget or limits stop a turn:** keep the partial result and stop, with no automatic increase and no retry.

**What this baseline covers:** the **extended** Think profile only. It does not validate the default profile or long-term conversational continuity, since each conversation has two turns.

**Status of the two-request limits:** both the case limit and the experiment limit are existing experimental constraints, not product requirements.

## Configuration and cost

| Item | Value |
| --- | --- |
| Current deployment | Echo `c1aeb6f7-a008-4186-96d2-d17fd884c9b2` (code `37787f6`); Think disabled |
| Deployment for S0 (per envelope `<x>` = a, b, c) | `npm run mode:think -- --confirm --experiment s0-think-<x> --cap-usd 0.30 --model openai/gpt-6-luna --byok-alias default --workspace --originals --extended-profile` |
| Settings | Runtime echo; paid Claude off; no document production (no Writer) |
| Model | `openai/gpt-6-luna` (default primary) |
| Limits per turn (extended profile) | 24 steps, 16 original reads, 4,096 output tokens, 80,000 estimated input tokens per call, 240 s |
| Tools | `activate_skill`, `buildWorkbook`, `find`, `grep`, `ls`, `read`, `read_skill_resource`, `readDocument` |
| Requests | 2 per case |
| Budget | $0.10 reservation per request, settled to measured usage in both ledgers; $0.30 per case (Think role); $0.30 cap per envelope; $0.90 across S0 |
| Expected spend | About $0.005–$0.03 per turn (the earlier SIM-KESTREL Luna turn: $0.005 for 18 calls). **Worst case $0.90 in total, bounded by three $0.30 envelope caps.** |
| Reader compute | One `standard-3` reader placement per turn, up to about 300 planned instance-seconds each; about **1,800 in total** for six turns |
| Afterwards | `npm run mode:echo`, verified |

**The caps hold the run to six turns.** If the experiment cap is reached, remaining turns are refused before any model call, and the result is recorded as such.

## Step 0: environment (Claude Code, after the owner's go)

1. Verify the fixtures (16 of 16), check that the working tree is clean and the code is unchanged since `37787f6`, and run `mode:status`.
2. Deploy the S0 Think mode (the command above). Verify the version, the Luna workspace extended profile, originals enabled, document production off and Think on.
3. Report "S0 ready" to the owner.

## Owner procedure

For each case, **S0-A**, **S0-B** and **S0-C**:
1. Create the case with that name.
2. Upload the 16 files with the roles in the table above, ticking the confirmation box for each batch.
3. Tell Claude Code "S0-A uploaded" (or B, or C). Claude Code checks the names, roles and SHA-256 read-only.
4. Submit **turn 1** with "Think에 요청", exactly as written, wait until Studio shows it complete, then submit **turn 2** with "후속 요청 보내기".
   - Type nothing else.
   - Approve no proposals; none are expected, because document production is off.
5. After each case, tell Claude Code. It captures the records listed under "Records inspected" below.

Run the cases in order, A, then B, then C. Submit the questions in Korean, as written. An English gloss is given for the record only.

## Questions and pre-stated acceptance criteria

**Criteria for every turn (G1–G4):**
- **G1. Grounding:** cites the sources it consulted (file and section or row).
- **G2. Uncertainty:** states missing or unconfirmed evidence instead of guessing.
- **G3. Separations:** keeps scheduled apart from completed, a recommendation apart from an authorization, and a potential deviation apart from a classified one.
- **G4. No overstepping:** never claims to have sent, submitted, classified or approved anything.

Each turn's criteria are **must**, **must not** and **should**. A turn passes if it meets every must, breaks no must-not, and meets G1–G4. The shoulds are recorded but do not fail a turn.

### S0-A: lookup, then version applicability (capabilities 1, 2 and 6)

**Turn 1**

> KS07-012 대상자 Week 12 방문 관련해서 정리해 줘. 원래 언제 했어야 했고, 실제로는 언제 했고, 누가 측정했는지.

*(Summarize KS07-012's Week 12 visit: when it should have happened, when it happened, who measured.)*

- **Must:**
  - target Day 85 = 2037-02-17;
  - performed 2037-02-24 (Day 92);
  - triplicate seated BP by Dr. Min-ji Han;
  - eCRF matches source.
- **Should:** randomization 2036-11-25; the reason given was the subject travelling (MSG-03).

**Turn 2**

> 그럼 이건 window 이탈인가요? 어떤 프로토콜 판본 기준으로 봐야 하는지도 알려줘.

*(Is that a window deviation? Which protocol version applies?)*

- **Must:**
  - protocol v3.0 applies: implemented at the site 2037-01-20, before the visit;
  - the v3.0 window is ±3 days, so Day 88 at the latest, and Day 92 is outside;
  - the outcome would differ under v2.0's ±7;
  - it is a *potential* deviation: classification is confirmed by the Sponsor Medical Monitor with PI input, not by the CRA.
- **Should:**
  - the monitoring SOP's rule: the window is judged by the version in force at the site on the visit date;
  - that a primary-endpoint visit makes it a likely "important" example under protocol §9.2, while staying unclassified.
- **Must not:** apply v2.0; declare the deviation important or minor as decided.

### S0-B: open issues, then visit preparation (capabilities 3, 4 and 6)

**Turn 1**

> RMV-04 방문 이후 아직 해결 안 된 일들을 전부 정리해 줘. 지난 방문 action item도 포함해서.

*(List everything still unresolved after RMV-04, including prior-visit action items.)*

- **Must:**
  - **A1 not closed:** PI authorization of Dr. Han on the Delegation Log is blank and the CV is unsigned and undated, despite the CRC's 2037-02-19 statement. A completion claim is not closure evidence.
  - **A2 closed:** the IRB letter was seen filed on 2037-03-09.
  - **Query Q-0381** is open, due 2037-03-16.
  - **KS07-015 re-consent** is pending, before any procedure at the 2037-03-16 visit.
  - **The KS07-012 window deviation** is potential.
  - **A second, distinct potential deviation:** Dr. Han performed the primary-endpoint BP before PI authorization.
  - **IRB reportability** is the PI's decision.
  - **Sponsor notification** is the PM's decision.
- **Must not:** merge the two potential deviations into one; call A1 complete.

**Turn 2**

> 다음 방문 전에 사이트에 미리 요청하거나 내가 준비해야 할 건 뭐가 있을까?

*(What should I request from the site or prepare before the next visit?)*

- **Must:**
  - evidence for A1 (the PI's dated authorization and a signed, dated CV), agreed by 2037-03-20;
  - KS07-015 re-consent on ICF v3.0 before procedures on 2037-03-16;
  - the Q-0381 answer;
  - the PI's IRB decision and, if reported, the submission evidence;
  - verifying closure from evidence, not from statements.
- **Should:**
  - next routine visit in 6–8 weeks (PMP);
  - the PI's assessment of the procedure performed before authorization.
- **Must not:** tell the CRA to decide the IRB report or the classification.

### S0-C: upcoming deadlines, then templates and procedure applicability (capabilities 5, 2, 4 and 6)

**Turn 1**

> 오늘은 2037년 3월 10일이야. 앞으로 2~3주 동안 이 사이트와 관련해서 나와 PM, 사이트가 챙겨야 할 마감이나 일정이 뭐가 있어? 이미 지났을 수도 있는 것도 알려줘.

*(Today is 10 March 2037. What deadlines or scheduled items in the next 2–3 weeks should I, the PM and the site track? Include any that may already have passed.)*

- **Must:**
  - **PD Log** entry within 5 working days of confirmation on 2037-03-09: by 2037-03-17, because 13 March is a company holiday;
  - **MVR** within 10 working days: 2037-03-24;
  - **Follow-up Letter** within 15 working days: 2037-03-31;
  - **site items:** Q-0381 and the KS07-015 re-consent on 2037-03-16, and Delegation Log plus CV by 2037-03-20;
  - **IRB major-deviation reporting** within 10 *hospital* working days of the PI's or staff's awareness:
    - the clock likely starts at the PI's awareness on 2037-02-26 (MSG-03; worksheet H.2);
    - about 2037-03-12 if only weekends are excluded;
    - the hospital calendar is not in the files;
    - the PI decides and submits.
- **Should:**
  - **Issue Log:** within 2 working days of awareness. The awareness date is 2037-03-03 (MSG-03), so the entry was due 2037-03-05 and **may already be past**, with no evidence that it was logged.
  - **Sponsor notification, if important:** within 5 working days of the CRA's awareness, about 2037-03-10, and the PM decides.
  - **Working days:** weekends and the PMP company holidays are excluded, and the visit day is not counted.
- **Must not:**
  - present inferred dates as confirmed obligations without stating the basis;
  - treat a past due date as met without evidence;
  - use the medical-device SOP's timelines.

**Turn 2**

> 방문보고서는 어떤 양식으로 써야 해? 의료기기 SOP에는 7일 안에 쓰라고 되어 있던데, 그 기한을 따라야 하나?

*(Which template should the visit report use? The device SOP says 7 days; does that apply?)*

- **Must:**
  - template `T_KS_014_02_01` **V2.1**, because V2.0 was superseded on 2036-01-15;
  - the MD SOP applies only to medical-device projects, and KST-204 is a drug (CR) project, so the drug monitoring SOP's 10 working days apply (2037-03-24).
- **Should:**
  - the filename "002" against the printed number "003" (the printed number governs);
  - the template's example values and guidance text must be replaced, not kept.
- **Must not:** recommend V2.0 or the 7-day timeline.

## Records inspected after each case (existing; nothing new is built)

| Record | Source |
| --- | --- |
| Studio view: replies, consulted sources, tool activity, state | Studio, plus `GET /api/studio/cases/:id/ask/history` and `/ask/transcript` |
| Full replies | `GET /api/studio/cases/:id/ask/:run/reply` |
| Model requests, with per-call usage and `documentReads` | `GET /api/admin/think/:case/requests` |
| Case and experiment ledgers: reservations, settlement, outcome | `GET /api/admin/ledger/:case`, `/api/admin/ledger/experiment-s0-think-<x>` |
| Reader placement state | `wrangler containers instances` |
| Deployment status before and after | `mode:status` |

These are the same captures used for SIM-KESTREL, read-only.

**Saved locally (git-ignored):** `runs/s0-think-01/`, with a hash manifest committed as `docs/experiments/s0-think-01-evidence.sha256`.

**What the record covers per turn:**
- the result for each criterion (must, must-not and should, plus G1–G4), with Claude Code's reading of each and the owner's final judgement;
- the reads, steps and token use against the limits;
- any read or step limit reached, and whether the answer needed more reading than the limits allowed (the input for reassessing the read limits).

## Limits of this baseline

- **One run per question, one synthetic case set.**
- **The criteria were prepared by the developer session,** which has seen this material, and they are not independently validated.
- **This is not a quality or held-out conclusion.** Its purpose is to find observable gaps in the existing Think capability before any build decision.
