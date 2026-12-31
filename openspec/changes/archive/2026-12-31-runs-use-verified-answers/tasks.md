## 1. Code

- [x] 1.1 `emit-event.sh`: refuse `answer_source=owner|human`; poll path writes no source and no second event (`source: "cli"` marker, 30 s fallback); print `ESCALATION <id>` for a stamped `--raise-only`
- [x] 1.2 `lib/ask/record.js`: stamped questions get the one `owner` event (free text on a gate question stays a record); messages
- [x] 1.3 `lib/cli/answer.js` and `lib/ui/store.js`: no `answer_source`, refuse stamped questions, mark `answer.json`
- [x] 1.4 `concertino ask <id> --show`; for a stamped question check only the main checkout's scripts; update `ask` refusal texts and help
- [x] 1.5 `lib/next/answers.js`: stamped questions accept only `owner` and `driver`
- [x] 1.6 `cleanup.sh`: `CONCERTINO_CLEANUP_NO_ASK=1`

## 2. Roles, commands, skill (after CON-328 is merged into the branch)

- [x] 2.1 `core/roles/orchestrator.md`: the form limits, raise, return, the resume table, messages, open-at-switch, follow-up raised before cleanup, the no-state-file rule (premise check, stack); only after CON-330 is merged, else stop and report
- [x] 2.2 `executor.md`, `evaluator.md`, `skeptic.md`, `auditor.md`: drop self-notify, read an answer with `verify`; workflow-state template
- [x] 2.3 `lib/cli/render.js` blocks and `adapters/claude-code/agents.json`: drop `SendMessage` from the four sub-agents only (the orchestrator keeps it) and `ORCHESTRATOR_AGENT_REF`
- [x] 2.4 `adapters/claude-code/command.md`, address-failure command; a returned lane is resumed warm, and dispatched afresh only when that agent is gone (the skill says the same, 2.5); drop the `subagent-escalation-raise` REMOVED entry that CON-330 already removed
- [x] 2.5 `skills/concertino-fleet-driver/SKILL.md`, fleet pane draft text, plugin version

## 3. Docs and tests

- [x] 3.1 `docs/form-answers.md` (flow, stamp, counting the helio escalations), `docs/driver-rulings.md`, scripts README
- [x] 3.2 Tests: each new behaviour, red without it; existing tests updated; all four role/script mixes where code differs
- [x] 3.3 Re-render with `concertino sync` into the worktree; full `npm test`
