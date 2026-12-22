## MODIFIED Requirements

### Requirement: The evaluator writes its report to the disk-derived filename
`core/roles/evaluator.md` SHALL, before writing its report, call
`next-report-number.sh <change-dir> evaluation` and write the report to the `path=` it returns,
rather than unconditionally writing to a filename built from a run-local counter. The report's own
header SHALL state the orchestrator-supplied `EVAL_CYCLES` (the evaluation cycles spent in this
run, which the final-cycle behaviour and the `EXECUTION_CYCLES` budget read), alongside the
filename actually used. The verdict returned to the orchestrator (`Report: <path>`) SHALL be this
literal path. If `next-report-number.sh` fails, the evaluator SHALL treat it as an environmental
`BLOCKER` (same treatment as any other environmental script failure in this role) rather than
guessing a fallback filename.

#### Scenario: Single-sub-run numbering is unaffected
- **GIVEN** a change directory with no pre-existing `evaluation-*.md` files
- **WHEN** the evaluator runs for the first time
- **THEN** its report is written to `evaluation-1.md`

#### Scenario: A reopened change's evaluator report does not overwrite the prior sub-run's
- **GIVEN** a change directory already containing `evaluation-1.md` from an earlier, already
  -delivered sub-run
- **WHEN** a new sub-run's evaluator runs with its own `EVAL_CYCLES=0`
- **THEN** its report is written to `evaluation-2.md`, and `evaluation-1.md`'s content is
  unchanged

#### Scenario: A next-report-number.sh failure is a BLOCKER, not a guessed filename
- **WHEN** `next-report-number.sh` fails while the evaluator is about to write its report
- **THEN** the evaluator reports `BLOCKER` with the script's failure reason, and does not write a
  report to a guessed or fallback filename
