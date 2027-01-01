---
description: Drive the {{project}} ticket-delivery workflow end-to-end for a ticket (Concertino orchestrator).
---

Spawn the `concertino-orchestrator` agent to drive the end-to-end ticket-delivery
workflow for the ticket referenced in `$ARGUMENTS`.

## Arguments

`$ARGUMENTS` contains a ticket id (e.g. `{{idExample}}`), optionally followed by
a trailing `--agent-merge` or `--no-agent-merge` flag (e.g.
`{{idExample}} --agent-merge`), independently, optionally followed by a
trailing `fast` or `slow` speed token (e.g. `{{idExample}} fast`) — a
per-run trade of rigour against turnaround (see `core/roles/orchestrator.md`'s
`SPEED` input) — and independently, optionally followed by a trailing `--inline`
flag (e.g. `{{idExample}} --inline`). Extract the ticket id and, if present,
the flag, the speed token, and/or `--inline` — this ships speed-only,
agent-merge-only, or inline-only parsing (not yet combined in one invocation;
each is its own independent trailing token, extracted separately). If neither
agent-merge flag is present, the override is "unset" — the orchestrator falls
back to the project's `agentMerge.enabled` config default. If no speed token
is present, `SPEED` is "unset" — the orchestrator resolves it to `default`.
If `--inline` is absent, inline mode is not active.

## What to do

**If `--inline` is absent (default):**

Make a single `Agent` call with `subagent_type: concertino-orchestrator`. Prompt:

> TICKET_ID=`<extracted-id>`. AGENT_MERGE_OVERRIDE=`<true|false|unset>`.
> SPEED=`<fast|slow|unset>`. Run the full ticket-delivery workflow end-to-end:
> Setup → Planning → Execution/Evaluation loop → Delivery → Post-merge
> cleanup.

**If `--inline` is present:**

Do not make an `Agent` call with `subagent_type: concertino-orchestrator`. Instead,
read `.claude/agents/concertino-orchestrator.md` directly, in this turn, and carry
out the Orchestrator role yourself for TICKET_ID=`<extracted-id>`,
AGENT_MERGE_OVERRIDE=`<true|false|unset>`, SPEED=`<fast|slow|unset>` — driving
Setup → Planning → Execution/Evaluation loop → Delivery → Post-merge cleanup in
your own turn, and spawning the executor/evaluator/skeptic/auditor sub-agents
directly (via `Agent`/`SendMessage`) exactly as `concertino-orchestrator` would.
This is the one-off-ticket path: a session already started fresh for exactly one
ticket gains nothing from a further cold orchestrator subagent hop, so it plays
the role itself instead of relaying to/from one.

**Tool-scope guardrail (inline mode only):** this session's own tool set may be
broader than `concertino-orchestrator`'s. While carrying out the orchestrator role
inline, use **only** that role's allowed tools — `Read`, `Write`, `Edit`, `Bash`,
`Grep`, `Glob`, `Agent`, `SendMessage`, `AskUserQuestion`, `TaskCreate`,
`TaskUpdate`, `TaskGet`, `TaskList`, plus the configured ticket-provider MCP tools
(e.g. `mcp__linear__*` / `mcp__github__*`) — even though broader tools (e.g.
`WebSearch`, `mcp__playwright__*`) remain technically available to you. Do not
reach for a tool outside this list while driving the workflow, regardless of what
else is in your toolbox for this session.

## When the orchestrator returns

**If `--inline` is absent (default):** the result is one line. Read what you need
from the run log, the PR or the ticket, never from the message.

- **`ESCALATION <id>`** — read the question with `concertino ask <id> --show`.
  Record with `concertino rule <id> <option> --reason "$(cat "<why-file>")"` only
  what the policy delegates to you. Otherwise ask the owner: run `concertino ask
  <id> --question "$(cat "<question-file>")" --option "$(cat "<option-file>")"
  ...` (the option file holds `label=option`) and pass the printed
  JSON to `AskUserQuestion` unchanged. Then run `concertino verify <id>`. Resume
  the run only on exit 0 (with an option, for a gate question), 10 or 12. On 12,
  tell the owner the printed reason first: the run raises a new question. On a
  second 12 for the same gate, also run `concertino doctor`. Write each text for
  a `$(cat ...)` above to its own new file in a `mktemp -d` folder with the Write
  tool first: typed into the command, a backtick or `$(...)` in it would run. On
  11 after the owner did answer, do not ask again yet: run `concertino doctor`, tell the
  owner, and ask the same id once it is fixed. A dismissed or timed-out form
  also exits 11, and free text on a gate question exits 0 with no option: ask
  the same id again when the owner is there.
- **`DONE <pr>`** — report it. If the PR waits for the owner's merge, resume the
  run once they confirm it is merged.
- **`BLOCKED <reason>`** — tell the owner and wait for direction.

**Resume** with `RESUME <ticket>` and nothing else: **SendMessage** the same
`concertino-orchestrator` agent. It carries no answer, so anything the run must
know goes into the PR or the ticket first. Only when that agent is
gone, spawn a new one with `TICKET_ID=<id>. RESUME — do not start over`. State
is in `workflow-state.md`, so it resumes rather than restarts.

Do not implement, plan, or evaluate yourself — that is the orchestrator's job. Your
role is the seam between the user and the orchestrator agent.

**If `--inline` is present:** there is no separate subagent to resume — you *are*
the orchestrator for this run. Ask each question yourself as the role describes
(`concertino ask` and `AskUserQuestion`, then `concertino verify`), surface any
`BLOCKER` or wait for a "merged" confirmation directly to the human, and continue
the workflow in your own turn.
