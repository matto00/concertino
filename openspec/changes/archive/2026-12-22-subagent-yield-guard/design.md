## Context

See `spike-findings.md`. Existing precedent for rendering a hook into `.claude/settings.json`:
`lib/cli/agent-guard.js` (pure merge, removes only what it added) and `lib/cli/claude-settings.js`
(one planner shared by `sync` and `diff`).

## Goals / Non-Goals

**Goals:** prevent an orchestrator sub-agent from ending its turn while an agent it launched or
resumed in the background is running; never block on someone else's agent; fail open; off by default.

**Non-Goals:** other roles; the root session (it is woken by notifications); background shell
commands (CON-184); Codex and OpenCode; replacing `watchdog.sh` (a hung child, a crash or a dead
session are still the watchdog's job).

## Decisions

1. **One script, two hook events.** `scripts/concertino/yield-guard.cjs`, dependency-free `.cjs`,
   reads the payload on stdin and switches on `hook_event_name`.
   - `PostToolUse`, matcher `Agent|SendMessage`: when `agent_id` is present and `agent_type` is the
     orchestrator, record the child id from `tool_response` (`isAsync === true` -> `agentId`;
     `resumedAgentId`). Nothing else is recorded.
   - `SubagentStop`: when `agent_type` is the orchestrator, block if any recorded id of **this**
     `agent_id` appears in `background_tasks` with `status: "running"`.
   - Orchestrator means `agent_type` is `concertino-orchestrator`, optionally namespaced
     (`<plugin>:concertino-orchestrator`).
2. **State file** `$CLAUDE_PROJECT_DIR/.concertino/yield-guard/<session_id>--<agent_id>.jsonl`,
   append-only, ids restricted to `[A-Za-z0-9_-]` (anything else: do nothing). Append avoids a
   read-modify-write race between parallel tool calls. Removed when a stop is allowed with no
   recorded child running.
   *Alternative rejected:* parsing `agent_transcript_path` (no state, one hook) depends on an
   undocumented file format.
3. **The block reason carries the wait instruction:** name the running ids, say that ending the turn
   loses their result, and tell the agent to run `sleep 540` in the foreground (Bash `timeout`
   600000) before it tries to finish. The tool call is what keeps the harness's 8-block cap from
   being reached (spike runs d, g), and the child's notification is delivered after it.
4. **Bounded, per child.** Every launch **and every resume** appends a record with its time. A
   running child of this orchestrator is *blocking* while `now - its latest record <=
   maxWaitMinutes` (`--max-wait-minutes=N` from config). The stop is blocked while at least one
   child is blocking, and allowed when none is. So a resume starts a fresh clock for that child,
   even long after an earlier one, and one old child never shortens or extends another's limit. No
   time threshold is used to decide that a child is "stuck" before that.
5. **Fail open.** Unreadable input, missing `background_tasks` (older Claude Code), any thrown
   error: exit 0 with a one-line note on stderr. A guard defect must not wedge a run.
6. **Exit protocol.** Block by printing `{"decision":"block","reason":...}` and exiting 0.
7. **Rendering.** `lib/cli/yield-guard.js` holds config defaults, the object merge (add, update in
   place, remove only our handlers, keep every other hook) and the doctor check;
   `planClaudeSettings` calls it. Disabled and never enabled: the file is untouched, byte for byte.
8. **Decision log.** Each block and each give-up is appended to
   `.concertino/yield-guard/decisions.log` (time, agent id, child ids), so a person can see it acted.
   The script writes a `.gitignore` containing `*` into `.concertino/yield-guard/`, because a project
   that tracks rendered output may not ignore all of `.concertino/`.
9. **The script always ships; only the wiring is opt-in.** `copyAssets` copies all of
   `core/scripts/` into every project, so `yield-guard.cjs` arrives (inert) without opting in, like
   `report-cost.sh`. *Alternative rejected:* conditional rendering would add a second special case to
   the copy, `diff` and manifest paths for a file nothing runs. This repo's tracked
   `scripts/concertino/yield-guard.cjs` is added with it.
10. **Config contract.** `config/concertino.schema.json` (root is `additionalProperties: false`)
    gains `yieldGuard` (`enabled` boolean, default false; `maxWaitMinutes` integer >= 1, default
    240), and `schemaSectionOrder` in `test/config.test.js` is updated.

## Risks / Trade-offs

- [The orchestrator ignores the reason and ends again with no tool call] -> the harness overrides
  after 8 blocks; same outcome as today.
- [Permission rules refuse `sleep`] -> not tested. It fails open after 8 blocks if a refused call does
  not reset the harness's count; if it does, the blocks can go on until `maxWaitMinutes`.
- [The child's notification waits for the `sleep` to return] -> a blocked stop can add up to about
  nine minutes (observed, `demonstration.md`).
- [Child finishes between the orchestrator's last tool call and the stop] -> it is no longer
  `running`, the stop is allowed; the harness's own queued-notification delivery applies. Not
  reproduced in the spike; documented as a residual window.
- [Hook payload is not a stable contract] -> fail open; the verified version is documented.
- [Waiting turns cost tokens] -> one small turn per ~9 minutes.

## Migration Plan

None. Opt in with `yieldGuard.enabled: true`, then `concertino sync`.

## Open Questions

None.
