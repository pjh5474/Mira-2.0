# Mira Container Memory 과금 조사 ($15.78 → $19.96)

> **Reconciled (2026-12-11, read-only, live analytics):** see [runs/billing-recon/RESULTS.md](../../runs/billing-recon/RESULTS.md). $20.36 list = Production orphans 521 GiB-h ($4.69, 12-07~09) + company-test idle 8 GiB orphans 1,741 GiB-h ($15.67, until 12-11 01:00 UTC); nothing since. Cause B confirmed; no ongoing leak.

조사 범위: 읽기 전용. 저장소·배포·컨테이너·유료 추론·Cloudflare 설정·임상 데이터는 변경하지 않음.  
라이브 과금/런타임: 이 환경에서 `wrangler`/`cf` 미설치, Cloudflare MCP `needsAuth`, 관련 env var 이름 없음 → **live billing 및 runtime state는 이번 턴에서 검증하지 못함**.

라벨: **Observed** = 파일/커밋/명령 출력, **Documented** = 공식 문서(확인일 2026-12-11), **Assumption** = 추론.

---

## 1) 가장 유력한 원인

**지연 반영된 과거(특히 Production orphan) 사용량 + company-test의 수정 전 idle 잔여 청구.** 수정 이후에도 새 lifecycle 결함으로 계속 새는 패턴이라고 보기엔 증거가 약하다.

근거:

