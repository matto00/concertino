## Evaluation Report — EVAL_CYCLES=1 (evaluation-3.md)

Reviewed head: 71e1afd1f271ee00523e4330971d628f866cd0c8, against base b151e2b025c39784ba9595f6276c01778294cb31. Since evaluation-2.md: a merge of main, and commits bd13099a and 71e1afd1, which this report covers.

### Phase 1: Spec Review — FAIL
Issues: change request 1. The rest matches: `design.md` D1, the living spec `openspec/specs/verdict-worktree-state`, `core/scripts/README.md` and `changed-files.md` describe the two commits.

The three named points:
1. **Absent skip-worktree file: holds.** It is left out only with `core.sparseCheckout` true and `git sparse-checkout check-rules` not listing the path; any failing read leaves it counting. On a git without `check-rules` (before 2.41) every such file therefore counts. The README and the spec give the rule and the version, and this follows from their "only when"; it is not said outright (suggestion below).
2. **The run's worktree: holds.** `lib/own-worktree.cjs` is the former `lib/next/facts.js` logic moved, with the branch check, used by both readers. Each new condition only refuses more. The measurement's git calls pass `core.fsmonitor=false`.
3. **`rev-parse --show-toplevel`: holds**, for a linked worktree and the main checkout, in both readers.

### Phase 2: Code Review — FAIL
Gate: `run-gate.sh CON-352 test` answered `REUSED test` for commit 71e1afd1. The stored log ends `test runner: 225 of 225 files passed, 0 failed, 0 not run` and `exit status: 0`. No suite was started by this review.

- The new tests can fail: run against `lib/` and `core/` as of 99f5e1b7 (a scratch copy), `test/verdict-clean.test.js` gives 15 passed, 7 failed, and `test/next-safe.test.js` 15 passed, 1 failed. On the reviewed head: 22 and 16 passed, none failed.
- The four changed files under `scripts/concertino/` differ from `core/scripts/` only by the header line.

Which other repository settings make this measurement answer clean over a changed or untracked file (throwaway repositories, `dirtyEntry` with `forVerdict: true` from the reviewed head):

| Setting and change | Measurement | With the override |
| --- | --- | --- |
| `core.fileMode=false`, `chmod +x` on a tracked file | clean | reported |
| `core.ignoreCase=true`, new `src/A.js` beside tracked `src/a.js` | clean | reported |
| `core.symlinks=false`, tracked link replaced by a plain file | clean | reported (`core.symlinks=true`) |
| `core.checkStat=minimal` with `core.trustctime=false`, same size and mtime | clean | not reported by my probe's one comparison read; the file's stat data was restored by hand |
| `info/exclude`, `core.excludesFile`, new file | clean | ignore rules |
| clean filter through `info/attributes`, edited file | clean | filter attributes |
| `status.showUntrackedFiles=no`, new file | reported | already overridden |

Index flags (assume-unchanged, skip-worktree) are covered.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests
1. [behaviour] `core/scripts/lib/gate-records.cjs`, `dirtyEntry`: the measurement obeys repository settings that hide a change (first three rows above). `cleanup.sh` `_wt_precheck` already overrides most of them before its own status read, so the fix is the size of point 3.
   - How it fails: with `core.fileMode=false`, `chmod +x` a tracked file and emit a `PASS`; it records `clean: true`. The same for the case-variant file under `core.ignoreCase=true`, and the replaced link under `core.symlinks=false`.
   - Fix: when `forVerdict`, add `-c core.fileMode=true -c core.ignoreCase=false -c core.symlinks=true -c core.untrackedCache=false -c core.trustctime=true -c core.checkStat=default` next to `core.fsmonitor=false`, and read `status` once more without the first five so that every entry of both reads counts (the `cleanup.sh` comment says why: `ignoreCase=false` can itself hide a file behind an ignore negation that differs in case). `run-gate.sh`'s reading stays as it is. Add red-first cases in `test/verdict-clean.test.js` for the mode, case and link rows. Re-render.
   - State in `core/scripts/README.md`, where it says what "clean" means, what stays outside it: a file ignored by any of git's ignore rules, `info/exclude` and `core.excludesFile` included, does not count; and a filter attribute or other conversion decides what `status` compares, so it can hide an edit. Closing that is not small (it would refuse projects that use filters), so it is a stated limit. Also say that the overrides expect a filesystem that keeps the executable bit and links.

### Non-blocking Suggestions
- `core/scripts/README.md`: add "so with a git older than 2.41, a sparse checkout is recorded as not clean" after the `check-rules` sentence.
- `core/scripts/README.md`: "The repository's fsmonitor command is not run" holds for the worktree measurement; the `tree` snapshot of a reviewer's verdict still runs `git add -A` with the repository's settings. Say "The measurement does not run the repository's fsmonitor command".
