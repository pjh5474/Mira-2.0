# E2 document conversion results

## Initial preflight under the $0.05 envelope

E2 was **blocked** at the initial billing preflight. On 2026-11-28 UTC, both read-only Cloudflare requests succeeded. The existing account is on Workers Paid, and the available pricing evidence did not bound conversion charges for the frozen inputs within $0.05. That preflight stopped before the first upload. The subsequent authorized execution appears below.

## Frozen source evidence

The three files at preparation commit `759c3a0` were **locally exercised** by rechecking their byte sizes and SHA-256 hashes against the [source-landmark manifest](../../evals/e2-conversion/source-landmarks.json). Every comparison matched.

| Source | Bytes | SHA-256 |
| --- | ---: | --- |
| [Korean PDF](../../evals/e2-conversion/sim-orbit-ko.pdf) | 39,734 | `b9c2859bfaadc8d38c2484f336e1aaaad368564d3646f0568feb023da2490d68` |
| [DOCX register](../../evals/e2-conversion/sim-polar-register.docx) | 2,559 | `db596eba6fc943e62886f658076a9495fea78bad16887fd9bb2d6ad0b52f3992` |
| [XLSX workbook](../../evals/e2-conversion/sim-ember-sites.xlsx) | 2,825 | `313fd2d05eb2e57e912d5a68c0e9318bd2e5558c2bfe1c76bcabd213a97c4fa0` |

## Access and spending evidence

| Read-only check | Observed result | Local evidence under `runs/e2-conversion-01/` |
| --- | --- | --- |
| Supported-format catalog using existing Wrangler OAuth | HTTP 200, API success, all three manifest MIME types advertised, 0.687291 s REST elapsed time | `supported.json`, SHA-256 `e1fffa15fc8afa1706263ea10f1b6f8e4aaef7f4cc6f56fb28574e13257a3909` |
| Account subscriptions using the same credential | HTTP 200, API success, `workers_paid` in state `Paid` | `subscriptions.json`, SHA-256 `71b6710a0d247015f68d4a9af81a985ecb8ad35369a383209e821cce977f4535` |

