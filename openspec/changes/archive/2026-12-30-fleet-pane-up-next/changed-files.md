# Changed files

- `lib/queue/state.js` — `view()` fills a queued row's missing title from the ticket document
- `lib/cli/fleet.js` — the queue `require` moved inside `queueOf`'s `try`
- `types/index.d.ts` — queue types, `Snapshot.queue`, `FleetState.queue`
- `hooks/fleet-pane/queue.ts` — new: reads the `queue` field; picks the rows drawn while closed
- `hooks/fleet-pane/register.tsx` — the poll keeps the queue in state
- `hooks/fleet-pane/lanes.ts` — the poll fingerprint includes the queue
- `hooks/fleet-pane/render.tsx` — the "Up next" block, last in the pane (below the selected lane's detail)
- `hooks/fleet-pane/queue.test.ts` — new: parser, closed rows, fingerprint
- `hooks/fleet-pane/render.test.ts` — "Up next" render cases
- `hooks/fleet-pane/refresh.test.ts` — queue-only redraw, wrong shape and failed poll
- `test/queue-state.test.js` — title filled from the ticket document, queue file unchanged
- `docs/queue.md` — a line on the pane's list
- `.claude-plugin/plugin.json` — version 0.1.4
- `.claude-plugin/marketplace.json` — version 0.1.4
