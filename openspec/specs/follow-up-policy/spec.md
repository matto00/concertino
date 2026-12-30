# follow-up-policy Specification

## Purpose
Hold the rules for follow-ups in code for projects that opt in, on Linear and GitHub: which labels a follow-up gets, that a parked ticket is never dispatched, and that the owner can list the parked tickets.

## Requirements

### Requirement: The follow-up policy is optional, validated configuration
`ticketProvider.followUpPolicy` SHALL be an optional object with `parkedLabel` (required string), `parkPriorities` (optional, default `["none","low"]`, words from `none`, `low`, `medium`, `high`, `urgent`) and `neverParkLabels` (required array of strings, may be empty). With it set, `followUpLabel` SHALL be required. `concertino validate`, and so `concertino sync`, SHALL fail on a policy that breaks these rules, on an unknown key, when the parked and follow-up labels are the same, and when either of them is a never-park label. The policy SHALL be supported with the providers `linear` and `github` only: with `local` (or its old name `manual`) validate and sync SHALL fail and say that it is not supported yet. Label names SHALL be compared exactly, case included.

#### Scenario: Policy without never-park labels
- **WHEN** `followUpPolicy` is set without `neverParkLabels`
- **THEN** validate and sync exit non-zero naming the key

#### Scenario: Policy with the local provider
- **WHEN** `followUpPolicy` is set and `ticketProvider.kind` is `local` or `manual`
- **THEN** validate and sync exit non-zero, say it is not supported yet, and no policy file or policy text is written

#### Scenario: Policy without a follow-up label
- **WHEN** `followUpPolicy` is set and `followUpLabel` is not
- **THEN** validate exits non-zero

### Requirement: A project without the policy is unchanged
With `followUpPolicy` unset, sync SHALL render role files, commands, settings, hooks, `.concertino.env` and `speeds.json` exactly as before this capability, SHALL NOT write a policy file, and SHALL remove a policy file it wrote earlier. The shared scripts SHALL behave as before.

#### Scenario: Unset
- **WHEN** a project without the policy runs sync
- **THEN** no rendered text mentions the policy and no policy file exists

#### Scenario: Local project without the policy
- **WHEN** a project with the local provider and no policy runs sync, `setup-worktree.sh` and `triage-followup.sh`
- **THEN** they behave as before this capability

#### Scenario: Policy removed from the config
- **WHEN** the policy is deleted from the config and sync runs again
- **THEN** the generated policy file is gone and dispatch is not restricted

### Requirement: Code works out a follow-up's labels
`follow-up-policy.cjs labels` SHALL print the follow-up label, plus the parked label when the priority is a parked priority and none of the ticket's labels is a never-park label, and SHALL print that the ticket has no parent. It SHALL accept the priority words and Linear's numbers (0 none, 1 urgent, 2 high, 3 medium, 4 low) and SHALL refuse a missing or unknown priority. It SHALL refuse a bare `labels=` value that holds a comma, because it cannot tell one name from several, and say to use a JSON array.

#### Scenario: Several labels without JSON
- **WHEN** `labels=Bug,UI` is given
- **THEN** the command exits non-zero, prints no labels and says to use a JSON array

#### Scenario: Low
- **WHEN** the priority is `low` and no never-park label is given
- **THEN** both labels are printed

#### Scenario: No priority
- **WHEN** the priority is `none` and no never-park label is given
- **THEN** both labels are printed

#### Scenario: Medium and above
- **WHEN** the priority is `medium`, `high` or `urgent`
- **THEN** only the follow-up label is printed

#### Scenario: A low bug
- **WHEN** the priority is `low` and a never-park label is given
- **THEN** only the follow-up label is printed

### Requirement: A parked ticket cannot be dispatched
With the policy set, `follow-up-policy.cjs dispatch <ID>` SHALL read the ticket's labels from the tracker itself and exit 0 only when the tracker gave a complete label list for that ticket without the parked label. It SHALL offer no argument, flag or setting of its own that supplies labels or skips the lookup, and SHALL ignore every `GIT_*` variable, `GH_REPO` and `GH_HOST` in the caller's environment. A ticket label that equals the parked label except for case or surrounding white space SHALL be refused with exit 1 as unreadable, saying the spelling differs. `setup-worktree.sh` SHALL run it before it creates a branch, a worktree or an event, and SHALL stop when it does not pass.

#### Scenario: Parked
- **WHEN** setup runs for a ticket that carries the parked label
- **THEN** it exits non-zero saying the ticket is parked and that the owner removes the label, and no branch, worktree or event exists

#### Scenario: Label removed
- **WHEN** the same ticket no longer carries the label and setup runs again
- **THEN** setup succeeds

