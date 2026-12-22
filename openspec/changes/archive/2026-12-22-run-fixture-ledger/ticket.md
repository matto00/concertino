# CON-157: Review agents leave fixture rows in the shared dev database with no teardown step

## Description

Evaluator and skeptic agents create real database fixtures (users, Connectors,
pipelines, steps) to exercise the code under review. Nothing removes them.
`cleanup.sh --phase4` tears down the worktree, branch and servers but has no
notion of database residue. In a setup where every worktree shares one Postgres
instance, the residue is visible to every concurrent and later run.

Observed in a consuming repo: review agents left users, Connectors and a
pipeline behind, and one evaluator added two steps to a fixture belonging to
another ticket and left them. One ticket alone produced 80 accounts; test rows
became about 94% of the users table. Many foreign keys are `NO ACTION`, so a
naming-prefix sweep fails on FK violation unless it maintains a deletion order
by hand.

Proposed rule:

- **Created by this run: delete it.** The run knows what it made.
- **Modified by this run: report it, do not blind-revert.**

Possible mechanisms (the ticket picks none): (1) a teardown step for resources
agents create, identified unambiguously; (2) a naming convention plus sweep;
(3) per-run database isolation (much larger; needs its own design).

Carried over from duplicate tickets:

- Teardown deletes only what the run created, identified by exact id, never by
  name pattern.
- Teardown is fail-loud: a failed teardown is reported, not swallowed, and it
  must be possible to assert it removed what it claimed (counts before and
  after against exact ids).
- An abandoned or escalated run also cleans up.
- A check that passes when nothing was torn down is not a check.
- Leftover database roles count as residue too.

## Acceptance criteria

- [ ] A delivery run leaves no database rows it created, or an explicit
      recorded decision about which categories are exempt and why.
- [ ] Rows a run *modified* but did not create are reported, not silently
      reverted.
- [ ] Mutation-proven, with the red arm confirmed reachable first: deliberately
      leave a fixture, show the check catches it; run clean, show it passes. A
      sweep that has never found residue has not been shown able to find it.
- [ ] The mechanism does not delete rows belonging to a concurrent run; verify
      against a live second worktree, do not assume.

## Scope for this run (set by the launching session)

- Mechanism: a per-run fixture ledger. Per-run database isolation stays with
  CON-124.
- The one-off cleanup of existing rows, roles and databases in the consuming
  repo is out of scope and off limits.
- AC4 is verified hermetically: temporary git worktrees and a fixture
  datastore. No real dev database is ever contacted.
