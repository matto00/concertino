## MODIFIED Requirements

### Requirement: Orchestrator and driver check before they dispatch
With the policy set, the rendered orchestrator SHALL run the dispatch check right after it fetches the ticket and before it changes the ticket's state, and SHALL be told to run it before it resumes a run from `workflow-state.md`. The fleet-driver skill SHALL tell the driver to run it before every dispatch, never to dispatch a refused ticket, and to file its own follow-ups as the rendered ticket definition says, which with the policy set gives the worked-out labels, no parent and a read-back.

#### Scenario: Orchestrator meets a parked ticket
- **WHEN** the check refuses
- **THEN** the text tells the orchestrator to stop, leave the ticket untouched and report the refusal
