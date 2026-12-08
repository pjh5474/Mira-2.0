# E1 evidence-integrity investigation (independent, Grok, 2026-12-08)

The owner supplied this independent investigation on 2026-12-08 as the basis for the [evidence byte recovery](../experiments/evidence-byte-recovery.md). It is preserved verbatim (Korean original). Line references in its code quotations are as they were when the investigation was written. The recovery record checks its findings independently and widens its scope: the same checkout affected 43 manifests, not only the 7 named here.

---

역사적 E1 바이트는 신뢰할 수 있습니다. 이 Windows 작업 복사본만 2026-12-04 09:07:42의 `git pull --ff`가 `core.autocrlf=true`로 텍스트를 CRLF로 다시 쓰면서 해시 검사와 어긋났습니다. 해시 파일은 바뀌지 않았고, DOCX 품질 릴리스를 막을 문제는 아닙니다.

## 1. 결론

권위 있는 기록은 `docs/experiments/e1-evidence.sha256` 44개 항목입니다. 커밋 `d7cc9b5`(2026-11-28)에서 한 번 들어갔고 이후 커밋은 없습니다. 40개 raw 기록과 `raw.sha256`, `report.json`, `report-stdout.json`의 원본 LF 바이트는 Git 객체와 이 매니페스트가 서로 같습니다. `human-review.json`만 매니페스트와 현재 디스크가 CRLF 원본이고, Git 객체는 그 파일에서 CR을 뺀 LF입니다.

누락, 추가, 잘림, 다른 바이트 차이는 없습니다. CR을 제거하면 44개 모두 Git 객체와 바이트가 같습니다. 작업 복사본으로 다시 계산한 점수는 역사적 24/40, 독립 21/40, 날짜 조회 0/6, 원래 채점기의 거짓 `EXECUTED` 13입니다. 실패하는 테스트는 이 점수까지 도달하지 못합니다.

## 2. 개발자 주장과 검증

| 주장 | 검증 |
| --- | --- |
| `test:e1-preservation`이 이 Windows 트리에서 실패한다 | 확인. `raw/T01.json` 실제 `dba64aaa…`, 기대 `e7d0db2c…`. |
| `verify:e1-evidence`도 실패한다 | 확인. 지금 43건 `CHANGED`. 44건 전체가 아닙니다. `human-review.json`은 통과합니다. |
| DOCX 작업 이전부터 실패했다 | 확인. 객체 ID는 `80d225c` 이후 그대로이고, 작업 복사본 시각은 2026-12-04 09:07:42입니다. |
| raw 40개가 Windows 줄바꿈이다 | 확인. 40개 모두 CR은 CRLF 안에만 있고, 고아 CR은 0입니다. |
| CR을 빼면 40개 해시가 맞다 | 확인. 같은 관계가 매니페스트 44개 전체에도 성립합니다. |
| 2026-12-04에 다시 쓰였다 | 확인. 수정 시각 `2026-12-04T00:07:42Z`(KST 09:07:42). 생성 시각은 2026-11-27로 남아 있어, 지운 뒤 새로 만든 것이 아니라 덮어쓴 것입니다. |
| 원인은 Git 체크아웃의 줄바꿈 변환이다 | 이 작업 복사본에서는 확인. 시스템 `core.autocrlf=true`(`C:/Program Files/Git/etc/gitconfig`). 저장소 재정의는 없습니다. |
| 파일이 gitignore 상태의 로컬 증거다 | 2026-12-04 이전에는 맞습니다. `80d225c`가 `.gitignore`의 `runs/*`를 지운 뒤부터는 추적 파일입니다. 지금 무시되는 것은 `runs/sim-wren/`뿐입니다. |
| 커밋된 객체가 매니페스트 40/40과 같다 | raw 40개는 맞습니다. 매니페스트 전체로 보면 43/44입니다. `human-review.json` 객체는 다릅니다. |
| 해시와 증거를 고치려고 수정하지 않았다 | 해시 파일과 객체 ID는 그대로입니다. `git status`도 깨끗합니다. autocrlf가 작업 복사본의 CR을 숨깁니다. |

12월 4일 `docs/limitations.md`의 “원인 불명, T01만”과 12월 8일 문서의 “체크아웃 때 autocrlf”는 서로 다른 시점의 기록입니다. 나중 설명이 실제 동작과 맞습니다. `test:e1-preservation`은 `runs/think-feasibility/raw.sha256`의 첫 줄이 T01이라 첫 불일치에서 멈춥니다. 불일치가 T01뿐이라는 뜻은 아닙니다.

