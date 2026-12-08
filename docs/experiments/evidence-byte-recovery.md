# Historical evidence byte preservation recovery (2026-12-08)

This was repository evidence maintenance under the owner's "Historical Evidence Byte Preservation Recovery" approval. It does not stabilize the application.

- **Basis:** the [independent investigation](../reviews/2026-12-08-e1-evidence-integrity-investigation.md) (Grok), checked independently here.
- **Unchanged:**
  - application behaviour, Writer guidance, Skills, runtime images and deployment configuration;
  - every authoritative SHA-256 manifest and every verification test's criteria.
- **Working evidence:** git-ignored, in `runs/evidence-recovery/`:
  - the inventories before and after;
  - a byte-exact backup, `backup-worktree-before.tar` (1,314 files, SHA-256 `27949f89…`), with a per-file hash list;
  - the previous `.gitattributes`;
  - the list of recovery actions.

## 1. Root cause (confirmed)

1. **The commit.** Commit `80d225c` ("run / log", 2026-12-04 09:04) removed `runs/*` from `.gitignore` and added the run evidence to Git.
2. **The pull.** This Windows clone received the commit through `git pull --ff` at 09:07:42 with the system setting `core.autocrlf=true` (`C:/Program Files/Git/etc/gitconfig`). There was no repository override and no `.gitattributes` rule for `runs/`.
3. **Effect on LF originals.** The checkout rewrote them in place with CRLF line endings. The Git objects kept the LF bytes.
4. **Effect on CRLF originals.** These include `runs/think-feasibility/human-review.json`, whose manifest hash is of CRLF bytes. The commit's clean filter stripped the CR characters, so the Git object is LF and differs from the manifest. The checkout's smudge filter put them back, so the working copy matches the manifest.
5. **Masking.** `autocrlf` masked both problems in `git status`.

What I checked independently:
- the `80d225c` and reflog timing;
- the system `core.autocrlf` setting;
- that every Class L working-tree file equals its Git object once CRLF becomes LF;
- that every Class C Git object equals its working-tree file once CRLF becomes LF.

No other byte differences exist.

## 2. Inventory (before any change)

- **What was classified:** every entry of every tracked `*.sha256` manifest, 75 manifests and 2,091 entries.
- **How:** the working-tree bytes, the `HEAD` object and the index object were each compared with the manifest hash.
  - **Class L:** the Git object matches and the working tree does not.
  - **Class C:** the working tree matches and the Git object does not.
  - **Unresolved:** neither matches.
- **Entries that point to no tracked file:**
  - copies of uploaded sources and reference lists that live elsewhere (602 entries, for example `runs/*/expected.sha256`, `evals/sim-wren/sources.sha256`);
  - git-ignored or untracked DOCX-quality and writer-cmp evidence (92 entries, all matching).
  - **Neither group is part of this recovery.**
- **Distinct tracked files listed in a manifest:** 1,232.
  - Class L: **357**
  - Class C: **56**
  - Unresolved: **1**
  - Already correct: the rest
- **Spread:** these fall under **43 manifests**. The investigation named 7 of them; the same checkout affected the other 36 in the same way.

