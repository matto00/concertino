## Why

`concertino ask`, the form hook, `concertino rule` and `concertino verify` exist, but runs still wait with `--await`/`--wait-only`, record answers with `concertino answer`, and pass the answer on in messages. So an agent still vouches for the owner.

## What Changes

- The orchestrator role raises, returns `ESCALATION <id>` and reads the answer with `concertino verify`. It never polls, waits or records an answer. An `--inline` run asks in its own session.
- A question raised by the new role carries `answer_via=form`. For such a question the form hook writes the one `escalation.answered` event, with `answer_source=owner`. Questions without the stamp behave as before.
- **BREAKING (stamped questions only):** `concertino answer` refuses them.
- `emit-event.sh` refuses `answer_source=owner` or `human` from a caller. No code path writes `human`.
- A pickup of an answer already in the log writes no second event (CON-293, CON-306).
- Messages between driver and orchestrator are one line: `RESUME <ticket>`, `ESCALATION <id>`, `DONE <pr>`, `BLOCKED <reason>`.
- Executor, evaluator, skeptic and auditor lose `SendMessage` and the self-notify (CON-139).
- `concertino ask <id> --show` prints an open question from the log.
- `/concertino-deliver`, the fleet-driver skill and the fleet pane draft text describe the new way.

## Capabilities

### New Capabilities

- `verified-answer-flow`: how a run raises, returns, is resumed and reads answers.

### Modified Capabilities

- `form-answer-record`: the hook closes stamped questions.
- `escalation-resolution-telemetry`: `answer_source` values.
- `escalation-answer-cli`: no `answer_source`, refuses stamped questions.
- `subagent-escalation-raise`: self-notify removed, resume by pointer.
- `escalation-bubble-up`: the bubble and resolution loop are replaced.
- `inline-orchestrator-mode`: inline runs ask by form.

## Impact

`core/roles/*.md`, `core/workflow-state.template.md`, `core/scripts/emit-event.sh`, `core/scripts/cleanup.sh`, `lib/ask/*`, `lib/cli/{answer,ask,render}.js`, `lib/next/answers.js`, `adapters/claude-code/*`, `skills/concertino-fleet-driver`, `hooks/fleet-pane`, docs, plugin version.

The `concertino` command and the plugin (skill, hook, pane) change for every project at merge. Roles and scripts change only with `concertino sync`.

## Non-goals

Deleting `concertino answer`, `--await`, `--wait-only` or the dashboard (CON-345). A second flow for a harness without a form: this change merges after CON-330, which removes Codex, OpenCode and Ollama. Switching helio.
