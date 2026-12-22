## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed at HEAD a262e2e521fbd3ec8b3a466f3531cce9b7a6c241 (planning docs are untracked in the worktree).

### What I verified (with evidence)
- Spawn cwd: `assert-cwd.sh` printed `READY ambient=/home/matt/Development/concertino branch=task/spike-subagent-yield-guard/CON-146`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta, `spike-findings.md`, `workflow-state.md`, `skeptic-design-1.md`.
- Round 1 CR1 (resume after expiry): addressed. Design decision 4 measures the limit per child from the latest launch or resume; the spec has the matching requirement text and a "Resume after an earlier limit expired" scenario; task 1.2 tests it.
- Round 1 CR2 (script ships without opt-in): addressed as option (b) in design decision 9, the spec, the proposal Impact and task 2.4.
- Round 1 CR3 (config contract): addressed in design decision 10 and task 2.1. `test/config.test.js:132` is the `schemaSectionOrder` test it names.
- Round 1 notes (state-dir `.gitignore`, payload facts, resume path in the demonstration, `core/scripts/README.md`): each is now in the design, findings or tasks. `.gitignore:4` here already ignores `.concertino/`.
- Escalation record: `events.jsonl` holds the question and a human answer `proceed-with-restated-scope` (chat).
- Not verified: the spike's hook behaviour (taken from `spike-findings.md`; task 4.1 observes it again), and the current Linear text of the ticket (no Linear tool was available to me). No tests were run; there is no implementation yet.

### Verdict: CONFIRM

The design is specific enough to implement, its tasks cover every acceptance criterion, and the three round-1 revisions are made.

### Non-blocking notes
1. **Tell the owner about the reworded criterion.** `ticket.md`'s opt-in criterion read "renders exactly as before" in round 1 (quoted in `skeptic-design-1.md`, CR2). It now carries the "script file ships, inert" exception, under a heading that says "Restated scope (owner decision)". The escalation question and options I found in `events.jsonl` do not mention that exception, and I found no record of the owner approving it. Say in the PR body that this sentence is the delivery run's reading of the criterion, made after round 1, for the owner to accept or reject. Mark it the same way in `ticket.md`.
2. **A refused `sleep 540` may not simply fail open.** Design "Risks" says it does. That holds if the agent makes no further tool call. If a refused call still resets the 8-block count (not tested), the agent could cycle through block and refusal for up to `maxWaitMinutes`. Only `sleep 25` was tried in round 1. In task 4.1, run the shipped `sleep 540` first; if it is refused, change the wait instruction and do not rely on the fail-open claim.
3. In task 2.4, also assert that a Codex or OpenCode sync with `yieldGuard.enabled: true` wires nothing, since the spec says Claude Code only.
