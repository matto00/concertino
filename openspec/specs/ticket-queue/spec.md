# ticket-queue Specification

## Purpose
One queue of planned tickets per project, holding intent only, whose states are worked out on every read so that drivers and tools can see what runs, what is next and why each ticket waits.

## Requirements

### Requirement: Queue file holds intent only
The queue SHALL be stored in `.concertino/queue.json` in the main checkout and SHALL NOT store any ticket state (a dated record that `next` refused an entry is kept, and rechecked by `next`). Every entry SHALL have a non-empty `why`, and every wait and hold a non-empty reason. Every change SHALL go through `concertino queue`, be written atomically under a lock that no killed process can leave wedged, and append a line to `.concertino/queue-log.jsonl`. The queue SHALL NOT start a lane, run a command found in its content, or clear any gate.

#### Scenario: Write is interrupted
- **WHEN** a writing process is killed at any point of a write
- **THEN** `queue.json` still parses as either the old or the new queue, and a later write succeeds

#### Scenario: File is unreadable
- **WHEN** `queue.json` exists but is not a valid queue
- **THEN** every queue command fails with an error naming the file, and the file is left unchanged

#### Scenario: Missing reason
- **WHEN** `add` has no `--why`, or `--after` or `--hold` has no reason
- **THEN** the command is refused and nothing is written

### Requirement: State is derived on reading
`concertino queue` SHALL list live tickets first, then planned entries in order, then recently landed ones, each with one of `running`, `needs-you`, `ready`, `waiting`, `held`, `landed` and a plain reason. `--json` SHALL return the same content in the same order.

#### Scenario: A run starts, escalates and merges
- **WHEN** a queued ticket's run log gains a `run.start`, then an open escalation, then a delivered `run.end`
- **THEN** successive reads show `running`, `needs-you` and `landed` without any change to the queue file

#### Scenario: Merged without a logged end
- **WHEN** a base branch commit subject names the ticket (alone or with other tickets) and its run has no `run.end`
- **THEN** the ticket reads `landed`

#### Scenario: Mention only
- **WHEN** a base branch subject mentions a ticket outside its naming positions, such as `CON-45: sync files (CON-22 drift)` for CON-22
- **THEN** CON-22 does not read `landed`

#### Scenario: Dismissed run
- **WHEN** a failed or dead run is marked done by hand
- **THEN** its ticket does not read `landed` and dependents stay `waiting`

#### Scenario: Silent run
- **WHEN** a live run, `running` or `needs-you`, has had no event for more than 12 hours
- **THEN** it does not count as a busy lane, stays listed whether queued or not, and its reason says how long it has had no activity

#### Scenario: Wait
- **WHEN** an entry is after a ticket that has not landed, or has an unmet gate
- **THEN** it reads `waiting` with that reason

### Requirement: Claiming the next ticket
`queue next` SHALL claim the first ready entry when a lane is free, or state why there is none. Concurrent calls SHALL NOT claim the same entry. An unlapsed claim SHALL count as a busy lane. A claim with no run after 15 minutes SHALL lapse. A parked follow-up SHALL be refused and its entry kept with the reason.

#### Scenario: Two sessions at once
- **WHEN** two processes call `queue next` at the same time with two ready entries and free lanes
- **THEN** each gets a different ticket

#### Scenario: Claim lapses
- **WHEN** 15 minutes pass after a claim with no `run.start`
- **THEN** the entry reads `ready` again and `next` may claim it

#### Scenario: Parked follow-up
- **WHEN** the dispatch check refuses the first ready entry
- **THEN** that entry is not claimed, keeps the refusal reason, and `next` considers the following entry

### Requirement: Editing commands
`add`, `set`, `move`, `drop` and `plan` SHALL change the queue as named. `add` SHALL refuse a ticket that is queued, running or landed, and `add` and `set` SHALL refuse an `after` that loops.

#### Scenario: Loop
- **WHEN** A is after B and `set B --after A:"..."` is run
- **THEN** it is refused

### Requirement: Fleet snapshot carries the queue
`concertino fleet --json` SHALL include a `queue` field with the same content as `queue --json`. An unreadable queue file SHALL appear as `queue.error` and SHALL NOT be reported as an empty queue.

#### Scenario: Unreadable queue in the snapshot
- **WHEN** the queue file is corrupt
- **THEN** the snapshot returns its runs and `queue.error`, with no `queue.entries`

### Requirement: Queue files are ignored working state
`doctor` SHALL warn when git does not ignore `.concertino/queue.json` or `.concertino/queue-log.jsonl`, and `init` SHALL write rules that ignore them.

#### Scenario: Partial ignore rules
- **WHEN** a project ignores only `.concertino/runs/`, `cache/` and `worktrees/`
- **THEN** `doctor` warns about the queue files
