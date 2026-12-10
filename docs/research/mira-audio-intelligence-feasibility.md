---
cursor:
  subagentId: "bc-a9456966-ee59-5ac8-9075-d2e0685c0822"
---

# Mira Audio Intelligence 실현 가능성 조사

> **Owner direction (2026-12-10):** audio is not an independent milestone. It is integrated into the Contact Log, Operational Records and Monitoring Plan workstreams. See [ADR-86](../decisions/adr-086-audio-as-a-communication-source.md), which also records corrections to §2.3, §6, §7.2 and §7.3 (evidence references now follow ADR-85 `ev-NNNN`) and treats Nova-3 Korean batch support as unverified. The text below is preserved as written.

**작성일(Asia/Seoul):** 2026-12-10  
**범위:** RESEARCH ONLY. 코드 구현·배포·유료 추론·실제 임상 오디오 사용 없음.  
**로컬 검증 기준:** `package.json` / lockfile 및 설치된 `agents@0.34.1`, `@cloudflare/think@0.24.0`. Cloudflare Docs MCP는 소유자 거부로 미사용; 공식 문서는 WebFetch/WebSearch로 조회.

**라벨 규칙:** 각 주장에 **Verified** (출처·버전) 또는 **Assumption**을 붙인다. 확인 불가 항목은 **Unverified**로 표기한다.

---

## 1. 현재 SDK 능력과 마이그레이션 상태

### 1.1 설치 버전

| 패키지 | 선언/설치 | 출처 |
|---|---|---|
| `agents` | `0.34.1` | Verified: `/workspace/package.json`, `/workspace/package-lock.json`, `node_modules/agents/package.json` |
| `@cloudflare/think` | `0.24.0` | Verified: 동일 |
| `@cloudflare/voice` | **미설치** | Verified: `node_modules/@cloudflare/voice` 없음, Mira 의존성에 없음 |

### 1.2 `@cloudflare/voice` → `agents/voice` 마이그레이션

