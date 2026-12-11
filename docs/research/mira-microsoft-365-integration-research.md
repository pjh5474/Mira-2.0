---
cursor:
  subagentId: "bc-9d160112-a1e0-57cd-84d9-cfd132c40fe1"
title: "Mira ↔ Microsoft 365 (SharePoint / Teams) 통합 아키텍처 연구"
date_checked: "2026-12-11"
timezone_label: "Asia/Seoul"
scope: "RESEARCH ONLY — no implementation, deploy, credentials, paid inference, or real clinical data"
sources_policy: "Official Microsoft Learn / Developer Blog / Tech Community and Cloudflare Developers docs; installed agents@0.34.1 package inspected offline"
---

# Mira ↔ Microsoft 365 통합 아키텍처 연구

**점검일:** 2026-12-11 (Asia/Seoul)  
**성격:** 연구 전용. 코드·배포·자격증명·유료 추론·실제 임상/회사 데이터는 다루지 않음.  
**Mira 맥락:** Cloudflare Workers/DO, Agents SDK + Think, R2, AI Search(hybrid), 원본 Reader + 버전 고정 evidence citations, Document Workspace. Contact Log → Issue/Action/Decision/Timeline 예정. Enterprise connectivity는 계획만 존재([`docs/features/irb-watch-and-connectivity.md`](file:///agent/repos/Mira-2.0/docs/features/irb-watch-and-connectivity.md): read-only NAS connector 등). SharePoint/Teams는 그 계열의 공식 저장소·협업면으로 취급.

**라벨 규칙**

- **Verified:** 직접 확인한 공식 URL + 점검일.
- **Assumption:** Mira 제품 판단 또는 문서만으로 확정 불가.
- **Conflict:** 공식/준공식 문서 간 불일치.
- **Unverified:** 공개 문서만으로는 확인 못 함(테넌트·계약·실측 필요).

---

## 1) 역량·성숙도 매트릭스

| 영역 | 역량 | 성숙도 (공개 문서 기준) | Mira 적합도 | 라벨 |
|---|---|---|---|---|
| Graph SharePoint 읽기 | site/library/folder/file 탐색, 콘텐츠 다운로드 | **GA** (Graph v1.0) | 원본 레지스트리·Reader의 1차 경로 | Verified — [driveItem list versions](https://learn.microsoft.com/en-us/graph/api/driveitem-list-versions?view=graph-rest-1.0), [download version](https://learn.microsoft.com/en-us/graph/api/driveitemversion-get-contents?tabs=http&view=graph-rest-1.0) (2026-12-11) |
| Selected 권한 | `Sites.Selected`, `Lists.SelectedOperations.Selected`, `ListItems.SelectedOperations.Selected`, `Files.SelectedOperations.Selected`; role `read`/`write`/`owner`/`fullcontrol`; delegated + application | **GA** | 최소권한 앱·사이트 바인딩에 필수 | Verified — [Selected permissions overview](https://learn.microsoft.com/en-us/graph/permissions-selected-overview) (2026-12-11) |
| 역사 버전 바이트 | `GET …/items/{id}/versions/{version-id}/content` | **GA** | Mira immutable version + SHA-256에 직접 대응 | Verified — 위 download version 문서 |
| 버전별 해시 | `driveItemVersion`에 `file.hashes` 없음; 현재 아이템만 quickXorHash 등 | **제한** | Mira가 다운로드 후 SHA-256 계산 필요 | Verified (리소스 스키마) — [driveItemVersion](https://learn.microsoft.com/en-us/graph/api/resources/driveitemversion?view=graph-rest-1.0); Unverified (실측) GitHub SDK 이슈 논의 |
| Delta sync | `driveItem: delta`, 삭제 facet, 최신 상태만 | **GA** | 폴더 단위 동기화·폐기 감지 | Verified — [delta](https://learn.microsoft.com/en-us/graph/api/driveitem-delta?view=graph-rest-1.0) (2026-12-11) |
| Change notifications | drive folder 구독(ODB는 root만 등 제약); `prefer: includesecuritywebhooks`로 권한 변경; lifecycle `reauthorizationRequired` | **GA** (제약 있음) | 이벤트 드리븐 신선도; 단독 증거 소스로는 부적합 | Verified — [Create subscription](https://learn.microsoft.com/en-us/graph/api/subscription-post-subscriptions?view=graph-rest-1.0), [lifecycle events](https://learn.microsoft.com/en-us/graph/change-notifications-lifecycle-events) (2026-12-11) |
| Teams 메시지 읽기 (대화 단위) | `/teams/…/channels/…/messages`, `/chats/…/messages` (delegated) | **GA** | 사용자 선택 수집·Contact Log에 적합 | Verified — permissions reference / chat APIs (2026-12-11) |
| Teams export (`getAllMessages` 등) | application-only; 광범위 | **GA**이나 민감·보호 성격 | 임상 프로젝트에는 과도; 초기 비권장 | Verified (API 존재) — [Teams payment/licensing page historically](https://learn.microsoft.com/en-us/graph/teams-licenses); **Conflict** 아래 요금/보호 API |
| Teams RSC | `ChannelMessage.Read.Group`, `ChatMessage.Read.Chat`, transcript/recording RSC 등; 설치 범위로 한정 | **GA** | 프로젝트 Team에 앱 설치 시 최소 범위 모니터링 | Verified — [RSC](https://learn.microsoft.com/en-us/microsoftteams/platform/graph-api/rsc/resource-specific-consent) (2026-12-11) |
| Teams → Mira UI | Bot/ME SSO, tabs, Adaptive Cards | **GA** (봇 SSO: 1:1·그룹; **채널 스코프 SSO 미지원**) | 2차 인터페이스; Cloudflare Access와 병행 설계 | Verified — [Teams SSO](https://learn.microsoft.com/en-us/microsoftteams/platform/bots/how-to/authentication/bot-sso-overview) (2026-12-11) |
| Work IQ remote MCP | `https://workiq.svc.cloud.microsoft/mcp`; A2A/REST/MCP; delegated only; Copilot Credits 소비 | **API GA 발표 2026-06-16** | 검색·요약 보조 가능; **증거 SoR 아님** | Verified — [Work IQ overview blog](https://devblogs.microsoft.com/microsoft365dev/work-iq-production-ready-intelligence-for-every-agent/) (2026-06-02), [API overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/api-overview), [permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions) (2026-12-11) |
| Work IQ SharePoint tools | 60+ SharePoint ops via `search_paths`/`get_schema`/`do_action`; `WorkIQ.Read` vs `WorkIQ.Act` | **Public preview** (2026-11) | 읽기만 쓸 경우에도 write 경로가 카탈로그에 존재 → 정책으로 차단 필수 | Verified — [SharePoint MCP tools blog](https://devblogs.microsoft.com/microsoft365dev/work-iq-sharepoint-mcp-tools/) (2026-11-06), [Tech Community](https://techcommunity.microsoft.com/blog/spblog/introducing-sharepoint-tools-in-work-iq/4569917) (2026-11-03) |
| Agent 365 BYO MCP | 외부 remote MCP 등록·관리자 승인 | **Preview** | Mira를 MS 에이전트에 노출하는 경로; 필수 아님 | Verified — [BYO MCP](https://learn.microsoft.com/en-us/microsoft-agent-365/admin/manage-byo-mcp-server) (2026-12-11) |
| M365 Copilot declarative agents + MCP | MCP 액션 | **GA** (2025-12 발표) | Mira MCP를 Copilot에 연결하는 별 트랙 | Verified — [Declarative agents with MCP](https://devblogs.microsoft.com/microsoft365dev/build-declarative-agents-for-microsoft-365-copilot-with-mcp/) (2025-12-15) |
| Cloudflare Agents MCP client | `addMcpServer`, OAuth (`DurableObjectOAuthClientProvider`), Streamable HTTP | **GA in SDK**; Mira pin **0.34.1** | Work IQ 등 remote MCP 소비 가능 | Verified — 패키지 `agents@0.34.1` (`package.json` / lockfile); [MCP client API](https://developers.cloudflare.com/agents/model-context-protocol/apis/client-api/), [OAuth guide](https://developers.cloudflare.com/agents/model-context-protocol/guides/oauth-mcp-client/) (2026-12-11); 패키지 경로 §C |
| Cloudflare `McpAgent` (서버) | DO 기반 MCP 서버 | **Deprecated**; `createMcpHandler` 권장 | 신규 Mira MCP 서버는 handler 경로 | Verified — `agents@0.34.1` `docs/mcp-servers.md` |

---

## 2) Graph API vs MCP 비교

| 기준 | Microsoft Graph (직접) | Work IQ remote MCP / SharePoint MCP tools |
|---|---|---|
| 목적 | 결정적 CRUD·동기화·버전 바이트 | 에이전트 친화적 검색·스키마 발견·작업 수행 |
| 인증 | Delegated 또는 Application (+ Selected grants) | **Delegated만**; application-only 미지원 — Verified [API overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/api-overview) |
| 최소권한 | Selected scopes + resource role `read` | `WorkIQ.Read` (읽기 도구 축소), `WorkIQ.Act` (변경), `WorkIQAgent.Ask`(**읽기+쓰기 포함** 설명) — Verified [permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions) |
| 버전 고정 원본 | `versions/{id}/content`로 바이트 확보 → Mira SHA-256 | 버전 도구는 preview 카탈로그에 포함되나, Mira 증거 계약에 맞는 해시·재현성은 **Graph로 검증하는 편이 안전** — Assumption |
| 권한 인식 | 토큰·Selected·사용자 교차; security webhooks | 호출자 SharePoint 권한으로 trim | Verified (양쪽 문서) |
| 비용 | Graph 일반 호출(Teams 요금은 Conflict); `assignSensitivityLabel`만 metered 목록 — Verified [metered list](https://learn.microsoft.com/en-us/graph/metered-api-list) | Copilot Credits 소비형; Copilot 라이선스와 분리 가능 — Verified Work IQ blog / API overview |
| Mira Think 결합 | Worker에서 Graph → R2 등록 → 기존 Reader/citations | Agents `addMcpServer`로 도구 노출 가능하나, Think 게이트·계량·권한과 별도 설계 필요 — Assumption |
| 원본 불변 보장 | 앱이 write permission을 아예 갖지 않으면 강제 가능 | SharePoint tools에 create/update/delete/recycle 포함; `WorkIQ.Act`/`Ask` 또는 테넌트 write 정책 실수 시 위험 — Verified SharePoint tools blog |

**결론 (Assumption, Native Capability First):**  
임상 증거·재현성·“SharePoint 원본을 절대 수정하지 않음”은 **Graph 읽기 전용 + Mira 레지스트리**가 주경로. Work IQ MCP는 **발견·탐색 UX**용 선택 계층이며, 인덱싱/citations의 SoR가 되면 안 된다.

---

## 3) 권장 통합 아키텍처 (Mira)

```
[Entra ID]
   │  delegated (선호) 또는 application + Sites.Selected(+read)
   ▼
[Mira Worker / connector DO]  ──read-only Graph──►  SharePoint / OneDrive
   │  download exact version → SHA-256 → R2
   │  register external identity (siteId, driveId, driveItemId, versionId, eTag/cTag, hashes)
   │  NEVER Sites.ReadWrite / Files.ReadWrite / WorkIQ.Act on production clinical path
   ▼
[OrganizationStore registry]  (기존 project / company knowledge 계약)
   │  live authz: project, site, blinding, role
   ▼
[Think] findDocuments / openDocument / readDocument / extractDocument
   │  AI Search = navigation aid only (기존 ADR-88 방향)
   │  citations = Reader가 읽은 pinned version (ADR-85)
   ▼
[Document Workspace / Contact Log / Timeline]  ← Teams 메시지는 구조화 기록으로 유입

선택 계층 (별도 게이트):
[Agents SDK addMcpServer] ──OAuth──► Work IQ MCP (WorkIQ.Read only)
   → 검색 힌트만; 바이트·증거는 다시 Graph 등록 경로

Teams UI (후순위):
Teams Tab / Bot (SSO where supported) → Cloudflare Access 세션 연계 → Mira Product
```

**설계 원칙 (Mira ADR-50/60/70/85와 정합, Assumption):**

1. **Connector는 레지스트리 확장이지 새 런타임이 아님** — IRB Watch 계획과 동일: 외부 identity·version·digest 보존, Mira 인가가 최종.
2. **온디맨드 등록 우선, 전체 미러 동기화는 나중** — CRA가 지정한 사이트/라이브러리/폴더 또는 파일만.
3. **인덱싱된 사본 ≠ 권한** — AI Search/캐시는 힌트; 매 읽기·인용은 live re-check (conversations revocation lock과 동일 패턴).
4. **M365 권한이 외부 AI 처리를 승인하지 않음** — Graph/Work IQ 접근 허용 ≠ OpenAI/Claude/Workers AI로 본문 전송 승인. 별도 DPA·테넌트 정책·블라인딩.
5. **Microsoft 인프라 최소화** — Bot Framework/Agent 365/Copilot Studio는 Teams UI 또는 MS 에이전트 노출이 필요할 때만. 데이터 경로의 Graph(+선택 Work IQ)면 충분.

---

## 4) 최소 유용 SharePoint 읽기 전용 통합

**목표:** 지정된 프로젝트 사이트(또는 라이브러리/폴더)에서 CRA가 고른 파일을 Mira 프로젝트 문서로 등록하고, Think가 기존 Reader로 읽게 한다.

### 4.1 Entra / 권한

| 항목 | 권장 | 라벨 |
|---|---|---|
| 모드 | **Delegated** `Sites.Selected` + 리소스 role **`read`** (사용자∩앱) | Verified Selected overview; 회사 정책 Assumption |
| 대안 | Application `Sites.Selected` + site `read` — 배치 sync용; 사용자 부재로 위험↑ | Verified |
| 더 좁게 | 라이브러리만: `Lists.SelectedOperations.Selected`; 파일/폴더: `Files.SelectedOperations.Selected` 또는 `ListItems.SelectedOperations.Selected` | Verified — 이름 확인됨 |
| 금지 | `Sites.ReadWrite.All`, `Files.ReadWrite.All`, Selected + `write`/`owner`/`fullcontrol` | Assumption (제품 하드룰) |
| 부여 API | Admin/owner가 `POST /sites/{siteId}/permissions` 등으로 앱에 role 부여; consent만으로는 접근 없음 | Verified |
| 상속 | list/item/file에 application permission 부여 시 inheritance break → unique permission 한도 주의 | Verified Selected overview |

Delegated `Sites.Selected` 지원: Verified — [SharePoint delegated Sites.Selected](https://devblogs.microsoft.com/microsoft365dev/sharepoint-now-supports-delegated-sites-selected-authentication/) (2024-02-09; 모델은 Selected overview에서 유지).

### 4.2 발견·다운로드·정체성

1. Site resolve → drive(s) → children / search.  
2. Item: `id` (driveItem), `parentReference`, `name`, `size`, `eTag`, `cTag`, `file.hashes` (있을 때), `lastModifiedDateTime`.  
3. Versions: `GET …/versions` → 특정 `version-id` content (302 preauth URL).  
4. Mira: 스트림 SHA-256 → R2 `org/…/d/…/v-…` → registry에 **external bindings** 저장.  
5. Citation/재현: Mira `versionId` + digest가 권위; SharePoint `version-id`는 provenance.

**주의 (Verified):** OneDrive/SharePoint는 이전 버전의 완전한 메타데이터를 보존하지 않을 수 있음; `driveItemVersion`에 hash 필드 없음 → **콘텐츠 무결성은 Mira 해시**.

### 4.3 동기화·폐기·권한 변경

| 메커니즘 | 용도 | 라벨 |
|---|---|---|
| Delta | 폴더 트리 최신 상태·삭제 | Verified |
| Subscriptions | root/folder `updated`; ODB Business는 root 구독 제약; security webhooks로 ACL 변경 | Verified Create subscription |
| Lifecycle | `reauthorizationRequired` 처리, 만료 갱신 | Verified lifecycle docs |
| Throttling | SharePoint 별도 한도 문서 참조; Graph Teams 표와 분리 | Verified [throttling](https://learn.microsoft.com/en-us/graph/throttling-limits) → SharePoint guidance 링크 |

권한 상실·삭제: 레지스트리에서 **readable=false / tombstone**; 대화는 기존처럼 lock. 인덱싱된 청크는 purge 또는 search 제외 — Assumption (구현 정책).

### 4.4 RAG

- **온디맨드:** 선택 파일만 Graph 다운로드 → 등록 → (옵션) AI Search 인제스트.  
- **지속 sync:** 승인된 라이브러리 delta + webhook.  
- 검색 히트는 **registry 재검증 후에만** Think에 노출 (기존 Knowledge RAG와 동일).

### 4.5 Work IQ를 이 최소 경로에 넣을까?

**넣지 말 것 (Assumption).** Preview SharePoint tools·소비 과금·write 표면·증거 SoR 불명확. 최소 경로는 Graph only.

---

## 5) 최소 유용 Teams 통합

**목표 (정보 소스):** 프로젝트 채널/채팅에서 CRA가 **선택한 메시지·스레드·첨부**를 Contact Log/Communications 초안으로 넣기.  
**목표 (인터페이스):** 나중 — Teams에서 Mira 대화/알림.

### 5.1 1차: 사용자 선택 수집 (권장)

| 항목 | 내용 | 라벨 |
|---|---|---|
| UX | 메시지 링크/딥링크 붙여넣기 또는 “이 메시지를 Mira로” | Assumption |
| API | Delegated: 해당 chat/channel message GET; attachments → SharePoint/OneDrive item이면 §4 경로 | Verified (메시지 API 존재) |
| 권한 | `ChannelMessage.Read.All`(delegated, admin consent) 또는 필요 최소; chat는 `Chat.Read` / `ChatMessage.Read` | Verified permissions reference |
| 보존 필드 | message id, chat/channel/team ids, webUrl, from, created/lastModified, edit markers, reply chain | Assumption (스키마 매핑) |
| 첨부 | 파일은 SharePoint 원본 등록; 인라인만 별도 해시 | Assumption |
| Transcript/recording | RSC `OnlineMeetingTranscript.Read.Chat` 등 또는 Graph meeting APIs — **별도 승인·민감도** | Verified RSC 표 |

자동 전수 모니터링·`getAllMessages` export는 **최소 통합에 포함하지 않음** (과권한·임상 블라인딩).

### 5.2 2차: RSC 앱 (프로젝트 Team 설치)

- Manifest에 `ChannelMessage.Read.Group` 등 **읽기만**.  
- 설치 범위 = 해당 team/chat만.  
- Change notifications on `chatMessage` + lifecycle (`subscriptionRemoved`는 Teams chatMessage 지원 — Verified lifecycle docs).  
- App-only RSC는 owner/admin 동의 — Verified RSC.

### 5.3 Teams API 요금 / protected — **Conflict**

| 출처 | 주장 | 점검 |
|---|---|---|
| [metered-api-list](https://learn.microsoft.com/en-us/graph/metered-api-list) | 2025-08-25부터 Teams API **더 이상 metered 아님**; billing 불필요. Metered 표에는 `assignSensitivityLabel`만 | Verified 2026-12-11 |
| [teams-licenses](https://learn.microsoft.com/en-us/graph/teams-licenses) | 여전히 `model=A`/`model=B`, seeded capacity, $/message 서술 (페이지가 허브로 깨지거나 구형 내용이 남을 수 있음) | **Conflict** — 2026-12-11 Fetch가 문서 허브로 변질; 검색 스니펫은 구 모델 유지 |
| [teams-protected-apis](https://learn.microsoft.com/en-us/graph/teams-protected-apis) | **404** | **Conflict/Unverified** — 보호 API 신청 절차 존속 여부 테넌트에서 실측 필요 |
| 3rd-party 요약 | 보호 API 게이트가 사라졌다는 주장 vs Elastic 등은 여전히 protected 언급 | Unverified — Mira는 **테넌트에서 403 실측** 전까지 “보호 검증 가능”으로 가정 |

**Assumption:** 최소 통합은 delegated 대화 단위 API + RSC로 가고, export/`Chat.Read.All` app-only는 보안 심사 후에만.

### 5.4 Teams → Mira 인터페이스 (후순위)

- **Personal/group bot SSO:** 지원. **Channel scope SSO: not supported** — Verified SSO overview.  
- Tab + Cloudflare Access 딥링크가 채널 UX에 더 단순할 수 있음 — Assumption.  
- Adaptive Cards로 Contact Log 제안 확인 — Assumption.  
- Bot Framework / Azure Bot 리소스는 UI 방향 선택 시에만 — Native Capability First.

---

## 6) 점진 구현 시퀀스

| 단계 | 내용 | 의존 | 비고 |
|---|---|---|---|
| **S0** | 합성 테넌트·합성 문서만; Entra 앱; Selected+read; Graph 탐색/버전 다운로드 PoC (구현은 별도 승인) | 소유자 승인 | 연구 다음 단계 |
| **S1** | SharePoint → Mira registry connector (읽기 전용, 온디맨드 파일); external id + SHA-256; UI “SharePoint에서 등록” | S0 | Document Workspace/프로젝트 문서와 결합 |
| **S2** | 폴더 단위 delta + (옵션) webhook; 삭제·ACL 변경 시 registry/index 무효화 | S1 | AI Search 재인제스트 정책 |
| **S3** | Teams 메시지 링크 → Contact Log 초안; 첨부 파일은 S1 | Contact Log 제품 슬라이스 | 자동 감시 없음 |
| **S4** | 프로젝트 Team용 RSC 읽기 앱 + 선택적 notifications | S3, 관리자 정책 | |
| **S5** | (옵션) Work IQ MCP `WorkIQ.Read`만; Think 도구로 검색 힌트; 증거는 S1 | Work IQ tenant enable + Credits | Preview SharePoint tools는 플래그 |
| **S6** | Teams Tab/Bot UI; Cloudflare Access 연계 | 제품 우선순위 | SSO 채널 한계 인지 |
| **S7** | (옵션) Mira MCP 서버(`createMcpHandler`) → Copilot/Agent 365 BYO | 거버넌스 | Mira **소비**와 반대 방향; 임상 쓰기 도구 금지 |

각 단계는 AGENTS.md 하드룰(배포·유료·실데이터)과 별도 소유자 승인.

---

## 7) 실회사 데이터 연결 전 기술 질문

1. **테넌트:** Work IQ enable 여부, Copilot Credits/예산, SharePoint MCP tools preview 허용 여부?  
2. **Selected 부여 운영:** 누가 site/list/file에 앱 `read`를 부여·회수하는가? 자동화?  
3. **Delegated vs Application:** 서비스 동기화에 app-only가 필수인가, 아니면 CRA OBO만으로 충분한가?  
4. **사이트 격리:** 시험/프로젝트당 SharePoint site 매핑, 사이트 스코프·블라인딩과 어떻게 교차하나?  
5. **버전 보존 정책:** SharePoint version retention이 Mira 재현 기간을 덮는가? 부족 시 Mira R2가 유일한 장기 사본인가(법적 허용)?  
6. **권한 변경 후 인덱스:** security webhook 실측, purge SLA, “인용은 가능하나 재읽기 거부” UX?  
7. **Teams:** 보호 API/모델 파라미터가 이 테넌트에서 여전히 강제되는가? (`/teams-protected-apis` 404 vs 403 실측)  
8. **Teams 범위:** 채널만? 그룹챗? 1:1? 외부/페더레이션 참가자?  
9. **회의 기록:** transcript/recording을 임상 기록으로 쓸 법적·SOP 근거와 보관 장소?  
10. **외부 AI:** Graph로 읽은 본문을 Workers AI / OpenAI / Claude에 보내도 되는가? 민감도 라벨·DLP·지역 제한? (**M365 권한 ≠ AI 처리 승인**)  
11. **데이터 상주:** Mira R2 리전 vs M365 테넌트 지역; EU/KR 요구?  
12. **Work IQ:** `WorkIQAgent.Ask`는 문서상 쓰기 포함 — 임상 경로에서 절대 금지할 것인가? 테넌트 write policy default-off 확인?  
13. **Snowflake/타사 가이드 vs MS Learn:** Work IQ에 Graph `Files.Read.All` 등을 **추가로** 요구하는 문서와, Claude 가이드의 “Graph mail/file/chat를 Work IQ 때문에 넣지 말라”는 문구 — **Conflict**. 테넌트에서 최소 스코프로 재검증 필요.  
14. **Cloudflare Agents:** Mira Think는 `@cloudflare/think`/`ProjectAgent` 경로 — `addMcpServer`를 Product Think에 붙일지, 별도 connector agent로 둘지? (SDK는 지원; 제품 게이트는 미설계 — Assumption)  
15. **감사:** Graph 호출·등록·AI 전송·Teams 수집의 audit 이벤트를 기존 OrganizationStore audit와 어떻게 맞출 것인가?

---

## A. SharePoint 읽기 전용 — 상세 메모

### A.1 Microsoft Graph vs Work IQ MCP vs 기타

| 옵션 | 역할 | 성숙도 |
|---|---|---|
| **Graph** | SoR 읽기, 버전 바이트, delta, webhooks | GA |
| **Work IQ MCP** | 에이전트 도구·권한 trim 검색/액션 | API GA; SharePoint tools **preview** |
| **SharePoint REST / CSOM** | 레거시; 신규 Mira에는 비권장 | Assumption |
| **Copilot connectors** | 외부→M365 인덱싱; Mira 방향과 반대 | 참고만 |

### A.2 안정 외부 정체성 (권장 바인딩 키)

`tenantId` + `siteId` + `driveId` + `driveItemId` + `sharePointVersionId` + Mira `contentSha256` + (가능 시) `eTag`/`cTag`/`quickXorHash`.  
버전 목록의 `id`는 서비스가 부여한 version id — Verified list versions.

### A.3 Mira 불변 규칙

앱 등록·Selected role·코드 경로 모두 **read-only**. Work IQ 사용 시 `WorkIQ.Read`만, 테넌트 Allow write actions off — Verified Tech Community / permissions. Restore version Graph API는 **사용 금지**(원본을 current로 되돌림) — Verified driveItemVersion methods.

---

## B. Teams — 상세 메모

### B.1 양방향

| 방향 | 최소 | 확장 |
|---|---|---|
| Teams → Mira | 메시지/첨부 선택 수집 → Contact Log | RSC + notifications; meeting artifacts |
| Mira → Teams | 딥링크·이메일 알림 | Tab, Adaptive Card, bot(@mention); channel SSO 한계 |

### B.2 앱 종류

Bots, message extensions, tabs, Adaptive Cards, agents — RSC가 설치 범위 권한의 중심. Agent 365/Copilot는 별 제품 트랙.

---

## C. MCP / 에이전트 생태계

### C.1 Work IQ

- Endpoint: `https://workiq.svc.cloud.microsoft/mcp` — Verified Foundry/Claude quickstarts.  
- Scopes: `WorkIQAgent.Ask`, `WorkIQ.Read`, `WorkIQ.Act` (모두 delegated, admin consent) — Verified permissions.  
- **Ask는 읽기 전용이 아님** (설명에 read and write) — Verified.  
- Licensing: Copilot Credits 소비; Copilot 라이선스와 독립 가능 — Verified June 2026 blog + API overview.  
- App-only 불가 — Verified.

### C.2 Cloudflare Agents SDK (`agents@0.34.1`) — 설치 패키지 인용

Lockfile/의존성: `/agent/repos/Mira-2.0/package.json` → `"agents": "0.34.1"`; `package-lock.json` resolved `agents-0.34.1.tgz`.  
워크스페이스에 `node_modules` 미설치 → 동일 버전 tarball을 `/tmp/agents-0341/package/`에 풀어 검사 (2026-12-11).

| 심볼/경로 | 내용 |
|---|---|
| `package/docs/mcp-client.md` | `MCPClientManager`, `Agent.addMcpServer()`, OAuth |
| `package/docs/mcp-servers.md` | `createMcpHandler`; **`McpAgent` is deprecated** |
| `package/dist/mcp/client/do-oauth-client-provider.d.ts` | `DurableObjectOAuthClientProvider`, `AgentMcpOAuthProvider` |
| `package/dist/index.d.ts` | `DurableObjectOAuthClientProvider` re-export |
| Exports | `./mcp`, `./mcp/client`, `./mcp/server`, `./mcp/do-oauth-client-provider` |

공식 문서: [Client API](https://developers.cloudflare.com/agents/model-context-protocol/apis/client-api/), [OAuth MCP client](https://developers.cloudflare.com/agents/model-context-protocol/guides/oauth-mcp-client/).

**Assumption:** Mira가 Microsoft 전용 인프라 없이 Work IQ MCP를 **소비**하는 것은 SDK 수준에서 가능(Entra 앱 + OAuth + remote URL). Agent 365 BYO는 Mira를 **노출**할 때만 필요(preview).

### C.3 Mira가 MCP를 소비 vs 노출

| | Mira consumes MS MCP | Mira exposes MCP to MS agents |
|---|---|---|
| 이점 | M365 검색/도구 재사용 | Copilot/Agent 365에서 Mira 워크플로 호출 |
| 비용/의존 | Work IQ Credits, tenant enable | Agent 365 preview 거버넌스, Copilot 배포 |
| 임상 위험 | 도구가 write 가능하면 원본 위험; 요약≠증거 | Mira 도구가 승인 없이 문서 생성/전송하면 위험 |
| 권장 | 선택적 `WorkIQ.Read` | Contact Log 안정화 이후, 읽기·제안 도구만 |

---

## D. 임상·엔터프라이즈 제약

| 제약 | Mira 정렬 | MS 측 시사점 |
|---|---|---|
| 프로젝트·사이트 격리 | site assignment, scopeReadable | Selected grants를 사이트/라이브러리 단위로 |
| 블라인딩 | blinded docs, unblinded grants | SharePoint ACL ≠ Mira blinding; **이중 강제** |
| 원본 보호 | immutable versions, Reader network-off | Graph/Work IQ write 금지; restore 금지 |
| 증거·재현 | ADR-85 citations, SHA-256 | SP version id + Mira digest; 버전 메타 불완전성 보정 |
| 감사 | org audit events | Graph/Work IQ/Teams 수집 이벤트 추가 설계 |
| 권한 변경 후 인덱스 | conversation lock | security webhooks + index purge |
| 외부 AI | metered Think gate, synthetic default | **별도 법적·계약 승인**; M365 consent로 대체 불가 |
| 상주·보존 | R2 keys per org | 테넌트 지역·보존 정책 확인 (Unverified until legal) |

---

## 문서 충돌·미검증 요약

1. **Teams metering:** metered-api-list(비과금) vs teams-licenses(model A/B) — **Conflict**.  
2. **Teams protected APIs:** 공식 페이지 404 vs 일부 문서/벤더의 “protected” 잔존 — **Conflict/Unverified**.  
3. **Work IQ + Graph scopes:** MS Claude 가이드(추가 Graph 불필요) vs Snowflake 설정 가이드(Files.Read.All 등 추가) — **Conflict**; Entra 단일 audience 토큰 특성상 Work IQ 스코프와 Graph 스코프는 역할이 다름.  
4. **driveItemVersion hashes:** 공식 스키마에 없음 — 해시 재현은 Mira 계산이 필요 — Verified schema / Unverified edge cases.  
5. **Work IQ SharePoint tools GA 시기:** 2026-11 public preview; GA일 Unverified.

---

## Headline recommendation

**Graph 읽기 전용(`Sites.Selected` + role `read`, 가능하면 delegated)으로 SharePoint 바이트를 Mira 레지스트리에 고정하고, 기존 Reader·citations·AI Search 계약을 재사용하라.**  
Teams는 먼저 **사용자 선택 메시지 수집**으로 Contact Log에 넣고, RSC 자동 수집·Teams UI·Work IQ MCP(`WorkIQ.Read` only)는 그다음이다.  
Work IQ/Agent 365/Copilot MCP는 Microsoft 에이전트 생태계와의 **선택적 교량**이며, 임상 증거 SoR나 SharePoint 쓰기를 맡겨서는 안 된다.

---

## 주요 소스 (직접 링크)

- https://learn.microsoft.com/en-us/graph/permissions-selected-overview  
- https://learn.microsoft.com/en-us/graph/api/driveitem-list-versions?view=graph-rest-1.0  
- https://learn.microsoft.com/en-us/graph/api/driveitemversion-get-contents?tabs=http&view=graph-rest-1.0  
- https://learn.microsoft.com/en-us/graph/api/resources/driveitemversion?view=graph-rest-1.0  
- https://learn.microsoft.com/en-us/graph/api/driveitem-delta?view=graph-rest-1.0  
- https://learn.microsoft.com/en-us/graph/api/subscription-post-subscriptions?view=graph-rest-1.0  
- https://learn.microsoft.com/en-us/graph/change-notifications-lifecycle-events  
- https://learn.microsoft.com/en-us/graph/metered-api-list  
- https://learn.microsoft.com/en-us/graph/throttling-limits  
- https://learn.microsoft.com/en-us/microsoftteams/platform/graph-api/rsc/resource-specific-consent  
- https://learn.microsoft.com/en-us/microsoftteams/platform/bots/how-to/authentication/bot-sso-overview  
- https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/api-overview  
- https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions  
- https://devblogs.microsoft.com/microsoft365dev/work-iq-production-ready-intelligence-for-every-agent/  
- https://devblogs.microsoft.com/microsoft365dev/work-iq-sharepoint-mcp-tools/  
- https://techcommunity.microsoft.com/blog/spblog/introducing-sharepoint-tools-in-work-iq/4569917  
- https://learn.microsoft.com/en-us/microsoft-agent-365/admin/manage-byo-mcp-server  
- https://devblogs.microsoft.com/microsoft365dev/build-declarative-agents-for-microsoft-365-copilot-with-mcp/  
- https://developers.cloudflare.com/agents/model-context-protocol/apis/client-api/  
- https://developers.cloudflare.com/agents/model-context-protocol/guides/oauth-mcp-client/  

**Agents SDK 로컬 검사 경로:** `/tmp/agents-0341/package/` (upstream `agents@0.34.1`); Mira 선언 `/agent/repos/Mira-2.0/package.json`.
