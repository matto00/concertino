## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD `4450829170863b0989657c7bcfaa4adfbf5b1288` against live-resolved base `c852788d1edfe08396edb1754c6551c3efb94e63`.

### What I verified (with evidence)
- Read the diff, the full document, `scripts/vacuity-figures.cjs` and the test file.
- `node scripts/vacuity-figures.cjs`: `ok: 7 generated blocks match the entries`, rc=0.
- `node --test --test-concurrency=2 test/verification-vacuity-figures.test.js`: 18 pass, 0 fail.
- Full node tests in two chunks: 2495/2495 and 2336/2336 pass (4831, matches the evaluator).
- `bash test/scripts/tmp-leak-guard.test.sh`: 4 passed, 0 failed. `openspec validate derive-vacuity-doc-counts --type change`: valid.
- I did not re-run the other shell suites. The change touches no shell code.
- My own mutations on scratch copies: unmutated control rc=0; a new caught instance gives stale blocks and rc=1, and `--write` updates total, split, caught list and R4 list to 15; a changed family gives a stale partition block, rc=1.
- Section F at `8a96bd1`: `hasnt()` files 14; stderr-swallowing 9; no existence guard 5; `fail(` 5; `warn(` 19. `SCRIPT=` suites 25, of which 24 name `core/`.

Acceptance criteria:
- AC1: instance totals, splits and coverage lists are in generated blocks. Met.
- AC2: met for an entry written as `N. `; see change request 1 for other forms.
- AC3: mutation cases are red with specific diagnostics, the control passes. Met.
- AC4: the entry-derived and section F figures hold. One section B figure does not; see change request 2.

### Verdict: REFUTE

### Change Requests
1. **An instance can be silently left out of every figure while the check passes** (`scripts/vacuity-figures.cjs:66-90`, `parseEntries`). Reproduced on scratch copies, each rc=0 with `ok: 7 generated blocks match the entries` and totals still 14:
   - `15) **X.** y` followed by all four classification bullets (`R1+R2: missed`, `R3`, `R4`, `Family`). A fully classified instance vanishes from every total.
   - ` 15. **X.** unclassified` (one leading space). It is swallowed as a continuation of #14, yet Markdown renders it as an ordinary list item.
   - `### 15. X`.

   The first two are valid Markdown ordered-list items. This contradicts the delta spec scenario "An unclassified instance is not silently skipped" ("the check fails instead of computing totals without it"), design decision 5 ("Strict parsing, no defaults"), and the ticket's concern that a miss is invisible.

   Required: in sections B and E, outside generated blocks, make it an error when (a) a classification bullet (`- R1+R2:`, `- R3:`, `- R4:`, `- Family:`) belongs to no parsed entry, and (b) a line looks like an entry start but is not the strict `N. ` form (for example `^ {0,2}\d+[.)]\s` or a `###` numbered heading). Add test cases for the three forms above, each asserting its diagnostic. Re-run them to confirm the current nested text in entries does not trip the new rules.

2. **`docs/verification-vacuity-2026-09.md:115` states a figure that is false on today's tree and names no commit.** "24 of the 25 `SCRIPT=`-setting suites do it" is in the present tense. At HEAD, `git grep -lE '^[[:space:]]*SCRIPT=' HEAD -- 'test/scripts/*.test.sh'` returns 29 files. The figure is correct at `8a96bd1` (25, with 24 on `core/`), but only `files-modified.md` records that; the section F commit statement covers the `hasnt()` and `concertino doctor` figures only. Required (AC4, design decision 4): say in the document that it was measured at commit `8a96bd1`, either inline or by pointing to section F and recording it there.

### Non-blocking notes
- "We found 14 entries and 8 gaps." passes the count scan. This is inside the stated heuristic limit.
- `docs/` is in the package `files` list but `scripts/vacuity-figures.cjs` is not shipped, so the published document names a script the package lacks.
- Section G S4 (add R3/R4 to the verification law) is already done by CON-218. Recommendation status is a stated non-goal.
