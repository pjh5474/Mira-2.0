# ux-live-1 — company-test screenshot review and live verification (2026-12-12)

Synthetic project **KST-204 (kr-sol-1 synthetic)**, org `kr-sol-1 evaluation (synthetic)`. Two live browser sessions through `drive.mjs` (nf-live-3 driver, ports configurable; temporary profiles, no cookie or token read by any script):
- **CRA**: the owner's second account, invited to the org as `member`, added to the project as `cra`, assigned to site 01 (test-environment membership change, reversible).
- **PM**: the owner.

Gallery: [`gallery.html`](gallery.html) (screens by feature, annotated; `shots/*-full.png` are full-page captures). Exports: `exports/` (workbook as PM and CRA, the seven CSVs, the generated deviation report DOCX and its text).

## Live checks

| Check | Result |
|---|---|
| CRA asks PM (질문하기, site 01) | Thread created, private to participants; Mira titled and categorized it. |
| PM sees it without reload | The 1-minute poll pauses while the tab is hidden (TanStack default). On return to the tab the badge "내 업무 1" and the My Work "내 차례" entry appear at once. Both test windows were occluded, so return-to-tab was emulated in-page (`visibilitychange`). |
| PM 보내고 확정 → 게시 (site 01, applicability) | One step; PM badge cleared immediately. |
| CRA sees answer | Confirmed and published answer shown. **Gap found:** the asker got no badge for a new answer → fixed (badge counts unread answers on my questions); verified live after deploy. |
| Think finds the published answer in a later conversation | Yes, and reasoned well (flagged the 1-day vs 2-day discrepancy in the call notes, did not over-apply the Q&A). **Defects found:** published date given as 12-11 (UTC) and "no answerer linked" (member without a name) → fixed; re-asked after deploy: "jonghyun.park@… 2026-12-12 답변, 같은 날 게시". |
| Workbook and CSV downloads (PM, CRA) | 200, Korean filenames, BOM CSVs, 8 sheets. CRA's Q&A sheet omits a thread they do not participate in (correct). Rendered in Excel (`shots/x0*`). **Fixed:** cells top-aligned; export time was UTC ISO → "YYYY-MM-DD HH:MM (KST)"; an action with a plain-date stated due had an empty 기한 → falls back; site column too narrow. No overdue action exists in the data, so the overdue highlight was not exercised live (covered by the product test). |
| Protocol Deviation Report from the approved deviation issue | "일탈 보고서 초안" → Think (no Hanbit form or IRB rule found, said so; refused to apply Marlow IRB rules, a 2036 SOP or the Q&A's minor/quarterly answer) → proposal → Writer → 2-page DOCX "검토용 초안 — 제출 금지": every unverified field "확인 필요", sponsor and IRB channels separated, CAPA only as proposals, PI signature reserved; it also flagged the synthetic data's SYN-101/"서울 가상병원" inconsistency. **Defects found:** the proposal card showed "제안 실행 불가" while the turn was still finishing → new `preparing` state; the reply told the user to approve "in Studio" → points at the 문서 작성 제안 card. |

## Other UX findings

- Fixed: overview "Q&A 답변 대기" counted answered-but-unconfirmed threads → separate "확정 대기"; stale sidebar footer "새 화면 · 로컬 개발 미리보기" removed.
- Not fixed (minor / product call): the ask dialog lists the asker as a possible recipient; auto-organized note summaries sometimes drift from the note (adds "예정"; English summary for a Korean note); the required-content check reports "승인된 값과 다름" when the Writer expands a specified value (noise for CRAs); dates in the workbook are text cells and there is no header filter.

## Spend (company-test, ledger-settled; the ledger labels these estimates)

Think $0.148 (Q&A check) + $0.178 (deviation report) + $0.008 (re-check); Writer $0.225. **Ledger-settled total $0.559**, no unknown-spend runs in these cases. The case ledger calls these estimates, not provider charges. Q&A auto-titling utility calls are not itemised: that spend is unknown.

## Tests and deploy

Product 90/90, think-rt workspace 45/45, browser check 315/315, backend and app type checks. Commits `eb70b3d` (fixes) and the workbook top-alignment follow-up; company-test **`2075d881`** (product-pilot `pilot-2026-12`, unchanged settings). Production unchanged.

## Notes for the owner

- The `preparing` proposal state is deployed and reaches the UI (the product view passes the studio state through) but was not exercised live.
- Think now receives a member's email as the Q&A answerer when the member has no display name (organization-internal; say if you prefer a role label instead).
- Left in place on company-test: the second account as CRA on KST-204 at site 01; one test Q&A thread answered but not confirmed (the overview's 확정 대기 2).
- Both browser sessions were closed and their temporary profiles deleted.
