# full-run-limit Specification

## Purpose
A gate marked as a full run waits in `run-gate.sh` for one of a set number of slots shared by the worktrees of a repository on one machine.

## Requirements

### Requirement: Marked gates share a set number of slots

`run-gate.sh` SHALL run the command of a gate marked `fullRun` only while it holds one of `fullRunLimit` slots (default 1) under the main checkout's `.concertino/locks/`. A gate that is not marked, and a reused pass, SHALL not take a slot or wait. Commands started without `run-gate.sh` are not limited.

#### Scenario: Two lanes start at the same moment
- **WHEN** two worktrees start a marked gate at the same moment with a limit of 1
- **THEN** the second command starts only after the first `run-gate.sh` has ended

#### Scenario: A higher limit
- **WHEN** the limit is 2
- **THEN** two marked commands run at once and a third waits

#### Scenario: Unmarked gate
- **WHEN** a slot is taken and an unmarked gate is started
- **THEN** it runs at once

#### Scenario: The setting reaches the script
- **WHEN** a config marks a gate with `fullRun: true` and sets `fullRunLimit`
- **THEN** `sync` writes both into `gates.json`, and validation refuses a `fullRun` that is not true or false and a `fullRunLimit` that is not a whole number of at least 1

### Requirement: A slot is held exactly as long as the script that took it

The slot SHALL be a kernel lock held by the `run-gate.sh` process and not passed to the gate command. No age or process id rule SHALL free it.

#### Scenario: The holder is killed
- **WHEN** the holding `run-gate.sh` is killed with SIGKILL
- **THEN** a waiting run takes the slot

#### Scenario: The gate leaves a process behind
- **WHEN** a marked gate's command ends and leaves a background process running
- **THEN** the slot is free once `run-gate.sh` has exited

### Requirement: A waiting run reports only that it waits

While it waits, `run-gate.sh` SHALL say on stderr that it is waiting, that nothing has run yet, and what holds the slots. It SHALL record no gate result, and a wait SHALL not be bounded by a time limit of its own. When the lock cannot be used it SHALL exit 2 without running the command.

#### Scenario: Code changes during the wait
- **WHEN** a commit lands while a run waits
- **THEN** the `gate.result` names the new commit, the one the command ran on

#### Scenario: The wait is not counted against the role's time bound
- **WHEN** the roles are rendered
- **THEN** the long-command rule in all five says that the 30 minutes start when `run-gate.sh` says `slot taken`, not while it says it is waiting

#### Scenario: Killed while waiting
- **WHEN** a waiting run is told to stop
- **THEN** it ends without running the command and without a `gate.result`

#### Scenario: No lock possible
- **WHEN** the lock file cannot be opened
- **THEN** the exit status is 2, the message says nothing was run, and no `gate.result` is recorded

### Requirement: The rendered gate instructions cover heavy checks

The gate instructions that `sync` renders into the roles SHALL tell the agent to run gates and other heavy checks with `nice -n 19`, and that a waiting call is neither a pass nor a fail.

#### Scenario: Rendered roles
- **WHEN** the roles are rendered for a project with gates
- **THEN** the executor, evaluator and skeptic definitions carry both statements
