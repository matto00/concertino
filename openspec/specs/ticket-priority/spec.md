# ticket-priority Specification

## Purpose
Defines how a ticket's Linear priority is fetched and normalised, so that a missing value is never taken for the real "None" priority.
## Requirements
### Requirement: Priority is fetched from Linear
The Linear GraphQL query (`lib/ui/linear.js`) SHALL request each issue's `priority` field alongside the fields it already fetches.

#### Scenario: Query includes priority
- **WHEN** `fetchTickets` issues its GraphQL request
- **THEN** the query text includes `priority` in the `issues.nodes` selection set

### Requirement: Priority is normalised defensively, with 0 preserved as a real value
The normaliser (`normaliseTicket`) SHALL set a ticket's `priority` field using the same defensive-typing pattern as its neighbouring fields: `typeof node.priority === 'number' ? node.priority : null`. A `priority` of `0` (Linear's "None") SHALL be preserved as `0`, never coerced to `null` or any other falsy-triggered fallback (no `||` on the raw value).

#### Scenario: Numeric priority, including 0, passes through unchanged
- **WHEN** a fetched issue node has `priority: 0`
- **THEN** the normalised ticket's `priority` is `0`, not `null` and not any other value

#### Scenario: Non-numeric or missing priority normalises to null
- **WHEN** a fetched issue node has a missing or non-numeric `priority` field
- **THEN** the normalised ticket's `priority` is `null`
