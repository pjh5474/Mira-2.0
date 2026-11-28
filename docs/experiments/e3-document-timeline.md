# E3 Document Timeline extraction and integration

E3-A starts with one GPT-6-Luna extraction from the preserved Korean PDF representation. The first live question is whether Luna can return independently verifiable claims for the date roles, sites and qualifier already visible in that representation. Use the existing metered OpenAI Responses route and standard Luna profile. The E1-L routing result remains FAIL and its confirmation is separate.

## Source representation

| Format | Initial path |
| --- | --- |
| Text-layer PDF | Cloudflare Markdown for the tested scope. Preserve the original, converter result ID and options, and both hashes. Cite explicit page markers from the representation and check consequential evidence against the original. |
| DOCX | Use Markdown where leaf headers and row or note relationships survive. Require a qualified DOCX reader where merged headers, native notes or other structural associations matter. |
| XLSX | Use a typed workbook reader for extraction. Markdown can be a preview. |
| TXT and MD | Read bounded UTF-8 directly. Record the actual section or line anchor when available. |

The [E2 source and conversion evidence](e2-conversion-results.md) remains intact. Actual conversion charges are unverified. The evidence covers one synthetic fixture per format.

## Extraction contract and development evaluation

Use the existing Document Timeline extraction Skill as the base and the [E3-A extraction instructions](../../evals/e3-extraction/pdf-extraction-instructions.md) and [candidate schema](../../evals/e3-extraction/candidate.schema.json) as the experiment-specific contract. Supply one document per request. Place the source representation in its own clearly delimited input and treat all source content as evidence. Require one bounded JSON result and parse it offline against the closed schema before scoring. Follow schema validation with the existing date parser for calendar and clock validity. Keep the answer key and any expected output outside the request. Keep the pinned Responses body contract and tool configuration. The experiment requires neither delegated execution nor utility approvals.

A claim is an observation about a target family and version, with study context, explicit site or scope, date role and value, status, condition where applicable, and exact evidence. The source document's type and title are distinct from the target. Tabular evidence uses separate header, row and qualifier spans. Each span must occur in its claimed representation section and page. An absent role, identifier, site scope or page is reported as missing or unknown. Preserve contradictions with both sources. Revision and creation are separate evidence categories. Extraction never decides applicability.

The [public development pack](../../evals/e3-extraction/development.json) binds ORBIT to the original E2 PDF and preserved Markdown and adds four direct-text DELTA documents. It covers 15 dated observations, including restricted scope, a conditional plan, two sites, two versions, a version and site omitted by an IRB notice, and conflicting implementation records. DELTA exercises the same contract offline and is outside the first live PDF request. Historical SYNTH-COMET-23 instructions and generated outputs are present locally. The original input set was not located for source-first adjudication in this checkout. Add selected original protocol versions, an approval notice and a site register only after verifying their hashes and evidence. Generated drafts and earlier model outputs are excluded from expected facts.

Before any model output, freeze the representation, pack, prompt, schema and scoring rules by hash. Score by unique source and claim. A wrong date or claimed date absent from the source counts as a false positive and leaves the expected match missing. Explicit missing and conflicting observations are scored separately from dated facts. Human review checks clinical role, scope and association against the original and representation.

| Metric | Scoring rule | Development gate |
| --- | --- | --- |
| Precision | Source-backed dated observations divided by all returned dated observations | At least 90% |
| Recall | Expected dated observations recovered divided by all expected dated observations | At least 90% |
| Association | Correct study, family, version and site or unknown scope among aligned observations | 100% |
| Date role | Correct role and confirmation or planned/conditional status among aligned observations | 100% |
| Evidence fidelity | Exact quote with available location and enough context to support the claim, including separate table headers and notes where needed | 100% |
| Missing, conflicting and conditional evidence | Preserve the expected uncertainty or competing claims and identify the affected record | All expected critical items |

For ORBIT, the recall threshold requires all five observations. Fabricated facts or locations, wrong site or version, widened scope, an unsupported applicability conclusion, or a missed material condition fails the run regardless of scores. Report all denominators and omissions. These are known development fixtures. A successful run is initial feasibility evidence.

## Shortest path to the Studio workbook

