# ADR-86 Audio as a communication source for Contact Log, Operational Records and monitoring

**Status.** Accepted as product direction and future planning only (owner, 2026-12-10). No implementation, deployment, paid inference or development cycle is authorized. The Native Foundation corrections and the live-evaluation priority are unchanged.

**Implemented (owner-directed slice, 2026-12-11, company-test only).** Prerecorded upload and transcription as a Contact Log input, live-checked in [au-live-1](../runs/au-live-1/RESULTS.md):
- A recording is a project or site document (mp3, m4a, wav, ogg, webm, flac). It is not indexed, cannot be a conversation source, task upload or company knowledge, and is used through its transcript.
- One STT call per transcription: `xai/grok-stt` (diarization, word timestamps, up to 100 key terms; `@cf/openai/whisper-large-v3-turbo` supported, without diarization) through the AI binding and Gateway (no cache, no payload log), at most 25 MB. Booked per audio minute on the pilot envelope: reserved for 180 minutes, settled from the provider-reported duration; a failed call counts the whole reservation as unknown until reconciled.
- The transcript is a new source document **derived from the audio** (same project, site and blinding), one `[start-end] speaker: text` segment per line, with provenance in version metadata (audio version and digest, model, parameters, duration, cost). Speaker labels are numbered hints. A CRA correction is a new version with fixed time stamps and editable text and speaker labels; the audio and earlier versions stay.
- Citations use `citeText` unchanged; on a transcript the reader is `mira-transcript-lines-v1`, the location gives the time span and speaker labels, and the selection keeps the audio version and span, so the record and the reply citation can play the recording at the cited place.
- Real recordings still need recording, processing and retention authorization; xAI processing through Cloudflare Unified Billing was used for synthetic audio only.

