---
cursor:
  subagentId: "bc-db81c712-36b5-578b-8071-a3fca8fb0417"
---

# Mira 경량 결정 모델 조사: TypeSafe Jev · Cloudflare Clef

**작성일(Asia/Seoul):** 2026-12-11  
**범위:** RESEARCH ONLY. 구현·배포·유료 추론·실제 회사/임상 데이터·시크릿·push·저장소 코드 변경 없음.  
**근거:** `CLAUDE.md`, `AGENTS.md`(모델 지출 경계·하드 룰), `docs/handoff.md`(start-here), `docs/architecture.md`, `docs/decisions/README.md`·ADR-18, `docs/research/phase2-research.md` §5, `docs/development.md` standing Gateway attestation, `src/runtime/{gate,think-gate,pricing,think-accounting}.ts`, `src/agents/project-agent.ts`(`getAIBinding`).  
**문서 조회:** WebFetch/WebSearch로 Cloudflare Developers 공식 페이지·changelog·pricing·decision-models; 이 환경에 `node_modules` 미설치 → workers-types/`agents` 실파일 교차검증은 **Unverified**.

**라벨:** 각 주장에 **Verified** (출처 URL/파일 + 확인일 또는 버전) 또는 **Assumption/Recommendation**. 확인 불가·충돌은 명시.

---

## 1. 이름 검증 (먼저)