The raw GET responses are retained locally in the ignored evidence directory. The supported-formats read establishes catalog access and advertised formats. Conversion POST authorization remains unverified. No permission rejection was observed. [Supported formats API](https://developers.cloudflare.com/api/resources/ai/subresources/to_markdown/methods/supported/) · [Transform API](https://developers.cloudflare.com/api/resources/ai/subresources/to_markdown/methods/transform/)

Cloudflare describes most conversions as free and documents a daily free allocation of 10,000 Neurons, followed on Workers Paid by $0.011 per 1,000 Neurons. The available documentation gives neither a fixture-specific charge classification nor a maximum Neuron count for these conversions. Cloudflare documents the Workers AI dashboard for aggregate Neuron usage. Account-specific usage visibility, starting balance and per-conversion attribution were not established. A flat aggregate counter would be insufficient evidence of zero cost. [Markdown conversion](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/) · [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

There were zero uploads and zero of six conversion attempts. No conversion spend was incurred by this run. Conversion latency, reported units, converted output and per-attempt settlement evidence are unavailable. The observed catalog latency measures the GET alone. No model extraction, deployment, resource creation or credential change occurred.

## Landmark fidelity and format decisions

Every listed landmark has **unavailable** converted evidence for literal fidelity, structure, semantic association and original location. The identifiers below refer to the original manifest only.

| Format | Landmark IDs | Conversion decision |
| --- | --- | --- |
| Korean PDF | P01, P02, P03, P04, P05, P06, P07 | Unverified |
| DOCX | D01, D02, D03, D04, D05 | Unverified |
| XLSX | X01, X02, X03, X04, X05, X06 | Unverified |

Consequently, Korean fidelity, leading zeros, approval versus effective dates, page and sheet boundaries, merged headers, note links, formula results and intentional blanks remain unverified. The experiment established no conversion loss or preservation. The source manifest describes the operational consequences to test, including attaching a date or qualification to the wrong site or version.

## Representation strategy for E3 review

Keep source files authoritative. Qualify Cloudflare output per format and task only after the landmarks are scored. Use existing format-specific readers when the extraction needs relationships or coordinates the conversion cannot establish. Candidate readers are Poppler with visual PDF review for page and layout context, Word or an existing DOCX reader for merged tables and footnotes, and Excel or an existing spreadsheet reader for typed cells, sheet names, blanks and formulas. Carry only source locations verified against the original or represented explicitly by the reader.

## Execution under the revised $1.00 planning envelope

The owner accepted the residual billing uncertainty and authorized a $1.00 planning envelope without a provider-enforced cap. The operator rechecked all three frozen sizes and SHA-256 hashes against the manifest before each submission and checked each submitted copy against the same manifest. The existing Wrangler OAuth credential succeeded on three sequential multipart REST POSTs to `/ai/tomarkdown`. Each request specified Markdown output. The PDF request also disabled document metadata. All three conversions are **Cloudflare runtime verified** for these fixtures.

| Fixture | HTTP | REST elapsed | Reported content tokens | Conversion result ID | CF-Ray |
| --- | ---: | ---: | ---: | --- | --- |
| PDF | 200 | 0.369307 s | 111 | `01M8GHC3VHEB7XG08HBAH3S43R` | `a617b4847f5cadfe-ICN` |
| DOCX | 200 | 0.450301 s | 170 | `01M8GHCRTB7GZEXN140PV10RNN` | `a617b50a4cdeea1c-ICN` |
| XLSX | 200 | 0.334489 s | 153 | `01M8GHDDNCQ2WCSXX3Y4X6BYPP` | `a617b5901e2aeaa1-ICN` |

Three of six conversion attempts were used. There were no retries or diagnostic text calls. The documented text option strips Markdown syntax, so it offers no documented way to recover merged spans, Excel date formatting or formula expressions. No separate LLM was called, and E3 has not started. [Cloudflare conversion options](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/conversion-options/)

### Usage and billing

The account billable-usage API returned HTTP 403 with Cloudflare error code `10000` immediately before and after each conversion. Transform access was successful. The conversion responses and headers exposed neither Neurons nor monetary charges or model invocation details. There was no evidence of an unexpected model invocation or material charge in the available responses. Per-attempt charges and total billed cost are **unverified**. The reported tokens measure converted content. Cloudflare's published pricing describes most Markdown conversions as free and identifies image processing as a path that can invoke Workers AI. [Billable usage API](https://developers.cloudflare.com/api/resources/billing/subresources/usage/methods/paygo/) · [How conversion works](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/how-it-works/) · [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

### Retained evidence

The ignored local directory `runs/e2-conversion-01/` contains the submitted source snapshot and manifest under `inputs/`. Each attempt directory contains `options.json`, `submitted-at.txt`, `transport.txt`, `response-headers.txt`, the full `response.json`, `converted.txt` and the before/after billing responses and transport metadata. Each saved converted artifact was checked against the exact decoded response data.

| Attempt directory | SHA-256 of `response.json` | SHA-256 of `converted.txt` |
| --- | --- | --- |
| `attempt-01-sim-orbit-ko.pdf-markdown` | `2f443353094edc9aa3e764b077eff2f5a99edef57d71c2dca2e33876c7287404` | `f2f2963569cfa52ca507a72f3a2624deac21df278e5f8cbedac42ac6b6f15053` |
| `attempt-02-sim-polar-register.docx-markdown` | `de3b21a8ea74f231d3ccb1ce03be15d3aa6f8e248f19d4eb8ef490a929ab0f35` | `21ab54726fa1e07f1146494d2250de164ce7e7a970b3471a2d7ee309ece0ff4c` |
| `attempt-03-sim-ember-sites.xlsx-markdown` | `02e7ec060c1f62d484b1f64945edfeb1ac771a3a32d9bf94bb07ee4f3c6425af` | `7ca06bacbd1ed6b4a6f77894731d9a983f431a874753ef893475575196fda58b` |

### PDF · suitable for the tested E3 extraction scope

| Landmark | Literal fidelity | Structure and semantic association | Location in conversion |
| --- | --- | --- | --- |
| P01 | Preserved Korean heading and `SIM-ORBIT` | Introduction precedes and identifies approval/effective-date table | Explicit `Page 1` |
| P02 | Preserved four Korean headers | Approval and effective date columns retain distinct roles | Page 1 table |
| P03 | Preserved `SIM-K07`, Korean version label, `2034-04-09`, `2034-04-20 [1]` | Both dates stay in the K07 row and the marker qualifies the effective-date cell | Page 1 table, first data row identifiable |
| P04 | Preserved `SIM-K08`, Korean version label and its two dates `2034-04-11` and `2034-04-25` | Separate row with no note marker | Page 1 table, second data row identifiable |
| P05 | Preserved Korean text of note `[1]` | Text and marker tie the main-lab restriction to K07's effective date | Page 1 below table |
| P06 | Preserved Korean application heading and date label | Separate application section after the approval/effective section | Explicit `Page 1` to `Page 2` boundary |
| P07 | Preserved K07, Korean version label and `2034-04-23` | Three-column row identifies site application date independently of approval and effectiveness | Page 2 table |

Accept Markdown for the tested Korean text-layer PDF, retaining explicit page headings for citations and preserving note markers with their cell text. Coordinates were unavailable. Scans, complex layouts and broader PDF coverage remain unverified. Use page-aware Poppler output and source review when the Markdown evidence is ambiguous.

### DOCX · suitable with documented restrictions

| Landmark | Literal fidelity | Structure and semantic association | Location in conversion |
| --- | --- | --- | --- |
| D01 | Preserved title and `SIM-POLAR` | Study introduction precedes register table | Title and introductory paragraph identifiable |
| D02 | All six labels survive | Lost both two-column spans. `Controlled dates` is serialized in the second cell above `Version`. Group-to-column associations are lost | First two output table rows identifiable. Native span metadata unavailable |
| D03 | Preserved East, `v2.0`, `2034-06-03` and `2034-06-12` | Row still aligns to the explicit second-row headers | East data row identifiable |
| D04 | Preserved Annex, `v2.1`, `2034-06-05` and `2034-06-18` | Marker 1 follows the Annex effective date. Both dates remain correctly aligned | Annex data row and effective-date cell identifiable |
| D05 | Preserved note text and number | Text, marker and Markdown link syntax retain the Annex qualifier. Native Word footnote structure and functional rendered link targets were not established | Note following table and numbered marker identifiable |

Use Markdown for records whose field roles are explicit in leaf headers. Use Word or an existing DOCX reader whenever merged groups drive interpretation or native footnote references are required. Relying on the flattened group row could wrongly classify Version as a controlled date. No original page numbers are present.

### XLSX · unsuitable without an alternative reader

| Landmark | Literal fidelity | Structure and semantic association | Location in conversion |
| --- | --- | --- | --- |
| X01 | Preserved `North`, `South` and all headers | Separate, ordered tables under explicit sheet-name headings | Both sheets identifiable. Native row and cell coordinates unavailable |
| X02 | Preserved `0007`, `v3.0`, study and measures `17` and `26`. `2034-07-14` became `49139` | North association and effective-date column preserved. Display format and typed date metadata absent | North table and column labels identifiable |
| X03 | Preserved displayed total `43`. Lost `=SUM(E2:F2)` | Value stays under North Total. Formula provenance lost | North Total column identifiable |
| X04 | Preserved intentional blank | Explicit empty eighth pipe-delimited field under North Note | North Note column identifiable |
| X05 | Preserved `0007`, `v3.1`, study and measures `9` and `12`. `2034-07-22` became `49147` | South remains distinct despite the repeated site ID. Display format and typed date metadata absent | South table and column labels identifiable |
| X06 | Preserved `21` and `Training only`. Lost `=SUM(E2:F2)` | Total and note remain distinct in the South row. Formula provenance lost | South Total and Note columns identifiable |

Use Excel or an existing workbook reader that exposes workbook date system, cell format, typed values, formulas, cached or displayed results, intentional blanks and coordinates. The converted text can serve as a preview. Treating a bare serial as a date without its workbook context can produce an incorrect effective date. Treating a displayed total as a verified calculation loses the formula evidence.

These decisions establish feasibility for one synthetic fixture per format. Any later E3 work requires its own authorization.
