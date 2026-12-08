# Mira 2.0

Mira is a project-aware, Skill-driven clinical research agent platform. Think with GPT-6-Luna discovers authorized evidence, applies CRA workflow knowledge and produces source-linked replies and editable artifacts. The Claude Code Harness remains available for specialist work. Mira must demonstrate a meaningful advantage in quality, convenience or project context over using general-purpose ChatGPT or Claude directly.

[한국어](#누구를-위한-에이전트이고-어떤-업무를-대신하는지)

## Who it is for and what it does

Mira is for the people who run clinical studies at a CRO or sponsor:
- **CRAs** (clinical research associates) who monitor study sites;
- **PMs** (project managers) who coordinate projects, sites and teams;
- **Reviewers and QA** who check documents before they are approved and issued.

It takes over the routine work of an assigned study. People keep every decision:
- **Finding and reading project evidence.** The user describes a task in a conversation. Mira finds and reads the authorized originals: protocol, monitoring plan, visit notes, and company SOPs, templates and working files. It works from the PDF, DOCX and XLSX files themselves, not from summaries, and cites where each fact came from.
- **Asking before it drafts.** When a fact, procedure or decision is missing or two sources conflict, Mira asks focused questions. It records which answers came from the user and which came from documents.
- **Drafting documents.** It proposes a document, such as a monitoring follow-up letter, with its sources and required content. After a person approves the run, a Writer produces an editable DOCX on the company template.
- **Preparing human review.** Drafts go into review requests and queues for content review and formal approval.

Mira never approves, signs or releases anything. Run approval, content review, formal approval and external release are separate acts by permitted people ([AGENTS.md](AGENTS.md#principles)).

## Progress: what works now and what does not yet

Status as of 2026-12-08. The [feature documentation](docs/features/README.md) has the full status of each feature. Only **synthetic data** is allowed. Real clinical data and production use are not authorized ([ADR-57](docs/decisions/adr-057-s4-final-disposition-core-system-readiness-closure-and.md)).

### What works now

| Capability | Evidence |
| --- | --- |
| Sign-in, organizations, roles and permissions, projects, sites and team | Independently verified |
| Project document registry with immutable versions; Company Knowledge (SOPs, templates, working files) | Independently verified / developer verified |
| Private conversations with Think, which finds and reads authorized originals (PDF, DOCX, XLSX) | Cloudflare runtime verified; discovery and reading confirmed by the owner in a company smoke test |
| Document production: proposal, run approval, Writer DOCX draft, export and sharing | Owner accepted on synthetic data; a paid Writer produced a SIM-WREN follow-up letter |
| Review requests, review queues and human formal approval | Independently verified |
| React frontend at `/app/` | Synthetic-data pilot on `company-dev` (`v2.0.0-pilot.1`), accepted for the pilot ([ADR-77](docs/decisions/adr-077-production-test-separation-and-continuous-pilot.md)) |
| Clinical Intelligence Slices 1 and 3: grounded drafting handoff and clarification before approval | Implemented locally on `develop`; owner accepted within their offline, scripted scope |
| Slice 2: controlled-template verification | Implemented locally and exercised offline ([ADR-80](docs/decisions/adr-080-controlled-template-verification-applicability.md)) |

### Not yet working or not yet proven

- **Clinical quality is unproven.** The SIM-DAL recovery remains an official **FAIL** because the delivered tracker left out a required typed target date. The held-out DOCX V2-B report also remains a **FAIL**. SIM-WREN found content-completeness and layout problems that are still open. A required-content false negative has not been investigated yet.
- **Live behavior is still unmeasured.** Nobody has yet measured, on live models, how well Mira asks clarifying questions, how closely the Writer follows templates and repairs, or how well it handles a new case.
- **Judge-assisted review** exists only in Studio. The paid Judge baseline is waiting for execution approval. Finding-level decisions, revision and re-review are not in the product yet.
- **Planned, not built:** release (issuance and transmission), Contact Log, Tasks and Issues, the Monitoring Companion (visit preparation, MVR and follow-up letters, action tracking), Calendar and Portfolio, IRB Watch, and enterprise connectivity (NAS, email, EDC).
- **Proposals awaiting owner approval:** a scoped native Think context and an optional procedural specialist adapter.
- **Security:** development credential rotation and revocation are still open, and they gate the affected environments ([limitations](docs/limitations.md#development-credential-and-browser-profile-exposure)).
- Any further deployment and any paid evaluation each need separate owner authorization.

## 누구를 위한 에이전트이고, 어떤 업무를 대신하는지

Mira는 CRO나 스폰서에서 임상시험을 운영하는 사람들을 위한 에이전트입니다.
- 시험기관을 모니터링하는 **CRA**
- 프로젝트, 시험기관, 팀을 조율하는 **PM**
- 승인과 발행 전에 문서를 검토하는 **검토자와 QA**

Mira는 담당 시험의 반복 업무를 대신하고, 모든 결정은 사람이 내립니다.
- **프로젝트 근거 찾기와 읽기.** 사용자가 대화로 업무를 설명하면 Mira가 접근이 허가된 원본을 찾아 읽습니다. 프로토콜, 모니터링 계획서, 방문 기록과 회사 SOP, 템플릿, 작업 파일이 대상입니다. 요약본이 아닌 PDF, DOCX, XLSX 원본으로 작업하고, 각 사실의 출처를 밝힙니다.
- **초안 작성 전 질문.** 사실, 절차, 결정이 빠져 있거나 두 출처가 서로 다르면 필요한 내용을 질문합니다. 어떤 답이 사용자에게서 왔고 어떤 답이 문서에서 왔는지 구분해 기록합니다.
- **문서 초안 작성.** 모니터링 후속 서신(follow-up letter) 같은 문서를 출처와 필수 내용과 함께 제안합니다. 사람이 실행을 승인하면 Writer가 회사 템플릿으로 편집 가능한 DOCX를 만듭니다.
- **사람의 검토 준비.** 초안은 내용 검토와 공식 승인을 위한 검토 요청과 검토 대기열로 넘어갑니다.

Mira는 어떤 문서도 승인, 서명, 발행하지 않습니다. 실행 승인, 내용 검토, 공식 승인, 외부 발행은 권한이 있는 사람이 각각 따로 수행합니다([AGENTS.md](AGENTS.md#principles)).

## 진행 상황: 지금 되는 것과 아직 안 되는 것

2026-12-08 기준입니다. 기능별 전체 상태는 [기능 문서](docs/features/README.md)에 있습니다. **합성 데이터**만 사용할 수 있으며, 실제 임상 데이터와 운영 사용은 허가되지 않았습니다([ADR-57](docs/decisions/adr-057-s4-final-disposition-core-system-readiness-closure-and.md)).

### 지금 되는 것

| 기능 | 검증 근거 |
| --- | --- |
| 로그인, 조직, 역할과 권한, 프로젝트, 시험기관, 팀 | 독립 검증 완료 |
| 버전이 고정되는 프로젝트 문서 등록부, Company Knowledge(SOP, 템플릿, 작업 파일) | 독립 검증 / 개발자 검증 |
| 허가된 원본(PDF, DOCX, XLSX)을 찾아 읽는 Think와의 개인 대화 | Cloudflare 런타임 검증, 회사 스모크 테스트에서 오너가 탐색과 읽기를 확인 |
| 문서 작성: 제안, 실행 승인, Writer의 DOCX 초안, 내보내기와 공유 | 합성 데이터로 오너 승인, 유료 Writer가 SIM-WREN 후속 서신을 작성 |
| 검토 요청, 검토 대기열, 사람의 공식 승인 | 독립 검증 완료 |
| `/app/`의 React 프론트엔드 | `company-dev`에서 합성 데이터 파일럿(`v2.0.0-pilot.1`) 운영, 파일럿 용도로 승인([ADR-77](docs/decisions/adr-077-production-test-separation-and-continuous-pilot.md)) |
| Clinical Intelligence Slice 1과 3: 근거 기반 작성 인계와 승인 전 질문 | `develop`에 로컬 구현, 오프라인 스크립트 범위에서 오너 승인 |
| Slice 2: 통제 템플릿 검증 | 로컬 구현 후 오프라인에서 실행([ADR-80](docs/decisions/adr-080-controlled-template-verification-applicability.md)) |

### 아직 안 되거나 입증되지 않은 것

- **임상 품질이 입증되지 않았습니다.** SIM-DAL 복구는 전달된 트래커에 필수 목표일이 빠져 공식적으로 **FAIL**입니다. 별도 보관 사례인 DOCX V2-B 보고서도 **FAIL**입니다. SIM-WREN에서 발견된 내용 누락과 레이아웃 문제가 아직 열려 있습니다. 필수 내용 검사의 오탐(false negative) 원인은 아직 조사하지 않았습니다.
- **실제 모델에서의 동작을 아직 측정하지 않았습니다.** 질문의 품질, Writer의 템플릿 준수와 수정, 새 사례에 대한 일반화가 여기에 해당합니다.
- **Judge 보조 검토**는 Studio에만 있습니다. 유료 Judge 기준선 평가는 실행 승인을 기다리고 있습니다. 지적 사항별 결정, 수정, 재검토는 아직 제품에 없습니다.
- **계획만 있고 구현되지 않은 것:** 발행(발급과 전송), Contact Log, Tasks and Issues, Monitoring Companion(방문 준비, MVR과 후속 서신, 조치 추적), Calendar와 Portfolio, IRB Watch, 기업 연동(NAS, 이메일, EDC).
- **오너 승인을 기다리는 제안:** 범위가 제한된 native Think 컨텍스트, 선택형 절차 전문가 어댑터.
- **보안:** 개발 자격 증명 교체와 폐기가 아직 끝나지 않아 해당 환경 사용이 막혀 있습니다([제한 사항](docs/limitations.md#development-credential-and-browser-profile-exposure)).
- 추가 배포와 유료 평가는 각각 오너의 별도 승인이 필요합니다.

## Documentation

- [Session handoff](docs/handoff.md) and the [Clinical Intelligence checkpoint](docs/research/clinical-intelligence-handoff-2026-12-08.md#slice-2-and-native-capability-checkpoint) for the current baseline and next steps.
- [Feature documentation](docs/features/README.md) for current product behavior and verification status.
- [Architecture](docs/architecture.md), [decisions](docs/decisions/README.md) and [limitations](docs/limitations.md) for product and runtime boundaries.
- [Development](docs/development.md) for setup. `npm run product:preview` runs a local synthetic preview.
- [Project rules for coding agents](AGENTS.md).