1. **Documented** 요금: provisioned memory, `$0.0000025` / GiB-second; Workers Paid에 **25 GiB-hours/month** 포함. 청구는 실행 중일 때만, sleep/stop/destroy 후 중단. ([Containers pricing](https://developers.cloudflare.com/containers/platform/pricing/), dateModified 2026-12-07)
2. **Documented** Billable Usage는 **일 단위 갱신**(실시간이 아님). 대시보드 누적액이 나중에 올라가는 것이 가능. ([Billable usage](https://developers.cloudflare.com/billing/manage/billable-usage/); [Billable Usage API 블로그](https://blog.cloudflare.com/billable-usage-api/) “updated daily”)
3. **Observed** Production orphan (handoff, 점검 2026-12-11 ~04:00 UTC = Asia/Seoul 13:00): DO `6031b7b7…` 약 50 h, `2ce6cdd0…` 약 17 h, 이후 활동 없음. 8 GiB 가정 시  
   `(50+17) h × 8 GiB = 536 GiB-h ≈ 1,929,600 GiB-s ≈ $4.82` — 증가분 **+$4.18**(≈ 464 GiB-h / 1,672,000 GiB-s)과 같은 규모. (`origin/develop` `docs/handoff.md`, commit `4de6cbe`)
4. **Observed** company-test의 Dec-8 Studio orphan 2개(`68ea7910…`, `judge-3a996545…`)는 수동 `harness.stop()`으로 정지. idle timeout이 왜 실패했는지는 코드로 설명되지 않음. (`docs/handoff.md`)
5. **Observed** 수정(`c19c3c9`)은 **company-test에만** 배포됨. Production(`mira-company-dev`)은 pre-fix. 다만 Production은 12-09 10:00 UTC 이후 컨테이너 활동 없음 → **+$4.18의 주원인은 ‘미배포로 인한 신규 누수’가 아니라 ‘이미 발생한 사용의 지연 청구’** 쪽이 더 맞음.

분류: **B (historical usage reported later)** 가 1순위. A(정상 최근 개발 사용)는 소액 기여. C(현재 idle/orphan)는 문서상 0 running. D(레거시/타 앱)는 company 계정 앱만 Mira. E는 GraphQL 일별 분해 없이는 잔여.

---

## 2) Live observations

**이번 조사 환경에서는 live 관측 없음.**

확인한 것:

- `wrangler` / `cf`: command not found
- Cloudflare MCP: `needsAuth` (인증 요청하지 않음)
- CF/WRANGLER env var 이름: 없음

Owner가 실행할 읽기 전용 절차(권한: Account Containers Read + Analytics Read + Billing Read; company 프로필/`wrangler auth token`):

```bash
# 앱/인스턴스 스냅샷 (historical billing 아님)
curl -sS -H "Authorization: Bearer $TOKEN" \
  "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/containers/applications"
# per app: .../containers/applications/<id>/instances
# 또는: npx wrangler containers list / containers instances <APPLICATION_ID> --json
# GET .../containers/usage → live snapshot only (not historical billable)

# 과금 추정에 맞는 GraphQL (micro-VM overhead 포함)
# dataset: containersUsageAdaptiveGroups
# sum.allocatedMemory = byte-seconds → GiB-seconds = value / (1024^3)
# group by date, applicationId, instanceId
# 참고: handoff에 따르면 applicationId 서버 필터가 빈 결과를 줄 수 있어 client-side filter 필요

# 일별 청구 정렬
# Dashboard → Manage Account → Billing → Billable Usage
# 또는 Billable Usage API (일 단위)
```

**Observed (이전 세션, 재검증 안 함):** company-test 0 running 확인 후 orphan stop; Production `mira-company-dev-documentagent` 0 active/0 starting; Production 12-09 이후 무활동. (`docs/handoff.md`)

---

## 3) Container application / environment inventory

| Worker / env | Account | Branch deploy rule | Repo instance config | Deployed fix (3 GiB + `#releaseContainer`) | Images (repo) | Lifecycle ownership |
|---|---|---|---|---|---|---|
| `mira` (top-level) | personal `ad95030a…` | 거의 미사용 | `DocumentAgent` only, no images | N/A | none | harness |
| `mira-dev` (`env.dev`) | personal | 수동 | code: `AGENT_INSTANCE` 3 GiB / `READER` 2 GiB after `c19c3c9` | **Cannot verify** (company login으로 unreachable; handoff) | reader/writer/judge digests in `wrangler.jsonc` | DO + harness `idleTimeoutMs` 30 min |
| `mira-company-dev` | company `3f56ec33…` | **Production = `main` only**, manual `mode.mjs` | same code on `main`/`develop` after merge | **Not deployed** (Observed: handoff “Production runs pre-fix”; “No Production deployment”) | writer `63ebfba7…`, judge `b9d1a187…`, reader `0596fb35…` | pre-fix: idle 30 min only; no admin sweep on that version |
| `mira-company-test` | company | **`develop`** | same | **Yes** (Observed: idle-release live; peaks 0.77–1.09 GiB on 3 GiB; deploy notes `5f2b4259` / later versions) | writer `df06b72b…`, judge `b01fc691…` (V2-A) | `#finish` → `#releaseContainer`; sweep routes |

**Repo vs deployed:**

- **Observed** 인스턴스 크기는 `wrangler.jsonc`가 아니라 코드: `src/agents/document-agent.ts:147-157` `AGENT_INSTANCE={vcpu:2,memoryMib:3072,diskMb:8000}`, Reader `2048` MiB. 이전 `"standard-3"` (8 GiB).
- **Observed** `c19c3c9` ∈ `origin/main`, `origin/develop`, `v2.0.0-pilot.2`.
- **Assumption** 새 인스턴스는 다음 `start()`부터 새 크기 적용 (durable_object 정책: 실행 중 인스턴스는 시작 시 옵션 유지). ([Lifecycle](https://developers.cloudflare.com/containers/concepts/architecture/))
- **Cannot verify now** 각 환경의 현재 Worker version id / 실제 provisioned memory — live API 필요.

앱 이름 관례: handoff의 `mira-company-dev-documentagent` (Worker name + class).

---

## 4) Expected vs unexplained usage (reconciliation)

### 산수 (Documented rate)

| 항목 | 값 |
|---|---|
| Rate | `$0.0000025` / GiB-second |
| +$4.18 | **1,672,000 GiB-seconds** = **464.44 GiB-hours** |
| 8 GiB 환산 | **58.06 instance-hours** |
| 3 GiB 환산 | **154.81 instance-hours** |
| Included | **25 GiB-hours/month** (= 90,000 GiB-s ≈ list $0.225 if billed) — 초과분만 청구 |

### 표

| Cat | 설명 | 규모 (추정) | Confidence | Data |
|---|---|---|---|---|
| **A** | 최근 company-test 정상 사용 (Workspace ws-live, Judge layout, Reader/large-doc). 수정 후 3 GiB + 즉시 release면 소액 | 예: 8 runs × 15 min × 3 GiB ≈ $0.05; Reader 다수 턴도 수 센트 | Medium | run records in `runs/ws-live-1/` (부분 timings); 전체 배치 GraphQL 없음 |
| **B** | **지연 청구된 과거 사용** — Production orphan 50 h+17 h @8 GiB ≈ **$4.82**; Dec-8 company-test orphan 잔여; `$15.78`에 아직 안 잡힌 pre-fix 30 min idle tails | **+$4.18와 가장 잘 맞음** | **Medium–High** | handoff Production 점검; Billable Usage 일별 미조회 |
| **C** | 현재 idle/orphan | 문서상 0 running | Medium (당시 기록) | 재검증 필요 |
| **D** | 레거시/무관 앱; personal `mira-dev`는 **다른 계정** | company 청구에 미포함 가정 | Medium | account_id in `wrangler.jsonc` |
| **E** | 위 합으로 설명 안 되는 잔여 | GraphQL 없으면 미확정 | Low | `containersUsageAdaptiveGroups` by date/app |

**결론:** +$4.18은 **비정상 신규 누수라기보다, 이미 끝난 orphan/idle 사용의 지연 누적**으로 보는 것이 타당. 완전 증명은 일별 `containersUsageAdaptiveGroups` / Billable Usage 대조가 필요.

---

## 5) Confirmed lifecycle defects

### Fixed on company-test (pre-fix defect)

1. **Terminal run이 컨테이너를 안 멈춤** → 매 run 후 `idleTimeoutMs` 30 min(+ grace) 청구. **Observed:** `docs/handoff.md` ($15.78 원인); 수정 `c19c3c9` — `#finish` → `waitUntil(#releaseContainer)` (`document-agent.ts:1429-1442`).

### Still open / residual (code evidence)

2. **`#releaseContainer`가 open operation이면 skip** (`:1440-1441`). `stop()`이 새 컨테이너를 깨울 수 있어서 의도적. Fallback = 30 min idle. **Confirmed design trade-off.**
3. **Release 실패 삼킴** (`stop().catch(() => undefined)`, 60 s bound). 실패 시 idle에만 의존. **Observed** code.
4. **Idle timeout이 orphan을 못 죽인 사례** (Dec-8 Writer/Judge). 원인 코드로 불명. Mitigations: stop-on-finish + admin sweep. **Observed** handoff.
5. **Production still pre-fix** — 사용 시 동일 누수 재발 가능. 현재 무활동. **Observed** handoff.
6. **Staging 중 컨테이너 손실**은 최대 20 min stage deadline까지 감지 지연 (`docs/limitations.md`, I2). 예약/외관 이슈; memory는 해당 구간 청구 가능.

### Not a post-terminal billable leak (with evidence)

- Preview/download: R2 (`product/api.ts` preview → `MIRA_FILES.get(previewKey)`).
- `extractDocument`: Workers AI `toMarkdown` / Worker DOCX walk — **no container** (`document-text.ts`).
- `status()`: terminal이면 `#drive` 안 함 (`:755-761`). Active run polling/`guard` 15 s는 **실행 중** DO activity로 inactivity를 리셋할 수 있음 (**Documented** Sandbox lifetime: request/alarm = activity).

---

## 6) Repository locations needing correction (if cause confirmed)

| Location | Issue |
|---|---|
| `src/agents/document-agent.ts` `#releaseContainer` / `LIFECYCLE_TIMING.releaseMs` | open-op skip·silent failure 관측성 부족 |
| same, `idleTimeoutMs: 30 * 60 * 1000` | 수집 후 즉시 stop이면 30 min은 과도; fallback만 짧게 |
| `src/index.ts` admin container/sweep | Production에 수정 배포 전까지 운영 불가 |
| Production deploy of `c19c3c9`+ (owner-authorized) | pre-fix 코드 잔존 |
| Unexplained idle-timeout failure | 재현/플랫폼 이슈; 코드 가설만으로 수정 금지 |

---

## 7) Minimal corrective actions (원인 확정 후)

1. **Owner:** company 계정 Billable Usage에서 Container Memory 일별 분해 → +$4.18 날짜가 12-07…09(Prod orphan) / 12-08…11(test orphan)과 맞는지 확인.
2. **GraphQL** `containersUsageAdaptiveGroups` (date × applicationId): `mira-company-dev-documentagent` vs `mira-company-test-documentagent`.
3. **Production에 lifecycle+sizing 배포는 사용 재개 전** (지금 무활동이면 급하지 않음). 배포 전 `POST /api/admin/containers/sweep` (metadata)로 0 running 재확인.
4. **유지:** terminal `#releaseContainer`, sweep, 3 GiB (실측 peak 근거). 무조건 메모리 추가 축소·아키텍처 교체 비권장.
5. **선택:** release skip/failure를 run record에 기록; fallback idle을 수집 후 수분 단위로 축소(수집 손실과 저울질).
6. **가시성:** 기존 GraphQL + Billable Usage만 사용; 신규 모니터링 프레임워크 금지.

---

## 8) Remaining unknowns / exact evidence needed

| Unknown | Evidence / command |
|---|---|
| +$4.18의 일별·앱별 귀속 | Billable Usage UI; `containersUsageAdaptiveGroups` by `date`,`applicationId`; byte-seconds→GiB-s |
| Production orphan 정확 초·실제 GiB | instances history / GraphQL `instanceId` / `sum.allocatedMemory` |
| Dec-8 test orphan 실제 가동 시간 | 동일; 대시보드 instance created/stopped |
| company-test 현재 provisioned memory | 새 Writer start 후 instance info 또는 metrics allocated memory |
| Production/mira-dev 현재 Worker version | `wrangler deployments status --env company-dev\|dev --json`; `/api/studio/status` |
| idle timeout bypass 원인 | 재현 시 DO alarm/request 로그; harness idle vs `setInactivityTimeout` |
| 포함분 25 GiB-h 소진 여부 | Billable Usage “included” vs billable columns |

**이 환경에서 실행 불가했던 live 명령 요약:** `wrangler whoami`, `wrangler containers list`, containers applications/instances API, GraphQL usage, Billable Usage API.

---

## Appendix: Official billing / lifecycle (Documented, 2026-12-11)

- **Provisioned vs consumed:** memory/disk = provisioned; CPU = active usage.
- **Billable states:** running/actively started; sleep 후 중단. Idle instance still billed while running ([Sandbox lifetime](https://developers.cloudflare.com/sandbox/concepts/lifetime/)).
- **stop/destroy:** `destroy()` immediate; inactivity timeout up to 6 h; timeout resets on DO activity (request, alarm, stream, accepted WebSocket); **code inside container does not count**; timeout **does not survive DO restart** — re-set after start/constructor.
- **Historical APIs:** GraphQL adaptive groups (≥ ~31 days); Billable Usage daily. `GET .../containers/usage` = **live snapshot only**, not historical billable. Do not assume per-instance invoice lines unless Billable Usage/GraphQL shows them.
- **CLI:** `wrangler containers list|info|instances`; newer `cf containers applications list` / instances.

## Appendix: main vs develop

- **Observed:** `c19c3c9` on both. Production deploy only from `main`; company-test from `develop` (ADR-77 / handoff).
- develop은 pilot.2 이후 Contact Log/Audio 등 앞섬; **컨테이너 lifecycle/sizing 핵심은 공유**. 차이는 **배포 적용 여부**(test yes / Production no).
