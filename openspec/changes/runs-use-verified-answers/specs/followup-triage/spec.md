## MODIFIED Requirements

### Requirement: The orchestrator triages a suggested follow-up before escalating, via one shared sub-procedure
`core/roles/orchestrator.md` SHALL define a single named sub-procedure ("Triaging a suggested follow-up") that states a `description`/`files` for the suggestion and its own `ac_relevant`/`effort` judgment, runs `triage-followup.sh`, and raises a stamped question with that output as `context=` (without `context=` if the script fails) and `options=fold-in,standalone,discard`. Phase 3 Delivery, Phase 4's leftover suggestion and design-ticket Planning SHALL invoke it by name.

#### Scenario: A reader finds one shared procedure, not three reimplementations
- **WHEN** the three places are compared in the rendered role
- **THEN** all reference the same named sub-procedure

#### Scenario: A failed triage call still lets the escalation proceed
- **WHEN** `triage-followup.sh` fails
- **THEN** the question is still raised with those options and no `context=`

#### Scenario: Design-ticket Planning triages with files=unknown
- **WHEN** a design ticket's answered question is triaged before any code exists
- **THEN** the sub-procedure is invoked with `files=unknown`
