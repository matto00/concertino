## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed HEAD `90cf736660959690707ca97047c4513df0be929c` against live-resolved base `c852788d1edfe08396edb1754c6551c3efb94e63`.

### What I verified (with evidence)
- Read skeptic-final-1.md, evaluation-2.md, the script, the test file, the document and the `4450829..HEAD` delta.
- `node scripts/vacuity-figures.cjs`: `ok: 7 generated blocks match the entries`, rc=0.
- `node --test --test-concurrency=2 test/verification-vacuity-figures.test.js`: 26 pass, 0 fail.
- Full node tests in two chunks: 3917/3917 and 922/922 pass (4839, matches the evaluator).
- `bash test/scripts/tmp-leak-guard.test.sh`: 4 passed, 0 failed. `openspec validate derive-vacuity-doc-counts --type change`: valid.
- I did not re-run the other shell suites; I rely on the evaluator's pasted result (the delta touches no shell code).
- Round 1 change request 1, my own mutations on scratch copies: the unmutated control gives rc=0; `15)`, leading space (1 and 3), `### 15.`, tab after the number and indented `15)`, each classified and unclassified, give rc=1 with the entry-form diagnostic. A normal added entry gives rc=1 (stale total). RESOLVED.
- Round 1 change request 2: the B#7 sentence now names `8a96bd1` and is past tense. At that commit `git grep` gives 25 `SCRIPT=` suites. RESOLVED.
- Other figures at `8a96bd1`: `hasnt()` files 14, stderr-swallowing 9, `fail(` 5, `warn(` 19, 4 example configs. All match the document.
- Read the numbers in hand-written prose outside section F: the remaining ones are measurements inside entries, ids, or counts of shapes, rules and amendments. None restates an instance total or coverage figure.

Acceptance criteria:
- AC1: totals, splits and coverage lists are only in generated blocks. Met.
- AC2: one classified entry plus `--write` updates every dependent figure (test "an added instance passes after --write"). Met.
- AC3: mutation cases are red with specific diagnostics, the control passes. Met.
- AC4: the entry-derived figures and the reproducible section F and B figures hold. Met.

No UI is involved.

### Verdict: CONFIRM

### Non-blocking notes
- Per evaluation-2.md, an unclassified entry in an unusual shape (`Instance 15: X`, `> 15. X`, `- [ ] 15. X`) still passes. These are not ordered-list entries in the document's format; with classification bullets each fails. A text parser has this limit.
- The section E intro names items 4, 8 and 9 as examples; they coincide with the generated R3 missed list and would not update with it.
- `evaluation-2.md` is untracked and `workflow-state.md` modified in the worktree; delivery should pick these up.
- `docs/` is in the package `files` list but `scripts/vacuity-figures.cjs` is not, so the published document names a script the package lacks.
