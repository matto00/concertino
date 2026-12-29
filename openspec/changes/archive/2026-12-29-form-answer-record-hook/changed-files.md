# Changed files

- `lib/ask/common.js` — shared by `ask` and the hook: plain-name check, clean child environment, main checkout
- `lib/ask/policy.json` — fixed descriptions of the two gate-passing options
- `lib/ask/register.js` — builds and registers the form input; refuses stale rendered copies (checkout and worktree)
- `lib/ask/record.js` — the hook's logic
- `lib/cli/ask.js` — `concertino ask`
- `lib/cli/ask-doctor.js` — doctor's hook check
- `hooks/ask-record/hook.cjs` — PreToolUse and PostToolUse entry point
- `hooks/hooks.json` — registers it beside the fleet pane module
- `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` — version 0.1.2
- `core/scripts/emit-event.sh` — `log_state` skips form records; `CONCERTINO_NO_PROJECT_ENV=1` skips the project env file
- `core/scripts/lib/gate-verdicts.cjs` — a form record never clears a gate
- `scripts/concertino/emit-event.sh`, `scripts/concertino/lib/gate-verdicts.cjs` — same edits in the rendered copies
- `lib/ui/reducer.js`, `lib/ui/escalations.js`, `lib/ui/screens/fleet/metrics.js` — skip form records
- `lib/cli/doctor.js`, `bin/concertino`, `lib/cli/help.js`, `lib/cli/completion.js` — wiring
- `docs/form-answers.md`, `README.md` — the command, what the record is, how to update the plugin
- `test/ask.test.js`, `test/ask-record.test.js`, `test/ask-record-readers.test.js`, `test/ask-doctor.test.js`,
  `test/support/form-answers.js`, `test/support/claude-config.js` — new tests and fixtures
- `test/agent-guard-render.test.js`, `test/init-gitignore.test.js`, `test/render-markers.test.js`,
  `test/yield-guard-render.test.js`,
  `test/scripts/agent-merge-permission-render.test.sh`,
  `test/scripts/auditor-render.test.sh`,
  `test/scripts/doctor-artifacts.test.sh`,
  `test/scripts/doctor-base-branch.test.sh`,
  `test/scripts/doctor-ollama-models.test.sh`,
  `test/scripts/sync-core-resolution.test.sh`
  — point `CLAUDE_CONFIG_DIR` at a fixture, so `doctor` under test never reads the real one

## Readers of the log checked (task 3.2)

Changed: `gate-verdicts.cjs`, `lib/ui/reducer.js`, `lib/ui/escalations.js`, `fleet/metrics.js`, `emit-event.sh`
(`log_state`).

Unchanged, because they change no state on `escalation.answered`: `lib/ui/screens/drilldown.js` and
`hooks/fleet-pane/render.tsx` (timeline labels), `lib/cli/fleet.js` (timeline fields), `lib/queue/state.js` (goes through
the reducer), `lib/cli/report.js`, `assert-phase.sh` and the raise readers in `emit-event.sh` (read raises only).

## Second pass: written paths (security review) and evaluator notes

- `lib/ask/common.js` — strict ticket, escalation id and tool call id patterns; directory and file checks that refuse links
- `lib/ask/record.js` — writes only for an open escalation in a plain run log; registration checked against it; `project`
  from the log; note files created exclusively and pruned after 7 days
- `lib/ask/register.js` — refuses a linked `asks` folder or registration, and a ticket or id of another shape
- `lib/cli/ask-doctor.js` — fails on `disableAllHooks`; `lib/cli/completion.js` — spacing
- `docs/form-answers.md`, `design.md` decision 3 — what the checks do and do not protect against
- `test/ask-record-paths.test.js` — new

Root cause: `lib/ask/record.js` built its write paths under a model-named folder and followed whatever was there.
Probe: `node --test test/ask-record-paths.test.js` against the first commit: 17 of 17 failed; with `.concertino` linked
outside the project, the record and the event were written in the outside folder, and a FIFO registration hung the hook.

## For CON-339

The role files still describe a recorded `escalation.answered` as the owner's answer. A `form-hook` event is not one;
`docs/form-answers.md` says so, and the role wording is left for CON-339.
