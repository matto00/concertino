## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### Spawn-cwd guard
`assert-cwd.sh` answered `READY` on `bug/trustworthy-required-checks/CON-368`.

### What I verified (with evidence)
- `prior-reports.sh` answered `READY count=2`; both reports read in full.
- Read `ticket.md`, proposal, design, tasks, both spec deltas, `pr-ci.yml`, the workflow tests in `test/runner.test.js` and `CONTRIBUTING.md` line 37. HEAD is 6eb2e29; the plan edits are uncommitted in the change folder.
- `openspec validate trustworthy-required-checks --strict` answered valid.
- The run log's `escalation.answered` for CON-368-1798683510864-cc4182 has `answer_source=human`, answer `run-test-in-check-jobs`. The two owner bullets in `ticket.md` follow from it; the third bullet is now headed as the driver's.
- `git grep` for pipes into `grep` with `-q` under `test/` lists sites in eight files. D7 and task 5.4 cover all of them. One match (`check-merge-readiness.test.sh` line 1106) is `|| grep -q` on a file, not a pipe.
- `origin/main` is c880dc0. Against this branch it adds five `test/next-*.test.js` files and no change under `.github`. Those files make their folders with `mkTmpDir`.

### Stated selection criterion
D1: "A list of forbidden words (`continue-on-error`, `|| true`, `set +e`, `if:`, `shell:`, `defaults:`, `exit 0`, a later step) is open ended; an equality is not."
D3: "This covers all current and future files without editing them."
D4: "Rejected: comparing `/tmp` before and after (blames other lanes locally; in CI it makes a check red for any folder an unrelated runner process makes)".
D6: "`outcome` is the step's result before `continue-on-error` applies, so that setting on step 2 does not turn the check green."

### Prior change requests
- skeptic-design-1.md: none (CONFIRM, notes only).
- skeptic-design-2.md #1, first argument: "D7 narrows this to `echo`/`printf`, while task 5.4 says \"Replace the pipes into `grep -q` in the test files\". An implementer can read this two ways." — RESOLVED (D7: "This holds for any writer, not only `echo`/`printf`"; task 5.4: "whatever writes it").
- skeptic-design-2.md #1, second argument: "Say in D7 and task 5.4 what happens to every pipe into `grep -q` under `test/`, whatever writes it: fix these too (capture the output, then a here-string), or list them with the reason they are left." — RESOLVED (D7: a variable becomes a here-string, command output is captured first, negation unchanged, a non-pipe site is listed with its reason).
- skeptic-design-2.md #2, proposal contradiction: "`proposal.md` says both that `test/runner.test.js` states the expected shape of `pr-ci.yml` and, on the next line, that the workflow test lives in `test/pr-ci.test.js`." — RESOLVED (one line now, naming `test/pr-ci.test.js`).
- skeptic-design-2.md #2, Impact list: "Its Impact list omits `.github/workflows/pr-ci.yml` (now changed), `test/pr-ci.test.js` and the D7 files." — RESOLVED (all three are listed).
- skeptic-design-2.md #2, comment: "add to task 5.2 the update of the comment at `.github/workflows/pr-ci.yml` line 22" — RESOLVED (task 5.2).
- skeptic-design-2.md #2, CONTRIBUTING: "`CONTRIBUTING.md` line 37 should say that the required checks also run the workflow test." — RESOLVED (task 5.2 and Impact).

### Criterion drift
Unchanged for D1, D3, D4 and D6. D7 is as before in aim and now applies to every writer, which is a refinement.

### Verdict: CONFIRM

No placeholder, contradiction, uncovered acceptance line or blocking ambiguity found. D6 was checked again against its three steps: a failed or skipped step 2 and a failed part are each red.

### Non-blocking notes
1. D1 says the expected text runs "from `permissions`/`on` through the last job". The code on the branch compares the whole file from `name:`. Keep the whole file when moving it to `test/pr-ci.test.js`, or a key added above `on:` would pass unseen.
2. The `strace` measurement (task 3.5) and task 4.1 predate the merge of task 5.1. With task 5.5, check again that the full run leaves no new folder in the temp folder.
3. D7 changes many lines in `squash-branch.test.sh`. Compare the assertion counts of each touched file before and after.
