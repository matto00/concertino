## Evaluation Report — EVAL_CYCLES=0 (evaluation-2.md)

Reviewed `0179208cb2335dd5822cbe8c925d584c2d38de38` against base `c880dc02d16437d03ef0ab2cbfba2ab04baa78f4` (`origin/main`). This covers the scope added after evaluation-1: design D6 and D7, tasks section 5.

### Phase 1: Spec Review — PASS
Issues: none blocking. One gap in the handoff, see the first suggestion.

- Owner's additions: `test (16)` and `test (22)` keep their names, check out the code, run the workflow test themselves, and require both the test's `outcome` and their parts to be `success`. The expected text covers the check jobs, with `continue-on-error` cases for the jobs and each step.
- Driver's addition: no one-line pipe into `grep`, `egrep` or `fgrep` with `-q` is left under `test/`.
- The `check-pr-mergeable` test is unchanged since evaluation-1.
- Specs, design, `CONTRIBUTING.md` and the workflow comment match the code.

### Phase 2: Code Review — PASS
Issues: none blocking. No canonical standard is configured.

Evidence gathered in this review:

- Gate `test`, run with `--fresh`, 3 jobs on 3 cores: 213 of 213 files passed, 0 failed, 0 not run, 761.5s. Stored as reusable.
- Its private, empty `TMPDIR` held only npm's `node-compile-cache` afterwards.
- D7 files: the number of `ok` lines is the same before and after in all six (152, 29, 60, 14, 50, 10), with no failures or skips. The diff keeps patterns, flags and negation; a failing `git show` still fails its check.
- `test/runner.test.js` and `test/pr-ci.test.js` on Node 16.20.2: both pass, temp folder empty afterwards.
- GitHub proof, read from run 52889920692: the four parts succeeded, `test (16)` and `test (22)` failed in `Workflow shape` and `Every part passed`. PR 215 is closed and unmerged; no `proof/*` branch is on the remote.

Not checked here: the whole suite on Node 16 (the pull request's CI covers it). The 500 runs and the `strace` measurement were not repeated; the latter predates the merge of `origin/main`.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
- Task 5.4 is marked done and says to list the `core/` places, but no file in the change folder lists them. Put the list in the PR text. A one-line search of `core/scripts/` finds: `assert-phase.sh` 310 and 399; `lib/worktree-packages.sh` 29; `lib/git-child-env.selftest.sh` 243 and 244; `setup-worktree.sh` 426; `squash-branch.sh` 356, 358, 665 and 669; `start-servers.sh` 137; `stop-servers.sh` 127; `triage-followup.sh` 155. Whether each runs under `pipefail` was not checked.
- From evaluation-1, still open: the comment filter in `test/scripts/tmp-leak-guard.test.sh` also skips a `case` arm that starts with `*)`.

### Follow-up ideas (nothing filed)
- Remove the same pipe form from the `core/` scripts listed above, once the other lane's edits there have landed.
