## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `assert-cwd.sh`: `READY ... branch=bug/delivery-commit-wait-asserts-head/CON-225`. HEAD is `c3e896833529181bfd54bcb80e102be16f77e169`; `git status --short` shows only the untracked change directory.
- `prior-reports.sh ... skeptic-design`: `READY count=1` (`skeptic-design-1.md`), read in full.
- Re-read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and `workflow-state.md`.
- `core/scripts/await-sentinel.sh`: exit 0 present, 1 timeout, 2 usage, hard cap 1800 s. Design decisions 1 and 4 can be built on it.
- `lib/cli/render.js` `longCommandRule`: the "Run it again only if the effect is absent" bullet is still there, so the override in decision 8 is needed and is now specified.
- `core/roles/orchestrator.md` Phase 3 (from line 1336): the commits are the squash (step 2), the archive (step 3, `specArchive`) and the report commits after a re-run gate (step 0a). Task 2.1 names all three.
- `core/scripts/squash-branch.sh`: `reset --soft`, commit, restore on failure. Decision 5 holds.
- `package.json` `test` script runs `node --test test/*.test.js`, so the new test file is picked up without editing it.
- I ran no test suite. This gate judges the plan only.

### Stated selection criterion
"one mechanical answer to "did this Delivery commit finish and succeed", usable whether or not the harness backgrounded the call." (design.md, Goals). For the launch form, decision 2 says a wrapper "would hide the `git commit` behind a script name from the agent guard and permission rules."

### Prior change requests
- skeptic-design-1.md #1 (contradiction): "**The delivered role doc will contradict itself on re-running a commit.** `longCommandRule` (`lib/cli/render.js:362`), rendered into the orchestrator doc, says: \"**Killed, or ended without a result:** check the effect first. Run it again only if the effect is absent, or where your role says a re-run is safe.\" A commit with no status and an unmoved HEAD is exactly \"effect absent\", so that bullet permits the re-run that the ticket forbids (\"Never re-run or re-invoke the commit as a recovery\"). Design decision 7 and the spec add a Delivery prohibition but do not say how it relates to this bullet." — RESOLVED (decision 8 "Precedence": the Delivery subsection overrides that bullet for Delivery commits).
- skeptic-design-1.md #1 (required revision): "Revise design decision 8 and task 2.1 so that one rule clearly wins: either the Delivery subsection states that it overrides the \"Run it again\" bullet of \"Long commands\" for Delivery commits (including when the wait reports `FAIL` at the total bound), or the shared block is amended and added to Impact." — RESOLVED (first option taken: decision 8 covers the `FAIL`-at-total-bound case, task 2.1 includes the sentence, the spec requirement states the override).
- skeptic-design-1.md #1 (test): "Have the render test in decision 9 assert that wording in the three renders." — RESOLVED (decision 8: "The render test asserts this override sentence in all three renders"; decision 9 and task 3.1 carry the render test).
- skeptic-design-1.md #2 (coverage): "**AC1 is covered by no task.** \"A run against a repo whose `pre-commit` exceeds the tool timeout completes Delivery without a driver nudge.\" `tasks.md` has nothing for it, and design Risks only says it stays unverified until a consumer run. The premise check narrows the scope of the work but does not drop this criterion. The Node tests in decision 9 never cross a harness tool timeout, so they cannot test decision 3 (\"if the harness backgrounded the call, the whole line keeps running and writes the status\"), which the whole launch form depends on." — RESOLVED (task 3.3).
- skeptic-design-1.md #2 (required exercise): "Add a task that exercises it within this run: in a scratch repo with a `pre-commit` that sleeps longer than the per-call timeout (a short explicit timeout such as a few seconds is enough, so no long sleep is needed), follow the new Delivery text literally through the real harness tool (`start`, launch line, `wait` until `READY`), for both a passing and a failing hook, and record the output." — RESOLVED (task 3.3 says this, recording into `ac1-demonstration.md`).
- skeptic-design-1.md #2 (limits): "Then state in the PR exactly what remains unproven (a full orchestrator Delivery in a consumer repo, and behaviour on codex and opencode)." — RESOLVED (task 3.3 records those limits; design Risks says to say so in the PR and report AC1 as unverified until a consumer run).
- skeptic-design-1.md #2 (deferral): "If the owner prefers to defer AC1 altogether, that must be a recorded decision, not a design note." — RESOLVED (no longer applies: AC1 is not deferred, it has an in-run exercise).

### Criterion drift
Unchanged. The Goals sentence and the guard/permission reason for the launch form match what round 1 recorded. Decision 2 adds a second reason (the log gives the output one place), which does not replace either.

### Verdict: CONFIRM

The design is specific enough to implement, the tasks cover the three acceptance criteria and the Delivery-instruction scope item, and both round-1 requests are resolved.

### Non-blocking notes
- Task 3.3 proves something only if the call really was backgrounded. `ac1-demonstration.md` should paste the harness's backgrounding message (and the completion notification). If the call was killed, or finished inline, say that and do not count it as the AC1 exercise. An executor running as a sub-agent may not get the same backgrounding behaviour as the orchestrator, so record which context ran it.
- Task 1.2: the drift gate also checks the render manifest (CON-210). Regenerate it through the normal render path, not by hand.
- Decision 4: an empty status file that is still empty after the total bound should count as "no status" (`FAIL`), not `PENDING` for ever.
- PR text: AC1 is partly demonstrated (the wait mechanics), not met end to end. Keep that wording.
