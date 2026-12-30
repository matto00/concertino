# Ticket readiness check

`concertino ticket check` says whether a ticket can be worked on without asking anyone, before a lane starts. It reads
the ticket and writes nothing. It checks what a script can know, against the ticket format in `.concertino/ticket.md`;
it does not judge whether the goal is a good one.

```
concertino ticket check <ID> [--json] [--out=DIR] [--config=PATH]
```

## Outcomes

| Result | Exit | Meaning |
| ------ | ---- | ------- |
| `ready` | 0 | Every rule passes |
| `not-ready` | 3 | Every reason is listed |
| `unread` | 2 | The ticket could not be checked; the cause is named. Never a pass |

A usage error exits 1. `--json` prints one object: `{"ticket", "result", "reasons", "warnings", "error"}`.

## Rules

A ticket is not ready when any of these holds.

- **A part is missing.** It needs a first line that is not a heading or a part label, `**Why:**`, `**Done when**` with at
  least one list item, `**Decide:**` and `**Surfaces:**`. A part may also be written as a heading of exactly that name.
  `**Must not**` is optional.
- **A decision is open.** `Decide` must be `none`.
- **Mechanical work names no check.** A ticket with the label `mechanical`, or with a `**Check:**` part, needs text in
  `Check` other than `none`.
- **A blocker is not done.** See the providers below.
- **A line or migration number stands outside the Agent notes.** Line numbers: a source file followed by `:<n>` or
  `#L<n>`, or the words `line <n>`. Migration numbers: `V<n>` with two digits or more, a `V<n>__name` file, or
  `migration <n>`. A single digit (`V8`) only warns. Versions, ports, counts and issue ids are not reported.

Nothing inside the Agent notes block counts as a part, and its numbers are not reported. The block is recognised by a
title that starts `Agent notes`, as `+++` (what Linear's API returns) or `>>>` to the matching marker, `<details>` to
`</details>`, or a heading to the next heading of the same or a higher level. A block that is never closed runs to the
end.

A part ends at the next part or heading, at an `origin_kind:`, `origin_ticket:`, `Related:` or `Blocked by:` line, and at
a later paragraph that opens with a bold label such as `**Note:**`. `Why` and `Done when` go on past such a label while
they hold nothing yet.

## Providers

| `ticketProvider.kind` | Read with | Blockers |
| --------------------- | --------- | -------- |
| `linear` | `LINEAR_API_KEY` | "Blocked by" relations; settled when completed, canceled or duplicate |
| `github` | `gh` | `Blocked by: #<n>` lines; settled when that issue is closed or merged |
| `local`, others, none | not supported | the result is `unread` |

On GitHub `Blocked by: none` means no blocker; any other `Blocked by:` line that does not name issues as `#<n>` makes
the ticket not ready. No MCP tool is used.

## In the queue

`concertino queue next` checks the ticket it is about to claim. When there is a follow-up policy, a ticket that could be
read also goes through the dispatch check, whose refusal (parked) is the one recorded. `queue` and `fleet` make no
tracker request.

- **Not ready:** the entry reads `held: refused at <time>: not ready: ...` and the next one is considered. `next` asks
  again every time, so a fixed ticket is picked up with no other command.
- **Could not be checked, this ticket only** (unknown id, cut-off list, an id the tracker cannot have): nothing is
  recorded and the next entry is considered.
- **Could not be checked, for a cause that would hit every ticket** (no key, rejected key, rate limit, network, `gh`,
  configuration): `next` stops at once.
- When nothing is claimed and a ticket could not be checked, `next` exits 1, never 3.
- On `local` and `manual` tickets `next` claims without the check and says so.

## A ticket that is not ready

Bring it to the format before it is dispatched: edit the ticket so that it says what it already meant, with the parts
the reasons name. A question the ticket does not settle goes in `Decide`, for the owner. Do not drop or invent a
`Done when` to get a pass. Then run the check, or `queue next`, again. There is no flag that skips the check.
