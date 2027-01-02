# worktree-ports Specification

## Purpose
The dev and backend ports a worktree gets can be opened in a browser.

## Requirements

### Requirement: A worktree never gets a port that browsers refuse
Neither the dev port nor the backend port that setup derives for a ticket SHALL be on the blocked port list of Chromium or Firefox, with the default port bases or configured ones. The same ticket id SHALL always give the same ports, and a ticket whose derived ports are not on the list SHALL keep exactly `base + teamOffset + ticketNumber`.

#### Scenario: A derived port is on the list
- **WHEN** the ticket number and team offset give a listed port such as 6667
- **THEN** setup gives that port plus the fixed step, and the other port is unchanged unless it is listed too

#### Scenario: A derived port is not on the list
- **WHEN** neither derived port is listed
- **THEN** both ports are the same as before this change

#### Scenario: Tickets with nearby numbers
- **WHEN** one ticket's port is moved
- **THEN** it does not land on the dev or backend port of a ticket with a nearby number
