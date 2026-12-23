## Context

`lib/cli/render.js` already renders shared, harness-aware text through `{{block:...}}` placeholders (`secretsRule` is one source for all five roles). No role doc states a timeout for delivery commands; only the orchestrator's escalation `--await` paragraph does. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:** every role that runs a hook, test or CI command sees the rule in its own rendered doc, from one source.

**Non-Goals:** no change to `.claude/settings.json` (for example a raised default timeout), permissions or the agent guard. No script prints a timeout hint: the hint would be seen only after the call returns or is already backgrounded, when the rule has to have been applied already. No new enforcement hook. CON-146's sub-agent yield guard is untouched.

## Decisions

1. **One block, `{{block:longCommandRule}}`**, placed as its own section near the secrets rule in orchestrator, executor, evaluator, skeptic and auditor. The ticket names orchestrator and executor "and anywhere" a template tells an agent to run such commands; evaluator, skeptic and auditor all do. Alternative (per-command inline notes) would drift and miss new commands.
2. **Command list in the rule:** `git commit`, `git push` (hooks), `squash-branch.sh`, `check-pr-mergeable.sh`, `merge-pr.sh`, `check-merge-readiness.sh`, `setup-worktree.sh`, `start-servers.sh`, `cleanup.sh`, `test-gate-in-isolation.sh`, the project's gate and test commands, `gh pr checks --watch`, and any other command that may exceed 120s. The executor task verifies each name exists under `core/scripts/`.
3. **Harness wording.** Claude Code: pass `timeout: 600000` on the call (the default is 120000 and 600000 is the foreground maximum). Codex and OpenCode: set the harness's per-call timeout to its longest allowed value; do not name a parameter the harness may not have.
4. **Recovery distinguishes "still running" from "ended without a result".**
   - *Still running (backgrounded or otherwise).* Do not start the command again (a second commit, squash or merge can race the first). Do not end the turn. Stay in-turn with bounded foreground wait calls, each with the long timeout (for example `sleep 540`, or `timeout 540 tail --pid=<PID> -f /dev/null` where the PID is known; never find a process by name pattern). **The completion signal is the harness's own report that the command exited**: on Claude Code, the completion notification with the exit status, which arrives after a tool call; on other harnesses, "until the harness reports that the command has exited". Silent or unchanged output is not completion (a hook running tests can be quiet for minutes). Then read the exit status and check the effect (new commit, pushed ref, PR state). If no exit is reported after 30 minutes in total, report the task id or PID and stop as blocked; do not kill it.
   - *Ended without a result* (the harness killed the call, or reports the command ended with no usable result). Check the effect first. Run it again only if the effect is absent, or where the role doc says a re-run is safe (`merge-pr.sh`, which reads the PR's state first).
8. **The auditor's "tool timeout" text is reconciled** (`core/roles/auditor.md`, the merge-result section and the no-retry guardrail): a `merge-pr.sh` call still running in the background is waited on and never re-run; only a call that was killed or ended without reporting is run again, keeping the existing limit of 3 runs in total.
5. **Commands expected to exceed 600s:** split into chunks, or start deliberately in the background writing its exit status to a sentinel file and wait with `await-sentinel.sh <sentinel> 540` in repeated foreground calls. The sentinel path is fresh for each run, the status is written on failure too (`cmd; echo $? > file`, never `&&`), and the file is read afterwards (`READY` carries no exit status). The rule block stays short: it is standing context in five role docs.
6. **The orchestrator's `await-sentinel.sh ... 900` example** becomes `540` with the call timeout stated, because a 900s foreground call is itself backgrounded.
7. **Test in `test/long-command-timeouts.test.js`** (picked up by the existing `node --test` glob, so `package.json` is not edited, which also avoids a textual conflict with CON-157's parked PR). It runs `concertino sync` into a temporary consumer and asserts on each rendered role doc for Claude Code and the harness-neutral wording for the others. Node 16 is the CI floor. The test must not create, read or name env files itself.

## Risks / Trade-offs

- [This is an instruction, not a mechanism; an agent can still omit the timeout] -> recovery rule covers that case; say so plainly in the PR.
- [AC2 is a live-run behavior no test can assert] -> the executor records a demonstration that a commit with a hook slower than 120s returns in-turn when given `timeout: 600000`; a full slow-hook delivery stays unverified until the next consumer run and is reported as such.
