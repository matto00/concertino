# Yield guard

A sub-agent orchestrator that ends its turn while an agent it started is still running is not woken again. The child's result is delivered to the root session, and the run stalls until a person notices. The yield guard is a Claude Code hook that stops the orchestrator from ending its turn in that state.

It is off by default.

## Enabling it

In `concertino.config.json`:

```json
"yieldGuard": { "enabled": true }
```

Then run `concertino sync`. `concertino doctor` warns when the guard is enabled but not wired.

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `enabled` | boolean | `false` | Wires the two hooks into `.claude/settings.json`. |
| `maxWaitMinutes` | integer, 1 or more | `240` | How long the guard keeps blocking for one child, counted from that child's latest launch or resume. |

Setting `enabled` to `false` and syncing removes the two entries and leaves every other hook. The script, `scripts/concertino/yield-guard.cjs`, is copied into every project with the other scripts whether or not the guard is enabled. Nothing runs it until it is wired.

## What it does

- After an `Agent` or `SendMessage` call made by an orchestrator sub-agent (`concertino-orchestrator`, also with a plugin prefix), it records the id of the agent that call started or resumed in the background.
- When that orchestrator tries to end its turn, it blocks the stop if one of the recorded agents is still listed as running. The reason names the agent and tells the orchestrator to run `sleep 540` in the foreground (Bash timeout `600000`) before it tries again. The child's notification reaches the orchestrator after that tool call.

It never blocks on an agent another agent started, on any other role, or on the root session (which is woken by notifications anyway).

State is kept in `.concertino/yield-guard/`, one file per session and orchestrator, plus `decisions.log`, which has a line for each block and each time the guard gave up. The directory holds its own `.gitignore`.

## Limits

- **Claude Code only.** Codex and OpenCode get nothing.
- **It fails open.** Unreadable input, a payload without `background_tasks` (an older Claude Code), or any error lets the stop go through, with a note on stderr.
- **The harness has the last word.** After 8 blocks in a row with no tool call in between, Claude Code lets the agent stop. An orchestrator that ignores the reason ends as it would without the guard.
- **`sleep` has to be allowed.** If the project's permission rules refuse `sleep 540`, this was not tested: the orchestrator may end as it would without the guard, or, if a refused call also restarts the harness's count, keep trying until `maxWaitMinutes`.
- **Bounded.** After `maxWaitMinutes` with no new launch or resume, the orchestrator may end its turn.
- **A child that finishes between the orchestrator's last tool call and its stop** is no longer running, so the stop is allowed. Delivery of the queued result is then up to the harness. This window was not reproduced.
- **Not covered:** other roles, background shell commands, a hung child, a crash or a dead session. `watchdog.sh` is still the tool for the last three.
- **Delay.** The child's notification is delivered only after the wait command returns. Once the guard has blocked, a child that finishes early is still picked up only when the `sleep 540` ends, so each blocked stop can add up to nine minutes.
- **Cost:** about one small turn for every nine minutes of waiting.
- The hook payload is not a documented stable contract. It was observed on Claude Code 2.1.355, in headless `claude -p` runs. No interactive session was tested.

## Evidence

Observed on Claude Code 2.1.355 with fixture agents in a scratch project (CON-146):

- Without a guard, an orchestrator that ended its turn after a background launch, or after a `SendMessage` resume, was not woken again. The result went to the root session.
- A blocking `SubagentStop` hook kept it running, and the child's notification was delivered to it.
- With no tool call between them, the harness overrode the block after 8 in a row. With a tool call between each, all 13 blocks tried were honoured.
- `background_tasks` in the `SubagentStop` payload lists the whole session's tasks, which is why the guard records what each orchestrator started.

The findings and the demonstration of the shipped guard are in the change folder `subagent-yield-guard` under `openspec/changes/` (archived under `openspec/changes/archive/` once delivered), in `spike-findings.md` and `demonstration.md`.