1. Keep `startUtility` as the authenticated, case-scoped entry. Reuse normalized requests and the case inventory, resolve selected immutable R2 inputs, establish limits before reading/converting, and reject unsupported or incomplete inputs. Start with inventory from one text-layer PDF. The current service is echo-only and reads none of the selected files.
2. Convert a verified PDF with the existing approved Cloudflare access path. Retain provenance for the current run. For the first extraction experiment, use the already verified ORBIT Markdown and avoid another conversion. Test the in-Worker binding separately before making it part of Studio.
3. Submit a source-scoped extraction under an explicitly booked request via the existing ProjectAgent inference boundary. Preserve model/route, pre-dispatch records, reservations, terminal usage and paired settlements. The current utility entry reserves a zero-cost echo record and assumes no model dispatch on failure. Keep paid execution separate from that assumption. Do not pass an unmetered AI handle or copy the provider integration. Verify duplicate handling, failure after dispatch, unknown usage and status transitions locally before deployment.
4. Keep candidate claims separate from decision-grade facts. The current validator checks quote presence and dates, and role keywords are a heuristic. It downgraded a valid table row without its header and accepted an adversarial planned date under the wrong site and invented location. It has no first-class revision field, condition, evidence list or distinction between unknown site and study scope. Require verified spans and CRA adjudication for the first experiment. Retain conditional, disputed, unknown-scope and revision observations for review. Promote only explicitly applicable, reviewed facts to the existing `Fact` shape. Withhold lookup until unresolved applicability-relevant claims can block a determined result rather than vanish during projection.
5. Reuse `buildTimeline`, the deterministic lookup when eligible, `timelineSheets`, the existing editable workbook exporter, R2 read-back verification and the Studio run record/download surface. Surface exclusions and unresolved claims in the run and workbook alongside their provenance. Verify the downloaded workbook in Excel against the original and adjudication, including an edit on a disposable copy.

## DOCX and XLSX reader comparison

Both frozen binaries were **locally exercised** read-only in installed Microsoft Office as reference readers. No dependencies were added. Office here is an offline reference and cannot be the Worker runtime reader.

| Fixture | Native reader evidence against E2 Markdown | Candidate for local workerd trial after approval |
| --- | --- | --- |
| POLAR DOCX | Word exposed one table and one footnote. The first row has two cells and the second has four. The native footnote reference falls inside row 4 cell 4 and resolves to the East Annex qualifier. Markdown exposes both strings but places Controlled dates over Version and loses the spans. | Mammoth HTML output for paragraphs, tables and footnote anchor relationships. Inspect actual spans and link targets and require preservation against Word. Its HTML can drop Word semantics and must be treated as untrusted. `docx-preview` is an alternate desktop/browser comparison, with a DOM-based renderer and no demonstrated Worker fit. |
| EMBER XLSX | Excel exposed ordered North and South sheets, text `0007`, `Date1904=false`, both serials, exact displayed dates and format, formulas in both G2 cells and results 43/21. North H2 was blank and South H2 held its note. Markdown kept the row layout but omitted both formulas and formatted dates. The E2 source inspection separately confirms the stored formula results before Excel opens the workbook. | SheetJS CE from workbook bytes with formula, format, displayed text and blank handling enabled. Compare sheet and cell identities, `date1904`, raw value, type, number format, displayed text, formula and stored value. Enumerate required columns to reconcile an absent H2 in the file with the intentional blank. Include a 1904-system case in reader qualification before using general workbook dates. |

Use workbook bytes and bounded sizes for the reader trial. Require a clean local workerd bundle/startup, resource limits, the E2 comparison, and no external content fetches before recommending either library for production. Third-party candidate runtime compatibility and fixture results are **unverified** until that trial. [Mammoth upstream](https://github.com/mwilliamson/mammoth.js) · [docx-preview API](https://github.com/VolodymyrBaydalka/docxjs/blob/master/dist/docx-preview.d.ts) · [SheetJS parse options](https://docs.sheetjs.com/docs/api/parse-options/) · [SheetJS Worker startup notes](https://docs.sheetjs.com/docs/miscellany/errors/)

## Minimum live experiment and limits

After separate authorization and local verification of the extraction submission path, make one request for the preserved ORBIT Markdown in the private synthetic environment. Limit to one model invocation with no retries and the existing $0.03 request reservation and profile. Capture the exact representation/prompt hashes, version, route, terminal status, usage including cache categories where available, paired settlements, and elapsed time. Stop on truncation or malformed JSON, additional invocation, unknown spend, unexpected execution or mode drift. Review the result offline against the frozen rubric. If a runtime change is needed to provide a one-invocation extraction path, authorize deployment and echo restoration separately under the existing operator procedure.

For planning, 1,500 uncached input and 500 output tokens at the repo's Luna list rates estimate **$0.00040**. At the existing admission limits of 16,000 input and 768 output tokens, treating all input as cache writes yields **$0.002384** in modeled token charges for one invocation. This is an illustration from admission limits, not a provider billing guarantee. The output cap may prevent a complete result and needs to be measured without profile tuning. Historical E1-L routing latency was 7.25 seconds median for whole requests. A single extraction has unverified latency. Budget roughly 10 seconds for operator planning and record the observed duration. No E2 conversion charge is included because this minimum experiment reuses the preserved representation.

## Local verification

Run `node --import ./scripts/shim/register.mjs --test scripts/test-e3-development.mjs`. The test checks source and representation hashes, evidence in the cited PDF pages, development spans, the existing validator's limits and a workbook replay from human-authored facts. The replay exports the six existing sheets and retains both conflicting dates and provenance. Set `MIRA_E3_OFFLINE_WORKBOOK` to a new file under ignored `runs/` to retain the actual artifact. The local suites also exercised the deterministic Timeline and the existing utility lifecycle. Native Office was used only on synthetic fixtures. Paid extraction, Studio live upload-to-extraction and in-Worker PDF conversion remain unverified.
