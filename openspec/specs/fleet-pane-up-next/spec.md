# fleet-pane-up-next Specification

## Purpose
The Claude Code fleet pane lists the project's ticket queue, so the owner can see what runs when a lane opens.

## Requirements

### Requirement: The pane lists the queue as the CLI does
The fleet pane SHALL draw an "Up next" list under the lane groups and below the selected lane's detail, from the
`queue` field of `concertino fleet --json`, with each entry's position, state, ticket, title and reason, in the order the
field gives. State names SHALL read as in `concertino queue` (`needs-you` as `needs you`). The pane SHALL NOT work out
order or state itself.

#### Scenario: The detail stays near the top
- **WHEN** a lane's detail is drawn and the queue is long
- **THEN** the detail, with its draft-an-answer controls, comes before the "Up next" list

#### Scenario: Same order and states
- **WHEN** the queue holds live, planned and landed entries
- **THEN** expanding the list shows every entry in the CLI's order with the CLI's states and reasons

#### Scenario: Long list
- **WHEN** more than five planned entries are queued
- **THEN** every live entry and the first five planned entries are drawn, with a control that names how many more there
  are and shows them in order

#### Scenario: Title of an entry without one
- **WHEN** a queued entry has no stored title and its run has a ticket document
- **THEN** the queue view carries the document's title

### Requirement: Titles and reasons stay readable
The list SHALL wrap titles and reasons rather than cut them off, and SHALL strip control characters from them.

#### Scenario: A reason longer than the pane
- **WHEN** a reason is longer than one pane row
- **THEN** it wraps onto further rows

### Requirement: The list updates by itself
The pane SHALL redraw when a poll returns a changed queue, without any run having changed.

#### Scenario: Queue changes only
- **WHEN** the queue changes between two polls and no lane does
- **THEN** the pane shows the new queue

### Requirement: Missing, empty and unreadable queues are said plainly
The pane SHALL show one clear line, and keep drawing the lanes, when the snapshot has no `queue` field (older
concertino), when the queue is empty, and when the queue cannot be read or has an unexpected shape.

#### Scenario: Older concertino
- **WHEN** the snapshot has no `queue` field
- **THEN** the list says this concertino reports no queue

#### Scenario: Unreadable queue
- **WHEN** `queue.error` is set, or the field has an unexpected shape
- **THEN** the list says the queue cannot be read, and the lanes are drawn as before

### Requirement: The pane never changes the queue
The list SHALL offer no control that changes the queue.

#### Scenario: Only control
- **WHEN** the list is drawn
- **THEN** its only control shows or hides further entries
