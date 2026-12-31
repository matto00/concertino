# shell-text-matching Specification

## Purpose
Shipped shell scripts give the same answer to "is this line in this text" whatever the length of the text.

## Requirements

### Requirement: A match is found however long the text is
A shipped script that searches text for a line or pattern SHALL report a match whenever the text contains one. A failure of the command that produces the text SHALL NOT be read as an ordinary "no match" where it was not before.

#### Scenario: Gate-chain change with a very long file list
- **WHEN** the gate-chain classifier prints more path lines (changed files under `.husky/`, or changed hook-invoked scripts) than a pipe buffer holds
- **THEN** the delivery gate still requires the gate-chain evidence

#### Scenario: Other searches on long text
- **WHEN** the follow-up overlap score, the existing-worktree check or the port-owner lookup searches long text with an early match
- **THEN** the match is found

### Requirement: Shipped shell never pipes into a quiet grep
The test suite SHALL fail when a shipped shell script pipes into `grep -q`, `--quiet` or `--silent`, whether or not that file sets `pipefail` itself.

#### Scenario: A new pipeline is added
- **WHEN** a shipped shell file gains a pipeline into a quiet grep
- **THEN** the test suite fails and names the file and line
