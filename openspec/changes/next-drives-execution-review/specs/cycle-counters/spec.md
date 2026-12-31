## REMOVED Requirements

### Requirement: The execution budget is compared only with evaluation cycles
**Reason**: The budget check over `workflow-state.md` is removed; `next` counts from the run's log.
**Migration**: See "The log's refusals are the budget's measure".

## ADDED Requirements

### Requirement: The log's refusals are the budget's measure
The execution budget SHALL be reported as used up only when the evaluator's refusals in the log reach the speed's budget
plus recorded grants.

#### Scenario: Many executor runs, no evaluation cycles
- **WHEN** a run has five executor runs, no evaluator refusal and a budget of three
- **THEN** the budget is not used up

#### Scenario: Budget reached
- **WHEN** the refusals equal the budget plus grants
- **THEN** the next action is `raise`

## MODIFIED Requirements

### Requirement: Executor runs and evaluation cycles are separate counters
Executor invocations and evaluator FAIL verdicts SHALL each be counted from the run's log, and events that carry the
counts SHALL use the separate fields `executor_runs` and `eval_cycles`.

#### Scenario: Executor resumed without an evaluator FAIL
- **WHEN** the executor is resumed because the final gate refuted the work
- **THEN** the executor count increases by one and the evaluator count is unchanged

### Requirement: A resumed old run does not regain budget
Refusals SHALL be counted since the ticket's last delivered run, not since the last run start.

#### Scenario: Failed run re-entered
- **WHEN** a failed run with recorded evaluator FAIL verdicts is re-entered and writes a new run start
- **THEN** those FAIL verdicts still count against the budget
