# verdict-category Specification

## Purpose
Defines the required four-value `category` enum on every `verdict` telemetry event, so the recorded gate chain states what KIND of objection each review raised rather than only its pass/refute outcome, and so the objection profile of a reviewing role can be counted over time instead of argued about.

## Requirements

### Requirement: Every verdict event carries a category from a closed enum

Every auditor `verdict` event SHALL carry a `category` field whose value is exactly one of `mechanical`,
`spec-divergence`, `design-judgment`, or `intent-mismatch`, and one without it SHALL be refused with a non-zero exit and
a message naming the legal values, appending nothing. Skeptic and evaluator verdicts classify each finding instead and
SHALL NOT require `category`. A `category` supplied on any event SHALL still be validated against the enum. The enum is
closed: no free-text reason field is accepted in its place.

#### Scenario: Each legal category is accepted
- **WHEN** a `verdict` event is emitted with `category` set to `mechanical`, `spec-divergence`, `design-judgment`, or `intent-mismatch`
- **THEN** the event is appended carrying that value verbatim, and the command exits zero

#### Scenario: An unknown category is refused
- **WHEN** a `verdict` event is emitted with a `category` value outside the four
- **THEN** the command exits non-zero and appends nothing

#### Scenario: A missing category is refused
- **WHEN** an auditor `verdict` is emitted with no `category`
- **THEN** the command exits non-zero and appends nothing, while a skeptic or evaluator verdict without one is accepted

#### Scenario: Category is required only for verdict events
- **WHEN** an event of any kind other than `verdict` is emitted with no `category` argument
- **THEN** it is appended and the command exits zero

#### Scenario: A category on a non-verdict event is still validated
- **WHEN** an event of a kind other than `verdict` is emitted with a `category` value outside the four
- **THEN** the command exits non-zero and appends nothing

### Requirement: Refusing a verdict never strands an auditor's teardown lease

A `verdict` invocation with `role=auditor` releases the auditor's script-owned Phase-4 teardown lease on recognition of the call shape. That release SHALL still occur when the invocation is subsequently refused for a missing or illegal `category`, so a refused auditor verdict can never strand a run behind a lease clearable only by a forced teardown.

#### Scenario: A refused auditor verdict still releases the lease
- **WHEN** a `verdict` event with `role=auditor` is emitted with a missing or illegal `category` and is refused
- **THEN** the auditor's teardown lease is released exactly as it would be for an accepted verdict, and the command still exits non-zero

### Requirement: The verdict-emitting roles state the enum and when each value applies

`core/roles/auditor.md` SHALL state the four category values, when each applies, and pass `category=` on its verdict.
The skeptic and evaluator roles SHALL NOT ask for `category`.

#### Scenario: A verdict-emitting role states the enum
- **WHEN** a reader reaches the auditor's verdict step
- **THEN** it passes `category=` and names all four values

#### Scenario: A role that emits no verdicts is unaffected
- **WHEN** a reader reads the rendered executor role
- **THEN** it neither emits a `verdict` event nor is required to state the category enum

### Requirement: Historical uncategorized verdict events remain readable

Historical events SHALL NOT be rewritten or migrated. Every consumer of `verdict` events SHALL keep a defined, non-crashing behavior for a `verdict` event that carries no `category`, so event logs written before this change continue to render and continue to satisfy the gate checks that read them.

#### Scenario: A pre-change log still renders
- **WHEN** a consumer reads a run whose `verdict` events predate this change and carry no `category`
- **THEN** it renders that run without error, and any gate check reading those verdicts reaches the same outcome as before this change

#### Scenario: A mixed log still renders
- **WHEN** a run's log contains both categorized and uncategorized `verdict` events
- **THEN** both are rendered, and neither is discarded as malformed

#### Scenario: No migration is performed
- **WHEN** this change is applied
- **THEN** no existing `.concertino/runs/**/events.jsonl` file is rewritten, reordered, or backfilled
