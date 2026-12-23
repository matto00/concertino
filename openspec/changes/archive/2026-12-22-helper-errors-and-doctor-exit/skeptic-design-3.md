## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, both spec deltas, workflow-state.md, skeptic-design-1.md and skeptic-design-2.md. HEAD 9d48f0b5; `git status` shows only the change dir as untracked. No tests were run (design gate).
- Round-2 CR1 (guard against `_log_has`): addressed. Decision 3 exempts `_log_has` by name, with the reason. I listed the one-line `wc` / `grep -c` functions with `git grep`: all others are in the Decision 2 / Context lists, so the guard can pass on a finished tree.
- Round-2 CR2 (report-cost 6.2): addressed. Decision 2 and the spec delta use an anchor directory and allow missing directories between it and the file. `report-cost.test.sh:164` is under `$REPO`, so it yields 0.
- Round-2 CR3 (`tally`, `valid_lines`): addressed. Both have a form and are exercised by name in Decision 3.
- Anchors against call sites: `merge-pr.test.sh:167` creates `$GHD`; `check-merge-readiness.test.sh` sets `GH_MOCK_DIR` with `mktemp -d`; the `count`, `tally`, `COUNT_KIND` and `event_count` logs are under `$REPO`; `STUB_NODE_LOG` is under `$STUBS`; every `wait_polled` / `poll_count` mark file is under `$REPO`.
- Doctor: `lib/cli/doctor.js:403` exits 1 only on `errs.length`; the help entry is at `lib/cli/help.js:63-68`. The advisory choice is within AC3 (unchanged from round 1).

### Verdict: CONFIRM

### Non-blocking notes
- `markers_balanced` (`openspec-validate-cmd.test.sh:71-76`) is not in the Context list, and Decision 3's one-line guard cannot see it. On a missing file both `grep -c` calls print nothing, so `"" = ""` reads as "balanced". Its current call site is preceded by a non-empty check (`:45`), so it does not pass silently today. The "every assertion and counting helper" scope rule covers it: the executor's task 1.1 enumeration should include it, and the evaluator should check that it did.
- `poll_count` lives in `lib/wait-bounded.sh`, which has no fixture global of its own. Choose the anchor so that an unset `$REPO` (path `/polls`) is an error. Deriving it with `dirname "$1"` would accept `/` and yield 0, against the spec's "directory the test fixture created".
- `wait_polled` (`lib/wait-bounded.sh:124`) does arithmetic on `poll_count`. Decision 2's "no arithmetic on an unchecked count" applies to it as well as to the `log_lines` delta.
- `nothing_left` (`follow-up-policy.test.sh:28-32`) counts git output with `wc`. Its sibling worktree check expects 1, so a broken repo still fails; include it in the enumeration or say why not.