**Direct Communications workflow (owner, 2026-12-11; schema 13).** Audio is a shared Mira capability, chat-first but not chat-only. One `recordings` row per audio version holds the display title (separate from the file name and the immutable recording; user titles are never replaced by Mira's), the stated contact date, the relevant sites (association, never access), Mira's suggested sites (material vs mentioned) and the processing state.
- Entry points: Communications › 녹음 (project, or a site's view with `?site=`), a conversation attachment (always the uploader's private recording; its transcript joins that conversation), and the Documents action. All use one transcription path.
- Access is chosen separately: one site, project-wide, or private to the uploader until confirmed (the default when Mira is to find the sites). Confirming widens the recording and its transcripts together, by the uploader only.
- The organization store's alarm processes queued recordings: one paid transcription per recording (a claim refuses a second; identical bytes are marked duplicate; a run lost for 20 minutes fails and can be retried), then, when asked, a conversation whose Think turn proposes the Contact Log and related records and calls `describeRecording` (title and suggested sites). Re-preparing proposals reuses the transcript. Nothing is approved automatically.

## Future extensions (recorded 2026-12-11)

Not implemented; they reuse the recording, transcription and accounting path above. Audio submitted as **source evidence** (a recorded call or meeting: third-party speech, transcribed, cited, never obeyed) is distinct from audio submitted as **a user's instruction**; recorded speech is never treated as an instruction to Mira.
1. **Meeting Minutes.** From an uploaded recording or a future Teams transcript: attendees, agenda, discussion, decisions, action items, open questions, with timestamp evidence; drafted, reviewed and revised in the Document Workspace with company templates; approved actions and decisions linked to project records.
2. **Voice Instructions.** Push-to-talk in the Conversation UI: the user's own spoken request is transcribed and sent to Think as typed text would be, with the same authorization, execution and approval requirements. No separate Voice Agent.

**Research.** [Audio intelligence feasibility report](../research/mira-audio-intelligence-feasibility.md) (2026-12-10), with the review in [§ Review of the research report](#review-of-the-research-report) below.

## Decision

**Audio is not a separate milestone.** Prerecorded audio is one more communication source, alongside email and manual CRA notes, inside the planned [Contact Log, Operational Records and Monitoring Plan workstreams](../features/operational-records.md) (Slice 3).

**Workflow.**

Communication source → transcription or text extraction → existing Think → Contact Log proposal → CRA review and approval → Operational Records → monitoring preparation and follow-up.

The goal is not transcription or meeting summaries. Approved communication records become context when Mira analyzes Monitoring Plans, prepares visits, reviews unresolved issues and supports later MVR and Follow-up Letter production.

**Technical direction.**
- No `@cloudflare/voice` (or `agents/voice`) for prerecorded audio. It is built for realtime sessions.
- Native batch STT through Workers AI or AI Gateway. Candidates:
  - `@cf/openai/whisper-large-v3-turbo`: the low-cost baseline;
  - `xai/grok-stt`: the primary candidate for speaker separation and timestamps;
  - `elevenlabs/scribe-v3`: an optional comparison.
- Cloudflare-hosted Nova-3 Korean batch support is **unverified**, not ruled out. The report's evidence is a RealtimeKit language list, which does not settle the batch model.
- No separate Voice Agent, Contact Log Agent or transcription microservice. Reuse the registry, authorization, evidence references (ADR-85), Think, the Writer and the proposal and approval path.

**Evidence (design constraints for the future work).**
- An audio citation must identify:
  - the original audio (registry version ID and sha256);
  - the transcript version (its own registered derived document, digest and producing model);
  - speaker labels;
  - the cited time interval.
- The transcript is a derived representation. It is not independent proof of a clinical fact. Speaker labels are hints, not identity. A citation does not make a claim true (ADR-53).
- Build on the current ADR-85 implementation, not the report's historical examples. See the review below.

**Accounting and security.**
- STT stays inside the metered model boundary. It needs a duration-based price and usage rule in the existing contract. Unresolved usage stays unknown, never zero.
- Synthetic audio only, until privacy, retention, provider processing and company policy requirements are established.
- AI Gateway payload logging, caching and retries stay disabled. No automatic retries.

**Future evaluation (planned, not authorized).** It is one small integrated feasibility evaluation within the Contact Log and Monitoring Intelligence workstream, not a broad STT benchmark.
1. A short synthetic Korean and Korean-English corpus.
2. Assess:
   - transcription accuracy and speaker attribution;
   - clinical terminology, negation, dates and identifiers;
   - Contact Log proposal quality;
   - whether the original-audio evidence holds.
3. Then assess whether approved communication records improve monitoring preparation and later document production.

## Review of the research report

The report's main conclusions agree with this decision: no Voice SDK for batch work, native file STT, reuse of the proposal and approval path, and no new service. Corrections against the current code and the owner's direction:

1. **The evidence-reference description is out of date (§7.3, §7.2 P2).**
   - `source-XX-part-YY.txt` names are the older turn-local file names. ADR-85 keeps them only to show them as unavailable, and they never resolve.
   - The current mechanism is `ev-NNNN` references on `think_reader` rows (`src/agents/evidence-reference.ts`). Each row records:
     - origin, document name, registry version ID and sha256;
     - the selection and its location;
     - the limitations;
     - the digest and length of the text read;
     - the producing reader (`READER_ID`).
   - An excerpt is re-read on demand from the pinned version, and a digest difference is reported. Reply citations resolve only to readings available when the reply was published (F5).
   - Implications for audio:
     - `EvidenceSelection.range` is the natural carrier of a time interval.
     - `location` carries the interval and speaker labels.
     - `reader` must name the STT model and parameters.
     - Re-reading an excerpt must read the **pinned transcript version**. Re-transcribing is not deterministic and would always report a difference.
2. **The metering description is partly out of date (§2.3).**
   - `#invokeRun` refuses any model without a Workers AI Think route.
   - `finalCost` and `src/runtime/pricing.ts` are token-based. Audio-minute pricing needs:
     - a new price unit;
     - a usage source (the provider-reported duration, if one is returned; this is unverified for each model);
     - a reservation bounded by an admitted maximum audio duration.
   - Without these, every STT call would settle as unknown spend, which is correct but unusable.
   - The model boundary also includes the Responses `fetch` route, which the report does not mention.
3. **Nova-3** is stated as unsuitable for Korean (§2, §5.2, §7.5). Per this decision it is unverified for batch.
4. **The standalone P0 experiment and its $3.00 cap (§6, §7.2)** are superseded. Any evaluation sits inside the Contact Log workstream and needs its own approval and budget.
5. **Environment details.**
   - The report's paths (`/workspace/...`) and line numbers come from another checkout.
   - The gateway attestation it cites is for `mira-dev`. The company environments must be re-attested (ADR-74).
   - Third-party models via Unified Billing for STT need owner approval separate from ADR-74.
