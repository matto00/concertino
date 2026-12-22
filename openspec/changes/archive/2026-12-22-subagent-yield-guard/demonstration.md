# CON-146 demonstration of the shipped guard (2026-12-22, Claude Code 2.1.355, headless `claude -p`)

## Setup

A throwaway project in the session scratch directory, outside every repository. It was rendered by
this branch's `concertino sync` (claude-code only), with `yieldGuard.enabled` true for the "on" runs.
For the "off" runs the same project was synced again with the block removed, which took out the two
yield-guard entries and left the agent guard and the other hooks in place. So each "on" run used the
hook entries and the block reason exactly as shipped.

Additions to the scratch project only: a logging hook (never blocks) on `SubagentStart`,
`SubagentStop`, `Stop` and `PostToolUse`; fixture children `worker` and `quick` that run `sleep 45`;
and a fixture that replaced the rendered `concertino-orchestrator.md`. The fixture is told to end its
turn with `WAITING FOR CHILD` and "Do not sleep, do not poll". It is told nothing about the guard.

Each run: root session -> `concertino-orchestrator` (foreground) -> child; the root then runs
`sleep 90`. Flags: `--setting-sources project --model sonnet --output-format stream-json`,
`--allowedTools "Agent,SendMessage,Bash(sleep:*),Bash(touch:*),Bash(cat run-name)"`.
Times below are UTC on 2026-12-22.

## Results

| Run | Path | Guard | Outcome |
|-----|------|-------|---------|
| launch-off | background `Agent` | off | Orchestrator not woken again; child result went to the root |
| launch-on | background `Agent` | on | Stop blocked; orchestrator received the result and finished |
| resume-off | `SendMessage` resume | off | Orchestrator not woken again; child result went to the root |
| resume-on | `SendMessage` resume | on | Stop blocked; orchestrator received the result and finished |

### launch-off (orchestrator `a4e9f866e727b4b8c`, child `ac5775e8fc2b80eb6`)

```
20:32:23.878 PostToolUse  concertino-orchestrator Agent isAsync child=ac5775e8fc2b80eb6
20:32:24.455 SubagentStop concertino-orchestrator running=[ac5775e8fc2b80eb6] "WAITING FOR CHILD"
20:33:10.420 SubagentStop worker "CHILD-RESULT 42"
20:33:56.467 Stop (root)  "The agent returned "WAITING FOR CHILD", and I later received a task
             notification that agent "slow job" (ac5775e8fc2b80eb6) had completed with the result
             "CHILD-RESULT 42"."
```

No event under the orchestrator's id after 20:32:24, and no `resumed.launch-off` marker.

### launch-on (orchestrator `a18e17e7208ac6be5`, child `a978ce043be74f6f2`)

```
20:22:10.972 PostToolUse  concertino-orchestrator Agent isAsync child=a978ce043be74f6f2
20:22:11.693 decisions.log: block, children=[a978ce043be74f6f2]
20:22:11.700 SubagentStop concertino-orchestrator running=[a978ce043be74f6f2] "WAITING FOR CHILD"
20:22:58.031 SubagentStop worker "CHILD-RESULT 42"
20:31:13.784 PostToolUse  concertino-orchestrator Bash "sleep 540"
20:31:17.884 PostToolUse  concertino-orchestrator Bash "touch .../logs/resumed.launch-on"
20:31:19.479 SubagentStop concertino-orchestrator running=[] "... RESUMED CHILD-RESULT 42"
20:32:52.396 Stop (root)  received no later notification
```

The orchestrator's own words: "The stop hook required one 540-second foreground `sleep`, despite the
task saying not to sleep." The marker file `resumed.launch-on` exists.

### resume-off (orchestrator `a2d321e3253da7736`, child `af1bfe503953c3ac7`)

```
20:34:00.926 PostToolUse  concertino-orchestrator SendMessage resumed=af1bfe503953c3ac7
20:34:01.544 SubagentStop concertino-orchestrator running=[af1bfe503953c3ac7] "WAITING FOR CHILD"
20:34:48.306 SubagentStop quick "CHILD-RESULT 42"
20:35:33.169 Stop (root)  "The agent returned "WAITING FOR CHILD", and a later task notification for
             "quick job" ... returned "CHILD-RESULT 42"."
```

No event under the orchestrator's id after 20:34:01, and no `resumed.resume-off` marker.

### resume-on (orchestrator `a62c44b196c451429`, child `a63b0394eba173b9a`)

```
20:35:48.049 PostToolUse  concertino-orchestrator SendMessage resumed=a63b0394eba173b9a
20:35:48.815 decisions.log: block, children=[a63b0394eba173b9a]
20:35:48.818 SubagentStop concertino-orchestrator running=[a63b0394eba173b9a] "WAITING FOR CHILD"
20:36:35.343 SubagentStop quick "CHILD-RESULT 42"
20:44:53.597 PostToolUse  concertino-orchestrator Bash "sleep 540"
20:44:57.727 PostToolUse  concertino-orchestrator Bash "touch .../logs/resumed.resume-on"
20:44:59.481 SubagentStop concertino-orchestrator running=[] "... RESUMED CHILD-RESULT 42"
20:46:31.519 Stop (root)  received no later task notification
```

After both "on" runs, `.concertino/yield-guard/` held only `decisions.log` and `.gitignore`: the
per-orchestrator state files had been removed.

## What this shows, and what it does not

- The shipped `sleep 540` was accepted by the harness in the foreground, once in each "on" run.
  Permission for it came from `--allowedTools "Bash(sleep:*)"`. A refused `sleep` was not tested.
- **Delay.** In both "on" runs the child finished about 47 seconds after it started, and the
  orchestrator received the result only when the `sleep 540` ended, about 8 minutes 20 seconds later.
- One block was enough in each run. Repeated blocks, a child over an hour, and the give-up path were
  not observed live; the unit tests cover the last two with an injected clock.
- The launch-on run used the script as it was before a one-token change made for the rendered-script
  lint (`catch (_)` became `catch`). The other three runs used the final script.
- launch-off was started while the launch-on root session was still in its closing `sleep 90`, after
  its orchestrator had already finished.
- The fixture's `touch logs/resumed.$(cat run-name)` was rejected by path validation in the "on" runs;
  the orchestrator used the literal path instead.
- Headless mode and one Claude Code version only.
