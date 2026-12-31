## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### Spawn-cwd guard
`assert-cwd.sh` answered `READY` on `bug/trustworthy-required-checks/CON-368`.

### What I verified (with evidence)
- `prior-reports.sh` answered `READY count=1` (skeptic-design-1.md, CONFIRM, no change requests).
- Read `ticket.md`, proposal, design, tasks, both spec deltas, `evaluation-1.md`, `pr-ci.yml`, `test/run.js` and the workflow tests in `test/runner.test.js`. Ticket CON-368 read from Linear: it has no comments and does not carry the added scope.
- HEAD is 6eb2e29. The plan edits for the added scope are uncommitted in the change folder.
- The run log records `escalation.answered` for CON-368-1798683510864-cc4182 with `answer_source=human`, answer `run-test-in-check-jobs`.
- `openspec validate trustworthy-required-checks --strict` answered valid.
- D6, read against the three steps it names: a failed or skipped step 2 gives `outcome` other than `success` and step 3 is red; `continue-on-error` on step 2 does not change `outcome`; `if: false`, a renamed `id` or a weakened step 3 leaves step 2 running a test that compares the whole workflow, so the job is red. Job names and `if: always()` stay. The mutation list and tasks 5.2, 5.3 and 5.6 cover the owner's first two bullets. Not run on GitHub yet (task 5.6).
- D7, by `git grep` for pipes into `grep -q` under `test/`: besides the `echo`/`printf` sites, `test/scripts/squash-branch.test.sh` pipes `git show` into `grep -qx` (lines 122, 128, 174, 199, 265), `test/scripts/watch-smoke.test.sh` pipes `tmux list-windows` (368, 431, 445) and `test/scripts/openspec-validate-cmd.test.sh` pipes a function (117). All three files set `pipefail`. I did not reproduce a random failure from these sites.

### Stated selection criterion
D1: "A list of forbidden words (`continue-on-error`, `|| true`, `set +e`, `if:`, `shell:`, `defaults:`, `exit 0`, a later step) is open ended; an equality is not."
D3: "This covers all current and future files without editing them."
D4: "Rejected: comparing `/tmp` before and after (blames other lanes locally; in CI it makes a check red for any folder an unrelated runner process makes)".
D6: "`outcome` is the step's result before `continue-on-error` applies, so that setting on step 2 does not turn the check green."

### Prior change requests
None. skeptic-design-1.md was a CONFIRM with non-blocking notes only.

### Criterion drift
D1, D3 and D4 are quoted unchanged. D6 is new and covers the added scope. It is a refinement: it keeps D1's whole-workflow equality and adds where the test runs.

### Verdict: REFUTE

D6 is sound. The two points below are small edits to the plan.

### Change Requests
1. **D7 leaves part of the added requirement neither fixed nor listed.** `ticket.md` says the same pattern elsewhere in tests "is fixed if small and otherwise listed", and names `squash-branch.test.sh` as a file to fix. D7 narrows this to `echo`/`printf`, while task 5.4 says "Replace the pipes into `grep -q` in the test files". An implementer can read this two ways. Under D7's reading the nine sites above stay as pipes under `pipefail` and appear in no list, five of them in a file the owner named. Line 199 is negated (`! git ... | grep -qx`), so there a broken pipe would give a false pass, not a red. Say in D7 and task 5.4 what happens to every pipe into `grep -q` under `test/`, whatever writes it: fix these too (capture the output, then a here-string), or list them with the reason they are left.
2. **The proposal and the file comments do not follow D6.** `proposal.md` says both that `test/runner.test.js` states the expected shape of `pr-ci.yml` and, on the next line, that the workflow test lives in `test/pr-ci.test.js`. Its Impact list omits `.github/workflows/pr-ci.yml` (now changed), `test/pr-ci.test.js` and the D7 files. Correct both. Also add to task 5.2 the update of the comment at `.github/workflows/pr-ci.yml` line 22, which names `test/runner.test.js` as the checker. Comment lines are left out of the comparison, so no test would catch it. `CONTRIBUTING.md` line 37 should say that the required checks also run the workflow test.

### Non-blocking notes
1. The run log's answer to CON-368-1798683510864-cc4182 covers only running the test in the check jobs. `ticket.md` files the third bullet (the other random test files) under that same escalation. I found no record of an owner decision for it in the run log, and could not verify it. It is test-only and serves "never red by chance", so it does not block. Record where it came from, or correct the heading.
2. D6 "Not covered": a workflow-level `defaults: run: shell:` that swallows every command would disable both check steps at once. `shell: bash` on steps 2 and 3 overrides it, so step 2 would then go red. Either add that or name it in the PR text.
3. D6 step 3: write both comparisons as one `&&` chain, so the step does not depend on `-e`.
4. Task 5.6 says "revert the commit". If the weakened commit exists only on the throwaway branch, say so; it then never reaches the ticket branch.
