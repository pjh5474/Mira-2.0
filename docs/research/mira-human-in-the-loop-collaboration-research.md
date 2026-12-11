---
cursor:
  subagentId: "bc-c75e7547-fb5a-5033-8329-14435bf104c8"
title: "Mira Human-in-the-Loop Project Q&A 협업 아키텍처 연구"
date_checked: "2026-12-11"
timezone_label: "Asia/Seoul"
scope: "RESEARCH ONLY — no implementation, deploy, credentials, paid inference, real clinical/company data, push, or repo edits"
packages_verified: "agents@0.34.1, @cloudflare/think@0.24.0 (npm ci from lockfile)"
related: "docs/mira-microsoft-365-integration-research.md (Teams findings reused, not re-verified)"
---

# Mira Human-in-the-Loop Project Q&A 협업 아키텍처 연구

**점검일:** 2026-12-11 (Asia/Seoul)  
**성격:** 연구 전용. 구현·배포·자격증명·유료 추론·실임상/회사 데이터·push·저장소 코드 변경 없음.  
**요청자:** JongHyun Park  
**목표:** Project Q&A를 사람↔사람 질문, AI 보조 답변, 선택된 AI 응답의 인간 검토까지 확장할 때, Cloudflare 네이티브(Workers / Durable Objects / Agents SDK / Think)만으로 가능한 **최소 실용 아키텍처**를 권고한다.

**라벨 규칙**

- **Verified:** 공식 URL 또는 설치 패키지/저장소 파일 경로·버전으로 직접 확인.
- **Assumption:** Mira 제품 판단이거나 문서만으로 확정 불가.
- **Recommendation:** 위 근거를 바탕으로 한 설계 권고(구현 지시 아님).

Teams Bot/SSO/Adaptive Cards/Graph 메시지 경로는 기존 보고서 [`mira-microsoft-365-integration-research.md`](./mira-microsoft-365-integration-research.md)의 Verified 결과를 재사용한다(재조사하지 않음).

---

## 0) Mira 현재 모델 요약 (근거)

| 영역 | 현재 as-built | 출처 | 라벨 |
|---|---|---|---|
| Product 대화 | **소유자 전용** private; 조직 admin·다른 멤버 불가 | `docs/features/conversations-and-think.md`; `OrganizationStore.conversationAccess` (`src/product/organization.ts`) | Verified |
| 스키마 | `conversations(user_id, case_id UNIQUE, …)`; `conversation_sources` | `src/product/organization.ts` MIGRATIONS | Verified |
| Think 세션 | Case ID = `ProjectAgent` DO 이름; native Think session에 메시지 보존 | `docs/architecture.md`; `ProjectAgent extends Think` (`src/agents/project-agent.ts`) | Verified |
| Ask | `POST …/ask` + idempotency `key`; UI 5초 폴링; `ask-status`로 복구 | `src/product/api.ts`; feature page | Verified |
| 인가 | 매 연산·delivery fence에서 membership/source 재검사; revocation → permanent lock | ADR-58/PF-03; `conversationAccess` / `agentAccess` | Verified |
| Evidence | `ev-NNNN` conversation-unique; 버전·digest 고정; 재읽기 시 live authz | ADR-85; `src/agents/evidence-reference.ts` | Verified |
| 공식 검토 큐 | `review_requests` + My/Project queues; 버전 가독성으로 필터; 알림 미구현 | `docs/features/review-and-approval.md` | Verified |
| Operational records / Contact Log | **Planned** (Slice 3); 다인 private conversation은 purge 선행 조건으로 기록됨 | `docs/features/operational-records.md` | Verified |
| 프론트 | 폴링·서버 권한 플래그; WebSocket 실시간 Product UI 아님 | `docs/features/product-frontend.md` | Verified |
| 지출 경계 | `getAIBinding()`만 metered `run`/`fetch`; booked request 없으면 추론 거부 | `src/agents/project-agent.ts` ~1281–1298 | Verified |
| 미구현 | multi-user conversations, session purge, notifications, Persistent Interactive Task Resolution | conversations / operational-records feature pages | Verified |

