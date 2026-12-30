# The ticket queue

`concertino queue` is one queue of planned tickets per project: what is running, what comes next in order as lanes open,
and why each ticket waits.

It decides order only. It starts no lane, clears no gate, and never runs anything written in the queue.

## Commands

```
concertino queue [--json]
concertino queue add <ID> --why "..." [--title T] [--at N | --before ID] [--after ID:"why"]...
                          [--gate "text"] [--hold "why" [--hold-for who]] [--batch "A,B"] [--by owner|driver]
concertino queue set <ID>  [the same fields] [--gate-met] [--no-gate] [--no-hold] [--no-after [ID]] [--no-batch]
concertino queue move <ID> --at N | --before ID
concertino queue drop <ID> --why "..."
concertino queue next [--session ID] [--json]
concertino queue plan [--lanes N] [--note "..."]
```

- Every entry needs a `why`, and every wait and hold a reason. A gate's text is its reason.
- `--after` names another ticket and may repeat. `--gate` is any other condition, in words; `set --gate-met` marks it met,
  and a new gate text is unmet again.
- `--at N` and `--before ID` count the planned entries, as `queue` numbers them. Without either, `add` appends.
- `add` refuses a ticket that is queued, running or merged. `add` and `set` refuse waits that loop.
- `plan --lanes` sets how many tickets may run at once (default 2; 0 pauses the queue).
- Every command takes `--out=DIR` and `--config=PATH`, and works from a worktree: the queue is the main checkout's.

## What a reader sees

Live tickets come first, then the planned ones in order, then those that merged in the last day.

| State | Meaning |
| ----- | ------- |
| `running` | It has a live run, or a fresh claim |
| `needs-you` | Its run has an open question for the owner, or ended on a `BLOCKER` |
| `ready` | Nothing stands in its way |
| `waiting` | An `after` ticket has not merged, or its gate is not met |
| `held` | On hold, or refused when `queue next` last checked it (the reason says when) |
| `landed` | Merged |

The file stores intent, never status. States are worked out on each read from the run logs under `.concertino/runs/` and
from git.

**Merged** means the ticket's run ended as `delivered`, or a commit subject on the base branch (`project.baseBranch`,
default `main`; the local branch and `origin/`) names it. Naming is by position: a leading id list (`HEL-1, HEL-2: ...`),
a trailing parenthesised list (`... (HEL-1, HEL-2)`), an id-list scope (`feat(HEL-1): ...`), or the last part of a merged
branch name. A mention elsewhere does not count, and neither does a `Revert`. Shorthand such as `HEL-1/2` is not
expanded. GitHub `#12` ids are never read from subjects, so they merge by a delivered run only. Nothing fetches: fetch
before `queue next` to see merges made elsewhere.

A live run that started after the newest commit naming its ticket is a re-run and shows as running.

**A dead run** (a crash, an abandoned lane) has no logged end and looks live. After 12 hours without an event it stops
counting as a busy lane and its reason says how long it has had no activity. It stays listed, queued or not, so an open
question never disappears because it is old. A queued ticket stays `running`, so it is never handed out twice on a
guess. Mark the run ended with status `abandoned-stale` (fleet-driver skill, section 8) and it reads `ready` again.
Marking a run done by hand dismisses it, but never means merged.

**A failed run** reads `ready`, with how it ended. Set a hold on a ticket you do not want retried.

## `queue next`

Claims the first ready ticket when a lane is free and prints it, or says why there is none and exits 3 (1 is an error,
or a ticket that could not be checked). On `linear` and `github` projects it claims only a ticket that passes
[`ticket check`](ticket-check.md): one that is not ready stays as `held` with the reasons and is checked again by a later
`next`; one that could not be checked is never claimed. `local` tickets are claimed without the check.
Two sessions calling at once get different tickets. A claim counts as a busy lane, and lapses when no run has started
within 15 minutes, so dispatch straight away. When the project has a follow-up policy, `next` first runs its own
`scripts/concertino/follow-up-policy.cjs dispatch <ID>`; a parked ticket stays in the queue as `held`, is checked again
by a later `next`, and is cleared by `set --no-hold`.

## Files

`.concertino/queue.json` holds the queue and `.concertino/queue-log.jsonl` one line per change (when, rev, who, what,
why). Both are working state that git must ignore; `concertino init` writes the rule and `doctor` warns without it.
Change the queue only through the CLI, which writes under a lock and renames a new file into place. A file that cannot be
read is an error, never an empty queue.

`concertino fleet --json` carries the same object as `queue --json` in its `queue` field; an unreadable file appears
there as `queue.error`.

The Claude Code fleet pane lists that field as "Up next", below its lanes and the selected lane's detail: every live
entry and the first five planned ones, with a button for the rest. It changes nothing.

## Limits

- A merged ticket shows `landed` even while its lane is still tearing down, including when that lane raises a question
  then: it does not show as `needs-you`. `concertino fleet` still shows the run.
- A ticket reopened after a commit naming it reached the base branch cannot be queued again.
- A `landed` entry is removed by the next write after a day.
