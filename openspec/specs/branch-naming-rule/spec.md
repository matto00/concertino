# branch-naming-rule Specification

## Purpose
A project's own branch naming rule for the orchestrator, and what concertino guarantees for names that follow it.

## Requirements

### Requirement: A project can state its own branch naming rule

The config SHALL accept an optional `project.branchNaming`, a non-blank string or a non-empty array of strings holding at least one non-blank line. When it is set, the rendered orchestrator role SHALL hold that text verbatim in its "Derive a branch name" step and SHALL NOT hold the built-in branch format. `concertino validate` SHALL reject any other value.

#### Scenario: rule set

- **WHEN** a project with `project.branchNaming` set is synced
- **THEN** every line of the rule is in the rendered orchestrator role
- **AND** the built-in format `[feature|task|bug]/[3-5-word-description]/[ticket-id]` is not

#### Scenario: placeholders in the rule

- **WHEN** the rule holds text such as `{{var:project.name}}`, `<base>` or `$&`
- **THEN** that text appears in the rendered role unchanged

#### Scenario: invalid value

- **WHEN** `project.branchNaming` is a number, an empty array, or only blank text
- **THEN** `concertino validate` reports an error for `project.branchNaming`

### Requirement: Without a rule the built-in format is unchanged

When `project.branchNaming` is unset, the rendered orchestrator role SHALL state the built-in format exactly as before the setting existed, and SHALL hold none of the text that comes with a rule.

#### Scenario: no rule

- **WHEN** a project without `project.branchNaming` is synced
- **THEN** the branch step reads `[feature|task|bug]/[3-5-word-description]/[ticket-id]` with its two-line explanation
- **AND** the role holds no `BRANCH_PR_NOTE`

### Requirement: Limits that hold under any project rule

When a rule is set, the rendered step SHALL also tell the orchestrator that: the last part of the name is the run's ticket id; the other parts are built from lowercase letters, digits and `-` (a version may hold single dots) and ticket text is never pasted into a command; the choice follows the files the ticket is expected to change and takes the narrowest option the rule allows; a resumed or held run keeps its branch and no branch is renamed; a change that CI would refuse under the chosen name is raised as a `BLOCKER`; and anything the rule asks to have in the PR is noted as `BRANCH_PR_NOTE` in `workflow-state.md` and put in the PR body.

#### Scenario: limits rendered with the rule

- **WHEN** a project with a rule is synced
- **THEN** the branch step states each of those limits

### Requirement: Worktree setup, squash and cleanup accept deeper branch names

`setup-worktree.sh`, `squash-branch.sh` and `cleanup.sh --phase4` SHALL work for a ticket branch of any depth whose last part is the ticket id, including the forms `feature/<description>/<id>`, `task/<suite>/<description>/<id>`, `docs/<description>/<id>` and `rc/<version>/<id>` with a dotted version. A name git does not accept as a branch, such as one with `..`, SHALL NOT produce a worktree.

#### Scenario: each form from setup to cleanup

- **WHEN** a run is set up on one of those branches, committed to, squashed and, after a squash merge, cleaned up
- **THEN** each step succeeds and the worktree and the branch are gone

#### Scenario: `..` in a version

- **WHEN** `setup-worktree.sh` is given `rc/../<id>`
- **THEN** it exits non-zero and creates no worktree and no branch

### Requirement: The dashboard shows the description as the change name

For a run whose branch has three or more parts, the change name SHALL be the part before the last one. For a branch with two parts it SHALL be the second part.

#### Scenario: four-part branch

- **WHEN** a run's branch is `task/frontend/some-description/HEL-1`
- **THEN** its change name is `some-description`