| Manifest | Entries | L | C | Unresolved | Already correct |
| --- | --- | --- | --- | --- | --- |
| `docs/experiments/agent-authored-skills-live-evidence.sha256` | 13 | 2 | 0 | 0 | 11 |
| `docs/experiments/clinical-workspace-owner-test-evidence.sha256` | 31 | 0 | 1 | 0 | 30 |
| `docs/experiments/cra-monitoring-sim-orchard-evidence.sha256` | 48 | 7 | 0 | 0 | 41 |
| `docs/experiments/document-production-sim-linden-evidence.sha256` | 40 | 14 | 6 | 0 | 20 |
| `docs/experiments/e1-evidence.sha256` | 44 | 43 | 1 | 0 | 0 |
| `docs/experiments/knowledge-s1-evidence.sha256` | 85 | 0 | 3 | 0 | 82 |
| `docs/experiments/s0-think-01-evidence.sha256` | 46 | 19 | 0 | 0 | 27 |
| `docs/experiments/s1-alder-paid-evidence.sha256` | 29 | 18 | 0 | 0 | 11 |
| `docs/experiments/s1-linden-paid-evidence.sha256` | 13 | 9 | 0 | 0 | 4 |
| `docs/experiments/s1-linden-supplementary-evidence.sha256` | 3 | 2 | 0 | 0 | 1 |
| `docs/experiments/s2-a-paid-evidence.sha256` | 116 | 79 | 2 | 0 | 35 |
| `docs/experiments/s2-b-paid-evidence.sha256` | 65 | 42 | 5 | 0 | 18 |
| `docs/experiments/s2-b-transmission-diagnostic.sha256` | 18 | 17 | 0 | 0 | 1 |
| `docs/experiments/s2-final-regression.sha256` | 5 | 5 | 0 | 0 | 0 |
| `docs/experiments/sim-dal-first-live-evidence.sha256` | 16 | 0 | 4 | 0 | 12 |
| `docs/experiments/sim-dal-recovery-evidence.sha256` | 36 | 0 | 8 | 0 | 28 |
| `docs/experiments/sim-kestrel-recovery-evidence.sha256` | 32 | 3 | 0 | 0 | 29 |
| `docs/experiments/sol-smoke-evidence.sha256` | 18 | 13 | 0 | 0 | 5 |
| `docs/experiments/taska-comparison-2-evidence.sha256` | 78 | 26 | 7 | 0 | 45 |
| `docs/experiments/taska-direct-evidence-01-evidence.sha256` | 22 | 12 | 0 | 0 | 10 |
| `docs/experiments/taska-direct-evidence-01-prepared.sha256` | 8 | 6 | 0 | 0 | 2 |
| `docs/experiments/taska-first-attempt-evidence.sha256` | 46 | 10 | 0 | 0 | 36 |
| `docs/experiments/taska-review-01-evidence.sha256` | 13 | 9 | 0 | 0 | 4 |
| `docs/experiments/taska-review-01-mechanical.sha256` | 7 | 3 | 2 | **1** | 1 |
| `docs/experiments/taska-review-01-prepared.sha256` | 8 | 5 | 0 | 0 | 3 |
| `docs/experiments/think-timeline-engineering-confirmation.sha256` | 45 | 0 | 2 | 0 | 43 |
| `docs/experiments/think-timeline-first-live-evidence.sha256` | 41 | 0 | 2 | 0 | 39 |
| `runs/gate2-baseline.sha256` | 11 | 5 | 2 | 0 | 4 |
| `runs/judge-eval/FROZEN.sha256` | 3 | 2 | 0 | 0 | 1 |
| `runs/rev-eval/REVISED.sha256` | 4 | 2 | 0 | 0 | 2 |
| `runs/s1-acceptance/evidence.sha256` | 14 | 9 | 0 | 0 | 5 |
| `runs/s1-acceptance/paid-evidence.sha256` | 13 | 9 | 0 | 0 | 4 |
| `runs/s1-alder/pre-run.sha256` | 7 | 6 | 0 | 0 | 1 |
| `runs/s2-a/cl-pre-run.sha256` | 4 | 4 | 0 | 0 | 0 |
| `runs/s2-a/pre-run.sha256` | 8 | 7 | 0 | 0 | 1 |
| `runs/s2-a/rev-pre-run.sha256` | 6 | 6 | 0 | 0 | 0 |
| `runs/s2-b/pre-run.sha256` | 8 | 8 | 0 | 0 | 0 |
| `runs/s2-b/rev-pre-run.sha256` | 8 | 8 | 0 | 0 | 0 |
| `runs/s4/evidence-manifest.sha256` | 241 | 0 | 11 | 0 | 230 |
| `runs/taska-direct-evidence-01/prepared.sha256` | 8 | 6 | 0 | 0 | 2 |
| `runs/taska-luna-02/evidence.sha256` | 36 | 7 | 7 | 0 | 22 |
| `runs/taska-review-01/prepared.sha256` | 8 | 5 | 0 | 0 | 3 |
| `runs/think-feasibility/raw.sha256` | 40 | 40 | 0 | 0 | 0 |

- **Counting:** entries are per manifest, and some files appear in more than one manifest.
- **Agreement with the investigation.** For the 7 sets it named, its counts agree exactly:
  - E1: 43 L, 1 C;
  - S0 Think: 19 L;
  - Sol Smoke: 13 L;
  - Gate 2: 5 L, 2 C;
  - Judge: 2 L;
  - Revision: 2 L;
  - Knowledge: 3 C.
- **Unmanifested files:** in the same evidence directories, 64 tracked files that no manifest lists also differed from their Git objects, only by CRLF.

## 3. Recovery