#### Scenario: Lookup fails
- **WHEN** the tracker cannot be reached, refuses, has no such ticket, answers for another ticket, or gives an unreadable or cut-off label list
- **THEN** setup exits non-zero and says the labels could not be read

#### Scenario: Repository redirected
- **WHEN** the caller sets `GH_REPO`, `GH_HOST` or `GIT_DIR` to another repository and the ticket is parked in this one
- **THEN** dispatch is refused

#### Scenario: Label differs only in case
- **WHEN** a ticket carries `Parked` and the config says `parked`
- **THEN** dispatch exits 1 and says the spelling differs, so it cannot be told whether the ticket is parked

#### Scenario: Label differs only by a space
- **WHEN** a ticket carries the label `parked ` with a space after it and the config says `parked`
- **THEN** dispatch exits 1 and says the spelling differs

#### Scenario: Policy file lost
- **WHEN** the render manifest lists the policy file and it is missing or unreadable
- **THEN** dispatch is refused

#### Scenario: Credentials stay private
- **WHEN** a lookup fails for any reason
- **THEN** the output does not contain the key

### Requirement: Orchestrator and driver check before they dispatch
With the policy set, the rendered orchestrator SHALL run the dispatch check right after it fetches the ticket and before it changes the ticket's state, and SHALL be told to run it before it resumes a run from `workflow-state.md`. The fleet-driver skill SHALL tell the driver to run it before every dispatch, never to dispatch a refused ticket, and to file its own follow-ups as the rendered ticket definition says, which with the policy set gives the worked-out labels, no parent and a read-back.

#### Scenario: Orchestrator meets a parked ticket
- **WHEN** the check refuses
- **THEN** the text tells the orchestrator to stop, leave the ticket untouched and report the refusal

### Requirement: A follow-up filed wrongly is refused or found
With the policy set and Claude Code and Linear configured, the agent guard SHALL refuse a call that creates a follow-up whose policy labels differ from the worked-out ones or that sets a parent, naming the right labels, a policy label that differs only in case or surrounding white space, and an update whose `removeLabels` holds the parked label or a near miss of it. `follow-up-policy.cjs check <ID>` SHALL read a filed ticket back and exit non-zero when its labels break the policy, and on Linear also when it has a parent. On GitHub it reads no parent, and it SHALL take only an issue number (`12` or `#12`) and refuse any other id before it asks `gh`. The rendered filing step SHALL name the way to file in the configured tracker: the Linear tool on Linear, `gh issue create` on GitHub.

#### Scenario: Low follow-up without the parked label
- **WHEN** an agent creates a Linear ticket with the follow-up label, priority Low and no parked label
- **THEN** the call is refused and the text names both labels

#### Scenario: Linear id on a GitHub project
- **WHEN** `check HEL-12` runs on a GitHub project and issue 12 carries the right labels
- **THEN** it is refused and `gh` is not called

#### Scenario: GitHub project files a follow-up
- **WHEN** the orchestrator is rendered for GitHub with the policy
- **THEN** its filing step uses `gh issue create` and names no Linear tool

#### Scenario: Follow-up with a parent
- **WHEN** an agent creates a follow-up with a parent
- **THEN** the call is refused

#### Scenario: Correct follow-up
- **WHEN** the labels match and there is no parent
- **THEN** the call is allowed

#### Scenario: Ordinary ticket
- **WHEN** a created ticket has neither policy label nor an `origin_kind: followup` line
- **THEN** the call is allowed

#### Scenario: Agent removes the parked label
- **WHEN** an update lists the parked label in `removeLabels`
- **THEN** the call is refused

### Requirement: The owner can list parked tickets
`concertino report parked` SHALL list the open tickets that carry the parked label, oldest first, with id, priority (Linear), age, title and link, and SHALL mark tickets that break the policy: a never-park label on both providers, and on Linear a priority that is not parked or a parent. It SHALL also list, with a note that names the label as written, a ticket the tracker returns whose label differs from the parked label only in case or surrounding white space. It SHALL be read only, and a failed or cut-off read SHALL NOT be shown as a complete list.

#### Scenario: Monthly review
- **WHEN** the owner runs the report and the tracker answers
- **THEN** every open parked ticket is listed

#### Scenario: Near miss in the review
- **WHEN** an open Linear ticket carries `Parked` or `parked ` with a space, and the config says `parked`
- **THEN** the report lists it with a note that names that label and says dispatch refuses the ticket

#### Scenario: Tracker fails
- **WHEN** the read fails
- **THEN** the report exits non-zero and does not say there are no parked tickets
