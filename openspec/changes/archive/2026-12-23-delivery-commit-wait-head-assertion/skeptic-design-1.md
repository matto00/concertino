## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- `assert-cwd.sh`: `READY ... branch=bug/delivery-commit-wait-asserts-head/CON-225`. HEAD is `c3e896833529181bfd54bcb80e102be16f77e169`; only the change directory is untracked.
- `prior-reports.sh ... skeptic-design`: `READY count=0`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and `workflow-state.md`.
- `core/scripts/squash-branch.sh:703-718`: `reset --soft` to the merge-base, then commit, with HEAD restored on failure. Design decision 5 (judge HEAD only after the status exists) is correct.
- `core/scripts/await-sentinel.sh`: a bounded file wait with exit codes 0, 1 and 2. It can carry decision 1.
- `lib/cli/render.js:354-365` (`longCommandRule`), included in the orchestrator role at `core/roles/orchestrator.md:17`.
- `core/roles/orchestrator.md` Phase 3 (from line 1336) and `specArchive` (`render.js:109-133`): the squash, archive and report commits are the Delivery commits.
- Probe of the decision 3 assumption: `sleep 8; echo $? > <file>` in a call with a 2000 ms timeout was moved to the background, kept running and wrote `0`. The assumption holds in this harness for that command shape. This is not a test of a full Delivery.

### Stated selection criterion
"one mechanical answer to "did this Delivery commit finish and succeed", usable whether or not the harness backgrounded the call." (design.md, Goals). For the launch form, decision 2 adds that a wrapper "would hide the `git commit` behind a script name from the agent guard and permission rules."

### Verdict: REFUTE

The script design (decisions 1, 2, 4, 5 and 6) is sound. The two gaps below are in coverage and in the resulting role text.

### Change Requests

1. **The delivered role doc will contradict itself on re-running a commit.** `longCommandRule` (`lib/cli/render.js:362`), rendered into the orchestrator doc, says: "**Killed, or ended without a result:** check the effect first. Run it again only if the effect is absent, or where your role says a re-run is safe." A commit with no status and an unmoved HEAD is exactly "effect absent", so that bullet permits the re-run that the ticket forbids ("Never re-run or re-invoke the commit as a recovery"). Design decision 7 and the spec add a Delivery prohibition but do not say how it relates to this bullet. Revise design decision 8 and task 2.1 so that one rule clearly wins: either the Delivery subsection states that it overrides the "Run it again" bullet of "Long commands" for Delivery commits (including when the wait reports `FAIL` at the total bound), or the shared block is amended and added to Impact. Have the render test in decision 9 assert that wording in the three renders.

2. **AC1 is covered by no task.** "A run against a repo whose `pre-commit` exceeds the tool timeout completes Delivery without a driver nudge." `tasks.md` has nothing for it, and design Risks only says it stays unverified until a consumer run. The premise check narrows the scope of the work but does not drop this criterion. The Node tests in decision 9 never cross a harness tool timeout, so they cannot test decision 3 ("if the harness backgrounded the call, the whole line keeps running and writes the status"), which the whole launch form depends on. Add a task that exercises it within this run: in a scratch repo with a `pre-commit` that sleeps longer than the per-call timeout (a short explicit timeout such as a few seconds is enough, so no long sleep is needed), follow the new Delivery text literally through the real harness tool (`start`, launch line, `wait` until `READY`), for both a passing and a failing hook, and record the output. Then state in the PR exactly what remains unproven (a full orchestrator Delivery in a consumer repo, and behaviour on codex and opencode). If the owner prefers to defer AC1 altogether, that must be a recorded decision, not a design note.

### Non-blocking notes
- Ticket scope bullet 4 asks for "the bounded wait as the prescribed alternative" for a CI poll too. Decision 8 only says that ending the turn is a stall. Name the CI alternative in the same subsection (re-invoke `check-pr-mergeable.sh` while it returns `PENDING`, `orchestrator.md` step 7).
- Decision 8 is harness-neutral but the `wait` line needs a `<TIMEOUT_SEC>`. Say what the text prescribes (the existing example at `orchestrator.md:103` uses 540).
- Say what `wait` does with a status file that is not a number (only the empty case is specified).
- Phase 3 step 2 surfaces `squash-branch.sh`'s unexpected-file list. When the call was backgrounded, that output is in the harness task output, not in `wait`'s. Say where to read it.
- Task 1.2: the drift test also checks `.instrumentation-manifest.json`; regenerate it through the normal render path if it changes.
