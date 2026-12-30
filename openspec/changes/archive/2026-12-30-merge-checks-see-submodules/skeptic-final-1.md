## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head `c1700af59107ef77941cf7296f1a81d22ebd3a13`, base `fcdc6b5b0c55dd11f03748cf7a40c49fe9e49b5e` (resolved live).

### What I verified (with evidence)

- Cwd guard: `assert-cwd.sh` answered `READY`.
- Ticket CON-359 read from Linear, with the owner's comment of 2026-12-29 allowing the merge scripts to be changed. Read ticket.md, proposal, design, tasks, spec delta, the whole `core/` diff, `lib/protected-paths.sh` and the new test file.
- Gate `test`: `run-gate.sh` answered `REUSED` (commit 203830e); the stored log ends `200 of 200 files passed, 0 failed, 0 not run`, `exit status: 0`, and shows 26 commands examined by the new file. Spot check: a fresh full run, `200 of 200 files passed, 0 failed`, `SPOT-CHECK PASS test`.
- New test file at head: 79 passed, 0 failed. The same file with `CONCERTINO_TEST_SCRIPTS_DIR` pointing at the base commit's `core/scripts` (with base `lib/`): 38 passed, 41 failed, including A2, B2, C2, C4, D2, E2, F3 and N3. The behavior cases depend on the fix (AC3).
- AC1: `git grep` over `core/scripts`, `lib`, `core/roles` and `core/laws` for `diff`, `diff-tree`, `status`, `show` and `log` calls found no further comparison a merge, stale or protected-path decision rests on, apart from `squash-branch.sh`, which the ticket scope excepts.
- AC2: STALE for a single PR and for a stack, and the protected-path match, are exercised with `ignore = all`.
- AC4: the eight changed scripts differ from their `scripts/concertino/` copies only by the sync header line.
- Command lines: the printed `git diff` of `stack.md` is run by the test (N1 to N3). I ran the `"$BASE_SHA"..."<head>"` and `--name-only "$BASE_SHA"...HEAD` role forms in a scratch repository with `ignore = all`; both show the moved submodule.
- No decision got easier to pass in the diff: every change adds the option or adds matches.
- UI review: none configured.

### Verdict: REFUTE

### Change Requests

1. `core/scripts/lib/protected-paths.sh`, `protected_pattern_reaches`: a protected pattern that points inside a submodule is silently not matched when it is spelled with `./`, `//` or `/./`. `lib/config.js` `isPlainRelativeGlob` accepts all three spellings, and git normalizes them, so the same spellings protect ordinary files. The new matcher compares raw segments (`.` or an empty segment against `vendor`) and returns no match.

   Measured with this head's library on a repository that moves the gitlink `vendor/sub` with `ignore = all` (`PROTECTED_MATCH` after `protected_paths_match`):

   | pattern | result |
   | --- | --- |
   | `vendor/sub/**` | match=1 |
   | `./vendor/**` (git's own pathspec) | match=1 |
   | `./vendor/sub/**` | match=0 |
   | `vendor//sub/**` | match=0 |
   | `vendor/./sub/key` | match=0 |

   Control for ordinary files, same repository: `git diff --name-only HEAD^ HEAD -- ':(glob)./src/**'`, `':(glob)src//a.txt'` and `':(glob)src/./a.txt'` each list `src/a.txt`.

   This fails open in a merge gate, and it contradicts the spec delta ("a protected pattern points at paths below it" SHALL match and name the submodule) and design.md's statement that the matcher errs towards a human merge.

   Fix: in `protected_pattern_reaches`, drop `.` and empty segments of the pattern before comparing (the way git normalizes the pathspec). Add the three spellings to the P1 cases in `test/scripts/submodule-ignore.test.sh`, plus one dotted non-match to P2 (for example `./vendor/other/**`). Render `scripts/concertino/lib/protected-paths.sh` again. Entries containing `..` are already rejected by the validator.

### Non-blocking notes

- This is not a regression against main, where no pattern inside a submodule matched at all.
- The PR description should say that the `squash-branch.sh` gap stays open (a staged submodule move escapes the declared-files check) and is handed to CON-352.
- The clean-tree checks in `stack.sh` and `check-stack-readiness.sh` and the two diffs in `check-gate-chain-change.sh` are covered by the source check only, as design.md records.
