# cli-harness-flag Specification

## Purpose
Defines the `--harness` flag that `sync`, `diff` and `eject` still accept, with
`claude-code` as its only value, and `eject`'s `--role` validation.

## Requirements
### Requirement: `--harness` accepts claude-code only
`sync`, `diff`, and `eject` SHALL accept `--harness=claude-code` and behave as
they do without it. Any other entry SHALL produce a single error naming every
invalid entry, and a non-zero exit, without any of the command's normal side
effects (writing files, printing a diff, or printing rendered agent output).

#### Scenario: sync rejects an unrecognized harness name
- **WHEN** a user runs `concertino sync --harness=claude-code,bogus`
- **THEN** the command prints an error naming `bogus` as invalid and
  `claude-code` as the valid value, exits non-zero, and writes no files

#### Scenario: eject rejects an unrecognized harness name
- **WHEN** a user runs `concertino eject --role=executor --harness=bogus`
- **THEN** the command prints an error naming `bogus` as invalid, exits
  non-zero, and prints no rendered output to stdout

#### Scenario: bare eject with no --harness is unaffected
- **WHEN** a user runs `concertino eject --role=executor`
- **THEN** stdout is exactly the rendered `executor` agent file, identical to
  the output with `--harness=claude-code`

### Requirement: eject validates --role
`eject` SHALL validate `--role` against the fixed 5-role set
(`orchestrator`, `executor`, `evaluator`, `skeptic`, `auditor`) and SHALL exit
non-zero with a single "unknown role" error, printing no rendered output, for
any other value.

#### Scenario: an unknown role
- **WHEN** a user runs `concertino eject --role=bogus`
- **THEN** the command prints exactly one "unknown role" error, prints no
  rendered output, and exits non-zero
