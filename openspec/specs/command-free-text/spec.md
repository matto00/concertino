# command-free-text Specification

## Purpose
Shipped instructions pass free text to shell commands through files, so the text can never run as a command.

## Requirements

### Requirement: Free text is never typed into a command line
Every shipped instruction that passes text from a reviewer, a ticket, a page, a person or the agent's own wording to a shell command SHALL have that text written to a file with a file-writing tool and passed as `"$(cat "<file>")"`, or through an option that reads the file (`git commit -F`, `gh --body-file`). Values with a fixed shape (ids, SHAs, paths, numbers, enums) and shell variables MAY appear directly.

#### Scenario: A suggestion holding shell syntax reaches triage
- **WHEN** a description and file list holding backticks, `$(...)`, quotes and newlines are passed to `triage-followup.sh` as the orchestrator instructions show
- **THEN** the script receives them unchanged, apart from newlines at the very end, and nothing in them runs

#### Scenario: A description line that looks like the machine line
- **WHEN** a description holds a line starting `TRIAGE_JSON:`
- **THEN** that line stays in the context shown to the owner and the recorded triage JSON is the script's own

### Requirement: A new quoted placeholder fails the tests
The test suite SHALL fail when code in a shipped instruction holds, between double quotes, a placeholder that is not on the list of fixed-shape values.

#### Scenario: A free-text placeholder in double quotes is added
- **WHEN** a role instruction gains a command with `note="<what happened>"`
- **THEN** the test fails and names the file and placeholder
