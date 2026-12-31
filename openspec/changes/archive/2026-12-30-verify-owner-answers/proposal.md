## Why

A refused design or final gate is cleared today by a line in the run log that says who answered. Any agent running as the owner can write that line, and an answered override also skips the content comparison, so code added after the answer ships unreviewed. The form hook (CON-335) now records form answers; this change checks such a record against Claude Code's own transcript and makes that check the only thing that clears a gate.

## What Changes

- New `concertino verify <escalation-id>`, backed by one library in `core/scripts/lib` that the gate scripts use too.
- **BREAKING**: a refused gate is cleared only by a verified form answer. Answers recorded any other way, including all earlier ones, clear nothing; the question is raised and asked again.
- New gate option `proceed-past-evaluation` for the evaluator gate. The evaluator budget escalation offers it.
- An owner override is compared with the code: the commit the question was about, and the commit the refusing review read, must both still carry the branch's content.
- `concertino ask` puts the commit into each question's code and keeps it in the registration.
- `concertino doctor` runs `verify` over a bundled sample and warns about a Claude Code version the format was not confirmed with.
- Role text and docs for the above.

## Capabilities

### New Capabilities
- `owner-answer-verification`: deciding, from the record and the transcript, whether the owner gave an answer.

### Modified Capabilities
- `gate-verdict-assertion`: what clears a refused gate, and the content comparison for an override.
- `driver-rulings`: the evaluator budget option set.
- `verdict-sha-binding`: an override no longer waives the skeptic content check.
- `form-answer-record`: a verified record can clear a gate; no second ask over a record that does not match.
- `ticket-stack-merge`: when an owner answer clears a member's late refusal.
- `emit-write-status`: the override in its repeated-verdict scenario is a verified answer.

## Impact

`core/scripts/lib` (new `answer-verify.cjs`, the policy file moves there), `gate-verdicts.cjs`, `stack.cjs`, `check-gate-verdicts.sh`, `lib/ask/*`, the CLI, doctor, the orchestrator, skeptic and auditor roles, docs, tests. No change to the hook's registration, to `emit-event.sh` or to the agent guard. Claude Code only.
