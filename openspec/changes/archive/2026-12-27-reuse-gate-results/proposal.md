## Why

Each delivery runs the same verification gates three or more times on unchanged code: the executor runs them, the evaluator and the skeptic repeat them. The owner wants every suite run once per version of the code (2026-12-27).

## What Changes

- `run-gate.sh` stores a record of every gate run: a key of the code, the command and the settings that select what runs, the exit code, the log file and its hash. It keeps the log in the run's folder in the main checkout.
- The same call answers `REUSED` with the log when the gate already passed on exactly this code in this run, and runs the gate otherwise. `--fresh` forces a run.
- `run-gate.sh --spot-check <TICKET>` picks one recorded gate at random, cheap ones more often, and runs it again.
- `run-gate.sh --status <TICKET>` shows what is reusable now, how often each gate ran and was reused, and the time saved.
- New optional config: `gateReuse` and a per-gate `reuse: false`.
- The executor commits before it runs the gates. The evaluator and the skeptic read the log of a reused result; the skeptic (final gate) and the auditor add the spot check. The verification law says when a stored result counts as evidence.
- `slow` runs never reuse.

## Capabilities

### New Capabilities

- `gate-result-reuse`: when a stored gate result may stand in for a run, how it is checked, and how reuse is reported.

### Modified Capabilities

- `configured-gate-telemetry`: `gate.result` carries the record fields, and the skeptic is given the same gate calls.

## Impact

`core/scripts/run-gate.sh` and a new `core/scripts/lib/gate-records.cjs`, their rendered copies, `lib/cli/render.js`, `config/concertino.schema.json`, `lib/config.js`, role texts (executor, evaluator, skeptic, auditor, orchestrator), `core/laws/verification-before-completion.md`, dashboard label for the new event, docs, tests. No change to permissions, the agent guard, how answers are recorded, or the merge checks. Consuming repos get it at their next `concertino sync`.
