# Files modified — CON-222

- `core/scripts/check-merge-readiness.sh` — condition 4 refuses (exit 5, `PROTECTED` line naming the value) when `protectedPaths` is present but not an array; header updated
- `scripts/concertino/check-merge-readiness.sh` — re-rendered copy, written with `lib/cli/marker.js` `copyMarked`
- `test/scripts/check-merge-readiness.test.sh` — cases P21-P24 (31 assertions)
- `core/roles/auditor.md` — exit 5 bullet, ESCALATE text and table row cover a line naming a config value
- `docs/config-reference.md` — documents the non-array refusal

## Debugging evidence

- Root cause: the `node -e` read in condition 4 (script layer) turned every non-array `protectedPaths` into `[]`.
- Probe: `bash test/scripts/check-merge-readiness.test.sh` with the new cases against the unfixed script.
- Probe output: `232 passed, 29 failed`, all 29 in P21-P24, for example `FAIL P21.1.1 string protectedPaths: exit 5 / expected [5] got [0]`.
- After the fix: `261 passed, 0 failed`, exit 0.

## Mutation proof

A scratch copy of `core/scripts` (with `lib/`) had the old `Array.isArray ? pp : []` read put back, and the suite ran with `CONCERTINO_TEST_SCRIPTS_DIR` pointing at it: `232 passed, 29 failed`, exit 1, all 29 in P21-P24. The worktree was not mutated.

P22.3 and P23.1 also pass on the unfixed script (they bound the new message and the git calls), so neither counts as proof of the fix.
