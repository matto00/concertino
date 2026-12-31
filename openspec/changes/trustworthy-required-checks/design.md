## Context

See `ticket.md`. Facts checked against e682f0a:

- `test/runner.test.js` matches single patterns in the workflow. An added `continue-on-error: true`, an `if:` or an extra line in the collecting step passes it.
- `lib/ci-gate.sh` pipes the check rollup into `node ci-rollup.cjs judge` under `pipefail`. The fake judges of case M answer without reading, so the writer can get SIGPIPE and the gate reports "ci-rollup.cjs failed" instead of "unexpected verdict". The real judge reads its input, so this is a fault of the fixture, not of the gate.
- About 600 places in `test/` make temp folders. `test/run.js` already starts one process group per file and removes its own output folder in a `finally`.
- Lanes on one machine share `/tmp`, so a comparison of `/tmp` before and after cannot say who made a folder.

## Goals / Non-Goals

**Goals:** the three "Done when" lines of the ticket.

**Non-Goals:** editing the existing temp-folder call sites; cleaning folders that are already in `/tmp`; files that tests write to fixed `/tmp` names (files, not folders); a run of one file with plain `node --test` or `bash` beyond what the two source fixes give; a runner that is itself killed with SIGKILL.

## Decisions

### D1. The workflow test compares the whole workflow, not patterns

The test holds the expected text of `pr-ci.yml` from `permissions`/`on` through the last job, without comment lines and blank lines, and compares it with the file read the same way. A list of forbidden words (`continue-on-error`, `|| true`, `set +e`, `if:`, `shell:`, `defaults:`, `exit 0`, a later step) is open ended; an equality is not. The existing assertions stay, so that a failure still says which property broke. Cost: every workflow edit needs the same edit in the test. That is wanted for a file that decides what may merge. Mutation cases in the test apply each known bypass to a copy of the text and assert that the check rejects it (at least: `continue-on-error` on a part job, on a part step and on a collecting job or step; `|| true` and `; true` on the collecting command; an extra command after it; `shell: bash {0}`; a second step).

### D2. The fake judges read stdin

`cat >/dev/null` in all three fakes of case M (`echo garbage`, `exit 1`, `true`). The checks and expected messages stay as they are. Then 500 runs of the whole test file on one core; any other random failure found by those runs is in scope.

### D3. The runner owns one temp folder per test file

The runner makes `TMPDIR=<its run folder>/<n>` for each file and removes it when the file and its process group have ended: pass, fail, crash, timeout, signal. Removal first tries `rmSync`; a test may leave a folder without write permission, so on failure the runner makes the tree writable and tries once more. A folder that still cannot be removed fails that file and is named; it is never swallowed. The runner looks for the folder after each try, because `rmSync` on Node 16 can return without an error and leave it. The run folder itself is removed in the existing `finally`. This covers all current and future files without editing them. Nothing is required of a file, so a file may keep or drop its own cleanup.

tmux: a fresh server creates `tmux-<uid>` in `TMUX_TMPDIR`, else in `/tmp` (`test/reap.test.js` uses a real server), so the runner also sets `TMUX_TMPDIR` to the file's folder. That also keeps test sessions off a developer's own server, unless the run is started inside tmux (`TMUX` wins, and no folder is made). A unix socket path holds about 100 bytes, so with a long `TMPDIR` the runner leaves `TMUX_TMPDIR` as it was.

Path length: one more level of about ten characters. No test listens on a unix socket; tmux puts its socket in `TMUX_TMPDIR` or `/tmp`. The full suite run shows whether any test depends on the length or place of `TMPDIR`; such a test is fixed in place with the smallest edit.

### D4. "A test says so for any test file"

Two tests, because a folder can be left in two ways.

