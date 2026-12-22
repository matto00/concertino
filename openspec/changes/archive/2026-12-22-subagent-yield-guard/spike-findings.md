# CON-146 spike findings (2026-12-22, Claude Code 2.1.355, headless `claude -p`)

Method: a throwaway project outside every repository, with its own `.claude/settings.json` and
fixture agents, run with `--setting-sources project`. A hook logged every `SubagentStart`,
`SubagentStop`, `Stop`, `PreToolUse` and `PostToolUse` payload. Topology: root session ->
`orch` sub-agent (foreground) -> child sub-agent.

| Run | Setup | Observed |
|-----|-------|----------|
| a | `orch` spawns child with `run_in_background: true`, ends turn; root stays alive 50 s past child completion | `orch` is **not** re-woken (no further event under its id). The child's completion notification is delivered to the **root** session. |
| b | `orch` spawns child without `run_in_background` | The call blocks until the child finishes. No yield is possible on this path. |
| c | as a, with a blocking `SubagentStop` hook | The hook fires for `orch`, `decision: block` keeps it running, and the child's `<task-notification>` is queued **into `orch`**, which finishes normally. |
| d | hook blocks unconditionally, agent makes no tool call | After 8 consecutive blocks the harness overrides and lets the agent stop (9 `SubagentStop` events). |
| g | hook blocks 13 times, agent runs a tool between blocks | All 13 blocks honoured: a tool call resets the consecutive-block count. |
| e | `orch` resumes a finished child with `SendMessage`, ends turn; guard on | `SendMessage` returns at once (the resume is always in the background). Guard blocked, child result reached `orch`, `orch` finished. |
| f | as e, no guard | `orch` is not re-woken; the result goes to the root. |

Hook facts used by the design:

- `SubagentStop` input has `agent_id`, `agent_type`, `session_id`, `stop_hook_active`,
  `background_tasks` (`[{id,type,status,agent_type,...}]`) and `agent_transcript_path`.
- `background_tasks` is **session-wide**, not per agent: a child's own `SubagentStop` lists itself,
  and sibling lanes' agents would appear too. Ownership therefore has to be recorded separately.
- `PostToolUse` carries the calling agent's `agent_id`. An asynchronous `Agent` call answers
  `tool_response.isAsync: true` with `agentId`; a `SendMessage` that resumed an agent answers
  `tool_response.resumedAgentId`. A blocking `Agent` call answers `status: completed` and no `isAsync`.

- Observed in real payloads: `PostToolUse` from inside a sub-agent carries `agent_type` as well as
  `agent_id`, and `background_tasks[].id` is the same string as `agentId` / `resumedAgentId`.

Verdict: both conditions hold. Build the guard.

Limits of this evidence: headless mode only (no interactive session was tested); one Claude Code
version; Codex and OpenCode were not tested; background shell commands were not tested.