**핵심 제약 (Verified + Assumption):** 기존 Product conversation은 “나만의 Think 작업실”이다. 여기에 참여자를 붙이면 private AI history·tool payload·working memory가 구조적으로 노출될 위험이 크다. Slice 3도 “purge before genuine multi-user use”를 전제로 한다.

---

## 1) Cloudflare 네이티브 역량 매트릭스

| 역량 | 공식/패키지에서 확인된 사실 | Mira Q&A 적합도 | Confirmed vs Recommendation | 라벨 |
|---|---|---|---|---|
| DO 단일 스레드 + SQL | 인스턴스당 단일 스레드, 협력적 멀티태스크; SQLite 저장 | 스레드별 직렬화·트랜잭션에 적합 | **Confirmed** (플랫폼) | Verified — [What are Durable Objects?](https://developers.cloudflare.com/durable-objects/concepts/what-are-durable-objects/) (2026-12-11); Mira `OrganizationStore`/`CaseLedger` 동일 패턴 |
| Agent `setState` / State sync | 값 1개 SQLite 저장, hibernation 생존, 연결 클라이언트에 브로드캐스트; `validateStateChange` | 실시간 presence/unread 배지용; **대화 SoR로는 부적합**(전체 rewrite) | Confirmed API / **Recommendation:** 메타만 sync | Verified — [Store and sync state](https://developers.cloudflare.com/agents/agent-class/state/); `agents@0.34.1` `Agent.setState` (`node_modules/agents/dist/agent-routing-BSoZzNiP.d.ts`) |
| WebSocket / hibernation | `onConnect`/`onMessage`/`onClose`; idle hibernate; wake 시 startup 재실행; `connection.setState`는 **연결 로컬**(타 클라 미공유) | 선택적 실시간; 초기엔 폴링으로 충분 | Confirmed / Rec: Phase 2 | Verified — [WebSockets](https://developers.cloudflare.com/agents/agent-class/websockets/); 타입 `onConnect`/`onMessage` 동일 파일 |
| Sessions (Think persistence) | SQLite 메시지 트리; `appendMessage`, `getHistory({leafId})`, `getBranches`, `compact`, `search`; experimental | **private Think 전용**으로 유지; 공유 Q&A SoR로 쓰지 말 것 | Confirmed / Rec: 격리 | Verified — [Sessions capability](https://developers.cloudflare.com/agents/runtime/capabilities/sessions/); `agents@0.34.1` `sessions/index.d.ts`, `handle-zAzh0UW2.d.ts`; `@cloudflare/think@0.24.0` `Think.messages` / session APIs |
| Sub-agents / facets | `subAgent(cls, name)` → 자식 DO facet, 격리 SQLite, 부모 알람 공유; Mira는 ADR-84 specialist에 사용 | AI assist 자식용 가능하나 Q&A 스레드 SoR 불필요 | Confirmed / Rec: 기존 Think 경로 재사용 | Verified — [Sub-agents](https://developers.cloudflare.com/agents/agent-class/sub-agents/); 타입 `subAgent`; Mira `ProcedureSpecialist` |
| Jobs / alarms | Lifecycle가 단일 alarm 소유; `jobs.push` / `schedule`; `ctx.storage.setAlarm` 직접 호출 금지(Lifecycle 객체) | 리마인더·미읽음 digest·SLA | Confirmed | Verified — [Jobs and alarms](https://developers.cloudflare.com/agents/runtime/lifecycle/job-queue/) |
| Agent `queue()` | `cf_agents_queues`에 직렬 작업 | 팬아웃 알림·후처리 | Confirmed | Verified — [Agent internals](https://developers.cloudflare.com/agents/agent-class/internals/) |
| Email | `onEmail` / `replyToEmail` + Email Routing | 인박스 보조 채널(후순위) | Confirmed API / Rec: 선택 | Verified — 동일 internals 문서 |
| Workers Queues (플랫폼) | 별도 Cloudflare Queues 제품 | **불필요** — DO queue/alarm으로 충분 | Recommendation | Assumption (Native first) |

---

## 2) 조사 질문별 결론

### (1) 공유 human/AI 스레드 + 다인 접근 (Agents SDK / DO)

**Recommendation:** 공유 스레드는 **별도 Q&A Discussion 엔티티**(프로젝트 스코프)로 두고, 기존 private Think conversation과 분리한다.  
다인 접근 권한은 `OrganizationStore`의 기존 project membership + site/blinding `#canRead` 패턴을 재사용한다(문서 검토 큐와 동일).  
Agents SDK의 한 Agent에 여러 WebSocket을 붙이는 방식은 **실시간 UX 옵션**이지, 인가의 근거가 아니다 — 인가는 Worker/`OrganizationStore`가 결정한다. **Assumption** (제품 원칙: agents reason, software controls).

### (2) 기존 conversation/agent persistence로 private AI history 비노출 가능?

**Recommendation: 불가능에 가깝다 → 확장하지 말 것 (옵션 a 비권고).**  
Verified: Think session은 case DO SQLite에 user/assistant/tool 메시지를 트리로 보관한다. Product는 settled answered turn만 모델에 넣지만, **플랫폼에 세션이 남고 purge 미구현**이다(`deleteConversation` 주석; limitations). 참여자에게 Agent를 열면 `getHistory`/브랜치/compaction overlay까지 닿을 수 있다.  
공유해야 할 것은 **명시적으로 선택된 AI 답변 스냅샷 + evidence 참조**뿐.

### (3) 네이티브 WebSocket / state sync / 비동기 알림

| 단계 | 메커니즘 | 라벨 |
|---|---|---|
| Phase 1 (권장 시작) | HTTP + 기존 5초 폴링 패턴; My Workspace “확인할 일” 스타일 큐 | Recommendation (현재 Product와 동일 — Verified frontend) |
| Phase 2 | Q&A thread Agent(또는 경량 DO)에 WebSocket; `setState`로 unread/lastSeq만; 본문은 SQL | Recommendation |
| 비동기 알림 | DO `schedule`/`queue`로 digest; 이메일(`onEmail` 반대 방향은 Email Routing); Teams는 후순위 채널 | Confirmed APIs / Rec |

Push(FCM 등)는 Cloudflare Agents 기본 역량이 아님 → 새 인프라로 취급, **비권고**. Assumption.

### (4) 크로스 프로젝트 inbox / review-request 전달

기존 `review_requests` + `GET /reviews`가 **검증된 경량 큐 패턴**이다(가독성 필터, open-first, limit 200).

| 설계 | 평가 | 라벨 |
|---|---|---|
| **OrganizationStore에 Q&A 요청 인덱스** (권장) | review 큐와 동일 축; 크로스 프로젝트 My inbox는 SQL 조회로 충분; fan-out은 row insert(수신자당 또는 역할 기반 가시성) | Recommendation |
| Per-user Inbox DO | unread 핫패스에 유리하나 DO 수·동기화 비용↑; Phase 2 최적화 | Assumption |
| Per-project index only | 프로젝트 탭엔 충분; My Workspace 크로스뷰는 org store 쿼리 필요 | Recommendation: org store가 SoR |

Unread: `(user_id, thread_id, last_read_seq)` 테이블 + 카운트 쿼리. Fan-out 한도: 수신자 명시 목록 상한(예: 20) 또는 역할(`reviewer`/`pm`) 타깃 — **Assumption** (제품 한도). 대량 broadcast 금지.

### (5) 동시 인간 응답 + AI 기여 (ordering, idempotency, OCC, DO, AI cancel)

| 규칙 | 내용 | 라벨 |
|---|---|---|
| 직렬화 | 스레드 쓰기 경로는 **하나의 DO**(org store 트랜잭션 또는 thread DO)에서만 commit | Verified DO 단일 스레드 |
| Ordering | `seq` 단조 증가(스레드 내); `client_msg_id` idempotency (ask `key`와 동일 패턴) | Recommendation; ask key — Verified |
| OCC | `thread.version` / `expected_seq`; 충돌 시 409 + 재조회 | Recommendation |
| AI 턴 | **소유자의 private conversation**에서 booked Think turn만; `think_req` + `getAIBinding` 계량; 취소는 기존 abort/settlement; 공유 스레드에는 **완료 후 스냅샷만** append | Verified metering; Rec 경계 |
| AI 동시성 | 스레드당 AI assist 1 flight; 인간 메시지는 AI 중에도 append 가능하되 AI 스냅샷은 요청 `assist_id`에 귀속 | Recommendation |
| AI 권한 | AI 답변은 **제안**; 인간 채택/거절/수정만 authoritative (Judge·제안과 동일 원칙) | Verified 원칙 (AGENTS.md) |

### (6) 선택된 AI 응답 + version-specific evidence 공유

| 방식 | 평가 | 라벨 |
|---|---|---|
| **Snapshot (권장)** | 공유 시점에 reply text 복사본 + `citations[]`(`ev-ref`, versionId, sha256, location)를 Q&A 메시지에 고정. Private session id/tool/raw history 미포함 | Recommendation |
| Reference only | private conversation의 turn id만 가리키면 검토자가 conversationAccess에 막히거나, 우회 시 history 누수 | Assumption — 위험 |
| Evidence 재읽기 | 검토자 UI는 기존 `GET …/evidence/<ref>`와 **같은 Reader·live authz**로 재추출; 스냅샷에 versionId+sha256 없으면 거부 | Verified ADR-85 패턴; Rec 재사용 |

공유 행위는 audit(`qa.share_ai_reply` 등). 스냅샷에 없는 private turns는 절대 resolve하지 않음(인용 미해결과 동일 — Verified citation 규칙).

### (7)(8) Teams: 전달·회신·Adaptive Cards·링크 / Mira를 SoR로

기존 M365 연구(§5, §B) 재사용:

- Teams는 **외부 통신 인터페이스**; Contact Log/선택 수집 1차, Bot/Tab/Adaptive Cards 후순위.  
- Channel scope SSO **미지원** (Verified SSO overview — M365 보고서).  
- Adaptive Cards + deep link로 Mira Q&A thread 열기 가능(Learn: cards-actions, deep links — 2026-12-11 WebSearch).  
- Graph로 전체 Teams 대화를 Mira에 복제하지 말 것; **카드 액션/봇 회신 → Mira Q&A append**만.  
- Mira Q&A thread가 authoritative record; Teams 메시지는 provenance(`teamsMessageId`, `webUrl`)만 — **Recommendation**, M365 보고서 Assumption과 정합.

---

## 3) 옵션 비교

| 기준 | (a) 기존 Mira conversation 확장 | (b) 경량 Q&A discussion threads (private conversation 링크) | (c) Teams를 외부 통신 인터페이스(SoR 후보) |
|---|---|---|---|
| Private AI history 격리 | **취약** — session/purge 미비 | **강함** — 스냅샷만 공유 | Teams에 본문 상주 시 격리 실패 |
| 다인 인가·사이트/블라인딩 | conversationAccess가 owner-only라 전면 재설계 | review_requests와 같은 store 게이트로 최소 확장 | Graph/Teams ACL ≠ Mira blinding (이중 강제 필요) |
| 비동기 협업 | 가능하나 프라이버시 비용 큼 | **최적** — 큐+폴링부터 | Teams 알림은 강하나 SoR 아님 |
| 실시간 | Agent WS 가능하나 private Agent 공유 위험 | Thread DO/Agent에 WS 추가 가능 | Teams 네이티브 UX |
| AI 계량·취소 | 기존 think_req 유지되나 다인 트리거 경계 모호 | Assist는 소유자(또는 명시 actor) private case에서만 book | Teams에서 추론 트리거 시 게이트 우회 위험 |
| 인프라 | 최소처럼 보이나 **세션 모델 파괴** | OrganizationStore 테이블(+선택 thread DO); 새 메시징 플랫폼 없음 | Azure Bot 등 **추가** MS 인프라 |
| Operational records 정합 | Slice 3 “purge first”와 충돌 | Contact Log/Tasks와 병렬 가능; Q&A→승인 시 record로 승격 여지 | Contact Log 수집 경로와 혼동 가능 |
| Keep It Simple | 낮음 (권한·purge·UI 전면) | **높음** | 낮음(초기) |
| 판정 | 비권고 | **권고** | Phase 3+ 채널만 |

---

## 4) 권장 아키텍처 (비동기 우선, 실시간 선택)

```
[사람 A] --HTTP ask/reply--> [Worker + Access]
                               │  authorize (org membership, project role, site/blinding)
                               ▼
                    [OrganizationStore DO]  ← SoR for Q&A threads, posts, inbox rows, unread
                               │  optional link: conversationId / assistRunId (opaque)
                               │
         ┌─────────────────────┼─────────────────────┐
         ▼                     ▼                     ▼
 [Private ProjectAgent]   [Reviewer UI]        [My Workspace inbox]
  Think booked turn         snapshot only         cross-project open Q&A
  → selected snapshot ──► Q&A post (AI, proposed)
                               │
                    Phase 2: optional QaThread Agent (WS + setState meta)
                    Phase 3: Teams Bot/Card → append to same Q&A SoR
```

### 4.1 최소 데이터 모델 스케치 (구현 코드 아님)

**Assumption / Recommendation** — 이름만 스케치.

- `qa_threads`: `id`, `project_id`, `title`, `status`(`open`|`resolved`|`locked`), `created_by`, `created_at`, `updated_at`, `version`(OCC), optional `site_id`/`blinded`, optional `source_conversation_id`(링크만, 권한 부여 아님)
- `qa_participants` 또는 역할 타깃: `thread_id`, `user_id` | `role`, `added_by`
- `qa_posts`: `id`, `thread_id`, `seq`, `author_type`(`human`|`ai_snapshot`|`system`), `author_user_id?`, `client_msg_id`, `body`, `created_at`, `assist_id?`
- `qa_ai_snapshots`: `assist_id`, `source_conversation_id`, `source_run_id`, `reply_text`, `model?`, `created_at` — **세션 메시지 전체 없음**
- `qa_evidence_pins`: `assist_id`|`post_id`, `version_id`, `sha256`, `location`, `ev_label`, `text_sha256?`
- `qa_review_requests`: `id`, `thread_id`, `post_id`(검토 대상 AI 스냅샷), `requested_by`, `status`, `decided_by`, `note` — draft `review_requests`와 동형
- `qa_reads`: `user_id`, `thread_id`, `last_read_seq`

AI 제안 상태: `proposed` → 인간 `accepted` | `rejected` | `edited`(편집본이 새 human post). AI alone never authorizes.

### 4.2 동시성·인가 규칙 (권고)

1. **Software controls:** 모든 읽기/쓰기 전 `OrganizationStore` 재검사; delivery fence 유지.  
2. **AI는 제안만;** 채택은 attributable human act.  
3. **Snapshot boundary:** 공유 버튼/요청이 있을 때만 스냅샷 생성; private history API 없음.  
4. **Evidence:** pin된 version+sha256만; 재읽기는 검토자 live `#canRead`. 불가 시 unavailable.  
5. **Spend:** AI assist는 기존 `ProjectAgent.getAIBinding` + booked `think_req`만; 공유 스레드 DO는 모델 호출 금지.  
6. **Idempotency:** `client_msg_id` / assist key; 중복 409 또는 동일 결과.  
7. **Lock:** 소스 권한 상실 시 thread lock 또는 해당 pin 비가시 — conversation lock 철학과 정합(세부 정책은 열린 질문).

### 4.3 단계적 시퀀스

| Phase | 내용 | 의존 |
|---|---|---|
| **P0** | 제품 범위 확정: 질문 유형, 참여자 모델, AI assist 트리거(누가 비용 부담), Teams 여부 | 소유자 |
| **P1** | Org-store Q&A threads + human posts + My/Project inbox + 폴링 UI; AI 없음 | P0 |
| **P2** | Private conversation에서 AI assist → **선택 스냅샷**을 Q&A에 게시; evidence pins; 인간 채택/거절 | P1, Think 게이트 |
| **P3** | Q&A review_requests(선택 AI 응답 검토) — draft review 큐 UX 재사용 | P2 |
| **P4** | 선택적 WebSocket/`setState` unread | P1+ |
| **P5** | Teams: Adaptive Card + Mira deep link; 회신→Q&A append; Mira SoR 유지 | M365 S3/S6 계열; 별도 승인 |

새 메시징 플랫폼·별도 agent runtime·Cloudflare Queues 필수화·conversation multi-user화는 하지 않음.

---

## 5) Mira 원칙과의 정합

| 원칙 | 적용 |
|---|---|
| Agents reason; software controls | Think는 초안; 인가·스냅샷·큐는 store/Worker |
| AI proposals never authorize | `qa_ai_snapshots`는 proposed; human decision만 닫음 |
| Human decision authority | 검토·채택·거절·편집 |
| Keep It Simple / Native first | review_requests·폴링·DO SQL 재사용; State는 메타만 |
| Spending boundary | assist만 metered binding; 공유 경로 추론 없음 |
| Evidence & Accountability | version-pinned pins + audit; Teams는 provenance |

---

## 6) 열린 질문

1. Q&A 참여자: 명시 초대 vs 프로젝트 역할(예: 모든 `reviewer`)? 사이트 제한 시 스레드 `site_id` 필수인가?  
2. AI assist 비용·한도: 질문자 대화 예산 vs 별도 project envelope?  
3. 스냅샷 보존 기간과 private session purge(Slice 3) 선행 관계?  
4. AI 스냅샷 채택이 Operational Record(commitment/issue)로 승격되는가, 별도인가?  
5. Thread lock 정책: 소스 하나라도 권한 상실 시 전체 lock vs pin 단위 비가시?  
6. Teams Phase를 P1과 병렬할 제품 우선순위인가, Mira-only 안정화 후인가?  
7. 실시간(P4)이 CRA 워크플로에 실제 필요한가, 비동기 큐만으로 충분한가?  
8. Viewer/Contributor 역할의 Q&A 읽기·쓰기 매트릭스?  
9. 동일 evidence를 여러 스레드에 핀할 때 Reader 감사·블라인딩 이벤트 폭주 한도?  
10. `setState`에 임상 본문을 절대 넣지 않는다는 하드룰을 ADR로 고정할 것인가?

---

## 7) 한 줄 권고

**Recommendation:** (b) 경량 Q&A discussion threads를 OrganizationStore SoR로 두고, private Think conversation은 AI 초안 생성에만 쓰며, 선택된 응답·evidence 스냅샷만 공유한다. 비동기 inbox/폴링을 먼저 하고, WebSocket과 Teams는 Mira Q&A를 권위 기록으로 유지한 채 나중 채널로 둔다. (a)와 Teams-as-SoR (c)는 프라이버시·이중 ACL·인프라 비용 때문에 기각다.

---

## 출처 인덱스

**Mira (Verified):**  
`/agent/repos/Mira-2.0/docs/features/conversations-and-think.md`, `operational-records.md`, `review-and-approval.md`, `projects-sites-and-team.md`, `product-frontend.md`, `docs/architecture.md`, `docs/handoff.md`(start-here), `AGENTS.md`/`CLAUDE.md` 하드룰, `src/product/organization.ts`, `src/product/api.ts`, `src/agents/project-agent.ts`, `src/agents/evidence-reference.ts`, `src/agents/native-context.ts`

**Packages (Verified):** `agents@0.34.1`, `@cloudflare/think@0.24.0` under `/agent/repos/Mira-2.0/node_modules/`

**Cloudflare docs (Verified 2026-12-11):**  
https://developers.cloudflare.com/durable-objects/concepts/what-are-durable-objects/  
https://developers.cloudflare.com/agents/agent-class/state/  
https://developers.cloudflare.com/agents/agent-class/websockets/  
https://developers.cloudflare.com/agents/runtime/capabilities/sessions/  
https://developers.cloudflare.com/agents/runtime/lifecycle/job-queue/  
https://developers.cloudflare.com/agents/agent-class/sub-agents/  
https://developers.cloudflare.com/agents/agent-class/internals/

**Teams (reused Verified from M365 report + Learn deep links/cards 2026-12-11):**  
`/cursor/stores/bc-9f21a635-4430-45fc-8073-f1b8d538b10b/docs/mira-microsoft-365-integration-research.md` §5, §B;  
https://learn.microsoft.com/en-us/microsoftteams/platform/task-modules-and-cards/cards/cards-actions  
https://learn.microsoft.com/en-us/microsoftteams/platform/concepts/build-and-test/deep-link-teams
