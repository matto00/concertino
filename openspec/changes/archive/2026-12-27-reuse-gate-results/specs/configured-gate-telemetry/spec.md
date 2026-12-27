## MODIFIED Requirements

### Requirement: Configured gates record their result

`run-gate.sh <TICKET_ID> <gate-id>` SHALL run the command listed for that id in the synced `gates.json`, unless a stored pass is reused (see `gate-result-reuse`). When it runs the command it SHALL print its captured output when it ends, exit with its status, and emit one `gate.result` with the id as `gate`, the status, `duration_ms`, `exit_code`, the command, the log and its hash, the worktree, the key when there is one, and `first_error` when it fails. When it reuses a stored pass it SHALL emit `gate.reused` and no `gate.result`.

#### Scenario: Passing gate

- **WHEN** the configured command is run and exits 0
- **THEN** the script exits 0 and records `status=pass` with `duration_ms`

#### Scenario: Failing gate

- **WHEN** the configured command exits non-zero
- **THEN** the script exits with the same status and records `status=fail` with a redacted, bounded `first_error`

#### Scenario: Unknown gate id

- **WHEN** the id is not in the list
- **THEN** the script exits non-zero, runs nothing and records nothing

#### Scenario: Command too long for one event

- **WHEN** a gate with a long non-ASCII command fails
- **THEN** the log still holds its gate, status and key

### Requirement: Roles run gates through the script

The rendered executor, evaluator and skeptic roles SHALL tell the agent to run each configured gate through `run-gate.sh`.

#### Scenario: Rendered roles

- **WHEN** `concertino sync` renders a project with configured gates
- **THEN** the executor, evaluator and skeptic definitions of every harness contain one `run-gate.sh` call per gate
