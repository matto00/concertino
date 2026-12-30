## Context

`lib/cli/fleet.js` already puts `loadView()` in the snapshot's `queue` field, the same object `queue --json` prints
(`docs/superpowers/specs/2026-12-28-queue-design.md`, "The two apps"). The pane polls every 2 s while drawn lanes are
live and every 15 s otherwise. The plugin is read live from the main checkout, so the queue part must fail soft.

Poll cost, measured on this project's real queue (27 rows): the queue adds 16 ms with 141 runs and 22 ms with 705
synthetic runs; the whole snapshot takes 28 ms and 75 ms. The output is about 93 kB against a 4 MB capture limit. No
caching is needed.

## Goals / Non-Goals

Goals: the ticket's four done-when points. Non-goals: changing the queue, the draft-an-answer buttons, poll intervals,
`lib/ui/reducer.js`, any second reading of the queue rules.

## Decisions

1. **Pure parser `hooks/fleet-pane/queue.ts`.** `queueView(raw: unknown)` returns `{kind:'none'}` (field absent),
   `{kind:'error', error}` (`queue.error`, not an object, `entries` not a list, or any row without a string `ticket`
   and `state`) or `{kind:'ok', rows, busy, lanes, warning}`. It never throws. A bad row makes the whole queue
   unreadable rather than being skipped, so the list never silently differs from the CLI. Text is cleaned of control
   characters as `lib/cli/queue.js` does.
2. **State.** `FleetState.queue?: QueueView`; absent before the first good poll (nothing drawn). The poll fingerprint
   includes it, so a queue-only change redraws. A failed poll keeps the last queue, as it keeps the last lanes.
3. **Placement and length.** After the lane groups and after the detail block, so it is last in the pane (the owner's
   choice by form, 2026-12-30, so the selected lane's detail and its draft-an-answer buttons stay near the top). All live rows (`running`, `needs-you`)
   and the first 5 planned rows (those with a position) are drawn; a button `▸ N more` shows the rest (further
   planned, then landed) in the CLI's order, `▾ fewer` hides them. The open state is the key `queue` in the existing
   `openGroups` atom. Alternative, before the detail block: on this project's queue the list pushed the selected lane's
   detail an estimated 32 to 66 rows down. Accepted cost: behind a long detail the list is out of sight until scrolled.
4. **Row layout.** First line: position (blank for live and landed), state, ticket, then the title, wrapping in the
   remaining width. Second line, indented: the whole reason, wrapped, dim. Nothing is truncated.
5. **Words.** Header `Up next · B of L lanes busy`. `the queue is empty` (the CLI's words). Older:
   `This concertino reports no queue. Upgrade it to see what runs next.` Unreadable: `The queue cannot be read.` plus
   the CLI's error. `merge_check_error` is shown as `warning: ...` as the CLI does. The plan note is left out.
6. **Titles come from the CLI.** `view()` in `lib/queue/state.js` fills a queued row's missing title from the run's
   ticket document (the fallback `renderText` already applies), so the pane reads one field. The queue file is not
   written with it.
7. **Fail soft in the CLI too.** The `require('../queue/state')` in `queueOf` moves inside its `try`.
8. **Plugin version** 0.1.4, as CON-335 and CON-340 bumped with plugin changes.

## Risks / Trade-offs

- A reason carrying "last event 3m ago" redraws the pane once a minute → harmless.
- With no live lane the queue updates at the 15 s idle interval → acceptable, it still updates by itself.
- A pane newer than the CLI, or older → both read the field defensively.
