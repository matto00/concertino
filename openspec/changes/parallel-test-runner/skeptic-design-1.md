## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at HEAD 1b4cb07e7f752353da47faa22e565905f00f598a. `prior-reports.sh`: `READY count=0`.

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md and specs/test-runner/spec.md.
- `package.json` `scripts.test`: 72 `&&` parts, one `node --test` over two globs plus 71 shell files. It matches `test/scripts/*.test.sh` exactly (none missing, none extra). No `*.test.js` or `*.test.sh` sits outside those globs under `test/`; the `.test.ts` files are under `hooks/fleet-pane/`.
- `.github/workflows/pr-ci.yml`: matrix `test (16)` / `test (22)`, step `npm test`.
- CI log of run 52676086820 (main, success): the Node 22 shell files run for about 31 minutes; the `stack-review` block (758 checks) takes about 11.4 minutes (04:22:09 to 04:33:34). A 4-job split is plausible for the 12 minute target.
- Same log, Node totals: `test (16)` prints `# tests 119` (the number of JS files), `test (22)` prints `# tests 5081`.
- Shared state: `await-sentinel.test.sh:202-243` and `squash-branch.test.sh` rewrite real files under `core/scripts` and restore them from an EXIT trap.
- AC coverage: parallel count and manual setting (D3), discovery and list comparison (D2, 4.2), failures (D5), check names (D8), 12 minutes three times (D8, 4.3), must-nots (D6, D7). No scope drift found.

### Stated selection criterion
"under 12 minutes in CI with the same tests; a runner small enough to read in one sitting." (design.md, Goals)

### Verdict: REFUTE

### Change Requests
1. **D5 does not say how a job is stopped (design.md D5; spec "One file hangs" and "Run is stopped").** "The job's process group is killed" can be read as SIGKILL. SIGKILL skips the tests' EXIT traps. `await-sentinel.test.sh` and `squash-branch.test.sh` restore real `core/scripts` files only in those traps (plus inline restores), so a time limit or Ctrl-C could leave a developer's checkout with a mutated shipped script. Traps also remove scratch directories and stop servers, some of which a group kill does not reach. Because jobs are `detached`, a terminal Ctrl-C no longer reaches them either, so the runner is the only thing that can stop them cleanly. State: the signal sent first, a bounded grace period before SIGKILL, that the runner waits for its jobs before exiting on SIGINT/SIGTERM, and what happens to leftovers after a normal exit. Add a runner test in 2.2 showing that a timed-out and an interrupted job's EXIT trap ran.
2. **The "same tests" proof for Node files cannot be produced as written (D1 last sentence, D9, task 1.1).** The baseline CI log has one total for all JS files and no per-file counts or durations. On Node 16 the total is the file count (119), and `node --test <file>` there counts the file, not its cases, so "sum of per-file counts equals the batch count" compares 119 with 119 and cannot detect a lost case. Say where the baseline comes from (for example the batch and per-file runs on Node 22, compared by total and per file), and that on Node 16 the proof is the file list only, unless cases are counted another way. Per-file shell counts and durations from the log have to be attributed by order, since not every summary line names its file; say so or take them from a local run.

### Non-blocking notes
- D7 names only `squash-branch.test.sh` as a known writer to the checkout. `await-sentinel.test.sh` does the same to `core/scripts/await-sentinel.sh`; add it to the list. Moving a mutation to a copy goes against the reason recorded at `await-sentinel.test.sh:183-190`, so `ALONE` may be the right answer there (it is fast).
- `ALONE` only protects one runner process. Say nothing more if concurrent `npm test` runs in one worktree are not supported.
- 2.2: say how runner tests point the runner at fixtures (fixtures named `*.test.sh` under `test/` would be discovered; `LEFT_OUT` is a constant in the runner). Pass `TEST_JOBS` in nested runs.
- Use `process.exitCode`, not `process.exit()`, so piped output is not cut off.
- Task 4.3 should state "at least five" full runs, as D9 and the delivery constraints do.
