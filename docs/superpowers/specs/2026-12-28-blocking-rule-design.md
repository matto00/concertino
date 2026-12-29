# Blocking rule

Status: draft for review, 2026-12-28.

## Why

The skeptic is worth keeping. It reproduced a write that got past helio's read-only SQL guard (HEL-547). But a refusal
costs a full round whatever it is about:

- Of eight final refusals read at random, about half needed only wording or record fixes.
- Design refusals stay near 45% from round two on (48%, 48%, 40%, 44%).
- In 29% of runs a gate runs again after the PR opens.

## The rule

Every finding gets a class. The class decides whether it blocks.

| Class | Blocks | Example |
| ----- | ------ | ------- |
| `behaviour` | yes | The product does the wrong thing, or an acceptance criterion is not met |
| `security` | yes | Access, injection, secrets, data loss |
| `contract` | yes | An API, schema or binding spec now disagrees with the code |
| `proof` | yes | A test or measurement that could not fail, or a claim that a criterion rests on and is false |
| `record` | no | Wording, stale line citations, tidiness of the change's own documents |

`proof` is where the hard cases go. "720 s clears every run by 56 s" was false and the decision rested on it, so it
blocks. A wrong line number does not.

A blocking finding must state how it fails: an input, a mutation or a command. A finding without one is a `record` note.

## Verdicts

- `REFUTE`: at least one blocking finding.
- `CONFIRM`: none. The report may carry a `Fix before merge` list of `record` findings. The executor makes those edits
  once and no gate runs again.

## What may change after review

`Fix before merge` may touch only the change's own proposal, design, tasks, reports and evidence. The merge check already
leaves those out of its comparison, so the gate needs no loosening. Everything else blocks or needs a new review: code,
tests, spec deltas, binding specs, and every other Markdown file. In concertino, role Markdown **is** the product.

Two changes to the comparison itself:

- **Stricter: spec deltas.** Today the whole planning folder is left out, binding specs included, so a spec edited after
  review is not noticed. The delta that was reviewed must be the delta that is archived. This gap exists now and gets its
  own ticket.
- **More exact: clean base merges** (CON-258). Content equal to a clean merge of the reviewed head and the base counts as
  reviewed. This was 4 of 31 affected helio tickets.

Most STALE results are neither. Of 40 in helio's auditor reports, 31 were the evaluator's, and most followed a code change
that was never sent back to it. The check was right. The fix is order, which [next action](2026-12-28-next-action-design.md)
enforces.

## Rounds

- Design gate: 2 rounds. Final gate: 2 rounds. Helio's design budget goes from 5 to 2.
- From round two, a new finding on text that did not change may block only as `security` or `behaviour`.
- After that the driver may grant one more round. A further one is the owner's call.
- A finding that survives a fix goes to the owner at once, as today.

## Approaches considered

| Approach | Trade-off |
| -------- | --------- |
| **Class decides (picked)** | Keeps every real finding. Depends on honest classes |
| Fewer rounds only | Easy, but cuts real findings and paperwork alike |
| Drop the design gate | Saves little: all planning is 7% of time |
| Have the evaluator judge severity | Same context as the loop, so it shares the loop's blind spots |

**Risk:** a skeptic calls a real defect `record`. Mitigation: `record` is allowed only for documents, never for code or
tests, which a script checks against the finding's file. The replay set must include HEL-547, HEL-1840, HEL-1936 and
HEL-2221, and all four must still block.

## Done when

- A verdict event carries a class and round for each finding (extends CON-189, includes CON-223).
- A report with only `record` findings cannot be a `REFUTE`, and the emitter refuses one.
- A clean base merge no longer causes STALE. A one-character edit to code, a test, a role file or a spec delta does.
- Over the next 30 helio tickets, reported together: rounds per ticket, gate re-runs after the PR, and defects found
  after merge. If the last one rises, the rule is reverted.