- Voice는 Agents SDK **0.23.0+**에서 `agents/voice` 하위 경로로 통합되었고, `@cloudflare/voice`는 호환 재export용 deprecated 패키지다.  
  **Verified:** [Voice · Cloudflare Agents docs](https://developers.cloudflare.com/agents/agent-class/communication-channels/voice/), GitHub `packages/voice/README.md`, PR `#2225` (2026-09-09).
- 설치된 `agents@0.34.1`은 Voice export를 **실제로 포함**한다.  
  **Verified:** `package.json` exports: `./voice`, `./voice/types`, `./voice/client`, `./voice/react`, `./voice/errors`, `./voice/workers-ai`, `./voice/sfu`, `./voice/text`; `node_modules/agents/dist/voice/*`, `node_modules/agents/docs/voice.md`.

### 1.3 API 표면 (설치 SDK 기준)

| 심볼 | Import | 역할 |
|---|---|---|
| `withVoice` | `agents/voice` | 실시간 STT → LLM → TTS 대화 에이전트 |
| `withVoiceInput` | `agents/voice` | STT-only (받아쓰기) |
| `VoiceClient` | `agents/voice/client` | 프레임워크 비종속 클라이언트 |
| `useVoiceAgent` / `useVoiceInput` | `agents/voice/react` | React 훅 |
| `WorkersAIFluxSTT` | `agents/voice` / `agents/voice/workers-ai` | 연속 STT, 기본 `@cf/deepgram/flux` |
| `WorkersAINova3STT` | 동일 | 연속 STT, 기본 `@cf/deepgram/nova-3` |
| `WorkersAITTS` | 동일 | TTS, 기본 `@cf/deepgram/aura-1` |

**Verified:** `node_modules/agents/dist/voice/index.d.ts`, `workers-ai.d.ts`, `docs/voice.md`.

### 1.4 커스텀 오디오·Twilio

- **Custom audio input:** `VoiceClient` 옵션 `audioInput?: VoiceAudioInput`. `start`/`stop`, `onAudioLevel`, 선택적 `onAudioData(pcm)`로 16 kHz mono PCM을 서버로 보낸다. 기본은 마이크 AudioWorklet.  
  **Verified:** `docs/voice.md` Advanced Options; `types-_Faxb570.d.ts` `VoiceAudioInput`.
- **Twilio:** 별도 패키지 `@cloudflare/voice-twilio`가 Media Streams ↔ VoiceAgent를 브리지. WorkersAITTS(MP3)는 Twilio에 부적합하고 PCM TTS가 필요하다는 문서 경고가 있다.  
  **Verified:** `node_modules/agents/docs/voice.md` §Telephony.
- **기타 제공자 패키지(문서):** `@cloudflare/voice-assemblyai`, `voice-deepgram`, `voice-elevenlabs`, `voice-telnyx`. Mira에는 미설치.  
  **Verified:** 동일 문서. Mira 사용 여부는 **Unverified**(설치·호출 없음).

### 1.5 세 가지 모드 구분 (핵심)

| 모드 | Voice SDK 적합성 | Mira 배치 녹음 유스케이스 |
|---|---|---|
| **사전 녹음 파일 배치 전사** | 설계 목적 아님. WebSocket·턴 감지·대화 지속성에 최적화 | **이점 거의 없음** |
| **실시간 마이크 스트리밍** | 본래 목적 | Contact Log 초안용 후처리와 별개 |
| **대화형 Voice Agent** (STT+LLM+TTS) | `withVoice` | CRA 전화 “동시 대화 에이전트”가 목표가 아니면 과잉 |

**결론 (섹션 1):** 배치 전사(기존 M4A/MP3 업로드 → 텍스트)에는 Voice SDK가 **유의미한 이점을 주지 않는다**. 필요한 것은 Workers AI / AI Gateway의 **파일 STT API**와 R2·문서 레지스트리·Think 조합이다.  
**Verified** (Voice 문서의 실시간·WebSocket·연속 STT 설계) + **Assumption** (파일 배치에 custom `audioInput`으로 PCM 스트리밍하는 우회는 가능하나 타임스탬프·과금·청킹·취소를 악화시킴).

Voice API는 문서상 **Experimental**이며 릴리스 간 breaking이 예고되어 있다.  
**Verified:** `agents/docs/voice.md` Overview.

---

## 2. 모델 능력 비교표

범례: **CF-hosted** = Workers AI `@cf/...`. **Third-party via CF** = `env.AI.run('author/model')` / Unified API / AI Gateway. **Provider-native** = 공급자 직접 API(게이트웨이 native 경로 포함 가능).

### 2.1 비교표

| 모델 | 경로 | 한국어 | 한·영 혼용 | Diarization | Word/segment timestamps | Clinical keyterms | 주요 포맷 | 크기/길이 한도 | CF 가격(분) | ZDR 표기 |
|---|---|---|---|---|---|---|---|---|---|---|
| `@cf/openai/whisper` | CF-hosted | Whisper 계열 다국어; CF가 `ko`를 Whisper-turbo 목록에 포함 → 구형 whisper도 가능 **Assumption** | 제한적 **Assumption** | CF 스키마에 화자 필드 없음 **Verified**(모델 페이지 출력) | 구형은 `words` 쪽 보고 있음 **Assumption**(3자 가이드); turbo는 `segments`/`vtt` | `initial_prompt` 수준 **Verified**(turbo 파라미터; whisper 페이지는 출력 중심) | audio base64/배열 | **공식 고정 한도 미공개**; 커뮤니티 ~수 MB·수분에서 실패, 청킹 권장 **Verified**(커뮤니티+튜토리얼) | **$0.0005**/min (pricing 페이지); 모델 페이지는 $0.000453 | Yes (CF) |
| `@cf/openai/whisper-large-v3-turbo` | CF-hosted Batch | **Yes** (`ko`) **Verified**(RealtimeKit post-meeting 언어표) | Whisper 혼용 가능하나 품질은 실험 필요 **Assumption** | 없음 **Verified**(출력: text, segments, vtt) | **segment + VTT** **Verified** | `initial_prompt`, `prefix` **Verified** | base64 audio | 장시간은 청킹 권장; 24분 단일 요청 성공 사례(3자) **Unverified for Mira** / **Assumption** | **$0.0005**/min (pricing); 모델 페이지 $0.000513 | Yes (CF) |
| `@cf/deepgram/nova-3` | CF-hosted Batch+Realtime | **Workers AI/RealtimeKit 목록에 Korean 없음** **Verified** | `multi`는 목록 언어만 **Verified** | `diarize` 파라미터 있음 **Verified** | utterances/words(Deepgram 계열) **Assumption** on exact CF output shape | `keyterm`/`keywords`, `mode: medical` **Verified**(파라미터) | encoding 옵션; HTTP/WS | 실시간 스트리밍 중심; 배치 HTTP도 문서화 **Verified** | **$0.0052** HTTP / **$0.0092** WS | Yes (CF); MIP opt-out 가격 영향 경고 |
| `@cf/deepgram/flux` | CF-hosted Realtime (Voice 기본) | Nova와 유사하게 한국어 **Unverified**; Voice 기본 영문 대화용 **Assumption** | Unverified | Unverified | 턴 이벤트 중심 **Verified**(Voice 문서) | `keyterms` in WorkersAIFluxSTT **Verified**(types) | PCM 스트림 | 콜 세션 | **$0.0077**/min WS | Yes (pricing 표) |
| `xai/grok-stt` | Third-party via CF binding | **Yes** (`ko`) **Verified**(xAI 언어표 + CF 모델 페이지) | 언어 전환 추적 **Verified**(xAI) | `diarize` → word.`speaker` **Verified**(CF+xAI) | word-level **Verified** | `keyterm` ≤100 **Verified** | flac/mp3/mp4/m4a/mkv/ogg/opus/wav/aac; CF `file` 25MB 또는 `url` 무제한(게이트웨이); native 파일 **500MB** | CF: data URI 25MB; url은 xAI 서버 fetch | **$0.001667**/min; stream $0.003334 **Verified**(CF) | Yes (CF 카탈로그); 규제 준수 ≠ ZDR **Assumption** |
| `elevenlabs/scribe-v3` | Third-party via CF | **Yes** (`kor`/`ko`) **Verified**(ElevenLabs + CF) | `secondary_language_codes` **Verified**(ElevenLabs; CF 페이지도 mixed-language 언급) | 최대 32 speakers **Verified** | word/character **Verified** | keyterms(추가 요금) **Verified** | 주요 오디오/비디오; CF `file` 25MB 또는 `source_url` | 배치 과금 초 단위 | CF **$0.003333**/min (+ key terms **$0.000833**/min); ElevenLabs 표기 $0.20/hour (=동일) | CF 페이지에 ZDR 뱃지 **없음**(Third-party만). 공급자 정책은 별도 **Unverified** |
| `openai/gpt-4o-transcribe` | Third-party via CF | language hint ISO-639-1 → `ko` 가능 **Assumption**(OpenAI `language` 필드; CF 예시는 `en`) | prompt로 유도 가능 **Assumption** | **CF 노출 스키마에 diarize 없음**(text만) **Verified** | **CF 출력 text만** **Verified** | `prompt` **Verified**(CF) | flac, mp3, mp4, m4a, ogg, wav, webm 등 **Verified** | OpenAI native 파일 ≤25MB **Verified**; CF file data URI/URL | CF **$0.006**/min **Verified** | Yes (CF) |
| `openai/gpt-4o-transcribe-diarize` | OpenAI native / **CF 카탈로그에 없음** | OpenAI: `language: ko` **Verified**(OpenAI docs) | Unverified | `diarized_json` **Verified**(OpenAI; deprecated 2027-02-26) | segment start/end **Verified** | prompts **미지원**(OpenAI) | 동일 계열 | >30s에 `chunking_strategy` **Verified** | OpenAI 추정 ~$0.006/min | CF 경로 **불가** **Verified**(모델 페이지 “not available”) |
| `gpt-4o-mini-transcribe` / `gpt-transcribe` | OpenAI native 권장 경로 변화 | OpenAI: `gpt-transcribe`가 신규 권장, `languages` 다중 지원 **Verified** | keywords+languages **Verified** | 신규 권장 모델은 diarize 비제공(OpenAI 표) **Verified** | word timestamps는 구형 whisper-1 쪽 **Verified**(OpenAI 마이그레이션 표) | keywords **Verified** | ≤25MB | — | OpenAI mini ~$0.003/min 추정 **Verified**(archive pricing) | **CF 카탈로그에서 gpt-transcribe / mini-transcribe 미확인** → CF 바인딩 **Unverified/없음** |

### 2.2 Cloudflare 노출 vs 공급자 네이티브 (중요 분리)

| 능력 | 공급자 네이티브 | Cloudflare에서 실제로 보이는 것 |
|---|---|---|
| Deepgram Nova-3 한국어 | Deepgram 본사 모델은 더 넓은 언어를 가질 수 있음 **Assumption** | RealtimeKit이 명시한 Workers AI Nova-3 전사 언어에 **Korean 없음** **Verified** |
| OpenAI diarize / verbose timestamps | `gpt-4o-transcribe-diarize`, `whisper-1` verbose_json 등 **Verified** | CF 카탈로그 `openai/gpt-4o-transcribe`는 **text** 중심; diarize 모델 ID는 **unavailable** **Verified** |
| Grok STT 500MB | xAI native max 500MB **Verified** | CF `file` data URI **25MB**; `url`은 게이트웨이 쪽 제한 없음( xAI fetch) **Verified** |
| ElevenLabs secondary languages / medical scribe | `secondary_language_codes`, `scribe_v2_medical` 등 **Verified**(ElevenLabs) | CF `elevenlabs/scribe-v3`는 diarize·keyterm·source_url 중심; medical 별도 모델은 CF 카탈로그에서 이번 조사로 **미확인** |
| Unified Billing | — | Third-party `author/model`은 AI Gateway Unified Billing / prepaid credits. Workers AI `@cf`는 Workers AI 과금 또는 Gateway prepaid. **Verified:** AI Gateway worker-binding / pricing docs. Mira ADR-74는 company Think/Writer Unified Billing만 승인. STT에의 적용은 **별도 소유자 승인 필요** |

### 2.3 Mira 미터링과의 충돌 (설계 함의)

`ProjectAgent.getAIBinding().run`은 Think의 Workers AI **텍스트 모델** 예약을 가정하고, usage가 없으면 **unknown spend(절대 $0 아님)** 로 정산한다.  
**Verified:** `/workspace/src/agents/project-agent.ts` `#invokeRun`, AGENTS.md Model spending boundary.

**Assumption:** 오디오 STT를 기존 Think `getAIBinding()`에 그대로 넣으면 (1) Think 라우트/admission과 맞지 않거나 (2) neuron/분 단위 STT usage 파싱이 없어 unknown spend가 된다. 배치 STT는 **별도 계측·예약·정산 경계**가 필요하다(새 마이크로서비스가 아니라 Mira 런타임 게이트 확장).

---

## 3. 관련 API 예시와 공식 문서 URL

### 3.1 Voice (실시간, 참고용 — 배치 비권장)

문서: https://developers.cloudflare.com/agents/agent-class/communication-channels/voice/

```ts
import { Agent } from "agents";
import { withVoice, WorkersAIFluxSTT, WorkersAITTS } from "agents/voice";

const VoiceAgent = withVoice(Agent);
export class MyAgent extends VoiceAgent<Env> {
  transcriber = new WorkersAIFluxSTT(this.env.AI);
  tts = new WorkersAITTS(this.env.AI);
  async onTurn(transcript: string) {
    return "Heard: " + transcript;
  }
}
```

**Verified:** 설치 `agents/docs/voice.md` + Cloudflare Voice 문서.

### 3.2 Workers AI Whisper large v3 turbo (배치 후보)

문서: https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/  
청킹 튜토리얼: https://developers.cloudflare.com/workers-ai/guides/tutorials/build-a-workers-ai-whisper-with-chunking/

```ts
const res = await env.AI.run("@cf/openai/whisper-large-v3-turbo", {
  audio: base64,
  task: "transcribe",
  language: "ko",
  vad_filter: true,
  initial_prompt: "CRA site call. Terms: SAE, ICF, protocol deviation.",
});
// res.text, res.segments[], res.vtt, res.word_count
```

### 3.3 Workers AI Nova-3 (실시간/영문 중심; 한국어 1차 케이스에 부적합)

문서: https://developers.cloudflare.com/workers-ai/models/nova-3/  
언어 목록: https://developers.cloudflare.com/realtime/realtimekit/ai/transcription/

```ts
// HTTP batch shape is model-specific; Voice uses WebSocket session via WorkersAINova3STT
transcriber = new WorkersAINova3STT(this.env.AI, {
  language: "en",
  keyterms: ["SAE", "protocol"],
});
```

### 3.4 xAI Grok STT via Cloudflare

문서: https://developers.cloudflare.com/ai/models/xai/grok-stt/  
공급자: https://docs.grok.com/developers/model-capabilities/audio/speech-to-text

```ts
const response = await env.AI.run("xai/grok-stt", {
  url: "https://example.com/synthetic-call.m4a", // or file: data URI ≤25MB
  language: "ko",
  diarize: true,
  keyterm: ["SAE", "ICF", "CRA"],
});
```

참고: xAI는 한국어에서 `format=true`(ITN) 효과가 없다고 명시. **Verified:** xAI STT 문서.

### 3.5 ElevenLabs Scribe v3 via Cloudflare

문서: https://developers.cloudflare.com/ai/models/elevenlabs/scribe-v3/  
공급자: https://elevenlabs.io/docs/overview/capabilities/speech-to-text

```ts
const response = await env.AI.run("elevenlabs/scribe-v3", {
  source_url: "https://example.com/synthetic-call.mp3",
  language_code: "ko",
  diarize: true,
  num_speakers: 2,
  timestamps_granularity: "word",
});
```

### 3.6 OpenAI gpt-4o-transcribe via Cloudflare

문서: https://developers.cloudflare.com/ai/models/openai/gpt-4o-transcribe/  
OpenAI 파일 전사: https://developers.openai.com/api/docs/guides/speech-to-text

```ts
const response = await env.AI.run("openai/gpt-4o-transcribe", {
  file: "data:audio/m4a;base64,...",
  language: "ko",
  prompt: "Korean CRA phone call with English acronyms.",
});
// CF envelope: { state, result: { text }, gatewayMetadata }
```

### 3.7 AI Gateway / Unified Billing

- Providers list (Deepgram, ElevenLabs, OpenAI, xAI 포함): https://developers.cloudflare.com/ai-gateway/usage/providers/  
- Worker binding `env.AI.run` + gateway options: https://developers.cloudflare.com/ai-gateway/usage/worker-binding-methods/  
- Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/

---

## 4. 비용 추정 (5·10·30분)

**조회일:** 2026-12-10 (Asia/Seoul). **단위:** USD / audio minute (별도 표기 없으면 비스트리밍).  
**산술:** `cost = rate × minutes`. Think/Writer·R2·CPU는 제외(전사만).

| 모델 | 단가 출처 | 단가 | 5분 | 10분 | 30분 |
|---|---|---|---|---|---|
| `@cf/openai/whisper` | [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) Audio table | $0.0005 | $0.0025 | $0.0050 | $0.0150 |
| `@cf/openai/whisper-large-v3-turbo` | 동일 pricing 표 ($0.0005); 모델 페이지는 $0.000513 | $0.0005 사용 | $0.0025 | $0.0050 | $0.0150 |
| `@cf/deepgram/nova-3` HTTP | pricing 표 | $0.0052 | $0.0260 | $0.0520 | $0.1560 |
| `@cf/deepgram/nova-3` WS | pricing 표 | $0.0092 | $0.0460 | $0.0920 | $0.2760 |
| `@cf/deepgram/flux` WS | pricing 표 | $0.0077 | $0.0385 | $0.0770 | $0.2310 |
| `xai/grok-stt` | [CF Grok STT](https://developers.cloudflare.com/ai/models/xai/grok-stt/) | $0.001667 | $0.008335 | $0.01667 | $0.05001 |
| `elevenlabs/scribe-v3` | [CF Scribe v3](https://developers.cloudflare.com/ai/models/elevenlabs/scribe-v3/) $0.003333/min; ElevenLabs $0.20/hr | $0.003333 | $0.016665 | $0.03333 | $0.09999 |
| + Scribe keyterms | CF +$0.000833/min | +$0.000833 | +$0.004165 | +$0.00833 | +$0.02499 |
| `openai/gpt-4o-transcribe` | [CF model page](https://developers.cloudflare.com/ai/models/openai/gpt-4o-transcribe/) | $0.006 | $0.030 | $0.060 | $0.180 |

**참고:**
- Whisper 모델 페이지 단가와 pricing 표가 수 센트 퍼밀 수준으로 어긋난다 → 견적은 **pricing 표**를 우선. **Verified** 불일치.
- Third-party는 Unified Billing 크레딧·게이트웨이 수수료·환율·반올림이 붙을 수 있음 **Assumption**.
- Contact Log용 Think(Sol 등)는 전사비와 **별도**. 기존 회사 스모크에서 Think 턴이 ~$0.03–$0.09 수준이었음 **Verified**(handoff 기록)이나 오디오 작업 토큰량은 다름 **Assumption**.

---

## 5. 알려진 기술적 한계

1. **Voice SDK ≠ 배치 ASR.** 실시간 PCM·턴 감지·SQLite 대화용. 파일 Contact Log 파이프라인의 필수 계층이 아니다. **Verified.**
2. **한국어 1차 케이스에서 CF Nova-3 부적합.** RealtimeKit이 게시한 Workers AI Nova-3 언어 목록에 Korean 없음. **Verified.**
3. **Whisper(CF)는 저렴하고 타임스탬프(segment/VTT)가 있으나 화자분리 없음.** 다자 통화 Contact Log에 화자 라벨이 필요하면 부족. **Verified**(스키마) + **Assumption**(품질).
4. **장시간·대용량:** CF Whisper 공식 최대 길이/바이트 미공개; 요청 oversized 실패 사례와 1MB 청킹 튜토리얼이 존재. Worker 메모리·CPU·DO wall time·취소·부분 실패 재시도가 필요. **Verified**(커뮤니티+튜토리얼) / 정확한 한도는 **Unverified**.
5. **청킹 시 타임스탬프 재배치·경계 단어 손실** 위험. 오디오 인식 기반(무음/VAD) 청킹이 바이트 슬라이스보다 안전. **Assumption.**
6. **CF OpenAI 전사 바인딩은 diarize·verbose timestamps를 노출하지 않음**; `gpt-4o-transcribe-diarize`는 CF 카탈로그 unavailable. OpenAI native diarize 모델은 2027-02-26 shutdown 예고. **Verified.**
7. **과금 경계:** STT를 미계측 `env.AI`로 부르면 Mira 원칙 위반; Think binding으로 부르면 admission/usage 모델 불일치. ASR용 예약·usage 파서·unknown-spend 처리가 선행 과제. **Verified**(소스) + **Assumption**(확장 설계).
8. **Contact Log·Operational Records는 제품상 Planned(Slice 3).** 오디오 기능은 그 위에 “제안→CRA 승인” 패턴을 재사용하는 것이 맞고, 별도 Voice Agent/전사 마이크로서비스는 비례하지 않음. **Verified:** `/workspace/docs/features/operational-records.md`.
9. **타임스탬프 정확도·화자 신뢰도·전사 오류**는 모델·음질·전화 대역·겹침말에 좌우. 공급자 confidence가 있어도 임상 사실 확정에 사용 불가(ADR-53 정신). **Assumption** + 제품 원칙 **Verified**(ADR/feature docs).
10. **AI Gateway payload logging:** standing attestation은 `mira-dev`에서 payload logging·caching·retries 비활성. 새 게이트웨이/테스트 환경은 재입증 필요. 오디오/전문 로그 수집은 임상상 특히 위험. **Verified:** `/workspace/docs/development.md` standing attestation.

---

## 6. 권장 최소 실현 가능성 실험 (합성 오디오만)

**목표:** 한국어(+한영 혼용) 합성 통화 5–10분에서 (a) 전사 품질, (b) 화자분리, (c) 구간 타임스탬프, (d) 임상 용어(keyterm), (e) CF 경로·과금 관측을 비교.

**입력:** TTS로 만든 합성 한국어·한영 혼용 대화 2인 (실제 임상 데이터 금지). 용어: SAE, ICF, protocol deviation, 이상반응 등.

**비교 암 (최대 3):**
1. `@cf/openai/whisper-large-v3-turbo` (`language: "ko"`, `initial_prompt`) — 저비용·타임스탬프 기준선  
2. `xai/grok-stt` (`diarize: true`, `keyterm`) — CF third-party, 화자+단어 시각  
3. `elevenlabs/scribe-v3` (`diarize: true`, secondary language if exposed) — 혼용·화자 강점 후보  

**명시 예산(전사만, 상한):**  
- 암당 10분 × 3회 재시도 여유 ≈ 30 audio-minutes  
- 최악의 합: Whisper $0.015 + Grok ~$0.05 + Scribe ~$0.10 + keyterms ~$0.025 ≈ **~$0.20**  
- Think로 Contact Log 초안 1–2턴 여유 **$2.00** reservation 가정 시 총 실험 캡 제안: **$3.00** (전사+Think).  

**소유자 승인이 필요한 항목:**
- 유료 Workers AI / Unified Billing 크레딧 사용  
- AI Gateway에 xAI·ElevenLabs 경로(또는 Unified) 활성화·spend limit  
- `MIRA_PAID_EXECUTION` / 실험 preset / 회사 test 환경 사용 여부  
- payload logging이 꺼져 있는지 재확인(새 gateway면 attestation 갱신)  
- 결과 보존 위치(합성만; R2 수명)  

**성공 기준(기술):** 구간 인용 가능한 structured transcript JSON 산출; 화자 라벨이 있는 암에서 2화자 교차 발화 구분; Whisper만으로도 VTT/segments 존재; 실패 시 부분 청크 재시도 전략 문서화.  
**성공 기준(제품):** 합성 Contact Log 초안이 “원문 구간”을 가리키며, CRA 승인 전에는 proposed로 남음.  
**비목표:** Voice SDK, Twilio, 실전화, 규제 인증 주장.

---

## 7. Mira 통합 권장안 (Native Capability First / Simplicity / Progressive Integration)

### 7.1 최소 아키텍처 (별도 Voice Agent·전사 마이크로서비스 불필요)

```
[CRA upload]
   → private R2 + document registry (immutable version, SHA-256)
   → batch STT job (Worker/Workflow/Agent step; chunk + cancel + partial fail)
   → structured transcript artifact (segments: t0,t1,speaker?,text,confidence?)
      registered as project document / text source
   → existing Think reads transcript (+ optional audio interval metadata)
   → Contact Log / action items as proposals
   → CRA review & approval (Operational Records 패턴)
```

**Verified 재사용:** R2·레지스트리·Think·evidenceReference·제안/승인 분리(`operational-records.md`, `project-agent.ts`).  
**Assumption:** Cloudflare Workflows는 장기 잡에 유용할 수 있으나 Mira에 기존 Workflow 제품화가 없으므로, 1차는 DO Agent + 청킹 루프 + 명시적 job 상태로 충분할 수 있음(필요 시에만 Workflow 추가).

### 7.2 Progressive Integration

| 단계 | 내용 | 모델 |
|---|---|---|
| P0 연구/실험 | 본 문서 §6 합성 A/B | whisper-turbo vs grok-stt vs scribe |
| P1 내부 도구 | 합성/비임상 녹음 → transcript 문서화 → Think가 붙여넣은 노트처럼 Contact Log 초안 | 실험 승자 1개 |
| P2 증거 연결 | transcript segment를 evidenceReference 확장(`source-..-part-..` 또는 `t=start,end`) + UI에서 원본 오디오 구간 재생 | timestamps 있는 모델 필수 |
| P3 운영 기록 | Slice 3 Operational Records와 동일 승인 모델에 편입 | — |
| Deferred | 실시간 Voice Agent, Twilio, 통화 중 코파일럿 | Voice SDK |

### 7.3 Evidence traceability (기존 개념 확장, 새 인프라 금지)

현재: `readDocument`가 원본 선택 시 `evidenceReference` 예: `source-XX-part-YY.txt`와 `location`·`sha256`을 반환하고, 워크북은 E1/E2로 인용.  
**Verified:** `/workspace/src/agents/project-agent.ts` (약 478–490행), timeline workbook.

오디오 적합 확장(설계만):
- 원본 오디오 버전 SHA-256 + **transcript 버전** SHA-256을 함께 고정  
- 클레임 인용은 **transcript 구간**을 1차 증거로 하고, UI/검증기는 같은 구간의 **오디오 오프셋**으로 점프  
- 모델 confidence·speaker id는 **힌트**이며 approved Contact Log 사실이 아님 (ADR-53)

한계: 전사 오류 시 “정확한 인용”이 잘못된 텍스트를 고정할 수 있음 → CRA 재생 확인이 필수. 화자 라벨은 신원증명 아님. **Assumption.**

### 7.4 보안·임상 적합성

| 주제 | 권고 |
|---|---|
| 보관 | 원본 오디오·raw transcript·AI 해석·CRA 승인본을 **상태적으로 분리**. 삭제/보존은 org 정책; RealtimeKit managed transcript 7일 같은 타사 기본값을 Mira 기본으로 쓰지 말 것 |
| Gateway | standing attestation 유지: **payload logging off**, cache off, retries off. 오디오 본문 로깅 금지 |
| 제3자 | Whisper(CF-hosted)는 데이터가 Workers AI 경로; Grok/ElevenLabs/OpenAI는 third-party. ZDR 뱃지 ≠ 규제 준수 주장 금지 |
| 접근통제 | 기존 org/project/site/blinding 권한으로 오디오·transcript 동일 적용 |
| 계측 | STT 호출도 reservation + provider usage + unknown≠0. 자동 재시도로 이중 과금 금지 |

### 7.5 최종 권고 (한 줄)

**배치 Contact Log 경로에서는 Voice SDK를 채택하지 말고**, private R2 파일 → (계측된) Workers AI/`env.AI.run` 배치 STT → structured transcript를 기존 문서·evidenceReference·Think·CRA 승인 루프에 태우라. 한국어 1차 실험은 **`whisper-large-v3-turbo`(기준선) + `xai/grok-stt` 또는 `elevenlabs/scribe-v3`(화자·혼용)** 비교가 가장 비례적이다. `@cf/deepgram/nova-3`는 CF 노출 언어상 한국어 1차에 맞지 않는다.

---

## 조사 한계 / Unverified

- Cloudflare Docs MCP 미인증 → 대시보드 전용 한도·계정별 rate limit 미확인.  
- 한국어·한영 혼용 **실측 WER/CER** 없음(유료 호출 금지).  
- Deepgram 본사 API의 한국어 vs CF Workers AI 노출 차이 정밀 대조 미완.  
- `scribe_v2_medical`의 CF 노출 여부 미확인.  
- OpenAI `gpt-transcribe`의 CF 카탈로그 등재 여부: 이번 검색에서 **미확인**.  
- Mira 프로덕션 Gateway에 xAI/ElevenLabs Unified 경로가 이미 있는지는 비밀·대시보드 조회로만 확인 가능 → **미실시**.

---

## 출처 요약

- 설치: `agents@0.34.1`, `@cloudflare/think@0.24.0`, `agents/docs/voice.md`, `agents/dist/voice/*`  
- Cloudflare: Voice docs, Workers AI pricing, whisper / whisper-large-v3-turbo / nova-3, RealtimeKit transcription, AI models xai/grok-stt, elevenlabs/scribe-v3, openai/gpt-4o-transcribe, AI Gateway providers/bindings  
- OpenAI / xAI / ElevenLabs 공식 STT 문서  
- Mira: `AGENTS.md`, `docs/handoff.md`, `docs/architecture.md`, `docs/decisions/README.md`, `docs/development.md`, `docs/features/operational-records.md`, `src/agents/project-agent.ts`
