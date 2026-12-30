## Why

When the driver session rules on an escalation itself, the log cannot say so: `concertino answer --channel=self-approved` records `role=orchestrator answer_source=agent-default`, which reads as the orchestrator approving itself, and `--channel=chat` records it as a human's answer. Nothing limits which decisions the driver makes.

## What Changes

- The policy file `lib/ask/policy.json` states who decides each kind of escalation. The default is the owner.
- New command `concertino rule <escalation-id> <option> --reason "..." [--out=DIR]` records `answer_source=driver`. It accepts one extra round per gate per run and follow-up triage, and refuses everything else.
- The run records whether its orchestrator is spawned or is the main session; `rule` is refused unless the run says it was spawned.
- Evaluator budget escalations get fixed options, `extend-evaluator-gate,halt`, so the extra round can be recognised.
- A driver ruling is never an owner answer: gate judging skips it, and waiters do not re-record it as a human's.
- **BREAKING**: `concertino answer --channel=self-approved` is refused and points to `concertino rule`.
- Fleet pane, dashboard history, reviewer roles, auditor role and fleet-driver skill name a driver ruling as such.

## Capabilities

### New Capabilities

- `driver-rulings`: who decides an escalation, the `rule` command, and how a ruling is told apart from an owner answer.

### Modified Capabilities

- `escalation-resolution-telemetry`: the `answer_source` vocabulary gains `driver`, and `concertino answer` no longer records a self-approval.

## Impact

`lib/ask/`, `lib/cli/`, `lib/ui/` (answer file, history, drilldown), `core/scripts/emit-event.sh` and `lib/gate-verdicts.cjs` with their rendered copies, `core/roles/`, `hooks/fleet-pane/` and the plugin version, `skills/concertino-fleet-driver`, docs. Not touched: `stack.sh`, `lib/stack.cjs`, `check-merge-readiness.sh`.
