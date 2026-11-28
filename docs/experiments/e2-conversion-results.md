# E2 document conversion preflight results

E2 is **blocked** at billing preflight. On 2026-11-28 UTC, both read-only Cloudflare requests succeeded. The existing account is on Workers Paid, and the available pricing evidence did not bound conversion charges for the frozen inputs within $0.05. The run stopped before the first upload.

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

Before resuming the [runbook](e2-conversion-runbook.md), establish account usage visibility and obtain evidence that the three planned conversions, plus any permitted diagnostics, fit within the $0.05 ceiling. The read-only catalog check did not exercise transform permission. E3 has not started.
