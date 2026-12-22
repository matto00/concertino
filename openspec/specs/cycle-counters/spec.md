# cycle-counters Specification

## Purpose
Keeps executor invocations and evaluation cycles as separate counters, so the execution budget is compared only with the quantity it bounds.

## Requirements

### Requirement: Executor runs and evaluation cycles are separate counters
The run state SHALL record executor invocations as `EXECUTOR_RUNS` and evaluator FAIL verdicts as `EVAL_CYCLES`, and events that carry them SHALL use the separate fields `executor_runs` and `eval_cycles`.

#### Scenario: Executor resumed without an evaluator FAIL
- **WHEN** the executor is resumed because the final gate refuted the work
- **THEN** `EXECUTOR_RUNS` increases by one and `EVAL_CYCLES` is unchanged

### Requirement: The execution budget is compared only with evaluation cycles
The execution budget SHALL be reported as exhausted only when `EVAL_CYCLES` reaches `EXECUTION_CYCLES`.

#### Scenario: Many executor runs, no evaluation cycles
- **WHEN** a run has `EXECUTOR_RUNS: 5`, `EVAL_CYCLES: 0` and `EXECUTION_CYCLES: 3`
- **THEN** the budget check reports it as not exhausted

#### Scenario: Budget reached
- **WHEN** `EVAL_CYCLES` equals `EXECUTION_CYCLES`
- **THEN** the budget check reports it as exhausted

#### Scenario: Old state file
- **WHEN** a state file has `CYCLE` and no `EVAL_CYCLES`
- **THEN** the budget check reports the usage as unknown, not exhausted

#### Scenario: Usage unknown
- **WHEN** the budget check cannot establish the usage
- **THEN** the executor is not resumed on the strength of that result

### Requirement: A resumed old run does not regain budget
A state file without `EVAL_CYCLES` SHALL be converted from the evaluator FAIL verdicts recorded since the ticket's last delivered run, not from `CYCLE` and not from the last run start.

#### Scenario: Failed run re-entered
- **WHEN** a failed run with recorded evaluator FAIL verdicts is re-entered and writes a new run start
- **THEN** those FAIL verdicts still count against the budget

### Requirement: Old records stay readable
Consumers SHALL keep reading events that carry the old `cycle` field, SHALL NOT present that value as budget usage, and no historical record SHALL be rewritten.

#### Scenario: Old event log on the dashboard
- **WHEN** a run's events carry only `cycle`
- **THEN** the dashboard shows that value as before
