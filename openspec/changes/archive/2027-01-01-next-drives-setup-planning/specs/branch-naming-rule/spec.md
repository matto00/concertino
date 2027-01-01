## MODIFIED Requirements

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
