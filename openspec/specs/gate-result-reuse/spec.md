# gate-result-reuse Specification

## Purpose
A verification gate runs once per version of the code in a delivery run: later roles may rely on the script's own record of a pass, under conditions the script checks, and cold reviewers spot-check it.

## Requirements

### Requirement: A gate result is identified by the code it ran on

Each gate run SHALL be recorded with a key derived from the committed files outside the ignored folders, the gate id, the command, the working folder and the settings that select what runs, together with the command, the exit code, the log location and the log's hash. A run started on uncommitted or untracked changes SHALL have no key, and neither SHALL a pass during which the code changed. A failure SHALL keep the key of the code it started on.

#### Scenario: Report commit

- **WHEN** a commit changes only files in an ignored folder
- **THEN** the key is unchanged

#### Scenario: Uncommitted change

- **WHEN** a tracked file is modified or an untracked file is present outside the ignored folders
- **THEN** the result is recorded without a key and nothing is reused

#### Scenario: Shard variable

- **WHEN** a gate passed with a variable set that selects a shard, and is called again without it
- **THEN** the gate is run

### Requirement: Only a trustworthy pass is reused

`run-gate.sh <TICKET_ID> <gate-id>` SHALL answer from a record only when that gate passed with the same key, in the same worktree, in the current run of the same ticket, within the age limit, its log is present and matches its hash, and no failure is recorded for the same gate and key. A failure of a run that was itself told to stop SHALL be marked as interrupted and SHALL NOT count here. A run that was told to stop and exits 0 SHALL be marked as interrupted, SHALL NOT be reused, and as a spot check SHALL NOT report a pass. Otherwise it SHALL give the reason and run the gate.

#### Scenario: Second call on the same code

- **WHEN** a gate passed and is called again with nothing changed
- **THEN** the command is not run, the script prints `REUSED` with the log's path, exits 0 and records `gate.reused`

#### Scenario: Pass after a failure

- **WHEN** a gate failed and then passed on the same code
- **THEN** the pass is recorded with `after_failure=true` and the next call runs the gate

#### Scenario: Failure that leaves files behind

- **WHEN** a gate fails and leaves untracked files, these are removed, and the gate then passes
- **THEN** the pass is recorded with `after_failure=true` and is not reused

#### Scenario: Altered log

- **WHEN** the stored log no longer matches its hash, is missing, or is a link
- **THEN** the gate is run

#### Scenario: Slow run

- **WHEN** the run was started at speed `slow`
- **THEN** every call runs the gate

### Requirement: Cold reviewers spot-check a gate the script chooses

`run-gate.sh --spot-check <TICKET_ID>` SHALL run one recorded gate again, chosen at random by the script with cheap gates more likely, and the final-gate skeptic and the auditor SHALL call it once per review. A skeptic that ran at least one gate itself and got no reused answer MAY skip it. When there is no reusable pass of the chosen gate on this code, a failure SHALL be reported as such and not as a contradiction.

#### Scenario: Recorded pass is contradicted

- **WHEN** the chosen gate fails on the code its recorded pass ran on
- **THEN** the last output line is `SPOT-CHECK FAIL` and says that it contradicts the recorded pass, and that result is not reused again

#### Scenario: Nothing recorded

- **WHEN** no gate has a recorded pass in the run
- **THEN** nothing is run and the last output line is `SPOT-CHECK NONE`, distinct from a gate that fails with the same exit status

### Requirement: Reuse is configurable

A project SHALL be able to switch reuse off, opt a single gate out, and set the ignored folders, the environment variables in the key and the age limit. Without configuration the ignored folder SHALL be the fixed part of `specProvider.changeDir`.

#### Scenario: Gate opted out

- **WHEN** a gate has `reuse: false`
- **THEN** every call runs it

### Requirement: Each run reports its gate executions

`run-gate.sh --status <TICKET_ID>` SHALL list per gate how often it ran and was reused and the time spent and saved, with a total and the number of runs there would have been without reuse and spot checks, and the orchestrator SHALL put it in the pull request.

#### Scenario: One run and two reuses

- **WHEN** a gate ran once and was reused twice
- **THEN** the report shows 1 run, 2 reuses, twice the recorded duration as saved, and 3 runs without reuse
