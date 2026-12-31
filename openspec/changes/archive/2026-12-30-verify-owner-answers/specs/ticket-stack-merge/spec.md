## ADDED Requirements

### Requirement: An owner answer clears a member's refusal only for the built commit

In the stack's late-refusal checks a member's refused final gate SHALL count as cleared by an owner answer only when the answered question was about exactly the commit that was built into the stack. Otherwise the refusal SHALL be treated as standing, under the same rules as any other.

#### Scenario: Answer about the built head
- **WHEN** a member's final gate was refused about the built commit and the owner's verified answer was about that commit
- **THEN** it does not stop the stack

#### Scenario: Answer about another commit
- **WHEN** the refusal came after the build and the owner's answer was about another commit than the one built
- **THEN** `open`, readiness and `merge-stack.sh` refuse and name the ticket
