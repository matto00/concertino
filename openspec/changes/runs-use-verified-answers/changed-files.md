# Changed files (tasks.md section 1, and its tests)

- `core/scripts/emit-event.sh` — refuses `answer_source=owner|human`; prints `ESCALATION <id>` for a form raise; the poll writes no source and no second event, and waits up to 30 s for `concertino answer`'s own event
- `core/scripts/cleanup.sh` — `CONCERTINO_CLEANUP_NO_ASK=1` asks nothing
- `scripts/concertino/emit-event.sh` — rendered copy
- `scripts/concertino/cleanup.sh` — rendered copy
- `lib/ask/record.js` — the one `owner` event for a form question, and the hook's messages
- `lib/ask/register.js` — `show`; a form question checks the main checkout's scripts only; refusal texts
- `lib/cli/ask.js` — `--show`
- `lib/cli/answer.js` — no `answer_source`; refuses form questions; marks its answer file
- `lib/cli/help.js` — `ask` and `answer` help
- `lib/cli/completion.js` — `--show`
- `lib/ui/store.js` — `source: "cli"` and `channel` in the command's answer file
- `lib/ui/escalations.js` — a raise knows it was raised for the form; the open list names `concertino ask` for it
- `lib/next/answers.js` — a form question accepts `owner` and `driver` only
- `core/scripts/lib/answer-verify.cjs` — `FORM_SOURCES`, the one list of sources that close a form question
- `scripts/concertino/lib/answer-verify.cjs` — rendered copy
- `lib/ui/reducer.js` — a stray answer or timeout leaves a form question on screen
- `lib/ui/screens/fleet/metrics.js` — a stray answer resolves no form question in the history
- `lib/ask/rule.js` — a logged answer still counts against the extra round when it leaves a form question open
- `test/verified-flow.test.js` — new tests
- `test/verified-flow-strays.test.js` — control characters in the writer's arguments, and stray events
- `test/support/form-answers.js` — `form` option on the raise fixture
- `test/answer.test.js` — new answer file shape, no `answer_source`
- `test/answer-targets.test.js` — same
- `test/answer-gates.test.js` — hand-writes the lines the event writer now refuses
- `test/answer-verify.test.js` — same
- `test/rule.test.js` — same
- `test/scripts/escalation-loop.test.sh` — a dashboard answer has no `answer_source`
- `test/scripts/cleanup.test.sh` — the no-ask switch

Sections 2 and 3:

- `core/roles/orchestrator.md` — one section for the verified-answer flow; cleanup asks nothing; leftover question before cleanup
- `core/roles/executor.md`, `core/roles/evaluator.md`, `core/roles/skeptic.md`, `core/roles/auditor.md` — no self-notify; read a settled question with `verify`
- `core/workflow-state.template.md` — `PENDING_ESCALATION` shape
- `lib/cli/render.js` — `settledEscalation` block; `harnessResume` without the sub-agent `SendMessage`
- `adapters/claude-code/agents.json` — sub-agents lose `SendMessage`
- `adapters/claude-code/command.md`, `adapters/claude-code/address-failure-command.md` — pointer lines and the form
- `skills/concertino-fleet-driver/SKILL.md` — the new way only
- `hooks/fleet-pane/lanes.ts`, `hooks/fleet-pane/register.tsx`, `hooks/fleet-pane/lanes.test.ts` — draft text
- `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` — plugin 0.1.5
- `core/scripts/README.md`, `scripts/concertino/README.md` — the form raise
- `docs/form-answers.md`, `docs/driver-rulings.md` — the flow, the stamp, how the ten escalations are counted
- `test/verified-flow-roles.test.js` — rendered roles, commands and skill
- `test/answer-targets.test.js` — the command no longer records answers
- `test/verified-flow-strays.test.js` — the refusal reached after the CON-328 merge

Full `npm test` at c88248ce: 221 of 221 files passed (tasks.md 3.3).
