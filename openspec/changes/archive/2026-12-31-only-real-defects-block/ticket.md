# CON-328: Only real defects block a review; paperwork is fixed without another round

## Description

Priority: High. Parent: CON-326 (Concertino v2).

A review refuses a change only for a defect in what it does, its safety, its contract or its proof.

**Why:** Of eight final refusals read at random, about half needed only wording or record fixes. Each still cost a full round. Design refusals stay near 45% from round two on (48%, 48%, 40%, 44%), so more rounds do not settle anything.

## Acceptance criteria

1. Every finding in a verdict event has a class (`behaviour`, `security`, `contract`, `proof` or `record`) and the verdict has a round. Older events without them still read.
2. A report with only `record` findings cannot be a refusal: the emitter rejects one.
3. A `record` finding can only point at the change's own proposal, design, tasks, reports or evidence. A script checks the file. Code, tests, spec deltas and every other Markdown file always block.
4. A confirmed review may carry a `Fix before merge` list. Those edits are made once and no gate runs again.
5. The design and final gates each have two rounds. From round two, a new finding on unchanged text blocks only as `security` or `behaviour`.
   Owner, 2026-12-30: a false statement in the evidence for a decision always blocks, and a suspected security or
   behaviour defect blocks even if the reviewer could not test it (design D6).
6. HEL-547, HEL-1840, HEL-1936 and HEL-2221, replayed, are all still refused.
7. After 10 helio tickets, and again after 30, rounds per ticket, gate re-runs after the PR and defects found after merge are reported together. The next change to the process may start after the first report (owner, 2026-12-29). This ticket delivers the command that produces the report, and the baseline.

## Must not

- Weaken the stale-review check.
- Stay in place if defects found after merge rise.

## Out of scope

- Clean base merges (CON-258). Spec deltas in the stale check (CON-329).
- Any change to the helio repository. Its `skepticDesignRounds` line is named, not edited.

## Notes

- Design document: `docs/superpowers/specs/2026-12-28-blocking-rule-design.md`.
- Meets CON-223 (verdict events carry no round).
- No rendered role prompt may get longer.
- This repository is public: only totals from helio's logs; nothing naming helio's tickets, code or findings beyond the four ids above.
