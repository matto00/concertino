# CON-256: next-report-number.sh ignores the evidence store, so report numbers collide after reports move out of the worktree

## Description

`next-report-number.sh` picks the next `evaluation-N` / `skeptic-final-N` number by scanning the
worktree only. After a lane moves reports out of the worktree (to keep the delivery gate clean),
the persisted copies sit in `.concertino/runs/<TICKET>/evidence/`. The script then suggests numbers
that already exist there, and reviewers had to name their reports by hand to avoid overwriting
earlier ones.

Fix: take the max of the worktree and the run's evidence store (both the live change dir and
`archive/*`) when computing the next number.

Priority: Medium. Label: Bug. CON-270 and CON-259 describe the same bug; their criteria are part of
this ticket.

## Acceptance criteria

- A worktree with no reports and an evidence store holding N=3 gives 4.
- CON-270: report 1 is persisted and moved out of the worktree; the next call returns 2.
  `persist-evidence.sh --no-clobber` keeps refusing a different file under an existing name.
- CON-259: the archived change folder (`<planning root>/changes/archive/*-<name>/`) is scanned too,
  so after an archive a new reviewer is not offered number 1 again. A test covers the archived case.

## Owner-side constraints (claims from the driver, verified in Planning)

- Prefer no new argument: installed role files in other projects are older than the scripts.
- A number that is too high does no harm; a reused one does. In doubt count it.
- If the evidence folder cannot be read, fail with a message; no silent fallback.
- A report may sit deeper than expected in the evidence folder (CON-240/CON-251); do not miss it,
  do not fix the doubling here.
- Do not edit the role files unless the fix cannot work without it.