| 소유자 호칭 | 실제 존재 여부 | 공식 식별자 | 벤더 | 비고 |
|---|---|---|---|---|
| TypeSafe Jev / “Jev 1.14” | **존재** | `typesafe/jev` (Jev 1.13), `typesafe/jev-1.14.0` (Jev 1.14) | TypeSafe (third-party) | Cloudflare AI 카탈로그·Decision models 문서에 등재. **Verified:** [Jev](https://developers.cloudflare.com/ai/models/typesafe/jev/), [Jev 1.14](https://developers.cloudflare.com/ai/models/typesafe/jev-1.14.0/), [Decision models](https://developers.cloudflare.com/workers-ai/concepts/decision-models/) (확인 2026-12-11) |
| Cloudflare “Clef” 패밀리 | **존재** | `@cf/cloudflare/clef`, `@cf/cloudflare/clef-flash`, `@cf/cloudflare/clef-omni` | Cloudflare (Workers AI hosted) | 2026-10-01 도입, 10-09 omni·가격·컨텍스트 변경. **Verified:** [Clef](https://developers.cloudflare.com/workers-ai/models/clef/), [flash](https://developers.cloudflare.com/workers-ai/models/clef-flash/), [omni](https://developers.cloudflare.com/workers-ai/models/clef-omni/), [changelog 2026-10-01](https://developers.cloudflare.com/changelog/post/2026-10-01-clef-workers-ai/), [2026-10-09](https://developers.cloudflare.com/changelog/post/2026-10-09-clef-omni-workers-ai/) |
| 철자 변형 | — | “Jev”≠“Jeff”; “Clef”≠“Cliff” | — | 카탈로그에 Jeff/Cliff 결정 모델 없음 (**Verified** 카탈로그·decision-models 페이지). |
| Mira 저장소 선행 기록 | 후보로만 기록 | 동일 ID | — | ADR-18·`phase2-research.md` §5 (2026-11-27). **통합·호출 없음.** **Verified:** 해당 파일. |

**결론:** 소유자 이름은 대체로 정확하다. “TypeSafe Jev” = Typesafe/`typesafe/jev*`, “Jev 1.14” = `typesafe/jev-1.14.0`, “Clef” = Cloudflare Clef 패밀리 3종.

**관련 인접 후보 (결정 모델이 아님):**

| 후보 | ID | 역할 | 성숙도 |
|---|---|---|---|
| Clairic / Clairic-flash | `@cf/cloudflare/clairic`, `…/clairic-flash` | **Extraction** (typed values, not choice among fixed options) | Clairic 페이지 **preview** 표기; pricing에 등재. **Verified:** [Clairic](https://developers.cloudflare.com/workers-ai/models/clairic/), [Extraction models](https://developers.cloudflare.com/workers-ai/concepts/extraction-models/), pricing (2026-12-11) |
| BGE reranker | `@cf/baai/bge-reranker-base` | 검색 재순위 | AI Search 네이티브. Mira Knowledge RAG는 현재 `reranking.enabled: false`. **Verified:** [Reranking](https://developers.cloudflare.com/ai-search/configuration/retrieval/reranking/), `src/product/knowledge-search.ts` |
| Embeddings (예: bge-m3) | `@cf/baai/bge-m3` 등 | 벡터 유사도 | 분류 API가 아님. **Verified:** pricing Embeddings 표 |
| 경량 generative | `@cf/openai/gpt-oss-20b`, Llama 3.2 등 | 제목·요약·자유 추출 | JSON mode로 “분류” 흉내 가능하나 결정 모델 API와 다름 |

---

## 2. 모델 매트릭스

확인일: **2026-12-11 (Asia/Seoul)**. 가격은 문서 list price.

| 모델 | ID | 호스팅 | 성숙도 (문서) | Context | 가격 (input / M tok) | Output 과금 | 입력 | 질문 유형 | 다질문/요청 | Latency (벤더 주장) | Rate limit (추정) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Jev 1.13 | `typesafe/jev` | Third-party via CF catalog / Gateway | 카탈로그 활성; 이미지 **beta** | 32,000 | $0.042 | $0.00 | Text, JSON; images beta | `noul`, `choice`, `score` | 문서상 다수 질문 예시 (상한은 Clef와 동일 System One 계열로 문서화) | Launch bench median **524.1 ms** (2026-10-01) | Text Generation 기본 **300 rpm**에 속하는지는 **Unverified** (task type=Text Generation로 분류됨) |
| Jev 1.14 | `typesafe/jev-1.14.0` | 동일 | 이미지·`box` **beta**, production 비권장 | 32,000 | $0.042 | $0.00 | + beta images/box | + beta `box` | 동일 | **Unverified** (별도 latency 표 없음) | 동일 Unverified |
| Clef | `@cf/cloudflare/clef` | Cloudflare-hosted | Catalog + open weights Apache 2.0; 플랫폼 Workers AI **GA** | **65,536** | $0.240 | $0.00 | Text, JSON, images, video | `noul`/`choice`/`score`; ≤**64** questions | Yes | After 2026-10-09: ~800 tok median **152 ms** | Text Generation 300 rpm **Assumption** (유료 frontier 목록에 없음) |
| Clef-flash | `@cf/cloudflare/clef-flash` | Cloudflare-hosted | 동일 패밀리; 2026-10-09 가격↓·context **24K로 축소** | **24,576** | **$0.038** | $0.00 | Text, JSON, images, video | 동일, ≤64 | Yes | Launch median **38.8 ms**; p95 122.4 ms (2026-10-01) | 동일 Assumption |
| Clef-omni | `@cf/cloudflare/clef-omni` | Cloudflare-hosted | 2026-10-09 추가 | 64,000 | $0.150 | $0.00 | + audio, video | 동일 | Yes | 텍스트 ~20 ms / 이미지·오디오 &lt;100 ms / 21s 비디오 ~300 ms (changelog 주장) | 동일 Assumption |

**충돌·정정 (과거 Mira 메모 vs 현재 문서):**

| 항목 | `phase2-research.md` (2026-11-27) | 현재 공식 문서 (2026-12-11) |
|---|---|---|
| Clef-flash context | 64K | **24,576** (2026-10-09부터 hosted) |
| Clef context | 64K | **65,536** |
| Clef-omni | 미기록 | **존재** |
| Clef-flash 가격 | “pricing not read” | **$0.038 / M** (Jev보다 저렴) |

**Verified:** 위 모델 페이지·pricing “Other model pricing”·changelog 2026-10-01/10-09.

### 2.1 질문 유형·불확실성 (공통 Decision API)

- **`noul`:** yes 확률 `0..1`. 별도 `confidence` 없음. ~0.5는 불확실. **Verified:** decision-models.
- **`choice`:** 최선 옵션 + 옵션별 확률 + `confidence` (분포 형태 통계; 독립 검증 아님).
- **`score`:** 가중 레벨 인덱스 + 레벨 확률 + `confidence`. 동일 가중치라도 분포가 다를 수 있음.
- **Abstain:** 네이티브 `unknown` 라벨 없음. `other`/`none`을 `choice` criteria에 넣는 패턴 권장. **Verified** (문서: fallback option does not guarantee safe abstention).
- **Calibration:** 그룹 속성; 개별 정확 보장 없음. 자체 labeled 데이터로 평가 필요. **Verified.**
- **logprobs:** Decision 응답에 token logprobs 필드 **문서화되지 않음**. 확률은 typed answer 공간 위. **Verified** (응답 예시·스키마).
- **여러 질문 독립성:** 가정하지 말 것; 확률 곱셈 금지. **Verified.**

### 2.2 Workers AI · AI Gateway 통합

| 경로 | Clef 패밀리 | Jev |
|---|---|---|
| `env.AI.run(modelId, {…})` | 공식 예시 | 공식 예시 (`typesafe/jev` 등) |
| REST | `POST …/accounts/{id}/ai/run/@cf/cloudflare/clef` | `POST …/accounts/{id}/ai/run` + body `{ model, input }` |
| AI Gateway | 선택: binding 3rd arg `gateway: { id, skipCache, … }` | Decision models: “call TypeSafe's Jev … **through AI Gateway**”; catalog는 binding/Gateway/Unified API |
| Agents `createAI().decision()` | `agents@0.35.1`+ experimental; Mira 선언 `agents@0.34.1` → **미포함 Assumption** | changelog 예시는 Clef/Clef-flash만 |

**Verified:** model pages; [Workers Bindings (AI Gateway)](https://developers.cloudflare.com/ai-gateway/usage/worker-binding-methods/); [createAI Clef decisions changelog 2026-12-09](https://developers.cloudflare.com/changelog/post/2026-12-09-createai-clef-decisions/); Mira `package.json` agents `0.34.1`.

**Mira 경계 충돌 (중요):**

1. Luna/Sol Think 턴의 booked model은 `openai-responses` → `getAIBinding().run` **거부**. **Verified:** `project-agent.ts` `#invokeRun`.
2. Workers AI `resultUsage`는 `usage.prompt_tokens`/`completion_tokens`만 인식. Jev/Clef 예시 usage는 `input_tokens`/`output_tokens` → **현재 파서로는 `nousage` = unknown spend** 위험이 큼. **Verified:** `think-accounting.ts` `resultUsage` vs Jev 문서 응답 예시.
3. Decision 입력은 `state`+`questions`이지 chat `messages`가 아님 → `#dispatch` shape 로깅·admission 입력 추정과 불일치 가능. **Assumption** (추정기 구현 세부 미전수 조사).

### 2.3 데이터 보존·외부 처리

| 계층 | 내용 | 라벨 |
|---|---|---|
| Workers AI (Clef) | Cloudflare-hosted; 모델 페이지 **Zero data retention: Yes**; CF data-usage: 표준 inference는 요청 처리 후 미보존, 학습 미사용 | **Verified:** model pages; [Data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/) |
| Jev | Catalog **Third-party** + Zero data retention Yes; CF data-usage: Gateway로 타 제공자 전송 시 **그 제공자 정책** 적용 | **Verified** |
| AI Gateway 로그 | 기본 로그 on; payload는 설정/`cf-aig-collect-log-payload`로 제어. Unified Billing 요청은 로그 off여도 metadata 로그 유지(본문 제외) | **Verified:** [Logging](https://developers.cloudflare.com/ai-gateway/observability/logging/) |
| Mira standing attestation (`mira-dev`) | Require provider credentials; OpenAI BYOK alias `default`; **payload logging·response caching·Gateway retries disabled** | **Verified:** `docs/development.md` |
| 임상/회사 실데이터 | 본 조사·향후 실험 모두 **금지** until owner 명시 승인 | Hard rule |

### 2.4 한국어·한영 혼용

- Cloudflare 공식 Clef/Jev 페이지에 **한국어 능력 주장 없음**. **Verified** (페이지 본문).
- 커뮤니티/비공식 벤치(예: local-jev-bench, jev-korean-benchmark)는 한국어 가능 신호를 주지만 **Mira 임상 도메인·공식 보증이 아님** → **Unverified for Mira**.
- **Recommendation:** 한국어 합성 샘플로만 소유자 승인 소규모 검증.

---

## 3. 비용 산수 (list price, output $0)

가정: 항목당 **입력 토큰 ≈ state + questions 스키마**. output 과금 0.

| 시나리오 | 토큰/건 | Clef-flash $0.038/M | Jev $0.042/M | Clef $0.240/M | Clef-omni $0.150/M |
|---|---:|---:|---:|---:|---:|
| 짧은 노트 분류 | 400 | $0.000015 | $0.000017 | $0.000096 | $0.000060 |
| 전형적인 메모+3질문 | 800 | $0.000030 | $0.000034 | $0.000192 | $0.000120 |
| 긴 문서 머리글+메타 | 2,000 | $0.000076 | $0.000084 | $0.000480 | $0.000300 |
| 1,000건 @800 tok | — | **~$0.030** | **~$0.034** | **~$0.192** | **~$0.120** |

비교: Luna/Sol Think 한 턴 예약은 각각 $0.10 / $2.00 (`PRIMARY_MODELS`). 분류에 고능력 Think를 쓰면 지연·비용·수동 설정이 모두 악화. **Verified** 가격·예약 상수; 토큰 수는 **Assumption**.

Neurons 백엔드: Clef-flash 3455 neurons/M input 등 pricing 표. 일 10k Neurons free allocation. **Verified:** pricing.

---

## 4. Mira 응용별 권고

원칙: 확률 분류는 **제안**; 접근제어·블라인딩·임상결정·규제 판정의 **권한 아님**. 사용자 수락/수정 + 결정적 가드.

| 응용 | 1순위 | 대안 | 비고 |
|---|---|---|---|
| 자동 노트/커뮤니케이션 분류 | **Clef-flash** `choice`(+`other`) | Jev (기존 Gateway 키 있을 때) | 한 요청에 intent·urgency `noul`·severity `score` 묶기 |
| 문서 유형 분류 | Clef-flash | Clef (긴 SOP 발췌) | 레지스트리 allowlist로 최종 확정 |
| 사이트 연관 제안 | Clef-flash over site id 목록 | 키워드/코드 규칙 우선 | 사이트 코드 정규식 가드 후 모델 |
| Q&A 범주화 | Clef-flash | — | Think 전 트리아지; Think 대체 아님 |
| 검색 관련성 | **AI Search hybrid + optional `@cf/baai/bge-reranker-base`** | Clef `score`는 후보 소수에만 | Mira RAG는 이미 hybrid; rerank 플래그 off. Rerank는 AI Search usage에 포함(별도 Workers AI 과금 아님) **Verified** |
| 요청 라우팅 (Think vs Writer vs Judge UI 힌트) | Clef-flash | — | UI 제안만; 실행 계약·승인 유지 |
| SharePoint 메타 보강 | Clef-flash (유형/태그) + **Clairic**(날짜·수치 추출, preview) | 경량 generative 제목 | 실 M365/임상 데이터 금지; 합성만 |
| 제목·요약·자유 텍스트 | 경량 generative (`gpt-oss-20b` 등) 또는 Writer | Decision 모델 **부적합** | Decision은 고정 답 공간만 |

---

## 5. 권장 최소 통합 (구현 없음 · Recommendation)

### 5.1 설계 한 줄

**Clef-flash를 “제안 전용 DecisionSuggest”로**, 기존 예약·게이트·미터링을 통과하는 **Workers AI `run` 전용 booked call**로 붙인다. Think primary(Luna/Sol)와 **모델을 섞지 않는다**. Jev는 3자 처리·Gateway 의존이 커 **2순위**.

### 5.2 PRIMARY_MODELS / pricing에 필요한 것 (말만)

| 변경 | 필요? | 내용 |
|---|---|---|
| `PRIMARY_MODELS`에 Clef/Jev 추가 | **아니오** | 여기는 Luna/Sol workspace Think용. Decision은 primary agent가 아님. **Verified:** `think-accounting.ts` |
| `THINK_PRICES`에 가격 행 추가 | **예 (구현 시)** | `@cf/cloudflare/clef-flash` 등 `route: "workers-ai"`, input rate, output 0. 미등재 모델은 `hasThinkPrice` 거부로 호출 불가. **Verified:** `pricing.ts` |
| `mode-vars` 미러 | Think 실험에 쓸 때만 | safety 테스트가 PRIMARY_MODELS 미러를 검사; Decision 전용이면 별도 상수 권장 |
| `resultUsage` 확장 | **예 (블로킹)** | `input_tokens`/`output_tokens` 인식 없으면 **unknown spend**. **Verified** 파서 vs 문서 |
| `agents` → 0.35.1 + `ai.decision()` | **비권장 (초기)** | experimental·dependency upgrade·owner 승인 필요. 직접 `AI.run`이 더 단순 |
| Fallback / auto-retry | **금지** | AGENTS.md·게이트 하드 룰 |
| Gateway | Clef는 binding 직행 가능; Gateway 쓰면 attestation대로 `skipCache`, payload log off, `max-attempts: 1` | Jev는 Gateway/3자 경로 검토 필수 |

### 5.3 권한·제안 UX

```
[결정적 가드] → [Clef-flash 제안] → [UI: 수락/수정/무시] → [사용자 확정만 저장·적용]
```

- 가드 예: 허용 라벨 allowlist, 사이트 ID ∈ 프로젝트 레지스트리, 파일 확장자/MIME, 블라인딩 플래그는 **코드만**.
- 모델 출력은 `suggestion` + raw probabilities 저장(감사); `authorized_label`은 사용자/규칙만.
- `noul≈0.5` 또는 `choice.confidence` 낮음 → 자동 적용 금지, “검토 필요”.

### 5.4 공식 API 예시 (출처·확인일 2026-12-11)

**Clef-flash Workers AI binding** — [clef-flash](https://developers.cloudflare.com/workers-ai/models/clef-flash/):

```ts
const response = await env.AI.run("@cf/cloudflare/clef-flash", {
  model: "clef-flash",
  state: "Checkout has been failing for every customer for the last hour.",
  questions: {
    urgent: { type: "noul", instructions: "Is this support request urgent?" },
    team: {
      type: "choice",
      instructions: "Which team should handle this request?",
      criteria: {
        billing: "Payments, invoices, and refunds",
        technical: "Outages, errors, and configuration",
        sales: "Plans and upgrades",
        other: "Does not fit the above",
      },
    },
    severity: {
      type: "score",
      instructions: "How severe is the customer impact?",
      criteria: ["No impact", "Minor", "Major", "Critical"],
    },
  },
});
```

**Jev binding** — [typesafe/jev](https://developers.cloudflare.com/ai/models/typesafe/jev/):

```ts
const response = await env.AI.run("typesafe/jev", {
  state: "Help! My payouts have been failing for 3 days.",
  questions: {
    is_urgent: {
      type: "noul",
      instructions: "Does this convey urgency?",
      criteria: { true: "Explicitly time-sensitive", false: "No urgency expressed" },
    },
    department: {
      type: "choice",
      instructions: "Which team should handle this?",
      criteria: {
        billing: "Payments, invoicing, refunds",
        technical: "Bugs, outages, integrations",
        sales: "Pricing, upgrades, new accounts",
        other: "None of the above",
      },
    },
  },
});
```

**AI Gateway를 탄 Workers AI binding 형태** — [AIG Workers AI binding](https://developers.cloudflare.com/ai-gateway/integrations/aig-workers-ai-binding/):

```ts
await env.AI.run("@cf/cloudflare/clef-flash", { /* same input */ }, {
  gateway: { id: "default", skipCache: true },
});
```

**REST (Clef):**  
`POST https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai/run/@cf/cloudflare/clef-flash`  
**REST (Jev catalog):**  
`POST https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai/run` with `{ "model": "typesafe/jev", "input": { … } }`  

참고: Universal Endpoint는 **Deprecated**. **Verified:** [Universal Endpoint](https://developers.cloudflare.com/ai-gateway/usage/universal/).  
Mira는 `response_format`/JSON Schema generative 경로가 아니라 Decision의 **typed questions**를 쓰는 것이 맞다 (스키마 보장은 형태이지 정답 보장 아님).

### 5.5 초소형 합성 검증 (최대 제안)

- **데이터:** 합성 한국어·한영 혼용 메모/문서 제목 40–60건만. 실임상·실회사 금지.
- **모델:** `@cf/cloudflare/clef-flash` only (1모델).
- **예산 상한 제안:** **$0.50** experiment envelope (1,000건@800tok ≈ $0.03이므로 여유).
- **측정:** accuracy vs frozen labels, abstain rate, latency p50/p95, settled `$` vs list estimate, unknown-spend 0건.
- **Owner 승인 필요:** `MIRA_THINK_ENABLED`/유료 Workers AI 호출, experiment id·cap, company-test 배포(해당 시), THINK_PRICES·usage 파서 변경 후 호출, Gateway 설정 변경 시 재 attest.
- 대형 벤치·새 agent framework **제안하지 않음**.

---

## 6. 위험·한계

1. Typed ≠ correct; confidence ≠ 검증.  
2. Luna 턴에 decision `run`을 섞으면 라우트 거부로 실패.  
3. Usage 필드명 불일치 → unknown spend 연쇄 차단.  
4. Jev = 외부 처리; ZDR 표기와 별개로 Mira 정책상 3자 전송은 민감.  
5. Clef-flash 24K: 긴 프로토콜 전문 한 방에 넣지 말 것 (truncate).  
6. 이미지/`box`(Jev 1.14)·Clairic preview는 생산 메타에 비권장.  
7. AI Gateway fallback/retry는 Mira 규칙과 충돌 → 사용 금지.  
8. 한국어 공식 미보증.  
9. `node_modules` 미설치로 타입·Agents decision API 실파일 미확인.  
10. Rate limit task-type 매핑·계정 쿼터 **실측 Unverified**.

---

## 7. 미해결 질문

1. Jev를 Mira `mira-dev` Gateway에서 BYOK vs Unified Billing 중 무엇으로 쓰는지(소유자 키 등록 기록만 있음, 경로 미검증).  
2. Clef를 Text Generation 300 rpm으로 치는지, 별도 한도가 있는지.  
3. Decision `usage`가 Workers AI binding에서 항상 `input_tokens`인지, neuron 메타만인지(정산 파서 설계).  
4. 한국어 CRA 도메인(SOP 유형, 방문 유형)에서의 calibration.  
5. Knowledge RAG에 reranker를 켜는 것이 Clef relevance score보다 충분한지.  
6. Product UI “제안”을 Think 턴 밖 유틸 예약으로 둘지, 업로드 파이프라인에 둘지.  
7. Clairic preview를 SharePoint/문서 메타 수치 추출에 쓸 시기(성숙도).

---

## 8. 종합 권고 (한 단락)

**이름은 모두 실존한다.** Mira에 가장 맞는 1순위는 Cloudflare-hosted·저가·저지연의 **`@cf/cloudflare/clef-flash`** 로, 고정 라벨 분류·라우팅 **제안**만 한다. Jev/`jev-1.14.0`은 API 호환 대안이나 3자·Gateway 부담이 크다. Clef(정밀)·Clef-omni(오디오/비디오)는 특수 케이스. 검색 관련성은 기존 **AI Search hybrid ± bge-reranker**를 우선. 통합은 PRIMARY_MODELS가 아니라 **가격표·usage 정산·별도 booked Workers AI 호출**이며, 확률은 절대 권한 경계가 아니다. 다음 단계는 소유자 승인 하의 **$0.50 이하 합성 Clef-flash smoke**뿐.
