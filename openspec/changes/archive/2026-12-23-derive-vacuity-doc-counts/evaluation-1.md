## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed HEAD `4450829170863b0989657c7bcfaa4adfbf5b1288` against base `c852788d1edfe08396edb1754c6551c3efb94e63`.

### Phase 1: Spec Review — PASS
Issues: none.

- AC1/AC2: totals, splits and coverage id lists are in seven generated blocks derived from the classified entries; adding a classified entry plus `--write` updates them (test 6).
- AC3: confirmed failable. With the figures script in a disposable copy replaced by one that always succeeds, 15 of the 18 tests fail; the other 3 are the passing controls and the not-modified check.
- AC4: re-run at `8a96bd1`: `hasnt()` files 14, stderr-swallowing 9, no existence guard 5, `fail(` 5, `warn(` 19, `SCRIPT=` suites 25. The entry-derived figures match the pre-change prose. The #7 family omission is corrected and disclosed in the document.
- Tasks are done and match the diff. No scope creep; no archived file edited.

### Phase 2: Code Review — PASS
Issues: none.

Gates run in this evaluation (`npm test` split into chunks for the worker cap):
- `node --test --test-concurrency=2 test/*.test.js test/widgets/*.test.js`: 4831 passed, 0 failed.
- All 64 shell suites named in the `test` script: every one exit 0.
- `openspec validate derive-vacuity-doc-counts --type change`: valid.

The script is small, dependency-free and errors on missing or unknown classifications. The tests write only to temporary copies via `mkTmpDir`, and each mutation asserts its own diagnostic.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
- `scripts/vacuity-figures.cjs` `parseEntries`: an entry added in another shape is skipped and the check still passes. Probed on copies with `15) ...`, `### 15. ...` and `- **#15** ...`, all exit 0. From reading the code, classification bullets under such an entry are ignored too. Reporting any `R1+R2:`/`R3:`/`R4:` bullet in §B or §E that belongs to no parsed entry, and any `^\d+\)` line there, would close most of this.
- The count scan does not recognise "entries" ("Section B has 14 entries." passes). This is within the stated heuristic limit.
- `docs/verification-vacuity-2026-09.md` §E intro names items 4, 8 and 9 by hand, the same set as the generated R3-missed list. It is worded "for example", but reclassifying one of them would not flag it.
