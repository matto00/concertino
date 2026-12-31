## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `0179208cb2335dd5822cbe8c925d584c2d38de38` against the live base `c880dc02d16437d03ef0ab2cbfba2ab04baa78f4` (`origin/main`).

### What I verified (with evidence)

**Gate.** `run-gate.sh CON-368 test` answered `REUSED` (213 of 213 files, 0 failed, exit status 0, read in the named log). The spot check then ran the whole suite again, 3 jobs on 3 cores: `213 of 213 files passed, 0 failed, 0 not run, in 756.1s`, `SPOT-CHECK PASS test`.

**A required check is red on any ignored failure.**
- Read `pr-ci.yml`: `test (16)` and `test (22)` keep their names, `needs` and `if: always()`, check out, run `node --test test/pr-ci.test.js`, and require both `steps.shape.outcome` and the parts' result to be `success`. A failed checkout gives `skipped`, so the check is red.
- `test/pr-ci.test.js`: 23 of 23 pass. It compares the whole workflow and has a case per bypass, each asserting that the change applied and is rejected (part job and part step, check job and each of its steps, `|| true`, `; true`, shell override, disabled step, `conclusion` for `outcome`).
- GitHub run 52889920692, read with `gh`: at `487f775` all four parts succeeded while `test (16)` and `test (22)` failed in `Workflow shape` and `Every part passed`. PR 215 is a closed, unmerged draft. No `proof/*` branch is on the remote (the same command lists `main`).

**Random case.** The three fakes now read their input; no check or expected message changed. The 500-run log ends `runs=500 passed=500 failed=0`, 163 checks a run, and the file hash it records equals the file's hash now. The runs were not repeated.

**Temp folders.**
- Read `test/run.js`: one `TMPDIR` per file, leftover processes stopped before removal, the folder looked for after each try, a stuck folder fails the file and the run.
- After the full suite its private `TMPDIR` held only `node-compile-cache`. No new folder in `/tmp` during the run has a name that any tracked file uses (those present belong to other programs).
- `runner.test.js` and `pr-ci.test.js` pass on Node 16.20.2 at this commit.
- The guard test covers helpers and fixtures and carries positive and negative cases, including the `*)` case arm.

**Pipes into `grep -q`.** A search of `test/` for one-line and line-broken forms finds none (the two matches are `||`, not pipes). The diff of the six files keeps patterns, flags and negation; a failing `git show` or `tmux list-windows` still fails its check, except the kill case, where the old form also passed and a comment says why.

**Iron laws.** Root causes are recorded in `changed-files.md` with probes for the random case, the two leaks and the Node 16 removal; each has a test or a repeat run that exercises it.

**UI.** None in this project.

### Acceptance criteria
| Criterion | Result |
| --- | --- |
| Workflow test fails on `continue-on-error` or an ignoring collect step | met |
| `check-pr-mergeable` passes 500 of 500 on one core | met (log checked) |
| A full run leaves no new folder, also on failure, and a test says so | met |
| A part that may continue on error turns the required check red on GitHub | met (run read) |
| Required check red when the test fails, is skipped or never ran, or a part did not succeed | met |
| Nothing the random case checks is dropped or loosened | met |

### Verdict: CONFIRM

### Non-blocking notes
- Task 5.4 says to list the `core/` scripts that pipe into `grep -q`, but no file in the change folder lists them. Put the list from `evaluation-2.md` in the PR text, together with the limits design D4 and D6 say belong there.
- The whole suite at this commit has not been run on Node 16; the pull request's own checks do that.
- `evaluation-2.md` and `workflow-state.md` are not committed yet.
- The guard is a line-by-line static check: a `/tmp` path held in a variable first is not seen. The runner test and the spec wording are consistent with that limit.