| Group | Files | Action | Result |
| --- | --- | --- | --- |
| Class L | 357 | Working tree overwritten with the exact `HEAD` object bytes (`git cat-file blob`, no filters) | Working tree matches the manifest |
| Class C | 56 | Working tree kept; staged after the `-text` rule with `git add --renormalize`, so the stored object is the CRLF bytes | Index object matches the manifest |
| Unmanifested, CR-only difference | 64 | Working tree overwritten with the `HEAD` object bytes. The commit is their only record, and a CRLF working copy from an `autocrlf` clone is no evidence of the original form. The previous bytes are in the backup. | Equal to the committed object |
| Unresolved | 1 | **Hash-verified reconstruction** in the closure commit, authorized by the owner (below) | Working tree, index and commit match the manifest |
| The `runs/gate2-baseline.sha256` manifest itself (CRLF in the working tree, LF object) | 1 | Working tree overwritten with the committed manifest bytes; previous copy kept as `gate2-baseline.sha256.worktree-before` | Equal to the committed object; its hash lines are unchanged |

- **Class C files changed in the commit:**
  - `runs/think-feasibility/human-review.json`;
  - the 6 `docprod-sim-linden-01` comparisons;
  - `gate2-s01/manifest.json` and `trace.txt`;
  - the 3 `knowledge-s1` scripts;
  - 7 `s2-a`/`s2-b` `rev-compare` texts;
  - 11 `s4` (L9 revision run and one pre-case);
  - 12 `sim-dal-*` records;
  - 7 `taska-luna-02/revalidation` files;
  - 2 `taska-review-01` outputs;
  - 4 `timeline-demo-*` audits;
  - `workspace-owner-01/workbook-inspection.json`.
- **No restored file outside the backup:** every restored or staged path was in the backup before it changed.

**Unresolved:** `runs/taska-review-01/mechanical-verify.py` (in `taska-review-01-mechanical.sha256`).
- **What the repository holds:** the working tree and the Git object are identical LF bytes. `*.py text eol=lf` forces LF on checkout, so `autocrlf` never touched it.
- **What the manifest holds:** a hash of different bytes.
- **The likely original:** converting the object's LF line endings to CRLF reproduces the manifest hash exactly. The original was most likely written with CRLF and stripped when committed in `80d225c`.
- **First pass:** that form is derived, not an existing copy, so following the approval ("stop recovery for any unresolved file rather than guessing") I did not restore it.
- **Closure (owner authorization "Historical Evidence Recovery Final Closure"):** the file was reconstructed as the committed LF bytes with every LF replaced by CRLF.
  - The object held no CR beforehand.
  - The reconstruction was written only after its SHA-256 equalled the manifest's `c60925f9…` exactly.
  - `git diff --ignore-cr-at-eol` shows no other change, so the script's content is unchanged.
  - The pre-recovery LF copy remains in the backup.
  - **This is a hash-verified reconstruction, not the recovery of an existing original copy.** The match to the authoritative hash is what establishes that the bytes are the original ones.

## 4. Prevention (`.gitattributes`)

- **New block:** appended as the **last** lines of `.gitattributes`. It contains `-text` for each of the 29 run directories and 4 top-level `runs/` files that hold manifested evidence:

  ```
  runs/cra-sim-orchard-01/** runs/docprod-sim-linden-01/** runs/gate2-s01/** runs/judge-eval/** runs/knowledge-s1/** runs/rev-eval/**
  runs/s0-think-01/** runs/s1-acceptance/** runs/s1-alder/** runs/s2-a/** runs/s2-b/** runs/s2-final/** runs/s3-heron/** runs/s4/**
  runs/sim-dal-originals-01/** runs/sim-dal-recovery-01/** runs/sim-kestrel-01/** runs/skills-owner-01/** runs/sol-smoke-01/**
  runs/taska-direct-evidence-01/** runs/taska-luna-01/** runs/taska-luna-02/** runs/taska-review-01/** runs/taska-sol-01/**
  runs/taska-sol-02/** runs/think-feasibility/** runs/timeline-demo-01/** runs/timeline-demo-02/** runs/workspace-owner-01/**
  runs/taska-pull.mjs runs/taska-status.mjs runs/taska-writer-run.mjs runs/gate2-baseline.sha256        (each: -text)
  ```

- **Why it goes last:** the investigation's seven lines would have left 21 other affected directories and 3 top-level evidence scripts unprotected. Because these lines come last, the earlier `*.py text eol=lf` and `*.sh text eol=lf` rules cannot set `text` again. `runs/s3-heron/**` has no damage but holds manifested evidence.
- **Checks:**
  - **Nested attribute files:** none exist, nor `.git/info/attributes` or `core.attributesFile`.
  - **Effective attributes, checked for all 1,332 tracked files under these paths:** `text` is unset on every one.
  - **13 `.py` files still report `eol: lf`:** Git applies `eol` only when `text` is set or unspecified, so it has no effect here. The fresh-checkout test (§6) confirms this.
