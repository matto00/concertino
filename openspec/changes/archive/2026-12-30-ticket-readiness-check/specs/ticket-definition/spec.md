## ADDED Requirements

### Requirement: The definition says how mechanical work is marked
The definition SHALL say that mechanical work carries the `Check` part, and that the tracker label `mechanical`, where the project has one, marks a ticket as mechanical work for `concertino ticket check`.

#### Scenario: Marker
- **WHEN** the rendered command is read
- **THEN** it names the `mechanical` label and `concertino ticket check`
