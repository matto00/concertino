## MODIFIED Requirements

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

### Requirement: The verdict-emitting roles state the enum and when each value applies

`core/roles/auditor.md` SHALL state the four category values, when each applies, and pass `category=` on its verdict.
The skeptic and evaluator roles SHALL NOT ask for `category`.

#### Scenario: A verdict-emitting role states the enum
- **WHEN** a reader reaches the auditor's verdict step
- **THEN** it passes `category=` and names all four values

#### Scenario: A role that emits no verdicts is unaffected
- **WHEN** a reader reads the rendered executor role
- **THEN** it neither emits a `verdict` event nor is required to state the category enum
