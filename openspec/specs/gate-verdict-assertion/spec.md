# gate-verdict-assertion Specification

## Purpose
Defines which recorded verdicts a run needs before a PR is opened and before it is merged, what counts as a verdict, what a human can clear, and that one shared script decides it at every delivery point.

## Requirements

### Requirement: A run needs three recorded verdicts before a PR and before a merge

`check-gate-verdicts.sh` SHALL pass only when the run's event log, from its last `run.start` on, has as the latest verdict of each gate: a design-gate skeptic `CONFIRM`, an evaluator `PASS` and a final-gate skeptic `CONFIRM`. Otherwise it SHALL exit non-zero and name every gate that is missing or refused, with the reason.

#### Scenario: Only run.start in the log
- **WHEN** the log holds one event, `run.start`
- **THEN** the script exits 1 and names the design, evaluator and final gates

#### Scenario: No design verdict
- **WHEN** the evaluator PASS and the final CONFIRM are recorded and no design-gate verdict is
- **THEN** the script exits 1 and names the design gate

#### Scenario: A design CONFIRM is not a final CONFIRM
- **WHEN** the only skeptic verdict is a design-gate CONFIRM
- **THEN** the script exits 1 and names the final gate

#### Scenario: A later refusal
- **WHEN** a gate's CONFIRM is followed by a REFUTE of the same gate
- **THEN** the script exits 1 and names that gate and the verdict

#### Scenario: Verdicts of an earlier run
- **WHEN** all three verdicts were recorded before the last `run.start`
- **THEN** the script exits 1 and says they were recorded before this run started

### Requirement: A verdict needs a report that exists

A verdict SHALL count only when its `ref` is a non-empty file inside the run's own record. A verdict without one SHALL count as none.

#### Scenario: No ref
- **WHEN** the latest design CONFIRM has no `ref`
- **THEN** the script exits 1 and says the design verdict has no report

#### Scenario: The report is gone or outside the run's record
- **WHEN** the `ref` names a missing file, or a file outside this run's record
- **THEN** the script exits 1 and says so

### Requirement: The evaluator and final verdicts cover the code being shipped

The script SHALL apply the reviewed-source comparison of `verdict-sha-binding` to the evaluator and final-gate verdicts, and SHALL report a moved source as `STALE` with exit 4. No other script SHALL carry a second version of that comparison.

#### Scenario: Squash and archive after the review
- **WHEN** the branch was squashed and the change archived, with no other content change
- **THEN** the script passes

#### Scenario: Code changed after the review
- **WHEN** a file of this branch changed after the evaluator's PASS
- **THEN** the script exits 4 and names the role and the file

### Requirement: An owner can clear a refused gate, not a skipped one

A human's recorded answer `proceed-to-execution` after the latest design-gate verdict SHALL clear the design gate, and `proceed-to-delivery` after the latest final-gate verdict SHALL clear the final gate. When the answer carries an `escalation_id`, the escalation with that id SHALL also have been raised after that verdict; otherwise the answer clears nothing. Each use SHALL be reported as an owner override. An answer SHALL clear nothing when the run has no verdict of that gate. The evaluator gate SHALL have no override.

#### Scenario: Design budget spent, owner proceeds
- **WHEN** the latest design verdict is REFUTE and the human then answered `proceed-to-execution`
- **THEN** the design gate is cleared and the output says it was an owner override

#### Scenario: A verdict after the answer
- **WHEN** the owner answered `proceed-to-execution` and a later design-gate verdict is REFUTE
- **THEN** the design gate is refused again

#### Scenario: The answer came in a multi-part escalation
- **WHEN** the latest final verdict is REFUTE and the human then answered a multi-part escalation whose `sub_answers` holds exactly `proceed-to-delivery`
- **THEN** the final gate is cleared as an owner override, and a sub answer that only contains the token clears nothing

#### Scenario: A run log that cannot be read
- **WHEN** `check-pr-mergeable.sh` meets a log it cannot read that names the branch, or a log line that is valid JSON but not an object
- **THEN** it refuses with a message in the first case and still finds and checks the run in the second, and an unreadable log of another ticket changes nothing

#### Scenario: Override of a gate that never ran
- **WHEN** the human answered `proceed-to-delivery` and the run has no final-gate verdict
- **THEN** the script exits 1 and names the final gate

