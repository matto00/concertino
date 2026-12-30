## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed at HEAD 1b4cb07e7f752353da47faa22e565905f00f598a (the change directory is untracked).

### What I verified (with evidence)
- `prior-reports.sh`: `READY count=1`; read `skeptic-design-1.md` in full.
- Read ticket.md, proposal.md, design.md, tasks.md and specs/test-runner/spec.md as they are now.
- `package.json` `scripts.test`: 72 `&&` parts, 71 of them `.test.sh`; `ls test/scripts/*.test.sh` gives 71.
- design.md D5, D9, D10, the spec scenarios "One file hangs" and "Run is stopped", and tasks 1.1, 2.2, 4.2, 4.3, compared against each round-1 request.
- I did not re-read the CI log or run the suite; the CI figures are those round 1 recorded and D9 restates.

### Stated selection criterion
"under 12 minutes in CI with the same tests; a runner small enough to read in one sitting." (design.md, Goals)

### Prior change requests
- skeptic-design-1.md #1, first argument: "D5 does not say how a job is stopped ... State: the signal sent first, a bounded grace period before SIGKILL, that the runner waits for its jobs before exiting on SIGINT/SIGTERM, and what happens to leftovers after a normal exit." — RESOLVED (design.md D5: SIGTERM to the group, 15 s grace, then SIGKILL; applies to time limit, SIGINT/SIGTERM/SIGHUP and leftovers after a normal end; the runner waits for its jobs; spec "One file hangs" and "Run is stopped" match).
- skeptic-design-1.md #1, second argument: "Add a runner test in 2.2 showing that a timed-out and an interrupted job's EXIT trap ran." — RESOLVED (tasks.md 2.2; design.md D10, last sentence).
- skeptic-design-1.md #2, first argument: "The \"same tests\" proof for Node files cannot be produced as written (D1 last sentence, D9, task 1.1). The baseline CI log has one total for all JS files and no per-file counts or durations ... Say where the baseline comes from ... and that on Node 16 the proof is the file list only, unless cases are counted another way." — UNRESOLVED. D1 and D9 are fixed (batch total against the per-file sum on Node 22; file list and count only on Node 16). Task 1.1 is unchanged and still says to record "from a baseline CI log of main, per-file durations and pass counts", which D9 itself says the log cannot supply. See change request 1.
- skeptic-design-1.md #2, second argument: "Per-file shell counts and durations from the log have to be attributed by order, since not every summary line names its file; say so or take them from a local run." — RESOLVED for counts (D9: attribution is by order only and is not relied on; the whole multiset is compared). The durations half is left only in task 1.1, covered by change request 1.

### Criterion drift
Unchanged.

### Verdict: REFUTE

### Change Requests
1. **tasks.md 1.1 contradicts design.md D9.** It tells the implementer to take per-file durations and per-file pass counts from a baseline CI log. For JS files the log has one batch total (Node 22) or the file count (Node 16), and for shell files attribution is by order, which D9 says is not relied on. Rewrite 1.1 to record what D9 compares: the old chain's file list with globs expanded, the multiset of shell `ok`/`FAIL` lines, and the Node 22 batch total of tests and passes. Say where the durations used for D4's hints and D5's time limit come from (a local or per-file run, or order-attributed log times marked as approximate).

This is the only blocking item. D5, D9 and D10 answer round 1 and no design decision needs to change.

### Non-blocking notes
- The spec scenario "Run is stopped" names SIGINT and SIGTERM; D5 also forwards SIGHUP.
- D9: if main gains test files while this is open, take the baseline from the merge-base commit's run so both lists describe the same tree.
- D9's shell comparison covers only files that print `ok`/`FAIL` lines. When recording it, state how many files contributed lines, so a silent file is visible.
