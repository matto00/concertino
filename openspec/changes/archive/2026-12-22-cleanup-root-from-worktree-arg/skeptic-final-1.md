## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `121260ade9bcb149deba690472c55c64e30aeb4f` against base `d34927e5bf346c6e6c14060627964a8e05fc1af2`
(resolved live with `resolve-review-base.sh`). The `cleanup.sh` edit was reported as made by the driver
session with the owner's approval; it was reviewed on its merits. No source was edited.

### What I verified (with evidence)

Gates, run by me:
- `npm test` under `nice -n 19 taskset -c 0,1`: `EXIT 0`; node tests 4796 pass, 0 fail, 0 skipped; no shell
  suite reported a failure.
- `test/scripts/cleanup.test.sh`: 235 passed, 0 failed.
- `test/scripts/phase4-teardown-guard.test.sh`: 58 passed, 0 failed.
- `test/scripts/rendered-scripts-drift.test.sh`: 20 passed, 0 failed. `core/scripts/cleanup.sh` and
  `scripts/concertino/cleanup.sh` differ only by the sync header line.

Auditor-lease refusal:
- In-repo: 8.1-8.5 and 9.1-9.6 pass.
- Cross-repo: "lease in B, cwd A" (refuses, names the lease, worktree remains) and "poisoned GIT_*"
  (lease still honoured) pass.
- My mutant (scratch copy, `lease_find_by_worktree` always returns 1): `cleanup.test.sh` 230 passed,
  5 failed (the 2.4 and 2.5 lease cases); guard suite 44 passed, 14 failed (includes 8.1-8.5, 9.1, 9.2, 9.4).
  So both sets of tests depend on the refusal.
- Extra throwaway-repo probes, cwd in another repository: lease held and argument is a symlink to the
  worktree (refused, worktree present); lease held and worktree already absent (refused, branch survives);
  `--force-teardown` (proceeds and reports the overridden lease); live cwd holder (refused after the
  settle window).

Acceptance criteria:
1. Cwd outside the target: tests 2.1 and 2.2; my probe with relative script and worktree arguments exits 0.
2. Cross-repo test: 2.1 asserts B's worktree, branch, `run.end` and main, and that A is unchanged;
   throwaway repositories only.
3. Underivable root: `root_fail` (`cleanup.sh`, resolution block) names the path and reason; 2.3 and 2.6 pass;
   there is no cwd fallback in the code.
4. Safe failure: resolution runs before `stop-servers.sh`, `fuser -k`, the guard and removal; refusals print
   all four RESULT fields as `not-attempted`.

Root cause and regression test: with the base `cleanup.sh` in a scratch copy, the new suite gives
203 passed, 32 failed, including "cross-repo: B's worktree is gone". Some lease assertions pass on the base
because it fails for another reason; "names the lease" is the assertion that tells them apart.

UI review: N/A (none configured).

### Permissions, settings, agent guard
- The diff touches only `cleanup.sh` (both copies), two test files and the change directory.
- It does not change `.claude/settings.json`, any permission rule, or `agent-guard.cjs` and its libraries,
  so it does not change what the agent guard allows or refuses. It does not widen the permission configuration.
- One behaviour change to know about: `cleanup.sh` now executes the helper scripts, and sources
  `.concertino.env`, from the repository named by the worktree argument, not from beside itself or the cwd.
  A permission rule that allows running `cleanup.sh` therefore covers running that repository's copies.
  This is design decision 3 and matches what running from the target repository already did.
- The `--force-teardown` and `--phase4` gates are unchanged.

### Verdict: CONFIRM

### Non-blocking notes
1. git older than 2.31 lacks `--path-format=absolute`, so every cleanup would refuse with "its git common dir
   cannot be read", without naming the version (the evaluator's item; this machine has 2.56.0, and I did not
   test an older git). It fails closed. A fix needs the owner's go-ahead: resolve the plain
   `--git-common-dir` output relative to the queried directory, or document a 2.31 minimum.
2. A checkout whose `.git` is a symlink to a directory elsewhere now fails to resolve (reproduced in a
   throwaway repo: all `not-attempted`, message suggests "submodule or separate git dir?"). It fails closed;
   the design names submodule and separate-git-dir layouts but not this one.
3. `evaluation-1.md` is untracked and `workflow-state.md` is modified in the worktree.
