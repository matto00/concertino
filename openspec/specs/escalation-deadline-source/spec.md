# escalation-deadline-source Specification

## Purpose
Says where `emit-event.sh` reads the project's settings from, including from inside a worktree, whose own copy of `.concertino.env` is never populated.
## Requirements
### Requirement: emit-event.sh sources .concertino.env
`core/scripts/emit-event.sh` SHALL source `.concertino.env` when it can be found. It SHALL check, in order: (1) `.concertino.env` next to the currently executing script file (matching the convention `assert-phase.sh`/`start-servers.sh`/`cleanup.sh`/`resolve-speed.sh`/`setup-worktree.sh` use); (2) if not found there, and `CONCERTINO_NO_PROJECT_ENV` is not `1`, `.concertino.env` at `scripts/concertino/` under the resolved main checkout. Neither check SHALL fail or error when no `.concertino.env` exists. A value sourced from `.concertino.env` SHALL take precedence over an already-exported value of the same name.

#### Scenario: A setting applies when the script runs from inside a worktree
- **WHEN** `emit-event.sh` is invoked from inside a git worktree whose own copy of the script's directory has no `.concertino.env`, and the main checkout's `scripts/concertino/.concertino.env` sets a value
- **THEN** the script sees that value

#### Scenario: No .concertino.env anywhere
- **WHEN** `emit-event.sh` runs in a repository with no `.concertino.env` at either location
- **THEN** it runs with its defaults
