# ticket-cache-bound Specification

## Purpose
Bounds the bulk Linear ticket fetch by ticket count (`MAX_TICKETS`), and makes a capped fetch visible via a `truncated` flag instead of silently returning a partial list.
## Requirements
### Requirement: The bulk ticket fetch is bounded by ticket count
`lib/ui/linear.js#fetchTickets` SHALL stop accumulating tickets once the
running total reaches `MAX_TICKETS` (500), regardless of how many further
pages Linear reports as available, and SHALL return exactly `MAX_TICKETS`
tickets in that case rather than the current page's overshoot.

#### Scenario: A fetch under the cap is unaffected
- **GIVEN** a team with fewer than 500 matching tickets
- **WHEN** `fetchTickets` runs
- **THEN** every matching ticket is returned and `truncated` is `false`

#### Scenario: A fetch at the cap stops paging
- **GIVEN** a team with more than 500 matching tickets
- **WHEN** `fetchTickets` runs
- **THEN** exactly 500 tickets are returned
- **AND** no further pages are requested past the one that reached the cap

### Requirement: A capped fetch is reported, not silently returned
`fetchTickets` SHALL return a `truncated` boolean that is `true` when the cap
was reached and either (a) Linear reported a further page still available on
the page that crossed the cap, or (b) that page's own nodes pushed the
accumulated count past `maxTickets`, so tickets were sliced off even though
no further page remained. `truncated` SHALL be `false` only when the
accumulated count reaches `maxTickets` exactly with nothing sliced off and no
further page available.

#### Scenario: Truncated fetch is flagged (more pages remained)
- **GIVEN** a team with more matching tickets than `MAX_TICKETS`
- **AND** Linear reports a further page available once the cap is crossed
- **WHEN** `fetchTickets` runs
- **THEN** the result's `truncated` field is `true`

#### Scenario: Truncated fetch is flagged (cap-crossing page overshoots)
- **GIVEN** the page that crosses `MAX_TICKETS` contains more nodes than fit
  under the cap
- **AND** Linear reports no further page after that one
- **WHEN** `fetchTickets` runs
- **THEN** the result's `truncated` field is `true`
- **AND** exactly `MAX_TICKETS` tickets are returned, not the overshoot count

#### Scenario: Exactly-at-the-cap fetch with nothing left is not flagged
- **GIVEN** a team whose matching ticket count exactly equals `MAX_TICKETS`
- **AND** Linear reports no further page after the last one
- **AND** the last page's nodes land exactly on the cap with no overshoot
- **WHEN** `fetchTickets` runs
- **THEN** the result's `truncated` field is `false`
