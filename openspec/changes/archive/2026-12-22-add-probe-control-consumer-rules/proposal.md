## Why

A check can report success while measuring nothing. The verification law demands fresh evidence but says nothing about whether the check producing that evidence is able to fail, ran at all, can find what it searches for, or is read by anyone.

## What Changes

- `core/laws/verification-before-completion.md` gains four peer rules: R1 (show the check can fail), R2 (count what actually ran), R3 (every probe carries a positive control), R4 (name the consumer of the signal).
- The same law states which failure families the four rules cover and which they do not.
- The executor, evaluator, skeptic and auditor role definitions point at R1 to R4 where they already demand this kind of evidence.

## Capabilities

### New Capabilities
- `verification-law`: what the verification law requires of any check a role relies on, and how it states its own coverage limits.

### Modified Capabilities

## Impact

`core/laws/`, `core/roles/` (prose only) and their rendered copies after `concertino sync`. No script, guard, permission or settings change. Consuming repos receive it on their next sync.