1. **Inside `TMPDIR`** (runner test): fixture files that make folders and never remove them, ending in each way (pass, exit non-zero, crash, timeout, signal to the runner, a read-only folder), and one `.test.js` file. After the run nothing is left in the temp folder the runner was given.
2. **Around `TMPDIR`** (`tmp-leak-guard.test.sh`): a static check over every file under `test/` (not only `*.test.*`, fixtures and helpers too) for the ways a folder can be made outside `TMPDIR`: `mktemp` or `mkdir` given a `/tmp` path, `mkdtemp` with a literal `/tmp` prefix, `unset TMPDIR`. It carries its own positive cases so that it cannot pass by matching nothing.

A process spawned with a hand-built environment that drops `TMPDIR` is not visible to a static check. Executor measures the full suite once with `strace -f -e trace=mkdir,mkdirat` and fixes every folder made directly in `/tmp`; the result goes in the handoff and the limit goes in the PR text.

Rejected: comparing `/tmp` before and after (blames other lanes locally; in CI it makes a check red for any folder an unrelated runner process makes); a private mount namespace (needs privileges that CI runners restrict).

### D5. Fix the two known leaks at source

`project()` uses `mkTmpDir`; `newWorktree()` in the answer fixture puts its worktree inside a `mkTmpDir` folder instead of beside the root. A few lines each, to keep merge conflicts with other lanes small.

### D6. The required checks run the workflow test themselves

The workflow-shape test (D1, with its mutation cases) moves from `test/runner.test.js` to `test/pr-ci.test.js`, which needs nothing but Node's built-ins. Each of `test-16` and `test-22` keeps its name, `needs` and job-level `if: always()`, and has these steps:

1. `actions/checkout@v4` (the default depth of one commit).
2. `id: shape`, `run: node --test test/pr-ci.test.js`, on the runner image's own Node.
3. `if: always()`, with `RESULT: needs.part-N.result` and `SHAPE: steps.shape.outcome`: both must be `success`, written as one `&&` chain.

Steps 2 and 3 set `shell: bash`, so that a workflow-level `defaults.run.shell` cannot turn both into commands that never fail.

`outcome` is the step's result before `continue-on-error` applies, so that setting on step 2 does not turn the check green. A skipped or never-run step 2 (failed checkout) gives `skipped`, which is red. Step 3 disabled or weakened makes step 2 fail, and step 2 disabled makes step 3 fail. The expected text in the test covers the check jobs, and mutation cases include `continue-on-error` on a check job and on each of its steps, `if: false` on step 2 and step 3, a removed or renamed `id`, and `conclusion` in place of `outcome`.

Not covered, and stated in the PR text: an edit that disables both steps, or the check job itself (GitHub counts a skipped required check as passed), or the test. These need a deliberate edit or one that no check inside the same workflow can see. A failed checkout is a new way for a check to be red with nothing wrong; accepted by the owner.

Proof on GitHub: a throwaway branch and draft PR with `continue-on-error: true` on a part's test step must show the parts green and both required checks red; the PR is closed and the branch deleted before the final review. The weakened commit is pushed only to the throwaway branch; on the ticket branch it is reverted at once.

### D7. Pipe into `grep -q` under `pipefail`

A pipe into `grep -q` can report no match when `grep` exits before the writer has finished. This holds for any writer, not only `echo`/`printf`. Every pipe into `grep` with `-q` (in any flag position) in a file under `test/` is removed: a variable becomes a here-string (`grep -q ... <<<"$VALUE"`), and a command's output (`git show`, `tmux list-windows`, a function) is captured first and then given as a here-string. Pattern, flags and negation stay unchanged; where the capture could hide a failure of the writing command, the writer's failure still fails the check. A site that is not a real pipe (text inside a string that a test compares or writes out) is left and listed with that reason. Shipped scripts under `core/` with the same form are listed, not changed: they are gate code that another open lane edits.

## Risks / Trade-offs

- A test that compares `TMPDIR`-based paths could behave differently → the full suite run, on Node 22 locally and on 16 and 22 in CI.
- A detached server that survives its process group could write after removal → it is not found by the runner today either; no change.