- **Kept narrow:** no rule covers all of `runs/` or the repository. `evals/`, `scripts/` and `docs/experiments/` manifested files keep their existing `text eol=lf`/`binary` rules, which already reproduce their manifests on both `autocrlf` settings (§6).

## 5. Documentation corrected

- `docs/development.md` (Evidence) and `docs/limitations.md` (three places): tracked `runs/` evidence was described as git-ignored and the E1 failure as unexplained or outstanding. Both are corrected.
- `scripts/test-e1-preservation.mjs`: the header comment and the skip message no longer say "git-ignored". The assertions are unchanged.

## 6. Verification

| Check | Before | After |
| --- | --- | --- |
| Tracked manifest entries, working tree = manifest | 928 of 1,397 (468 L entries differed) | **1,397 / 1,397** (1,396 after the first commit, plus the reconstruction) |
| Index objects = manifest (staged) | 1,333 of 1,397 (63 C entries differed) | **1,397 / 1,397** |
| Committed objects = manifest | 1,333 of 1,397 | **1,397 / 1,397** (closure commit) |
| `npm run test:e1-preservation` | fail (`raw/T01.json`) | **pass** (24/40 historical, 21/40 independent, 0/6 date lookups, 13 false `EXECUTED`) |
| `npm run verify:e1-evidence` | 43 `CHANGED` | **pass**: 44 files byte-identical |
| Fresh clone, `core.autocrlf=true` (temporary directory) | — | **1,397 / 1,397** at the closure commit; both E1 commands pass |
| Fresh clone, `core.autocrlf=false` | — | **1,397 / 1,397** at the closure commit; both E1 commands pass |
| Commit content beyond line endings | — | `git diff --ignore-cr-at-eol` on `runs/` is empty; no `*.sha256` file changed |
| DOCX V0, V1, V2-A and writer-cmp-1 manifests | match | match (untracked evidence, untouched) |
| `test:unit`, `test:product`, `check`, `typecheck`, `test:e1r`, `test:s3-contracts`, `test-e3-development.mjs` | — | pass |

- **Final state:** after the closure commit, every tracked manifest entry matches; there is no unresolved file.
- **Fresh clones:** made with `--no-hardlinks` in a temporary directory and deleted afterwards. The primary working tree was not used.
- **Unchanged records:** no score, classification or evaluation record changed. The recovered bytes are the committed objects or the CRLF originals, which differ from what was there only in CR characters, and no results document was edited.

## 7. Status

**Resolved (E1 evidence-integrity issue closed 2026-12-08):**
- All 1,397 tracked manifest entries match their authoritative hashes, in the working tree, the index, the commit and fresh clones on both `autocrlf` settings.
- Both E1 commands pass, and the historical scores reproduce.
- One file, `mechanical-verify.py`, is a hash-verified reconstruction (§3).

**Remaining uncertainties:**
- **64 unmanifested files** were set to their committed bytes. If any had a CRLF original before `80d225c`, that form is not recoverable from the repository; the pre-recovery copies are in the backup.
- **Other clones:** I did not inspect the clone that created `80d225c`, nor any other clone. A clone that pulled `80d225c` with `autocrlf=true` has the same damage locally until it checks out a commit with these attributes and refreshes those paths. A path that Git considers unchanged keeps its CRLF copy, so a re-clone is the simplest fix.
- **Outside this task's scope:** 16 tracked `eol=lf` source files whose working copies are still CRLF (noted by the investigation). Their hashes are not part of any evidence manifest.

## 8. Separate repository-hygiene issue (not part of this recovery)

`80d225c` also started tracking:
- `runs/.admin-token` and `runs/.studio-token`, the personal `mira-dev` target's bearer tokens, which are on every remote branch;
- a browser profile under `runs/company-knowledge/build/edge-profile/`.

`docs/development.md` describes the token file as git-ignored.

This is recorded as a separate issue in `docs/limitations.md`. This task did not rotate credentials, rewrite history or audit security, as instructed. Before pushing, I checked that the recovery commits add no token, credential, browser-profile or backup file: they touch only evidence that was already tracked, `.gitattributes`, docs and one test comment. The backup in `runs/evidence-recovery/` is untracked.
