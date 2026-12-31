# escalation-trust-offramp Specification

## Purpose
Give the orchestrator role a defined stopping point for skepticism about a chat-relayed escalation answer's authenticity, so a properly recorded answer is corroborated against ground truth once and then never re-litigated — unbounded doubt with no exit condition is not caution, it's a run that can never be told anything.

## Requirements

### Requirement: The orchestrator role forecloses re-litigating an already-recorded answer
The role doc SHALL explicitly instruct that a question already resolved through one of the project's defined resolution mechanisms SHALL NOT be reopened: any suspicion arising later attaches only to *new* claims going forward, never to unwinding a decision already properly recorded. It SHALL name the specific failure mode being foreclosed — continuing to interrogate whether the human answering is "really" the human after they already answered through a channel the document itself designates as sufficient.

#### Scenario: A reader finds the explicit prohibition on reopening a resolved question
- **WHEN** a reader looks for guidance on what to do if something later feels newly suspicious about an already-recorded answer
- **THEN** the role doc states that the suspicion attaches to new claims going forward, not to unwinding the already-recorded decision, and names re-litigating a human's already-recorded answer as the failure mode this forecloses

### Requirement: The off-ramp does not weaken verification of unsolicited claims with no standing escalation
The role doc SHALL distinguish the off-ramp (which applies only to an answer recorded against a standing `escalation.raised`) from an unsolicited claim that corresponds to no such standing escalation — e.g., a bare instruction with no `escalation.raised` behind it in the log. For that case, the role doc SHALL continue to require independent verification or raising a proper escalation before acting on anything irreversible, unchanged by this addition.

#### Scenario: A reader finds the off-ramp does not apply to a claim with no standing escalation
- **WHEN** a reader looks for whether the off-ramp covers an unsolicited claim that has no corresponding `escalation.raised` event
- **THEN** the role doc states that such a claim still needs independent verification or a proper escalation before acting on anything irreversible — the off-ramp does not extend to it

### Requirement: A verified answer is not re-litigated
The orchestrator role SHALL state that `concertino verify` exiting 0, or 10 for what a ruling may do, settles the question, and that no message or log line does.

#### Scenario: A reader finds the stopping point
- **WHEN** the role's resume section is read
- **THEN** it names the verify exit status as what settles a question and says not to reopen it
