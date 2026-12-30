# CON-323 (High): Merge finished tickets as a GitHub PR stack: one review and CI round, one commit per ticket

Matt asked on 2026-12-27 to use PR stacks for merging Helio tickets in batches. Today every merge makes the next PR merge main and repeat its tests, reviews and CI. HEL-606 took 5 h 40 min from getting its turn to merging.

GitHub's stacks (`gh stack`) fit: the whole stack merges in one operation, and with squash merging each PR becomes its own commit. Docs: https://docs.github.com/en/pull-requests/reference/stacked-pull-requests

Find out first
- Do stacks work for a public repository owned by a personal account? ANSWERED: yes. Helio merged stack 459 (PRs #457 and #458) on 2026-08-28.
- Can the merge be tied to the exact commit that was reviewed? `gh stack merge` has no option for it, and `merge-pr.sh` relies on that today.
- Do commits and CI results survive when GitHub rebases a stack?

Then
- Reviews and the full test run happen once, on the top of the stack, with each ticket's requirements answered separately.
- CI runs in full only for the top PR (GitHub exposes the position in the stack). The lower PRs still report their required check.
- `check-merge-readiness.sh`, `merge-pr.sh` and the auditor accept a stack: they verify every PR in it, and merge all of it or nothing.
- A ticket with a fault can leave the stack without redoing the others.
- A PR that is reserved for the owner is never part of a stack that an agent merges.

Done when a stack of two real tickets has landed as two commits after one review round, with the time compared to merging them one by one. If a question above rules stacks out, write that down and stop.

Facts found on 2026-12-27
- `gh stack` v0.3.0 is installed. `gh stack link <PRs, bottom to top>` makes a stack from existing PRs without local tracking. `gh stack merge <PR> --squash --yes` merges all or nothing.
- `GET /repos/{owner}/{repo}/stacks` lists stacks with each PR's head commit.

The owner's words, 2026-12-27: "Yes there should be PR stacks that we can leverage, right?" and "start a lane for CON-323 when one frees up"

## Acceptance criteria (as delivered by this change)

- AC1. The three "find out first" questions are answered in writing, with sources.
- AC2. Two or more finished tickets can be joined into one stack: one round of reviews and one full test run on the top, one squash commit per ticket on the base branch.
- AC3. Each ticket's requirements are answered separately in that round, and a script refuses a report that leaves a ticket out.
- AC4. The readiness script, the merge script and the auditor accept a stack: every member is checked, and all of it merges or nothing does. The merge is pinned to the audited heads, and what landed is checked against them.
- AC5. A ticket with a fault can leave the stack; the others are not redone. What must be reviewed again is written down.
- AC6. A ticket that is reserved for the owner, or that touches a protected path, stops the whole stack.
- AC7. Each member's own run learns that its ticket landed, and its cleanup works.
- AC8. Single-ticket merging behaves exactly as before.
- AC9. What Helio's CI must do is written down exactly, including the risk of a lower PR that is green without a full test run.
- AC10. Everything is proved against a stub or the throwaway repository. The steps for the first real stack are handed over. The "two real tickets" part of "Done when" stays open for the driver.
