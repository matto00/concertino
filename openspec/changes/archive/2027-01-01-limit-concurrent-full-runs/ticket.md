# CON-242: Full test runs from different lanes wait for each other

## Description

No more than a set number of full test runs go at the same time on one machine, whichever lanes start them.

**Why:** Lanes look for another running suite and then start their own, so two that start within seconds of each other both go ahead. On 2027-01-01 that happened at least twice in this repo, once 3 seconds apart (reported by the lanes; all runs passed). In helio, two full runs at once used up the memory.

## Done when

- Two lanes that start a full test run at the same moment run one after the other when the limit is one. (fails today)
- The limit can be set per project.
- A run that was killed does not block the next one for good.
- A waiting run says what it waits for.
- The lane instructions say to use this and to run heavy checks with `nice -n 19`.

## Must not

- Report a run that is still waiting as passed or failed.
- Limit CI, or a person who starts the tests by hand.

## Decide

none

## Notes

`core/scripts/lib/ticket-state.sh` has a lock file that works without `flock`, which macOS lacks. The lock belongs under the main checkout's `.concertino/`, since every lane has its own worktree.
