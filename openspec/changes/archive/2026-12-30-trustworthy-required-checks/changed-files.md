- `test/run.js` — each test file gets its own temp folder through `TMPDIR` (and `TMUX_TMPDIR`), removed however the file ends; a folder that cannot be removed fails the file and is named
- `test/runner.test.js` — covers each way a file can end, a read-only folder, an unremovable folder and the tmux socket place; the workflow tests moved out
- `test/pr-ci.test.js` — states the whole expected `pr-ci.yml`, check jobs included, with a case per bypass; needs only Node's built-ins
- `.github/workflows/pr-ci.yml` — `test (16)` and `test (22)` check out and run the workflow test themselves, and require both its outcome and their parts; job names unchanged
- `CONTRIBUTING.md` — says the required checks also run the workflow test
- `test/scripts/cwd-guard-render.test.sh` — no pipe into `grep -q`
- `test/scripts/harness-identity.test.sh` — no pipe into `grep -q`
- `test/scripts/openspec-validate-cmd.test.sh` — no pipe into `grep -q`
- `test/scripts/squash-branch.test.sh` — no pipe into `grep -q`; a failed `git show` fails its check
- `test/scripts/standalone-triage-render.test.sh` — no pipe into `grep -q`
- `test/scripts/watch-smoke.test.sh` — no pipe into `grep -q`
- `test/scripts/check-pr-mergeable.test.sh` — the three fake judges of case M read their input; the checks are unchanged
- `test/scripts/tmp-leak-guard.test.sh` — static check that no file under `test/` makes a folder around `TMPDIR`, with its own positive and negative cases
- `test/queue-fixture.js` — `project()` uses `mkTmpDir`
- `test/support/answer-fixture.js` — `newWorktree()` puts the worktree inside a `mkTmpDir` folder

## Root causes

**M.2 fails at random.** The fake `node` of case M, in the test layer, exits without reading, so the writer in the pipe of `core/scripts/lib/ci-gate.sh` can get SIGPIPE and `pipefail` turns that into "ci-rollup.cjs failed". The real judge reads its input.
Probe: case M.1/M.2, with its helpers read from the unchanged file, 500 times on one core: 486 passed, 14 failed, each failure `FAIL could not judge the CI checks: ci-rollup.cjs failed`. With a fake that reads first: 500 passed, 0 failed.
After the fix, the whole test file 500 times on one core: 500 passed, 0 failed, 163 checks each, 10767 s in all.

**Folders left in the temp folder.** `project()` called `mkdtempSync` and never removed the folder, and `newWorktree()` made a worktree beside its root, outside the folder that is removed.

**A read-only folder survived on Node 16.** In the runner, `fs.rmSync` on Node 16 returns without an error and leaves the tree, so the second try with write permission never ran.
Probe: the same removal on two versions printed `v16.20.2: threw nothing; still there: true` and `v22.23.2: threw EACCES; still there: true`. The runner now looks for the folder after each try.

## Proof on GitHub

Draft PR 215 from the throwaway branch `proof/CON-368-continue-on-error`, with `continue-on-error: true` on the parts' `Self-test` step, at `487f775`. Run: https://github.com/matto00/concertino/actions/runs/52889920692

- `part (16, 1)`, `part (16, 2)`, `part (22, 1)`, `part (22, 2)`: success.
- `test (16)`, `test (22)`: failure. `Workflow shape` failed, and `Every part passed` printed `parts: success, workflow shape: failure`.
- In both `(*, 2)` parts `test/pr-ci.test.js` failed and the step exited 1, which the job swallowed. `part (16, 2)` also showed the Node 16 fault above.

The PR is closed, not merged, and its branch is deleted. The temporary commit is reverted.

## Temp folder measurement

The full suite under `strace -f -y -e trace=mkdir,mkdirat` (207 files, 2 at a time):

- One folder was made directly in `/tmp` by an absolute or resolved path: the run folder, removed at the end.
- tmux made its `tmux-<uid>` folder inside a file's own temp folder.
- No folder named `con-project-` or `con-outside-` was made, and no commit under `test/`, `lib/` or `core/` contains either name.
- Limit: plain `mkdir` with a relative path carries no folder in the trace. For leftovers this was covered by comparing the names in `/tmp` before and after: the only new folders belonged to other programs on the machine.
