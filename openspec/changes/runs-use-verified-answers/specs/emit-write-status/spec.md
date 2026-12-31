## MODIFIED Requirements

### Requirement: Escalation modes keep their stdout and fail their early checks non-zero
`--raise-only`, `--await` and `--wait-only` SHALL keep their stdout contract: empty for `--raise-only`, except that a raise carrying `answer_via=form` prints `ESCALATION <id>`, and the answer for `--await`/`--wait-only`. Once a question has been raised, they SHALL keep their exit codes. When the ticket id is missing or malformed, the main checkout cannot be resolved, or the run folder cannot be created, they SHALL exit non-zero with a reason on stderr instead of exiting 0.

#### Scenario: --await with a malformed ticket
- **WHEN** `emit-event.sh escalation --await ticket=CON-X question=q options=a,b` is run
- **THEN** it exits non-zero at once, prints nothing on stdout, and writes nothing

#### Scenario: --raise-only still prints nothing
- **WHEN** a valid `--raise-only` raise without `answer_via=form` is written
- **THEN** stdout is empty and the exit status is 0, as before this change