## 3. 원인

증거 작성기는 LF를 씁니다.

```123:125:scripts/think-feasibility.mjs
  const text = JSON.stringify(rec, null, 1);
  writeFileSync(`${OUT}/raw/${u.id}.json`, text);
  appendFileSync(`${OUT}/raw.sha256`, `${createHash("sha256").update(text).digest("hex")}  raw/${u.id}.json\n`);
```

`JSON.stringify`와 그 해시가 매니페스트의 LF 바이트입니다. 이 작업 복사본의 reflog에는 `80d225c`를 만든 커밋이 없습니다. 08:58에 `b97f5ab`로 fast-forward한 다음 기록은 이것뿐입니다.

`73c04e1 HEAD@{2026-12-04 09:07:42 +0900}: pull --ff --recurse-submodules --progress -- origin: Fast-forward`

`80d225c`(09:04:35, `run / log`, 증거 추가와 `runs/*` 무시 해제)는 `73c04e1`의 조상입니다. 이 클론은 그 커밋을 pull로 받았고, 체크아웃이 2026-11-27에 만들어진 기존 파일을 제자리에서 덮었습니다. 수정 시각이 `git ls-files` 순서와 같습니다. `human-review.json`, `raw.sha256`, `raw/A01.json` … `raw/U06.json`, `report-stdout.json`, `report.json`, `run-summary.json`, `run.log`. Git은 디렉터리 이름에 슬래시를 붙여 비교하므로 `raw.sha256`이 `raw/`보다 앞섭니다. 일반 디렉터리 정렬이나 편집기 저장과 다른 순서입니다.

활성 hook은 없습니다. 시스템 gitattributes에 `* text=auto`도 없습니다. `.gitattributes`는 `runs/`를 LF로 고정하지 않습니다.

`human-review.json`은 11월 28일 해시가 이미 CRLF였습니다. `80d225c`의 autocrlf clean이 객체에서는 CR을 제거했습니다. 09:07 체크아웃의 smudge가 CR을 다시 넣어, 디스크는 매니페스트와 다시 일치합니다. 객체 SHA-256 `15351cecd03ab658…`는 매니페스트 `3636ad24568159…`와 다릅니다.

## 4. 해시 대조

| 구분 | 결과 |
| --- | --- |
| 매니페스트 | 44경로. raw 40 + `raw.sha256` + `report.json` + `report-stdout.json` + `human-review.json` |
| 디스크 = 매니페스트 | `human-review.json` 1개 |
| Git 객체 = 매니페스트 | 나머지 43개. 객체는 `80d225c` 이후 변경 없음 |
| CR 제거 후 디스크 = 객체 | 44/44. 다른 바이트 차이 없음 |
| `git show`와 `git cat-file` | 44개 모두 같은 바이트. 객체 쪽 변환은 없음 |
| raw 목록 | 40개, 추가 파일 없음. `raw.sha256` 안의 40개 해시는 매니페스트와 같음 |
| 매니페스트 밖 | `run-summary.json`, `run.log`도 같은 시각에 CRLF가 됐지만 해시 목록에 없음 |

`verify:e1-evidence`는 방금 43건 실패로 끝났습니다. `test:e1-preservation`은 T01에서 끝났습니다.

## 5. 테스트가 맞는 계약인가

두 명령은 같은 작업 복사본 손상을 봅니다. 계약은 정확한 바이트입니다.

```14:15:scripts/verify-e1-evidence.mjs
  const got = createHash("sha256").update(readFileSync(f)).digest("hex"); // bytes, never text: line-ending conversion is detected as a change
  if (got !== hash) problems.push(`CHANGED ${f}`);
```

```28:28:scripts/test-e1-preservation.mjs
  for (const row of rows) { const [hash, path] = row.trim().split(/\s+/); assert.equal(sha(readFileSync(root + path)), hash, `${path} must be unchanged`); }
```

Windows용 결함은 없습니다. Node는 바이트를 그대로 읽습니다. 점수 재계산은 디스크의 CRLF JSON으로도 24, 21, 0, 13을 그대로 재현했습니다. 줄바꿈을 허용하도록 테스트를 느슨하게 만들 이유는 없습니다. 테스트 주석의 “git-ignored”는 `80d225c` 이후 설명이 오래됐을 뿐, 실패 원인은 아닙니다.

## 6. 같은 pull의 다른 증거

같은 09:07:42 체크아웃이 추적 중인 텍스트 증거를 같이 덮었습니다. 객체는 LF 원본이고 디스크만 CRLF인 항목은 다음과 같습니다.