#### Scenario: A late answer to an escalation about an earlier verdict
- **WHEN** an escalation was raised after a first REFUTE, a second verdict of the same gate is REFUTE, and the owner then answers the first escalation by its id with `proceed-to-delivery`
- **THEN** the final gate stays refused

### Requirement: The same assertion runs at every delivery point

`assert-phase.sh delivery`, `check-pr-mergeable.sh` and `check-merge-readiness.sh` SHALL each call `check-gate-verdicts.sh` and SHALL hold no own copy of its rules. `check-pr-mergeable.sh` SHALL find the run by its branch, SHALL check the gates whenever a run is recorded for that branch, whatever worktree path it was given, and SHALL say on stderr that gate verdicts were not checked only when none is.

#### Scenario: Before the PR
- **WHEN** `assert-phase.sh delivery` runs for a run with no verdicts
- **THEN** it fails and names the missing gates

#### Scenario: Human merge
- **WHEN** `check-pr-mergeable.sh` runs for the branch of a run with no final-gate verdict
- **THEN** it fails and names the final gate

#### Scenario: Base update before the re-review
- **WHEN** `check-pr-mergeable.sh --update-base` runs and a verdict is stale
- **THEN** it prints a note and does not fail for that reason

### Requirement: Reviewers record their verdict, and text alone is no verdict

The skeptic role at both gates and the evaluator role SHALL require the report file, its durable copy and the verdict event carrying its `ref`, and SHALL say that a general harness instruction against report files does not apply. The orchestrator role SHALL treat a returned verdict with no such event as no verdict, SHALL have the gate run again, and SHALL NOT emit the verdict itself.

#### Scenario: A CONFIRM returned as text
- **WHEN** a skeptic returns CONFIRM and the log has no matching verdict with an existing report
- **THEN** the orchestrator role tells the orchestrator to spawn the gate again and not to proceed

### Requirement: A gate can be run again at any point of delivery

The orchestrator role SHALL have the evaluator review every fix made after a final-gate REFUTE before the skeptic runs again, SHALL run the assertion before the squash and the archive, and SHALL say how a gate runs again once the change is archived: in the archived directory, with the new report committed and pushed before the refused call is repeated.

#### Scenario: Rerun after the archive
- **WHEN** a verdict is stale after the archive, the gate runs again on the archived directory and its report is committed there
- **THEN** the repeated `assert-phase.sh delivery` passes

### Requirement: Skipped commit hooks are disclosed, not detected

The documentation SHALL state that git does not record skipped hooks and that no script detects them. The executor role SHALL require a skipped hook to be disclosed with its reason.

#### Scenario: The limit is stated
- **WHEN** a reader looks for a check on `-n` commits in the procedure script documentation
- **THEN** it says that none is possible and what covers the gap

### Requirement: A stack run is judged by its members' gates and its own

For a run whose id is `STACK-<n>` and whose last `run.start` names members, `check-gate-verdicts.sh` SHALL require, in each member's own log, a design-gate `CONFIRM` (or its owner override) and an evaluator `PASS`, and in the stack's log an evaluator `PASS` and a final-gate `CONFIRM`. Each of the stack's two reports SHALL hold a `### Ticket <ID>` line for every member. Any other run SHALL be judged as before.

#### Scenario: All gates present
- **WHEN** every member has its design CONFIRM and evaluator PASS and the stack has its evaluator PASS and final CONFIRM for the commit being shipped
- **THEN** the script passes

#### Scenario: A member without a design verdict
- **WHEN** one member's log has no design-gate verdict
- **THEN** the script exits 1 and names that ticket and the design gate

#### Scenario: A report that leaves a ticket out
- **WHEN** the stack's final report has no `### Ticket <ID>` line for one member
- **THEN** the script exits 1 and names that ticket

#### Scenario: Code changed after the stack's review
- **WHEN** a file of any member differs between the reviewed and the shipped commit
- **THEN** the script exits 4 and names the role and the file

#### Scenario: A merge commit in a stack
- **WHEN** the reviewed or the shipped range of a stack run holds a commit with more than one parent
- **THEN** the script exits 1 and names the commit

#### Scenario: A file name that git quotes
- **WHEN** a reviewed file whose name holds a non-ASCII or special character (`é`, a double quote, a newline, a leading `:`) changes, in a stack run or a ticket run
- **THEN** the script exits 4

#### Scenario: A ticket run that claims members
- **WHEN** the last `run.start` of an ordinary ticket id has a `stack` field
- **THEN** its own design, evaluator and final gates are required as before
