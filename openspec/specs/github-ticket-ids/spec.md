# github-ticket-ids Specification

## Purpose
Says which spellings name a GitHub issue on a GitHub project, and the one spelling its runs are filed under.

## Requirements

### Requirement: One spelling for a GitHub ticket
On a GitHub project every script and command that takes a ticket id SHALL accept `#12` and treat it, `12`, `GH-12` and `gh-12` as the one ticket `GH-12`: one run folder, one queue entry, the same ports. `follow-up-policy.cjs check` SHALL keep taking `#12` or `12` only. `concertino answer` and the dashboard are not covered: they read an id as written (CON-345 removes them).

#### Scenario: Setup with the documented form
- **WHEN** `setup-worktree.sh '#12'` runs on a GitHub project
- **THEN** it succeeds, its ports are those of `GH-12`, and `run.start` is written under `runs/GH-12`

#### Scenario: A worktree without the project's env file
- **WHEN** a GitHub project tracks its rendered scripts, a worktree is made by `git worktree add`, and a script there is given `#12`
- **THEN** it reads and writes `runs/GH-12`

#### Scenario: Later calls use another form
- **WHEN** a run set up as `#12` is then named `GH-12` or `gh-12` to any script or command
- **THEN** each reads and writes `runs/GH-12`

### Requirement: Another tracker's id is not an issue number
On a GitHub project, setup, `follow-up-policy.cjs dispatch`, `follow-up-policy.cjs check` and `concertino ticket check` SHALL refuse an id that is not `#<n>`, `<n>`, `GH-<n>` or `gh-<n>` (`check`: `#<n>` or `<n>`), and SHALL NOT read the number at its end. The `gh-` prefix is read in any case. A `STACK-<n>` id is not a ticket id and setup keeps accepting it. Setup does not itself refuse a stack member; with a follow-up policy its dispatch check does.

#### Scenario: A Linear-shaped id
- **WHEN** `setup-worktree.sh HEL-12` runs on a GitHub project, with or without a follow-up policy
- **THEN** it fails, creates no worktree and asks `gh` nothing about issue 12

### Requirement: Linear and local ids are unchanged
On a Linear or local project every id SHALL be read as before, including `#12`, `12`, `GH-12` and `gh-12`.

#### Scenario: Linear project
- **WHEN** a script is given `gh-12` or `#12` on a Linear or local project
- **THEN** it files and reads it as it did before this change
