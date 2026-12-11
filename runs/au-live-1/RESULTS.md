# au-live-1: prerecorded audio as a Contact Log source (company-test, 2026-12-11)

Deployments `9dfb9f29` → `e29c1606` (CSP fix). Project KST-204 (synthetic), signed-in PM. Production unchanged.

**Input.** `site01-call-20261211-synthetic.wav` (78 s, 2.5 MB, 16 kHz mono), generated locally from `script.tsv` with Windows voices (`make-audio.ps1`): a CRA and a CRC in Korean with English terms (the CRC voice rendered at 19 kHz and read at 16 kHz, so it sounds different), and a sponsor medical monitor in English. Registered as a site-01 document.

**Transcription.** One call: `xai/grok-stt` through the Workers AI binding and AI Gateway (no cache, no payload log), `language: ko`, diarization, 12 key terms. 6 s; 11 segments; provider duration 77.96 s; **$0.002166**, booked on `experiment-pilot-2026-12` (reserved $0.31, settled from the duration).
- Correct: Korean, the English passage, dates (2027년 1월 19일, 1월 15일, January 22nd), subject 0104, "eCRF query", the negation "이상 반응은 없었습니다".
- Errors: "MV1" heard as "MV 한", "CRC" as "씨아어씨"; diarization found 2 speakers for 3 (the English monitor merged with the CRA) and put the CRA's question at 26.9 s on the CRC.

**Review.** A CRA correction saved v2 (time stamps unchanged): speakers named as confirmed ("… (CRA 확인)"), the 26.9 s segment reassigned, three terms fixed, note recorded. v1 and the audio stay. The page shows provenance (audio file and digest, model, parameters, duration, versions). Found: a misattributed segment needed a per-segment speaker field (the page only renamed a label everywhere); added after the run.

**Contact Log.** A conversation with transcript v2: "이 통화 녹음 전사본으로 연락 기록을 만들고…" (53 s). Proposed: phone, outgoing, categories site visit, documents, safety and EDC query, three participants; MV1 date as reported; certificate not received (unresolved) plus the vendor's promise (assigned, "1월 15일까지", no dueDate: no year); SAE follow-up pending (unresolved) and the CRA's commitment; eCRF queries (2 resolved as reported, 1 needs PI); "no new adverse events" as reported, not verified. An issue (SAE follow-up) and three actions (one proposed, no owner). Every citation carries its time span, the speaker labels and the audio version, e.g. `00:00:40.3-00:01:04.1 · Sponsor medical monitor (CRA 확인), CRA 박지원 (CRA 확인) · lines 8-9`. All approved; the approved record's citation re-reads with `matchesCitation: true`.

**Playback.** Failed at first: the app's Content-Security-Policy had no `media-src`, so Chrome refused the blob URL ("Media load rejected by URL safety check"). Fixed (`media-src blob:`); the recording loads and seeks to the cited start on the transcript page and under the approved record's citation.

Screenshots: `transcript-page.png`, `contact-log-audio.png`, `documents.png`.
