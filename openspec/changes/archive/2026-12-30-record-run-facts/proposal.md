## Why

A run's log does not say which agents are out, which came back, why the run went back to work, or that a budget was
raised. `concertino next` (CON-331) would have to guess these.

## What Changes

- `agent.spawn`/`agent.resume` state `gate=`; a resume states `agent_id=`; after the PR, a spawn or resume of the
  executor, evaluator or skeptic states `reason=`.
- The existing `SubagentStop` usage hook records `agent.return` (agent, agent id, outcome) for the four role agents.
- A new `budget.grant` event records a granted round.
- A run-facts check, run by `cleanup.sh`, names missing facts. It only reports.
- The orchestrator prompt gains these instructions and loses at least as many words of duplication.

## Capabilities

### New Capabilities
- `run-facts`: the facts a run log records about agents, grants, rework and answers, and the check that names gaps.

### Modified Capabilities

None.

## Impact

`core/scripts/emit-event.sh`, `core/scripts/lib/usage.cjs`, `core/scripts/lib/run-facts.cjs` (new),
`core/scripts/cleanup.sh`, `core/roles/orchestrator.md`, `lib/ui/reducer.js`, `lib/ui/screens/drilldown.js`, docs, tests.
No settings, config, gate or budget change.