- `docs/experiments/s0-think-01-evidence.sha256`: 46개 중 19개
- `docs/experiments/sol-smoke-evidence.sha256`: 18개 중 13개
- `runs/gate2-baseline.sha256`: 11개 중 5개
- `runs/judge-eval/FROZEN.sha256`: 3개 중 2개
- `runs/rev-eval/REVISED.sha256`: 4개 중 2개

반대로, 디스크가 매니페스트와 같고 Git 객체만 LF로 줄여진 파일이 있습니다. `runs/gate2-s01/manifest.json`, `runs/gate2-s01/trace.txt`, `runs/knowledge-s1/common.mjs`, `probe-count-tokens.mjs`, `verify-case.mjs`. Knowledge 실행 기록 82개는 디스크와 객체가 모두 매니페스트와 같습니다.

DOCX 증거는 이번 손상과 무관합니다. `docx-quality-v0-evidence.sha256` 390/390, `docx-quality-v1-evidence.sha256` 129/129이 디스크와 일치합니다. `docs/experiments/**/*.png` 11개는 작업 복사본과 객체가 같고 PNG 청크 CRC도 유효합니다. `ae94713`의 `docs/experiments/**/*.png binary`는 텍스트 변환을 막는 장치이며, 이번 CRLF pull과 같은 사건이 아닙니다.

별도로, `eol=lf`인데 작업 복사본이 아직 CRLF인 추적 파일이 16개 있습니다. `src/studio/findings.ts`, `scripts/test-unit.mjs` 등입니다. 속성을 넣은 뒤 갱신하지 않은 체크아웃 잔여이며, 이번 조사에서는 해시까지 확장하지 않았습니다.

## 7. 복구와 예방

해시를 다시 만들지 않습니다. 원본은 이미 있습니다.

1. 객체가 매니페스트와 같은 파일만 `git -c core.autocrlf=false checkout -- <path>`로 되돌립니다. E1에서는 `human-review.json`을 제외한 43개입니다.
2. `human-review.json`과 위의 class C 파일은 지금 디스크가 원본입니다. autocrlf를 끄고 체크아웃하면 LF 객체가 원본 CRLF를 덮어 해시가 깨집니다.
3. 그 다음에야 해당 경로를 `-text`로 고정합니다. 고정 전에 `git add`하면, 아직 CRLF인 class L 파일이 객체에 들어가 매니페스트와 어긋납니다.
4. class C는 `-text`가 인덱스에 있는 상태에서 현재 디스크 파일을 추가해야, 저장 객체가 매니페스트의 CRLF와 같아집니다. 해시 파일은 수정하지 않습니다.
5. 테스트는 그대로 둡니다.

이 머신만 `core.autocrlf=false`로 두는 것은 다음 Windows 클론을 보호하지 못합니다. 속성을 커밋하는 쪽이 재발을 막습니다.

## 8. 제안하는 변경

지금 적용하지 않았습니다. `.gitattributes`에 다음을 추가하는 것이 범위입니다.

```
runs/think-feasibility/** -text
runs/gate2-s01/**        -text
runs/s0-think-01/**      -text
runs/sol-smoke-01/**     -text
runs/judge-eval/**       -text
runs/rev-eval/**         -text
runs/knowledge-s1/**     -text
```

`*.py text eol=lf`보다 뒤에 두면 Python 줄 규칙이 다시 이깁니다. 증거 바이트를 지키려면 이 줄들이 최종이어야 합니다. 복구 커밋에는 속성, class L의 LF 복원 결과, class C의 현재 매니페스트 바이트만 포함해야 합니다. `docs/development.md` 134행의 “`runs/`는 gitignore”는 `80d225c` 이후 사실과 다릅니다. 문서 수정은 복구 커밋에 함께 두는 정도면 됩니다.

## 9. DOCX 릴리스를 막을 일인가

막지 않습니다. 실패는 DOCX 변경 이전의 체크아웃 변환이고, DOCX 증거 해시는 모두 일치합니다. 이 Windows 트리에서 두 E1 명령이 통과한다고 적지만 않으면 됩니다.

## 10. 남은 불확실성

`80d225c`를 만든 다른 클론의 작업 복사본은 보지 못했습니다. 이 클론의 객체와 매니페스트 대조에는 영향이 없습니다. `docs/experiments/*.sha256` 전체를 열지는 않았고, 같은 pull에 들어간 역사적 run 매니페스트를 우선 확인했습니다. `eol=lf`인데 CRLF로 남은 16개 파일의 해시 영향은 조사하지 않았습니다.
