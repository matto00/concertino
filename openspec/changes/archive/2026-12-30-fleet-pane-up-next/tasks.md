## 1. CLI

- [x] 1.1 `view()` fills a queued row's missing title from the ticket document; test under `test/`
- [x] 1.2 Move the queue `require` inside `queueOf`'s `try`

## 2. Pane

- [x] 2.1 `types/index.d.ts`: queue types, `Snapshot.queue`, `FleetState.queue`
- [x] 2.2 `hooks/fleet-pane/queue.ts`: `queueView`, never throws
- [x] 2.3 `register.tsx` / `lanes.ts`: carry the queue into state and the fingerprint
- [x] 2.4 `render.tsx`: the "Up next" block with its four cases and the more/fewer button

## 3. Release and tests

- [x] 3.1 Plugin version 0.1.4; a short line in `docs/queue.md`
- [x] 3.2 Pane tests: parser, render cases, redraw on a queue-only change (`claude plugin test`)
- [x] 3.3 `npm test` and the type check pass

## 4. From the design gate's non-blocking notes

- [x] 4.1 Bump the version in `.claude-plugin/marketplace.json` too
- [x] 4.2 The parser coerces or rejects missing/non-numeric `busy`/`lanes` and non-string `title`/`state_why`; nothing draws `undefined`
- [x] 4.3 Test landed-only rows behind the more button, and a 40-column pane (the title column must not collapse)

## 5. Owner's layout choice (form, 2026-12-30): list below the detail

- [x] 5.1 A test that pins the detail before "Up next" (red first)
- [x] 5.2 `render.tsx`: draw "Up next" after the detail block; nothing else changes
- [x] 5.3 Pane tests pass on the base-updated branch
