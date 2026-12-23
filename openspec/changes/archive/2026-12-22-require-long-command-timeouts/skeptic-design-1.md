## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)

- cwd guard: `assert-cwd.sh` printed `READY ambient=/home/matt/Development/concertino branch=task/require-long-command-timeouts/CON-184`. HEAD is `a7be188c08a6a97ff7251879c97ea308e7bcb17f`; the only change is the untracked change directory.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and `workflow-state.md`. No TODO or TBD placeholders. `openspec validate require-long-command-timeouts` prints `Change ... is valid`.
- AC1 is covered by tasks 1.1, 1.2 and 2.1. AC2 is covered only partly (task 2.2), and design.md says so plainly.
- `lib/cli/render.js:346` has `secretsRule` as a single-source block used by all five roles. `lib/cli/emit.js:149-173` renders all five roles for Codex, each through `renderBody`.
- The script names listed in design decision 2 all exist under `core/scripts/`.
- `core/roles/orchestrator.md:97` has the `await-sentinel.sh ... 900` example, as described.
- `core/roles/auditor.md:352-364` and `:473-476` give instructions for a tool timeout (see change request 1).
- `core/scripts/yield-guard.cjs:99-101` already words a foreground wait: `sleep 540`, and "The result reaches you as a notification after a tool call". The guard tracks only Agent and SendMessage children, so it does not conflict with waiting on a Bash command.
- No test suite was run. This is a design gate. Load was 3.2 to 4.4 and available memory 44-45 GB.

### Verdict: REFUTE

### Change Requests

1. **The planned rule contradicts the auditor's existing timeout instructions, and no decision or task reconciles them.**
   - `core/roles/auditor.md:352-364` says that on "A tool timeout while the script runs (your tool killed it, you do not know whether it merged): run the same command again", counted up to 3 runs. `:473-476` repeats it ("the merge script re-run on `PENDING` or a tool timeout").
   - Design decision 4 and the spec's second requirement say a command that outlasts the call is backgrounded, must be waited on in-turn and MUST NOT be started a second time. `merge-pr.sh` is on the rule's command list.
   - The ticket says the Claude Code tool backgrounds the command on timeout; it does not kill it. After this change the rendered auditor doc would say both "run it again" and "never run it again" for the same `merge-pr.sh` timeout. Following the old text starts a second merge run beside a live one.
   - Required: decide how the two cases differ and write it down in design.md, the spec delta and a task. The expected shape is that a command still running in the background is waited on and never re-run; a command that the harness actually killed, or that is confirmed to have ended without a result, has its effect checked first and may then be re-run only where the role doc says a re-run is safe (`merge-pr.sh`). Edit `auditor.md:352-364` and `:476` to match, and have the test or a task check it.
   - The same distinction is needed in the Codex and OpenCode wording. Nothing in the design establishes that those harnesses background a timed-out command, and the rule as planned says nothing about a call that was killed.

2. **Decision 4 does not say how the agent knows a backgrounded command has finished.**
   - "bounded foreground wait calls ... reading the output the harness names until the command has finished; then read its exit result" names no completion signal. The PID branch applies only "where the PID is known", and the harness's backgrounding notice gives a task id and an output file, so the PID is usually unknown.
   - An implementer could read this as "the output stopped growing, so it finished". A hook running jest or sbt can be silent for minutes, and that reading leads to checking the effect too early and then deciding the commit failed.
   - Required: name the signal. On Claude Code it is the harness's completion notification with the exit status, which arrives after a tool call (the wording in `yield-guard.cjs:99-101` already does this). State that silent or unchanged output is not completion. Give the neutral wording its own equivalent ("until the harness reports that the command has exited").

### Non-blocking notes

- Decision 5: `await-sentinel.sh` returns `READY` at once if the sentinel file already exists, and `READY` carries no exit status. The rule text should say to use a fresh path for each run, to write the status on failure as well as success (`cmd; echo $? > file`, not `&&`), and to read the file afterwards.
- `auditor.md:91` and `:316` already say "extended timeout (10 minutes)". The new block is compatible with that; no edit is needed there.
- Keep the block short. It is added to five role docs, and on Codex and local models standing context has a real cost (see the CON-74 comment in `lib/cli/emit.js`).
