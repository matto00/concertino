## Skeptic Report — design gate (round 3, skeptic-design-3.md)

Reviewed at HEAD 1b4cb07e7f752353da47faa22e565905f00f598a (the change directory is untracked).

### What I verified (with evidence)
- `prior-reports.sh`: `READY count=2`; read `skeptic-design-1.md` and `skeptic-design-2.md` in full.
- Read ticket.md, proposal.md, design.md, tasks.md and specs/test-runner/spec.md. The Linear text of CON-362 matches ticket.md's "Done when" and "Must not", with no comments.
- `git grep` over `test/` for `package.json`: no test reads `scripts.test`, so replacing the chain breaks no test that asserts it.
- `.github/workflows/pr-ci.yml`: matrix `test (16)` / `test (22)`, step `npm test`; `publish.yml` also runs `npm test`, which the change covers without an edit.
- `test/scripts/lib/stack-world.sh` exists and `stack-review.test.sh` (1516 lines) already sources it, so D6's split has a shared base.
- Probe on Node v22.23.2 with one failing `.test.js` in the scratchpad: `node --test f.test.js` exits 1; the same line with `NODE_TEST_CONTEXT=child-v8` exits 0 and prints "run() is being called recursively within a test file. skipping running files." (non-blocking note 1).
- I did not re-read the CI log or run the suite.

### Stated selection criterion
"under 12 minutes in CI with the same tests; a runner small enough to read in one sitting." (design.md, Goals)

### Prior change requests
- skeptic-design-1.md #1, first argument: "D5 does not say how a job is stopped (design.md D5; spec \"One file hangs\" and \"Run is stopped\"). \"The job's process group is killed\" can be read as SIGKILL. [...] State: the signal sent first, a bounded grace period before SIGKILL, that the runner waits for its jobs before exiting on SIGINT/SIGTERM, and what happens to leftovers after a normal exit." — RESOLVED (design.md D5: SIGTERM to the group, 15 s, then SIGKILL; time limit, signals and leftovers; the runner waits before exiting; both spec scenarios match).
- skeptic-design-1.md #1, second argument: "Add a runner test in 2.2 showing that a timed-out and an interrupted job's EXIT trap ran." — RESOLVED (tasks.md 2.2; design.md D10, last sentence).
- skeptic-design-1.md #2, first argument: "The \"same tests\" proof for Node files cannot be produced as written (D1 last sentence, D9, task 1.1). The baseline CI log has one total for all JS files and no per-file counts or durations. [...] Say where the baseline comes from [...] and that on Node 16 the proof is the file list only, unless cases are counted another way." — RESOLVED (D1 defers to D9; D9: Node 22 batch total against the per-file sum, Node 16 file list and count only; task 1.1 now records the Node 22 batch totals and no per-file pass counts).
- skeptic-design-1.md #2, second argument: "Per-file shell counts and durations from the log have to be attributed by order, since not every summary line names its file; say so or take them from a local run." — RESOLVED (D9: attribution is by order and not relied on, the whole multiset is compared; task 1.1: durations attributed by order and marked approximate, or from a run of the file).
- skeptic-design-2.md #1: "tasks.md 1.1 contradicts design.md D9. [...] Rewrite 1.1 to record what D9 compares: the old chain's file list with globs expanded, the multiset of shell `ok`/`FAIL` lines, and the Node 22 batch total of tests and passes. Say where the durations used for D4's hints and D5's time limit come from (a local or per-file run, or order-attributed log times marked as approximate)." — RESOLVED (tasks.md 1.1 records exactly those three, with the number of files that contributed lines, and names both duration sources).

### Criterion drift
Unchanged.

### Verdict: CONFIRM

### Non-blocking notes
1. Remove `NODE_TEST_CONTEXT` from each job's environment in `test/run.js`. `test/runner.test.js` starts the runner from inside `node --test`; on Node 22 an inherited value makes a fixture's `node --test` skip its file and exit 0. A failing `.test.js` fixture in 2.2 would expose it.
2. `LEFT_OUT` and `ALONE` are constants in the runner, and D10 points it at a fixture tree with `--root`. Decide how the two maps apply there (for example only for the default root, with the tests supplying their own entries), so that real `ALONE` paths do not count as missing and the left-out and missing-entry cases in 2.2 can be exercised.
3. The spec scenario "Restricted affinity" holds through `nproc` on Node 16; D9's Node 16 proof should also show the runner's chosen job count in the CI log, so a silent fallback is visible.
