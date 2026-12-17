## ADDED Requirements

### Requirement: The dashboard acts only on the escalation it shows
`lib/ui/reducer.js` SHALL clear the shown escalation on `escalation.answered` or `escalation.timeout`, and attach an `escalation.malformed` reason to it, unless the event's `escalation_id` belongs to another raise of the same run. An event without an id, or with an id no raise in the log carries, SHALL act on the shown escalation. A reply box, on the escalation screen and in the banner, SHALL keep the id of the escalation it was opened for and submit to that id. An answer given on the dashboard SHALL be refused, with a message that nothing was recorded, when a newer escalation was raised after the one on screen.

#### Scenario: An older escalation is answered elsewhere
- **WHEN** escalation `Y` is shown and `escalation.answered` arrives for the older `X`
- **THEN** `Y` stays open on the dashboard

#### Scenario: A newer raise lands while the human types
- **WHEN** a reply box was opened for `X`, `Y` is raised, the dashboard refreshes, and the human presses Enter
- **THEN** nothing is recorded for `Y`, the text stays in the box, and the message says that nothing was recorded

#### Scenario: A newer raise lands before the keypress
- **WHEN** the screen shows `X`, `Y` is raised, and the human answers before the screen refreshes
- **THEN** `answer.json` is not written and the screen says that nothing was recorded
