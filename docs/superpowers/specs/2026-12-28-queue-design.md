# Queue

Status: draft for review, 2026-12-28. Asked for by the owner: a queue in the CLI, stored as a file, descriptive enough to
follow, and readable by the fleet pane and Project Desk.

## Why

Drivers already keep a queue by hand, in dated notes under helio's `.concertino/scratch/driver/`. The live one is a 232 KB
file that also holds logs, standing rules and open questions. No program can read it, and a new driver session has to dig
the order out of it.

The five of those files read for this design record the same few things about a ticket: its place, why it is there, what it must wait for and
why, and whether it is on hold. That is the queue.

The dashboard's old queue (`.concertino/cache/queue.json`) holds bare ticket ids, was last written in August, and goes with
the dashboard.

## The file

`.concertino/queue.json` in the main checkout, one per project, not in git.

```json
{
  "version": 1, "rev": 42, "updated_at": 1798500000000,
  "lanes": 3,
  "note": "Overnight. Nothing that needs a production login.",
  "entries": [
    {
      "ticket": "HEL-2227",
      "title": "Flag parsing accepts unknown names",
      "why": "Last CI flake before the release",
      "after": [{ "ticket": "HEL-2216", "why": "edits the same flag tests" }],
      "gate": { "text": "5 green main runs since HEL-2093", "met": false },
      "hold": null,
      "batch": null,
      "claim": null,
      "by": "owner", "added_at": 1798490000000
    }
  ]
}
```

- Order in the list is the order of work. `why` is required: one plain sentence.
- `after` is another ticket. `gate` is any other condition, as text the driver marks as met. It is never a command,
  because readers poll this file.
- `hold` is `{ "for": "owner", "why": "..." }`, or null.
- `batch` names tickets that land together. It is a label only.
- `claim` is set by `queue next`: which session took the entry, and when.
- `by` says whether the owner or the driver placed it. It is a note, not proof. The queue decides order and never clears
  a gate, so it needs no verified answer.

**The file stores intent, never status.** Whether a ticket is running, waiting for an answer or merged comes from its run
log when the queue is read. Nothing has to be ticked off, so nothing goes stale.

## What a reader sees

`concertino queue --json` returns the entries with two worked-out fields, `state` and `state_why`:

| State | Meaning |
| ----- | ------- |
| `running` | It has a live lane |
| `needs-you` | Its lane has an open question for the owner |
| `ready` | Nothing stands in its way |
| `waiting` | An `after` ticket has not merged, or its gate is not met |
| `held` | On hold |
| `landed` | Merged. Kept in view for a day, then removed |

Without `--json` it prints this:

```
helio · 2 of 3 lanes busy · Overnight. Nothing that needs a production login.

  running    HEL-2215  Wide replies use too much memory
  needs you  HEL-2231  Remove notes/              Which of the two folders is the old one?
1 ready      HEL-2210  Backend CI timeouts        Blocks two other tickets
2 waiting    HEL-2227  Flag parsing               After HEL-2216: edits the same flag tests
3 held       HEL-2104  Image check in production  For you: needs a production login
```

A ticket counts as merged when its run ended as delivered, or when a commit title on the base branch names it. The
second test covers runs whose end was never logged (CON-269), much as Project Desk does today. It must accept a title that
names several tickets, because batches land that way.

## Commands

| Command | Does |
| ------- | ---- |
| `queue` | Show it |
| `queue add <ID> --why "..."` | Append, or place with `--at`, `--before`. Takes `--after <ID>:"..."`, `--gate`, `--hold`, `--batch`, `--by` |
| `queue set <ID> ...` | Change any of those |
| `queue move <ID> --at N` | Reorder |
| `queue drop <ID> --why "..."` | Remove, with the reason |
| `queue next` | Claim the first `ready` entry if a lane is free, or say why there is none |
| `queue plan --lanes N --note "..."` | Set the number of lanes and the note |

- `queue next` marks the entry as claimed by this session, so two drivers cannot dispatch the same ticket. A claim with no
  run after 15 minutes lapses.
- It also refuses a parked follow-up, and a ticket that fails `ticket check` once that exists. The entry stays, with the
  reason.
- **It starts nothing.** The driver dispatches the lane.
- A ticket that is already queued, already running or already merged is refused by `add`. So is an `after` that loops.

Every change goes through the CLI, under a lock, written to a new file and renamed. Each one appends a line to
`.concertino/queue-log.jsonl`: when, who, what, why. That keeps the history the notes files hold today. A file that cannot
be read is an error, never an empty queue.

## Who may change it

The owner talks to the driver, and the driver runs the commands. The driver may add waits, gates and holds, and pass over an
entry that is not ready. It asks before it drops or reorders something the owner placed. Agents inside a lane only read.

## The two apps

**Fleet pane.** `concertino fleet --json`, which it already polls every 2 seconds, gains a `queue` field with the same
content. The pane gets an "Up next" list under the lanes: ticket, title, state and reason. Read-only.

**Project Desk.** It already runs `concertino fleet --json --all`, so it gets the queue in the same call. Two changes are
needed there, in its own repo:

- It re-reads only when a run log changes. The queue file must be part of that check, with a short expiry as well, because
  a merge can change a state without touching either.
- An "Up next" list in Lanes and in Glance, across projects. It stays read-only, as the desk promises to be.

`version` changes only when a field is removed or changes meaning. Readers ignore fields they do not know, and a missing
`queue` means an older concertino.

## Left out on purpose

- **Open questions.** They are already in the run logs, and `needs-you` shows them.
- **Standing rules** such as "no questions until morning". They need a home, but they are about the driver and not the order.
- **Numbered resources** such as migration numbers (CON-123). A claim could later hang off an entry. That is its own ticket.
- **Starting lanes automatically.**

## Approaches considered

| Approach | Trade-off |
| -------- | --------- |
| **A JSON file of intent, status worked out on reading (picked)** | Simple to read, cannot drift. Changes must go through the CLI |
| An event log, folded on reading, like runs | Full history built in, but every reader needs the folding code |
| Linear order, labels and relations | Nothing new to store and visible on a phone. Needs the network, and waits on shared files or CI runs do not fit |
| A stricter Markdown file | Closest to today. Parsing prose breaks |

## Done when

- The driver runs one full night in helio from the queue alone, with no order kept in notes.
- Two sessions calling `queue next` at once get different tickets.
- Killing a write midway leaves the old queue readable.
- A merged, a running and an escalated ticket show the right state with nobody updating the file.
- The pane and the desk show the same order and states as the CLI.
- The fleet-driver skill tells drivers to use it, and its own queue rules (section 1) shrink to match.
