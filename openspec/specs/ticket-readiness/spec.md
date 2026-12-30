# ticket-readiness Specification

## Purpose
Says, before a lane starts, whether a ticket can be worked on without asking anyone, from what a script can check against the ticket definition.

## Requirements

### Requirement: One command with three outcomes
`concertino ticket check <ID>` SHALL report one of `ready` (exit 0), `not-ready` (exit 3) or `unread` (exit 2, the ticket could not be checked); a usage error SHALL exit 1. `unread` SHALL NOT be reported as `ready`. With `--json` it SHALL print one object with `ticket`, `result`, `reasons`, `warnings` and `error`. The command SHALL NOT write to the tracker and SHALL NOT use an MCP tool. It SHALL NOT print the API key or a request header.

#### Scenario: Ready
- **WHEN** a ticket has every required part, `Decide: none` and no open blocker
- **THEN** the result is `ready` and the exit status 0

#### Scenario: Cannot be read
- **WHEN** the key is missing, the request fails or the id is unknown
- **THEN** the result is `unread`, the exit status 2 and the cause is named

### Requirement: Required parts and open decisions
A ticket SHALL be `not-ready`, with every reason named, when it lacks a first line that is not a heading or part label, `Why`, `Done when` with at least one list item, `Decide` or `Surfaces`, or when `Decide` is anything but `none`. A reason for a missing part SHALL give the part's exact name. Part names SHALL be those of the ticket definition. Text inside the Agent notes block SHALL NOT count as a part, and both the form Linear's API returns and the form the definition writes SHALL be recognised as that block.

#### Scenario: Old-format ticket
- **WHEN** a ticket has only context and acceptance criteria headings
- **THEN** the reasons name each missing part

#### Scenario: Open decision
- **WHEN** `Decide` holds a question
- **THEN** the ticket is `not-ready` and the reason quotes it

### Requirement: Mechanical work names its check
A ticket with the label `mechanical`, or with a `Check` part, SHALL be `not-ready` unless the `Check` part has text other than `none`.

#### Scenario: Labelled without a check
- **WHEN** a ticket labelled `mechanical` has no `Check`
- **THEN** it is `not-ready`

### Requirement: No line or migration number outside the notes
A ticket SHALL be `not-ready` when its text outside the Agent notes names a line number (a source file followed by `:<n>` or `#L<n>`, or `line <n>`) or a migration number (`V<n>` of two or more digits, a `V<n>__` file name, or `migration <n>`). A single-digit `V<n>` SHALL only warn. Versions, ports, counts and issue ids SHALL NOT be reported.

#### Scenario: In the notes
- **WHEN** a line number appears only in the Agent notes
- **THEN** it is not reported

#### Scenario: Not a number of either kind
- **WHEN** the body says `v1.4.2`, `port 8080`, `at most 500 lines` and `CON-12`
- **THEN** nothing is reported

### Requirement: Open blockers
A ticket SHALL be `not-ready` while a blocker is not settled. On Linear a blocker is a blocked-by relation, settled when completed, canceled or duplicate. On GitHub a blocker is a `Blocked by: #<n>` body line, settled when that issue is closed; `Blocked by: none` (case ignored, a final period allowed) SHALL mean no blocker; any other `Blocked by:` line that cannot be read that way SHALL make the ticket `not-ready`. A blocker list that is cut off SHALL give `unread`.

#### Scenario: Done blocker
- **WHEN** the only blocker is completed
- **THEN** it is not a reason

### Requirement: Supported providers
The check SHALL support `ticketProvider.kind` `linear` and `github`. For `local`, another kind, or no configured provider it SHALL report `unread` and say that the provider is not supported.

#### Scenario: Local tickets
- **WHEN** the project's kind is `local`
- **THEN** the result is `unread` and says local tickets are not supported
