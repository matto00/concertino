## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit fcb7a228afa5ed6675b1fdd3a95d82bddc8514b6 against live base 2a2ce396653880983567726d769b3fcd646ecb81.

### What I verified (with evidence)
- Read the diff of `core/scripts/cleanup.sh` and `test/scripts/cleanup.test.sh`, and the surrounding repository-root derivation and branch-deletion code.
- `diff core/scripts/cleanup.sh scripts/concertino/cleanup.sh` shows only the `concertino:sync` marker line.
- AC1: the absent path reads `run.start` (`recorded_branch`), filtered by kind, ticket and resolved worktree path, then checks `show-ref --verify refs/heads/<branch>`. `git grep "branch --list"` finds nothing in the script.
- AC2: no log, no matching record, several branches, a missing ref and a node failure all leave `BRANCH` empty and print a reason through `keep_branch`. There is no fallback.
- AC3: the recorded-branch case in `cleanup.test.sh` asserts that the recorded branch is gone and `task/b/$T` survives, locally and on the remote.
- AC4: exactly one distinct recorded branch, refusal of the base branch and the two-dot diff are all retained. The unmerged-content case passes.
- The record the script relies on is real: this run's `events.jsonl` `run.start` carries `ticket`, `branch` and `worktree` in the shape the parser expects.
- Fresh runs: `cleanup` 259 passed, 0 failed. `phase4-teardown-guard` 58/0, `watchdog` 77/0, `ticket-pattern` 17/0, `emit-event` 326/0. `node --test --test-concurrency=2` 4813 passed, 0 failed. `openspec validate --strict` valid. I did not re-run the other shell suites; the evaluator reports them green.
- Regression check: new tests against the base script, in a fresh scratch copy, gave 246 passed, 13 failed, including the look-alike being deleted in the recorded-branch-gone and no-log cases.
- Tag probe in a scratch repo: with a tag and a branch of the same name, `push --delete refs/heads/<b>` removed only the remote branch and `git branch -D <b>` removed only the local branch; the local tag remained.

### Verdict: CONFIRM

### Non-blocking notes
- The content guard compares the local branch only, so a remote branch carrying commits the local one lacks would still be deleted. This predates the change and is outside this ticket; it may merit a follow-up.
- No test covers a same-named tag at the `push --delete` step (probed by hand above).
- CON-157 (PR #170) edits the adjacent block; whoever merges second should re-run `cleanup.test.sh`.
