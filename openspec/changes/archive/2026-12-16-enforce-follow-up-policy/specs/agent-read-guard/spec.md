# agent-read-guard

## ADDED Requirements

### Requirement: The guard judges ticket-filing calls only when the follow-up policy is set
When the follow-up policy is set, the provider is Linear and the guard is on, sync SHALL add the Linear save-issue tool names to the guard's Claude Code matcher, and the guard SHALL apply the `follow-up-policy` rules to those calls. When the policy is not set, the matcher and the guard's verdicts SHALL be as before. A filing refusal SHALL name the corrected labels as its route. When the guard's handler sits in a group with a project's own handlers, whose matcher sync does not change, `concertino doctor` SHALL warn if that matcher lacks the save-issue names. If the policy file is wired but cannot be read, such a call SHALL be refused.

#### Scenario: Policy off
- **WHEN** no policy is configured and sync runs
- **THEN** the matcher is `Bash|Monitor|Read|Grep` and a save-issue payload is allowed

#### Scenario: Policy on
- **WHEN** the policy is configured and sync runs twice
- **THEN** the matcher also holds the save-issue names, the guard appears once, and the second run changes nothing

#### Scenario: Handler in a shared group
- **WHEN** the policy is configured and the project's own group holds the guard with matcher `Bash|Edit`
- **THEN** sync keeps that matcher and doctor warns that filing calls are not checked
