## MODIFIED Requirements

### Requirement: Claiming the next ticket
`queue next` SHALL claim the first ready entry when a lane is free, or state why there is none. Concurrent calls SHALL NOT claim the same entry. An unlapsed claim SHALL count as a busy lane. A claim with no run after 15 minutes SHALL lapse. A parked follow-up SHALL be refused and its entry kept with the reason. On a `linear` or `github` project `next` SHALL claim only a ticket that passes `ticket check`: one that is not ready SHALL be kept with the reasons and passed over, and checked again by a later `next`. A ticket that could not be checked SHALL NOT be claimed; when nothing is claimed for that reason, `next` SHALL exit 1 and say what could not be checked, not exit 3. For `local` tickets `next` SHALL claim without the check and say so. With no configured provider it SHALL NOT claim. Reading the queue SHALL NOT contact the tracker.

#### Scenario: Two sessions at once
- **WHEN** two processes call `queue next` at the same time with two ready entries and free lanes
- **THEN** each gets a different ticket

#### Scenario: Claim lapses
- **WHEN** 15 minutes pass after a claim with no `run.start`
- **THEN** the entry reads `ready` again and `next` may claim it

#### Scenario: Parked follow-up
- **WHEN** the dispatch check refuses the first ready entry
- **THEN** that entry is not claimed, keeps the refusal reason, and `next` considers the following entry

#### Scenario: Not ready
- **WHEN** the first ready entry lacks a required part and the second passes
- **THEN** the second is claimed and the first reads `held` with the parts to add

#### Scenario: Unknown id first
- **WHEN** the tracker has no ticket for the first ready entry and the second passes
- **THEN** the second is claimed and the first is named as not checked

#### Scenario: Tracker unreachable
- **WHEN** no ticket can be read
- **THEN** nothing is claimed, the exit status is 1 and the output says the ticket could not be checked
